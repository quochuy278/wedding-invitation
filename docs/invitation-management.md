# Test and void invitations

Personal invitations have independent `is_test` (default false) and `voided_at`
(default null) fields. RSVP status and count are preserved when either changes.
Existing invitations remain real and unvoided.

The create form's **Thiệp test** switch sends optional `isTest: boolean` to
`POST /api/invitations`. Test invitations still support opening, email, wishes,
RSVP and QR check-in. They are excluded from the default invitation list, real
guest summaries and the admin RSVP list.

List actions can mark an existing invitation as test or real. Promoting a test
invitation includes its existing RSVP in real statistics. **Void thiệp** requires
confirmation and permanently invalidates that invitation. Its code, public pages,
QR generation, previously issued QR, check-in, email resends and new RSVP/wish
writes become unavailable. Stored contacts and response history remain intact;
invitations for the same guest at other venues are unaffected. The same guest can
then receive a new invitation for that venue, with a new code and no RSVP; the
voided one stays unavailable and uncounted. Voiding again
succeeds without changing the original timestamp. Voided invitations cannot be
changed back to test or real.

`PATCH /api/invitation-management/:code` requires an admin session and trusted
origin. The body must contain exactly one of `{ "isTest": true | false }` or
`{ "void": true }`. Success returns 204 with no-store. An unavailable personal
invitation returns 404. This endpoint does not manage shared invitations.

`GET /api/invitations` accepts `category=real|test|voided|all` (default real).
Test includes only unvoided test invitations; voided includes test and real
invitations that were voided. All views exclude soft-deleted invitations and
contacts. Pagination describes the selected view. Summary cards always count
only unvoided real invitations, with the selected venue, RSVP and date filters.

Deploy `20261224100000_add_invitation_test_and_void` and
`20261224110000_allow_reinvite_after_void` with `pnpm db:deploy` before serving
this application version. No existing records need backfilling.

Validation: `pnpm test`, `pnpm exec tsc --noEmit`, `pnpm build` and
`tests/invitation-management.integration.test.ts` (in `pnpm test:integration`).
Set `AUTH_TEST_BASE_URL` to an isolated local server to also exercise HTTP
authorization, request validation and management writes. Database integration
tests create and remove their own fixtures; email delivery is mocked.
