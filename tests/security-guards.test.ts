import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  canonicalizeHostForTargetComparison,
  DEFAULT_ISOLATED_TEST_DB_HOSTS,
  EnvRecord,
  getRuntimeMode,
  isDemoAccountEmail,
  isDemoAuthEnabled,
  isDemoPaymentsEnabled,
  isLocalLoopbackAlias,
  normalizeDatabaseHost,
  parseDatabaseIdentity,
  resolvePrismaMigrationDatasourceEnvVar,
  sanitizeRedirectPath,
  verifyDemoDatabaseIdentity,
  verifyIsolatedIntegrationTestDatabase,
  verifyMigrationTargetIdentity,
} from "@/lib/runtime-mode";
import { parseGuardedMigrationArgs } from "../scripts/run-guarded-migration";
import {
  createSessionToken,
  getSessionSecret,
  verifySessionToken,
} from "@/lib/auth";

const TEST_POOLER_URL =
  "postgresql://postgres.testref1234567890:SuperSecretPass99@aws-1-ap-southeast-1.pooler.supabase.com:5432/postgres";
const PROD_POOLER_URL =
  "postgresql://postgres.prodref9876543210:ProdSecretPass88@aws-1-ap-southeast-1.pooler.supabase.com:5432/postgres";
const TEST_DIRECT_URL =
  "postgresql://postgres:DirectPass77@db.testref1234567890.supabase.co:5432/postgres";

function makeVerifiedDemoEnv(
  overrides: Record<string, string | undefined> = {}
): EnvRecord {
  return {
    NODE_ENV: "production",
    CHINMATE_RUNTIME_MODE: "demo",
    CHINMATE_DB_ENV: "test",
    DATABASE_URL: TEST_POOLER_URL,
    DEMO_ALLOWED_DB_HOST: "aws-1-ap-southeast-1.pooler.supabase.com",
    DEMO_ALLOWED_SUPABASE_PROJECT_REF: "testref1234567890",
    ALLOW_DEMO_AUTH: "true",
    ALLOW_DEMO_PAYMENTS: "true",
    ...overrides,
  };
}

