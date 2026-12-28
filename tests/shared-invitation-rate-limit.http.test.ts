import "dotenv/config";

import assert from "node:assert/strict";
import { test } from "node:test";
import { prisma } from "@/server/db/prisma";
import { invitationCodeGenerator } from "@/server/features/invitations/invitation-code";
import { guestApiHeaders } from "@/shared/contracts/guest-api";
import { anonymousResponseKeyHeader } from "@/shared/contracts/shared-invitation";
import { now } from "@/shared/utils/date";
import { generateAnonymousResponseKey, generateId } from "@/shared/utils/id";

const baseUrl = process.env.INVITATION_RATE_LIMIT_TEST_BASE_URL;
const identityHeader = process.env.INVITATION_RATE_LIMIT_TEST_IP_HEADER;

test("shared RSVP rejects the twenty-first HTTP write before saving and leaves ordinary requests usable", {
  skip: !baseUrl || !identityHeader,
}, async () => {
  assert.ok(baseUrl);
  assert.ok(identityHeader);
  const origin = new URL(baseUrl).origin;
  const address = await prisma.address.create({
    data: {
      name: "Shared write limit fixture",
      address_text: "Test only",
      event_at: now().add(2, "day").toDate(),
    },
  });
  try {
    const invitation = await prisma.invitation.create({
      data: {
        code: invitationCodeGenerator.generate(),
        type: "SHARED",
        address_id: address.id,
        status: "pending",
        expires_at: now().add(1, "day").toDate(),
      },
    });
    const endpoint = `${baseUrl}/api/shared-invitations/${invitation.code}/response`;
    const identity = generateId();
    const firstKey = generateAnonymousResponseKey();
    const headers = {
      ...guestApiHeaders,
      Origin: origin,
      "Content-Type": "application/json",
      [identityHeader]: identity,
      [anonymousResponseKeyHeader]: firstKey,
    };
    for (let index = 0; index < 20; index++) {
      const key = index === 0 ? firstKey : generateAnonymousResponseKey();
      const response = await fetch(endpoint, {
        method: "PUT",
        headers: { ...headers, [anonymousResponseKeyHeader]: key },
        body: JSON.stringify({ fullName: "Cô Lan", guestCount: 1, version: 0 }),
      });
      assert.equal(response.status, 200, `write ${index + 1}`);
    }
    const rejected = await fetch(endpoint, {
      method: "PUT",
      headers: {
        ...headers,
        [anonymousResponseKeyHeader]: generateAnonymousResponseKey(),
        "x-forwarded-for": "203.0.113.8",
      },
      body: JSON.stringify({ fullName: "Cô Lan", guestCount: 100, version: 0 }),
    });
    assert.equal(rejected.status, 429);
    assert.equal(rejected.headers.get("cache-control"), "no-store");
    const retryAfter = Number(rejected.headers.get("retry-after"));
    assert.ok(retryAfter > 0 && retryAfter <= 900);
    const unchanged = await prisma.invitationResponse.aggregate({
      where: { invitation_id: invitation.id },
      _count: { _all: true },
      _sum: { guest_count: true },
    });
    assert.equal(unchanged._count._all, 20);
    assert.equal(unchanged._sum.guest_count, 20);
    const otherIp = await fetch(endpoint, {
      method: "PUT",
      headers: {
        ...headers,
        [identityHeader]: generateId(),
        [anonymousResponseKeyHeader]: generateAnonymousResponseKey(),
      },
      body: JSON.stringify({ fullName: "Cô Lan", guestCount: 1, version: 0 }),
    });
    assert.equal(otherIp.status, 200);
    const ownResponse = await fetch(endpoint, { headers });
    assert.equal(ownResponse.status, 200);
    const publicPage = await fetch(`${baseUrl}/invite/${invitation.code}`, { headers });
    assert.equal(publicPage.status, 200);
    const adminRead = await fetch(
      `${baseUrl}/api/shared-invitations/${invitation.code}/responses`,
      { headers },
    );
    assert.equal(adminRead.status, 401);
    const personal = await fetch(`${baseUrl}/api/rsvps`, { method: "POST", headers, body: "{}" });
    assert.equal(personal.status, 400);
    const anotherCode = await fetch(`${baseUrl}/api/shared-invitations/ZZZ999/response`, {
      method: "PUT",
      headers,
      body: JSON.stringify({ fullName: "Cô Lan", guestCount: 1, version: 0 }),
    });
    assert.equal(anotherCode.status, 429);
  } finally {
    await prisma.invitationResponse.deleteMany({
      where: { invitation: { address_id: address.id } },
    });
    await prisma.invitation.deleteMany({ where: { address_id: address.id } });
    await prisma.address.delete({ where: { id: address.id } });
    await prisma.$disconnect();
  }
});
