import "dotenv/config";

import assert from "node:assert/strict";
import { after, before, mock, test } from "node:test";
import { prisma } from "@/server/db/prisma";
import { AddressGeocodingError } from "@/server/features/addresses/address.errors";
import { addressService } from "@/server/features/addresses/address.service";
import { geoapifyService } from "@/server/features/addresses/geoapify.service";
import { verifyPassword } from "@/server/features/auth/password";
import { issueTokens } from "@/server/features/auth/token";
import { BrevoEmailError, brevoService } from "@/server/features/invitations/brevo.service";
import { InvitationCreationError } from "@/server/features/invitations/invitation.errors";
import { invitationService } from "@/server/features/invitations/invitation.service";
import { invitationCodeGenerator } from "@/server/features/invitations/invitation-code";
import { invitationEmailService } from "@/server/features/invitations/invitation-email.service";
import { invitationTicketService } from "@/server/features/invitations/invitation-ticket.service";
import { rsvpService } from "@/server/features/rsvps/rsvp.service";
import { createUser, UserContactConflict } from "@/server/features/users/user.service";
import { wishService } from "@/server/features/wishes/wish.service";
import type { AddressDto, CreateAddressInput } from "@/shared/contracts/address";
import { UserLevel } from "@/shared/contracts/auth";
import { guestApiHeaders } from "@/shared/contracts/guest-api";
import type {
  CreatedInvitationDto,
  CreateInvitationInput,
  InvitationListDto,
} from "@/shared/contracts/invitation";
import { now } from "@/shared/utils/date";
import { generateId } from "@/shared/utils/id";

const runId = generateId();
const emailSender = mock.method(brevoService, "sendInvitation", async () => "<test-message>");
const emails: string[] = [];
const userIds: string[] = [];
const addressIds: string[] = [];
let venue: AddressDto;
let legacyId: string;
let adminCookie: string;
let guestCookie: string;
const venueInput: CreateAddressInput = {
  name: `Creation venue ${runId}`,
  addressText: "Địa chỉ giữ nguyên\n12 Nguyễn Du, TP. Hồ Chí Minh",
  addressLine1: "12 Nguyễn Du",
  addressLine2: "Sảnh Hoa Sen",
  locationType: "hotel",
  postalCode: "00123",
  city: "TP. Hồ Chí Minh",
  region: null,
  country: "Việt Nam",
  instructions: "Đi cổng B, dùng thang máy bên phải.",
  floor: "3A",
  entrance: "Cổng B",
  latitude: 10.78,
  longitude: 106.69,
  eventAt: "2027-06-12T18:00:00+07:00",
  eventTimeZone: "Asia/Ho_Chi_Minh",
};

function invitationInput(label: string): CreateInvitationInput & { email: string } {
  const email = `create-${label}-${runId}@example.invalid`;
  emails.push(email);
  return {
    guestName: `Creation guest ${label}`,
    email,
    phoneNumber: null,
    addressId: venue.id,
    expiresAt: now().add(1, "day").toISOString(),
    personalMessage: "Hẹn gặp bạn ở sảnh Hoa Sen!",
    inviterName: null,
  };
}

function linkOnlyInput(
  guestName: string,
  phoneNumber: string | null = null,
): CreateInvitationInput {
  return { ...invitationInput("link-only"), guestName, email: null, phoneNumber };
}

// Guests without an email cannot be found by address during cleanup, so record their IDs.
async function trackGuest(created: CreatedInvitationDto): Promise<string> {
  const { user_id: userId } = await prisma.invitation.findUniqueOrThrow({
    where: { id: created.id },
    select: { user_id: true },
  });
  assert.ok(userId);
  userIds.push(userId);
  return userId;
}

async function createCookie(level: UserLevel): Promise<string> {
  const user = await prisma.user.create({
    data: {
      full_name: "Creation auth fixture",
      email: `create-auth-${level}-${runId}@example.invalid`,
      level,
    },
  });
  userIds.push(user.id);
  const session = await prisma.session.create({
    data: {
      user_id: user.id,
      refresh_token_hash: "creation-test-only",
      expires_at: now().add(1, "hour").toDate(),
    },
  });
  const tokens = await issueTokens(session);
  const name = process.env.AUTH_TEST_PRODUCTION === "true" ? "__Host-access_token" : "access_token";
  return `${name}=${tokens.accessToken}`;
}

before(async () => {
  venue = await addressService.create(venueInput);
  addressIds.push(venue.id);
  const legacy = await prisma.address.create({
    data: {
      name: `Legacy venue ${runId}`,
      address_text: "Original legacy text",
      event_at: new Date("2027-06-12T11:00:00Z"),
    },
  });
  legacyId = legacy.id;
  addressIds.push(legacy.id);
  adminCookie = await createCookie(UserLevel.Admin);
  guestCookie = await createCookie(UserLevel.Guest);
});

