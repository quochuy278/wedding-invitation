import "server-only";

import { toAddressDto } from "@/server/features/addresses/address.service";
import type {
  CreatedInvitationDto,
  CreateInvitationInput,
  InvitationCodeValidationDto,
  InvitationDto,
  InvitationListDto,
  InvitationMessageDto,
  InvitationMessageListDto,
  UpdateInvitationManagementInput,
  UpdateInvitationMessageInput,
  UpdateInvitationNoteInput,
} from "@/shared/contracts/invitation";
import { now, timestampValue } from "@/shared/utils/date";
import { isInvitationCode, normalizeInvitationCode } from "@/shared/utils/invitation-code";
import { InvitationCreationError } from "./invitation.errors";
import {
  type InvitationMessageRecord,
  invitationRepository,
  type PublicInvitationRecord,
} from "./invitation.repository";
import type { InvitationListCriteria } from "./invitation.schema";
import { invitationEmailService, toCreatedInvitationDto } from "./invitation-email.service";

export function toInvitationDto(invitation: PublicInvitationRecord): InvitationDto {
  if (!invitation.user) throw new Error("Personal invitation requires a guest.");
  return {
    id: invitation.id,
    code: invitation.code,
    status: invitation.status,
    guestCount: invitation.guest_count,
    expiresAt: invitation.expires_at.toISOString(),
    personalMessage: invitation.personal_message,
    inviterName: invitation.inviter_name,
    guest: {
      fullName: invitation.user.full_name,
    },
    address: toAddressDto(invitation.address),
    wishes: invitation.wishes.map((wish) => ({
      id: wish.id,
      content: wish.content,
      createdAt: wish.created_at.toISOString(),
    })),
  };
}

function toInvitationMessageDto(invitation: InvitationMessageRecord): InvitationMessageDto {
  if (!invitation.user) throw new Error("Personal invitation requires a guest.");
  return {
    code: invitation.code,
    guestName: invitation.user.full_name,
    venue: {
      name: invitation.address.name,
      eventAt: invitation.address.event_at.toISOString(),
      eventTimeZone: invitation.address.event_time_zone,
    },
    sentAt: invitation.message_sent_at?.toISOString() ?? null,
  };
}

export const invitationService = {
  async create(input: CreateInvitationInput): Promise<CreatedInvitationDto> {
    const deadline: number = timestampValue(input.expiresAt);
    const currentTime: number = now().valueOf();
    const hasFutureDeadline: boolean = deadline > currentTime;
    if (!hasFutureDeadline) throw new InvitationCreationError("expiredDeadline", ["expiresAt"]);
    const invitation = await invitationRepository.create(input);
    const created = toCreatedInvitationDto(invitation);
    if (!created.email) return created;
    await invitationEmailService.send(created.code, false).catch(() => {
      console.error("Invitation email state could not be saved.");
    });
    return created;
  },
  async list(params: InvitationListCriteria): Promise<InvitationListDto> {
    const result = await invitationRepository.findPage(params);
    const currentTime = now().valueOf();
    return {
      ...result,
      items: result.items.map((invitation) => {
        if (!invitation.user) throw new Error("Personal invitation requires a guest.");
        const emailStatus = invitationEmailService.visibleStatus(
          invitation.email_status,
          invitation.email_attempted_at,
          currentTime,
        );
        const canShare: boolean =
          !invitation.voided_at && invitation.expires_at.getTime() > currentTime;
        return {
          id: invitation.id,
          isTest: invitation.is_test,
          voidedAt: invitation.voided_at?.toISOString() ?? null,
          code: invitation.code,
          guestName: invitation.user.full_name,
          email: invitation.user.email,
          phoneNumber: invitation.user.phone_number,
          address: { name: invitation.address.name, addressText: invitation.address.address_text },
          adminNote: invitation.admin_note,
          status: invitation.status,
          guestCount: invitation.guest_count,
          updatedAt: invitation.updated_at.toISOString(),
          emailStatus,
          emailError: invitation.email_error,
          canShare,
          canResendEmail: canShare && invitation.user.email !== null && emailStatus !== "pending",
        };
      }),
    };
  },

  async listMessages(): Promise<InvitationMessageListDto> {
    const invitations: InvitationMessageRecord[] = await invitationRepository.findMessages();
    const items: InvitationMessageDto[] = invitations.map(toInvitationMessageDto);
    return { items };
  },

  updateMessage(code: string, input: UpdateInvitationMessageInput): Promise<boolean> {
    const normalizedCode: string = normalizeInvitationCode(code);
    if (!isInvitationCode(normalizedCode)) return Promise.resolve(false);
    return invitationRepository.updateMessageSent(normalizedCode, input.isSent);
  },

  updateAdminNote(code: string, input: UpdateInvitationNoteInput): Promise<boolean> {
    const normalizedCode: string = normalizeInvitationCode(code);
    if (!isInvitationCode(normalizedCode)) return Promise.resolve(false);
    return invitationRepository.updateAdminNote(normalizedCode, input.adminNote);
  },

  updateManagement(code: string, input: UpdateInvitationManagementInput): Promise<boolean> {
    const normalizedCode = normalizeInvitationCode(code);
    if (!isInvitationCode(normalizedCode)) return Promise.resolve(false);
    return invitationRepository.updateManagement(normalizedCode, input);
  },

  async validateCode(code: string): Promise<InvitationCodeValidationDto> {
    const normalizedCode = normalizeInvitationCode(code);
    if (!isInvitationCode(normalizedCode)) return { isValid: false };
    const invitation = await invitationRepository.findActiveIdByCode(normalizedCode);

    return { isValid: invitation !== null };
  },

  async getByCode(code: string): Promise<InvitationDto | null> {
    const normalizedCode = normalizeInvitationCode(code);
    if (!isInvitationCode(normalizedCode)) return null;
    const invitation = await invitationRepository.findActiveByCode(normalizedCode);

    return invitation ? toInvitationDto(invitation) : null;
  },
};
