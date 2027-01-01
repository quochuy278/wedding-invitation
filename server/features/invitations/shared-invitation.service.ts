import "server-only";

import { createHash, type Hash } from "node:crypto";
import { toAddressDto } from "@/server/features/addresses/address.service";
import type { AddressDto } from "@/shared/contracts/address";
import type {
  AnonymousResponseDto,
  AnonymousResponseInput,
  AnonymousResponseListDto,
  SharedInvitationDto,
  SharedInvitationInput,
  SharedInvitationListDto,
  SharedInvitationListItemDto,
  SharedInvitationParams,
  SharedInvitationSettingsDto,
  SharedInvitationSummary,
  SharedInvitationUpdate,
  SharedRegistrationState,
} from "@/shared/contracts/shared-invitation";
import { now, timestampValue } from "@/shared/utils/date";
import { isInvitationCode, normalizeInvitationCode } from "@/shared/utils/invitation-code";
import { SharedInvitationError } from "./invitation.errors";
import {
  type AnonymousResponsePageRecord,
  type AnonymousResponseRecord,
  type SharedInvitationPageRecord,
  type SharedInvitationRecord,
  type SharedResponseGroupRecord,
  sharedInvitationRepository,
} from "./shared-invitation.repository";

function normalizeSharedCode(code: string): string {
  const normalizedCode: string = normalizeInvitationCode(code);
  const validCode: boolean = isInvitationCode(normalizedCode);
  if (!validCode) throw new SharedInvitationError("notFound");
  return normalizedCode;
}

function toSharedInvitation(record: SharedInvitationRecord): SharedInvitationDto {
  const deadline: number = record.expires_at.valueOf();
  const currentTime: number = now().valueOf();
  const expired: boolean = deadline <= currentTime;
  const registrationState: SharedRegistrationState = record.closed_at
    ? "closed"
    : expired
      ? "expired"
      : "open";
  const expiresAt: string = record.expires_at.toISOString();
  const address: AddressDto = toAddressDto(record.address);
  return {
    id: record.id,
    code: record.code,
    personalMessage: record.personal_message,
    inviterName: record.inviter_name,
    expiresAt,
    registrationState,
    address,
  };
}

function sharedInvitationOrigin(): URL {
  const production: boolean = process.env.NODE_ENV === "production";
  const applicationUrl: string | undefined = process.env.APP_URL?.trim();
  const developmentUrl: string | undefined = production
    ? undefined
    : process.env.AUTH_ORIGIN?.trim();
  const configuredOrigin: string | undefined = applicationUrl || developmentUrl;
  if (!configuredOrigin) throw new Error("APP_URL is required for invitation sharing.");
  const origin: URL = new URL(configuredOrigin);
  const allowedProtocol: boolean =
    origin.protocol === "https:" || (!production && origin.protocol === "http:");
  const invalidOrigin: boolean =
    !allowedProtocol || Boolean(origin.username || origin.password || origin.search || origin.hash);
  if (invalidOrigin) throw new Error("Invalid public application origin.");
  return origin;
}

function toSettings(record: SharedInvitationRecord): SharedInvitationSettingsDto {
  const origin: URL = sharedInvitationOrigin();
  const invitationPath: string = `/invite/${record.code}`;
  const invitationUrl: URL = new URL(invitationPath, origin.origin);
  const shareUrl: string = invitationUrl.href;
  const invitation: SharedInvitationDto = toSharedInvitation(record);
  return { ...invitation, version: record.version, shareUrl };
}

function toResponse(record: AnonymousResponseRecord): AnonymousResponseDto {
  const createdAt: string = record.created_at.toISOString();
  const updatedAt: string = record.updated_at.toISOString();
  return {
    id: record.id,
    fullName: record.full_name,
    email: record.email,
    phoneNumber: record.phone_number,
    guestCount: record.guest_count,
    version: record.version,
    createdAt,
    updatedAt,
  };
}

function responseKeyHash(key: string): string {
  const hash: Hash = createHash("sha256");
  hash.update(key);
  return hash.digest("hex");
}

