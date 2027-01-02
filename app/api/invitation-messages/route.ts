import { ApiErrorCode } from "@/lib/api/types";
import { authError, getAdminSession, privateResponse } from "@/server/features/auth/auth.http";
import { invitationService } from "@/server/features/invitations/invitation.service";
import { ok } from "@/server/shared/http/api-response";
import type { InvitationMessageListDto } from "@/shared/contracts/invitation";

export async function GET(): Promise<Response> {
  try {
    const session = await getAdminSession();
    if (!session) return authError(ApiErrorCode.Unauthorized, "Authentication required.", 401);
    const messages: InvitationMessageListDto = await invitationService.listMessages();
    return privateResponse(ok(messages));
  } catch (error: unknown) {
    console.error(
      "Invitation message list request failed:",
      error instanceof Error ? error.name : "UnknownError",
    );
    return authError(
      ApiErrorCode.Unavailable,
      "Invitation messages are temporarily unavailable.",
      503,
    );
  }
}
