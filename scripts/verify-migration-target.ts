import fs from "node:fs";
import path from "node:path";
import {
  resolvePrismaMigrationDatasourceEnvVar,
  verifyMigrationTargetIdentity,
} from "../src/lib/runtime-mode";

/**
 * Pre-migration connection identity guard.
 * Reads prisma/schema.prisma datasource to guarantee the verified env var matches
 * the exact connection Prisma CLI uses (directUrl > url), blocks conflicting
 * prisma/.env files, and verifies host, port (blocks 6543), databaseName, and
 * Supabase project ref. Never prints connection URLs or passwords.
 */
function main() {
  const schemaPath = path.resolve(process.cwd(), "prisma/schema.prisma");
  const prismaDotEnvPath = path.resolve(process.cwd(), "prisma/.env");

  if (fs.existsSync(prismaDotEnvPath)) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          reason: "CONFLICTING_PRISMA_DOTENV_FILE_DETECTED",
          detail:
            "prisma/.env exists and could cause Prisma CLI to read a different connection than root .env / process.env.",
        },
        null,
        2
      )
    );
    process.exit(1);
  }

  const schemaContent = fs.readFileSync(schemaPath, "utf8");
  const datasource = resolvePrismaMigrationDatasourceEnvVar(schemaContent);
  if (!datasource.ok || !datasource.envVarName) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          reason: datasource.reason,
          schemaPath: "prisma/schema.prisma",
        },
        null,
        2
      )
    );
    process.exit(1);
  }

  const result = verifyMigrationTargetIdentity(process.env, {
    connectionEnvVar: datasource.envVarName,
  });

  console.log(
    JSON.stringify(
      {
        ok: result.ok,
        reason: result.reason,
        connectionEnvVar: result.connectionEnvVar,
        usesDirectUrl: Boolean(datasource.usesDirectUrl),
        targetEnv: process.env.MIGRATION_TARGET_ENV?.trim() || "(unset)",
        host: result.host ?? "(unavailable)",
        port: result.port ?? null,
        databaseName: result.databaseName ?? "(unavailable)",
        supabaseProjectRef: result.projectRef ?? "(none)",
      },
      null,
      2
    )
  );
  if (!result.ok) {
    process.exit(1);
  }
}

main();
