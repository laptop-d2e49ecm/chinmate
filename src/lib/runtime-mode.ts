export type RuntimeMode = "production" | "demo";
export type EnvRecord = Readonly<Record<string, string | undefined>>;

const FIXED_REDIRECT_ORIGIN = "https://chinmate.internal";
const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/;

/**
 * Default host allowlist for isolated PostgreSQL integration tests.
 * Non-local hosts are rejected by default unless TEST_POSTGRES_ALLOW_REMOTE_HOST=true
 * is explicitly configured (and Supabase hosts are ALWAYS forbidden regardless).
 */
export const DEFAULT_ISOLATED_TEST_DB_HOSTS = new Set([
  "127.0.0.1",
  "localhost",
  "::1",
  "[::1]",
]);

const IPV4_LOOPBACK_REGEX =
  /^127\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const IPV6_MAPPED_LOOPBACK_HEX_REGEX = /^::ffff:7f[0-9a-f]{2}:[0-9a-f]{1,4}$/;
const IPV6_MAPPED_LOOPBACK_DEC_REGEX =
  /^::ffff:127\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const IPV6_FULL_LOOPBACK_REGEX = /^(?:0{1,4}:){7}0{0,3}1$/;

/**
 * Normalizes a database hostname: trims, lowercases, strips surrounding IPv6
 * brackets (`[::1]` -> `::1`) and trailing DNS root dots (`localhost.` -> `localhost`).
 */
export function normalizeDatabaseHost(rawHost: string): string {
  return rawHost
    .trim()
    .toLowerCase()
    .replace(/^\[(.*)\]$/, "$1")
    .replace(/\.+$/, "");
}

/**
 * Returns true if the normalized host refers to the local loopback interface
 * (localhost, *.localhost, 127.0.0.0/8, ::1, IPv4-mapped loopback, or 0.0.0.0 / ::).
 */
export function isLocalLoopbackAlias(rawHost: string): boolean {
  const host = normalizeDatabaseHost(rawHost);
  if (!host) return false;
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "::1" ||
    host === "0.0.0.0" ||
    host === "::"
  ) {
    return true;
  }
  return (
    IPV4_LOOPBACK_REGEX.test(host) ||
    IPV6_MAPPED_LOOPBACK_HEX_REGEX.test(host) ||
    IPV6_MAPPED_LOOPBACK_DEC_REGEX.test(host) ||
    IPV6_FULL_LOOPBACK_REGEX.test(host)
  );
}

/**
 * Canonicalizes hostnames for target-equality comparison so loopback aliases
 * (e.g., localhost vs 127.0.0.1 vs [::1] vs localhost.) collapse to one target.
 */
export function canonicalizeHostForTargetComparison(rawHost: string): string {
  const normalized = normalizeDatabaseHost(rawHost);
  if (isLocalLoopbackAlias(normalized)) {
    return "__local_loopback__";
  }
  return normalized;
}

export interface ParsedDatabaseIdentity {
  host: string;
  port: number;
  databaseName: string;
  projectRef: string | null;
  isSupabase: boolean;
}

export interface DemoDatabaseVerification {
  ok: boolean;
  reason: string;
  connectionEnvVar?: string;
  host?: string;
  port?: number;
  databaseName?: string;
  projectRef?: string | null;
}

export interface PrismaDatasourceResolution {
  ok: boolean;
  reason: string;
  envVarName?: string;
  usesDirectUrl?: boolean;
}

/**
 * Parses `prisma/schema.prisma`'s `datasource` block to identify the exact
 * environment variable Prisma Migrate CLI will connect with (`directUrl` takes
 * precedence over `url` in Prisma Migrate). Fails closed on hardcoded URLs or
 * non-PostgreSQL providers.
 */
