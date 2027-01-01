import "dotenv/config";

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  type Address,
  type InvitationResponse,
  type Prisma,
  PrismaClient,
} from "@/generated/prisma/client";
import { prisma } from "@/server/db/prisma";
import { SharedInvitationError } from "@/server/features/invitations/invitation.errors";
import { invitationService } from "@/server/features/invitations/invitation.service";
import { sharedInvitationService } from "@/server/features/invitations/shared-invitation.service";
import type { InvitationDto, InvitationListDto } from "@/shared/contracts/invitation";
import type {
  AnonymousResponseDto,
  AnonymousResponseInput,
  AnonymousResponseListDto,
  SharedInvitationDto,
  SharedInvitationInput,
  SharedInvitationListDto,
  SharedInvitationListItemDto,
  SharedInvitationSettingsDto,
} from "@/shared/contracts/shared-invitation";
import { now } from "@/shared/utils/date";
import { generateAnonymousResponseKey } from "@/shared/utils/id";

type ResponseContact = Pick<AnonymousResponseInput, "fullName" | "email" | "phoneNumber">;

const nameOnlyContact: ResponseContact = { fullName: "Cô Lan", email: null, phoneNumber: null };
const addressIds: string[] = [];
const firstKey: string = generateAnonymousResponseKey();
const secondKey: string = generateAnonymousResponseKey();
const originalUrl: string | undefined = process.env.APP_URL;
let invitation: SharedInvitationSettingsDto;

before(async (): Promise<void> => {
  process.env.APP_URL = "https://shared.example.invalid";
  for (let index: number = 0; index < 3; index++) {
    const address: Address = await prisma.address.create({
      data: {
        name: `Shared fixture ${index}`,
        address_text: "Test only",
        event_at: now().add(2, "day").toDate(),
      },
    });
    addressIds.push(address.id);
  }
});