describe("Batch 1: Runtime Mode & Database Identity Verification", () => {
  it("defaults runtime mode to production (fail-closed)", () => {
    expect(getRuntimeMode({})).toBe("production");
    expect(getRuntimeMode({ CHINMATE_RUNTIME_MODE: "staging" })).toBe("production");
    expect(getRuntimeMode({ CHINMATE_RUNTIME_MODE: "demo" })).toBe("demo");
  });

  it("matches reserved @chinmate.demo and *.chinmate.demo domains", () => {
    expect(isDemoAccountEmail("admin@chinmate.demo")).toBe(true);
    expect(isDemoAccountEmail("  Traveler@CHINMATE.DEMO ")).toBe(true);
    expect(isDemoAccountEmail("user@sub.chinmate.demo")).toBe(true);
    expect(isDemoAccountEmail("user@chinmate.com")).toBe(false);
    expect(isDemoAccountEmail("user@notchinmate.demo")).toBe(false);
  });

  it("distinguishes Supabase host, port, dbName, and project ref for both pooler and direct URLs", () => {
    const pooler = parseDatabaseIdentity(TEST_POOLER_URL);
    expect(pooler).toEqual({
      host: "aws-1-ap-southeast-1.pooler.supabase.com",
      port: 5432,
      databaseName: "postgres",
      projectRef: "testref1234567890",
      isSupabase: true,
    });

    const direct = parseDatabaseIdentity(TEST_DIRECT_URL);
    expect(direct).toEqual({
      host: "db.testref1234567890.supabase.co",
      port: 5432,
      databaseName: "postgres",
      projectRef: "testref1234567890",
      isSupabase: true,
    });
  });

  it("enables demo auth/payments ONLY when runtime, db env, host, and project ref all match", () => {
    const env = makeVerifiedDemoEnv();
    expect(verifyDemoDatabaseIdentity(env).ok).toBe(true);
    expect(isDemoAuthEnabled(env)).toBe(true);
    expect(isDemoPaymentsEnabled(env)).toBe(true);
  });

  it("fails closed when Supabase host matches but project ref belongs to production DB", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const env = makeVerifiedDemoEnv({ DATABASE_URL: PROD_POOLER_URL });

    const check = verifyDemoDatabaseIdentity(env);
    expect(check.ok).toBe(false);
    expect(check.reason).toBe("SUPABASE_PROJECT_REF_MISMATCH");
    expect(isDemoAuthEnabled(env)).toBe(false);
    expect(isDemoPaymentsEnabled(env)).toBe(false);

    // Ensure raw DATABASE_URL or password is NEVER logged
    const logged = warnSpy.mock.calls.flat().join(" ");
    expect(logged).not.toContain("ProdSecretPass88");
    expect(logged).not.toContain("postgresql://");
    warnSpy.mockRestore();
  });

  it("fails closed on mismatched host, missing project ref allowlist, or unparseable URL", () => {
    expect(
      verifyDemoDatabaseIdentity(
        makeVerifiedDemoEnv({ DEMO_ALLOWED_DB_HOST: "other-region.pooler.supabase.com" })
      )
    ).toMatchObject({ ok: false, reason: "DB_HOST_MISMATCH" });

    expect(
      verifyDemoDatabaseIdentity(
        makeVerifiedDemoEnv({ DEMO_ALLOWED_SUPABASE_PROJECT_REF: "" })
      )
    ).toMatchObject({ ok: false, reason: "MISSING_ALLOWED_SUPABASE_PROJECT_REF" });

    expect(
      verifyDemoDatabaseIdentity(
        makeVerifiedDemoEnv({ CHINMATE_DB_ENV: "production" })
      )
    ).toMatchObject({ ok: false, reason: "DB_ENV_NOT_TEST" });

    expect(
      verifyDemoDatabaseIdentity(
        makeVerifiedDemoEnv({ DATABASE_URL: "not-a-valid-url" })
      )
    ).toMatchObject({ ok: false, reason: "DATABASE_IDENTITY_UNPARSEABLE" });
  });
});

describe("Batch 1: sanitizeRedirectPath (Open Redirect Protection)", () => {
  it("allows clean same-origin relative paths with query and hash", () => {
    expect(sanitizeRedirectPath("/en/bookings", "/")).toBe("/en/bookings");
    expect(sanitizeRedirectPath("/zh-CN/hosts/h1?tab=reviews#top", "/")).toBe(
      "/zh-CN/hosts/h1?tab=reviews#top"
    );
  });

  it("blocks external URLs, protocol-relative, backslashes, encoded bypasses, and control chars", () => {
    const malicious = [
      "https://evil.com/phish",
      "http://evil.com",
      "//evil.com",
      "///evil.com",
      "/\\evil.com",
      "\\/evil.com",
      "/%2f%2fevil.com",
      "/%2f/evil.com",
      "/%252f%252fevil.com",
      "/%5cevil.com",
      "/%255cevil.com",
      "/en/bookings\r\nSet-Cookie: pwn=1",
      "\n/en/bookings",
      "/en/\x00bookings",
      "/%09/evil.com",
      "javascript:alert(1)",
      "/%E0%A4%A",
    ];
    for (const payload of malicious) {
      expect(sanitizeRedirectPath(payload, "/en/bookings")).toBe("/en/bookings");
    }
  });
});

