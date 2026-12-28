import assert from "node:assert/strict";
import { type SpawnSyncReturns, spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { type BuildEnvironment, buildForVercel, redactSecrets } from "@/scripts/vercel-build";

type BuildRun = {
  exitCode: number | undefined;
  failure: string;
  logs: string[];
  scripts: string[];
  secrets: string[];
};

const password: string = "p%40ss-not-real";
const decodedPassword: string = "p@ss-not-real";
const productionUrl: string = `postgresql://postgres.yrsxejjpqgwmapbgsqxv:${password}@aws-0-eu-west-1.pooler.supabase.com:5432/postgres?sslmode=require&sslaccept=strict&sslcert=certificates%2Fsupabase-prod-ca.crt`;
const runtimeUrl: string = productionUrl.replace(":5432", ":6543");

const runBuild = (
  environment: BuildEnvironment,
  exitCodes: Record<string, number> = {},
): BuildRun => {
  const run: BuildRun = { exitCode: undefined, failure: "", logs: [], scripts: [], secrets: [] };
  const runPackageScript = (scriptName: string, secrets: string[]): number => {
    run.scripts.push(scriptName);
    run.secrets.push(...secrets);
    return exitCodes[scriptName] ?? 0;
  };
  const log = (message: string): void => {
    run.logs.push(message);
  };

  try {
    run.exitCode = buildForVercel(environment, runPackageScript, log);
  } catch (error: unknown) {
    run.failure = error instanceof Error ? error.message : String(error);
  }
  return run;
};

const assertBlocked = (run: BuildRun, expectedFailure: RegExp): void => {
  const visibleText: string = [run.failure, ...run.logs].join("\n");
  assert.match(run.failure, expectedFailure);
  assert.deepEqual(run.scripts, []);
  assert.doesNotMatch(visibleText, /not-real|postgresql:\/\//);
};

test("local pnpm build never runs migrations and Vercel uses the guarded build", async () => {
  const packageSource: string = await readFile("package.json", "utf8");
  const vercelSource: string = await readFile("vercel.json", "utf8");
  const { scripts } = JSON.parse(packageSource) as { scripts: Record<string, string> };
  const { buildCommand } = JSON.parse(vercelSource) as { buildCommand: string };

  assert.equal(scripts.build, "prisma generate && next build");
  assert.equal(scripts["db:deploy"], "prisma migrate deploy");
  assert.equal(scripts["build:vercel"], "node --import tsx scripts/build-vercel.ts");
  assert.equal(buildCommand, "pnpm build:vercel");
});

test("Preview and Development builds skip migrations even with a Production URL", () => {
  for (const vercelEnvironment of ["preview", "development"]) {
    const run: BuildRun = runBuild({ VERCEL_ENV: vercelEnvironment, DIRECT_URL: productionUrl });
    assert.deepEqual(run.scripts, ["build"]);
    assert.equal(run.exitCode, 0);
  }
});

test("Production migrates before building the application", () => {
  const run: BuildRun = runBuild({ VERCEL_ENV: "production", DIRECT_URL: productionUrl });
  assert.deepEqual(run.scripts, ["db:deploy", "build"]);
  assert.equal(run.exitCode, 0);
  assert.ok(run.secrets.includes(password));
  assert.ok(run.secrets.includes(decodedPassword));
  assert.doesNotMatch(run.logs.join("\n"), /not-real|postgresql:\/\//);
});

test("a failed migration stops the build and keeps its exit code", () => {
  const run: BuildRun = runBuild(
    { VERCEL_ENV: "production", DIRECT_URL: productionUrl },
    { "db:deploy": 7 },
  );
  assert.deepEqual(run.scripts, ["db:deploy"]);
  assert.equal(run.exitCode, 7);
});

test("a failed application build is reported after migrating", () => {
  const run: BuildRun = runBuild(
    { VERCEL_ENV: "production", DIRECT_URL: productionUrl },
    { build: 2 },
  );
  assert.equal(run.exitCode, 2);
});

test("an unknown Vercel environment stops instead of silently skipping migrations", () => {
  for (const vercelEnvironment of [undefined, "", "Production", "staging"]) {
    const run: BuildRun = runBuild({ VERCEL_ENV: vercelEnvironment, DIRECT_URL: productionUrl });
    assertBlocked(run, /VERCEL_ENV must be/);
  }
});

test("a missing DIRECT_URL never falls back to DATABASE_URL", () => {
  for (const directUrl of [undefined, "", "   "]) {
    const run: BuildRun = runBuild({
      VERCEL_ENV: "production",
      DATABASE_URL: runtimeUrl,
      DIRECT_URL: directUrl,
    });
    assertBlocked(run, /DIRECT_URL is missing/);
  }
});

test("a wrong Production destination or weaker TLS blocks the deployment", () => {
  const cases: [string, RegExp][] = [
    [productionUrl.replace("yrsxejjpqgwmapbgsqxv", "plhydlyvfrhwrwajvcgy"), /does not target/],
    [productionUrl.replace(".yrsxejjpqgwmapbgsqxv", ""), /does not target/],
    [runtimeUrl, /port 5432/],
    [productionUrl.replace(":5432", ""), /port 5432/],
    [productionUrl.replace(".supabase.com", ".supabase.com.invalid"), /pooler host/],
    [productionUrl.replace("aws-0-eu-west-1.pooler.supabase.com", "127.0.0.1"), /pooler host/],
    [productionUrl.replace("postgresql:", "mysql:"), /not a valid PostgreSQL/],
    [`not a url ${password}`, /not a valid PostgreSQL/],
    [productionUrl.replace(`:${password}`, ""), /no password/],
    [productionUrl.replace("sslmode=require", "sslmode=disable"), /sslmode=require/],
    [`${productionUrl}&sslmode=disable`, /sslmode=require/],
    [productionUrl.replace("sslaccept=strict", "sslaccept=accept_invalid_certs"), /sslaccept/],
    [productionUrl.replace("&sslcert=certificates%2Fsupabase-prod-ca.crt", ""), /sslcert=/],
  ];
  for (const [directUrl, expectedFailure] of cases) {
    const run: BuildRun = runBuild({ VERCEL_ENV: "production", DIRECT_URL: directUrl });
    assertBlocked(run, expectedFailure);
  }
});

test("migration output is redacted", () => {
  const output: string = `failed ${productionUrl} for ${decodedPassword}`;
  const redacted: string = redactSecrets(output, [productionUrl, password, decodedPassword]);
  assert.equal(redacted, "failed [REDACTED] for [REDACTED]");
});

test("the build process exits non-zero without printing a rejected connection string", () => {
  const developmentUrl: string = productionUrl.replace(
    "yrsxejjpqgwmapbgsqxv",
    "plhydlyvfrhwrwajvcgy",
  );
  const result: SpawnSyncReturns<string> = spawnSync(
    process.execPath,
    ["--import", "tsx", "scripts/build-vercel.ts"],
    {
      encoding: "utf8",
      env: { ...process.env, VERCEL_ENV: "production", DIRECT_URL: developmentUrl },
    },
  );
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /does not target the Production project/);
  assert.doesNotMatch(result.stderr, /not-real|postgresql:\/\//);
});
