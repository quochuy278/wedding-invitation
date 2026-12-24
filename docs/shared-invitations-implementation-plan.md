**Shared invitations — delivery plan**

Approved direction: reuse `Invitation` with `type: PERSONAL | SHARED`. Preserve existing code, contact, guest-per-event and count rules. Shared invitations have no `User`. Recipients register a party count without name, email or login.

**Data and constraints**

- Default existing/new named invitations to `PERSONAL`.
- Allow null `user_id` only for `SHARED`, enforced by a database check.
- Reuse `code`, `address_id`, `personal_message` and `expires_at` for link, event, invitation text and registration deadline. Add `closed_at` and settings `version`.
- Preserve unique code, email, phone and `(user_id, address_id)` constraints. Add one partial unique index for a shared invitation per event.
- Add only `InvitationResponse`: invitation FK, hashed browser response key, positive integer attendee count, version and timestamps. Unique invitation/key prevents duplicate retries. Count uses existing PostgreSQL integer capacity.

**Behavior**

An organizer creates a shared link for an existing event and copies either the link or a prepared message. A family member forwards it through their usual app. Recreating the event link returns the existing record. Copy edits and closure preserve the URL and registrations.

Recipients choose a count including themselves. Persist a browser response key before writing. Reopening restores the saved count; edits replace it. A lost reply is recovered using the same key. Expected versions prevent silent overwrites between tabs. Coordinate first-use key creation with Web Locks where available; storage failure blocks submission with a recovery message.

Closing or passing the deadline blocks writes, including from stale pages, but preserves event viewing and own-response reads. Shared response writes and admin close/settings changes serialize on the invitation row. Registration is open only when it is not deleted/closed and server time is before `expires_at`.

Anonymous identity cannot deduplicate different devices, cleared storage, private mode, or named guests also registering through a shared link. One browser/link represents one party registration. Counts describe registrations, not unique people or physical arrivals. Public users see only their own response.

**Stacked PR sequence**

Each PR targets the preceding branch so its diff includes only its step. Maximum 15 changed files including tests/migrations; split further when needed. All PRs are drafts.

| PR | Responsibility | Validation |
| --- | --- | --- |
| 1 — model | Enum, additive migration, personal-only guards, plan and constraint regression coverage | Prisma, types, unit and isolated database tests |
| 2 — behavior | Contracts/parsers, creation/settings, anonymous responses, concurrency and summaries using existing invitation records | Service and real database concurrency tests |
| 3 — HTTP | Admin/public routes, request guards, limiter integration and typed browser calls | Access/error/ownership HTTP tests |
| 4 — public flow | Shared rendering, reused presentation, count/recovery/edit UX and translations | Rendering/storage tests and build |
| 5 — back office | Create/list/detail, sharing, closure, response pagination and dashboard metrics | Browser flow and full regression suite |

**Structure and reuse**

Shared behavior lives alongside existing invitation behavior in `server/features/invitations/`, using focused `shared-invitation.*` files. Contracts go in `shared/contracts/`, browser calls in `services/invitations/`, React Query hooks in `hooks/queries/`. Reuse ID/date utilities, validation, HTTP errors/envelopes, admin auth, event selectors and UI primitives. No new dependency or identity framework is needed.

Keep named invitation reads, RSVP, wishes, email and QR personal-only. Guard optional user relations explicitly. Shared invitations use the same six-character code generator and validation.

Public entry is `/invite/[code]`. Back office is `/dashboard/shared-invitations` with create and per-code detail pages. Separate admin/public HTTP projections and access checks. Own responses/admin reads use `no-store`; public pages read current state. The public API compatibility header is not guest identity. Retain the current limiter's per-process deployment limitations.

Extract only shared presentation. Pass salutation/action rather than a fabricated named invitation DTO. Reuse schedule, venue/map/calendar, note and decorations. Shared navigation contains only present sections. Vietnamese text belongs in `messages/vi.json`.

**Back office acceptance**

- Select event, deadline and invitation text; no guest/contact fields.
- Preview, copy link and copy localized message using the configured public origin. Clipboard failure exposes selectable text.
- Show open/closed state, counts and paginated anonymous responses with stable references/timestamps. Explicit closure requires confirmation.
- Keep named metrics unchanged. Label anonymous figures separately; any combined total identifies both sources and possible overlap.
- No automatic messaging/email, anonymous QR/check-in, identity matching, cancellation, reopening or offline synchronization in this delivery.

**Edge cases and validation**

Cover concurrent creation, code collisions, unchanged personal constraints, independent browser responses, count replacement, double submits, lost replies, stale versions, closure/deadline races, invalid counts, own-response access isolation, missing/deleted links, closed viewing, storage/clipboard/network errors and preview reads without writes. Regress named email/RSVP/wishes/QR/statistics.

Use installed Next.js docs for Promise params, Route Handlers and Proxy. Use `node:test` and isolated PostgreSQL fixtures; do not apply migrations or run integration fixtures against the configured live database.

Per PR run relevant tests plus type/lint checks. Before delivery run Prisma validation/generation, `pnpm test`, `pnpm exec tsc --noEmit`, `pnpm check`, `pnpm build` and integration tests against the isolated database/server. Validate mobile sharing, reload/edit, expired/closed registration and storage behavior. Record only tests actually executed.

Deployment order: migration then application. Rollback keeps additive schema and collected registrations. Production migration/deployment remains a separate action.
