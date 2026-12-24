import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseAnonymousResponseInput,
  parseSharedInvitationInput,
  parseSharedInvitationUpdate,
} from "@/server/features/invitations/shared-invitation.schema";
import type { ParseResult } from "@/server/shared/validation/schema";
import { guestResponseLimits } from "@/shared/contracts/guest-response";
import {
  type AnonymousResponseInput,
  type SharedInvitationInput,
  type SharedInvitationUpdate,
  sharedGuestNameMaxLength,
} from "@/shared/contracts/shared-invitation";
import {
  type DateTimeInputDefaults,
  dateFromTimestamp,
  dateTimeInputDefaults,
  formatDottedDate,
  timestampValue,
} from "@/shared/utils/date";

test("shared invitation input reuses existing event, message and timestamp limits without contacts", (): void => {
  const input: SharedInvitationInput = {
    addressId: "venue",
    expiresAt: "2027-01-01T10:00:00+07:00",
    personalMessage: "  Welcome  ",
  };
  const parsed: ParseResult<SharedInvitationInput> = parseSharedInvitationInput(input);
  assert.deepEqual(parsed, {
    success: true,
    data: {
      addressId: "venue",
      expiresAt: "2027-01-01T10:00:00+07:00",
      personalMessage: "Welcome",
    },
  });
  const oversizedMessage: string = "x".repeat(2001);
  const invalidInputs: unknown[] = [
    null,
    {},
    { addressId: "venue", expiresAt: "2027-02-30T00:00:00Z" },
    { addressId: "venue", expiresAt: "2027-01-01T00:00:00Z", personalMessage: oversizedMessage },
  ];
  for (const invalidInput of invalidInputs) {
    const result: ParseResult<SharedInvitationInput> = parseSharedInvitationInput(invalidInput);
    assert.equal(result.success, false);
  }
});

test("anonymous counts use existing PostgreSQL limits and explicit response versions", (): void => {
  const validCounts: number[] = [1, 11, guestResponseLimits.maxGuestCount];
  const overflowingCount: number = guestResponseLimits.maxGuestCount + 1;
  const invalidCounts: unknown[] = [undefined, "2", 0, -1, 1.5, Infinity, overflowingCount];
  const invalidVersions: unknown[] = [undefined, "0", -1, 0.1, Infinity, overflowingCount];
  for (const guestCount of validCounts) {
    const input: AnonymousResponseInput = { guestName: null, guestCount, version: 0 };
    const result: ParseResult<AnonymousResponseInput> = parseAnonymousResponseInput(input);
    assert.equal(result.success, true);
  }
  for (const guestCount of invalidCounts) {
    const result: ParseResult<AnonymousResponseInput> = parseAnonymousResponseInput({
      guestCount,
      version: 0,
    });
    assert.equal(result.success, false);
  }
  for (const version of invalidVersions) {
    const result: ParseResult<AnonymousResponseInput> = parseAnonymousResponseInput({
      guestCount: 1,
      version,
    });
    assert.equal(result.success, false);
  }
});

test("a shared response name is optional, trimmed and limited in length", (): void => {
  const longestName: string = "a".repeat(sharedGuestNameMaxLength);
  const validNames: [unknown, string | null][] = [
    [undefined, null],
    [null, null],
    ["", null],
    ["   ", null],
    ["  Cô Lan ", "Cô Lan"],
    [longestName, longestName],
  ];
  for (const [guestName, expected] of validNames) {
    const result: ParseResult<AnonymousResponseInput> = parseAnonymousResponseInput({
      guestName,
      guestCount: 2,
      version: 0,
    });
    assert.deepEqual(result, {
      success: true,
      data: { guestName: expected, guestCount: 2, version: 0 },
    });
  }
  for (const guestName of [`${longestName}a`, 5, {}]) {
    const result: ParseResult<AnonymousResponseInput> = parseAnonymousResponseInput({
      guestName,
      guestCount: 2,
      version: 0,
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
