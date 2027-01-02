# Sending invitations from a phone

`/dashboard/invitations/send` lists the personal invitations that name an inviter
(`inviter_name`), so the inviter can send each guest their message through Zalo or
another chat app. Test, voided, expired and deleted invitations are left out.

Each guest has **Gửi** (opens the phone's share sheet with the message and link as one
text) and **Sao chép** (copies the same text). The share sheet cannot report whether the
chat app really sent the message, so the inviter marks it as sent by hand and can undo it.
The mark is stored in `message_sent_at` and does not change the RSVP.

The wording is `Admin.invitationMessages.message` in `messages/vi.json`. The party time and
venue come from the invitation's address.

`GET /api/invitation-messages` returns the whole list and
`PATCH /api/invitation-messages/:code` accepts `{ "isSent": true | false }`. Both require an
admin session; the update also requires a trusted origin. Success returns 204, and an
invitation outside the list returns 404.

Deploy `20270101180000_add_invitation_message_sent_at` with `pnpm db:deploy` before serving
this application version. No existing records need backfilling.
