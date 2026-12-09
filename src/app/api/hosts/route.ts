import { NextResponse } from "next/server";
import { queryHosts } from "@/lib/queries";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const citySlug = searchParams.get("city") || undefined;
  const tier = searchParams.get("tier") || undefined;
  const lang = searchParams.get("lang") || undefined;
  const specialty = searchParams.get("specialty") || undefined;
  const gender = searchParams.get("gender") || undefined;
  const guestsRaw = searchParams.get("guests");
  const guests = guestsRaw ? Number(guestsRaw) : undefined;
  const sort = searchParams.get("sort") || undefined;

  const hosts = await queryHosts({
    citySlug,
    tier,
    lang,
    specialty,
    gender,
    guests: Number.isFinite(guests) ? guests : undefined,
    sort,
  });

  return NextResponse.json({ hosts, total: hosts.length });
}
