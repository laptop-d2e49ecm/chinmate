import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

const createInquirySchema = z.object({
  email: z.string().email(),
  topic: z.string().min(2).max(120),
  message: z.string().min(5).max(2000),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }
  const inquiries = await prisma.conciergeInquiry.findMany({
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ inquiries });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = createInquirySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please provide a valid email, topic, and message (5+ chars)." },
        { status: 400 }
      );
    }

    const inquiry = await prisma.conciergeInquiry.create({
      data: {
        email: parsed.data.email.trim().toLowerCase(),
        topic: parsed.data.topic.trim(),
        message: parsed.data.message.trim(),
        status: "OPEN",
      },
    });

    return NextResponse.json({ inquiry }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Unable to send concierge inquiry." },
      { status: 500 }
    );
  }
}
