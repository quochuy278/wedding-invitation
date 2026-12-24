import { parseInvitationListQuery } from "@/server/features/invitations/invitation.schema";
import {
  handleSharedInvitationRequest,
  parseSharedInvitationBody,
  parseSharedInvitationQuery,
} from "@/server/features/invitations/shared-invitation.http";
import { parseSharedInvitationInput } from "@/server/features/invitations/shared-invitation.schema";
import { sharedInvitationService } from "@/server/features/invitations/shared-invitation.service";
import { ok } from "@/server/shared/http/api-response";
import type {
  SharedInvitationInput,
  SharedInvitationListDto,
  SharedInvitationParams,
  SharedInvitationSettingsDto,
} from "@/shared/contracts/shared-invitation";

export async function GET(request: Request): Promise<Response> {
  return handleSharedInvitationRequest(request, "adminRead", async (): Promise<Response> => {
    const params: SharedInvitationParams = parseSharedInvitationQuery<SharedInvitationParams>(
      request,
      parseInvitationListQuery,
    );
    const result: SharedInvitationListDto = await sharedInvitationService.list(params);
    return ok(result);
  });
}

export async function POST(request: Request): Promise<Response> {
  return handleSharedInvitationRequest(request, "adminWrite", async (): Promise<Response> => {
    const input: SharedInvitationInput = await parseSharedInvitationBody<SharedInvitationInput>(
      request,
      parseSharedInvitationInput,
    );
    const result: SharedInvitationSettingsDto = await sharedInvitationService.create(input);
    return ok(result);
  });
}
