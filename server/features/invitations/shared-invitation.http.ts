import "server-only";

import { ApiErrorCode, type ApiErrorResponse } from "@/lib/api/types";
import { hasTrustedOrigin } from "@/server/features/auth/auth.config";
import { authError, getAdminSession, privateResponse } from "@/server/features/auth/auth.http";
import { badRequest } from "@/server/shared/http/api-response";
import type { ParseResult, ValidationError } from "@/server/shared/validation/schema";
import type { AuthSessionDto } from "@/shared/contracts/auth";
import { invitationInputLimits } from "@/shared/contracts/invitation";
import {
  anonymousResponseKeyHeader,
  anonymousResponseKeyPattern,
} from "@/shared/contracts/shared-invitation";
import { SharedInvitationError } from "./invitation.errors";
import { requireGuestApiKey } from "./invitation.http";

type SharedAccess = "adminRead" | "adminWrite" | "publicRead" | "publicWrite";
export type SharedInvitationRouteContext = { params: Promise<{ code: string }> };

class SharedInputError extends Error {
  constructor(public readonly details: ValidationError[]) {
    super("Invalid shared invitation input.");
  }
}

function sharedInvitationErrorResponse(error: SharedInvitationError): Response {
  const missing: boolean = error.reason === "notFound";
  const invalid: boolean = error.reason === "invalidDeadline" || error.reason === "addressNotFound";
  const code: ApiErrorCode = missing
    ? ApiErrorCode.NotFound
    : invalid
      ? ApiErrorCode.BadRequest
      : ApiErrorCode.Conflict;
  const status: number = missing ? 404 : invalid ? 400 : 409;
  const field: string =
    error.reason === "invalidDeadline"
      ? "expiresAt"
      : error.reason === "addressNotFound"
        ? "addressId"
        : "sharedInvitation";
  const body: ApiErrorResponse = {
    error: {
      code,
      message: "Shared invitation request could not be completed.",
      details: [{ field, message: error.reason }],
    },
  };
  const response: Response = Response.json(body, { status });
  return privateResponse(response);
}

export async function handleSharedInvitationRequest(
  request: Request,
  access: SharedAccess,
  handler: () => Promise<Response>,
): Promise<Response> {
  try {
    const admin: boolean = access === "adminRead" || access === "adminWrite";
    const write: boolean = access === "adminWrite" || access === "publicWrite";
    if (admin) {
      const session: AuthSessionDto | null = await getAdminSession();
      if (!session) return authError(ApiErrorCode.Unauthorized, "Authentication required.", 401);
    } else {
      const denied: Response | null = requireGuestApiKey(request);
      if (denied) return denied;
    }
    const trustedOrigin: boolean = !write || hasTrustedOrigin(request);
    if (!trustedOrigin) return authError(ApiErrorCode.Forbidden, "Untrusted request origin.", 403);
    const response: Response = await handler();
    return privateResponse(response);
  } catch (error: unknown) {
    if (error instanceof SharedInputError) return badRequest(error.message, error.details);
    if (error instanceof SharedInvitationError) return sharedInvitationErrorResponse(error);
    const errorName: string = error instanceof Error ? error.name : "UnknownError";
    console.error("Shared invitation request failed:", errorName);
    return authError(
      ApiErrorCode.Unavailable,
      "Shared invitations are temporarily unavailable.",
      503,
    );
  }
}

export async function parseSharedInvitationBody<T>(
  request: Request,
  parse: (value: unknown) => ParseResult<T>,
): Promise<T> {
  const text: string = await request.text();
  const oversized: boolean = text.length > invitationInputLimits.httpBodyLength;
  if (oversized) throw new SharedInputError([{ field: "body", message: "Request is too large." }]);

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new SharedInputError([{ field: "body", message: "Must be valid JSON." }]);
  }

  const parsed: ParseResult<T> = parse(body);
  if (!parsed.success) throw new SharedInputError(parsed.errors);
  return parsed.data;
}

export function parseSharedInvitationQuery<T>(
  request: Request,
  parse: (query: URLSearchParams) => ParseResult<T>,
): T {
  const url: URL = new URL(request.url);
  const query: URLSearchParams = url.searchParams;
  const parsed: ParseResult<T> = parse(query);
  if (!parsed.success) throw new SharedInputError(parsed.errors);
  return parsed.data;
}

export function readAnonymousResponseKey(request: Request): string {
  const key: string = request.headers.get(anonymousResponseKeyHeader) ?? "";
  const validKey: boolean = anonymousResponseKeyPattern.test(key);
  if (!validKey)
    throw new SharedInputError([
      { field: "responseKey", message: "A valid response key is required." },
    ]);
  return key;
}
