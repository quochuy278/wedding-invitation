<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Production releases

Merge reviewed changes into `master`. Git pushes to `master` skip Vercel deployments.
Other branches keep Preview builds. Only publish a release when the user requests it.

1. Fetch with `git fetch origin master --tags`. Review the intended SHA, tests,
   pending migrations and existing tags. Choose a new stable `vMAJOR.MINOR.PATCH`.
2. Run `git tag -a v1.2.3 <approved-sha> -m "Release v1.2.3"` with the actual version
   and commit from `origin/master`. Push only that tag with
   `git push origin refs/tags/v1.2.3`. Never move an existing release tag.
3. Watch **Release production** in GitHub Actions. Verify the deployed SHA, build
   logs, migration status and a database-backed read. Health alone checks liveness.
4. For a failed build, check applied migrations before retrying. Follow
   [production recovery](docs/production.md). Rolling back code leaves schema changes in place.
