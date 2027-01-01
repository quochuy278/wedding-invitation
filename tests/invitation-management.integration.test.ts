import "dotenv/config";

import assert from "node:assert/strict";
import { after, before, mock, test } from "node:test";
import { prisma } from "@/server/db/prisma";
import { issueTokens } from "@/server/features/auth/token";
import { brevoService } from "@/server/features/invitations/brevo.service";
import { InvitationCreationError } from "@/server/features/invitations/invitation.errors";
import { invitationRepository } from "@/server/features/invitations/invitation.repository";
import { invitationService } from "@/server/features/invitations/invitation.service";
import { invitationEmailService } from "@/server/features/invitations/invitation-email.service";
import { invitationTicketService } from "@/server/features/invitations/invitation-ticket.service";
import { issueInvitationTicketToken } from "@/server/features/invitations/invitation-ticket.token";
import { rsvpService } from "@/server/features/rsvps/rsvp.service";
import { wishService } from "@/server/features/wishes/wish.service";
import { UserLevel } from "@/shared/contracts/auth";
import type { UpdateInvitationManagementInput } from "@/shared/contracts/invitation";
import { now } from "@/shared/utils/date";
import { generateId } from "@/shared/utils/id";

const runId = generateId();
const emailSender = mock.method(brevoService, "sendInvitation", async () => "<management-test>");
const userIds: string[] = [];
let addressId: string;

before(async () => {
  const address = await prisma.address.create({
    data: {
      name: "Management test venue",
      address_text: "Temporary fixture",
      event_at: now().add(1, "day").toDate(),
    },
  });
  addressId = address.id;
});

