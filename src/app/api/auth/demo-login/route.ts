import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { setSessionCookie } from "@/lib/auth";
import { isDemoAccountEmail, isDemoAuthEnabled } from "@/lib/runtime-mode";

const DEMO_ROLE_EMAILS = {
  TRAVELER: "traveler@chinmate.demo",
  HOST: "claire.sh@chinmate.demo",
  ADMIN: "admin@chinmate.demo",
} as const;

const demoLoginSchema = z.object({
  role: z.enum(["TRAVELER", "HOST", "ADMIN"]),
});

/**
 * Server-side demo authentication endpoint.
 * Strictly gated by verified demo/test environment + DB identity checks.
 * Never exposes or requires hardcoded demo passwords in client bundles.
 */
export async function POST(req: Request) {
  if (!isDemoAuthEnabled()) {
    return NextResponse.json(
      { error: "Demo authentication is disabled in this environment." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = demoLoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid demo role requested." },
      { status: 400 }
    );
  }

  try {
    const targetEmail = DEMO_ROLE_EMAILS[parsed.data.role];
    const user = await prisma.user.findUnique({
      where: { email: targetEmail },
      select: {
        id: true,
        email: true,
        preferredName: true,
        role: true,
      },
    });

    if (!user) {
      return NextResponse.json(
        { error: "Demo account not found in test database." },
        { status: 404 }
      );
    }

    if (!isDemoAccountEmail(user.email) || user.role !== parsed.data.role) {
      return NextResponse.json(
        { error: "Demo account identity mismatch." },
        { status: 403 }
      );
    }

    await setSessionCookie(user.id, user.role);
    return NextResponse.json({ user });
  } catch {
    return NextResponse.json(
      { error: "Unable to sign in with demo account right now." },
      { status: 500 }
    );
  }
}
