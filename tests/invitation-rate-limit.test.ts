import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { afterEach, test } from "node:test";
import nextTesting from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { ApiErrorCode } from "@/lib/api/types";
import { config, proxy } from "@/proxy";
import { requestIdentity } from "@/server/shared/http/rate-limit";

const originalHeader = process.env.TRUSTED_CLIENT_IP_HEADER;
const originalVercel = process.env.VERCEL;
// The installed Next.js package still exports this test helper under its legacy name.
const { unstable_doesMiddlewareMatch: doesProxyMatch } = nextTesting;
const testHeader = "x-test-client-ip";
const paths = [
  "/api/invitations/ABC123",
  "/api/invitations/validate",
  "/invitation/ABC123",
  "/ticket/ABC123",
  "/api/invitations/ABC123/ticket/qr",
  "/api/rsvps",
  "/api/wishes",
];

afterEach(() => {
  if (originalHeader === undefined) delete process.env.TRUSTED_CLIENT_IP_HEADER;
  else process.env.TRUSTED_CLIENT_IP_HEADER = originalHeader;
  if (originalVercel === undefined) delete process.env.VERCEL;
  else process.env.VERCEL = originalVercel;
});

function sharedWrite(identity: string, code = "ABC123"): NextRequest {
  return new NextRequest(`https://wedding.example/api/shared-invitations/${code}/response/`, {
    method: "PUT",
    headers: { [testHeader]: identity },
  });
}

test("shared RSVP permits twenty writes per minute and blocks the next for fifteen minutes", async () => {
  process.env.TRUSTED_CLIENT_IP_HEADER = testHeader;
  const identity = randomUUID();
  for (let index = 0; index < 20; index++) {
    assert.equal(proxy(sharedWrite(identity, index % 2 ? "ABC123" : "XYZ987")).status, 200);
  }
  const blocked = proxy(sharedWrite(identity));
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get("retry-after"), "900");
  assert.equal(blocked.headers.get("cache-control"), "no-store");
  assert.equal((await blocked.json()).error.code, ApiErrorCode.RateLimited);
  assert.equal(proxy(sharedWrite(randomUUID())).status, 200);
});

test("shared RSVP cooldown survives window expiry and cleanup without extending on retries", (context) => {
  process.env.TRUSTED_CLIENT_IP_HEADER = testHeader;
  context.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const identity = randomUUID();
  for (let index = 0; index < 21; index++) proxy(sharedWrite(identity));
  context.mock.timers.tick(60_000);
  proxy(sharedWrite(randomUUID()));
  const retry = proxy(sharedWrite(identity));
  assert.equal(retry.status, 429);
  assert.equal(retry.headers.get("retry-after"), "840");
  context.mock.timers.tick(840_000);
  assert.equal(proxy(sharedWrite(identity)).status, 200);
});

test("shared RSVP uses a fresh minute window before any violation", (context) => {
  process.env.TRUSTED_CLIENT_IP_HEADER = testHeader;
  context.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const identity = randomUUID();
  for (let index = 0; index < 20; index++) proxy(sharedWrite(identity));
  context.mock.timers.tick(60_000);
  assert.equal(proxy(sharedWrite(identity)).status, 200);
});

test("a shared RSVP block leaves reads, admin APIs and personal RSVP on their existing budgets", () => {
  process.env.TRUSTED_CLIENT_IP_HEADER = testHeader;
  const identity = randomUUID();
  for (let index = 0; index < 21; index++) proxy(sharedWrite(identity));
  const headers = { [testHeader]: identity };
  for (const path of [
    "/invite/ABC123",
    "/api/shared-invitations/ABC123",
    "/api/shared-invitations/ABC123/response",
    "/api/shared-invitations/ABC123/settings",
    "/api/shared-invitations/ABC123/responses",
  ]) {
    const response = proxy(new NextRequest(`https://wedding.example${path}`, { headers }));
    assert.equal(response.status, 200, path);
  }
  for (let index = 0; index < 30; index++) {
    const response = proxy(
      new NextRequest("https://wedding.example/api/rsvps", { method: "POST", headers }),
    );
    assert.equal(response.status, 200);
  }
});

test("only shared RSVP opts into Vercel's validated platform IP header", () => {
  delete process.env.TRUSTED_CLIENT_IP_HEADER;
  process.env.VERCEL = "1";
  const input = new Request("https://wedding.example", {
    headers: {
      "x-vercel-forwarded-for": "203.0.113.17",
      "x-forwarded-for": "198.51.100.5",
    },
  });
  assert.equal(requestIdentity(input), "shared");
  assert.equal(requestIdentity(input, true), "203.0.113.17");
  for (const value of ["bad-ip", "203.0.113.1, 203.0.113.2", "fe80::1%eth0"]) {
    const malformed = new Request("https://wedding.example", {
      headers: { "x-vercel-forwarded-for": value },
    });
    assert.equal(requestIdentity(malformed, true), "shared");
  }
  const ipv6 = new Request("https://wedding.example", {
    headers: { "x-vercel-forwarded-for": "2001:0DB8:0:0:0:0:0:1" },
  });
  assert.equal(requestIdentity(ipv6, true), "[2001:db8::1]");
  for (let index = 0; index < 20; index++) {
    const write = new NextRequest(
      "https://wedding.example/api/shared-invitations/ABC123/response",
      {
        method: "PUT",
        headers: { "x-vercel-forwarded-for": "203.0.113.17" },
      },
    );
    assert.equal(proxy(write).status, 200);
  }
  const blocked = new NextRequest(
    "https://wedding.example/api/shared-invitations/ABC123/response",
    {
      method: "PUT",
      headers: { "x-vercel-forwarded-for": "203.0.113.17", "x-forwarded-for": "203.0.113.99" },
    },
  );
  assert.equal(proxy(blocked).status, 429);
  const otherIp = new NextRequest(
    "https://wedding.example/api/shared-invitations/ABC123/response",
    {
      method: "PUT",
      headers: { "x-vercel-forwarded-for": "203.0.113.18" },
    },
  );
  assert.equal(proxy(otherIp).status, 200);
  process.env.TRUSTED_CLIENT_IP_HEADER = "x-trusted-test-ip";
  const explicit = new Request("https://wedding.example", {
    headers: {
      "x-trusted-test-ip": "198.51.100.1",
      "x-vercel-forwarded-for": "203.0.113.17",
    },
  });
  assert.equal(requestIdentity(explicit, true), "198.51.100.1");
  delete process.env.TRUSTED_CLIENT_IP_HEADER;
  delete process.env.VERCEL;
  assert.equal(requestIdentity(input, true), "shared");
});

