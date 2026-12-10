import {
  getRuntimeMode,
  parseDatabaseIdentity,
  verifyDemoDatabaseIdentity,
} from "../src/lib/runtime-mode";

/**
 * Pre-migration target database identity inspector.
 * Prints ONLY sanitized metadata (host, Supabase project ref, environment flags).
 * NEVER prints DATABASE_URL, usernames, or passwords.
 */
function main() {
  const identity = parseDatabaseIdentity(process.env.DATABASE_URL);
  if (!identity) {
    console.error(
      "[db:identity] ERROR: DATABASE_URL is missing or not a valid PostgreSQL URL."
    );
    process.exit(1);
  }

  const runtimeMode = getRuntimeMode(process.env);
  const dbEnv = process.env.CHINMATE_DB_ENV?.trim() || "(unset)";
  const demoCheck = verifyDemoDatabaseIdentity(process.env);

  console.log(
    JSON.stringify(
      {
        runtimeMode,
        dbEnv,
        host: identity.host,
        isSupabase: identity.isSupabase,
        supabaseProjectRef: identity.projectRef ?? "(none)",
        demoIdentityVerified: demoCheck.ok,
        demoCheckReason: demoCheck.reason,
      },
      null,
      2
    )
  );
}

main();
