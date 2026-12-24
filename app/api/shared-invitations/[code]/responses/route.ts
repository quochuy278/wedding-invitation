import { parseInvitationListQuery } from "@/server/features/invitations/invitation.schema";
import {
  handleSharedInvitationRequest,
  parseSharedInvitationQuery,
  type SharedInvitationRouteContext,
} from "@/server/features/invitations/shared-invitation.http";
import { sharedInvitationService } from "@/server/features/invitations/shared-invitation.service";
import { ok } from "@/server/shared/http/api-response";
import type {
  AnonymousResponseListDto,
  SharedInvitationParams,
} from "@/shared/contracts/shared-invitation";

export async function GET(
  request: Request,
  context: SharedInvitationRouteContext,
): Promise<Response> {
  return handleSharedInvitationRequest(request, "adminRead", async (): Promise<Response> => {
    const { code }: { code: string } = await context.params;
    const params: SharedInvitationParams = parseSharedInvitationQuery<SharedInvitationParams>(
      request,
      parseInvitationListQuery,
    );
    const result: AnonymousResponseListDto = await sharedInvitationService.responses(code, params);
    return ok(result);
  });
}
