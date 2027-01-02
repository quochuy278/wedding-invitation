import "server-only";

import { type Invitation, Prisma } from "@/generated/prisma/client";
import { prisma } from "@/server/db/prisma";
import { isRecord } from "@/server/shared/validation/schema";
import { UserLevel } from "@/shared/contracts/auth";
import {
  type CreateInvitationInput,
  type InvitationListDto,
  invitationInputLimits,
  type UpdateInvitationManagementInput,
} from "@/shared/contracts/invitation";
import { dateFromTimestamp, now } from "@/shared/utils/date";
import { isConfirmedInvitationStatus } from "@/shared/utils/invitation-status";
import { InvitationCreationError } from "./invitation.errors";
import type { InvitationListCriteria } from "./invitation.schema";
import { invitationCodeGenerator } from "./invitation-code";

const adminInvitationSelect = {
  id: true,
  code: true,
  status: true,
  guest_count: true,
  admin_note: true,
  is_test: true,
  voided_at: true,
  updated_at: true,
  email_status: true,
  email_error: true,
  email_attempted_at: true,
  expires_at: true,
  user: { select: { full_name: true, email: true, phone_number: true } },
  address: { select: { name: true, address_text: true } },
} as const satisfies Prisma.InvitationSelect;

const adminInvitationWhere = {
  type: "PERSONAL",
  deleted_at: null,
  user: { deleted_at: null },
} satisfies Prisma.InvitationWhereInput;

export type InvitationListRecord = Prisma.InvitationGetPayload<{
  select: typeof adminInvitationSelect;
}>;

const invitationMessageSelect = {
  code: true,
  message_sent_at: true,
  user: { select: { full_name: true } },
  address: { select: { name: true, event_at: true, event_time_zone: true } },
} as const satisfies Prisma.InvitationSelect;

export type InvitationMessageRecord = Prisma.InvitationGetPayload<{
  select: typeof invitationMessageSelect;
}>;

type InvitationListResult = {
  items: InvitationListRecord[];
  pagination: InvitationListDto["pagination"];
  summary: InvitationListDto["summary"];
};

const publicInvitationSelect = {
  id: true,
  code: true,
  status: true,
  guest_count: true,
  expires_at: true,
  personal_message: true,
  inviter_name: true,
  user: {
    select: {
      full_name: true,
    },
  },
  address: true,
  wishes: {
    select: {
      id: true,
      content: true,
      created_at: true,
    },
    orderBy: {
      created_at: "asc" as const,
    },
  },
} as const satisfies Prisma.InvitationSelect;

type PublicInvitationArgs = { select: typeof publicInvitationSelect };
export type PublicInvitationRecord = Prisma.InvitationGetPayload<PublicInvitationArgs>;
type InvitationIdRecord = Pick<Invitation, "id">;
const createdInvitationInclude = {
  user: true,
  address: true,
} as const satisfies Prisma.InvitationInclude;
export type CreatedInvitationRecord = Prisma.InvitationGetPayload<{
  include: typeof createdInvitationInclude;
}>;
type InvitationRepository = {
  create(input: CreateInvitationInput): Promise<CreatedInvitationRecord>;
  findPage(params: InvitationListCriteria): Promise<InvitationListResult>;
  findMessages(): Promise<InvitationMessageRecord[]>;
  updateMessageSent(code: string, isSent: boolean): Promise<boolean>;
  updateAdminNote(code: string, adminNote: string | null): Promise<boolean>;
  updateManagement(code: string, input: UpdateInvitationManagementInput): Promise<boolean>;
  findActiveIdByCode(code: string): Promise<InvitationIdRecord | null>;
  findActiveByCode(code: string): Promise<PublicInvitationRecord | null>;
  checkIn(invitation: {
    id: string;
    code: string;
    expiresAt: string;
  }): Promise<{ record: PublicInvitationRecord; recorded: boolean } | null>;
};

function sendableInvitationWhere(): Prisma.InvitationWhereInput {
  const currentDate: Date = now().toDate();
  return {
    ...adminInvitationWhere,
    is_test: false,
    voided_at: null,
    inviter_name: { not: null },
    expires_at: { gt: currentDate },
  };
}

export function activeInvitationWhere(code: string): Prisma.InvitationWhereInput {
  const currentDate: Date = now().toDate();
  return {
    code,
    type: "PERSONAL",
    deleted_at: null,
    voided_at: null,
    expires_at: { gt: currentDate },
    user: {
      deleted_at: null,
    },
  };
}

function isInvitationCodeConflict(error: Prisma.PrismaClientKnownRequestError): boolean {
  const target = error.meta?.target;
  if (Array.isArray(target) && target.includes("code")) return true;
  const adapterError = error.meta?.driverAdapterError;
  if (!isRecord(adapterError) || !isRecord(adapterError.cause)) return false;
  const constraint = adapterError.cause.constraint;
  return isRecord(constraint) && constraint.index === "invitations_code_key";
}

