import crypto from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import {
  EnvRecord,
  isDemoAccountEmail,
  isDemoAuthEnabled,
} from "@/lib/runtime-mode";

const COOKIE_NAME = "chinmate_session";
const KNOWN_INSECURE_SECRETS = new Set([
  "chinmate-dev-session-secret-change-in-prod",
  "replace-with-a-random-32-char-secret-string",
  "changeme",
  "secret",
]);

export interface SessionPayload {
  userId: string;
  role: string;
  exp: number;
}

/**
 * Resolves and validates SESSION_SECRET strictly at runtime (never at module
 * import or build time). Enforces non-empty, non-default, >= 32 bytes (and
 * rejects trivial repeated-character values) across all environments.
 * True cryptographic randomness must be ensured by generating secrets via
 * crypto.randomBytes(32) and managing them securely per environment.
 */
export function getSessionSecret(env: EnvRecord = process.env): string {
  const raw = env.SESSION_SECRET?.trim() || "";

  if (!raw) {
    throw new Error(
      "SESSION_SECRET is not configured. Generate a secret with crypto.randomBytes(32) and configure it in environment variables."
    );
  }

  if (
    KNOWN_INSECURE_SECRETS.has(raw) ||
    Buffer.byteLength(raw, "utf8") < 32 ||
    new Set(raw).size < 8
  ) {
    throw new Error(
      "SESSION_SECRET failed minimum validation (must be non-default, at least 32 bytes, and not a trivially repeated string; generate via crypto.randomBytes(32))."
    );
  }

  return raw;
}

function sign(data: string, env: EnvRecord = process.env): string {
  const secret = getSessionSecret(env);
  return crypto.createHmac("sha256", secret).update(data).digest("base64url");
}

export function createSessionToken(
  userId: string,
  role: string,
  env: EnvRecord = process.env
): string {
  const payload: SessionPayload = {
    userId,
    role,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = sign(encoded, env);
  return `${encoded}.${sig}`;
}

export function verifySessionToken(
  token: string,
  env: EnvRecord = process.env
): SessionPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = sign(encoded, env);
  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf-8")
    ) as SessionPayload;
    if (!parsed.userId || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function setSessionCookie(userId: string, role: string) {
  const token = createSessionToken(userId, role);
  const store = await cookies();
  const useSecureCookie = process.env.NODE_ENV === "production";

  store.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: useSecureCookie,
    path: "/",
    maxAge: 7 * 24 * 60 * 60,
  });
}

export async function clearSessionCookie() {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}

export async function getCurrentUser() {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token) return null;
  const payload = verifySessionToken(token);
  if (!payload) return null;

  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: {
      id: true,
      email: true,
      preferredName: true,
      role: true,
    },
  });
  if (!user) return null;

  // Block stale demo sessions whenever demo auth is disabled (e.g. production mode)
  if (isDemoAccountEmail(user.email) && !isDemoAuthEnabled()) {
    return null;
  }

  return user;
}
