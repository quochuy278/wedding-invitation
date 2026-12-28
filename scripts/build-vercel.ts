import { type SpawnSyncReturns, spawnSync } from "node:child_process";
import { buildForVercel, redactSecrets } from "./vercel-build";

const isWindows: boolean = process.platform === "win32";

const runPackageScript = (scriptName: string, secrets: string[]): number => {
  const hasSecrets: boolean = secrets.length > 0;
  const result: SpawnSyncReturns<string> = spawnSync("pnpm", ["run", scriptName], {
    encoding: "utf8",
    shell: isWindows,
    stdio: hasSecrets ? ["ignore", "pipe", "pipe"] : "inherit",
  });

  if (hasSecrets) {
    const standardOutput: string = redactSecrets(result.stdout ?? "", secrets);
    const errorOutput: string = redactSecrets(result.stderr ?? "", secrets);
    process.stdout.write(standardOutput);
    process.stderr.write(errorOutput);
  }

  if (result.error) console.error(`Could not run pnpm ${scriptName}.`);
  return result.status ?? 1;
};

try {
  process.exitCode = buildForVercel(process.env, runPackageScript, console.log);
} catch (error: unknown) {
  console.error(error instanceof Error ? error.message : "Vercel build failed.");
  process.exitCode = 1;
}
