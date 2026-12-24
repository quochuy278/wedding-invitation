import {
  handleSharedInvitationRequest,
  parseSharedInvitationBody,
  readAnonymousResponseKey,
  type SharedInvitationRouteContext,
} from "@/server/features/invitations/shared-invitation.http";
import { parseAnonymousResponseInput } from "@/server/features/invitations/shared-invitation.schema";
import { sharedInvitationService } from "@/server/features/invitations/shared-invitation.service";
import { ok } from "@/server/shared/http/api-response";
import type {
  AnonymousResponseDto,
  AnonymousResponseInput,
} from "@/shared/contracts/shared-invitation";

export async function GET(
  request: Request,
  context: SharedInvitationRouteContext,
): Promise<Response> {
  return handleSharedInvitationRequest(request, "publicRead", async (): Promise<Response> => {
    const key: string = readAnonymousResponseKey(request);
    const { code }: { code: string } = await context.params;
    const result: AnonymousResponseDto | null = await sharedInvitationService.ownResponse(
      code,
      key,
    );
    return ok(result);
  });
}

export async function PUT(
  request: Request,
  context: SharedInvitationRouteContext,
): Promise<Response> {
  return handleSharedInvitationRequest(request, "publicWrite", async (): Promise<Response> => {
    const key: string = readAnonymousResponseKey(request);
    const { code }: { code: string } = await context.params;
    const input: AnonymousResponseInput = await parseSharedInvitationBody<AnonymousResponseInput>(
      request,
      parseAnonymousResponseInput,
    );
    const result: AnonymousResponseDto = await sharedInvitationService.saveResponse(
      code,
      key,
      input,
    );
    return ok(result);
  });
}
