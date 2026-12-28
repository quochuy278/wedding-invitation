import "next/dist/server/node-environment";
import "dotenv/config";

import assert from "node:assert/strict";
import { afterEach, type Mock, type TestContext, test } from "node:test";
import nextTesting from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { GET as readOwn, PUT as saveOwn } from "@/app/api/shared-invitations/[code]/response/route";
import { GET as readPublic } from "@/app/api/shared-invitations/[code]/route";
import { apiErrorDetailMessage, type ResolvedApiError } from "@/lib/api/error-resolver";
import { ApiErrorCode } from "@/lib/api/types";
import { config, proxy } from "@/proxy";
import type { SharedInvitationRouteContext } from "@/server/features/invitations/shared-invitation.http";
import { sharedInvitationService } from "@/server/features/invitations/shared-invitation.service";
import { guestApiHeaders } from "@/shared/contracts/guest-api";
import { anonymousResponseKeyHeader } from "@/shared/contracts/shared-invitation";
import { generateAnonymousResponseKey, generateId } from "@/shared/utils/id";

const context: SharedInvitationRouteContext = { params: Promise.resolve({ code: "ABC123" }) };
const originalOrigin: string | undefined = process.env.AUTH_ORIGIN;
const originalHeader: string | undefined = process.env.TRUSTED_CLIENT_IP_HEADER;
const publicPath: string = "https://example.invalid/api/shared-invitations/ABC123";
const responsePath: string = `${publicPath}/response`;

afterEach((): void => {
  if (originalOrigin === undefined) delete process.env.AUTH_ORIGIN;
  else process.env.AUTH_ORIGIN = originalOrigin;
  if (originalHeader === undefined) delete process.env.TRUSTED_CLIENT_IP_HEADER;
  else process.env.TRUSTED_CLIENT_IP_HEADER = originalHeader;
});

test("shared public reads require compatibility header and a bounded own-response key", async (): Promise<void> => {
  const request: Request = new Request(publicPath);
  const denied: Response = await readPublic(request, context);
  const missingKeyRequest: Request = new Request(responsePath, { headers: guestApiHeaders });
  const missingKey: Response = await readOwn(missingKeyRequest, context);
  assert.equal(denied.status, 403);
  assert.equal(missingKey.status, 400);
});

test("anonymous writes reject foreign origins, malformed JSON, invalid counts and invalid contacts before saving", async (testContext: TestContext): Promise<void> => {
  process.env.AUTH_ORIGIN = "https://example.invalid";
  const save: Mock<typeof sharedInvitationService.saveResponse> = testContext.mock.method(
    sharedInvitationService,
    "saveResponse",
  );
  const responseKey: string = generateAnonymousResponseKey();
  const headers: Record<string, string> = {
    ...guestApiHeaders,
    [anonymousResponseKeyHeader]: responseKey,
    Origin: "https://foreign.invalid",
  };
  const foreignRequest: Request = new Request(responsePath, { method: "PUT", headers, body: "{}" });
  const foreignResponse: Response = await saveOwn(foreignRequest, context);
  assert.equal(foreignResponse.status, 403);
  headers.Origin = "https://example.invalid";
  const invalidCount: string = JSON.stringify({ fullName: "Cô Lan", guestCount: 0, version: 0 });
  const missingName: string = JSON.stringify({ guestCount: 1, version: 0 });
  const invalidEmail: string = JSON.stringify({
    fullName: "Cô Lan",
    email: "lan@",
    guestCount: 1,
    version: 0,
  });
  const oversized: string = "x".repeat(8193);
  const invalidBodies: string[] = ["{", invalidCount, missingName, invalidEmail, oversized];
  for (const body of invalidBodies) {
    const request: Request = new Request(responsePath, { method: "PUT", headers, body });
    const response: Response = await saveOwn(request, context);
    assert.equal(response.status, 400);
  }
  const callCount: number = save.mock.callCount();
  assert.equal(callCount, 0);
});

test("public backend errors are sanitized and successful reads stay uncached", async (testContext: TestContext): Promise<void> => {
  const request: Request = new Request(publicPath, { headers: guestApiHeaders });
  testContext.mock.method(sharedInvitationService, "get", async (): Promise<null> => null);
  const missing: Response = await readPublic(request, context);
  const cacheControl: string | null = missing.headers.get("Cache-Control");
  assert.equal(missing.status, 404);
  assert.equal(cacheControl, "no-store");
  testContext.mock.method(sharedInvitationService, "get", async (): Promise<never> => {
    throw new Error("private-database-detail");
  });
  const failed: Response = await readPublic(request, context);
  const errorBody: string = await failed.text();
  const privateDataExposed: boolean = errorBody.includes("private-database-detail");
  assert.equal(failed.status, 503);
  assert.equal(privateDataExposed, false);
});

test("shared public paths include prefetch and write limits do not exhaust read or admin budgets", (): void => {
  process.env.TRUSTED_CLIENT_IP_HEADER = "x-shared-test-ip";
  const identity: string = generateId();
  const doesProxyMatch: typeof nextTesting.unstable_doesMiddlewareMatch =
    nextTesting.unstable_doesMiddlewareMatch;
  const publicPaths: string[] = [
    "/invite/ABC123",
    "/api/shared-invitations/ABC123",
    "/api/shared-invitations/ABC123/response",
  ];
  for (const path of publicPaths) {
    const url: string = `${path}?_rsc=test`;
    const matched: boolean = doesProxyMatch({
      config,
      nextConfig: {},
      url,
      headers: { rsc: "1", "next-router-prefetch": "1" },
    });
    assert.equal(matched, true);
  }
  const headers: Record<string, string> = { "x-shared-test-ip": identity };
  for (let index: number = 0; index < 20; index++) {
    const request: NextRequest = new NextRequest(responsePath, { method: "PUT", headers });
    const response: Response = proxy(request);
    assert.notEqual(response.status, 429);
  }
  const exhaustedRequest: NextRequest = new NextRequest(responsePath, { method: "PUT", headers });
  const exhausted: Response = proxy(exhaustedRequest);
  assert.equal(exhausted.status, 429);
  const unaffectedPaths: string[] = [
    "/invite/ABC123",
    "/api/shared-invitations/ABC123/settings",
    "/api/shared-invitations/ABC123/responses",
  ];
  for (const path of unaffectedPaths) {
    const url: string = `https://example.invalid${path}`;
    const request: NextRequest = new NextRequest(url, { headers });
    const response: Response = proxy(request);
    assert.notEqual(response.status, 429);
  }
});

test("API detail lookup selects its requested field and tolerates missing errors", (): void => {
  const error: ResolvedApiError = {
    code: ApiErrorCode.Conflict,
    status: 409,
    message: null,
    cause: null,
    details: [
      { field: "another", message: "unrelated" },
      { field: "sharedInvitation", message: "conflict" },
    ],
  };
  const reason: string | undefined = apiErrorDetailMessage(error, "sharedInvitation");
  const absentField: string | undefined = apiErrorDetailMessage(error, "missing");
  const absentError: string | undefined = apiErrorDetailMessage(null, "sharedInvitation");
  assert.equal(reason, "conflict");
  assert.equal(absentField, undefined);
  assert.equal(absentError, undefined);
});
