import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  resolvePrismaMigrationDatasourceEnvVar,
  verifyMigrationTargetIdentity,
} from "../src/lib/runtime-mode";

const ALLOWED_ACTIONS = new Set(["status", "deploy", "resolve"]);
const SAFE_MIGRATION_NAME_REGEX = /^[0-9]{4}_[a-z0-9_]+$/i;

export interface GuardedMigrationParseResult {
  ok: boolean;
  error?: string;
  action?: string;
  prismaArgs?: string[];
}

/**
 * Strictly validates official guarded migration CLI arguments.
 * Blocks arbitrary passthrough flags (e.g. --force, --url).
 */
export function parseGuardedMigrationArgs(
  rawArgs: string[]
): GuardedMigrationParseResult {
  // pnpm passes a standalone "--" separator before forwarded flags; strip leading "--" tokens safely
  const args = rawArgs.filter((token, idx) => !(token === "--" && idx >= 1));
  const [action, ...rest] = args;

  if (!action || !ALLOWED_ACTIONS.has(action)) {
    return {
      ok: false,
      error:
        "Unsupported migration action. Allowed actions: status, deploy, resolve.",
    };
  }

  if (action === "status" || action === "deploy") {
    if (rest.length > 0) {
      return {
        ok: false,
        error: `Action "${action}" does not accept extra arguments.`,
      };
    }
    return { ok: true, action, prismaArgs: ["migrate", action] };
  }

  // action === "resolve"
  if (
    rest.length !== 2 ||
    (rest[0] !== "--applied" && rest[0] !== "--rolled-back") ||
    !SAFE_MIGRATION_NAME_REGEX.test(rest[1])
  ) {
    return {
      ok: false,
      error:
        'Action "resolve" requires strictly "--applied <NNNN_name>" or "--rolled-back <NNNN_name>".',
    };
  }

  return {
    ok: true,
    action,
    prismaArgs: ["migrate", "resolve", rest[0], rest[1]],
  };
}

function resolvePrismaCliPath(): string {
  const require = createRequire(import.meta.url);
  return require.resolve("prisma/build/index.js");
}

function main() {
  const parsed = parseGuardedMigrationArgs(process.argv.slice(2));
  if (!parsed.ok || !parsed.prismaArgs) {
    console.error(`[ChinMate Migration Guard] ${parsed.error}`);
    process.exit(1);
  }

  const schemaPath = path.resolve(process.cwd(), "prisma/schema.prisma");
  const prismaDotEnvPath = path.resolve(process.cwd(), "prisma/.env");

  // Guard against prisma/.env silently overriding root .env / process.env inside Prisma CLI
  if (fs.existsSync(prismaDotEnvPath)) {
    console.error(
      "[ChinMate Migration Guard] Aborted before invoking Prisma: CONFLICTING_PRISMA_DOTENV_FILE_DETECTED (remove prisma/.env so Prisma CLI cannot diverge from verified env)."
    );
    process.exit(1);
  }

  // Parse prisma/schema.prisma datasource to verify the EXACT env var Prisma Migrate will connect with
  const schemaContent = fs.readFileSync(schemaPath, "utf8");
  const datasource = resolvePrismaMigrationDatasourceEnvVar(schemaContent);
  if (!datasource.ok || !datasource.envVarName) {
    console.error(
      `[ChinMate Migration Guard] Aborted before invoking Prisma: ${datasource.reason}`
    );
    process.exit(1);
  }

  // Mandatory fail-closed target database identity check BEFORE spawning Prisma
  const identityCheck = verifyMigrationTargetIdentity(process.env, {
    connectionEnvVar: datasource.envVarName,
  });
  console.log(
    JSON.stringify(
      {
        ok: identityCheck.ok,
        action: parsed.action,
        reason: identityCheck.reason,
        connectionEnvVar: identityCheck.connectionEnvVar,
        usesDirectUrl: Boolean(datasource.usesDirectUrl),
        targetEnv: process.env.MIGRATION_TARGET_ENV?.trim() || "(unset)",
        host: identityCheck.host ?? "(unavailable)",
        port: identityCheck.port ?? null,
        databaseName: identityCheck.databaseName ?? "(unavailable)",
        supabaseProjectRef: identityCheck.projectRef ?? "(none)",
      },
      null,
      2
    )
  );

  if (!identityCheck.ok) {
    console.error(
      `[ChinMate Migration Guard] Aborted before invoking Prisma: ${identityCheck.reason}`
    );
    process.exit(1);
  }

  const verifiedUrl = process.env[datasource.envVarName];
  if (!verifiedUrl) {
    console.error(
      `[ChinMate Migration Guard] Aborted before invoking Prisma: ${datasource.envVarName}_MISSING`
    );
    process.exit(1);
  }

  const prismaCliPath = resolvePrismaCliPath();
  // Pin the exact verified connection env var and explicit --schema path for Prisma CLI
  const childEnv: NodeJS.ProcessEnv = {
    ...process.env,
    [datasource.envVarName]: verifiedUrl,
  };
  const child = spawnSync(
    process.execPath,
    [prismaCliPath, ...parsed.prismaArgs, "--schema", schemaPath],
    {
      stdio: "inherit",
      env: childEnv,
      shell: false,
    }
  );

  if (child.error) {
    console.error(
      `[ChinMate Migration Guard] Failed to execute Prisma CLI: ${child.error.message}`
    );
    process.exit(1);
  }

  process.exit(child.status ?? 1);
}

const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  main();
}