function summarizeResponses(groups: SharedResponseGroupRecord[]): SharedInvitationSummary {
  const summary: SharedInvitationSummary = { responseCount: 0, guestCount: 0 };
  for (const group of groups) {
    const groupGuestCount: number = group._sum.guest_count ?? 0;
    summary.responseCount += group._count._all;
    summary.guestCount += groupGuestCount;
  }
  return summary;
}

export const sharedInvitationService = {
  async get(code: string): Promise<SharedInvitationDto | null> {
    const normalizedCode: string = normalizeSharedCode(code);
    const record: SharedInvitationRecord | null =
      await sharedInvitationRepository.get(normalizedCode);
    return record ? toSharedInvitation(record) : null;
  },
  async settings(code: string): Promise<SharedInvitationSettingsDto> {
    const normalizedCode: string = normalizeSharedCode(code);
    const record: SharedInvitationRecord | null =
      await sharedInvitationRepository.get(normalizedCode);
    if (!record) throw new SharedInvitationError("notFound");
    return toSettings(record);
  },
  async create(input: SharedInvitationInput): Promise<SharedInvitationSettingsDto> {
    const deadline: number = timestampValue(input.expiresAt);
    const currentTime: number = now().valueOf();
    const expiredDeadline: boolean = deadline <= currentTime;
    if (expiredDeadline) throw new SharedInvitationError("invalidDeadline");
    const record: SharedInvitationRecord = await sharedInvitationRepository.create(input);
    return toSettings(record);
  },
  async update(code: string, input: SharedInvitationUpdate): Promise<SharedInvitationSettingsDto> {
    const normalizedCode: string = normalizeSharedCode(code);
    const record: SharedInvitationRecord = await sharedInvitationRepository.update(
      normalizedCode,
      input,
    );
    return toSettings(record);
  },
  async list(params: SharedInvitationParams): Promise<SharedInvitationListDto> {
    const result: SharedInvitationPageRecord = await sharedInvitationRepository.list(params);
    const summary: SharedInvitationSummary = summarizeResponses(result.groups);
    const items: SharedInvitationListItemDto[] = result.items.map(
      (item: SharedInvitationRecord): SharedInvitationListItemDto => {
        const group: SharedResponseGroupRecord | undefined = result.groups.find(
          (entry: SharedResponseGroupRecord): boolean => entry.invitation_id === item.id,
        );
        const settings: SharedInvitationSettingsDto = toSettings(item);
        const responseCount: number = group?._count._all ?? 0;
        const guestCount: number = group?._sum.guest_count ?? 0;
        return { ...settings, responseCount, guestCount };
      },
    );
    return { items, pagination: result.pagination, summary };
  },
  async ownResponse(code: string, key: string): Promise<AnonymousResponseDto | null> {
    const normalizedCode: string = normalizeSharedCode(code);
    const keyHash: string = responseKeyHash(key);
    const record: AnonymousResponseRecord | null = await sharedInvitationRepository.ownResponse(
      normalizedCode,
      keyHash,
    );
    return record ? toResponse(record) : null;
  },
  async saveResponse(
    code: string,
    key: string,
    input: AnonymousResponseInput,
  ): Promise<AnonymousResponseDto> {
    const normalizedCode: string = normalizeSharedCode(code);
    const keyHash: string = responseKeyHash(key);
    const record: AnonymousResponseRecord = await sharedInvitationRepository.saveResponse(
      normalizedCode,
      keyHash,
      input,
    );
    return toResponse(record);
  },
  async responses(code: string, params: SharedInvitationParams): Promise<AnonymousResponseListDto> {
    const normalizedCode: string = normalizeSharedCode(code);
    const result: AnonymousResponsePageRecord = await sharedInvitationRepository.responses(
      normalizedCode,
      params,
    );
    const items: AnonymousResponseDto[] = result.items.map(toResponse);
    const guestCount: number = result.summary._sum.guest_count ?? 0;
    const summary: SharedInvitationSummary = {
      responseCount: result.summary._count._all,
      guestCount,
    };
    return { items, pagination: result.pagination, summary };
  },
};