after(async (): Promise<void> => {
  await prisma.invitationResponse.deleteMany({
    where: { invitation: { address_id: { in: addressIds } } },
  });
  await prisma.invitation.deleteMany({ where: { address_id: { in: addressIds } } });
  await prisma.address.deleteMany({ where: { id: { in: addressIds } } });
  if (originalUrl === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = originalUrl;
  await prisma.$disconnect();
});

test("concurrent creation returns one existing invitation without creating users or replacing settings", async (): Promise<void> => {
  const userCount: number = await prisma.user.count();
  const input: SharedInvitationInput = {
    addressId: addressIds[0],
    expiresAt: now().add(1, "day").toISOString(),
    personalMessage: "Shared message",
    inviterName: null,
  };
  const creationRequests: Promise<SharedInvitationSettingsDto>[] = Array.from(
    { length: 5 },
    (): Promise<SharedInvitationSettingsDto> => sharedInvitationService.create(input),
  );
  const created: SharedInvitationSettingsDto[] =
    await Promise.all<SharedInvitationSettingsDto>(creationRequests);
  invitation = created[0];
  const invitationIds: string[] = created.map(
    (item: SharedInvitationSettingsDto): string => item.id,
  );
  const uniqueInvitations: Set<string> = new Set<string>(invitationIds);
  assert.equal(uniqueInvitations.size, 1);
  const currentUserCount: number = await prisma.user.count();
  assert.equal(currentUserCount, userCount);
  assert.match(invitation.code, /^[A-Z0-9]{6}$/);
  assert.equal(invitation.shareUrl, `https://shared.example.invalid/invite/${invitation.code}`);
  const repeated: SharedInvitationSettingsDto = await sharedInvitationService.create({
    ...input,
    personalMessage: "Replacement",
  });
  assert.equal(repeated.personalMessage, "Shared message");
  const personalInvitation: InvitationDto | null = await invitationService.getByCode(
    invitation.code,
  );
  assert.equal(personalInvitation, null);
  const publicData: SharedInvitationDto | null = await sharedInvitationService.get(invitation.code);
  assert.ok(publicData);
  assert.ok(!("shareUrl" in publicData) && !("version" in publicData));
  const savedResponse: AnonymousResponseDto | null = await sharedInvitationService.ownResponse(
    invitation.code,
    firstKey,
  );
  assert.deepEqual(savedResponse, null);
  const responseCount: number = await prisma.invitationResponse.count({
    where: { invitation_id: invitation.id },
  });
  assert.equal(responseCount, 0);
});

test("independent responses, duplicate retries and edits persist replacement totals and protect ownership", async (): Promise<void> => {
  const first: AnonymousResponseDto = await sharedInvitationService.saveResponse(
    invitation.code,
    firstKey,
    {
      ...nameOnlyContact,
      guestCount: 2,
      version: 0,
    },
  );
  const duplicate: AnonymousResponseDto = await sharedInvitationService.saveResponse(
    invitation.code,
    firstKey,
    {
      ...nameOnlyContact,
      guestCount: 2,
      version: 0,
    },
  );
  assert.deepEqual(duplicate, first);
  await sharedInvitationService.saveResponse(invitation.code, secondKey, {
    ...nameOnlyContact,
    guestCount: 3,
    version: 0,
  });
  const updated: AnonymousResponseDto = await sharedInvitationService.saveResponse(
    invitation.code,
    firstKey,
    {
      ...nameOnlyContact,
      guestCount: 4,
      version: first.version,
    },
  );
  assert.equal(updated.id, first.id);
  assert.equal(updated.version, 2);
  const page: AnonymousResponseListDto = await sharedInvitationService.responses(invitation.code, {
    page: 1,
    pageSize: 1,
  });
  assert.equal(page.items.length, 1);
  assert.deepEqual(page.summary, { responseCount: 2, guestCount: 7 });
  assert.equal(page.pagination.totalPages, 2);
  const unrelatedKey: string = generateAnonymousResponseKey();
  const savedResponse: AnonymousResponseDto | null = await sharedInvitationService.ownResponse(
    invitation.code,
    unrelatedKey,
  );
  assert.deepEqual(savedResponse, null);
  const stored: InvitationResponse = await prisma.invitationResponse.findUniqueOrThrow({
    where: { id: first.id },
  });
  assert.notEqual(stored.response_key_hash, firstKey);
  const serializedPage: string = JSON.stringify(page);
  const hashExposed: boolean = serializedPage.includes(stored.response_key_hash);
  assert.equal(hashExposed, false);
  const list: SharedInvitationListDto = await sharedInvitationService.list({
    page: 1,
    pageSize: 20,
    addressId: addressIds[0],
  });
  assert.deepEqual(list.summary, { responseCount: 2, guestCount: 7 });
  const guestCounts: number[] = list.items.map(
    (item: SharedInvitationListItemDto): number => item.guestCount,
  );
  assert.deepEqual(guestCounts, [7]);
});

test("contact edits persist without a count change, retry idempotently, clear and reject stale versions", async (): Promise<void> => {
  const userCount: number = await prisma.user.count();
  const key: string = generateAnonymousResponseKey();
  const created: AnonymousResponseDto = await sharedInvitationService.saveResponse(
    invitation.code,
    key,
    { ...nameOnlyContact, guestCount: 3, version: 0 },
  );
  assert.deepEqual([created.email, created.phoneNumber], [null, null]);
  const contactEdit: AnonymousResponseInput = {
    fullName: "Nguyễn Thị Ngọc Ánh",
    email: "anh@example.com",
    phoneNumber: "0901 234 567",
    guestCount: 3,
    version: created.version,
  };
  const edited: AnonymousResponseDto = await sharedInvitationService.saveResponse(
    invitation.code,
    key,
    contactEdit,
  );
  assert.equal(edited.fullName, "Nguyễn Thị Ngọc Ánh");
  assert.equal(edited.email, "anh@example.com");
  assert.equal(edited.phoneNumber, "0901 234 567");
  assert.equal(edited.version, created.version + 1);
  const repeated: AnonymousResponseDto = await sharedInvitationService.saveResponse(
    invitation.code,
    key,
    contactEdit,
  );
  assert.deepEqual(repeated, edited);
  await assert.rejects(
    sharedInvitationService.saveResponse(invitation.code, key, {
      ...contactEdit,
      phoneNumber: "0999 999 999",
    }),
    { reason: "conflict" },
  );
  const cleared: AnonymousResponseDto = await sharedInvitationService.saveResponse(
    invitation.code,
    key,
    { ...contactEdit, email: null, phoneNumber: null, version: edited.version },
  );
  assert.deepEqual([cleared.email, cleared.phoneNumber], [null, null]);
  assert.equal(cleared.fullName, "Nguyễn Thị Ngọc Ánh");
  const saved: AnonymousResponseDto | null = await sharedInvitationService.ownResponse(
    invitation.code,
    key,
  );
  assert.deepEqual(saved, cleared);
  const currentUserCount: number = await prisma.user.count();
  assert.equal(currentUserCount, userCount);
  await prisma.invitationResponse.delete({ where: { id: created.id } });
});

test("a legacy registration without contact details stays readable and accepts a name on edit", async (): Promise<void> => {
  const key: string = generateAnonymousResponseKey();
  const registered: AnonymousResponseDto = await sharedInvitationService.saveResponse(
    invitation.code,
    key,
    { ...nameOnlyContact, guestCount: 2, version: 0 },
  );
  await prisma.invitationResponse.update({
    where: { id: registered.id },
    data: { full_name: null },
  });
  const legacy: AnonymousResponseDto | null = await sharedInvitationService.ownResponse(
    invitation.code,
    key,
  );
  assert.ok(legacy);
  assert.equal(legacy.fullName, null);
  assert.equal(legacy.guestCount, 2);
  const page: AnonymousResponseListDto = await sharedInvitationService.responses(invitation.code, {
    page: 1,
    pageSize: 20,
  });
  const listed: AnonymousResponseDto | undefined = page.items.find(
    (item: AnonymousResponseDto): boolean => item.id === registered.id,
  );
  assert.deepEqual(listed, legacy);
  const named: AnonymousResponseDto = await sharedInvitationService.saveResponse(
    invitation.code,
    key,
    { ...nameOnlyContact, guestCount: 2, version: legacy.version },
  );
  assert.equal(named.fullName, "Cô Lan");
  assert.equal(named.version, legacy.version + 1);
  await prisma.invitationResponse.delete({ where: { id: registered.id } });
});

test("the invitation list reports shared guests separately, by venue and only without a status filter", async (): Promise<void> => {
  const venue: InvitationListDto = await invitationService.list({
    page: 1,
    pageSize: 20,
    addressId: addressIds[0],
  });
  assert.equal(venue.items.length, 0);
  assert.equal(venue.summary.acceptedGuests, 0);
  assert.deepEqual(venue.summary.shared, { invitationCount: 1, responseCount: 2, guestCount: 7 });
  const otherVenue: InvitationListDto = await invitationService.list({
    page: 1,
    pageSize: 20,
    addressId: addressIds[1],
  });
  assert.deepEqual(otherVenue.summary.shared, {
    invitationCount: 0,
    responseCount: 0,
    guestCount: 0,
  });
  const accepted: InvitationListDto = await invitationService.list({
    page: 1,
    pageSize: 20,
    addressId: addressIds[0],
    status: "accepted",
  });
  assert.deepEqual(accepted.summary.shared, {
    invitationCount: 0,
    responseCount: 0,
    guestCount: 0,
  });
});

test("conflicting edits cannot overwrite a newer response", async (): Promise<void> => {
  const results: PromiseSettledResult<AnonymousResponseDto>[] = await Promise.allSettled([
    sharedInvitationService.saveResponse(invitation.code, firstKey, {
      ...nameOnlyContact,
      guestCount: 5,
      version: 2,
    }),
    sharedInvitationService.saveResponse(invitation.code, firstKey, {
      ...nameOnlyContact,
      guestCount: 6,
      version: 2,
    }),
  ]);
  assert.equal(
    results.filter(
      (item: PromiseSettledResult<AnonymousResponseDto>): boolean => item.status === "fulfilled",
    ).length,
    1,
  );
  const rejected: PromiseSettledResult<AnonymousResponseDto> | undefined = results.find(
    (item: PromiseSettledResult<AnonymousResponseDto>): boolean => item.status === "rejected",
  );
  assert.ok(rejected?.status === "rejected" && rejected.reason instanceof SharedInvitationError);
  assert.equal(rejected.reason.reason, "conflict");
});

test("settings preserve the URL, reject stale writes and keep closed content and responses readable", async (): Promise<void> => {
  const edited: SharedInvitationSettingsDto = await sharedInvitationService.update(
    invitation.code,
    {
      action: "edit",
      version: invitation.version,
      expiresAt: invitation.expiresAt,
      personalMessage: "Updated",
      inviterName: "Bà Nguyễn Thị Lan",
    },
  );
  assert.equal(edited.shareUrl, invitation.shareUrl);
  await assert.rejects(
    sharedInvitationService.update(invitation.code, {
      action: "close",
      version: invitation.version,
    }),
    { reason: "conflict" },
  );
  const closed: SharedInvitationSettingsDto = await sharedInvitationService.update(
    invitation.code,
    {
      action: "close",
      version: edited.version,
    },
  );
  assert.equal(closed.registrationState, "closed");
  const publicInvitation: SharedInvitationDto | null = await sharedInvitationService.get(
    invitation.code,
  );
  assert.equal(publicInvitation?.personalMessage, "Updated");
  assert.equal(publicInvitation?.inviterName, "Bà Nguyễn Thị Lan");
  const savedResponse: AnonymousResponseDto | null = await sharedInvitationService.ownResponse(
    invitation.code,
    firstKey,
  );
  assert.ok(savedResponse);
  await assert.rejects(
    sharedInvitationService.saveResponse(invitation.code, secondKey, {
      ...nameOnlyContact,
      guestCount: 8,
      version: 1,
    }),
    { reason: "closed" },
  );
  await assert.rejects(
    sharedInvitationService.update(invitation.code, {
      action: "edit",
      version: closed.version,
      expiresAt: now().add(3, "day").toISOString(),
      personalMessage: null,
      inviterName: null,
    }),
    { reason: "closed" },
  );
});

test("expiry blocks new responses but preserves viewing, and a response key is scoped to its invitation", async (): Promise<void> => {
  const other: SharedInvitationSettingsDto = await sharedInvitationService.create({
    addressId: addressIds[1],
    expiresAt: now().add(1, "day").toISOString(),
    personalMessage: null,
    inviterName: null,
  });
  const savedResponse: AnonymousResponseDto | null = await sharedInvitationService.ownResponse(
    other.code,
    firstKey,
  );
  assert.equal(savedResponse, null);
  await prisma.invitation.update({
    where: { id: other.id },
    data: { expires_at: now().subtract(1, "second").toDate() },
  });
  const publicInvitation: SharedInvitationDto | null = await sharedInvitationService.get(
    other.code,
  );
  assert.equal(publicInvitation?.registrationState, "expired");
  await assert.rejects(
    sharedInvitationService.saveResponse(other.code, firstKey, {
      ...nameOnlyContact,
      guestCount: 1,
      version: 0,
    }),
    { reason: "expired" },
  );
  await prisma.invitation.update({ where: { id: other.id }, data: { deleted_at: now().toDate() } });
  const publicInvitation2: SharedInvitationDto | null = await sharedInvitationService.get(
    other.code,
  );
  assert.equal(publicInvitation2, null);
  await assert.rejects(sharedInvitationService.ownResponse(other.code, firstKey), {
    reason: "notFound",
  });
  await assert.rejects(
    sharedInvitationService.create({
      addressId: "missing",
      expiresAt: now().add(1, "day").toISOString(),
      personalMessage: null,
      inviterName: null,
    }),
    { reason: "addressNotFound" },
  );
});

test("a response waits for an independent connection closing the invitation and then rejects the write", async (): Promise<void> => {
  const other: SharedInvitationSettingsDto = await sharedInvitationService.create({
    addressId: addressIds[2],
    expiresAt: now().add(1, "day").toISOString(),
    personalMessage: null,
    inviterName: null,
  });
  const adapter: PrismaPg = new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 });
  const independent: PrismaClient = new PrismaClient({ adapter });
  let release: () => void = (): void => {};
  let locked: () => void = (): void => {};
  const releasePromise: Promise<void> = new Promise<void>((resolve: () => void): void => {
    release = resolve;
  });
  const lockedPromise: Promise<void> = new Promise<void>((resolve: () => void): void => {
    locked = resolve;
  });
  const closing: Promise<void> = independent.$transaction(
    async (transaction: Prisma.TransactionClient): Promise<void> => {
      await transaction.$queryRaw`SELECT id FROM invitations WHERE id = ${other.id} FOR UPDATE`;
      locked();
      await releasePromise;
      await transaction.invitation.update({
        where: { id: other.id },
        data: { closed_at: now().toDate() },
      });
    },
  );
  try {
    await lockedPromise;
    const saving: Promise<AnonymousResponseDto> = sharedInvitationService.saveResponse(
      other.code,
      firstKey,
      {
        ...nameOnlyContact,
        guestCount: 2,
        version: 0,
      },
    );
    const assertion: Promise<void> = assert.rejects(saving, { reason: "closed" });
    release();
    await closing;
    await assertion;
    const registrations: AnonymousResponseListDto = await sharedInvitationService.responses(
      other.code,
      { page: 1, pageSize: 20 },
    );
    assert.equal(registrations.summary.responseCount, 0);
  } finally {
    release();
    await independent.$disconnect();
  }
});
