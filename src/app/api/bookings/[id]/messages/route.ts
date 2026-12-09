import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

const msgSchema = z.object({
  content: z.string().min(1).max(1000),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Please log in first." }, { status: 401 });
  }

  const { id } = await context.params;
  const booking = await prisma.bookingRequest.findUnique({
    where: { id },
    include: { host: { select: { userId: true } } },
  });
  if (!booking) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }

  const isParticipant =
    user.role === "ADMIN" ||
    booking.travelerId === user.id ||
    booking.host.userId === user.id;
  if (!isParticipant) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const messages = await prisma.bookingMessage.findMany({
    where: { bookingId: id },
    include: { sender: { select: { preferredName: true } } },
    orderBy: { createdAt: "asc" },
  });

  return NextResponse.json({ messages });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Please log in first." }, { status: 401 });
  }

  const { id } = await context.params;
  const body = await req.json();
  const parsed = msgSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Message cannot be empty." }, { status: 400 });
  }

  const booking = await prisma.bookingRequest.findUnique({
    where: { id },
    include: { host: { select: { userId: true } } },
  });
  if (!booking) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }

  const isParticipant =
    user.role === "ADMIN" ||
    booking.travelerId === user.id ||
    booking.host.userId === user.id;
  if (!isParticipant) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const msg = await prisma.bookingMessage.create({
    data: {
      bookingId: id,
      senderId: user.id,
      senderRole: user.role,
      content: parsed.data.content.trim(),
    },
    include: { sender: { select: { preferredName: true } } },
  });

  return NextResponse.json({ message: msg }, { status: 201 });
}
