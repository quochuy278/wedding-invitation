import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/server/db/prisma";
import type {
  AnonymousResponseInput,
  SharedInvitationInput,
  SharedInvitationParams,
  SharedInvitationUpdate,
} from "@/shared/contracts/shared-invitation";
import { now } from "@/shared/utils/date";
import { invitationCodeGenerator } from "./invitation-code";

export class SharedInvitationError extends Error {
  constructor(
    public readonly reason:
      | "notFound"
      | "closed"
      | "expired"
      | "conflict"
      | "invalidDeadline"
      | "addressNotFound",
  ) {
    super(reason);
    this.name = "SharedInvitationError";
  }
}

const sharedWhere = { type: "SHARED", deleted_at: null } as const;
const sharedSelect = {
  id: true,
  code: true,
  personal_message: true,
  expires_at: true,
  closed_at: true,
  version: true,
  address: true,
} as const satisfies Prisma.InvitationSelect;
const responseSelect = {
  id: true,
  guest_count: true,
  version: true,
  created_at: true,
  updated_at: true,
} as const satisfies Prisma.InvitationResponseSelect;
export type SharedInvitationRecord = Prisma.InvitationGetPayload<{ select: typeof sharedSelect }>;
export type AnonymousResponseRecord = Prisma.InvitationResponseGetPayload<{
  select: typeof responseSelect;
}>;

function pagination(totalItems: number, params: SharedInvitationParams) {
  const totalPages = Math.max(1, Math.ceil(totalItems / params.pageSize));
  return {
    page: Math.min(params.page, totalPages),
    pageSize: params.pageSize,
    totalItems,
    totalPages,
  };
}