const maximumCreationAttempts: number = invitationInputLimits.maximumCreationAttempts;

export const invitationRepository: InvitationRepository = {
  async create(input: CreateInvitationInput): Promise<CreatedInvitationRecord> {
    for (let attempt = 0; attempt < maximumCreationAttempts; attempt += 1) {
      try {
        return await prisma.$transaction(async (transaction): Promise<CreatedInvitationRecord> => {
          const address = await transaction.address.findUnique({
            where: { id: input.addressId },
            select: { id: true },
          });
          if (!address) throw new InvitationCreationError("addressNotFound", ["addressId"]);
          const contacts: Prisma.UserWhereInput[] = [];
          if (input.email) contacts.push({ email: { equals: input.email, mode: "insensitive" } });
          if (input.phoneNumber) contacts.push({ phone_number: input.phoneNumber });
          // Without contacts the OR list is empty and matches nobody, so guests may share a name.
          const existingContacts = await transaction.user.findMany({
            where: { OR: contacts },
            select: {
              id: true,
              full_name: true,
              email: true,
              phone_number: true,
              level: true,
              deleted_at: true,
              invitations: {
                where: { address_id: input.addressId, voided_at: null },
                select: { id: true },
              },
            },
          });
          const existingContact = existingContacts[0];
          const sameEmail: boolean =
            existingContact?.email?.toLowerCase() === input.email?.toLowerCase();
          // Relatives can share a phone, so a phone alone must not put another name on the link.
          const sameIdentity: boolean =
            input.email !== null || existingContact?.full_name === input.guestName;
          const reusableGuest =
            existingContacts.length === 1 &&
            existingContact &&
            existingContact.level === UserLevel.Guest &&
            !existingContact.deleted_at &&
            sameEmail &&
            sameIdentity &&
            existingContact.phone_number === input.phoneNumber;
          if (existingContact && !reusableGuest) {
            const fields: string[] = [];
            const duplicateEmail = input.email !== null && sameEmail;
            const duplicatePhone =
              Boolean(input.phoneNumber) && existingContact.phone_number === input.phoneNumber;
            if (duplicateEmail) fields.push("email");
            if (duplicatePhone) fields.push("phoneNumber");
            throw new InvitationCreationError("contactConflict", fields);
          }
          if (reusableGuest && existingContact.invitations.length > 0) {
            throw new InvitationCreationError("duplicateInvitation", ["addressId"]);
          }
          const expiresAt: Date = dateFromTimestamp(input.expiresAt);
          const data: Prisma.InvitationCreateInput = {
            code: invitationCodeGenerator.generate(),
            status: "pending",
            is_test: input.isTest ?? false,
            guest_count: 0,
            expires_at: expiresAt,
            personal_message: input.personalMessage,
            inviter_name: input.inviterName,
            address: { connect: { id: input.addressId } },
            user: reusableGuest
              ? { connect: { id: existingContact.id } }
              : {
                  create: {
                    full_name: input.guestName,
                    email: input.email,
                    phone_number: input.phoneNumber,
                    level: UserLevel.Guest,
                  },
                },
          };
          return transaction.invitation.create({ data, include: createdInvitationInclude });
        });
      } catch (error: unknown) {
        const uniqueConflict =
          error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
        if (!uniqueConflict) throw error;
        // PostgreSQL aborts a failed transaction, so a collision retries the whole creation.
        if (isInvitationCodeConflict(error)) continue;
        // A concurrent creation may have saved this guest first. Retry to reuse that guest.
        if (attempt + 1 < maximumCreationAttempts) continue;
        throw new InvitationCreationError("contactConflict", ["email", "phoneNumber"]);
      }
    }
    throw new Error("Could not allocate a unique invitation code.");
  },
  findPage(params: InvitationListCriteria): Promise<InvitationListResult> {
    const where: Prisma.InvitationWhereInput = { ...adminInvitationWhere };
    if (params.addressId) where.address_id = params.addressId;
    if (params.status) where.status = params.status;
    if (params.updatedAt) where.updated_at = params.updatedAt;
    const summaryWhere: Prisma.InvitationWhereInput = { ...where, is_test: false, voided_at: null };
    const sharedWhere: Prisma.InvitationWhereInput = { type: "SHARED", deleted_at: null };
    if (params.addressId) sharedWhere.address_id = params.addressId;
    const includesShared: boolean = !params.status && !params.updatedAt;
    const category = params.category ?? "real";
    if (category === "real" || category === "test") {
      where.is_test = category === "test";
      where.voided_at = null;
    }
    if (category === "voided") where.voided_at = { not: null };
    // Count, summary and rows share a snapshot, even if invitations change during the request.
    return prisma.$transaction(
      async (transaction): Promise<InvitationListResult> => {
        const groups = await transaction.invitation.groupBy({
          by: ["status"],
          where: summaryWhere,
          _count: { _all: true },
          _sum: { guest_count: true },
        });
        const sharedInvitationCount: number = includesShared
          ? await transaction.invitation.count({ where: sharedWhere })
          : 0;
        const sharedResponses = includesShared
          ? await transaction.invitationResponse.aggregate({
              where: { invitation: sharedWhere },
              _count: { _all: true },
              _sum: { guest_count: true },
            })
          : null;
        const totalItems: number = await transaction.invitation.count({ where });
        const totalPages: number = Math.max(1, Math.ceil(totalItems / params.pageSize));
        const page: number = Math.min(params.page, totalPages);
        const confirmed = groups.filter((group) => isConfirmedInvitationStatus(group.status));
        const pending = groups.find((group) => group.status === "pending");
        const items: InvitationListRecord[] = await transaction.invitation.findMany({
          where,
          select: adminInvitationSelect,
          orderBy: [{ created_at: "desc" }, { id: "desc" }],
          skip: (page - 1) * params.pageSize,
          take: params.pageSize,
        });
        return {
          items,
          pagination: { page, pageSize: params.pageSize, totalItems, totalPages },
          summary: {
            totalInvitations: groups.reduce((total, group) => total + group._count._all, 0),
            acceptedInvitations: confirmed.reduce((total, group) => total + group._count._all, 0),
            acceptedGuests: confirmed.reduce(
              (total, group) => total + (group._sum.guest_count ?? 0),
              0,
            ),
            pendingInvitations: pending?._count._all ?? 0,
            shared: {
              invitationCount: sharedInvitationCount,
              responseCount: sharedResponses?._count._all ?? 0,
              guestCount: sharedResponses?._sum.guest_count ?? 0,
            },
          },
        };
      },
      { isolationLevel: "RepeatableRead" },
    );
  },

  findMessages(): Promise<InvitationMessageRecord[]> {
    const where: Prisma.InvitationWhereInput = sendableInvitationWhere();
    return prisma.invitation.findMany({
      where,
      select: invitationMessageSelect,
      orderBy: [{ created_at: "asc" }, { id: "asc" }],
    });
  },

  async updateMessageSent(code: string, isSent: boolean): Promise<boolean> {
    const where: Prisma.InvitationWhereInput = { ...sendableInvitationWhere(), code };
    const sentAt: Date | null = isSent ? now().toDate() : null;
    const result = await prisma.invitation.updateMany({
      where,
      data: { message_sent_at: sentAt },
    });
    return result.count === 1;
  },

  async updateAdminNote(code: string, adminNote: string | null): Promise<boolean> {
    const result = await prisma.invitation.updateMany({
      where: { ...adminInvitationWhere, code },
      data: { admin_note: adminNote },
    });
    return result.count === 1;
  },

  async updateManagement(code, input): Promise<boolean> {
    const isVoid = "void" in input;
    const result = await prisma.invitation.updateMany({
      where: { ...adminInvitationWhere, code, voided_at: null },
      data: isVoid ? { voided_at: now().toDate() } : { is_test: input.isTest },
    });
    if (result.count === 1) return true;
    if (!isVoid) return false;
    const existing = await prisma.invitation.findFirst({
      where: { ...adminInvitationWhere, code, voided_at: { not: null } },
      select: { id: true },
    });
    return existing !== null;
  },

  checkIn(invitation) {
    return prisma.$transaction(async (transaction) => {
      // Recheck the signed identity, deadline and eligibility in the write itself.
      const expiresAt: Date = dateFromTimestamp(invitation.expiresAt);
      const where: Prisma.InvitationWhereInput = {
        ...activeInvitationWhere(invitation.code),
        id: invitation.id,
        AND: [{ expires_at: expiresAt }],
      };
      const result = await transaction.invitation.updateMany({
        where: { ...where, status: "accepted" },
        data: { status: "attended" },
      });
      const record = await transaction.invitation.findFirst({
        where,
        select: publicInvitationSelect,
      });
      return record ? { record, recorded: result.count === 1 } : null;
    });
  },

  findActiveIdByCode(code: string): Promise<InvitationIdRecord | null> {
    return prisma.invitation.findFirst({
      where: activeInvitationWhere(code),
      select: {
        id: true,
      },
    });
  },

  findActiveByCode(code: string): Promise<PublicInvitationRecord | null> {
    return prisma.invitation.findFirst({
      where: activeInvitationWhere(code),
      select: publicInvitationSelect,
    });
  },
};
