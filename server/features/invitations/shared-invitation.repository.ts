import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/server/db/prisma";
import { invitationInputLimits } from "@/shared/contracts/invitation";
import type {
  AnonymousResponseInput,
  SharedInvitationInput,
  SharedInvitationPagination,
  SharedInvitationParams,
  SharedInvitationUpdate,
} from "@/shared/contracts/shared-invitation";
import { dateFromTimestamp, now, timestampValue } from "@/shared/utils/date";
import { SharedInvitationError } from "./invitation.errors";
import { invitationCodeGenerator } from "./invitation-code";

const sharedWhere = {
  type: "SHARED",
  deleted_at: null,
} as const satisfies Prisma.InvitationWhereInput;
const sharedSelect = {
  id: true,
  code: true,
  personal_message: true,
  inviter_name: true,
  expires_at: true,
  closed_at: true,
  version: true,
  address: true,
} as const satisfies Prisma.InvitationSelect;
const responseSelect = {
  id: true,
  full_name: true,
  email: true,
  phone_number: true,
  guest_count: true,
  version: true,
  created_at: true,
  updated_at: true,
} as const satisfies Prisma.InvitationResponseSelect;

type InvitationIdentityRecord = { id: string };
type SubmittedResponseFields = Pick<
  AnonymousResponseRecord,
  "full_name" | "email" | "phone_number" | "guest_count"
>;
type SharedResponseSummaryRecord = {
  _count: { _all: number };
  _sum: { guest_count: number | null };
};
type ExistingSharedInvitationRecord = SharedInvitationRecord & { deleted_at: Date | null };
export type SharedInvitationRecord = Prisma.InvitationGetPayload<{ select: typeof sharedSelect }>;
export type AnonymousResponseRecord = Prisma.InvitationResponseGetPayload<{
  select: typeof responseSelect;
}>;
export type SharedResponseGroupRecord = SharedResponseSummaryRecord & { invitation_id: string };
export type SharedInvitationPageRecord = {
  items: SharedInvitationRecord[];
  pagination: SharedInvitationPagination;
  groups: SharedResponseGroupRecord[];
};
export type AnonymousResponsePageRecord = {
  items: AnonymousResponseRecord[];
  pagination: SharedInvitationPagination;
  summary: SharedResponseSummaryRecord;
};

function hasSameResponseFields(
  existing: AnonymousResponseRecord,
  submitted: SubmittedResponseFields,
): boolean {
  return (
    existing.full_name === submitted.full_name &&
    existing.email === submitted.email &&
    existing.phone_number === submitted.phone_number &&
    existing.guest_count === submitted.guest_count
  );
}

function invitationPagination(
  totalItems: number,
  params: SharedInvitationParams,
): SharedInvitationPagination {
  const pageCount: number = Math.ceil(totalItems / params.pageSize);
  const totalPages: number = Math.max(1, pageCount);
  const page: number = Math.min(params.page, totalPages);
  return { page, pageSize: params.pageSize, totalItems, totalPages };
}

async function lockSharedInvitation(
  transaction: Prisma.TransactionClient,
  code: string,
): Promise<SharedInvitationRecord> {
  const rows: InvitationIdentityRecord[] = await transaction.$queryRaw<InvitationIdentityRecord[]>`
    SELECT id FROM invitations WHERE code = ${code} AND type = 'SHARED' AND deleted_at IS NULL FOR UPDATE`;
  const invitation: InvitationIdentityRecord | undefined = rows[0];
  if (!invitation) throw new SharedInvitationError("notFound");
  return transaction.invitation.findUniqueOrThrow({
    where: { id: invitation.id },
    select: sharedSelect,
  });
}

function sharedResponseIdentity(
  invitationId: string,
  keyHash: string,
): Prisma.InvitationResponseWhereUniqueInput {
  return {
    invitation_id_response_key_hash: { invitation_id: invitationId, response_key_hash: keyHash },
  };
}

function ensureRegistrationOpen(invitation: SharedInvitationRecord): void {
  if (invitation.closed_at) throw new SharedInvitationError("closed");
  const currentTime: number = now().valueOf();
  const deadline: number = invitation.expires_at.valueOf();
  const expired: boolean = deadline <= currentTime;
  if (expired) throw new SharedInvitationError("expired");
}

