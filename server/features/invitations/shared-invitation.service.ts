import "server-only";

import { createHash } from "node:crypto";
import { toAddressDto } from "@/server/features/addresses/address.service";
import type {
  AnonymousResponseDto,
  AnonymousResponseInput,
  AnonymousResponseListDto,
  SharedInvitationDto,
  SharedInvitationInput,
  SharedInvitationListDto,
  SharedInvitationParams,
  SharedInvitationSettingsDto,
  SharedInvitationUpdate,
} from "@/shared/contracts/shared-invitation";
import { now } from "@/shared/utils/date";
import { isInvitationCode, normalizeInvitationCode } from "@/shared/utils/invitation-code";
import {
  type AnonymousResponseRecord,
  SharedInvitationError,
  type SharedInvitationRecord,
  sharedInvitationRepository,
} from "./shared-invitation.repository";

function sharedCode(code: string): string {
  const normalized = normalizeInvitationCode(code);
  if (!isInvitationCode(normalized)) throw new SharedInvitationError("notFound");
  return normalized;
}

function toSharedInvitation(record: SharedInvitationRecord): SharedInvitationDto {
  const registrationState = record.closed_at
    ? "closed"
    : record.expires_at.valueOf() <= now().valueOf()
      ? "expired"
      : "open";
  return {
    id: record.id,
    code: record.code,
    personalMessage: record.personal_message,
    expiresAt: record.expires_at.toISOString(),
    registrationState,
    address: toAddressDto(record.address),
  };
}

function toSettings(record: SharedInvitationRecord): SharedInvitationSettingsDto {
  const configuredOrigin =
    process.env.APP_URL?.trim() ||
    (process.env.NODE_ENV !== "production" ? process.env.AUTH_ORIGIN?.trim() : undefined);
  if (!configuredOrigin) throw new Error("APP_URL is required for invitation sharing.");
  const origin = new URL(configuredOrigin);
  const allowedProtocol =
    origin.protocol === "https:" ||
    (process.env.NODE_ENV !== "production" && origin.protocol === "http:");
  if (!allowedProtocol || origin.username || origin.password || origin.search || origin.hash)
    throw new Error("Invalid public application origin.");
  const shareUrl = new URL(`/invite/${record.code}`, origin.origin).href;
  return { ...toSharedInvitation(record), version: record.version, shareUrl };
}

function toResponse(record: AnonymousResponseRecord): AnonymousResponseDto {
  return {
    id: record.id,
    guestCount: record.guest_count,
    version: record.version,
    createdAt: record.created_at.toISOString(),
    updatedAt: record.updated_at.toISOString(),
  };
}

function responseKeyHash(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

export const sharedInvitationService = {
  async get(code: string): Promise<SharedInvitationDto | null> {
    const record = await sharedInvitationRepository.get(sharedCode(code));
    return record ? toSharedInvitation(record) : null;
  },
  async settings(code: string): Promise<SharedInvitationSettingsDto> {
    const record = await sharedInvitationRepository.get(sharedCode(code));
    if (!record) throw new SharedInvitationError("notFound");
    return toSettings(record);
  },
  async create(input: SharedInvitationInput): Promise<SharedInvitationSettingsDto> {
    if (Date.parse(input.expiresAt) <= now().valueOf())
      throw new SharedInvitationError("invalidDeadline");
    const record = await sharedInvitationRepository.create(input);
    return toSettings(record);
  },
  async update(code: string, input: SharedInvitationUpdate): Promise<SharedInvitationSettingsDto> {
    const record = await sharedInvitationRepository.update(sharedCode(code), input);
    return toSettings(record);
  },
  async list(params: SharedInvitationParams): Promise<SharedInvitationListDto> {
    const result = await sharedInvitationRepository.list(params);
    const summary = result.groups.reduce(
      (total, group) => ({
        responseCount: total.responseCount + group._count._all,
        guestCount: total.guestCount + (group._sum.guest_count ?? 0),
      }),
      { responseCount: 0, guestCount: 0 },
    );
    const items = result.items.map((item) => {
      const group = result.groups.find((entry) => entry.invitation_id === item.id);
      return {
        ...toSettings(item),
        responseCount: group?._count._all ?? 0,
        guestCount: group?._sum.guest_count ?? 0,
      };
    });
    return { items, pagination: result.pagination, summary };
  },
  async ownResponse(code: string, key: string): Promise<AnonymousResponseDto | null> {
    const record = await sharedInvitationRepository.ownResponse(
      sharedCode(code),
      responseKeyHash(key),
    );
    return record ? toResponse(record) : null;
  },
  async saveResponse(
    code: string,
    key: string,
    input: AnonymousResponseInput,
  ): Promise<AnonymousResponseDto> {
    const record = await sharedInvitationRepository.saveResponse(
      sharedCode(code),
      responseKeyHash(key),
      input,
    );
    return toResponse(record);
  },
  async responses(code: string, params: SharedInvitationParams): Promise<AnonymousResponseListDto> {
    const result = await sharedInvitationRepository.responses(sharedCode(code), params);
    return {
      items: result.items.map(toResponse),
      pagination: result.pagination,
      summary: {
        responseCount: result.summary._count._all,
        guestCount: result.summary._sum.guest_count ?? 0,
      },
    };
  },
};