describe("Batch 1: Runtime-Only SESSION_SECRET Enforcement", () => {
  it("rejects missing, short (<32 bytes), trivially repeated, and known placeholder secrets in BOTH production and demo/test modes", () => {
    const envs: EnvRecord[] = [
      { NODE_ENV: "production", CHINMATE_RUNTIME_MODE: "production" },
      { NODE_ENV: "test", CHINMATE_RUNTIME_MODE: "demo" },
    ];
    const invalidSecrets = [
      "",
      "chinmate-dev-session-secret-change-in-prod",
      "short-24-byte-secret-123",
      "a".repeat(64),
    ];

    for (const base of envs) {
      for (const secret of invalidSecrets) {
        expect(() =>
          getSessionSecret({ ...base, SESSION_SECRET: secret })
        ).toThrow();
      }
    }
  });

  it("signs and verifies session tokens with independent 32-byte random secrets for prod and demo/test", () => {
    const prodEnv: EnvRecord = {
      NODE_ENV: "production",
      CHINMATE_RUNTIME_MODE: "production",
      SESSION_SECRET: crypto.randomBytes(32).toString("hex"),
    };
    const demoEnv: EnvRecord = {
      NODE_ENV: "test",
      CHINMATE_RUNTIME_MODE: "demo",
      SESSION_SECRET: crypto.randomBytes(32).toString("hex"),
    };

    const prodToken = createSessionToken("user-1", "TRAVELER", prodEnv);
    const verifiedProd = verifySessionToken(prodToken, prodEnv);
    expect(verifiedProd?.userId).toBe("user-1");
    expect(verifiedProd?.role).toBe("TRAVELER");

    const demoToken = createSessionToken("demo-1", "ADMIN", demoEnv);
    expect(verifySessionToken(demoToken, demoEnv)?.userId).toBe("demo-1");

    // Cross-environment isolation: demo token fails under prod secret and vice versa
    expect(verifySessionToken(prodToken, demoEnv)).toBeNull();
    expect(verifySessionToken(demoToken, prodEnv)).toBeNull();

    // Multi-byte UTF-8 signature with same JS string length must return null, NOT throw RangeError
    const [encoded, validSig] = prodToken.split(".");
    const multibyteSameStringLenSig = `é${validSig.slice(1)}`;
    expect(multibyteSameStringLenSig.length).toBe(validSig.length);
    expect(Buffer.byteLength(multibyteSameStringLenSig, "utf8")).not.toBe(
      Buffer.byteLength(validSig, "utf8")
    );
    expect(
      verifySessionToken(`${encoded}.${multibyteSameStringLenSig}`, prodEnv)
    ).toBeNull();
  });
});

