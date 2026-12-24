import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseAnonymousResponseInput,
  parseSharedInvitationInput,
  parseSharedInvitationUpdate,
} from "@/server/features/invitations/shared-invitation.schema";
import { guestResponseLimits } from "@/shared/contracts/guest-response";

test("shared invitation input reuses existing event, message and timestamp limits without contacts", () => {
  const parsed = parseSharedInvitationInput({
    addressId: "venue",
    expiresAt: "2027-01-01T10:00:00+07:00",
    personalMessage: "  Welcome  ",
  });
  assert.deepEqual(parsed, {
    success: true,
    data: {
      addressId: "venue",
      expiresAt: "2027-01-01T10:00:00+07:00",
      personalMessage: "Welcome",
    },
  });
  for (const value of [
    null,
    {},
    { addressId: "venue", expiresAt: "2027-02-30T00:00:00Z" },
    { addressId: "venue", expiresAt: "2027-01-01T00:00:00Z", personalMessage: "x".repeat(2001) },
  ])
    assert.equal(parseSharedInvitationInput(value).success, false);
});

test("anonymous counts use existing PostgreSQL limits and explicit response versions", () => {
  for (const guestCount of [1, 11, guestResponseLimits.maxGuestCount])
    assert.equal(parseAnonymousResponseInput({ guestCount, version: 0 }).success, true);
  for (const guestCount of [
    undefined,
    "2",
    0,
    -1,
    1.5,
    Infinity,
    guestResponseLimits.maxGuestCount + 1,
  ])
    assert.equal(parseAnonymousResponseInput({ guestCount, version: 0 }).success, false);
  for (const version of [undefined, "0", -1, 0.1, Infinity, guestResponseLimits.maxGuestCount + 1])
    assert.equal(parseAnonymousResponseInput({ guestCount: 1, version }).success, false);
});

test("closing needs a version and editing cannot omit the existing settings", () => {
  assert.deepEqual(parseSharedInvitationUpdate({ action: "close", version: 0 }), {
    success: true,
    data: { action: "close", version: 0 },
  });
  for (const value of [
    { action: "reopen", version: 0 },
    { action: "close" },
    { action: "edit", version: 1 },
  ])
    assert.equal(parseSharedInvitationUpdate(value).success, false);
});
