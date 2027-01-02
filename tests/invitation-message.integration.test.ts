import "dotenv/config";

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { prisma } from "@/server/db/prisma";
import { issueTokens } from "@/server/features/auth/token";
import { invitationService } from "@/server/features/invitations/invitation.service";
import { UserLevel } from "@/shared/contracts/auth";
import type { InvitationMessageDto } from "@/shared/contracts/invitation";
import { now } from "@/shared/utils/date";
import { generateId } from "@/shared/utils/id";

const runId = generateId();
const inviterName = "Bà Test Inviter";
const guestUserIds: string[] = [];
let addressId: string;

before(async () => {
  const address = await prisma.address.create({
    data: {
      name: "Message test venue",
      address_text: "Temporary fixture",
      event_at: now().add(2, "day").toDate(),
    },
  });
  addressId = address.id;
});

after(async () => {
  try {
    const invitations = await prisma.invitation.findMany({
      where: { address_id: addressId },
      select: { user_id: true },
    });
    for (const { user_id } of invitations) if (user_id) guestUserIds.push(user_id);
    await prisma.invitation.deleteMany({ where: { address_id: addressId } });
    await prisma.session.deleteMany({ where: { user_id: { in: guestUserIds } } });
    await prisma.user.deleteMany({ where: { id: { in: guestUserIds } } });
    await prisma.address.delete({ where: { id: addressId } });
  } finally {
    await prisma.$disconnect();
  }
});

async function createInvitation(
  label: string,
  options: { inviterName?: string | null; isTest?: boolean } = {},
): Promise<string> {
  const created = await invitationService.create({
    guestName: `Cô ${label} ${runId}`,
    email: null,
    phoneNumber: null,
    addressId,
    expiresAt: now().add(1, "day").toISOString(),
    personalMessage: null,
    inviterName: options.inviterName === undefined ? inviterName : options.inviterName,
    isTest: options.isTest ?? false,
  });
  return created.code;
}

async function findMessage(code: string): Promise<InvitationMessageDto | undefined> {
  const { items } = await invitationService.listMessages();
  return items.find((item) => item.code === code);
}

test("only usable invitations with an inviter can be sent", async () => {
  const sendable = await createInvitation("sendable");
  const couple = await createInvitation("couple", { inviterName: null });
  const testInvitation = await createInvitation("test", { isTest: true });
  const voided = await createInvitation("voided");
  const expired = await createInvitation("expired");
  assert.ok(await invitationService.updateManagement(voided, { void: true }));
  await prisma.invitation.update({
    where: { code: expired },
    data: { expires_at: now().subtract(1, "minute").toDate() },
  });

  const message = await findMessage(sendable);
  assert.equal(message?.guestName, `Cô sendable ${runId}`);
  assert.equal(message?.venue.name, "Message test venue");
  assert.equal(message?.sentAt, null);
  for (const code of [couple, testInvitation, voided, expired]) {
    assert.equal(await findMessage(code), undefined);
    assert.equal(await invitationService.updateMessage(code, { isSent: true }), false);
  }
  assert.equal(await invitationService.updateMessage("invalid", { isSent: true }), false);
});

test("marking a message as sent can be undone and leaves the RSVP alone", async () => {
  const code = await createInvitation("mark");
  const other = await createInvitation("other");
  assert.ok(await invitationService.updateMessage(code.toLowerCase(), { isSent: true }));
  const sent = await findMessage(code);
  assert.ok(sent?.sentAt);
  assert.equal((await findMessage(other))?.sentAt, null);
  assert.equal((await invitationService.getByCode(code))?.status, "pending");
  assert.ok(await invitationService.updateMessage(code, { isSent: false }));
  assert.equal((await findMessage(code))?.sentAt, null);
});

test("message HTTP requires an admin, trusted origin and valid body", {
  skip: !process.env.AUTH_TEST_BASE_URL,
}, async () => {
  const baseUrl = process.env.AUTH_TEST_BASE_URL ?? "http://localhost:3000";
  const origin = process.env.AUTH_ORIGIN ?? new URL(baseUrl).origin;
  const code = await createInvitation("http");
  async function cookie(level: UserLevel): Promise<string> {
    const user = await prisma.user.create({
      data: {
        full_name: "Message auth",
        email: `message-auth-${level}-${runId}@example.invalid`,
        level,
      },
    });
    guestUserIds.push(user.id);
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
  const listEndpoint = `${baseUrl}/api/invitation-messages`;
  const endpoint = `${listEndpoint}/${code}`;
  const admin = {
    origin,
    "content-type": "application/json",
    cookie: await cookie(UserLevel.Admin),
  };
  const guest = { ...admin, cookie: await cookie(UserLevel.Guest) };

  async function patch(headers: Record<string, string>, body: string): Promise<number> {
    const response = await fetch(endpoint, { method: "PATCH", headers, body });
    return response.status;
  }
  assert.equal((await fetch(listEndpoint)).status, 401);
  assert.equal((await fetch(listEndpoint, { headers: guest })).status, 401);
  const list = await fetch(listEndpoint, { headers: admin });
  assert.equal(list.status, 200);
  assert.match(list.headers.get("cache-control") ?? "", /no-store/);

  const validBody = JSON.stringify({ isSent: true });
  assert.equal(await patch({ origin }, validBody), 401);
  assert.equal(await patch(guest, validBody), 401);
  assert.equal(await patch({ ...admin, origin: "https://untrusted.invalid" }, validBody), 403);
  for (const body of ["{", "{}", '{"isSent":"true"}']) assert.equal(await patch(admin, body), 400);
  assert.equal(await patch(admin, validBody), 204);
  assert.ok((await findMessage(code))?.sentAt);
});
