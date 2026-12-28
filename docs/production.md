# Production deployment

The Production environment of Vercel project `wedding-invitation` serves
`https://thiepcuoihuy.vercel.app`. The previous domain
`https://thiep-cuoi-huy.vercel.app` redirects to this canonical origin.
Preview keeps its existing branch URL and
development database. Production uses Supabase project
`yrsxejjpqgwmapbgsqxv` (Wedding Invitation Production).

Database URLs and the independent Production `AUTH_SECRET` are stored as Secret
environment variables in Vercel. `AUTH_ORIGIN` and `APP_URL` match the canonical
Production HTTPS origin; `NEXT_PUBLIC_API_BASE_URL` remains `/api`. The configured
Brevo sender, Brevo API key and Geoapify API key are shared with Preview.

The runtime uses the transaction pooler on port 6543 with `pgbouncer=true`,
`sslmode=verify-full` and
`sslrootcert=certificates%2Fsupabase-prod-ca.crt`. Prisma CLI uses the session
pooler on port 5432 with `sslmode=require`, `sslaccept=strict` and
`sslcert=certificates%2Fsupabase-prod-ca.crt`. Production deployments
[apply migrations automatically](#automatic-database-migrations).

`certificates/supabase-prod-ca.crt` is the public
[Supabase Root 2021 CA certificate](https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt).
Next.js explicitly includes it in server bundles so the PostgreSQL driver can
verify the pooler's certificate at runtime. It contains no credentials.

`pnpm build` generates Prisma Client before building Next.js, including when a
Vercel dependency cache skips the install hook. It never runs migrations. The
first four repository migrations were applied during Production setup. RLS and revoked API-role grants on the six application/history
tables follow the existing deployment described in
[the security review](security-review-2026-10-09.md). The server's PostgreSQL role
continues to access the tables through Prisma.

Production starts with no guests, invitations, venues or administrator accounts.
The owner chose to create a new Production administrator later; no Preview users
or guest data were copied. Use the interactive `pnpm admin:create` procedure in
[the authentication guide](auth.md) with Production connection variables.

## Release tags

Push a fresh stable tag such as `v1.2.3` on a reviewed commit in `master`.
See [AGENTS.md](../AGENTS.md#production-releases) for commands.
The GitHub workflow deploys the tagged checkout to the existing Vercel project.
A push to master skips Git deployment. Other branches retain Preview deployments.
A tag must point to a commit containing the workflow. Push one release at a time.

Store a project-scoped Vercel token as the GitHub **Production** environment
secret `VERCEL_TOKEN`. The workflow pins the project and team IDs. Database
credentials stay in Vercel. Rotate the secret before expiry and revoke the old
token after verifying the replacement. Restrict release tag creation to trusted
maintainers because workflows at tagged commits can access deployment secrets.

## Automatic database migrations

`vercel.json` sets the Vercel Build Command to `pnpm build:vercel`, which overrides
any Build Command in the project settings. The script reads `VERCEL_ENV`:

| Environment | Behavior |
| --- | --- |
| `production` | Validate `DIRECT_URL`, run `pnpm db:deploy`, then `pnpm build` |
| `preview`, `development` | Run `pnpm build` only; never migrate any database |
| Missing or anything else | Fail the build |

Local `pnpm build` is unchanged and never migrates. Any failed step returns a
non-zero exit code, so Vercel keeps serving the previous deployment. Deploying
again with nothing pending is a no-op. After adding a migration for Preview, apply
it to the Development database separately with `pnpm db:deploy`.

### Required Vercel configuration

- Production `DIRECT_URL` must be available to builds. It must use the user
  `postgres.yrsxejjpqgwmapbgsqxv`, a `.pooler.supabase.com` host, port 5432 and the
  three TLS parameters listed above. Anything else stops the build before Prisma
  runs; it never falls back to `DATABASE_URL`.
- **Enable access to System Environment Variables** must stay on so `VERCEL_ENV` is
  set. If it is off, every Vercel build fails instead of silently skipping
  migrations.

Migration output is redacted before it reaches the build log.

### Safe schema changes

Migrations run while the previous deployment is still serving traffic, and a later
`next build` failure leaves the new schema with the old code. Prisma's
[Vercel guide](https://www.prisma.io/docs/orm/prisma-client/deployment/serverless/deploy-to-vercel)
advises against migrating from the Vercel build for this reason. This project
accepts that trade-off to avoid separate infrastructure, so every migration must
work with the code that is already live. Split destructive changes across releases:

1. **Expand**: add nullable columns, tables or indexes. Deploy.
2. **Migrate**: write to both shapes, backfill, then read from the new one. Deploy.
3. **Contract**: drop or restrict the old shape only after no live deployment, or
   deployment you may roll back to, uses it.

Rolling back a Vercel deployment does not roll back the database. Undo a schema
change with a new forward migration. Never edit a migration that has been applied.

Prisma takes a PostgreSQL advisory lock, so two deployments cannot migrate at the
same time. The lock wait is 10 seconds; if a build times out on it, redeploy after
the other one finishes.

### Verify after a deployment

1. The Vercel build log shows `Applying pending migrations to Production project`
   followed by the applied migrations or `No pending migrations to apply`.
2. A read-only query in the Supabase SQL Editor lists the newest migrations. Each
   needs a `finished_at` and an empty `rolled_back_at`:

   ```sql
   select migration_name, finished_at, rolled_back_at
   from public._prisma_migrations order by started_at desc limit 5;
   ```

3. `/api/health` checks liveness only, so also open a page that reads the database.

### Recover from a failed migration

A failed migration blocks later ones with `P3009` until it is resolved. The previous
deployment stays live.

1. Read the error in the Vercel build log and inspect the real schema. Statements
   that ran before the failing one stay applied; the file is not rolled back.
2. Undo those leftovers. Once nothing from the migration remains, run
   `pnpm exec prisma migrate resolve --rolled-back <migration_name>` with the
   Production `DIRECT_URL`, fix the unapplied migration, and deploy again.
3. If you instead completed its remaining statements by hand, use `--applied`.

Never edit `_prisma_migrations` directly. Never use `migrate dev`, `migrate reset`
or `db push` against Production.

### Emergency manual migration

Only when Vercel cannot build. From a clean `master` checkout at the repository
root, set the Production `DIRECT_URL` for the current shell without saving it to a
file, then run `pnpm exec prisma migrate status`. Confirm that the pending list is
what you expect, run `pnpm db:deploy`, check the status again and close the shell.

## Daily database health check

The `database-health` entry under `schedules` in `vercel.json` calls
`GET /api/cron/database-health` once per day at 06:00 UTC. Vercel activates this
schedule in Production and leaves it inactive by default in Preview. On Hobby,
Vercel starts it within the 15-minute scheduling window.

Set these server-only Secret environment variables in Vercel Production:

- `CRON_SECRET`: a random value of at least 32 characters. Vercel automatically
  sends it as `Authorization: Bearer <CRON_SECRET>`.
- `KEEP_ALIVE_DATABASE_URL`: the Development database's transaction-pooler URL,
  with the same connection and TLS settings used by Preview. It must point to
  `plhydlyvfrhwrwajvcgy`, while the existing Production `DATABASE_URL` continues
  to point to `yrsxejjpqgwmapbgsqxv`.

The endpoint runs a read-only `SELECT 1` through Prisma against both databases
independently. Each check uses a dedicated single-connection pool, five-second
connection/query/statement timeouts, and disconnects in `finally`. It does not
use the application's shared pool or modify application data. Missing or invalid
scheduler credentials return `401` before any database access. Responses are never
cached. `/api/health` remains the public application liveness check.

Authorized responses contain `{ data: { status, timestamp, databases } }`, where
`databases.primary` is the Production runtime database and
`databases.development` is the additional Development connection. Each is `ok`,
`unavailable`, or `unconfigured`. Both must be `ok` for HTTP `200`; a failed or
missing connection produces HTTP `503` after still checking the other database.
Responses and logs contain no connection strings or raw driver errors.

Deploy after changing the configuration or secrets. In the Vercel project, open
**Schedules**, select `database-health`, and choose **Run Schedule** to verify
its execution. With the Vercel CLI authenticated and linked to the project, run
`vercel schedules invoke database-health`.
A paused Supabase project must first be restored from the Supabase dashboard;
this endpoint cannot resume an already-paused project. Daily queries create
database activity but do not guarantee exemption from Free-plan inactivity
pausing. See [Supabase availability](https://supabase.com/docs/guides/deployment/going-into-prod#availability)
and [Vercel schedule management](https://vercel.com/docs/schedules/manage).

`pnpm test` includes the cron authentication, configuration, independent failure,
and response/privacy cases. `pnpm test:integration` additionally runs real Prisma
checks using the configured `DATABASE_URL`, including an unreachable secondary
database and a stalled connection timeout. It creates no health-check fixtures.
Set `DATABASE_HEALTH_TEST_BASE_URL` to an isolated running server and provide its
`CRON_SECRET` to also enable the HTTP regression test. That server must have both
database URLs configured; the test checks authentication, repeated successful
probes, private response headers, and unsupported methods.
