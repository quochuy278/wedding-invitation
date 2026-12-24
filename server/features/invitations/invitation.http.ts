import "server-only";

import { ApiErrorCode, type ApiErrorResponse } from "@/lib/api/types";
import {
  checkRateLimit,
  type RateLimitPolicy,
  type RateLimitResult,
  requestIdentity,
} from "@/server/shared/http/rate-limit";
import { guestApiKey, guestApiKeyHeader } from "@/shared/contracts/guest-api";

type InvitationRateLimitPolicy = RateLimitPolicy & { usePlatformIp?: boolean };

const lookupPolicy: InvitationRateLimitPolicy = {
  namespace: "invitation-lookup",
  limit: 60,
  windowMs: 60 * 1000,
};

export const sharedInvitationWritePolicy: InvitationRateLimitPolicy = {
  namespace: "shared-invitation-write",
  limit: 20,
  windowMs: 60_000,
  blockDurationMs: 15 * 60_000,
  usePlatformIp: true,
};

export function requireGuestApiKey(request: Request): Response | null {
  if (request.headers.get(guestApiKeyHeader) === guestApiKey) return null;
  const body: ApiErrorResponse = {
    error: { code: ApiErrorCode.Forbidden, message: "A valid guest API key is required." },
  };
  return Response.json(body, {
    status: 403,
    headers: {
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

export function invitationRateLimit(
  request: Request,
  policy: InvitationRateLimitPolicy = lookupPolicy,
): Response | null {
  const identity: string = requestIdentity(request, policy.usePlatformIp);
  const result: RateLimitResult = checkRateLimit(policy, identity);
  if (result.allowed) return null;
  const body: ApiErrorResponse = {
    error: { code: ApiErrorCode.RateLimited, message: "Too many invitation lookups." },
  };
  return Response.json(body, {
    status: 429,
    headers: {
      "Retry-After": String(result.retryAfterSeconds),
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
