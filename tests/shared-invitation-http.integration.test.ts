import "dotenv/config";

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Address, User } from "@/generated/prisma/client";
import type { ApiResponse } from "@/lib/api/types";
import { prisma } from "@/server/db/prisma";
import { hashPassword } from "@/server/features/auth/password";
import { UserLevel } from "@/shared/contracts/auth";
import { guestApiHeaders } from "@/shared/contracts/guest-api";
import {
  type AnonymousResponseDto,
  type AnonymousResponseInput,
  type AnonymousResponseListDto,
  anonymousResponseKeyHeader,
  type SharedInvitationInput,
  type SharedInvitationSettingsDto,
} from "@/shared/contracts/shared-invitation";
import { now } from "@/shared/utils/date";
import { generateAnonymousResponseKey, generateId } from "@/shared/utils/id";

type ResponseContact = Pick<AnonymousResponseInput, "fullName" | "email" | "phoneNumber">;

const baseUrl: string | undefined = process.env.AUTH_TEST_BASE_URL;
const skipHttpTest: boolean = !baseUrl;

async function requestStatus(
  url: string,
  expectedStatus: number,
  options?: RequestInit,
): Promise<Response> {
  const response: Response = await fetch(url, options);
  assert.equal(response.status, expectedStatus);
  return response;
}

async function responseData<T>(response: Response): Promise<T> {
  const body: ApiResponse<T> = await response.json();
  return body.data;
}

function assertHidesContact(text: string, contact: ResponseContact): void {
  const privateValues: (string | null)[] = [contact.fullName, contact.email, contact.phoneNumber];
  for (const value of privateValues) {
    const exposed: boolean = Boolean(value) && text.includes(value ?? "");
    assert.equal(exposed, false);
  }
}

async function assertPublicPage(
  url: string,
  closed: boolean,
  contact?: ResponseContact,
): Promise<void> {
  const response: Response = await requestStatus(url, 200);
  const markup: string = await response.text();
  const expectedText: string = closed ? "Đã đóng nhận đăng ký" : "Trân trọng kính mời";
  const hasExpectedText: boolean = markup.includes(expectedText);
  const hasTicketLink: boolean = markup.includes('href="/ticket/');
  assert.ok(hasExpectedText);
  assert.equal(hasTicketLink, false);
  if (contact) assertHidesContact(markup, contact);
}

