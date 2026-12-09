import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const host = await prisma.hostProfile.findUnique({
    where: { id },
    include: {
      city: true,
      reviews: {
        include: {
          traveler: { select: { preferredName: true } },
        },
        orderBy: { createdAt: "desc" },
      },
      bookings: {
        where: { status: { in: ["SUBMITTED", "REVIEWING", "CONFIRMED", "PAID"] } },
        select: { date: true, startTime: true, durationHours: true, status: true },
      },
    },
  });

  if (!host) {
    return NextResponse.json({ error: "Host not found." }, { status: 404 });
  }

  return NextResponse.json({
    host: {
      ...host,
      languages: JSON.parse(host.languagesJson) as string[],
      specialties: JSON.parse(host.specialtiesJson) as string[],
      availabilitySlots: JSON.parse(host.availabilitySlotsJson) as string[],
      gallery: JSON.parse(host.galleryJson) as string[],
    },
  });
}