after(async () => {
  try {
    await prisma.wish.deleteMany({ where: { invitation: { address_id: addressId } } });
    await prisma.invitation.deleteMany({ where: { address_id: addressId } });
    await prisma.session.deleteMany({ where: { user_id: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.address.delete({ where: { id: addressId } });
  } finally {
    emailSender.mock.restore();
    await prisma.$disconnect();
  }
});

async function createInvitation(label: string, isTest = false) {
  const created = await invitationService.create({
    guestName: label,
    email: `management-${label}-${runId}@example.invalid`,
    phoneNumber: null,
    addressId,
    expiresAt: now().add(1, "day").toISOString(),
    personalMessage: null,
    inviterName: null,
    isTest,
  });
  const stored = await prisma.invitation.findUniqueOrThrow({ where: { id: created.id } });
  assert.ok(stored.user_id);
  userIds.push(stored.user_id);
  return created;
}

test("test invitations support RSVP, wishes and check-in but never affect real counts", async () => {
  const baseline = await invitationService.list({ page: 1, pageSize: 100, addressId });
  const created = await createInvitation("test", true);
  assert.equal((await invitationService.validateCode(created.code)).isValid, true);
  assert.ok(await wishService.create({ code: created.code, content: "Test wish" }));
  assert.ok(await rsvpService.create({ code: created.code, attendance: "yes", guestCount: 9 }));
  const invitation = await invitationService.getByCode(created.code);
  assert.ok(invitation);
  const ticket = issueInvitationTicketToken(invitation);
  assert.equal((await invitationTicketService.verifyForAdmin(ticket)).isValid, true);
  const real = await invitationService.list({ page: 1, pageSize: 100, addressId });
  assert.deepEqual(real.summary, baseline.summary);
  assert.equal(
    real.items.some((item) => item.code === created.code),
    false,
  );
  const tests = await invitationService.list({
    page: 1,
    pageSize: 100,
    addressId,
    category: "test",
  });
  assert.deepEqual(tests.summary, baseline.summary);
  assert.equal(tests.items.find((item) => item.code === created.code)?.isTest, true);
  assert.equal(
    (await rsvpService.list()).some((item) => item.code === created.code),
    false,
  );
  assert.ok(await invitationService.updateManagement(created.code, { isTest: false }));
  const promoted = await invitationService.list({ page: 1, pageSize: 100, addressId });
  assert.equal(promoted.summary.acceptedGuests, baseline.summary.acceptedGuests + 9);
  assert.ok(await invitationService.updateManagement(created.code, { isTest: true }));
  assert.deepEqual(
    (await invitationService.list({ page: 1, pageSize: 100, addressId })).summary,
    baseline.summary,
  );
});

test("void excludes real RSVP counts, preserves history and blocks previously issued QR and writes", async () => {
  const baseline = await invitationService.list({ page: 1, pageSize: 100, addressId });
  const created = await createInvitation("void");
  await rsvpService.create({ code: created.code, attendance: "yes", guestCount: 3 });
  const invitation = await invitationService.getByCode(created.code);
  assert.ok(invitation);
  const ticket = issueInvitationTicketToken(invitation);
  assert.ok(await invitationService.updateManagement(created.code, { void: true }));
  const stored = await prisma.invitation.findUniqueOrThrow({ where: { id: created.id } });
  assert.ok(stored.voided_at);
  assert.equal(stored.status, "accepted");
  assert.equal(stored.guest_count, 3);
  assert.ok(await invitationService.updateManagement(created.code, { void: true }));
  assert.equal(
    (await prisma.invitation.findUniqueOrThrow({ where: { id: created.id } })).voided_at?.valueOf(),
    stored.voided_at.valueOf(),
  );
  assert.equal(await invitationService.updateManagement(created.code, { isTest: false }), false);
  assert.equal(await invitationService.getByCode(created.code), null);
  assert.equal((await invitationService.validateCode(created.code)).isValid, false);
  assert.equal(await invitationTicketService.getByCode(created.code), null);
  assert.equal((await invitationTicketService.verifyForAdmin(ticket)).isValid, false);
  assert.equal(await invitationRepository.checkIn(invitation), null);
  assert.equal(
    await rsvpService.create({ code: created.code, attendance: "yes", guestCount: 100 }),
    null,
  );
  assert.equal(await wishService.create({ code: created.code, content: "Should not save" }), null);
  assert.equal(await invitationEmailService.send(created.code, true), false);
  const real = await invitationService.list({ page: 1, pageSize: 100, addressId });
  assert.deepEqual(real.summary, baseline.summary);
  const voided = await invitationService.list({
    page: 1,
    pageSize: 100,
    addressId,
    category: "voided",
  });
  const item = voided.items.find((item) => item.code === created.code);
  assert.equal(item?.voidedAt, stored.voided_at.toISOString());
  assert.equal(item?.canResendEmail, false);
  assert.deepEqual(voided.summary, baseline.summary);
  assert.equal(
    (await rsvpService.list()).some((item) => item.code === created.code),
    false,
  );
});

test("a voided guest can receive one new invitation for the same venue", async () => {
  const baseline = await invitationService.list({ page: 1, pageSize: 100, addressId });
  const first = await createInvitation("reinvite");
  const input = {
    guestName: first.guestName,
    email: first.email,
    phoneNumber: null,
    addressId,
    expiresAt: now().add(1, "day").toISOString(),
    personalMessage: null,
    inviterName: null,
  };
  const isDuplicate = (error: unknown): boolean =>
    error instanceof InvitationCreationError && error.reason === "duplicateInvitation";
  await rsvpService.create({ code: first.code, attendance: "yes", guestCount: 3 });
  await assert.rejects(invitationService.create(input), isDuplicate);
  assert.ok(await invitationService.updateManagement(first.code, { void: true }));

  // Concurrent requests must still leave only one usable invitation.
  const results = await Promise.allSettled([
    invitationService.create(input),
    invitationService.create(input),
  ]);
  const created = results.find((result) => result.status === "fulfilled");
  const rejected = results.find((result) => result.status === "rejected");
  assert.ok(created && rejected);
  assert.ok(isDuplicate(rejected.reason));
  const second = created.value;
  assert.notEqual(second.code, first.code);
  assert.equal(await prisma.user.count({ where: { email: first.email } }), 1);
  assert.equal(await invitationService.getByCode(first.code), null);
  assert.ok(await invitationService.getByCode(second.code));

  await rsvpService.create({ code: second.code, attendance: "yes", guestCount: 2 });
  const real = await invitationService.list({ page: 1, pageSize: 100, addressId });
  assert.equal(real.summary.totalInvitations, baseline.summary.totalInvitations + 1);
  assert.equal(real.summary.acceptedGuests, baseline.summary.acceptedGuests + 2);
  const old = await prisma.invitation.findUniqueOrThrow({ where: { id: first.id } });
  assert.equal(old.guest_count, 3);

  assert.ok(await invitationService.updateManagement(second.code, { void: true }));
  const third = await invitationService.create(input);
  assert.ok(await invitationService.getByCode(third.code));
});

test("voiding a test invitation and changing one guest's invitation leave their other venue intact", async () => {
  const created = await createInvitation("other-venue", true);
  const secondAddress = await prisma.address.create({
    data: {
      name: "Other venue",
      address_text: "Temporary fixture",
      event_at: now().add(1, "day").toDate(),
    },
  });
  try {
    const second = await invitationService.create({
      guestName: created.guestName,
      email: created.email,
      phoneNumber: null,
      addressId: secondAddress.id,
      expiresAt: now().add(1, "day").toISOString(),
      personalMessage: null,
      inviterName: null,
    });
    assert.ok(await invitationService.updateManagement(created.code, { void: true }));
    assert.ok(await invitationService.getByCode(second.code));
    const all = await invitationService.list({
      page: 1,
      pageSize: 100,
      addressId,
      category: "all",
    });
    const first = all.items.find((item) => item.code === created.code);
    assert.equal(first?.isTest, true);
    assert.ok(first?.voidedAt);
    assert.equal(await prisma.user.count({ where: { email: created.email, deleted_at: null } }), 1);
  } finally {
    await prisma.invitation.deleteMany({ where: { address_id: secondAddress.id } });
    await prisma.address.delete({ where: { id: secondAddress.id } });
  }
});

test("management HTTP requires an admin, trusted origin and valid body", {
  skip: !process.env.AUTH_TEST_BASE_URL,
}, async () => {
  const baseUrl = process.env.AUTH_TEST_BASE_URL ?? "http://localhost:3000";
  const origin = process.env.AUTH_ORIGIN ?? new URL(baseUrl).origin;
  const created = await createInvitation("http");
  async function cookie(level: UserLevel): Promise<string> {
    const user = await prisma.user.create({
      data: {
        full_name: "Management auth",
        email: `management-auth-${level}-${runId}@example.invalid`,
        level,
      },
    });
    userIds.push(user.id);
    const session = await prisma.session.create({
      data: {
        user_id: user.id,
        refresh_token_hash: "test-only",
        expires_at: now().add(1, "hour").toDate(),
      },
    });
    const tokens = await issueTokens(session);
    const name =
      process.env.AUTH_TEST_PRODUCTION === "true" ? "__Host-access_token" : "access_token";
    return `${name}=${tokens.accessToken}`;
  }
  const endpoint = `${baseUrl}/api/invitation-management/${created.code}`;
  const headers = {
    origin,
    "content-type": "application/json",
    cookie: await cookie(UserLevel.Admin),
  };
  assert.equal(
    (await fetch(endpoint, { method: "PATCH", headers: { origin }, body: '{"void":true}' })).status,
    401,
  );
  assert.equal(
    (
      await fetch(endpoint, {
        method: "PATCH",
        headers: { ...headers, cookie: await cookie(UserLevel.Guest) },
        body: '{"void":true}',
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await fetch(endpoint, {
        method: "PATCH",
        headers: { ...headers, origin: "https://untrusted.invalid" },
        body: '{"void":true}',
      })
    ).status,
    403,
  );
  for (const body of ["{", '{"void":false}', '{"isTest":"true"}', '{"void":true,"isTest":true}']) {
    assert.equal((await fetch(endpoint, { method: "PATCH", headers, body })).status, 400);
  }
  for (const input of [
    { isTest: true },
    { isTest: false },
    { void: true },
    { void: true },
  ] satisfies UpdateInvitationManagementInput[]) {
    const response = await fetch(endpoint, {
      method: "PATCH",
      headers,
      body: JSON.stringify(input),
    });
    assert.equal(response.status, 204);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  }
  assert.equal(
    (await fetch(endpoint, { method: "PATCH", headers, body: '{"isTest":false}' })).status,
    404,
  );
});