async function lockSharedInvitation(
  transaction: Prisma.TransactionClient,
  code: string,
): Promise<SharedInvitationRecord> {
  const rows = await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM invitations WHERE code = ${code} AND type = 'SHARED' AND deleted_at IS NULL FOR UPDATE`;
  if (!rows.length) throw new SharedInvitationError("notFound");
  return transaction.invitation.findUniqueOrThrow({
    where: { id: rows[0].id },
    select: sharedSelect,
  });
}

export const sharedInvitationRepository = {
  get(code: string): Promise<SharedInvitationRecord | null> {
    return prisma.invitation.findFirst({ where: { ...sharedWhere, code }, select: sharedSelect });
  },
  async create(input: SharedInvitationInput): Promise<SharedInvitationRecord> {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        return await prisma.$transaction(async (transaction) => {
          const existing = await transaction.invitation.findFirst({
            where: { type: "SHARED", address_id: input.addressId },
            select: { ...sharedSelect, deleted_at: true },
          });
          if (existing?.deleted_at) throw new SharedInvitationError("notFound");
          if (existing) return existing;
          const address = await transaction.address.findUnique({
            where: { id: input.addressId },
            select: { id: true },
          });
          if (!address) throw new SharedInvitationError("addressNotFound");
          return transaction.invitation.create({
            data: {
              type: "SHARED",
              status: "pending",
              guest_count: 0,
              code: invitationCodeGenerator.generate(),
              address_id: input.addressId,
              expires_at: new Date(input.expiresAt),
              personal_message: input.personalMessage,
            },
            select: sharedSelect,
          });
        });
      } catch (error: unknown) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002")
          throw error;
      }
    }
    throw new Error("Could not allocate a shared invitation code.");
  },
  update(code: string, input: SharedInvitationUpdate): Promise<SharedInvitationRecord> {
    return prisma.$transaction(async (transaction) => {
      const current = await lockSharedInvitation(transaction, code);
      if (input.action === "close" && current.closed_at) return current;
      if (current.version !== input.version) throw new SharedInvitationError("conflict");
      if (input.action === "edit" && Date.parse(input.expiresAt) !== current.expires_at.valueOf()) {
        if (current.closed_at || current.expires_at.valueOf() <= now().valueOf())
          throw new SharedInvitationError("closed");
        if (Date.parse(input.expiresAt) <= now().valueOf())
          throw new SharedInvitationError("invalidDeadline");
      }
      const data =
        input.action === "close"
          ? { closed_at: now().toDate(), version: { increment: 1 } }
          : {
              personal_message: input.personalMessage,
              expires_at: new Date(input.expiresAt),
              version: { increment: 1 },
            };
      return transaction.invitation.update({
        where: { id: current.id },
        data,
        select: sharedSelect,
      });
    });
  },
  list(params: SharedInvitationParams) {
    const where: Prisma.InvitationWhereInput = {
      ...sharedWhere,
      ...(params.addressId && { address_id: params.addressId }),
    };
    return prisma.$transaction(
      async (transaction) => {
        const total = await transaction.invitation.count({ where });
        const page = pagination(total, params);
        const items = await transaction.invitation.findMany({
          where,
          select: sharedSelect,
          orderBy: [{ created_at: "desc" }, { id: "desc" }],
          skip: (page.page - 1) * page.pageSize,
          take: page.pageSize,
        });
        const groups = await transaction.invitationResponse.groupBy({
          by: ["invitation_id"],
          where: { invitation: where },
          _count: { _all: true },
          _sum: { guest_count: true },
        });
        return { items, pagination: page, groups };
      },
      { isolationLevel: "RepeatableRead" },
    );
  },
  async ownResponse(code: string, keyHash: string): Promise<AnonymousResponseRecord | null> {
    const invitation = await sharedInvitationRepository.get(code);
    if (!invitation) throw new SharedInvitationError("notFound");
    return prisma.invitationResponse.findUnique({
      where: {
        invitation_id_response_key_hash: {
          invitation_id: invitation.id,
          response_key_hash: keyHash,
        },
      },
      select: responseSelect,
    });
  },
  saveResponse(
    code: string,
    keyHash: string,
    input: AnonymousResponseInput,
  ): Promise<AnonymousResponseRecord> {
    return prisma.$transaction(async (transaction) => {
      const invitation = await lockSharedInvitation(transaction, code);
      if (invitation.closed_at) throw new SharedInvitationError("closed");
      if (invitation.expires_at.valueOf() <= now().valueOf())
        throw new SharedInvitationError("expired");
      const where = {
        invitation_id_response_key_hash: {
          invitation_id: invitation.id,
          response_key_hash: keyHash,
        },
      };
      const existing = await transaction.invitationResponse.findUnique({
        where,
        select: responseSelect,
      });
      if (existing?.guest_count === input.guestCount) return existing;
      if ((existing?.version ?? 0) !== input.version) throw new SharedInvitationError("conflict");
      return existing
        ? transaction.invitationResponse.update({
            where,
            data: { guest_count: input.guestCount, version: { increment: 1 } },
            select: responseSelect,
          })
        : transaction.invitationResponse.create({
            data: {
              invitation_id: invitation.id,
              response_key_hash: keyHash,
              guest_count: input.guestCount,
            },
            select: responseSelect,
          });
    });
  },
  async responses(code: string, params: SharedInvitationParams) {
    return prisma.$transaction(
      async (transaction) => {
        const invitation = await transaction.invitation.findFirst({
          where: { ...sharedWhere, code },
          select: { id: true },
        });
        if (!invitation) throw new SharedInvitationError("notFound");
        const where = { invitation_id: invitation.id };
        const summary = await transaction.invitationResponse.aggregate({
          where,
          _count: { _all: true },
          _sum: { guest_count: true },
        });
        const page = pagination(summary._count._all, params);
        const items = await transaction.invitationResponse.findMany({
          where,
          select: responseSelect,
          orderBy: [{ created_at: "desc" }, { id: "desc" }],
          skip: (page.page - 1) * page.pageSize,
          take: page.pageSize,
        });
        return { items, pagination: page, summary };
      },
      { isolationLevel: "RepeatableRead" },
    );
  },
};
