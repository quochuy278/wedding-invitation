import type { AddressDto } from "./address";
import type { CreateInvitationInput, InvitationListParams } from "./invitation";

export const anonymousResponseKeyHeader = "X-Invitation-Response-Key";
export const anonymousResponseKeyPattern = /^[a-z0-9]{48}$/;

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
export type SharedInvitationListDto = {
  items: Array<SharedInvitationSettingsDto & SharedInvitationSummary>;
  pagination: { page: number; pageSize: number; totalItems: number; totalPages: number };
  summary: SharedInvitationSummary;
};
export type AnonymousResponseDto = {
  id: string;
  guestCount: number;
  version: number;
  createdAt: string;
  updatedAt: string;
};
export type AnonymousResponseInput = { guestCount: number; version: number };
export type AnonymousResponseListDto = {
  items: AnonymousResponseDto[];
  pagination: SharedInvitationListDto["pagination"];
  summary: SharedInvitationSummary;
};
