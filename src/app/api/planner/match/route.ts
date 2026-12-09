import { NextResponse } from "next/server";
import { z } from "zod";
import { queryHosts } from "@/lib/queries";
import { generateSmartPlan } from "@/domain/planner";
import { normalizeLocale } from "@/lib/i18n";

const plannerSchema = z.object({
  citySlug: z.string().min(1),
  days: z.number().int().min(1).max(5),
  guests: z.number().int().min(1).max(8),
  budgetPerHourCny: z.number().int().min(80).max(600),
  languages: z.array(z.string()).default(["English"]),
  interests: z.array(z.string()).default([]),
  freeText: z.string().max(600).default(""),
  locale: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = plannerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please check your trip preferences.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const hosts = await queryHosts();
    const result = await generateSmartPlan(hosts, {
      ...parsed.data,
      locale: normalizeLocale(parsed.data.locale),
    });

    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "Unable to generate trip plan right now." },
      { status: 500 }
    );
  }
}
