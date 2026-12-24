import {
  handleSharedInvitationRequest,
  type SharedInvitationRouteContext,
} from "@/server/features/invitations/shared-invitation.http";
import { sharedInvitationService } from "@/server/features/invitations/shared-invitation.service";
import { notFound, ok } from "@/server/shared/http/api-response";
import type { SharedInvitationDto } from "@/shared/contracts/shared-invitation";

export async function GET(
  request: Request,
  context: SharedInvitationRouteContext,
): Promise<Response> {
  return handleSharedInvitationRequest(request, "publicRead", async (): Promise<Response> => {
    const { code }: { code: string } = await context.params;
    const invitation: SharedInvitationDto | null = await sharedInvitationService.get(code);
    return invitation ? ok(invitation) : notFound("Invitation is unavailable.");
  });
}
