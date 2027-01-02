import "server-only";

import type { ApiErrorDetail } from "@/lib/api/types";
import { textField, timestampField } from "@/server/shared/validation/fields";
import { isRecord, type ParseResult } from "@/server/shared/validation/schema";
import {
  type CreateInvitationInput,
  type InvitationListParams,
  invitationAdminNoteMaxLength,
  invitationCategories,
  invitationInputLimits,
  invitationPaginationDefaults,
  type UpdateInvitationManagementInput,
  type UpdateInvitationMessageInput,
  type UpdateInvitationNoteInput,
  type ValidateInvitationCodeInput,
} from "@/shared/contracts/invitation";
import { calendarFormatter, parseCalendarDate, zonedDayStart } from "@/shared/utils/date";
import { isInvitationCode, normalizeInvitationCode } from "@/shared/utils/invitation-code";

export type InvitationListCriteria = Omit<InvitationListParams, "updatedFrom" | "updatedTo"> & {
  updatedAt?: { gte?: Date; lt?: Date };
};

export function parseUpdateInvitationManagementInput(
  value: unknown,
): ParseResult<UpdateInvitationManagementInput> {
  if (isRecord(value) && Object.keys(value).length === 1) {
    if (typeof value.isTest === "boolean") return { success: true, data: { isTest: value.isTest } };
    if (value.void === true) return { success: true, data: { void: true } };
  }
  return {
    success: false,
    errors: [{ field: "body", message: "Provide either isTest (boolean) or void: true." }],
  };
}

export function parseUpdateInvitationMessageInput(
  value: unknown,
): ParseResult<UpdateInvitationMessageInput> {
  if (!isRecord(value) || typeof value.isSent !== "boolean") {
    return { success: false, errors: [{ field: "isSent", message: "Must be a boolean." }] };
  }
  return { success: true, data: { isSent: value.isSent } };
}

export function parseUpdateInvitationNoteInput(
  value: unknown,
): ParseResult<UpdateInvitationNoteInput> {
  if (!isRecord(value) || (value.adminNote !== null && typeof value.adminNote !== "string")) {
    return { success: false, errors: [{ field: "adminNote", message: "Must be text or null." }] };
  }

  const errors: ApiErrorDetail[] = [];
  const adminNote: string | null =
    textField(value, "adminNote", errors, invitationAdminNoteMaxLength, false) || null;
  if (adminNote?.includes("\0")) {
    errors.push({ field: "adminNote", message: "Must not contain null characters." });
  }
  return errors.length > 0 ? { success: false, errors } : { success: true, data: { adminNote } };
}

export function parseCreateInvitationInput(value: unknown): ParseResult<CreateInvitationInput> {
  if (!isRecord(value))
    return { success: false, errors: [{ field: "body", message: "Must be a JSON object." }] };
  const errors: ApiErrorDetail[] = [];
  const guestName = textField(value, "guestName", errors, 200);
  const email: string | null = textField(value, "email", errors, 254, false).toLowerCase() || null;
  const phoneNumber = textField(value, "phoneNumber", errors, 50, false) || null;
  const addressId: string = textField(
    value,
    "addressId",
    errors,
    invitationInputLimits.addressIdLength,
  );
  const expiresAt = timestampField(value, "expiresAt", errors);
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
  const validEmail: boolean = email === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  if (value.isTest !== undefined && typeof value.isTest !== "boolean") {
    errors.push({ field: "isTest", message: "Must be a boolean." });
  }
  if (!validEmail) errors.push({ field: "email", message: "Must be a valid email address." });
  if (errors.length > 0) return { success: false, errors };
  return {
    success: true,
    data: {
      guestName,
      email,
      phoneNumber,
      addressId,
      expiresAt,
      personalMessage,
      inviterName,
      ...(typeof value.isTest === "boolean" && { isTest: value.isTest }),
    },
  };
}

export function parseInvitationListQuery(
  query: URLSearchParams,
  timeZone?: string | null,
): ParseResult<InvitationListCriteria> {
  const errors: ApiErrorDetail[] = [];

  function parse(field: "page" | "pageSize", fallback: number, maximum: number): number {
    const values: string[] = query.getAll(field);
    if (values.length === 0) return fallback;
    const raw: string = values[0];
    const value: number = Number(raw);
    if (
      values.length !== 1 ||
      !/^\d+$/.test(raw) ||
      !Number.isSafeInteger(value) ||
      value < 1 ||
      value > maximum
    ) {
      errors.push({ field, message: `Must be a positive integer no greater than ${maximum}.` });
    }
    return value;
  }

  function parseFilter(
    field: "addressId" | "status" | "updatedFrom" | "updatedTo" | "category",
    maximum: number,
  ): string {
    const values: string[] = query.getAll(field);
    if (values.length > 1) {
      errors.push({ field, message: "Must be provided at most once." });
    }
    return textField({ [field]: values[0] }, field, errors, maximum, false);
  }

  const page: number = parse("page", invitationPaginationDefaults.page, Number.MAX_SAFE_INTEGER);
  const pageSize: number = parse(
    "pageSize",
    invitationPaginationDefaults.pageSize,
    invitationPaginationDefaults.maxPageSize,
  );
  const addressId: string = parseFilter("addressId", 128);
  const status: string = parseFilter("status", 40);
  const category: string = parseFilter("category", 20);
  const validCategory = invitationCategories.find((item) => item === category);
  if (category && !validCategory) {
    errors.push({ field: "category", message: "Must be real, test, voided or all." });
  }
  const updatedFrom: string = parseFilter("updatedFrom", 10);
  const updatedTo: string = parseFilter("updatedTo", 10);
  const fromDay = parseCalendarDate(updatedFrom);
  const toDay = parseCalendarDate(updatedTo);
  const hasDateFilter: boolean = Boolean(updatedFrom || updatedTo);
  const formatter = hasDateFilter && timeZone ? calendarFormatter(timeZone) : undefined;

  if (updatedFrom && !fromDay) {
    errors.push({ field: "updatedFrom", message: "Must be a valid date in YYYY-MM-DD format." });
  }
  if (updatedTo && !toDay) {
    errors.push({ field: "updatedTo", message: "Must be a valid date in YYYY-MM-DD format." });
  }
  if (fromDay && toDay && fromDay.isAfter(toDay)) {
    errors.push({ field: "updatedTo", message: "Must be on or after the start date." });
  }
  if (hasDateFilter && !formatter) {
    errors.push({ field: "timeZone", message: "X-Time-Zone must contain a valid IANA time zone." });
  }
  if (errors.length > 0) return { success: false, errors };

  const data: InvitationListCriteria = { page, pageSize };
  if (addressId) data.addressId = addressId;
  if (status) data.status = status;
  if (validCategory) data.category = validCategory;
  if (formatter && (fromDay || toDay)) {
    data.updatedAt = {};
    if (fromDay) data.updatedAt.gte = zonedDayStart(fromDay, formatter);
    if (toDay) data.updatedAt.lt = zonedDayStart(toDay.add(1, "day"), formatter);
  }
  return { success: true, data };
}

export function validateInvitationCodeInputSchema(
  value: unknown,
): ParseResult<ValidateInvitationCodeInput> {
  if (!isRecord(value)) {
    return {
      success: false,
      errors: [{ field: "body", message: "Must be a JSON object." }],
    };
  }

  const code = typeof value.code === "string" ? normalizeInvitationCode(value.code) : "";

  if (!isInvitationCode(code)) {
    return {
      success: false,
      errors: [{ field: "code", message: "Must contain exactly 6 letters A-Z or digits 0-9." }],
    };
  }

  return {
    success: true,
    data: { code },
  };
}
