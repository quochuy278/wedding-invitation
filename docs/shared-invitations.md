**Shared invitations**

Open **Tạo thiệp mời** in the admin sidebar and choose the **Thiệp chung** tab.
Shared links are listed above the personal invitations in **Danh sách thiệp mời**;
the filter shows personal, shared or both. Create an invitation by selecting an existing event, a registration deadline in the event's time zone, and an
optional message. Recreating the same event invitation returns its stable link.
No user/contact/email record is created.

The detail screen provides preview, copy link and copy invitation text. Send the
copied text through the usual messaging app; family members only forward it.
Selectable text remains available when clipboard access fails. Configure
`APP_URL` to the canonical public HTTPS origin before production use.

Recipients open `/invite/[code]` and confirm without login. The **Ghi tên** tab
requires a name; the **Chỉ báo số người** tab asks only for the count. Both record a
total party count including the recipient. Switching a saved response to the second
tab removes its name. The API accepts a missing name; the tab makes it required. A key persisted in that browser
recovers the same response on reopening. Editing replaces its total; retries do
not add registrations. A newer response/settings version causes a conflict for
review rather than a silent overwrite.

One browser profile per invitation represents one party registration. Different
devices, cleared storage, private browsing and in-app browsers may register again.
Shared devices should register the whole party together. These counts do not
identify unique people, reconcile named guests, or measure actual arrivals.

Admins can read paginated names, counts and timestamps. Dashboard and list totals
add personal and shared invitations and guests, and always show the split. A guest
who confirms through both is counted twice. Shared links have no RSVP status, so a
status or date filter leaves them out of the list and its totals. Refresh the list/detail for updates from other devices.

Manual close requires confirmation. Closing or reaching the deadline preserves
event viewing and saved response reads but blocks both new and edited responses.
Text edits preserve the link. Closed/expired registration cannot be reopened by
changing the deadline in this version. Anonymous QR, check-in, cancellation,
automatic messaging and offline synchronization are outside this flow.

Persistence reuses `Invitation` with `InvitationType`, existing codes/events/message/
deadline fields and unchanged personal uniqueness/count rules. A check constraint
requires a user for `PERSONAL` and no user for `SHARED`. A partial unique index
allows one shared invitation per event. `InvitationResponse` uniquely stores one
invitation/browser-key hash with a positive count and optimistic version. The
browser key itself never appears in URLs, public DTOs or admin lists.

Deploy `20261224090000_add_shared_invitation_type` and
`20261224120000_add_response_guest_name` before application changes.
Retain the additive tables and registrations when rolling back application code.
The migration has been tested on isolated local PostgreSQL; production deployment
is a separate step. Existing public API compatibility and per-process read/write
limits apply, with the same multi-instance limitations as the existing limiter.

Verification uses `pnpm test`, Prisma validation/generation, TypeScript, Biome,
production build, and the integration suite against an isolated database/server.
Set `AUTH_TEST_BASE_URL` to that server to include live HTTP registration tests.