describe("Batch 3: Isolated Integration Test DB & Migration Target Identity Guards", () => {
  const LOCAL_TEST_PG = "postgresql://postgres:testpass@127.0.0.1:55432/chinmate_test";

  it("allows isolated non-Supabase local test DB only when explicit confirmation, host, and test-named DB all match", () => {
    const okEnv: EnvRecord = {
      DATABASE_URL: TEST_POOLER_URL,
      TEST_POSTGRES_ALLOW_ISOLATED_DB: "true",
      TEST_POSTGRES_DATABASE_URL: LOCAL_TEST_PG,
      TEST_POSTGRES_EXPECTED_HOST: "127.0.0.1",
      TEST_POSTGRES_EXPECTED_DB_NAME: "chinmate_test",
    };
    expect(verifyIsolatedIntegrationTestDatabase(okEnv)).toMatchObject({
      ok: true,
      reason: "VERIFIED_ISOLATED_INTEGRATION_TEST_DB",
      host: "127.0.0.1",
      port: 55432,
      databaseName: "chinmate_test",
    });
  });

  it("rejects test DB isolation bypass via URL query-param tricks pointing to the same primary DB identity", () => {
    const queryTrickEnv: EnvRecord = {
      DATABASE_URL: LOCAL_TEST_PG,
      TEST_POSTGRES_ALLOW_ISOLATED_DB: "true",
      // Different raw URL string (?sslmode=disable), but identical parsed DB target!
      TEST_POSTGRES_DATABASE_URL: `${LOCAL_TEST_PG}?sslmode=disable`,
      TEST_POSTGRES_EXPECTED_HOST: "127.0.0.1",
      TEST_POSTGRES_EXPECTED_DB_NAME: "chinmate_test",
    };
    expect(verifyIsolatedIntegrationTestDatabase(queryTrickEnv)).toMatchObject({
      ok: false,
      reason: "TEST_DB_MATCHES_PRIMARY_DATABASE_IDENTITY",
    });
  });

  it("blocks Supabase hosts, port 6543, missing confirmation, and non-test DB names for integration tests", () => {
    expect(
      verifyIsolatedIntegrationTestDatabase({
        TEST_POSTGRES_ALLOW_ISOLATED_DB: "false",
        TEST_POSTGRES_DATABASE_URL: LOCAL_TEST_PG,
        TEST_POSTGRES_EXPECTED_HOST: "127.0.0.1",
        TEST_POSTGRES_EXPECTED_DB_NAME: "chinmate_test",
      })
    ).toMatchObject({
      ok: false,
      reason: "TEST_DB_ISOLATION_NOT_EXPLICITLY_CONFIRMED",
    });

    expect(
      verifyIsolatedIntegrationTestDatabase({
        TEST_POSTGRES_ALLOW_ISOLATED_DB: "true",
        TEST_POSTGRES_DATABASE_URL: TEST_POOLER_URL,
        TEST_POSTGRES_EXPECTED_HOST: "aws-1-ap-southeast-1.pooler.supabase.com",
        TEST_POSTGRES_EXPECTED_DB_NAME: "postgres",
      })
    ).toMatchObject({
      ok: false,
      reason: "SUPABASE_TARGET_FORBIDDEN_FOR_INTEGRATION_TEST",
    });

    expect(
      verifyIsolatedIntegrationTestDatabase({
        TEST_POSTGRES_ALLOW_ISOLATED_DB: "true",
        TEST_POSTGRES_DATABASE_URL:
          "postgresql://postgres:pass@127.0.0.1:6543/chinmate_test",
        TEST_POSTGRES_EXPECTED_HOST: "127.0.0.1",
        TEST_POSTGRES_EXPECTED_DB_NAME: "chinmate_test",
      })
    ).toMatchObject({
      ok: false,
      reason: "TRANSACTION_POOLER_PORT_FORBIDDEN",
    });

    expect(
      verifyIsolatedIntegrationTestDatabase({
        TEST_POSTGRES_ALLOW_ISOLATED_DB: "true",
        TEST_POSTGRES_DATABASE_URL:
          "postgresql://postgres:pass@127.0.0.1:5432/chinmate_prod",
        TEST_POSTGRES_EXPECTED_HOST: "127.0.0.1",
        TEST_POSTGRES_EXPECTED_DB_NAME: "chinmate_prod",
      })
    ).toMatchObject({
      ok: false,
      reason: "TEST_DB_NAME_MISMATCH_OR_NOT_TEST_NAMED",
    });
  });

  it("verifies migration target identity and blocks port 6543, wrong host, wrong dbName, or wrong Supabase project ref", () => {
    expect(
      verifyMigrationTargetIdentity({
        MIGRATION_TARGET_ENV: "test",
        DATABASE_URL: TEST_POOLER_URL,
        MIGRATION_EXPECTED_DB_HOST: "aws-1-ap-southeast-1.pooler.supabase.com",
        MIGRATION_EXPECTED_DB_NAME: "postgres",
        MIGRATION_EXPECTED_SUPABASE_PROJECT_REF: "testref1234567890",
      })
    ).toMatchObject({
      ok: true,
      reason: "VERIFIED_MIGRATION_TARGET_TEST",
      host: "aws-1-ap-southeast-1.pooler.supabase.com",
      port: 5432,
      databaseName: "postgres",
      projectRef: "testref1234567890",
    });

    expect(
      verifyMigrationTargetIdentity({
        MIGRATION_TARGET_ENV: "production",
        DATABASE_URL: TEST_POOLER_URL.replace(":5432/", ":6543/"),
        MIGRATION_EXPECTED_DB_HOST: "aws-1-ap-southeast-1.pooler.supabase.com",
        MIGRATION_EXPECTED_DB_NAME: "postgres",
        MIGRATION_EXPECTED_SUPABASE_PROJECT_REF: "testref1234567890",
      })
    ).toMatchObject({
      ok: false,
      reason: "TRANSACTION_POOLER_PORT_6543_UNSUPPORTED_FOR_MIGRATIONS",
    });

    expect(
      verifyMigrationTargetIdentity({
        MIGRATION_TARGET_ENV: "test",
        DATABASE_URL: PROD_POOLER_URL,
        MIGRATION_EXPECTED_DB_HOST: "aws-1-ap-southeast-1.pooler.supabase.com",
        MIGRATION_EXPECTED_DB_NAME: "postgres",
        MIGRATION_EXPECTED_SUPABASE_PROJECT_REF: "testref1234567890",
      })
    ).toMatchObject({
      ok: false,
      reason: "MIGRATION_SUPABASE_PROJECT_REF_MISMATCH",
    });

    expect(
      verifyMigrationTargetIdentity({
        MIGRATION_TARGET_ENV: "test",
        DATABASE_URL: LOCAL_TEST_PG,
        MIGRATION_EXPECTED_DB_HOST: "127.0.0.1",
        MIGRATION_EXPECTED_DB_NAME: "chinmate_test",
      })
    ).toMatchObject({
      ok: true,
      reason: "VERIFIED_MIGRATION_TARGET_TEST",
      host: "127.0.0.1",
      port: 55432,
      databaseName: "chinmate_test",
    });
  });

  it("enforces local loopback default host restriction for integration test DB unless explicitly opted in", () => {
    expect(DEFAULT_ISOLATED_TEST_DB_HOSTS.has("127.0.0.1")).toBe(true);
    expect(DEFAULT_ISOLATED_TEST_DB_HOSTS.has("localhost")).toBe(true);
    expect(DEFAULT_ISOLATED_TEST_DB_HOSTS.has("::1")).toBe(true);

    // Non-local remote host is blocked by default even if expected host & dbName match
    const remoteNonSupabase =
      "postgresql://postgres:pass@ci-pg.internal.example:5432/chinmate_test";
    expect(
      verifyIsolatedIntegrationTestDatabase({
        TEST_POSTGRES_ALLOW_ISOLATED_DB: "true",
        TEST_POSTGRES_DATABASE_URL: remoteNonSupabase,
        TEST_POSTGRES_EXPECTED_HOST: "ci-pg.internal.example",
        TEST_POSTGRES_EXPECTED_DB_NAME: "chinmate_test",
      })
    ).toMatchObject({
      ok: false,
      reason: "TEST_DB_NON_LOCAL_HOST_FORBIDDEN",
    });

    // Allowed ONLY with explicit TEST_POSTGRES_ALLOW_REMOTE_HOST=true for non-Supabase remote test DB
    expect(
      verifyIsolatedIntegrationTestDatabase({
        TEST_POSTGRES_ALLOW_ISOLATED_DB: "true",
        TEST_POSTGRES_ALLOW_REMOTE_HOST: "true",
        TEST_POSTGRES_DATABASE_URL: remoteNonSupabase,
        TEST_POSTGRES_EXPECTED_HOST: "ci-pg.internal.example",
        TEST_POSTGRES_EXPECTED_DB_NAME: "chinmate_test",
      })
    ).toMatchObject({
      ok: true,
      reason: "VERIFIED_ISOLATED_INTEGRATION_TEST_DB",
    });

    // Supabase remains strictly forbidden EVEN when TEST_POSTGRES_ALLOW_REMOTE_HOST=true
    expect(
      verifyIsolatedIntegrationTestDatabase({
        TEST_POSTGRES_ALLOW_ISOLATED_DB: "true",
        TEST_POSTGRES_ALLOW_REMOTE_HOST: "true",
        TEST_POSTGRES_DATABASE_URL: TEST_POOLER_URL,
        TEST_POSTGRES_EXPECTED_HOST: "aws-1-ap-southeast-1.pooler.supabase.com",
        TEST_POSTGRES_EXPECTED_DB_NAME: "postgres",
      })
    ).toMatchObject({
      ok: false,
      reason: "SUPABASE_TARGET_FORBIDDEN_FOR_INTEGRATION_TEST",
    });
  });

  it("validates official guarded migration CLI arguments strictly", () => {
    expect(parseGuardedMigrationArgs(["status"])).toEqual({
      ok: true,
      action: "status",
      prismaArgs: ["migrate", "status"],
    });
    expect(parseGuardedMigrationArgs(["deploy"])).toEqual({
      ok: true,
      action: "deploy",
      prismaArgs: ["migrate", "deploy"],
    });
    expect(
      parseGuardedMigrationArgs(["resolve", "--", "--applied", "0001_init"])
    ).toEqual({
      ok: true,
      action: "resolve",
      prismaArgs: ["migrate", "resolve", "--applied", "0001_init"],
    });
    expect(
      parseGuardedMigrationArgs([
        "resolve",
        "--rolled-back",
        "0002_booking_idempotency_and_indexes",
      ])
    ).toEqual({
      ok: true,
      action: "resolve",
      prismaArgs: [
        "migrate",
        "resolve",
        "--rolled-back",
        "0002_booking_idempotency_and_indexes",
      ],
    });

    expect(parseGuardedMigrationArgs(["reset"]).ok).toBe(false);
    expect(parseGuardedMigrationArgs(["deploy", "--force"]).ok).toBe(false);
    expect(
      parseGuardedMigrationArgs(["resolve", "--applied", "bad;drop"]).ok
    ).toBe(false);
  });

  it("aligns migration target identity check with prisma/schema.prisma datasource (directUrl > url) and rejects hardcoded URLs", () => {
    // 1. Verify actual repository prisma/schema.prisma resolves to DATABASE_URL (no directUrl)
    const repoSchema = fs.readFileSync(
      path.resolve(process.cwd(), "prisma/schema.prisma"),
      "utf8"
    );
    expect(resolvePrismaMigrationDatasourceEnvVar(repoSchema)).toEqual({
      ok: true,
      reason: "RESOLVED_PRISMA_URL",
      envVarName: "DATABASE_URL",
      usesDirectUrl: false,
    });

    // 2. When directUrl is configured, Prisma Migrate uses directUrl -> guard must verify DIRECT_URL
    const withDirectUrl = `
      datasource db {
        provider  = "postgresql"
        url       = env("DATABASE_URL")
        directUrl = env("DIRECT_URL")
      }
    `;
    const resolvedDirect = resolvePrismaMigrationDatasourceEnvVar(withDirectUrl);
    expect(resolvedDirect).toEqual({
      ok: true,
      reason: "RESOLVED_PRISMA_DIRECT_URL",
      envVarName: "DIRECT_URL",
      usesDirectUrl: true,
    });

    // Even if DATABASE_URL points to test DB, mismatched DIRECT_URL (prod) must FAIL
    expect(
      verifyMigrationTargetIdentity(
        {
          MIGRATION_TARGET_ENV: "test",
          DATABASE_URL: TEST_POOLER_URL,
          DIRECT_URL: PROD_POOLER_URL,
          MIGRATION_EXPECTED_DB_HOST: "aws-1-ap-southeast-1.pooler.supabase.com",
          MIGRATION_EXPECTED_DB_NAME: "postgres",
          MIGRATION_EXPECTED_SUPABASE_PROJECT_REF: "testref1234567890",
        },
        { connectionEnvVar: resolvedDirect.envVarName }
      )
    ).toMatchObject({
      ok: false,
      connectionEnvVar: "DIRECT_URL",
      reason: "MIGRATION_SUPABASE_PROJECT_REF_MISMATCH",
    });

    // 3. Hardcoded url/directUrl or non-PostgreSQL provider must fail closed
    expect(
      resolvePrismaMigrationDatasourceEnvVar(`
        datasource db {
          provider = "postgresql"
          url      = "postgresql://user:pass@localhost:5432/db"
        }
      `)
    ).toMatchObject({
      ok: false,
      reason: "PRISMA_DATASOURCE_URL_NOT_ENV_DRIVEN",
    });
    expect(
      resolvePrismaMigrationDatasourceEnvVar(`
        datasource db {
          provider = "sqlite"
          url      = env("DATABASE_URL")
        }
      `)
    ).toMatchObject({
      ok: false,
      reason: "PRISMA_DATASOURCE_PROVIDER_NOT_POSTGRESQL",
    });
  });

  it("canonicalizes loopback, IPv6, trailing-dot, and Supabase host aliases so test DB cannot bypass primary DB isolation", () => {
    // 1. Trailing DNS dot and IPv6 bracket normalization
    expect(normalizeDatabaseHost("LocalHost.")).toBe("localhost");
    expect(normalizeDatabaseHost("[::1]")).toBe("::1");
    expect(normalizeDatabaseHost("db.prodref9876543210.supabase.co.")).toBe(
      "db.prodref9876543210.supabase.co"
    );

    // 2. All loopback aliases collapse to the exact same canonical target
    const loopbackAliases = [
      "localhost",
      "localhost.",
      "sub.localhost",
      "127.0.0.1",
      "127.0.0.2",
      "::1",
      "[::1]",
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
      "0.0.0.0",
      "::",
    ];
    for (const alias of loopbackAliases) {
      expect(isLocalLoopbackAlias(alias)).toBe(true);
      expect(canonicalizeHostForTargetComparison(alias)).toBe(
        "__local_loopback__"
      );
    }

    // 3. Primary DATABASE_URL on localhost:5432/chinmate_test MUST block 127.0.0.1, [::1], and localhost.
    const primaryLocalhost =
      "postgresql://postgres:pass@localhost:5432/chinmate_test";
    const aliasPairs: Array<{ url: string; expectedHost: string }> = [
      {
        url: "postgresql://postgres:pass@127.0.0.1:5432/chinmate_test",
        expectedHost: "127.0.0.1",
      },
      {
        url: "postgresql://postgres:pass@[::1]:5432/chinmate_test",
        expectedHost: "::1",
      },
      {
        url: "postgresql://postgres:pass@localhost.:5432/chinmate_test",
        expectedHost: "localhost",
      },
    ];
    for (const { url, expectedHost } of aliasPairs) {
      expect(
        verifyIsolatedIntegrationTestDatabase({
          DATABASE_URL: primaryLocalhost,
          TEST_POSTGRES_ALLOW_ISOLATED_DB: "true",
          TEST_POSTGRES_DATABASE_URL: url,
          TEST_POSTGRES_EXPECTED_HOST: expectedHost,
          TEST_POSTGRES_EXPECTED_DB_NAME: "chinmate_test",
        })
      ).toMatchObject({
        ok: false,
        reason: "TEST_DB_MATCHES_PRIMARY_DATABASE_IDENTITY",
      });
    }

    // 4. Different port or different DB name on loopback remains allowed
    expect(
      verifyIsolatedIntegrationTestDatabase({
        DATABASE_URL: primaryLocalhost,
        TEST_POSTGRES_ALLOW_ISOLATED_DB: "true",
        TEST_POSTGRES_DATABASE_URL:
          "postgresql://postgres:pass@127.0.0.1:55432/chinmate_test",
        TEST_POSTGRES_EXPECTED_HOST: "127.0.0.1",
        TEST_POSTGRES_EXPECTED_DB_NAME: "chinmate_test",
      })
    ).toMatchObject({
      ok: true,
      reason: "VERIFIED_ISOLATED_INTEGRATION_TEST_DB",
    });

    // 5. Trailing-dot Supabase host cannot bypass isSupabase detection
    const trailingDotSupabase =
      "postgresql://postgres:pass@db.prodref9876543210.supabase.co.:5432/chinmate_test";
    expect(parseDatabaseIdentity(trailingDotSupabase)).toEqual({
      host: "db.prodref9876543210.supabase.co",
      port: 5432,
      databaseName: "chinmate_test",
      projectRef: "prodref9876543210",
      isSupabase: true,
    });
    expect(
      verifyIsolatedIntegrationTestDatabase({
        TEST_POSTGRES_ALLOW_ISOLATED_DB: "true",
        TEST_POSTGRES_ALLOW_REMOTE_HOST: "true",
        TEST_POSTGRES_DATABASE_URL: trailingDotSupabase,
        TEST_POSTGRES_EXPECTED_HOST: "db.prodref9876543210.supabase.co",
        TEST_POSTGRES_EXPECTED_DB_NAME: "chinmate_test",
      })
    ).toMatchObject({
      ok: false,
      reason: "SUPABASE_TARGET_FORBIDDEN_FOR_INTEGRATION_TEST",
    });
  });
});