export const sharedInvitationRepository = {
  get(code: string): Promise<SharedInvitationRecord | null> {
    return prisma.invitation.findFirst({ where: { ...sharedWhere, code }, select: sharedSelect });
  },
  async create(input: SharedInvitationInput): Promise<SharedInvitationRecord> {
    for (
      let attempt: number = 0;
      attempt < invitationInputLimits.maximumCreationAttempts;
      attempt++
    ) {
      try {
        return await prisma.$transaction<SharedInvitationRecord>(
          async (transaction: Prisma.TransactionClient): Promise<SharedInvitationRecord> => {
            const existing: ExistingSharedInvitationRecord | null =
              await transaction.invitation.findFirst({
                where: { type: "SHARED", address_id: input.addressId },
                select: { ...sharedSelect, deleted_at: true },
              });
            if (existing?.deleted_at) throw new SharedInvitationError("notFound");
            if (existing) return existing;
            const address: InvitationIdentityRecord | null = await transaction.address.findUnique({
              where: { id: input.addressId },
              select: { id: true },
            });
            if (!address) throw new SharedInvitationError("addressNotFound");
            const code: string = invitationCodeGenerator.generate();
            const expiresAt: Date = dateFromTimestamp(input.expiresAt);
            const data: Prisma.InvitationUncheckedCreateInput = {
              type: "SHARED",
              status: "pending",
              guest_count: 0,
              code,
              address_id: input.addressId,
              expires_at: expiresAt,
              personal_message: input.personalMessage,
              inviter_name: input.inviterName,
            };
            return transaction.invitation.create({ data, select: sharedSelect });
          },
        );
      } catch (error: unknown) {
        const uniqueConflict: boolean =
          error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
        if (!uniqueConflict) throw error;
      }
    }
    throw new Error("Could not allocate a shared invitation code.");
  },
  update(code: string, input: SharedInvitationUpdate): Promise<SharedInvitationRecord> {
    return prisma.$transaction<SharedInvitationRecord>(
      async (transaction: Prisma.TransactionClient): Promise<SharedInvitationRecord> => {
        const current: SharedInvitationRecord = await lockSharedInvitation(transaction, code);
        const alreadyClosed: boolean = input.action === "close" && Boolean(current.closed_at);
        if (alreadyClosed) return current;
        const staleVersion: boolean = current.version !== input.version;
        if (staleVersion) throw new SharedInvitationError("conflict");
        const data: Prisma.InvitationUpdateInput = { version: { increment: 1 } };
        if (input.action === "close") {
          const closedAt: Date = now().toDate();
          data.closed_at = closedAt;
        } else {
          const deadline: number = timestampValue(input.expiresAt);
          const currentDeadline: number = current.expires_at.valueOf();
          const deadlineChanged: boolean = deadline !== currentDeadline;
          if (deadlineChanged) {
            const currentTime: number = now().valueOf();
            const registrationClosed: boolean =
              Boolean(current.closed_at) || currentDeadline <= currentTime;
            if (registrationClosed) throw new SharedInvitationError("closed");
            const invalidDeadline: boolean = deadline <= currentTime;
            if (invalidDeadline) throw new SharedInvitationError("invalidDeadline");
          }
          const expiresAt: Date = dateFromTimestamp(input.expiresAt);
          data.personal_message = input.personalMessage;
          data.inviter_name = input.inviterName;
          data.expires_at = expiresAt;
        }
        return transaction.invitation.update({
          where: { id: current.id },
          data,
          select: sharedSelect,
        });
      },
    );
  },
  list(params: SharedInvitationParams): Promise<SharedInvitationPageRecord> {
    const where: Prisma.InvitationWhereInput = { ...sharedWhere };
    if (params.addressId) where.address_id = params.addressId;
    return prisma.$transaction<SharedInvitationPageRecord>(
      async (transaction: Prisma.TransactionClient): Promise<SharedInvitationPageRecord> => {
        const total: number = await transaction.invitation.count({ where });
        const pagination: SharedInvitationPagination = invitationPagination(total, params);
        const skip: number = (pagination.page - 1) * pagination.pageSize;
        const items: SharedInvitationRecord[] = await transaction.invitation.findMany({
          where,
          select: sharedSelect,
          orderBy: [{ created_at: "desc" }, { id: "desc" }],
          skip,
          take: pagination.pageSize,
        });
        const grouping = {
          by: ["invitation_id"],
          where: { invitation: where },
          _count: { _all: true },
          _sum: { guest_count: true },
        } satisfies Prisma.InvitationResponseGroupByArgs;
        // Resolve Prisma's groupBy inference before applying the explicit result type.
        const groupedResponses: Promise<SharedResponseGroupRecord[]> =
          transaction.invitationResponse.groupBy(grouping).then();
        const groups: SharedResponseGroupRecord[] = await groupedResponses;
        return { items, pagination, groups };
      },
      { isolationLevel: "RepeatableRead" },
    );
  },
  async ownResponse(code: string, keyHash: string): Promise<AnonymousResponseRecord | null> {
    const invitation: SharedInvitationRecord | null = await sharedInvitationRepository.get(code);
    if (!invitation) throw new SharedInvitationError("notFound");
    const where: Prisma.InvitationResponseWhereUniqueInput = sharedResponseIdentity(
      invitation.id,
      keyHash,
    );
    return prisma.invitationResponse.findUnique({ where, select: responseSelect });
  },
  saveResponse(
    code: string,
    keyHash: string,
    input: AnonymousResponseInput,
  ): Promise<AnonymousResponseRecord> {
    return prisma.$transaction<AnonymousResponseRecord>(
      async (transaction: Prisma.TransactionClient): Promise<AnonymousResponseRecord> => {
        const invitation: SharedInvitationRecord = await lockSharedInvitation(transaction, code);
        ensureRegistrationOpen(invitation);
        const where: Prisma.InvitationResponseWhereUniqueInput = sharedResponseIdentity(
          invitation.id,
          keyHash,
        );
        const existing: AnonymousResponseRecord | null =
          await transaction.invitationResponse.findUnique({ where, select: responseSelect });
        const submitted: SubmittedResponseFields = {
          full_name: input.fullName,
          email: input.email,
          phone_number: input.phoneNumber,
          guest_count: input.guestCount,
        };
        const unchangedResponse: boolean =
          existing !== null && hasSameResponseFields(existing, submitted);
        if (existing && unchangedResponse) return existing;
        const currentVersion: number = existing?.version ?? 0;
        const staleVersion: boolean = currentVersion !== input.version;
        if (staleVersion) throw new SharedInvitationError("conflict");
        if (existing) {
          return transaction.invitationResponse.update({
            where,
            data: { ...submitted, version: { increment: 1 } },
            select: responseSelect,
          });
        }
        const data: Prisma.InvitationResponseUncheckedCreateInput = {
          invitation_id: invitation.id,
          response_key_hash: keyHash,
          ...submitted,
        };
        return transaction.invitationResponse.create({ data, select: responseSelect });
      },
    );
  },
  responses(code: string, params: SharedInvitationParams): Promise<AnonymousResponsePageRecord> {
    return prisma.$transaction<AnonymousResponsePageRecord>(
      async (transaction: Prisma.TransactionClient): Promise<AnonymousResponsePageRecord> => {
        const invitation: InvitationIdentityRecord | null = await transaction.invitation.findFirst({
          where: { ...sharedWhere, code },
          select: { id: true },
        });
        if (!invitation) throw new SharedInvitationError("notFound");
        const where: Prisma.InvitationResponseWhereInput = { invitation_id: invitation.id };
        const summary: SharedResponseSummaryRecord = await transaction.invitationResponse.aggregate(
          { where, _count: { _all: true }, _sum: { guest_count: true } },
        );
        const pagination: SharedInvitationPagination = invitationPagination(
          summary._count._all,
          params,
        );
        const skip: number = (pagination.page - 1) * pagination.pageSize;
        const items: AnonymousResponseRecord[] = await transaction.invitationResponse.findMany({
          where,
          select: responseSelect,
          orderBy: [{ created_at: "desc" }, { id: "desc" }],
          skip,
          take: pagination.pageSize,
        });
        return { items, pagination, summary };
      },
      { isolationLevel: "RepeatableRead" },
    );
  },
};
