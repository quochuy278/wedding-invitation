import "dotenv/config";

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { prisma } from "@/server/db/prisma";
import { invitationService } from "@/server/features/invitations/invitation.service";
import { SharedInvitationError } from "@/server/features/invitations/shared-invitation.repository";
import { sharedInvitationService } from "@/server/features/invitations/shared-invitation.service";
import type { SharedInvitationSettingsDto } from "@/shared/contracts/shared-invitation";
import { now } from "@/shared/utils/date";
import { generateId } from "@/shared/utils/id";

const addressIds: string[] = [];
const firstKey = generateId() + generateId();
const secondKey = generateId() + generateId();
const originalUrl = process.env.APP_URL;
let invitation: SharedInvitationSettingsDto;

before(async () => {
  process.env.APP_URL = "https://shared.example.invalid";
  for (let index = 0; index < 3; index++) {
    const address = await prisma.address.create({
      data: {
        name: `Shared fixture ${index}`,
        address_text: "Test only",
        event_at: now().add(2, "day").toDate(),
      },
    });
    addressIds.push(address.id);
  }
});

after(async () => {
  await prisma.invitationResponse.deleteMany({
    where: { invitation: { address_id: { in: addressIds } } },
  });
  await prisma.invitation.deleteMany({ where: { address_id: { in: addressIds } } });
  await prisma.address.deleteMany({ where: { id: { in: addressIds } } });
  if (originalUrl === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = originalUrl;
  await prisma.$disconnect();
});

test("concurrent creation returns one existing invitation without creating users or replacing settings", async () => {
  const userCount = await prisma.user.count();
  const input = {
    addressId: addressIds[0],
    expiresAt: now().add(1, "day").toISOString(),
    personalMessage: "Shared message",
  };
  const created = await Promise.all(
    Array.from({ length: 5 }, () => sharedInvitationService.create(input)),
  );
  invitation = created[0];
  assert.equal(new Set(created.map((item) => item.id)).size, 1);
  assert.equal(await prisma.user.count(), userCount);
  assert.match(invitation.code, /^[A-Z0-9]{6}$/);
  assert.equal(invitation.shareUrl, `https://shared.example.invalid/invite/${invitation.code}`);
  const repeated = await sharedInvitationService.create({
    ...input,
    personalMessage: "Replacement",
  });
  assert.equal(repeated.personalMessage, "Shared message");
  assert.equal(await invitationService.getByCode(invitation.code), null);
  const publicData = await sharedInvitationService.get(invitation.code);
  assert.ok(publicData);
  assert.ok(!("shareUrl" in publicData) && !("version" in publicData));
  assert.deepEqual(await sharedInvitationService.ownResponse(invitation.code, firstKey), null);
  assert.equal(
    await prisma.invitationResponse.count({ where: { invitation_id: invitation.id } }),
    0,
  );
});

test("independent responses, duplicate retries and edits persist replacement totals and protect ownership", async () => {
  const first = await sharedInvitationService.saveResponse(invitation.code, firstKey, {
    guestCount: 2,
    version: 0,
  });
  const duplicate = await sharedInvitationService.saveResponse(invitation.code, firstKey, {
    guestCount: 2,
    version: 0,
  });
  assert.deepEqual(duplicate, first);
  await sharedInvitationService.saveResponse(invitation.code, secondKey, {
    guestCount: 3,
    version: 0,
  });
  const updated = await sharedInvitationService.saveResponse(invitation.code, firstKey, {
    guestCount: 4,
    version: first.version,
  });
  assert.equal(updated.id, first.id);
  assert.equal(updated.version, 2);
  const page = await sharedInvitationService.responses(invitation.code, { page: 1, pageSize: 1 });
  assert.equal(page.items.length, 1);
  assert.deepEqual(page.summary, { responseCount: 2, guestCount: 7 });
  assert.equal(page.pagination.totalPages, 2);
  assert.deepEqual(
    await sharedInvitationService.ownResponse(invitation.code, generateId() + generateId()),
    null,
  );
  const stored = await prisma.invitationResponse.findUniqueOrThrow({ where: { id: first.id } });
  assert.notEqual(stored.response_key_hash, firstKey);
  assert.ok(!JSON.stringify(page).includes(stored.response_key_hash));
  const list = await sharedInvitationService.list({
    page: 1,
    pageSize: 20,
    addressId: addressIds[0],
  });
  assert.deepEqual(list.summary, { responseCount: 2, guestCount: 7 });
  assert.deepEqual(
    list.items.map((item) => item.guestCount),
    [7],
  );
});

test("conflicting edits cannot overwrite a newer response", async () => {
  const results = await Promise.allSettled([
    sharedInvitationService.saveResponse(invitation.code, firstKey, { guestCount: 5, version: 2 }),
    sharedInvitationService.saveResponse(invitation.code, firstKey, { guestCount: 6, version: 2 }),
  ]);
  assert.equal(results.filter((item) => item.status === "fulfilled").length, 1);
  const rejected = results.find((item) => item.status === "rejected");
  assert.ok(rejected?.status === "rejected" && rejected.reason instanceof SharedInvitationError);
  assert.equal(rejected.reason.reason, "conflict");
});

test("settings preserve the URL, reject stale writes and keep closed content and responses readable", async () => {
  const edited = await sharedInvitationService.update(invitation.code, {
    action: "edit",
    version: invitation.version,
    expiresAt: invitation.expiresAt,
    personalMessage: "Updated",
  });
  assert.equal(edited.shareUrl, invitation.shareUrl);
  await assert.rejects(
    sharedInvitationService.update(invitation.code, {
      action: "close",
      version: invitation.version,
    }),
    { reason: "conflict" },
  );
  const closed = await sharedInvitationService.update(invitation.code, {
    action: "close",
    version: edited.version,
  });
  assert.equal(closed.registrationState, "closed");
  assert.equal((await sharedInvitationService.get(invitation.code))?.personalMessage, "Updated");
  assert.ok(await sharedInvitationService.ownResponse(invitation.code, firstKey));
  await assert.rejects(
    sharedInvitationService.saveResponse(invitation.code, secondKey, { guestCount: 8, version: 1 }),
    { reason: "closed" },
  );
  await assert.rejects(
    sharedInvitationService.update(invitation.code, {
      action: "edit",
      version: closed.version,
      expiresAt: now().add(3, "day").toISOString(),
      personalMessage: null,
    }),
    { reason: "closed" },
  );
});

test("expiry blocks new responses but preserves viewing, and a response key is scoped to its invitation", async () => {
  const other = await sharedInvitationService.create({
    addressId: addressIds[1],
    expiresAt: now().add(1, "day").toISOString(),
    personalMessage: null,
  });
  assert.equal(await sharedInvitationService.ownResponse(other.code, firstKey), null);
  await prisma.invitation.update({
    where: { id: other.id },
    data: { expires_at: now().subtract(1, "second").toDate() },
  });
  assert.equal((await sharedInvitationService.get(other.code))?.registrationState, "expired");
  await assert.rejects(
    sharedInvitationService.saveResponse(other.code, firstKey, { guestCount: 1, version: 0 }),
    { reason: "expired" },
  );
  await prisma.invitation.update({ where: { id: other.id }, data: { deleted_at: now().toDate() } });
  assert.equal(await sharedInvitationService.get(other.code), null);
  await assert.rejects(sharedInvitationService.ownResponse(other.code, firstKey), {
    reason: "notFound",
  });
  await assert.rejects(
    sharedInvitationService.create({
      addressId: "missing",
      expiresAt: now().add(1, "day").toISOString(),
      personalMessage: null,
    }),
    { reason: "addressNotFound" },
  );
});

test("a response waits for an independent connection closing the invitation and then rejects the write", async () => {
  const other = await sharedInvitationService.create({
    addressId: addressIds[2],
    expiresAt: now().add(1, "day").toISOString(),
    personalMessage: null,
  });
  const independent = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 }),
  });
  let release: () => void = () => {};
  let locked: () => void = () => {};
  const releasePromise = new Promise<void>((resolve) => {
    release = resolve;
  });
  const lockedPromise = new Promise<void>((resolve) => {
    locked = resolve;
  });
  const closing = independent.$transaction(async (transaction) => {
    await transaction.$queryRaw`SELECT id FROM invitations WHERE id = ${other.id} FOR UPDATE`;
    locked();
    await releasePromise;
    await transaction.invitation.update({
      where: { id: other.id },
      data: { closed_at: now().toDate() },
    });
  });
  try {
    await lockedPromise;
    const saving = sharedInvitationService.saveResponse(other.code, firstKey, {
      guestCount: 2,
      version: 0,
    });
    const assertion = assert.rejects(saving, { reason: "closed" });
    release();
    await closing;
    await assertion;
    assert.equal(
      (await sharedInvitationService.responses(other.code, { page: 1, pageSize: 20 })).summary
        .responseCount,
      0,
    );
  } finally {
    release();
    await independent.$disconnect();
  }
});
