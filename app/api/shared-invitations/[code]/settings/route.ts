import {
  handleSharedInvitationRequest,
  parseSharedInvitationBody,
  type SharedInvitationRouteContext,
} from "@/server/features/invitations/shared-invitation.http";
import { parseSharedInvitationUpdate } from "@/server/features/invitations/shared-invitation.schema";
import { sharedInvitationService } from "@/server/features/invitations/shared-invitation.service";
import { ok } from "@/server/shared/http/api-response";
import type {
  SharedInvitationSettingsDto,
  SharedInvitationUpdate,
} from "@/shared/contracts/shared-invitation";

export async function GET(
  request: Request,
  context: SharedInvitationRouteContext,
): Promise<Response> {
  return handleSharedInvitationRequest(request, "adminRead", async (): Promise<Response> => {
    const { code }: { code: string } = await context.params;
    const result: SharedInvitationSettingsDto = await sharedInvitationService.settings(code);
    return ok(result);
  });
}

export async function PATCH(
  request: Request,
  context: SharedInvitationRouteContext,
): Promise<Response> {
  return handleSharedInvitationRequest(request, "adminWrite", async (): Promise<Response> => {
    const { code }: { code: string } = await context.params;
    const input: SharedInvitationUpdate = await parseSharedInvitationBody<SharedInvitationUpdate>(
      request,
      parseSharedInvitationUpdate,
    );
    const result: SharedInvitationSettingsDto = await sharedInvitationService.update(code, input);
    return ok(result);
  });
}