export function resolvePrismaMigrationDatasourceEnvVar(
  schemaContent: string
): PrismaDatasourceResolution {
  const dsMatch = /\bdatasource\s+\w+\s*\{([\s\S]*?)\}/.exec(schemaContent);
  if (!dsMatch) {
    return { ok: false, reason: "PRISMA_DATASOURCE_BLOCK_NOT_FOUND" };
  }

  const block = dsMatch[1]
    .split(/\r?\n/)
    .map((line) => line.replace(/\/\/.*$/, "").trim())
    .filter(Boolean)
    .join("\n");

  const providerMatch = /\bprovider\s*=\s*"([^"]+)"/.exec(block);
  if (
    !providerMatch ||
    (providerMatch[1] !== "postgresql" && providerMatch[1] !== "postgres")
  ) {
    return { ok: false, reason: "PRISMA_DATASOURCE_PROVIDER_NOT_POSTGRESQL" };
  }

  const directLineMatch = /(?:^|\n)directUrl\s*=\s*(.+)/.exec(block);
  if (directLineMatch) {
    const directEnvMatch = /^env\(\s*"([A-Z0-9_]+)"\s*\)$/.exec(
      directLineMatch[1].trim()
    );
    if (!directEnvMatch) {
      return {
        ok: false,
        reason: "PRISMA_DATASOURCE_DIRECT_URL_NOT_ENV_DRIVEN",
      };
    }
    return {
      ok: true,
      reason: "RESOLVED_PRISMA_DIRECT_URL",
      envVarName: directEnvMatch[1],
      usesDirectUrl: true,
    };
  }

  const urlLineMatch = /(?:^|\n)url\s*=\s*(.+)/.exec(block);
  if (!urlLineMatch) {
    return { ok: false, reason: "PRISMA_DATASOURCE_URL_MISSING" };
  }
  const urlEnvMatch = /^env\(\s*"([A-Z0-9_]+)"\s*\)$/.exec(
    urlLineMatch[1].trim()
  );
  if (!urlEnvMatch) {
    return { ok: false, reason: "PRISMA_DATASOURCE_URL_NOT_ENV_DRIVEN" };
  }

  return {
    ok: true,
    reason: "RESOLVED_PRISMA_URL",
    envVarName: urlEnvMatch[1],
    usesDirectUrl: false,
  };
}

/**
 * Returns "demo" ONLY when CHINMATE_RUNTIME_MODE is explicitly set to "demo".
 * Defaults to "production" (fail-closed) in all other cases.
 */
export function getRuntimeMode(env: EnvRecord = process.env): RuntimeMode {
  return env.CHINMATE_RUNTIME_MODE?.trim().toLowerCase() === "demo"
    ? "demo"
    : "production";
}

/**
 * Matches reserved demo email domain (@chinmate.demo or any subdomain *.chinmate.demo).
 */
export function isDemoAccountEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  const atIndex = normalized.lastIndexOf("@");
  if (atIndex === -1) return false;
  const domain = normalized.slice(atIndex + 1);
  return domain === "chinmate.demo" || domain.endsWith(".chinmate.demo");
}

/**
 * Extracts sanitized host and Supabase project ref from DATABASE_URL.
 * Never returns or logs credentials or the raw connection string.
 */
