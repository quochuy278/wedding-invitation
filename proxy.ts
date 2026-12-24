import { type NextRequest, NextResponse } from "next/server";
import {
  invitationRateLimit,
  sharedInvitationWritePolicy,
} from "@/server/features/invitations/invitation.http";

export function proxy(request: NextRequest): Response {
  const path: string = request.nextUrl.pathname.replace(/\/$/, "");
  const sharedAdminRoute: boolean = /^\/api\/shared-invitations\/[^/]+\/(settings|responses)$/.test(
    path,
  );
  if (sharedAdminRoute) return NextResponse.next();
  const responsePath: boolean = /^\/api\/shared-invitations\/[^/]+\/response$/.test(path);
  const sharedResponseWrite: boolean = request.method === "PUT" && responsePath;
  if (sharedResponseWrite) {
    const limitedWrite: Response | null = invitationRateLimit(request, sharedInvitationWritePolicy);
    return limitedWrite ?? NextResponse.next();
  }
  const adminResponsePath: boolean = path === "/api/rsvps" || path === "/api/wishes";
  const adminResponseRead: boolean = request.method === "GET" && adminResponsePath;
  if (adminResponseRead) return NextResponse.next();
  // Proxy and rendering have separate runtimes; count each lookup only here.
  const limitedRead: Response | null = invitationRateLimit(request);
  return limitedRead ?? NextResponse.next();
}

export const config = {
  // Include RSC and prefetch requests so request headers cannot bypass the guard.
  matcher: [
    "/invite/:path*",
    "/api/shared-invitations/:code/:path*",
    "/invitation/:path*",
    "/ticket/:path*",
    "/api/invitations/:code/:path*",
    "/api/rsvps",
    "/api/wishes",
  ],
};
