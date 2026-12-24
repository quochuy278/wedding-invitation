# Shared RSVP IP limits

Only `PUT /api/shared-invitations/:code/response` uses the new policy:
20 attempts per fixed 60-second window per client IP. The twenty-first attempt
starts a fixed 15-minute cooldown and returns `429 RATE_LIMITED` with `Retry-After`,
`Cache-Control: no-store` and `Referrer-Policy: no-referrer`. Blocked retries do not
extend the cooldown. Every attempt counts, including malformed requests and
duplicate writes. Different invitation codes and anonymous response keys share
the same IP budget. Changing IP is not prevented by this control.

Shared reads, normal page requests, personal RSVP, wishes and admin endpoints
retain their existing limits and behavior. The shared write block does not
consume the read budget or block an entire guest network from viewing a thiệp.

An explicitly configured `TRUSTED_CLIENT_IP_HEADER` takes precedence. It must
be overwritten by the trusted reverse proxy; clients must not be able to reach
the application while bypassing that proxy. With no override, only shared RSVP
writes on Vercel (`VERCEL=1`) use the platform's `x-vercel-forwarded-for`. The value
must be a single valid IP; IPv6 spelling is normalized. Caller-supplied forwarding
headers outside that platform context are ignored. Without a trusted IP source,
the guard uses the existing conservative shared bucket. No raw IP is logged or
persisted by this change; the local map stores a hash of the namespace and identity.

The app guard is process-local and resets on restart. It does not create a global
serverless limit or guarantee that one person can register only once. Hosting WAF
enforcement is required to reject excessive traffic before function execution
across instances. Vercel WAF counters are per region, not global across regions.

## Hosting rule rollout

Inspect the existing firewall before staging anything. Use the same explicit team
and project for every command; do not overwrite another operator's draft.

The following PowerShell command stages a log-only rule. It matches only shared
RSVP writes, with the same 20/minute/IP threshold. It does not publish or block.

```powershell
$teamId = 'team_OcsMJ1yLO6npndANciTp4CeL'
$projectId = 'prj_rgJ9miuJxmb5vALoAEHvxb9i38dv'
pnpm dlx vercel@69.8.0 firewall status --project $projectId --scope $teamId --json
pnpm dlx vercel@69.8.0 firewall diff --project $projectId --scope $teamId
$methodCondition = '{"type":"method","op":"eq","value":"PUT"}'
$pathCondition = '{"type":"path","op":"re","value":"^/api/shared-invitations/[^/]+/response/?$"}'
$ruleArguments = @(
  'dlx', 'vercel@69.8.0', 'firewall', 'rules', 'add', 'Shared RSVP IP limit',
  '--project', $projectId, '--scope', $teamId,
  '--condition', $methodCondition, '--condition', $pathCondition,
  '--action', 'rate_limit', '--rate-limit-window', '60',
  '--rate-limit-requests', '20', '--rate-limit-keys', 'ip',
  '--rate-limit-action', 'log', '--yes'
)
pnpm @ruleArguments
pnpm dlx vercel@69.8.0 firewall rules inspect 'Shared RSVP IP limit' --project $projectId --scope $teamId --json
pnpm dlx vercel@69.8.0 firewall diff --project $projectId --scope $teamId
```

Have the owner publish the reviewed log-only draft and review matching traffic.
Next, stage blocking in preview, retaining production logging. When replacing
conditions on an edit, include both method/path conditions and the preview
environment condition. After preview validation and production log review,
stage production enforcement (`--rate-limit-action rate_limit`) for owner publish.
On plans supporting persistent actions, add `--duration 15m` to enforce the same
cooldown at the WAF. Otherwise, WAF enforcement lasts for the configured window;
the app's 15-minute cooldown remains per process. Never silently upgrade a plan.

If the MCP connection cannot read the firewall or CLI reports `login_required`,
reconnect Vercel or log in before staging. Local tests do not verify deployed
WAF counters, plan capabilities or changes to hosting configuration.

References: [Vercel request headers](https://vercel.com/docs/headers/request-headers),
[WAF rate limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting),
[persistent actions](https://vercel.com/docs/vercel-firewall/vercel-waf/persistent-actions).

## Verification

- `pnpm test`: boundary, cooldown expiry/retry behavior, IP isolation and unchanged
  lookup/personal/admin budgets.
- `tests/shared-invitation-rate-limit.http.test.ts`: real HTTP writes against an
  isolated production server and PostgreSQL. The twenty-first new response is
  blocked without inserting a registration; another IP and ordinary reads work.
- Set `INVITATION_RATE_LIMIT_TEST_BASE_URL` and
  `INVITATION_RATE_LIMIT_TEST_IP_HEADER` for the HTTP regression. The latter must
  equal the isolated server's `TRUSTED_CLIENT_IP_HEADER`. Do not send synthetic
  identity headers to a public production deployment.
