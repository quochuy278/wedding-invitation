**Shared invitations**

Open **Tạo thiệp mời** in the admin sidebar and choose the **Thiệp chung** tab.
Shared links are listed above the personal invitations in **Danh sách thiệp mời**;
the filter shows personal, shared or both. Create an invitation by selecting an
existing event, a registration deadline in the event's time zone, and an optional
message. The deadline defaults to 23:59 on the day before the event and the message to
the greeting in the form's language; both can be changed. An optional
[inviter](invitation-creation.md#inviter) shows the parents' names to everyone who opens the link. Recreating the same event invitation
returns its stable link.
No user record or personal invitation is created.

The detail screen provides preview, copy link and copy invitation text. Send the
copied text through the usual messaging app; family members only forward it.
Selectable text remains available when clipboard access fails. Configure
`APP_URL` to the canonical public HTTPS origin before production use.

The link itself stays generic: everyone receives the same URL, and no account, login,
email or QR code is needed. Recipients open `/invite/[code]` and confirm with:

| Field | Rule |
| --- | --- |
| Full name | Required, representative of the party, at most 200 characters |
| Guest count | Required whole number from 1, including the representative |
| Phone number | Optional, 8–15 digits with optional `+`, spaces, dots, dashes and brackets |
| Email | Optional, stored in lowercase, at most 254 characters |

Text is trimmed and empty optional fields are stored as `null`. The browser form and
the API use the same limits and patterns from `shared/contracts/shared-invitation.ts`.

A key persisted in that browser recovers the same response on reopening, with every
field prefilled. Editing replaces the whole response, including contact changes
without a new count; emptying a phone number or email removes it. Repeating the same
submission changes nothing. A newer response/settings version causes a conflict and
reloads the latest saved fields for review rather than a silent overwrite.

One browser profile per invitation represents one party registration. Different
devices, cleared storage, private browsing and in-app browsers may register again.
Shared devices should register the whole party together. These counts do not
identify unique people, reconcile named guests, or measure actual arrivals.

Admins can read paginated representative names, counts, phone numbers, emails and
timestamps. Registrations saved before names were collected show “Chưa có tên”; editing
one from its original browser requires a name. Names are entered by recipients and are
not matched with personal invitations. No email or message is sent. Dashboard and
list totals add personal and shared invitations and guests, and always show the split. A guest
who confirms through both is counted twice. Shared links have no RSVP status, so a
status or date filter leaves them out of the list and its totals. Refresh the list/detail for updates from
other devices.

Manual close requires confirmation. Closing or reaching the deadline preserves
event viewing and saved response reads but blocks both new and edited responses.
Text edits preserve the link. Closed/expired registration cannot be reopened by
changing the deadline in this version. QR codes for shared registrations, check-in, cancellation,
automatic messaging and offline synchronization are outside this flow.

Persistence reuses `Invitation` with `InvitationType`, existing codes/events/message/
deadline fields and unchanged personal uniqueness/count rules. A check constraint
requires a user for `PERSONAL` and no user for `SHARED`. A partial unique index
allows one shared invitation per event. `InvitationResponse` uniquely stores one
invitation/browser-key hash with a positive count, nullable contact fields and an
optimistic version. The browser key itself never appears in URLs, public DTOs or admin
lists. Contact details are returned only to the browser holding that key and to signed-in
admins; the public invitation, page metadata and other respondents never include them.

Deploy `20261224090000_add_shared_invitation_type` and
`20261224120000_shared_response_contact` before application changes. The second adds only
nullable columns, so the previous application version keeps working on the new schema.
Retain the additive tables, columns and registrations when rolling back application code.
The migrations have been tested on isolated local PostgreSQL; production deployment
is a separate step. Existing public API compatibility and per-process read/write
limits apply, with the same multi-instance limitations as the existing limiter.

Verification uses `pnpm test`, Prisma validation/generation, TypeScript, Biome,
production build, and the integration suite against an isolated database/server.
Set `AUTH_TEST_BASE_URL` to that server to include live HTTP registration tests.
