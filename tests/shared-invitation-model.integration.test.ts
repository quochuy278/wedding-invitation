import "dotenv/config";

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Address, Invitation, Prisma, User } from "@/generated/prisma/client";
import { prisma } from "@/server/db/prisma";
import { invitationService } from "@/server/features/invitations/invitation.service";
import { invitationCodeGenerator } from "@/server/features/invitations/invitation-code";
import { rsvpService } from "@/server/features/rsvps/rsvp.service";
import type { Rsvp } from "@/shared/contracts/guest-response";
import type {
  InvitationCodeValidationDto,
  InvitationDto,
  InvitationListDto,
} from "@/shared/contracts/invitation";
import { now } from "@/shared/utils/date";
import { generateId } from "@/shared/utils/id";

test("shared constraints preserve named guests and isolate personal flows", async (): Promise<void> => {
  const eventAt: Date = now().add(1, "day").toDate();
  const expiresAt: Date = now().add(1, "day").toDate();
  const runId: string = generateId();
  const email: string = `shared-model-${runId}@example.invalid`;
  const address: Address = await prisma.address.create({
    data: { name: "Shared model fixture", address_text: "Test only", event_at: eventAt },
  });
  const guest: User = await prisma.user.create({ data: { full_name: "Personal guest", email } });

  function invitationData(
    overrides: Partial<Prisma.InvitationUncheckedCreateInput>,
  ): Prisma.InvitationUncheckedCreateInput {
    const code: string = invitationCodeGenerator.generate();
    return { address_id: address.id, status: "pending", expires_at: expiresAt, code, ...overrides };
  }
  async function rejectInvitation(data: Prisma.InvitationUncheckedCreateInput): Promise<void> {
    function writeInvitation(): Promise<Invitation> {
      return prisma.invitation.create({ data });
    }
    await assert.rejects(writeInvitation);
  }

  try {
    const personalData: Prisma.InvitationUncheckedCreateInput = invitationData({
      user_id: guest.id,
    });
    const personal: Invitation = await prisma.invitation.create({ data: personalData });
    const sharedData: Prisma.InvitationUncheckedCreateInput = invitationData({ type: "SHARED" });
    const shared: Invitation = await prisma.invitation.create({ data: sharedData });
    const publicInvitation: InvitationDto | null = await invitationService.getByCode(shared.code);
    const validation: InvitationCodeValidationDto = await invitationService.validateCode(
      shared.code,
    );
    const personalRsvp: Rsvp | null = await rsvpService.create({
      code: shared.code,
      attendance: "yes",
      guestCount: 2,
    });
    const personalList: InvitationListDto = await invitationService.list({
      page: 1,
      pageSize: 100,
    });
    const leakedSharedInvitation: boolean = personalList.items.some(
      (item: InvitationListDto["items"][number]): boolean => item.id === shared.id,
    );
    assert.equal(personal.type, "PERSONAL");
    assert.equal(shared.user_id, null);
    assert.equal(publicInvitation, null);
    assert.deepEqual(validation, { isValid: false });
    assert.equal(personalRsvp, null);
    assert.equal(leakedSharedInvitation, false);

    const missingGuest: Prisma.InvitationUncheckedCreateInput = invitationData({});
    const sharedWithGuest: Prisma.InvitationUncheckedCreateInput = invitationData({
      type: "SHARED",
      user_id: guest.id,
    });
    const duplicateShared: Prisma.InvitationUncheckedCreateInput = invitationData({
      type: "SHARED",
    });
    const duplicatePersonal: Prisma.InvitationUncheckedCreateInput = invitationData({
      user_id: guest.id,
    });
    const duplicateCode: Prisma.InvitationUncheckedCreateInput = invitationData({
      code: shared.code,
      type: "SHARED",
    });
    await rejectInvitation(missingGuest);
    await rejectInvitation(sharedWithGuest);
    await rejectInvitation(duplicateShared);
    await rejectInvitation(duplicatePersonal);
    await rejectInvitation(duplicateCode);
    function duplicateGuest(): Promise<User> {
      return prisma.user.create({ data: { full_name: "Duplicate", email } });
    }
    await assert.rejects(duplicateGuest);

    const responseHash: string = generateId();
    const responseData: Prisma.InvitationResponseUncheckedCreateInput = {
      invitation_id: shared.id,
      response_key_hash: responseHash,
      guest_count: 2,
    };
    await prisma.invitationResponse.create({ data: responseData });
    function duplicateResponse(): Promise<unknown> {
      return prisma.invitationResponse.create({ data: responseData });
    }
    await assert.rejects(duplicateResponse);
    const invalidHash: string = generateId();
    const invalidCountData: Prisma.InvitationResponseUncheckedCreateInput = {
      ...responseData,
      response_key_hash: invalidHash,
      guest_count: 0,
    };
    function invalidCountResponse(): Promise<unknown> {
      return prisma.invitationResponse.create({ data: invalidCountData });
    }
    await assert.rejects(invalidCountResponse);
    const namedInvitation: InvitationDto | null = await invitationService.getByCode(personal.code);
    assert.equal(namedInvitation?.guest.fullName, guest.full_name);
  } finally {
    await prisma.invitationResponse.deleteMany({
      where: { invitation: { address_id: address.id } },
    });
    await prisma.invitation.deleteMany({ where: { address_id: address.id } });
    await prisma.user.delete({ where: { id: guest.id } });
    await prisma.address.delete({ where: { id: address.id } });
    await prisma.$disconnect();
  }
});
