export type InvitationWishDto = {
  id: string;
  content: string;
  createdAt: string;
};

export type InvitationCodeValidationDto = {
  isValid: boolean;
};

export type ValidateInvitationCodeInput = {
  code: string;
};

export type InvitationDto = {
  id: string;
  code: string;
  status: string;
  guestCount: number;
  expiresAt: string;
  personalMessage: string | null;
  inviterName: string | null;
  guest: {
    fullName: string;
  };
  address: AddressDto;
  wishes: InvitationWishDto[];
};

export type InvitationTicketDto = {
  invitation: InvitationDto;
  qrValue: string;
  qrDataUrl: string;
};

export const invitationPaginationDefaults = {
  page: 1,
  pageSize: 20,
  maxPageSize: 100,
} as const;

export const invitationTimeZoneHeader = "X-Time-Zone";
export const invitationAdminNoteMaxLength = 2000;
export const invitationCategories = ["real", "test", "voided", "all"] as const;
export type InvitationCategory = (typeof invitationCategories)[number];
export type UpdateInvitationManagementInput = { isTest: boolean } | { void: true };

export const invitationInputLimits = {
  addressIdLength: 128,
  personalMessageLength: 2000,
  inviterNameLength: 200,
  maximumCreationAttempts: 5,
  httpBodyLength: 8192,
} as const;

export type InvitationListParams = {
  page: number;
  pageSize: number;
  addressId?: string;
  status?: string;
  category?: InvitationCategory;
  updatedFrom?: string;
  updatedTo?: string;
};

export type InvitationListItemDto = {
  id: string;
  isTest: boolean;
  voidedAt: string | null;
  code: string;
  guestName: string;
  email: string | null;
  phoneNumber: string | null;
  address: Pick<AddressDto, "name" | "addressText">;
  adminNote: string | null;
  status: string;
  guestCount: number;
  updatedAt: string;
  emailStatus: InvitationEmailStatus | null;
  emailError: string | null;
  canShare: boolean;
  canResendEmail: boolean;
};

export type UpdateInvitationNoteInput = { adminNote: string | null };

export type InvitationMessageDto = {
  code: string;
  guestName: string;
  venue: Pick<AddressDto, "name" | "eventAt" | "eventTimeZone">;
  sentAt: string | null;
};

export type InvitationMessageListDto = { items: InvitationMessageDto[] };

export type UpdateInvitationMessageInput = { isSent: boolean };

export type InvitationEmailStatus =
  | "pending"
  | "accepted"
  | "failed"
  | "unconfirmed"
  | "delivered"
  | "bounced";

export type InvitationListDto = {
  items: InvitationListItemDto[];
  pagination: Pick<InvitationListParams, "page" | "pageSize"> & {
    totalItems: number;
    totalPages: number;
  };
  summary: {
    totalInvitations: number;
    acceptedInvitations: number;
    acceptedGuests: number;
    pendingInvitations: number;
    // Shared links have no RSVP status, so a status or date filter leaves them out.
    shared: { invitationCount: number; responseCount: number; guestCount: number };
  };
};

export type CreateInvitationInput = {
  isTest?: boolean;
  guestName: string;
  email: string | null;
  phoneNumber: string | null;
  addressId: string;
  expiresAt: string;
  personalMessage: string | null;
  inviterName: string | null;
};

export type CreatedInvitationDto = {
  id: string;
  code: string;
  status: string;
  guestName: string;
  email: string | null;
  phoneNumber: string | null;
  address: AddressDto;
  expiresAt: string;
  personalMessage: string | null;
  inviterName: string | null;
};

import type { AddressDto } from "./address";