export function parseDatabaseIdentity(
  databaseUrl?: string | null
): ParsedDatabaseIdentity | null {
  if (!databaseUrl || !databaseUrl.trim()) return null;

  let parsed: URL;
  try {
    parsed = new URL(databaseUrl.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") {
    return null;
  }

  const host = normalizeDatabaseHost(parsed.hostname);
  if (!host) return null;

  const port = parsed.port ? Number(parsed.port) : 5432;
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;

  let databaseName = "";
  try {
    databaseName = decodeURIComponent(parsed.pathname.replace(/^\/+/, "")).trim();
  } catch {
    return null;
  }
  if (!databaseName) return null;

  const isSupabase =
    host === "supabase.com" ||
    host === "supabase.co" ||
    host.endsWith(".supabase.com") ||
    host.endsWith(".supabase.co");

  let projectRef: string | null = null;
  let username = "";
  try {
    username = decodeURIComponent(parsed.username || "").trim();
  } catch {
    return null;
  }
  const poolerUserMatch = /^postgres\.([a-z0-9]{10,40})$/i.exec(username);
  if (poolerUserMatch) {
    projectRef = poolerUserMatch[1].toLowerCase();
  } else {
    const directHostMatch = /^db\.([a-z0-9]{10,40})\.supabase\.co$/i.exec(host);
    if (directHostMatch) {
      projectRef = directHostMatch[1].toLowerCase();
    }
  }

  return { host, port, databaseName, projectRef, isSupabase };
}

/**
 * Programmatically verifies that the connected database is an explicitly allowlisted
 * test/demo database before any demo auth or simulated payment feature can be enabled.
 * Fail-closed on any missing/malformed value; never prints DATABASE_URL.
 */
export function verifyDemoDatabaseIdentity(
  env: EnvRecord = process.env
): DemoDatabaseVerification {
  if (getRuntimeMode(env) !== "demo") {
    return { ok: false, reason: "RUNTIME_MODE_NOT_DEMO" };
  }

  if (env.CHINMATE_DB_ENV?.trim().toLowerCase() !== "test") {
    return { ok: false, reason: "DB_ENV_NOT_TEST" };
  }

  const identity = parseDatabaseIdentity(env.DATABASE_URL);
  if (!identity) {
    return { ok: false, reason: "DATABASE_IDENTITY_UNPARSEABLE" };
  }

  const allowedHost = normalizeDatabaseHost(env.DEMO_ALLOWED_DB_HOST || "");
  if (!allowedHost) {
    return { ok: false, reason: "MISSING_ALLOWED_DB_HOST" };
  }

  if (identity.host !== allowedHost) {
    return {
      ok: false,
      reason: "DB_HOST_MISMATCH",
      host: identity.host,
      projectRef: identity.projectRef,
    };
  }

  const allowedProjectRef =
    env.DEMO_ALLOWED_SUPABASE_PROJECT_REF?.trim().toLowerCase() || "";

  if (identity.isSupabase) {
    if (!allowedProjectRef) {
      return {
        ok: false,
        reason: "MISSING_ALLOWED_SUPABASE_PROJECT_REF",
        host: identity.host,
      };
    }
    if (!identity.projectRef) {
      return {
        ok: false,
        reason: "SUPABASE_PROJECT_REF_UNPARSEABLE",
        host: identity.host,
      };
    }
    if (identity.projectRef !== allowedProjectRef) {
      return {
        ok: false,
        reason: "SUPABASE_PROJECT_REF_MISMATCH",
        host: identity.host,
        projectRef: identity.projectRef,
      };
    }
  } else if (allowedProjectRef && identity.projectRef !== allowedProjectRef) {
    return {
      ok: false,
      reason: "PROJECT_REF_MISMATCH",
      host: identity.host,
      projectRef: identity.projectRef,
    };
  }

  return {
    ok: true,
    reason: "VERIFIED_TEST_DB",
    host: identity.host,
    port: identity.port,
    databaseName: identity.databaseName,
    projectRef: identity.projectRef,
  };
}

function isSameDatabaseTarget(
  a: ParsedDatabaseIdentity,
  b: ParsedDatabaseIdentity
): boolean {
  if (a.projectRef && b.projectRef && a.projectRef === b.projectRef) {
    return true;
  }
  return (
    canonicalizeHostForTargetComparison(a.host) ===
      canonicalizeHostForTargetComparison(b.host) &&
    a.port === b.port &&
    a.databaseName.toLowerCase() === b.databaseName.toLowerCase()
  );
}

/**
 * Verifies that TEST_POSTGRES_DATABASE_URL points to a strictly isolated,
 * non-Supabase disposable PostgreSQL test database. Never relies on simple URL
 * string inequality alone (prevents query-param tricks or same-project aliases).
 */
export function verifyIsolatedIntegrationTestDatabase(
  env: EnvRecord = process.env
): DemoDatabaseVerification {
  if (env.TEST_POSTGRES_ALLOW_ISOLATED_DB?.trim().toLowerCase() !== "true") {
    return { ok: false, reason: "TEST_DB_ISOLATION_NOT_EXPLICITLY_CONFIRMED" };
  }

  const testIdentity = parseDatabaseIdentity(env.TEST_POSTGRES_DATABASE_URL);
  if (!testIdentity) {
    return { ok: false, reason: "TEST_DATABASE_URL_UNPARSEABLE" };
  }

  // Hard block: integration tests that create/delete records must NEVER target Supabase
  if (testIdentity.isSupabase) {
    return {
      ok: false,
      reason: "SUPABASE_TARGET_FORBIDDEN_FOR_INTEGRATION_TEST",
      host: testIdentity.host,
      port: testIdentity.port,
      databaseName: testIdentity.databaseName,
      projectRef: testIdentity.projectRef,
    };
  }

  if (testIdentity.port === 6543) {
    return {
      ok: false,
      reason: "TRANSACTION_POOLER_PORT_FORBIDDEN",
      host: testIdentity.host,
      port: testIdentity.port,
      databaseName: testIdentity.databaseName,
    };
  }

  // Default host restriction: only local loopback hosts (127.0.0.1 / localhost / ::1)
  // are allowed unless TEST_POSTGRES_ALLOW_REMOTE_HOST=true is explicitly set.
  const allowRemoteHost =
    env.TEST_POSTGRES_ALLOW_REMOTE_HOST?.trim().toLowerCase() === "true";
  if (!allowRemoteHost && !DEFAULT_ISOLATED_TEST_DB_HOSTS.has(testIdentity.host)) {
    return {
      ok: false,
      reason: "TEST_DB_NON_LOCAL_HOST_FORBIDDEN",
      host: testIdentity.host,
      port: testIdentity.port,
      databaseName: testIdentity.databaseName,
    };
  }

  const expectedHost = normalizeDatabaseHost(
    env.TEST_POSTGRES_EXPECTED_HOST || ""
  );
  if (!expectedHost || testIdentity.host !== expectedHost) {
    return {
      ok: false,
      reason: "TEST_DB_HOST_MISMATCH",
      host: testIdentity.host,
      port: testIdentity.port,
      databaseName: testIdentity.databaseName,
    };
  }

  const expectedDbName = env.TEST_POSTGRES_EXPECTED_DB_NAME?.trim();
  if (
    !expectedDbName ||
    testIdentity.databaseName !== expectedDbName ||
    !testIdentity.databaseName.toLowerCase().includes("test")
  ) {
    return {
      ok: false,
      reason: "TEST_DB_NAME_MISMATCH_OR_NOT_TEST_NAMED",
      host: testIdentity.host,
      port: testIdentity.port,
      databaseName: testIdentity.databaseName,
    };
  }

  // Compare parsed identity (host/port/dbName/projectRef) against primary DATABASE_URL
  const primaryIdentity = parseDatabaseIdentity(env.DATABASE_URL);
  if (primaryIdentity && isSameDatabaseTarget(testIdentity, primaryIdentity)) {
    return {
      ok: false,
      reason: "TEST_DB_MATCHES_PRIMARY_DATABASE_IDENTITY",
      host: testIdentity.host,
      port: testIdentity.port,
      databaseName: testIdentity.databaseName,
    };
  }

  return {
    ok: true,
    reason: "VERIFIED_ISOLATED_INTEGRATION_TEST_DB",
    host: testIdentity.host,
    port: testIdentity.port,
    databaseName: testIdentity.databaseName,
    projectRef: testIdentity.projectRef,
  };
}

/**
 * Verifies the actual DATABASE_URL target before running manual Prisma migrations.
 * Enforces explicit expected host, database name, non-6543 port, and (for Supabase)
 * exact project ref match.
 */
export function verifyMigrationTargetIdentity(
  env: EnvRecord = process.env,
  options?: { connectionEnvVar?: string }
): DemoDatabaseVerification {
  const connectionEnvVar = options?.connectionEnvVar?.trim() || "DATABASE_URL";
  const targetEnv = env.MIGRATION_TARGET_ENV?.trim().toLowerCase();
  if (targetEnv !== "test" && targetEnv !== "production") {
    return {
      ok: false,
      reason: "INVALID_OR_MISSING_MIGRATION_TARGET_ENV",
      connectionEnvVar,
    };
  }

  const identity = parseDatabaseIdentity(env[connectionEnvVar]);
  if (!identity) {
    return {
      ok: false,
      reason: "DATABASE_URL_UNPARSEABLE",
      connectionEnvVar,
    };
  }

  if (identity.port === 6543) {
    return {
      ok: false,
      reason: "TRANSACTION_POOLER_PORT_6543_UNSUPPORTED_FOR_MIGRATIONS",
      connectionEnvVar,
      host: identity.host,
      port: identity.port,
      databaseName: identity.databaseName,
      projectRef: identity.projectRef,
    };
  }

  const expectedHost = normalizeDatabaseHost(
    env.MIGRATION_EXPECTED_DB_HOST || ""
  );
  if (!expectedHost || identity.host !== expectedHost) {
    return {
      ok: false,
      reason: "MIGRATION_DB_HOST_MISMATCH",
      connectionEnvVar,
      host: identity.host,
      port: identity.port,
      databaseName: identity.databaseName,
      projectRef: identity.projectRef,
    };
  }

  const expectedDbName = env.MIGRATION_EXPECTED_DB_NAME?.trim();
  if (!expectedDbName || identity.databaseName !== expectedDbName) {
    return {
      ok: false,
      reason: "MIGRATION_DB_NAME_MISMATCH",
      connectionEnvVar,
      host: identity.host,
      port: identity.port,
      databaseName: identity.databaseName,
      projectRef: identity.projectRef,
    };
  }

  const expectedProjectRef =
    env.MIGRATION_EXPECTED_SUPABASE_PROJECT_REF?.trim().toLowerCase() || "";
  if (identity.isSupabase) {
    if (!expectedProjectRef) {
      return {
        ok: false,
        reason: "MISSING_MIGRATION_EXPECTED_SUPABASE_PROJECT_REF",
        connectionEnvVar,
        host: identity.host,
        port: identity.port,
        databaseName: identity.databaseName,
      };
    }
    if (!identity.projectRef || identity.projectRef !== expectedProjectRef) {
      return {
        ok: false,
        reason: "MIGRATION_SUPABASE_PROJECT_REF_MISMATCH",
        connectionEnvVar,
        host: identity.host,
        port: identity.port,
        databaseName: identity.databaseName,
        projectRef: identity.projectRef,
      };
    }
  } else if (expectedProjectRef && identity.projectRef !== expectedProjectRef) {
    return {
      ok: false,
      reason: "MIGRATION_PROJECT_REF_MISMATCH",
      connectionEnvVar,
      host: identity.host,
      port: identity.port,
      databaseName: identity.databaseName,
      projectRef: identity.projectRef,
    };
  }

  return {
    ok: true,
    reason: `VERIFIED_MIGRATION_TARGET_${targetEnv.toUpperCase()}`,
    connectionEnvVar,
    host: identity.host,
    port: identity.port,
    databaseName: identity.databaseName,
    projectRef: identity.projectRef,
  };
}

export function isDemoAuthEnabled(env: EnvRecord = process.env): boolean {
  if (env.ALLOW_DEMO_AUTH?.trim().toLowerCase() !== "true") {
    return false;
  }
  const check = verifyDemoDatabaseIdentity(env);
  if (!check.ok) {
    if (getRuntimeMode(env) === "demo") {
      console.warn(
        `[ChinMate Security] Demo auth blocked (fail-closed): ${check.reason}`
      );
    }
    return false;
  }
  return true;
}

export function isDemoPaymentsEnabled(
  env: EnvRecord = process.env
): boolean {
  if (env.ALLOW_DEMO_PAYMENTS?.trim().toLowerCase() !== "true") {
    return false;
  }
  const check = verifyDemoDatabaseIdentity(env);
  if (!check.ok) {
    if (getRuntimeMode(env) === "demo") {
      console.warn(
        `[ChinMate Security] Demo payments blocked (fail-closed): ${check.reason}`
      );
    }
    return false;
  }
  return true;
}

/**
 * Sanitizes post-login redirect targets to strictly same-origin relative paths.
 * Rejects backslashes, control characters, protocol-relative URLs (raw or encoded),
 * and validates final resolution against a fixed origin.
 */
export function sanitizeRedirectPath(
  input?: string | null,
  fallback = "/"
): string {
  if (typeof input !== "string") return fallback;
  if (CONTROL_CHAR_REGEX.test(input) || input.includes("\\")) {
    return fallback;
  }

  const trimmed = input.trim();
  if (!trimmed) return fallback;

  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return fallback;
  }

  // Decode iteratively (up to 2 passes) to catch %2f%2f, %5c, %252f%252f, etc.
  let decoded = trimmed;
  for (let i = 0; i < 2; i++) {
    let nextDecoded: string;
    try {
      nextDecoded = decodeURIComponent(decoded);
    } catch {
      return fallback;
    }

    if (
      CONTROL_CHAR_REGEX.test(nextDecoded) ||
      nextDecoded.includes("\\") ||
      nextDecoded.startsWith("//") ||
      !nextDecoded.startsWith("/")
    ) {
      return fallback;
    }

    if (nextDecoded === decoded) break;
    decoded = nextDecoded;
  }

  let resolved: URL;
  try {
    resolved = new URL(trimmed, FIXED_REDIRECT_ORIGIN);
  } catch {
    return fallback;
  }

  if (resolved.origin !== FIXED_REDIRECT_ORIGIN) {
    return fallback;
  }

  const normalized = `${resolved.pathname}${resolved.search}${resolved.hash}`;
  if (
    !normalized.startsWith("/") ||
    normalized.startsWith("//") ||
    normalized.includes("\\") ||
    CONTROL_CHAR_REGEX.test(normalized)
  ) {
    return fallback;
  }

  return normalized;
}
