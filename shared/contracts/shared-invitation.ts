import type { AddressDto } from "./address";
import type { CreateInvitationInput, InvitationListDto, InvitationListParams } from "./invitation";

export const anonymousResponseKeyHeader: string = "X-Invitation-Response-Key";
export const anonymousResponseKeyPattern: RegExp = /^[a-z0-9]{48}$/;

export type SharedInvitationInput = Pick<
  CreateInvitationInput,
  "addressId" | "expiresAt" | "personalMessage"
>;
export type SharedInvitationUpdate =
  | { action: "close"; version: number }
  | { action: "edit"; version: number; expiresAt: string; personalMessage: string | null };
export type SharedInvitationParams = Pick<InvitationListParams, "page" | "pageSize" | "addressId">;
export type SharedRegistrationState = "open" | "closed" | "expired";
export type SharedInvitationDto = {
  id: string;
  code: string;
  expiresAt: string;
  personalMessage: string | null;
  registrationState: SharedRegistrationState;
  address: AddressDto;
};
export type SharedInvitationSettingsDto = SharedInvitationDto & {
  version: number;
  shareUrl: string;
};
export type SharedInvitationSummary = { responseCount: number; guestCount: number };
export type SharedInvitationListItemDto = SharedInvitationSettingsDto & SharedInvitationSummary;
export type SharedInvitationPagination = InvitationListDto["pagination"];
export type SharedInvitationListDto = {
  items: SharedInvitationListItemDto[];
  pagination: SharedInvitationPagination;
  summary: SharedInvitationSummary;
};
export const sharedGuestNameMaxLength: number = 200;
export type AnonymousResponseDto = {
  id: string;
  guestName: string | null;
  guestCount: number;
  version: number;
  createdAt: string;
  updatedAt: string;
};
export type AnonymousResponseInput = {
  guestName: string | null;
  guestCount: number;
  version: number;
};
export type AnonymousResponseListDto = {
  items: AnonymousResponseDto[];
  pagination: SharedInvitationListDto["pagination"];
  summary: SharedInvitationSummary;
};
