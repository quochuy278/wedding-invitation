export type BuildEnvironment = Readonly<Record<string, string | undefined>>;
export type RunPackageScript = (scriptName: string, secrets: string[]) => number;
export type LogLine = (message: string) => void;

const productionProjectRef: string = "yrsxejjpqgwmapbgsqxv";
const productionUser: string = `postgres.${productionProjectRef}`;
const poolerHostSuffix: string = ".pooler.supabase.com";
const sessionPoolerPort: string = "5432";
const postgresProtocols: string[] = ["postgresql:", "postgres:"];
const requiredTlsParameters: Record<string, string> = {
  sslmode: "require",
  sslaccept: "strict",
  sslcert: "certificates/supabase-prod-ca.crt",
};
const environmentsWithoutMigrations: string[] = ["preview", "development"];

const parseConnectionUrl = (connectionString: string): URL => {
  try {
    return new URL(connectionString);
  } catch {
    // The parser error is dropped because it carries the connection string.
    throw new Error("DIRECT_URL is not a valid PostgreSQL connection URL.");
  }
};

export const resolveProductionMigrationUrl = (environment: BuildEnvironment): URL => {
  const connectionString: string | undefined = environment.DIRECT_URL?.trim();
  if (!connectionString)
    throw new Error(
      "DIRECT_URL is missing. Production migrations never fall back to DATABASE_URL.",
    );

  const connectionUrl: URL = parseConnectionUrl(connectionString);
  if (!postgresProtocols.includes(connectionUrl.protocol))
    throw new Error("DIRECT_URL is not a valid PostgreSQL connection URL.");
  if (connectionUrl.username !== productionUser)
    throw new Error(`DIRECT_URL does not target the Production project ${productionProjectRef}.`);
  if (!connectionUrl.hostname.endsWith(poolerHostSuffix))
    throw new Error("DIRECT_URL does not use a Supabase pooler host.");
  if (connectionUrl.port !== sessionPoolerPort)
    throw new Error(`DIRECT_URL must use the session pooler on port ${sessionPoolerPort}.`);
  if (!connectionUrl.password) throw new Error("DIRECT_URL has no password.");

  for (const [name, requiredValue] of Object.entries(requiredTlsParameters)) {
    const configuredValues: string[] = connectionUrl.searchParams.getAll(name);
    const isRequiredValue: boolean =
      configuredValues.length === 1 && configuredValues[0] === requiredValue;
    if (!isRequiredValue) throw new Error(`DIRECT_URL must set ${name}=${requiredValue}.`);
  }

  return connectionUrl;
};

const decodePassword = (encodedPassword: string): string => {
  try {
    return decodeURIComponent(encodedPassword);
  } catch {
    return encodedPassword;
  }
};

export const redactSecrets = (text: string, secrets: string[]): string =>
  secrets.reduce(
    (redacted: string, secret: string): string => redacted.replaceAll(secret, "[REDACTED]"),
    text,
  );

const migrateProduction = (
  environment: BuildEnvironment,
  runPackageScript: RunPackageScript,
  log: LogLine,
): number => {
  const migrationUrl: URL = resolveProductionMigrationUrl(environment);
  const decodedPassword: string = decodePassword(migrationUrl.password);
  const secrets: string[] = [migrationUrl.href, migrationUrl.password, decodedPassword];

  log(`Applying pending migrations to Production project ${productionProjectRef}.`);
  return runPackageScript("db:deploy", secrets);
};

export const buildForVercel = (
  environment: BuildEnvironment,
  runPackageScript: RunPackageScript,
  log: LogLine,
): number => {
  const vercelEnvironment: string | undefined = environment.VERCEL_ENV;

  if (vercelEnvironment === "production") {
    const migrationExitCode: number = migrateProduction(environment, runPackageScript, log);
    if (migrationExitCode !== 0) {
      log("Production migration failed. The application was not built.");
      return migrationExitCode;
    }
  } else if (vercelEnvironment && environmentsWithoutMigrations.includes(vercelEnvironment)) {
    log(`Skipping database migrations for the ${vercelEnvironment} environment.`);
  } else {
    throw new Error("VERCEL_ENV must be production, preview or development.");
  }

  return runPackageScript("build", []);
};
