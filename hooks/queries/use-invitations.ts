"use client";

import {
  type UseMutationResult,
  type UseQueryResult,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { ResolvedApiError } from "@/lib/api/error-resolver";
import { invitationService } from "@/services/invitations/invitation.service";
import type {
  CreatedInvitationDto,
  CreateInvitationInput,
  InvitationDto,
  InvitationListDto,
  InvitationListParams,
  InvitationMessageListDto,
  UpdateInvitationManagementInput,
  UpdateInvitationMessageInput,
  UpdateInvitationNoteInput,
  ValidateInvitationCodeInput,
} from "@/shared/contracts/invitation";
import { rsvpQueryKeys } from "./use-rsvps";

export const invitationQueryKeys = {
  all: ["invitations"] as const,
  list: (params: InvitationListParams, timeZone?: string) =>
    [...invitationQueryKeys.all, "list", params, timeZone] as const,
  messages: () => [...invitationQueryKeys.all, "messages"] as const,
};

export function useCreateInvitation() {
  const queryClient = useQueryClient();
  async function handleCreatedInvitation(): Promise<void> {
    const filters = { queryKey: invitationQueryKeys.all };
    await queryClient.invalidateQueries(filters);
  }
  return useMutation<CreatedInvitationDto, ResolvedApiError, CreateInvitationInput>({
    mutationFn: invitationService.create,
    onSuccess: handleCreatedInvitation,
  });
}

export function useInvitations(params: InvitationListParams, timeZone?: string) {
  return useQuery<InvitationListDto, ResolvedApiError>({
    queryKey: invitationQueryKeys.list(params, timeZone),
    queryFn: ({ signal }) => invitationService.list(params, signal, timeZone),
    staleTime: 0,
    retry: (failureCount, error) =>
      error.status !== 401 && error.status !== 403 && failureCount < 1,
  });
}

export function useInvitationMessages(): UseQueryResult<
  InvitationMessageListDto,
  ResolvedApiError
> {
  return useQuery<InvitationMessageListDto, ResolvedApiError>({
    queryKey: invitationQueryKeys.messages(),
    queryFn: ({ signal }) => invitationService.listMessages(signal),
    staleTime: 0,
    retry: (failureCount, error) =>
      error.status !== 401 && error.status !== 403 && failureCount < 1,
  });
}

type InvitationMessageMutationInput = UpdateInvitationMessageInput & { code: string };

export function useUpdateInvitationMessage(): UseMutationResult<
  void,
  ResolvedApiError,
  InvitationMessageMutationInput
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ code, isSent }) => invitationService.updateMessage(code, { isSent }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: invitationQueryKeys.messages() }),
  });
}

export function useResendInvitationEmail(): UseMutationResult<void, ResolvedApiError, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: invitationService.resendEmail,
    onSettled: () => queryClient.invalidateQueries({ queryKey: invitationQueryKeys.all }),
  });
}

type InvitationNoteMutationInput = UpdateInvitationNoteInput & { code: string };

type InvitationManagementMutationInput = { code: string; input: UpdateInvitationManagementInput };

export function useUpdateInvitationManagement(): UseMutationResult<
  void,
  ResolvedApiError,
  InvitationManagementMutationInput
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ code, input }) => invitationService.updateManagement(code, input),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: invitationQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: rsvpQueryKeys.all }),
      ]);
    },
  });
}

export function useUpdateInvitationNote(): UseMutationResult<
  void,
  ResolvedApiError,
  InvitationNoteMutationInput
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ code, adminNote }) => invitationService.updateAdminNote(code, { adminNote }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: invitationQueryKeys.all }),
  });
}

type InvitationCodeCheckResult = InvitationDto | null;
type CheckInvitationCodeMutation = UseMutationResult<
  InvitationCodeCheckResult,
  ResolvedApiError,
  ValidateInvitationCodeInput
>;

export function useCheckInvitationCode(): CheckInvitationCodeMutation {
  return useMutation<InvitationCodeCheckResult, ResolvedApiError, ValidateInvitationCodeInput>({
    mutationFn: async (input: ValidateInvitationCodeInput): Promise<InvitationCodeCheckResult> => {
      const validation = await invitationService.validateCode(input);

      return validation.isValid ? invitationService.getByCode(input.code) : null;
    },
  });
}