function request(path: string, identity: string, headers?: HeadersInit): NextRequest {
  const input = new Headers(headers);
  input.set(testHeader, identity);
  return new NextRequest(`https://wedding.example${path}`, {
    method: ["/api/invitations/validate", "/api/rsvps", "/api/wishes"].some(
      (endpoint) => path.split("?")[0] === endpoint,
    )
      ? "POST"
      : "GET",
    headers: input,
  });
}

test("proxy covers all public lookup paths including RSC, prefetch and trailing slashes", () => {
  for (const path of paths) {
    for (const suffix of ["", "/", "?_rsc=probe"]) {
      assert.equal(
        doesProxyMatch({
          config,
          nextConfig: {},
          url: `${path}${suffix}`,
          headers: { rsc: "1", "next-router-prefetch": "1", purpose: "prefetch" },
        }),
        true,
        `${path}${suffix}`,
      );
    }
  }
  for (const path of [
    "/",
    "/login",
    "/dashboard",
    "/api/invitations",
    "/api/invitations/",
    "/api/invitation-tickets/verify",
    "/_next/static/app.js",
  ]) {
    assert.equal(doesProxyMatch({ config, nextConfig: {}, url: path }), false, path);
  }
});

test("changing codes, entry points or RSC/prefetch headers does not renew the lookup budget", async () => {
  process.env.TRUSTED_CLIENT_IP_HEADER = testHeader;
  const identity = randomUUID();
  for (let index = 0; index < 60; index += 1) {
    const path = paths[index % paths.length].replace("ABC123", index % 2 ? "ABC123" : "XYZ987");
    const response = proxy(request(path, identity));
    assert.equal(response.headers.get("x-middleware-next"), "1", `request ${index + 1}`);
  }
  for (const path of paths) {
    const response = proxy(
      request(`${path}?_rsc=probe`, identity, {
        rsc: "1",
        "next-router-prefetch": "1",
        purpose: "prefetch",
        "x-forwarded-for": randomUUID(),
        "x-middleware-subrequest": "proxy:proxy:proxy:proxy:proxy",
      }),
    );
    assert.equal(response.status, 429, path);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
    const retryAfter = Number(response.headers.get("retry-after"));
    assert.ok(retryAfter >= 1 && retryAfter <= 60);
    assert.equal((await response.json()).error.code, ApiErrorCode.RateLimited);
  }
  assert.equal(proxy(request(paths[0], randomUUID())).headers.get("x-middleware-next"), "1");
});

test("caller-controlled forwarded headers cannot split the fallback budget", () => {
  delete process.env.TRUSTED_CLIENT_IP_HEADER;
  for (let index = 0; index < 60; index += 1) {
    const response = proxy(
      request(paths[index % paths.length], randomUUID(), {
        "x-forwarded-for": randomUUID(),
        "x-real-ip": randomUUID(),
      }),
    );
    assert.equal(response.headers.get("x-middleware-next"), "1");
  }
  assert.equal(
    proxy(request(paths[2], randomUUID(), { "x-forwarded-for": randomUUID() })).status,
    429,
  );
});

test("the lookup budget recovers when its window expires", (context) => {
  process.env.TRUSTED_CLIENT_IP_HEADER = testHeader;
  const identity = randomUUID();
  const start = Date.now();
  context.mock.timers.enable({ apis: ["Date"], now: start });
  for (let index = 0; index < 60; index += 1) proxy(request(paths[0], identity));
  assert.equal(proxy(request(paths[1], identity)).status, 429);
  context.mock.timers.tick(60_000);
  assert.equal(proxy(request(paths[2], identity)).headers.get("x-middleware-next"), "1");
});

test("admin response reads remain outside the guest write budget", () => {
  process.env.TRUSTED_CLIENT_IP_HEADER = testHeader;
  const identity = randomUUID();
  for (let index = 0; index < 60; index++) proxy(request(paths[0], identity));
  assert.equal(proxy(request("/api/rsvps", identity)).status, 429);
  assert.equal(proxy(request("/api/wishes", identity)).status, 429);
  for (const path of ["/api/rsvps", "/api/wishes?code=ABC123"]) {
    const input = new NextRequest(`https://wedding.example${path}`, {
      headers: { [testHeader]: identity },
    });
    assert.equal(proxy(input).headers.get("x-middleware-next"), "1");
  }
});
