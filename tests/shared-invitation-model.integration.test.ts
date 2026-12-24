import "dotenv/config";

import assert from "node:assert/strict";
import { test } from "node:test";
import { prisma } from "@/server/db/prisma";
import { invitationService } from "@/server/features/invitations/invitation.service";
import { invitationCodeGenerator } from "@/server/features/invitations/invitation-code";
import { rsvpService } from "@/server/features/rsvps/rsvp.service";
import { now } from "@/shared/utils/date";
import { generateId } from "@/shared/utils/id";

test("shared constraints preserve named guests and isolate personal flows", async () => {
  const address = await prisma.address.create({
    data: {
      name: "Shared model fixture",
      address_text: "Test only",
      event_at: now().add(1, "day").toDate(),
    },
  });
  const email = `shared-model-${generateId()}@example.invalid`;
  const guest = await prisma.user.create({ data: { full_name: "Personal guest", email } });
  const base = {
    address_id: address.id,
    status: "pending",
    expires_at: now().add(1, "day").toDate(),
  };
  try {
    const personal = await prisma.invitation.create({
      data: { ...base, code: invitationCodeGenerator.generate(), user_id: guest.id },
    });
    assert.equal(personal.type, "PERSONAL");
    const shared = await prisma.invitation.create({
      data: { ...base, code: invitationCodeGenerator.generate(), type: "SHARED" },
    });
    assert.equal(shared.user_id, null);
    assert.equal(await invitationService.getByCode(shared.code), null);
    assert.deepEqual(await invitationService.validateCode(shared.code), { isValid: false });
    assert.equal(
      await rsvpService.create({ code: shared.code, attendance: "yes", guestCount: 2 }),
      null,
    );
    assert.ok(
      !(await invitationService.list({ page: 1, pageSize: 100 })).items.some(
        (item) => item.id === shared.id,
      ),
    );
    await assert.rejects(
      prisma.invitation.create({ data: { ...base, code: invitationCodeGenerator.generate() } }),
    );
    await assert.rejects(
      prisma.invitation.create({
        data: {
          ...base,
          code: invitationCodeGenerator.generate(),
          type: "SHARED",
          user_id: guest.id,
        },
      }),
    );
    await assert.rejects(
      prisma.invitation.create({
        data: { ...base, code: invitationCodeGenerator.generate(), type: "SHARED" },
      }),
    );
    await assert.rejects(
      prisma.invitation.create({
        data: { ...base, code: invitationCodeGenerator.generate(), user_id: guest.id },
      }),
    );
    await assert.rejects(prisma.user.create({ data: { full_name: "Duplicate", email } }));
    await assert.rejects(
      prisma.invitation.create({ data: { ...base, code: shared.code, type: "SHARED" } }),
    );
    const responseData = {
      invitation_id: shared.id,
      response_key_hash: generateId(),
      guest_count: 2,
    };
    await prisma.invitationResponse.create({ data: responseData });
    await assert.rejects(prisma.invitationResponse.create({ data: responseData }));
    await assert.rejects(
      prisma.invitationResponse.create({
        data: { ...responseData, response_key_hash: generateId(), guest_count: 0 },
      }),
    );
    assert.equal(
      (await invitationService.getByCode(personal.code))?.guest.fullName,
      guest.full_name,
    );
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