test("shared HTTP enforces admin access and registers independent anonymous parties on one link", {
  skip: skipHttpTest,
}, async (): Promise<void> => {
  assert.ok(baseUrl);
  const serverUrl: URL = new URL(baseUrl);
  const origin: string = serverUrl.origin;
  const runId: string = generateId();
  const password: string = `Aa1!${runId}`;
  const passwordHash: string = await hashPassword(password);
  const email: string = `shared-http-${runId}@example.invalid`;
  const admin: User = await prisma.user.create({
    data: {
      full_name: "Shared HTTP admin",
      email,
      level: UserLevel.Admin,
      password_hash: passwordHash,
    },
  });
  let address: Address | null = null;
  try {
    const eventAt: Date = now().add(2, "day").toDate();
    address = await prisma.address.create({
      data: { name: "Shared HTTP fixture", address_text: "Test only", event_at: eventAt },
    });
    const loginPath: string = `${origin}/api/auth/login`;
    const listPath: string = `${origin}/api/shared-invitations`;
    const loginBody: string = JSON.stringify({ email: admin.email, password });
    const loginHeaders: Record<string, string> = {
      Origin: origin,
      "Content-Type": "application/json",
    };
    const login: Response = await requestStatus(loginPath, 200, {
      method: "POST",
      headers: loginHeaders,
      body: loginBody,
    });
    const cookies: string[] = login.headers.getSetCookie();
    const cookieParts: string[] = cookies.map((value: string): string => value.split(";")[0]);
    const cookie: string = cookieParts.join("; ");
    const adminHeaders: Record<string, string> = { ...loginHeaders, Cookie: cookie };
    await requestStatus(listPath, 401);

    const expiresAt: string = now().add(1, "day").toISOString();
    const createInput: SharedInvitationInput = {
      addressId: address.id,
      expiresAt,
      personalMessage: "Shared invitation",
      inviterName: null,
    };
    const createBody: string = JSON.stringify(createInput);
    const created: Response = await requestStatus(listPath, 200, {
      method: "POST",
      headers: adminHeaders,
      body: createBody,
    });
    const invitation: SharedInvitationSettingsDto =
      await responseData<SharedInvitationSettingsDto>(created);
    const path: string = `${listPath}/${invitation.code}`;
    const publicPagePath: string = `${origin}/invite/${invitation.code}`;
    const settingsPath: string = `${path}/settings`;
    const responsesPath: string = `${path}/responses`;
    const ownResponsePath: string = `${path}/response`;
    await assertPublicPage(publicPagePath, false);
    const emptyCount: number = await prisma.invitationResponse.count({
      where: { invitation_id: invitation.id },
    });
    assert.equal(emptyCount, 0);
    await requestStatus(settingsPath, 401);
    await requestStatus(responsesPath, 401);
    const publicResponse: Response = await requestStatus(path, 200, { headers: guestApiHeaders });
    const publicText: string = await publicResponse.text();
    const exposesPrivateData: boolean =
      publicText.includes("shareUrl") || publicText.includes(admin.email ?? "");
    assert.equal(exposesPrivateData, false);

    const firstKey: string = generateAnonymousResponseKey();
    const secondKey: string = generateAnonymousResponseKey();
    const headers: Record<string, string> = {
      ...guestApiHeaders,
      ...loginHeaders,
      [anonymousResponseKeyHeader]: firstKey,
    };
    const firstBody: string = JSON.stringify({ fullName: "Cô Lan", guestCount: 2, version: 0 });
    const secondBody: string = JSON.stringify({ fullName: "Chú Minh", guestCount: 3, version: 0 });
    const secondHeaders: Record<string, string> = {
      ...headers,
      [anonymousResponseKeyHeader]: secondKey,
    };
    await requestStatus(ownResponsePath, 200, { method: "PUT", headers, body: firstBody });
    await requestStatus(ownResponsePath, 200, { method: "PUT", headers, body: firstBody });
    await requestStatus(ownResponsePath, 200, {
      method: "PUT",
      headers: secondHeaders,
      body: secondBody,
    });
    const own: Response = await requestStatus(ownResponsePath, 200, { headers });
    const cacheControl: string | null = own.headers.get("Cache-Control");
    const savedResponse: AnonymousResponseDto = await responseData<AnonymousResponseDto>(own);
    assert.equal(cacheControl, "no-store");
    assert.equal(savedResponse.guestCount, 2);
    const contact: ResponseContact = {
      fullName: "Cô Mai",
      email: "mai@example.com",
      phoneNumber: "+84 901 234 567",
    };
    const editBody: string = JSON.stringify({
      ...contact,
      guestCount: 2,
      version: savedResponse.version,
    });
    await requestStatus(ownResponsePath, 200, { method: "PUT", headers, body: editBody });
    const other: Response = await requestStatus(ownResponsePath, 200, { headers: secondHeaders });
    const otherParty: AnonymousResponseDto = await responseData<AnonymousResponseDto>(other);
    assert.equal(otherParty.fullName, "Chú Minh");
    assert.equal(otherParty.email, null);
    const otherPartyText: string = JSON.stringify(otherParty);
    assertHidesContact(otherPartyText, contact);
    const strangerHeaders: Record<string, string> = {
      ...headers,
      [anonymousResponseKeyHeader]: generateAnonymousResponseKey(),
    };
    const stranger: Response = await requestStatus(ownResponsePath, 200, {
      headers: strangerHeaders,
    });
    const strangerData: AnonymousResponseDto | null =
      await responseData<AnonymousResponseDto | null>(stranger);
    assert.equal(strangerData, null);
    const publicInvitation: Response = await requestStatus(path, 200, { headers: guestApiHeaders });
    const publicInvitationText: string = await publicInvitation.text();
    assertHidesContact(publicInvitationText, contact);
    await requestStatus(responsesPath, 401, { headers });
    const paginatedPath: string = `${responsesPath}?page=1&pageSize=2`;
    const listed: Response = await requestStatus(paginatedPath, 200, { headers: adminHeaders });
    const registrations: AnonymousResponseListDto =
      await responseData<AnonymousResponseListDto>(listed);
    assert.deepEqual(registrations.summary, { responseCount: 2, guestCount: 5 });
    const edited: AnonymousResponseDto | undefined = registrations.items.find(
      (item: AnonymousResponseDto): boolean => item.id === savedResponse.id,
    );
    assert.equal(edited?.email, contact.email);
    assert.equal(edited?.fullName, contact.fullName);
    assert.equal(edited?.phoneNumber, contact.phoneNumber);

    const closeBody: string = JSON.stringify({ action: "close", version: invitation.version });
    const foreignHeaders: Record<string, string> = {
      ...adminHeaders,
      Origin: "https://foreign.invalid",
    };
    await requestStatus(settingsPath, 403, {
      method: "PATCH",
      headers: foreignHeaders,
      body: closeBody,
    });
    await requestStatus(settingsPath, 200, {
      method: "PATCH",
      headers: adminHeaders,
      body: closeBody,
    });
    const closedBody: string = JSON.stringify({ fullName: "Cô Lan", guestCount: 4, version: 1 });
    await requestStatus(ownResponsePath, 409, { method: "PUT", headers, body: closedBody });
    await requestStatus(path, 200, { headers: guestApiHeaders });
    await requestStatus(ownResponsePath, 200, { headers });
    await assertPublicPage(publicPagePath, true, contact);
  } finally {
    if (address) {
      await prisma.invitationResponse.deleteMany({
        where: { invitation: { address_id: address.id } },
      });
      await prisma.invitation.deleteMany({ where: { address_id: address.id } });
      await prisma.address.delete({ where: { id: address.id } });
    }
    await prisma.session.deleteMany({ where: { user_id: admin.id } });
    await prisma.user.delete({ where: { id: admin.id } });
    await prisma.$disconnect();
  }
});
