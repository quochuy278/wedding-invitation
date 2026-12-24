import "dotenv/config";

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Address, User } from "@/generated/prisma/client";
import type { ApiResponse } from "@/lib/api/types";
import { prisma } from "@/server/db/prisma";
import { hashPassword } from "@/server/features/auth/password";
import { UserLevel } from "@/shared/contracts/auth";
import { guestApiHeaders } from "@/shared/contracts/guest-api";
import {
  type AnonymousResponseDto,
  type AnonymousResponseListDto,
  anonymousResponseKeyHeader,
  type SharedInvitationInput,
  type SharedInvitationSettingsDto,
} from "@/shared/contracts/shared-invitation";
import { now } from "@/shared/utils/date";
import { generateAnonymousResponseKey, generateId } from "@/shared/utils/id";

const baseUrl: string | undefined = process.env.AUTH_TEST_BASE_URL;
const skipHttpTest: boolean = !baseUrl;

async function requestStatus(
  url: string,
  expectedStatus: number,
  options?: RequestInit,
): Promise<Response> {
  const response: Response = await fetch(url, options);
  assert.equal(response.status, expectedStatus);
  return response;
}

async function responseData<T>(response: Response): Promise<T> {
  const body: ApiResponse<T> = await response.json();
  return body.data;
}
