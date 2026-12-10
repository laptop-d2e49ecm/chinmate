import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { setSessionCookie } from "@/lib/auth";
import { isDemoAccountEmail } from "@/lib/runtime-mode";

const registerSchema = z.object({
  preferredName: z.string().min(2).max(50),
  email: z.string().email(),
  password: z.string().min(8).max(100),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Name (2+ chars), valid email, and password (8+ chars) are required." },
        { status: 400 }
      );
    }

    const normalizedEmail = parsed.data.email.trim().toLowerCase();
    if (isDemoAccountEmail(normalizedEmail)) {
      return NextResponse.json(
        { error: "Reserved demo email domain cannot be registered." },
        { status: 403 }
      );
    }

    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const user = await prisma.user.create({
      data: {
        email: normalizedEmail,
        preferredName: parsed.data.preferredName.trim(),
        passwordHash,
        role: "TRAVELER",
      },
    });

    await setSessionCookie(user.id, user.role);
    return NextResponse.json(
      {
        user: {
          id: user.id,
          email: user.email,
          preferredName: user.preferredName,
          role: user.role,
        },
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to create account right now." },
      { status: 500 }
    );
  }
}
