import "server-only";

import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { now } from "@/shared/utils/date";

export type RateLimitPolicy = {
  namespace: string;
  limit: number;
  windowMs: number;
  blockDurationMs?: number;
};

type RateLimitBucket = {
  count: number;
  expiresAt: number;
  blockedUntil?: number;
};

export type RateLimitResult = {
  allowed: boolean;
  retryAfterSeconds: number;
};

// A per-process burst guard. Deployments with multiple instances also need an edge rate limit.
const buckets: Map<string, RateLimitBucket> = new Map<string, RateLimitBucket>();

export function checkRateLimit(policy: RateLimitPolicy, identity: string): RateLimitResult {
  const currentTime: number = now().valueOf();
  const key: string = createHash("sha256").update(`${policy.namespace}:${identity}`).digest("hex");
  let bucket: RateLimitBucket | undefined = buckets.get(key);
  if (bucket?.blockedUntil && bucket.blockedUntil > currentTime) {
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil((bucket.blockedUntil - currentTime) / 1000),
    };
  }
  if (!bucket || bucket.expiresAt <= currentTime) {
    for (const [bucketKey, entry] of buckets) {
      const expiry: number = entry.blockedUntil ?? entry.expiresAt;
      if (expiry <= currentTime) buckets.delete(bucketKey);
    }
    if (buckets.size >= 10000 && !bucket) return { allowed: false, retryAfterSeconds: 60 };
    const expiresAt: number = currentTime + policy.windowMs;
    bucket = { count: 0, expiresAt };
    buckets.set(key, bucket);
  }
  bucket.count += 1;
  if (bucket.count > policy.limit && policy.blockDurationMs) {
    bucket.blockedUntil = currentTime + policy.blockDurationMs;
  }
  const retryAt: number = bucket.blockedUntil ?? bucket.expiresAt;
  return {
    allowed: bucket.count <= policy.limit,
    retryAfterSeconds: Math.max(1, Math.ceil((retryAt - currentTime) / 1000)),
  };
}

export function requestIdentity(request: Request, usePlatformIp = false): string {
  // Configure only a single-value IP header that the deployment proxy overwrites.
  const header: string | undefined = process.env.TRUSTED_CLIENT_IP_HEADER;
  if (!header && usePlatformIp && process.env.VERCEL === "1") {
    const platformIp: string = request.headers.get("x-vercel-forwarded-for")?.trim() ?? "";
    const ipVersion: number = isIP(platformIp);
    if (ipVersion === 4) return platformIp;
    if (ipVersion === 6 && !platformIp.includes("%")) {
      return new URL(`http://[${platformIp}]`).hostname;
    }
  }
  const value: string | null = header ? request.headers.get(header) : null;
  return value && value.length <= 128 && !value.includes(",") ? value : "shared";
}