after(async () => {
  try {
    const guests = await prisma.user.findMany({
      where: { email: { in: emails } },
      select: { id: true },
    });
    const ids = [...userIds, ...guests.map((guest) => guest.id)];
    await prisma.wish.deleteMany({ where: { invitation: { user_id: { in: ids } } } });
    await prisma.invitation.deleteMany({ where: { user_id: { in: ids } } });
    await prisma.session.deleteMany({ where: { user_id: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await prisma.address.deleteMany({ where: { id: { in: addressIds } } });
  } finally {
    emailSender.mock.restore();
    await prisma.$disconnect();
  }
});

test("saved venues round trip structured details and legacy addresses remain readable", async () => {
  const addresses = await addressService.list();
  const saved = addresses.items.find((address) => address.id === venue.id);
  assert.deepEqual(saved, { ...venueInput, id: venue.id, eventAt: "2027-06-12T11:00:00.000Z" });
  const legacy = addresses.items.find((address) => address.id === legacyId);
  assert.ok(legacy);
  assert.equal(legacy.addressText, "Original legacy text");
  assert.equal(legacy.city, null);
  assert.equal(legacy.latitude, null);
});

test("created admins have hashed login credentials and contacts cannot be reused", async () => {
  const input = invitationInput("new-admin");
  const password = "a test password with spaces ";
  const user = await createUser({
    fullName: input.guestName,
    email: input.email,
    phoneNumber: null,
    level: UserLevel.Admin,
    password,
  });
  const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  assert.ok(stored.password_hash);
  assert.notEqual(stored.password_hash, password);
  assert.ok(await verifyPassword(stored.password_hash, password));
  assert.equal("password_hash" in user, false);
  await assert.rejects(
    createUser({
      fullName: "Duplicate",
      email: input.email.toUpperCase(),
      phoneNumber: null,
      level: UserLevel.Guest,
    }),
    UserContactConflict,
  );
  await assert.rejects(invitationService.create(input), InvitationCreationError);
});

test("a separately created guest can receive one invitation per venue", async () => {
  const input = invitationInput("new-user-guest");
  const guest = await createUser({
    fullName: input.guestName,
    email: input.email,
    phoneNumber: input.phoneNumber,
    level: UserLevel.Guest,
  });
  const stored = await prisma.user.findUniqueOrThrow({ where: { id: guest.id } });
  assert.equal(stored.password_hash, null);
  await invitationService.create(input);
  const invitation = await prisma.invitation.findFirstOrThrow({
    where: { user_id: guest.id, address_id: input.addressId },
  });
  assert.equal(invitation.user_id, guest.id);
  assert.equal(await prisma.user.count({ where: { email: input.email } }), 1);
  await assert.rejects(
    invitationService.create(input),
    (error: unknown) =>
      error instanceof InvitationCreationError && error.reason === "duplicateInvitation",
  );
});

test("one guest has independent invitations at different venues", async () => {
  const input = invitationInput("multiple-venues");
  const first = await invitationService.create(input);
  const second = await invitationService.create({ ...input, addressId: legacyId });
  assert.notEqual(first.code, second.code);
  assert.equal(await prisma.user.count({ where: { email: input.email } }), 1);
  const saved = await prisma.invitation.findMany({ where: { user: { email: input.email } } });
  assert.equal(saved.length, 2);
  assert.equal(saved[0].user_id, saved[1].user_id);

  await prisma.invitation.update({
    where: { id: first.id },
    data: { status: "accepted", guest_count: 2, admin_note: "First venue only" },
  });
  const firstGuest = await invitationService.getByCode(first.code);
  const secondGuest = await invitationService.getByCode(second.code);
  assert.equal(firstGuest?.address.id, venue.id);
  assert.equal(firstGuest?.status, "accepted");
  assert.equal(secondGuest?.address.id, legacyId);
  assert.equal(secondGuest?.status, "pending");
  assert.equal(secondGuest?.guestCount, 0);
  const unchanged = await prisma.invitation.findUniqueOrThrow({ where: { id: second.id } });
  assert.equal(unchanged.admin_note, null);
});

test("concurrent invitations at different venues reuse an existing guest", async () => {
  const input = invitationInput("concurrent-venues");
  await createUser({
    fullName: input.guestName,
    email: input.email,
    phoneNumber: input.phoneNumber,
    level: UserLevel.Guest,
  });
  const created = await Promise.all([
    invitationService.create(input),
    invitationService.create({ ...input, addressId: legacyId }),
  ]);
  assert.equal(new Set(created.map((invitation) => invitation.code)).size, 2);
  assert.equal(await prisma.user.count({ where: { email: input.email } }), 1);
});

test("venue creation saves geocoded coordinates and preserves the entered address", async (context) => {
  const coordinates = { latitude: 51.5201601, longitude: -0.1603064 };
  const geocode = context.mock.method(geoapifyService, "geocode", async () => coordinates);
  const input = {
    ...venueInput,
    name: `Geocoded venue ${runId}`,
    latitude: null,
    longitude: null,
  };
  const created = await addressService.create(input);
  addressIds.push(created.id);
  assert.equal(geocode.mock.callCount(), 1);
  assert.equal(geocode.mock.calls[0].arguments[0], input.addressText);
  assert.equal(created.addressText, input.addressText);
  assert.equal(created.addressLine1, input.addressLine1);
  assert.equal(created.latitude, coordinates.latitude);
  assert.equal(created.longitude, coordinates.longitude);
  const stored = await prisma.address.findUniqueOrThrow({ where: { id: created.id } });
  assert.equal(stored.latitude, coordinates.latitude);
  assert.equal(stored.longitude, coordinates.longitude);
  assert.equal(stored.address_text, input.addressText);
});

test("manual coordinates including zero bypass geocoding", async (context) => {
  const geocode = context.mock.method(geoapifyService, "geocode", async () => {
    throw new Error("Manual coordinates must not call Geoapify.");
  });
  const created = await addressService.create({
    ...venueInput,
    name: `Manual venue ${runId}`,
    latitude: 0,
    longitude: 0,
  });
  addressIds.push(created.id);
  assert.equal(geocode.mock.callCount(), 0);
  assert.equal(created.latitude, 0);
  assert.equal(created.longitude, 0);
});

test("failed geocoding leaves no venue in the database", async (context) => {
  const geocode = context.mock.method(geoapifyService, "geocode");
  const input = {
    ...venueInput,
    name: `Failed geocoding ${runId}`,
    latitude: null,
    longitude: null,
  };
  for (const reason of ["notFound", "unavailable"] as const) {
    geocode.mock.mockImplementation(async () => {
      throw new AddressGeocodingError(reason);
    });
    await assert.rejects(
      addressService.create(input),
      (error: unknown) => error instanceof AddressGeocodingError && error.reason === reason,
    );
    assert.equal(await prisma.address.count({ where: { name: input.name } }), 0);
  }
});

test("creating an invitation persists a unique code and exposes the selected venue, message and inviter", async () => {
  const input: CreateInvitationInput = {
    ...invitationInput("roundtrip"),
    inviterName: "Ông Nguyễn Văn An\nBà Trần Thị Bình",
  };
  const created = await invitationService.create(input);
  assert.match(created.code, /^[A-Z0-9]{6}$/);
  assert.notEqual(created.id, created.code);
  assert.equal(created.status, "pending");
  assert.equal(created.email, input.email);
  assert.deepEqual(created.address, venue);
  const publicInvitation = await invitationService.getByCode(created.code);
  assert.ok(publicInvitation);
  assert.equal(publicInvitation.guest.fullName, input.guestName);
  assert.deepEqual(Object.keys(publicInvitation.guest), ["fullName"]);
  assert.equal(publicInvitation.guestCount, 0);
  assert.equal(publicInvitation.personalMessage, input.personalMessage);
  assert.equal(created.inviterName, input.inviterName);
  assert.equal(publicInvitation.inviterName, input.inviterName);
  assert.deepEqual(publicInvitation.address, venue);
  assert.equal((await invitationService.validateCode(created.code)).isValid, true);
  assert.deepEqual(await invitationService.getByCode(created.code.toLowerCase()), publicInvitation);
  assert.equal(await invitationService.getByCode(created.id), null);
  assert.equal((await invitationService.validateCode("ABC-12")).isValid, false);
});

test("a code collision retries atomically without creating an extra guest", async (context) => {
  const existing = await invitationService.create(invitationInput("collision-existing"));
  const nextCode = invitationCodeGenerator.generate();
  const generate = context.mock.method(invitationCodeGenerator, "generate", () => nextCode);
  generate.mock.mockImplementationOnce(() => existing.code);
  try {
    const input = invitationInput("collision-retry");
    const created = await invitationService.create(input);
    assert.equal(created.code, nextCode);
    assert.equal(generate.mock.callCount(), 2);
    assert.equal(await prisma.user.count({ where: { email: input.email } }), 1);
    assert.equal(await prisma.invitation.count({ where: { user: { email: input.email } } }), 1);
  } finally {
    generate.mock.restore();
  }
});

test("creation sends the saved invitation exactly once after the transaction commits", async (context) => {
  const input = invitationInput("email-sent");
  const send = context.mock.method(
    brevoService,
    "sendInvitation",
    async (created: CreatedInvitationDto) => {
      const stored = await prisma.invitation.findUniqueOrThrow({ where: { id: created.id } });
      assert.equal(stored.code, created.code);
      assert.equal(created.email, input.email);
      assert.deepEqual(created.address, venue);
      return "<accepted-message>";
    },
  );
  const created = await invitationService.create(input);
  assert.equal(send.mock.callCount(), 1);
  assert.deepEqual(send.mock.calls[0].arguments[0], created);
  assert.match(send.mock.calls[0].arguments[1] ?? "", /^[0-9a-f-]{36}$/);
});

test("an email failure keeps the saved invitation and does not retry sending", async (context) => {
  const input = invitationInput("email-failed");
  const send = context.mock.method(brevoService, "sendInvitation", async () => {
    throw new BrevoEmailError("provider");
  });
  const created = await invitationService.create(input);
  assert.equal(send.mock.callCount(), 1);
  const list = await invitationService.list({ page: 1, pageSize: 100 });
  const item = list.items.find((item) => item.code === created.code);
  assert.equal(item?.emailStatus, "failed");
  assert.equal(item?.emailError, "provider");
  assert.equal(item?.canResendEmail, true);
  assert.equal(await prisma.invitation.count({ where: { id: created.id } }), 1);
  assert.equal((await invitationService.getByCode(created.code))?.code, created.code);
});

test("admins can resend accepted emails and recover stale attempts without overlapping sends", async (context) => {
  const created = await invitationService.create(invitationInput("email-resend"));
  const send = context.mock.method(brevoService, "sendInvitation", async () => "<resent-message>");
  const listItem = async () => {
    const list = await invitationService.list({ page: 1, pageSize: 100 });
    return list.items.find((item) => item.code === created.code);
  };
  const accepted = await listItem();
  assert.equal(accepted?.emailStatus, "accepted");
  assert.equal(accepted?.canResendEmail, true);
  assert.equal(await invitationEmailService.send(created.code, false), false);

  let overlappingAttempt: boolean | undefined;
  let pending: Awaited<ReturnType<typeof listItem>>;
  send.mock.mockImplementationOnce(async () => {
    pending = await listItem();
    overlappingAttempt = await invitationEmailService.send(created.code, true);
    return "<resent-message>";
  });
  assert.equal(await invitationEmailService.send(created.code, true), true);
  assert.equal(pending?.emailStatus, "pending");
  assert.equal(pending?.canResendEmail, false);
  assert.equal(overlappingAttempt, false);
  assert.equal(send.mock.callCount(), 1);

  const staleAttemptedAt = now().subtract(2, "minute").toDate();
  await prisma.invitation.update({
    where: { id: created.id },
    data: { email_status: "pending", email_attempted_at: staleAttemptedAt },
  });
  const stale = await listItem();
  assert.equal(stale?.emailStatus, "unconfirmed");
  assert.equal(stale?.canResendEmail, true);
  assert.equal(await invitationEmailService.send(created.code, true), true);
  assert.equal(send.mock.callCount(), 2);

  const expiredAt = now().subtract(1, "minute").toDate();
  await prisma.invitation.update({
    where: { id: created.id },
    data: { expires_at: expiredAt },
  });
  assert.equal((await listItem())?.canResendEmail, false);
  assert.equal(await invitationEmailService.send(created.code, true), false);
  assert.equal(send.mock.callCount(), 2);
});

test("guests without contacts get separate links under the same name and no email", async () => {
  const guestName = "Cô Lan và gia đình";
  const sendCount = emailSender.mock.callCount();
  const first = await invitationService.create(linkOnlyInput(guestName));
  const firstGuestId = await trackGuest(first);
  const second = await invitationService.create(linkOnlyInput(guestName));
  const secondGuestId = await trackGuest(second);
  assert.notEqual(first.code, second.code);
  assert.notEqual(firstGuestId, secondGuestId);
  assert.equal(first.email, null);

  const list = await invitationService.list({ page: 1, pageSize: 100 });
  const item = list.items.find((item) => item.code === first.code);
  assert.equal(item?.email, null);
  assert.equal(item?.phoneNumber, null);
  assert.equal(item?.emailStatus, null);
  assert.equal(item?.emailError, null);
  assert.equal(item?.canShare, true);
  assert.equal(item?.canResendEmail, false);
  assert.equal(await invitationEmailService.send(first.code, true), false);
  assert.equal(emailSender.mock.callCount(), sendCount);
  const stored = await prisma.invitation.findUniqueOrThrow({ where: { id: first.id } });
  assert.equal(stored.email_status, null);
  assert.equal(stored.email_attempt_id, null);

  // An email guest created afterwards must not be matched to a guest without one.
  const withEmail = await invitationService.create({ ...invitationInput("after-link"), guestName });
  assert.notEqual(await trackGuest(withEmail), firstGuestId);
  assert.equal(emailSender.mock.callCount(), sendCount + 1);
});

test("a guest without contacts can respond, send a wish and check in once", async () => {
  const created = await invitationService.create(linkOnlyInput("Cô Lan và gia đình"));
  await trackGuest(created);
  assert.equal(
    (await invitationService.getByCode(created.code))?.guest.fullName,
    "Cô Lan và gia đình",
  );
  await rsvpService.create({ code: created.code, attendance: "yes", guestCount: 3 });
  await wishService.create({ code: created.code, content: "Chúc hai cháu hạnh phúc!" });
  const ticket = await invitationTicketService.getByCode(created.code);
  assert.ok(ticket);
  assert.equal(ticket.invitation.guestCount, 3);
  assert.equal(ticket.invitation.wishes.length, 1);
  const checkedIn = await invitationTicketService.verifyForAdmin(ticket.qrValue);
  assert.equal(checkedIn.isValid, true);
  assert.equal((await invitationService.getByCode(created.code))?.status, "attended");
});

test("voided and expired invitations cannot be shared from the list", async () => {
  const created = await invitationService.create(linkOnlyInput("Share eligibility"));
  await trackGuest(created);
  const canShare = async (): Promise<boolean | undefined> => {
    const list = await invitationService.list({ page: 1, pageSize: 100, category: "all" });
    return list.items.find((item) => item.code === created.code)?.canShare;
  };
  assert.equal(await canShare(), true);
  await prisma.invitation.update({
    where: { id: created.id },
    data: { expires_at: now().subtract(1, "minute").toDate() },
  });
  assert.equal(await canShare(), false);
  await prisma.invitation.update({
    where: { id: created.id },
    data: { expires_at: now().add(1, "day").toDate(), voided_at: now().toDate() },
  });
  assert.equal(await canShare(), false);
});

test("a phone without an email reuses only the guest with the same name", async () => {
  const phoneNumber = `phone-${runId}`;
  const input = linkOnlyInput("Chú Ba", phoneNumber);
  const first = await invitationService.create(input);
  const guestId = await trackGuest(first);
  const second = await invitationService.create({ ...input, addressId: legacyId });
  assert.equal(await trackGuest(second), guestId);

  const rejects = async (
    attempt: CreateInvitationInput,
    reason: InvitationCreationError["reason"],
    fields: string[],
  ): Promise<void> => {
    await assert.rejects(invitationService.create(attempt), (error: unknown) => {
      assert.ok(error instanceof InvitationCreationError);
      assert.equal(error.reason, reason);
      assert.deepEqual(error.fields, fields);
      return true;
    });
  };
  await rejects(input, "duplicateInvitation", ["addressId"]);
  await rejects({ ...input, guestName: "Cô Tư" }, "contactConflict", ["phoneNumber"]);
  const { email } = invitationInput("phone-owner");
  await rejects({ ...input, email }, "contactConflict", ["phoneNumber"]);
  assert.equal(await prisma.user.count({ where: { phone_number: phoneNumber } }), 1);
});

test("the database requires an email for administrators only", async () => {
  await assert.rejects(
    prisma.user.create({ data: { full_name: "Admin without email", level: UserLevel.Admin } }),
    /users_admin_email_check/,
  );
  const guest = await prisma.user.create({ data: { full_name: "Guest without email" } });
  userIds.push(guest.id);
  await assert.rejects(
    prisma.user.update({ where: { id: guest.id }, data: { level: UserLevel.Admin } }),
    /users_admin_email_check/,
  );
});

test("repeated code collisions stop retrying and roll back the guest", async (context) => {
  const existing = await invitationService.create(invitationInput("collision-exhausted-existing"));
  const generate = context.mock.method(invitationCodeGenerator, "generate", () => existing.code);
  try {
    const input = invitationInput("collision-exhausted");
    const sendCount = emailSender.mock.callCount();
    await assert.rejects(invitationService.create(input), /unique invitation code/);
    assert.equal(emailSender.mock.callCount(), sendCount);
    assert.equal(generate.mock.callCount(), 5);
    assert.equal(await prisma.user.count({ where: { email: input.email } }), 0);
  } finally {
    generate.mock.restore();
  }
});

test("invalid venue or past deadline leaves the contact available for a valid creation", async () => {
  const input = invitationInput("rollback");
  await assert.rejects(
    invitationService.create({ ...input, addressId: "missing-venue" }),
    (error: unknown) =>
      error instanceof InvitationCreationError && error.reason === "addressNotFound",
  );
  await assert.rejects(
    invitationService.create({ ...input, expiresAt: "2000-01-01T00:00:00Z" }),
    (error: unknown) =>
      error instanceof InvitationCreationError && error.reason === "expiredDeadline",
  );
  const created = await invitationService.create(input);
  assert.equal(created.email, input.email);
});

test("duplicate contact and concurrent creation produce only one invitation", async () => {
  const input = invitationInput("concurrent");
  const beforeList = await invitationService.list({ page: 1, pageSize: 100 });
  const results = await Promise.allSettled([
    invitationService.create(input),
    invitationService.create(input),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  const rejected = results.find((result) => result.status === "rejected");
  assert.ok(rejected?.status === "rejected");
  assert.ok(rejected.reason instanceof InvitationCreationError);
  assert.equal(rejected.reason.reason, "duplicateInvitation");
  const afterList = await invitationService.list({ page: 1, pageSize: 100 });
  assert.equal(afterList.pagination.totalItems, beforeList.pagination.totalItems + 1);
});

test("HTTP creation requires an admin session and trusted origin, and validates bodies", {
  skip: !process.env.AUTH_TEST_BASE_URL,
}, async () => {
  const baseUrl = process.env.AUTH_TEST_BASE_URL ?? "http://localhost:3000";
  for (const endpoint of ["/api/addresses", "/api/invitations", "/api/users"]) {
    const url = `${baseUrl}${endpoint}`;
    assert.equal((await fetch(url, { method: "POST" })).status, 401);
    assert.equal(
      (await fetch(url, { method: "POST", headers: { Cookie: guestCookie } })).status,
      401,
    );
    assert.equal(
      (await fetch(url, { method: "POST", headers: { Cookie: adminCookie } })).status,
      403,
    );
    const headers = {
      Cookie: adminCookie,
      Origin: new URL(baseUrl).origin,
      "Content-Type": "application/json",
    };
    assert.equal((await fetch(url, { method: "POST", headers, body: "bad-json" })).status, 400);
    assert.equal((await fetch(url, { method: "POST", headers, body: "{}" })).status, 400);
    assert.equal(
      (
        await fetch(url, {
          method: "POST",
          headers: { ...headers, Origin: "https://untrusted.example.invalid" },
          body: "{}",
        })
      ).status,
      403,
    );
  }
  const listUrl = `${baseUrl}/api/addresses`;
  assert.equal((await fetch(listUrl)).status, 401);
  assert.equal((await fetch(listUrl, { headers: { Cookie: guestCookie } })).status, 401);
  const response = await fetch(listUrl, { headers: { Cookie: adminCookie } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.ok(response.headers.get("vary")?.includes("Cookie"));
});

test("HTTP creates a link for a guest without contacts and refuses to email it", {
  skip: !process.env.AUTH_TEST_BASE_URL,
}, async () => {
  const baseUrl = process.env.AUTH_TEST_BASE_URL ?? "http://localhost:3000";
  const headers = {
    Cookie: adminCookie,
    Origin: new URL(baseUrl).origin,
    "Content-Type": "application/json",
  };
  const guestName = "Cô Lan và gia đình";
  const response = await fetch(`${baseUrl}/api/invitations`, {
    method: "POST",
    headers,
    body: JSON.stringify({ ...linkOnlyInput(guestName), personalMessage: null }),
  });
  assert.equal(response.status, 201);
  const { data: created }: { data: CreatedInvitationDto } = await response.json();
  await trackGuest(created);
  assert.equal(created.email, null);
  const resend = await fetch(`${baseUrl}/api/invitation-email/${created.code}`, {
    method: "POST",
    headers,
  });
  assert.equal(resend.status, 409);
  const page = await fetch(`${baseUrl}/invitation/${created.code}`);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.ok(html.includes(guestName));
  assert.ok(html.includes("Sự hiện diện của bạn"));
});

test("HTTP creates a venue then invitation and renders its real address and guest", {
  skip: !process.env.AUTH_TEST_BASE_URL,
}, async () => {
  const baseUrl = process.env.AUTH_TEST_BASE_URL ?? "http://localhost:3000";
  const headers = {
    Cookie: adminCookie,
    Origin: new URL(baseUrl).origin,
    "Content-Type": "application/json",
  };
  const addressResponse = await fetch(`${baseUrl}/api/addresses`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      ...venueInput,
      name: "HTTP creation venue",
    }),
  });
  assert.equal(addressResponse.status, 201);
  const { data: address }: { data: AddressDto } = await addressResponse.json();
  addressIds.push(address.id);
  assert.equal(address.latitude, venueInput.latitude);
  assert.equal(address.longitude, venueInput.longitude);
  const input = { ...invitationInput("http"), addressId: address.id };
  const response = await fetch(`${baseUrl}/api/invitations`, {
    method: "POST",
    headers,
    body: JSON.stringify(input),
  });
  assert.equal(response.status, 201);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.ok(response.headers.get("vary")?.includes("Cookie"));
  const { data: created }: { data: CreatedInvitationDto } = await response.json();
  assert.match(created.code, /^[A-Z0-9]{6}$/);
  assert.equal(created.guestName, input.guestName);
  assert.deepEqual(created.address, address);
  const duplicate = await fetch(`${baseUrl}/api/invitations`, {
    method: "POST",
    headers,
    body: JSON.stringify(input),
  });
  assert.equal(duplicate.status, 409);
  const html = await fetch(`${baseUrl}/invitation/${created.code}`).then((result) => result.text());
  for (const text of [
    input.guestName,
    address.name,
    "Sảnh Hoa Sen",
    "3A",
    "Cổng B",
    input.personalMessage ?? "",
  ])
    assert.ok(html.includes(text), text);
  assert.ok(!html.includes(input.email), "Public invitation does not expose the guest email.");
  const publicUrl = `${baseUrl}/api/invitations`;
  const lookup = await fetch(`${publicUrl}/${created.code}`, { headers: guestApiHeaders });
  assert.equal(lookup.status, 200);
  const { data: publicInvitation } = await lookup.json();
  assert.equal(publicInvitation.code, created.code);
  assert.equal(publicInvitation.guest.fullName, input.guestName);
  assert.equal(
    (await fetch(`${publicUrl}/${created.id}`, { headers: guestApiHeaders })).status,
    404,
  );
  for (const code of [created.code, created.code.toLowerCase()]) {
    const validation = await fetch(`${publicUrl}/validate`, {
      method: "POST",
      headers: { ...guestApiHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    assert.equal(validation.status, 200);
    assert.deepEqual(await validation.json(), { data: { isValid: true } });
  }
  for (const code of ["ABC12", "ABC1234", "ABC-12", "ß1234"]) {
    const validation = await fetch(`${publicUrl}/validate`, {
      method: "POST",
      headers: { ...guestApiHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    assert.equal(validation.status, 400, code);
    const body = await validation.json();
    assert.equal(body.error.details[0].field, "code");
  }
});

test("HTTP allows admin resends across delivery statuses and applies authenticated Brevo events", {
  skip: process.env.BREVO_EMAIL_E2E !== "true",
}, async () => {
  const baseUrl = process.env.AUTH_TEST_BASE_URL;
  const secret = process.env.BREVO_WEBHOOK_SECRET;
  assert.ok(baseUrl);
  assert.ok(secret);
  const listUrl = `${baseUrl}/api/invitations`;
  const webhookUrl = `${baseUrl}/api/webhooks/brevo`;
  const headers = {
    Cookie: adminCookie,
    Origin: new URL(baseUrl).origin,
    "Content-Type": "application/json",
  };
  const create = async (label: string): Promise<CreatedInvitationDto> => {
    const response = await fetch(listUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(invitationInput(label)),
    });
    assert.equal(response.status, 201);
    return (await response.json()).data;
  };
  const listItem = async (code: string) => {
    const response = await fetch(`${listUrl}?pageSize=100`, { headers });
    assert.equal(response.status, 200);
    const { data }: { data: InvitationListDto } = await response.json();
    const item = data.items.find((item) => item.code === code);
    assert.ok(item);
    return item;
  };
  const webhook = (body: string, authorization = `Bearer ${secret}`) =>
    fetch(webhookUrl, {
      method: "POST",
      headers: { Authorization: authorization, "Content-Type": "application/json" },
      body,
    });
  const event = (attemptId: string | null, event: string) =>
    JSON.stringify({
      event,
      "X-Mailin-custom": `invitation-attempt:${attemptId}`,
      "message-id": `invitation-attempt:${attemptId}@example.invalid`,
    });
  const attempt = (id: string) =>
    prisma.invitation.findUniqueOrThrow({ where: { id }, select: { email_attempt_id: true } });

  const created = await create("email-e2e");
  const failed = await listItem(created.code);
  assert.equal(failed.emailStatus, "failed");
  assert.equal(failed.canResendEmail, true);
  const firstAttempt = await attempt(created.id);
  assert.ok(firstAttempt.email_attempt_id);
  const resendUrl = `${baseUrl}/api/invitation-email/${created.code}`;
  assert.equal((await fetch(resendUrl, { method: "POST" })).status, 401);
  assert.equal(
    (
      await fetch(resendUrl, {
        method: "POST",
        headers: { ...headers, Cookie: guestCookie },
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await fetch(resendUrl, {
        method: "POST",
        headers: { ...headers, Origin: "https://untrusted.example.invalid" },
      })
    ).status,
    403,
  );
  assert.equal((await fetch(resendUrl, { method: "POST", headers })).status, 200);
  assert.equal((await listItem(created.code)).emailStatus, "accepted");
  const secondAttempt = await attempt(created.id);
  assert.ok(secondAttempt.email_attempt_id);
  assert.notEqual(firstAttempt.email_attempt_id, secondAttempt.email_attempt_id);
  assert.equal((await webhook(event(firstAttempt.email_attempt_id, "delivered"))).status, 204);
  assert.equal(
    (await webhook(event(secondAttempt.email_attempt_id, "delivered"), "Bearer wrong")).status,
    401,
  );
  assert.equal((await webhook("bad-json")).status, 400);
  assert.equal((await webhook("x".repeat(16_385))).status, 413);
  assert.equal((await listItem(created.code)).emailStatus, "accepted");
  for (const name of ["delivered", "delivered", "request", "hard_bounce"]) {
    assert.equal((await webhook(event(secondAttempt.email_attempt_id, name))).status, 204);
  }
  assert.equal((await listItem(created.code)).emailStatus, "delivered");
  assert.equal((await listItem(created.code)).canResendEmail, true);
  assert.equal((await fetch(resendUrl, { method: "POST", headers })).status, 200);
  assert.equal((await webhook(event(secondAttempt.email_attempt_id, "delivered"))).status, 204);
  assert.equal((await listItem(created.code)).emailStatus, "accepted");

  const ambiguous = await create("email-ambiguous");
  assert.equal((await listItem(ambiguous.code)).emailStatus, "unconfirmed");
  assert.equal((await listItem(ambiguous.code)).canResendEmail, true);
  const beforeAmbiguousResend = await attempt(ambiguous.id);
  assert.equal(
    (
      await fetch(`${baseUrl}/api/invitation-email/${ambiguous.code}`, {
        method: "POST",
        headers,
      })
    ).status,
    200,
  );
  const ambiguousAttempt = await attempt(ambiguous.id);
  assert.ok(ambiguousAttempt.email_attempt_id);
  assert.notEqual(ambiguousAttempt.email_attempt_id, beforeAmbiguousResend.email_attempt_id);
  assert.equal(
    (await webhook(event(ambiguousAttempt.email_attempt_id, "hard_bounce"))).status,
    204,
  );
  const bounced = await listItem(ambiguous.code);
  assert.equal(bounced.emailStatus, "bounced");
  assert.equal(bounced.emailError, "hard_bounce");
  assert.equal(bounced.canResendEmail, true);

  const browserModule = process.env.BREVO_E2E_PLAYWRIGHT;
  if (browserModule) {
    const { chromium } = await import(browserModule);
    const browser = await chromium.launch({
      channel: process.env.BREVO_E2E_BROWSER ?? "msedge",
    });
    try {
      const browserInvite = await create("email-e2e-browser");
      const page = await browser.newPage({ viewport: { width: 1024, height: 1440 } });
      const cookieSeparator = adminCookie.indexOf("=");
      await page.context().addCookies([
        {
          name: adminCookie.slice(0, cookieSeparator),
          value: adminCookie.slice(cookieSeparator + 1),
          url: baseUrl,
        },
      ]);
      await page.goto(`${baseUrl}/dashboard/invitations`);
      const row = page.getByRole("row").filter({ hasText: browserInvite.code });
      await page.getByRole("columnheader", { name: "Email", exact: true }).waitFor();
      await row.getByRole("cell", { name: browserInvite.email, exact: true }).waitFor();
      await page.getByRole("columnheader", { name: "Trạng thái email", exact: true }).waitFor();
      await row.getByText("Gửi thất bại", { exact: true }).waitFor();
      assert.equal(await row.getByRole("button", { name: "Gửi lại email" }).count(), 0);
      const actions = row.getByRole("button", { name: /^Thao tác cho / });
      await actions.scrollIntoViewIfNeeded();
      const canClickWithoutPageScroll = await actions.evaluate((button: HTMLElement) => {
        const { x, y, width, height, right } = button.getBoundingClientRect();
        const viewportWidth = document.documentElement.clientWidth;
        const tableContainer = button.closest('[data-slot="table-container"]');
        const table = button.closest("table");
        const tableRow = button.closest("tr");
        const hitTarget = document.elementFromPoint(x + width / 2, y + height / 2);
        return (
          document.documentElement.scrollWidth <= viewportWidth &&
          tableContainer instanceof HTMLElement &&
          table instanceof HTMLTableElement &&
          tableRow instanceof HTMLTableRowElement &&
          getComputedStyle(table).display === "table" &&
          getComputedStyle(tableRow).display === "table-row" &&
          right <= viewportWidth &&
          button.contains(hitTarget)
        );
      });
      assert.ok(
        canClickWithoutPageScroll,
        "Row actions stay clickable after scrolling the table in a portrait viewport.",
      );
      await actions.click();
      await page.getByRole("menuitem", { name: /^Xem lời chúc của / }).click();
      const wishes = page.getByRole("dialog", { name: "Lời chúc của khách" });
      await wishes.waitFor();
      await page.keyboard.press("Escape");
      await wishes.waitFor({ state: "hidden" });
      assert.equal(
        await actions.evaluate((button: HTMLElement) => button === document.activeElement),
        true,
      );
      await actions.click();
      await page.getByRole("menuitem", { name: "Gửi lại email", exact: true }).click();
      await row.getByText("Đã gửi", { exact: true }).waitFor();
      const browserAttempt = await attempt(browserInvite.id);
      assert.ok(browserAttempt.email_attempt_id);
      assert.equal(
        (await webhook(event(browserAttempt.email_attempt_id, "delivered"))).status,
        204,
      );
      assert.equal((await listItem(browserInvite.code)).emailStatus, "delivered");
      await page.reload();
      await row.getByText("Đã gửi", { exact: true }).waitFor();
      await actions.click();
      const resend = page.getByRole("menuitem", { name: "Gửi lại email", exact: true });
      assert.equal(await resend.isEnabled(), true);
      page.once("dialog", (dialog: { accept(): Promise<void> }) => dialog.accept());
      const resendResponse = page.waitForResponse(
        (response: { url(): string; request(): { method(): string } }) =>
          response.url() === `${baseUrl}/api/invitation-email/${browserInvite.code}` &&
          response.request().method() === "POST",
      );
      await resend.click();
      assert.equal((await resendResponse).status(), 200);
      assert.notEqual(
        (await attempt(browserInvite.id)).email_attempt_id,
        browserAttempt.email_attempt_id,
      );
    } finally {
      await browser.close();
    }
  }
});

test("HTTP geocodes a real address and saves the provider coordinates", {
  skip: !process.env.AUTH_TEST_BASE_URL || process.env.GEOAPIFY_TEST_LIVE !== "true",
}, async () => {
  const baseUrl = process.env.AUTH_TEST_BASE_URL ?? "http://localhost:3000";
  const headers = {
    Cookie: adminCookie,
    Origin: new URL(baseUrl).origin,
    "Content-Type": "application/json",
  };
  const input = {
    ...venueInput,
    name: `Live geocoding venue ${runId}`,
    addressText: "38 Upper Montagu Street, Westminster W1H 1LJ, United Kingdom",
    addressLine1: "38 Upper Montagu Street",
    addressLine2: null,
    postalCode: "W1H 1LJ",
    city: "Westminster",
    country: "United Kingdom",
    latitude: null,
    longitude: null,
  };
  const response = await fetch(`${baseUrl}/api/addresses`, {
    method: "POST",
    headers,
    body: JSON.stringify(input),
  });
  assert.equal(response.status, 201);
  const { data: address }: { data: AddressDto } = await response.json();
  addressIds.push(address.id);
  assert.ok(address.latitude !== null && address.latitude > 51.5 && address.latitude < 51.53);
  assert.ok(address.longitude !== null && address.longitude > -0.18 && address.longitude < -0.14);
  assert.equal(address.addressText, input.addressText);
  const stored = await prisma.address.findUniqueOrThrow({ where: { id: address.id } });
  assert.equal(stored.latitude, address.latitude);
  assert.equal(stored.longitude, address.longitude);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.ok(response.headers.get("vary")?.includes("Cookie"));
  const responseText = JSON.stringify(address);
  assert.ok(!responseText.includes("apiKey"));
  assert.ok(!responseText.includes(process.env.GEOAPIFY_API_KEY ?? "missing-test-key"));
});

test("HTTP refuses city-only geocoding and supports retrying with manual coordinates", {
  skip: !process.env.AUTH_TEST_BASE_URL || process.env.GEOAPIFY_TEST_LIVE !== "true",
}, async () => {
  const baseUrl = process.env.AUTH_TEST_BASE_URL ?? "http://localhost:3000";
  const headers = {
    Cookie: adminCookie,
    Origin: new URL(baseUrl).origin,
    "Content-Type": "application/json",
  };
  const input = {
    ...venueInput,
    name: `Live geocoding fallback ${runId}`,
    addressText: "London, United Kingdom",
    latitude: null,
    longitude: null,
  };
  const rejected = await fetch(`${baseUrl}/api/addresses`, {
    method: "POST",
    headers,
    body: JSON.stringify(input),
  });
  assert.equal(rejected.status, 422);
  const body = await rejected.json();
  assert.equal(body.error.code, "GEOCODING_NOT_FOUND");
  assert.equal(rejected.headers.get("cache-control"), "no-store");
  assert.ok(rejected.headers.get("vary")?.includes("Cookie"));
  assert.equal(await prisma.address.count({ where: { name: input.name } }), 0);
  const response = await fetch(`${baseUrl}/api/addresses`, {
    method: "POST",
    headers,
    body: JSON.stringify({ ...input, latitude: 51.5201601, longitude: -0.1603064 }),
  });
  assert.equal(response.status, 201);
  const { data: address }: { data: AddressDto } = await response.json();
  addressIds.push(address.id);
  assert.equal(address.latitude, 51.5201601);
  assert.equal(address.longitude, -0.1603064);
});
