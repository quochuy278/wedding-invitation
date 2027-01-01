import assert from "node:assert/strict";
import { test } from "node:test";
import { invitationVoiceNamespace } from "@/lib/invitations/voice-namespace";
import messages from "@/messages/vi.json";

type VoicedSection = Record<string, unknown> & { hosted: Record<string, string> };

const voicedSections: VoicedSection[] = [
  messages.Invitation.venue,
  messages.Invitation.note,
  messages.Invitation.rsvp,
  messages.Invitation.wishes,
  messages.SharedInvitation,
  messages.InvitationTicket,
  messages.Email.invitation,
];

function placeholders(text: string): string[] {
  const matches: string[] = text.match(/\{\w+\}/g) ?? [];
  return matches.sort();
}

test("only an invitation with an inviter uses the hosted voice", (): void => {
  const coupleNamespace: string = invitationVoiceNamespace("Invitation.rsvp", null);
  const hostedNamespace: string = invitationVoiceNamespace("Invitation.rsvp", "Bà Lan");
  assert.equal(coupleNamespace, "Invitation.rsvp");
  assert.equal(hostedNamespace, "Invitation.rsvp.hosted");
});

test("hosted copy replaces existing sentences and never speaks as the couple", (): void => {
  for (const section of voicedSections) {
    for (const [key, hostedText] of Object.entries(section.hosted)) {
      const coupleText: unknown = section[key];
      assert.equal(typeof coupleText, "string", key);
      const addedPlaceholders: string[] = placeholders(hostedText).filter(
        (name: string): boolean => !placeholders(String(coupleText)).includes(name),
      );
      assert.deepEqual(addedPlaceholders, [], key);
      assert.doesNotMatch(hostedText, /chúng mình|(^|\s)bạn(\s|[.,?!]|$)/i, key);
    }
  }
});
