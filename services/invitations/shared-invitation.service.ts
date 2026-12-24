import type { AxiosResponse } from "axios";
import { apiClient } from "@/lib/api/client";
import type { ApiResponse } from "@/lib/api/types";
import { guestApiHeaders } from "@/shared/contracts/guest-api";
import {
  type AnonymousResponseDto,
  type AnonymousResponseInput,
  type AnonymousResponseListDto,
  anonymousResponseKeyHeader,
  type SharedInvitationDto,
  type SharedInvitationInput,
  type SharedInvitationListDto,
  type SharedInvitationParams,
  type SharedInvitationSettingsDto,
  type SharedInvitationUpdate,
} from "@/shared/contracts/shared-invitation";

function invitationPath(code: string): string {
  const encodedCode: string = encodeURIComponent(code);
  return `/shared-invitations/${encodedCode}`;
}

export const sharedInvitationService = {
  async list(
    params: SharedInvitationParams,
    signal?: AbortSignal,
  ): Promise<SharedInvitationListDto> {
    const result: AxiosResponse<ApiResponse<SharedInvitationListDto>> = await apiClient.get<
      ApiResponse<SharedInvitationListDto>
    >("/shared-invitations", { params, signal });
    return result.data.data;
  },
  async create(input: SharedInvitationInput): Promise<SharedInvitationSettingsDto> {
    const result: AxiosResponse<ApiResponse<SharedInvitationSettingsDto>> = await apiClient.post<
      ApiResponse<SharedInvitationSettingsDto>
    >("/shared-invitations", input);
    return result.data.data;
  },
  async settings(code: string, signal?: AbortSignal): Promise<SharedInvitationSettingsDto> {
    const invitationUrl: string = invitationPath(code);
    const path: string = `${invitationUrl}/settings`;
    const result: AxiosResponse<ApiResponse<SharedInvitationSettingsDto>> = await apiClient.get<
      ApiResponse<SharedInvitationSettingsDto>
    >(path, { signal });
    return result.data.data;
  },
  async update(code: string, input: SharedInvitationUpdate): Promise<SharedInvitationSettingsDto> {
    const invitationUrl: string = invitationPath(code);
    const path: string = `${invitationUrl}/settings`;
    const result: AxiosResponse<ApiResponse<SharedInvitationSettingsDto>> = await apiClient.patch<
      ApiResponse<SharedInvitationSettingsDto>
    >(path, input);
    return result.data.data;
  },
  async get(code: string, signal?: AbortSignal): Promise<SharedInvitationDto> {
    const path: string = invitationPath(code);
    const result: AxiosResponse<ApiResponse<SharedInvitationDto>> = await apiClient.get<
      ApiResponse<SharedInvitationDto>
    >(path, {
      signal,
      headers: guestApiHeaders,
    });
    return result.data.data;
  },
  async responses(
    code: string,
    params: SharedInvitationParams,
    signal?: AbortSignal,
  ): Promise<AnonymousResponseListDto> {
    const invitationUrl: string = invitationPath(code);
    const path: string = `${invitationUrl}/responses`;
    const result: AxiosResponse<ApiResponse<AnonymousResponseListDto>> = await apiClient.get<
      ApiResponse<AnonymousResponseListDto>
    >(path, {
      params,
      signal,
    });
    return result.data.data;
  },
  async ownResponse(
    code: string,
    key: string,
    signal?: AbortSignal,
  ): Promise<AnonymousResponseDto | null> {
    const invitationUrl: string = invitationPath(code);
    const path: string = `${invitationUrl}/response`;
    const headers: Record<string, string> = {
      ...guestApiHeaders,
      [anonymousResponseKeyHeader]: key,
    };
    const result: AxiosResponse<ApiResponse<AnonymousResponseDto | null>> = await apiClient.get<
      ApiResponse<AnonymousResponseDto | null>
    >(path, {
      headers,
      signal,
    });
    return result.data.data;
  },
  async saveResponse(
    code: string,
    key: string,
    input: AnonymousResponseInput,
  ): Promise<AnonymousResponseDto> {
    const invitationUrl: string = invitationPath(code);
    const path: string = `${invitationUrl}/response`;
    const headers: Record<string, string> = {
      ...guestApiHeaders,
      [anonymousResponseKeyHeader]: key,
    };
    const result: AxiosResponse<ApiResponse<AnonymousResponseDto>> = await apiClient.put<
      ApiResponse<AnonymousResponseDto>
    >(path, input, { headers });
    return result.data.data;
  },
};
