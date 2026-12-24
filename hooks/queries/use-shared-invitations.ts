"use client";

import {
  type QueryClient,
  type QueryFunctionContext,
  type UseMutationResult,
  type UseQueryResult,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { ResolvedApiError } from "@/lib/api/error-resolver";
import { sharedInvitationService } from "@/services/invitations/shared-invitation.service";
import type {
  AnonymousResponseDto,
  AnonymousResponseInput,
  AnonymousResponseListDto,
  SharedInvitationInput,
  SharedInvitationListDto,
  SharedInvitationParams,
  SharedInvitationSettingsDto,
  SharedInvitationUpdate,
} from "@/shared/contracts/shared-invitation";

type SharedListKey = readonly ["shared-invitations", "list", SharedInvitationParams];
type SharedSettingsKey = readonly ["shared-invitations", string, "settings"];
type SharedResponsesKey = readonly [
  "shared-invitations",
  string,
  "responses",
  SharedInvitationParams,
];
type OwnResponseKey = readonly ["shared-invitations", string, "own", string];

export const sharedInvitationQueryKeys = {
  all: ["shared-invitations"] as const,
  list: (params: SharedInvitationParams): SharedListKey => ["shared-invitations", "list", params],
  settings: (code: string): SharedSettingsKey => ["shared-invitations", code, "settings"],
  responses: (code: string, params: SharedInvitationParams): SharedResponsesKey => [
    "shared-invitations",
    code,
    "responses",
    params,
  ],
  own: (code: string, key: string): OwnResponseKey => ["shared-invitations", code, "own", key],
};

export function useSharedInvitations(
  params: SharedInvitationParams,
): UseQueryResult<SharedInvitationListDto, ResolvedApiError> {
  const queryKey: SharedListKey = sharedInvitationQueryKeys.list(params);
  function fetchInvitations({ signal }: QueryFunctionContext): Promise<SharedInvitationListDto> {
    return sharedInvitationService.list(params, signal);
  }
  return useQuery<SharedInvitationListDto, ResolvedApiError>({
    queryKey,
    queryFn: fetchInvitations,
    staleTime: 0,
  });
}

export function useSharedInvitationSettings(
  code: string,
): UseQueryResult<SharedInvitationSettingsDto, ResolvedApiError> {
  const queryKey: SharedSettingsKey = sharedInvitationQueryKeys.settings(code);
  function fetchSettings({ signal }: QueryFunctionContext): Promise<SharedInvitationSettingsDto> {
    return sharedInvitationService.settings(code, signal);
  }
  return useQuery<SharedInvitationSettingsDto, ResolvedApiError>({
    queryKey,
    queryFn: fetchSettings,
    staleTime: 0,
  });
}

export function useSharedInvitationResponses(
  code: string,
  params: SharedInvitationParams,
): UseQueryResult<AnonymousResponseListDto, ResolvedApiError> {
  const queryKey: SharedResponsesKey = sharedInvitationQueryKeys.responses(code, params);
  function fetchResponses({ signal }: QueryFunctionContext): Promise<AnonymousResponseListDto> {
    return sharedInvitationService.responses(code, params, signal);
  }
  return useQuery<AnonymousResponseListDto, ResolvedApiError>({
    queryKey,
    queryFn: fetchResponses,
    staleTime: 0,
  });
}

export function useCreateSharedInvitation(): UseMutationResult<
  SharedInvitationSettingsDto,
  ResolvedApiError,
  SharedInvitationInput
> {
  const queryClient: QueryClient = useQueryClient();
  function refreshInvitations(): Promise<void> {
    return queryClient.invalidateQueries({ queryKey: sharedInvitationQueryKeys.all });
  }
  return useMutation<SharedInvitationSettingsDto, ResolvedApiError, SharedInvitationInput>({
    mutationFn: sharedInvitationService.create,
    onSuccess: refreshInvitations,
  });
}

export function useUpdateSharedInvitation(
  code: string,
): UseMutationResult<SharedInvitationSettingsDto, ResolvedApiError, SharedInvitationUpdate> {
  const queryClient: QueryClient = useQueryClient();
  function updateInvitation(input: SharedInvitationUpdate): Promise<SharedInvitationSettingsDto> {
    return sharedInvitationService.update(code, input);
  }
  function refreshInvitations(): Promise<void> {
    return queryClient.invalidateQueries({ queryKey: sharedInvitationQueryKeys.all });
  }
  return useMutation<SharedInvitationSettingsDto, ResolvedApiError, SharedInvitationUpdate>({
    mutationFn: updateInvitation,
    onSettled: refreshInvitations,
  });
}

export function useAnonymousResponse(
  code: string,
  key: string,
): UseQueryResult<AnonymousResponseDto | null, ResolvedApiError> {
  const queryKey: OwnResponseKey = sharedInvitationQueryKeys.own(code, key);
  const enabled: boolean = key !== "";
  function fetchOwnResponse({
    signal,
  }: QueryFunctionContext): Promise<AnonymousResponseDto | null> {
    return sharedInvitationService.ownResponse(code, key, signal);
  }
  return useQuery<AnonymousResponseDto | null, ResolvedApiError>({
    queryKey,
    queryFn: fetchOwnResponse,
    enabled,
    staleTime: 0,
  });
}

export function useSaveAnonymousResponse(
  code: string,
  key: string,
): UseMutationResult<AnonymousResponseDto, ResolvedApiError, AnonymousResponseInput> {
  const queryClient: QueryClient = useQueryClient();
  const queryKey: OwnResponseKey = sharedInvitationQueryKeys.own(code, key);
  function saveResponse(input: AnonymousResponseInput): Promise<AnonymousResponseDto> {
    return sharedInvitationService.saveResponse(code, key, input);
  }
  function storeSavedResponse(response: AnonymousResponseDto): void {
    queryClient.setQueryData<AnonymousResponseDto>(queryKey, response);
  }
  return useMutation<AnonymousResponseDto, ResolvedApiError, AnonymousResponseInput>({
    mutationFn: saveResponse,
    onSuccess: storeSavedResponse,
  });
}
