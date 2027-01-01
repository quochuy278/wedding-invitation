# Venue and invitation creation

## Invitation email

Creating an invitation saves it before attempting delivery through Brevo. A guest without an
email gets the same personal link and no delivery is attempted: the list shows
**Không gửi email**, hides **Gửi lại email**, and the resend endpoint returns 409. The admin list
shows whether Brevo accepted the request, it failed, or its outcome is unconfirmed.
The action menu shows **Gửi lại email** for guests with an email. Admins can resend while the
invitation is active and the previous attempt has finished. A send still marked as
pending after one minute becomes unconfirmed and can be retried. The dashboard asks
for confirmation when the guest may already have received the email.

Configure a transactional, single-event Brevo webhook at `/api/webhooks/brevo`.
Set bearer authentication to the same value as the server-only
`BREVO_WEBHOOK_SECRET` and subscribe to `sent`, `delivered`, `hardBounce`,
`blocked`, and `invalid`. See [Brevo webhook authentication](https://developers.brevo.com/docs/secured-webhooks).

The email E2E test uses the real local Next.js server and a development database.
Start Next with `NODE_OPTIONS=--import=./tests/fixtures/brevo-email-mock.mjs` and
fixture values for `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, and
`BREVO_WEBHOOK_SECRET`. Run the integration suite with `BREVO_EMAIL_E2E=true`,
`AUTH_TEST_BASE_URL`, and the same webhook secret. Set `BREVO_E2E_PLAYWRIGHT`
to a Playwright module file URL to also exercise the dashboard in a browser
(Edge by default, configurable via `BREVO_E2E_BROWSER`).

Admins create venues at `/dashboard/addresses/new`, review them at `/dashboard/addresses`, then select a saved venue at `/dashboard/invitations/new`. A venue can be reused by multiple invitations. Venue links preselect its ID in the invitation form.

## Address data

`address_text` remains the manually entered full address. Structured fields never replace it: `address_line_1`, `address_line_2`, `location_type`, `postal_code`, `city`, `region`, `country`, `instructions`, `floor`, `entrance`, `latitude`, and `longitude`.

New venues require a name, full address, first address line, location type, postal code, city, country, event date/time, and IANA time zone. Other fields are optional. Postal codes and floors are strings, preserving values such as `00123`, `B1`, and `3A`. Postal codes are not checked against a country-specific registry.

Coordinates can be entered manually as a pair, finite and bounded to latitude ±90 and longitude ±180. The database also enforces the pair and range constraints. When both coordinates are omitted or null, the server geocodes `addressText` with Geoapify before creating the venue and saves the resulting latitude and longitude in the same insert. Manually supplied coordinates, including zero, bypass geocoding. Original full address text and structured details remain unchanged.

Set `GEOAPIFY_API_KEY` in `.env` locally and in the deployment environment. The key is server-only; the browser calls only `/api/addresses`. The integration uses [Geoapify's forward geocoding API](https://apidocs.geoapify.com/docs/geocoding/) with `text`, `format=json`, `limit=1`, and `bias=countrycode:none`, so the server's hosting region does not influence venue searches. Requests are uncached, time out after eight seconds, and never expose provider errors or URLs to the client.

The best result must contain finite, bounded coordinates and refer to a building, amenity, or street. Street results can be approximate; geocoding does not verify a floor, entrance, or exact building position. Administrative-area fallbacks such as a city or country are rejected. No match or an insufficiently specific result returns `422 GEOCODING_NOT_FOUND`. Missing configuration, provider errors, invalid responses, and timeouts return `503 GEOCODING_UNAVAILABLE`. These failures leave no venue record, preserve the form, and let the admin refine the full address, retry, or enter both coordinates manually. Existing venues are not backfilled and no migration is needed for this integration.

`event_at` stores the instant; `event_time_zone` stores the venue's chosen time zone. The browser initially suggests its zone, which the admin can change. The form converts local event time using that zone and rejects nonexistent local times during daylight-saving transitions. Public invitations format the event in the saved venue time zone. Legacy venues without one use `Asia/Ho_Chi_Minh`, matching the previous invitation template.

Both migrations are additive. Existing address text, event times, and invitations remain intact; new venue fields are nullable in the database for legacy compatibility. Apply with `pnpm db:deploy`, then regenerate the client with `pnpm db:generate`.

## Inviter

**Người mời** is an optional field on personal and shared invitations, stored in `inviter_name` (at most 200 characters, one person per line). It is for invitations sent by parents.

When it is empty, the invitation stays in the couple's voice. When it is filled, the name replaces the small heading above the couple's names, followed by the announcement of the wedding and “Trân trọng kính mời” with the guest's name. The remaining guest-facing text, the email and the ticket then speak for the family. That text lives in the `hosted` keys beside the couple's text in `messages/vi.json`; `invitationVoiceNamespace` selects it.

Type the guest's name the way the inviter addresses them. The inviter of a shared invitation can be edited later. A personal invitation has no edit form, so a wrong name means voiding it and creating a new one. Deploy `20270101120000_add_invitation_inviter_name` before serving this version; existing invitations keep a null value.

## API

`GET /api/addresses` returns `{ data: { items: AddressDto[] } }`, ordered by creation time descending and ID descending. The small wedding venue collection is returned together for selection.

`POST /api/addresses` accepts the camelCase address fields above, including an ISO `eventAt` with a time zone and an `eventTimeZone`. It returns `{ data: AddressDto }` with status 201.

`POST /api/invitations` accepts:

```json
{
  "guestName": "Nguyễn Văn An",
  "email": "an@example.com",
  "phoneNumber": null,
  "addressId": "saved-venue-id",
  "expiresAt": "2027-06-01T11:00:00.000Z",
  "personalMessage": "Hẹn gặp bạn ở sảnh Hoa Sen!",
  "inviterName": null
}
```

Name, an existing venue, and a future deadline are required. Email, phone, personal message and inviter name are optional; blank values are stored as null, and an email must be valid when provided. Email is trimmed and lowercased. Without any contact, every creation adds a new guest, so guests can share a name and repeating a submission creates a second link. With a phone but no email, the saved guest is reused only when the name also matches; otherwise the phone returns `contactConflict`. A database check keeps email required for administrators. An existing active guest with the same email and phone can receive an invitation for another venue. Each guest has at most one unvoided invitation per venue, including soft-deleted invitations. After an invitation is voided, the guest can receive a new one for that venue. Reusing a venue for that guest returns 409 with `duplicateInvitation` on `addressId`. Conflicting contacts, administrator accounts and soft-deleted guests return 409 with `contactConflict`.

Guest creation and invitation creation share a transaction. The guest has level 1 and no password; the invitation has a generated unique code, `pending` status, and guest count 0 until attendance is recorded. An invalid venue, duplicate contact, or expired deadline leaves no partial guest/invitation. The deadline is independent of the venue event time.

Invitation codes contain exactly six uppercase ASCII letters or digits (`A-Z`, `0-9`), generated with Node's cryptographic random generator. The unique indexes enforce both code uniqueness and one invitation per guest and venue. Code collisions and concurrent guest creation retry the entire transaction, up to five attempts. Internal invitation IDs remain CUIDs.

Creation returns `{ data: CreatedInvitationDto }` with status 201. Every endpoint requires a current admin session. POST also requires the trusted origin used by auth mutations. Invalid input returns 400 with field details, missing admin access returns 401, untrusted origin returns 403, and unexpected backend failures return 503. Responses use `Cache-Control: no-store` and `Vary: Cookie`.

## Frontend and email

Axios services and React Query hooks load venues and create records. Successful mutations invalidate the matching list cache. Protected creation requests support one auth refresh/retry; public invitation code endpoints keep their refresh exclusion.

The form shows server field errors, loading states, an empty venue state, and a retry button for venue loading. Successful invitation creation displays its real code and link with share, copy and preview actions. **Chia sẻ** opens the device share sheet when the browser supports it and copies the link if that fails. **Tạo thiệp tiếp theo** keeps the venue, deadline and inviter and clears the guest and message. The list offers the same actions through **Gửi thiệp** while the link is active. An empty personal message shows the default sentence from the invitation page. `/invitation/[code]` loads the persisted guest, venue, event time, and personal message; invalid, expired, or deleted invitations show the existing not-found page.

The guest map button searches Google Maps using the fetched venue's name and full `addressText`, joined as `NAME, FULL_ADDRESS`. Values are URL-encoded and multiline whitespace is normalized. This opens a named place result rather than a coordinate-only pin when Google resolves the venue. Missing name or full address disables the map link; stored coordinates are not required for this link. Floors, halls and entrance instructions stay on the invitation instead of being appended to the search query. This query was checked against the saved Luxury Palace venue and opened its business listing at 171 Nguyễn Thái Sơn.

Valid invitation pages offer “Thêm vào lịch” beside the venue map button. The Google Calendar template uses the selected venue's saved event instant, IANA time zone, full address, access instructions and the same named venue map link. The default duration is three hours because venues currently store only a start time; guests can adjust the event before saving it in their own calendar. The link opens in a new tab and does not invite other guests or write through a Calendar API. The home page and unavailable invitation pages do not expose this button.

The home form displays six code slots and opens the invitation by its code. Typing and pasting lowercase ASCII letters automatically uppercases them; symbols, non-ASCII characters and overlong pastes are rejected. The validation API requires the same six-character format and normalizes lowercase ASCII and surrounding whitespace before lookup.

Prototype guest-group and maximum-guest controls were removed because the existing model has no corresponding fields; `guest_count` is an attendance count, not an invitation capacity.

RSVP and wishes submissions use the persisted flows described in [guest responses](guest-responses.md).

## Verification

Run `pnpm test`, `AUTH_TEST_BASE_URL=http://localhost:3000 pnpm test:integration` against a running development server, `pnpm exec tsc --noEmit`, `pnpm check`, and `pnpm build`. Integration fixtures use unique identities and delete only their own records.

The regular geocoding tests mock provider responses and cover success, latitude/longitude ordering, zero coordinates, administrative fallbacks, malformed data, HTTP failures, timeouts, and missing configuration. Database tests confirm geocoded pairs are persisted, manual coordinates bypass the provider, and failed lookups leave no record. Set `GEOAPIFY_TEST_LIVE=true` alongside `AUTH_TEST_BASE_URL` to opt into two real Geoapify HTTP flows using the server's configured key: saving a resolved venue and rejecting a city-only lookup before retrying with manual coordinates. These tests consume two provider requests and clean up their own venues.
