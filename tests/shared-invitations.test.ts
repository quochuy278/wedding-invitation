import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type AnonymousResponseField,
  type AnonymousResponseForm,
  invalidAnonymousResponseFields,
  toAnonymousResponseForm,
  toAnonymousResponseInput,
} from "@/lib/invitations/anonymous-response-form";
import {
  parseAnonymousResponseInput,
  parseSharedInvitationInput,
  parseSharedInvitationUpdate,
} from "@/server/features/invitations/shared-invitation.schema";
import type { ParseResult } from "@/server/shared/validation/schema";
import { guestResponseLimits } from "@/shared/contracts/guest-response";
import {
  type AnonymousResponseDto,
  type AnonymousResponseInput,
  responseContactLimits,
  type SharedInvitationInput,
  type SharedInvitationUpdate,
} from "@/shared/contracts/shared-invitation";
import {
  type DateTimeInputDefaults,
  dateFromTimestamp,
  dateTimeInputDefaults,
  formatDottedDate,
  previousDayEndInputDefaults,
  timestampValue,
} from "@/shared/utils/date";

test("shared invitation input reuses existing event, message and timestamp limits without contacts", (): void => {
  const input: SharedInvitationInput = {
    addressId: "venue",
    expiresAt: "2027-01-01T10:00:00+07:00",
    personalMessage: "  Welcome  ",
    inviterName: "  Bà Nguyễn Thị Lan  ",
  };
  const parsed: ParseResult<SharedInvitationInput> = parseSharedInvitationInput(input);
  assert.deepEqual(parsed, {
    success: true,
    data: {
      addressId: "venue",
      expiresAt: "2027-01-01T10:00:00+07:00",
      personalMessage: "Welcome",
      inviterName: "Bà Nguyễn Thị Lan",
    },
  });
  const withoutInviter: ParseResult<SharedInvitationInput> = parseSharedInvitationInput({
    ...input,
    inviterName: "   ",
  });
  assert.ok(withoutInviter.success);
  assert.equal(withoutInviter.data.inviterName, null);
  const oversizedMessage: string = "x".repeat(2001);
  const oversizedInviterName: string = "x".repeat(201);
  const invalidInputs: unknown[] = [
    null,
    {},
    { addressId: "venue", expiresAt: "2027-02-30T00:00:00Z" },
    { addressId: "venue", expiresAt: "2027-01-01T00:00:00Z", personalMessage: oversizedMessage },
    { ...input, inviterName: oversizedInviterName },
  ];
  for (const invalidInput of invalidInputs) {
    const result: ParseResult<SharedInvitationInput> = parseSharedInvitationInput(invalidInput);
    assert.equal(result.success, false);
  }
});

test("shared responses require a name and normalize empty optional contacts", (): void => {
  const attendance: Pick<AnonymousResponseInput, "guestCount" | "version"> = {
    guestCount: 3,
    version: 0,
  };
  const oversizedName: string = "x".repeat(responseContactLimits.fullName + 1);
  const invalidNames: unknown[] = [undefined, null, "", "   ", 42, oversizedName];
  for (const fullName of invalidNames) {
    const result: ParseResult<AnonymousResponseInput> = parseAnonymousResponseInput({
      ...attendance,
      fullName,
    });
    assert.equal(result.success, false);
  }
  const emptyContacts: Record<string, unknown>[] = [
    {},
    { email: null, phoneNumber: null },
    { email: "", phoneNumber: "  " },
  ];
  for (const contact of emptyContacts) {
    const result: ParseResult<AnonymousResponseInput> = parseAnonymousResponseInput({
      ...attendance,
      ...contact,
      fullName: "  Nguyễn Thị Ngọc Ánh ",
    });
    assert.deepEqual(result, {
      success: true,
      data: { ...attendance, fullName: "Nguyễn Thị Ngọc Ánh", email: null, phoneNumber: null },
    });
  }
});

test("server and browser form agree on valid and invalid contact formats", (): void => {
  const form: AnonymousResponseForm = {
    fullName: "Cô Lan",
    guestCount: "3",
    phoneNumber: "",
    email: "",
  };
  const cases: [AnonymousResponseField, string, boolean][] = [
    ["email", "lan@example.com", true],
    ["email", "lan", false],
    ["email", "lan@example", false],
    ["email", "lan @example.com", false],
    ["phoneNumber", "0901234567", true],
    ["phoneNumber", "+84 (0) 901-234-567", true],
    ["phoneNumber", "(+84) 901.234.567", true],
    ["phoneNumber", "12", false],
    ["phoneNumber", "0901 abc 567", false],
    ["phoneNumber", "0901234567890123", false],
    ["phoneNumber", "84+901234567", false],
    ["fullName", "   ", false],
    ["guestCount", "0", false],
    ["guestCount", "1.5", false],
    ["guestCount", "", false],
  ];
  for (const [field, value, valid] of cases) {
    const edited: AnonymousResponseForm = { ...form, [field]: value };
    const invalidFields: AnonymousResponseField[] = invalidAnonymousResponseFields(edited);
    const input: AnonymousResponseInput = toAnonymousResponseInput(edited, 0);
    const parsed: ParseResult<AnonymousResponseInput> = parseAnonymousResponseInput(input);
    const expectedFields: AnonymousResponseField[] = valid ? [] : [field];
    assert.deepEqual(invalidFields, expectedFields, `${field}: ${value}`);
    assert.equal(parsed.success, valid, `${field}: ${value}`);
  }
});

