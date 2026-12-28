import { guestResponseLimits } from "@/shared/contracts/guest-response";
import {
  type AnonymousResponseDto,
  type AnonymousResponseInput,
  responseContactLimits,
  responseEmailPattern,
  responsePhonePattern,
} from "@/shared/contracts/shared-invitation";

export const anonymousResponseFields = ["fullName", "guestCount", "phoneNumber", "email"] as const;
export type AnonymousResponseField = (typeof anonymousResponseFields)[number];
export type AnonymousResponseForm = Record<AnonymousResponseField, string>;

export function toAnonymousResponseForm(
  response: AnonymousResponseDto | null | undefined,
): AnonymousResponseForm {
  const savedGuestCount: number = response?.guestCount ?? 1;
  const guestCount: string = String(savedGuestCount);
  return {
    fullName: response?.fullName ?? "",
    guestCount,
    phoneNumber: response?.phoneNumber ?? "",
    email: response?.email ?? "",
  };
}

export function toAnonymousResponseInput(
  form: AnonymousResponseForm,
  version: number,
): AnonymousResponseInput {
  const fullName: string = form.fullName.trim();
  const email: string | null = form.email.trim() || null;
  const phoneNumber: string | null = form.phoneNumber.trim() || null;
  const guestCount: number = Number(form.guestCount);
  return { fullName, email, phoneNumber, guestCount, version };
}

export function invalidAnonymousResponseFields(
  form: AnonymousResponseForm,
): AnonymousResponseField[] {
  const fullName: string = form.fullName.trim();
  const email: string = form.email.trim();
  const phoneNumber: string = form.phoneNumber.trim();
  const guestCount: number = Number(form.guestCount);
  const invalid: Record<AnonymousResponseField, boolean> = {
    fullName: !fullName || fullName.length > responseContactLimits.fullName,
    guestCount:
      !Number.isInteger(guestCount) ||
      guestCount < 1 ||
      guestCount > guestResponseLimits.maxGuestCount,
    phoneNumber:
      phoneNumber !== "" &&
      (phoneNumber.length > responseContactLimits.phoneNumber ||
        !responsePhonePattern.test(phoneNumber)),
    email:
      email !== "" &&
      (email.length > responseContactLimits.email || !responseEmailPattern.test(email)),
  };
  return anonymousResponseFields.filter((field: AnonymousResponseField): boolean => invalid[field]);
}
