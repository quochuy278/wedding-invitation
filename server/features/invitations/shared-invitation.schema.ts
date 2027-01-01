import "server-only";

import { textField, timestampField } from "@/server/shared/validation/fields";
import {
  isRecord,
  type ParseResult,
  type ValidationError,
} from "@/server/shared/validation/schema";
import { guestResponseLimits } from "@/shared/contracts/guest-response";
import { invitationInputLimits } from "@/shared/contracts/invitation";
import {
  type AnonymousResponseInput,
  responseContactLimits,
  responseEmailPattern,
  responsePhonePattern,
  type SharedInvitationInput,
  type SharedInvitationUpdate,
} from "@/shared/contracts/shared-invitation";

function parseVersion(value: unknown, errors: ValidationError[]): number {
  if (typeof value !== "number") {
    errors.push({ field: "version", message: "Must be a nonnegative integer." });
    return 0;
  }
  const valid: boolean =
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= guestResponseLimits.maxGuestCount;
  if (!valid) errors.push({ field: "version", message: "Must be a nonnegative integer." });
  return valid ? value : 0;
}

export function parseSharedInvitationInput(value: unknown): ParseResult<SharedInvitationInput> {
  if (!isRecord(value))
    return { success: false, errors: [{ field: "body", message: "Must be an object." }] };
  const errors: ValidationError[] = [];
  const addressId: string = textField(
    value,
    "addressId",
    errors,
    invitationInputLimits.addressIdLength,
  );
  const expiresAt: string = timestampField(value, "expiresAt", errors);
  const personalMessageText: string = textField(
    value,
    "personalMessage",
    errors,
    invitationInputLimits.personalMessageLength,
    false,
  );
  const personalMessage: string | null = personalMessageText || null;
  const inviterNameText: string = textField(
    value,
    "inviterName",
    errors,
    invitationInputLimits.inviterNameLength,
    false,
  );
  const inviterName: string | null = inviterNameText || null;
  return errors.length
    ? { success: false, errors }
    : { success: true, data: { addressId, expiresAt, personalMessage, inviterName } };
}

export function parseSharedInvitationUpdate(value: unknown): ParseResult<SharedInvitationUpdate> {
  if (!isRecord(value))
    return { success: false, errors: [{ field: "body", message: "Must be an object." }] };
  const errors: ValidationError[] = [];
  const version: number = parseVersion(value.version, errors);
  if (value.action === "close")
    return errors.length
      ? { success: false, errors }
      : { success: true, data: { action: "close", version } };
  if (value.action !== "edit") errors.push({ field: "action", message: "Must be edit or close." });
  const expiresAt: string = timestampField(value, "expiresAt", errors);
  const personalMessageText: string = textField(
    value,
    "personalMessage",
    errors,
    invitationInputLimits.personalMessageLength,
    false,
  );
  const personalMessage: string | null = personalMessageText || null;
  const inviterNameText: string = textField(
    value,
    "inviterName",
    errors,
    invitationInputLimits.inviterNameLength,
    false,
  );
  const inviterName: string | null = inviterNameText || null;
  return errors.length
    ? { success: false, errors }
    : { success: true, data: { action: "edit", version, expiresAt, personalMessage, inviterName } };
}

export function parseAnonymousResponseInput(value: unknown): ParseResult<AnonymousResponseInput> {
  if (!isRecord(value))
    return { success: false, errors: [{ field: "body", message: "Must be an object." }] };
  const errors: ValidationError[] = [];
  const version: number = parseVersion(value.version, errors);
  const fullName: string = textField(value, "fullName", errors, responseContactLimits.fullName);
  const emailText: string = textField(value, "email", errors, responseContactLimits.email, false);
  const email: string | null = emailText.toLowerCase() || null;
  const phoneNumberText: string = textField(
    value,
    "phoneNumber",
    errors,
    responseContactLimits.phoneNumber,
    false,
  );
  const phoneNumber: string | null = phoneNumberText || null;
  const invalidEmail: boolean = email !== null && !responseEmailPattern.test(email);
  const invalidPhoneNumber: boolean =
    phoneNumber !== null && !responsePhonePattern.test(phoneNumber);
  if (invalidEmail) errors.push({ field: "email", message: "Invalid email." });
  if (invalidPhoneNumber) errors.push({ field: "phoneNumber", message: "Invalid phone number." });
  const rawGuestCount: unknown = value.guestCount;
  const guestCount: number = typeof rawGuestCount === "number" ? rawGuestCount : Number.NaN;
  const valid: boolean =
    typeof guestCount === "number" &&
    Number.isInteger(guestCount) &&
    guestCount >= 1 &&
    guestCount <= guestResponseLimits.maxGuestCount;
  if (!valid)
    errors.push({ field: "guestCount", message: "Must be a positive PostgreSQL integer." });
  return errors.length || !valid
    ? { success: false, errors }
    : { success: true, data: { fullName, email, phoneNumber, guestCount, version } };
}