test("the form restores every saved field, opens empty names for legacy responses and clears contacts", (): void => {
  const saved: AnonymousResponseDto = {
    id: "response",
    fullName: "Cô Lan",
    email: "lan@example.com",
    phoneNumber: "0901234567",
    guestCount: 3,
    version: 2,
    createdAt: "2027-01-01T00:00:00Z",
    updatedAt: "2027-01-01T00:00:00Z",
  };
  const restored: AnonymousResponseForm = toAnonymousResponseForm(saved);
  assert.deepEqual(restored, {
    fullName: "Cô Lan",
    guestCount: "3",
    phoneNumber: "0901234567",
    email: "lan@example.com",
  });
  const clearedForm: AnonymousResponseForm = { ...restored, email: "", phoneNumber: " " };
  const cleared: AnonymousResponseInput = toAnonymousResponseInput(clearedForm, saved.version);
  assert.deepEqual(cleared, {
    fullName: "Cô Lan",
    email: null,
    phoneNumber: null,
    guestCount: 3,
    version: 2,
  });
  const legacyForm: AnonymousResponseForm = toAnonymousResponseForm({
    ...saved,
    fullName: null,
    email: null,
    phoneNumber: null,
  });
  const legacyInvalidFields: AnonymousResponseField[] = invalidAnonymousResponseFields(legacyForm);
  assert.deepEqual(legacyInvalidFields, ["fullName"]);
  const newForm: AnonymousResponseForm = toAnonymousResponseForm(null);
  assert.deepEqual(newForm, { fullName: "", guestCount: "1", phoneNumber: "", email: "" });
});

test("anonymous counts use existing PostgreSQL limits and explicit response versions", (): void => {
  const validCounts: number[] = [1, 11, guestResponseLimits.maxGuestCount];
  const overflowingCount: number = guestResponseLimits.maxGuestCount + 1;
  const invalidCounts: unknown[] = [undefined, "2", 0, -1, 1.5, Infinity, overflowingCount];
  const invalidVersions: unknown[] = [undefined, "0", -1, 0.1, Infinity, overflowingCount];
  for (const guestCount of validCounts) {
    const input: AnonymousResponseInput = {
      fullName: "Cô Lan",
      email: null,
      phoneNumber: null,
      guestCount,
      version: 0,
    };
    const result: ParseResult<AnonymousResponseInput> = parseAnonymousResponseInput(input);
    assert.equal(result.success, true);
  }
  for (const guestCount of invalidCounts) {
    const result: ParseResult<AnonymousResponseInput> = parseAnonymousResponseInput({
      fullName: "Cô Lan",
      guestCount,
      version: 0,
    });
    assert.equal(result.success, false);
  }
  for (const version of invalidVersions) {
    const result: ParseResult<AnonymousResponseInput> = parseAnonymousResponseInput({
      fullName: "Cô Lan",
      guestCount: 1,
      version,
    });
    assert.equal(result.success, false);
  }
});

test("closing needs a version and editing cannot omit the existing settings", (): void => {
  const closing: ParseResult<SharedInvitationUpdate> = parseSharedInvitationUpdate({
    action: "close",
    version: 0,
  });
  assert.deepEqual(closing, { success: true, data: { action: "close", version: 0 } });
  const invalidUpdates: unknown[] = [
    { action: "reopen", version: 0 },
    { action: "close" },
    { action: "edit", version: 1 },
  ];
  for (const input of invalidUpdates) {
    const result: ParseResult<SharedInvitationUpdate> = parseSharedInvitationUpdate(input);
    assert.equal(result.success, false);
  }
});

test("shared date helpers preserve milliseconds and event-local calendar dates", (): void => {
  const timestamp: string = "2027-01-01T00:00:00.123Z";
  const date: Date = dateFromTimestamp(timestamp);
  const milliseconds: number = date.valueOf();
  const parsedMilliseconds: number = timestampValue(timestamp);
  const localDate: string = formatDottedDate("2027-01-01T20:30:00Z", "Asia/Ho_Chi_Minh");
  assert.equal(milliseconds, 1798761600123);
  assert.equal(parsedMilliseconds, milliseconds);
  assert.equal(localDate, "02.01.2027");
});

test("deadline form defaults follow the event time zone through a daylight-saving transition", (): void => {
  const beforeClockChange: DateTimeInputDefaults = dateTimeInputDefaults(
    "2027-03-28T00:30:00Z",
    "Europe/Amsterdam",
  );
  const afterClockChange: DateTimeInputDefaults = dateTimeInputDefaults(
    "2027-03-28T01:30:00Z",
    "Europe/Amsterdam",
  );
  assert.deepEqual(beforeClockChange, { date: "28/03/2027", hour: "01", minute: "30" });
  assert.deepEqual(afterClockChange, { date: "28/03/2027", hour: "03", minute: "30" });
});

test("suggested deadline ends the day before the event in the event's time zone", (): void => {
  const cases: [string, string, string][] = [
    ["2027-01-20T10:00:00.000Z", "Asia/Ho_Chi_Minh", "19/01/2027"],
    ["2027-01-19T17:30:00.000Z", "Asia/Ho_Chi_Minh", "19/01/2027"],
    ["2027-01-01T04:00:00.000Z", "Asia/Ho_Chi_Minh", "31/12/2026"],
    ["2027-03-29T10:00:00.000Z", "Europe/Amsterdam", "28/03/2027"],
    ["2027-01-20T02:00:00.000Z", "America/New_York", "18/01/2027"],
  ];
  for (const [eventAt, timeZone, date] of cases) {
    const expected: DateTimeInputDefaults = { date, hour: "23", minute: "59" };
    const suggested: DateTimeInputDefaults = previousDayEndInputDefaults(eventAt, timeZone);
    assert.deepEqual(suggested, expected);
  }
});
