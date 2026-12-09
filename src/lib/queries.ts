import { prisma } from "@/lib/prisma";

export interface HydratedHost {
  id: string;
  displayName: string;
  hostTier: string;
  licenseVerified: boolean;
  cityId: string;
  citySlug: string;
  cityNameEn: string;
  cityNameZh: string;
  cityRegion: string;
  taglineEn: string;
  taglineZh: string;
  bioEn: string;
  bioZh: string;
  gender: string;
  languages: string[];
  specialties: string[];
  hourlyRateCny: number;
  minHours: number;
  maxHours: number;
  maxGuests: number;
  availabilitySlots: string[];
  avatarUrl: string;
  gallery: string[];
  status: string;
  verifiedIdentity: boolean;
  responseHours: number;
  avgRating: number;
  reviewCount: number;
}

function safeJsonArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export async function queryHosts(filters?: {
  citySlug?: string;
  tier?: string;
  lang?: string;
  specialty?: string;
  gender?: string;
  guests?: number;
  sort?: string;
  includeAllStatuses?: boolean;
}): Promise<HydratedHost[]> {
  const rows = await prisma.hostProfile.findMany({
    where: {
      ...(filters?.includeAllStatuses ? {} : { status: "APPROVED" }),
      ...(filters?.citySlug ? { city: { slug: filters.citySlug } } : {}),
      ...(filters?.tier && filters.tier !== "ALL"
        ? { hostTier: filters.tier }
        : {}),
      ...(filters?.gender && filters.gender !== "ANY"
        ? { gender: filters.gender }
        : {}),
      ...(filters?.guests && filters.guests > 0
        ? { maxGuests: { gte: filters.guests } }
        : {}),
    },
    include: {
      city: true,
      reviews: { select: { rating: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  let hydrated: HydratedHost[] = rows.map((row) => {
    const reviewCount = row.reviews.length;
    const avgRating =
      reviewCount > 0
        ? row.reviews.reduce((sum, r) => sum + r.rating, 0) / reviewCount
        : 0;
    return {
      id: row.id,
      displayName: row.displayName,
      hostTier: row.hostTier,
      licenseVerified: row.licenseVerified,
      cityId: row.cityId,
      citySlug: row.city.slug,
      cityNameEn: row.city.nameEn,
      cityNameZh: row.city.nameZh,
      cityRegion: row.city.region,
      taglineEn: row.taglineEn,
      taglineZh: row.taglineZh,
      bioEn: row.bioEn,
      bioZh: row.bioZh,
      gender: row.gender,
      languages: safeJsonArray(row.languagesJson),
      specialties: safeJsonArray(row.specialtiesJson),
      hourlyRateCny: row.hourlyRateCny,
      minHours: row.minHours,
      maxHours: row.maxHours,
      maxGuests: row.maxGuests,
      availabilitySlots: safeJsonArray(row.availabilitySlotsJson),
      avatarUrl: row.avatarUrl,
      gallery: safeJsonArray(row.galleryJson),
      status: row.status,
      verifiedIdentity: row.verifiedIdentity,
      responseHours: row.responseHours,
      avgRating,
      reviewCount,
    };
  });

  if (filters?.lang && filters.lang !== "ALL") {
    const targetLang = filters.lang.toLowerCase();
    hydrated = hydrated.filter((h) =>
      h.languages.some((l) => l.toLowerCase() === targetLang)
    );
  }

  if (filters?.specialty && filters.specialty !== "ALL") {
    hydrated = hydrated.filter((h) =>
      h.specialties.includes(filters.specialty!)
    );
  }

  switch (filters?.sort) {
    case "price_asc":
      hydrated.sort((a, b) => a.hourlyRateCny - b.hourlyRateCny);
      break;
    case "price_desc":
      hydrated.sort((a, b) => b.hourlyRateCny - a.hourlyRateCny);
      break;
    case "rating":
      hydrated.sort(
        (a, b) => b.avgRating - a.avgRating || b.reviewCount - a.reviewCount
      );
      break;
    default:
      hydrated.sort(
        (a, b) =>
          b.reviewCount * 10 -
          a.reviewCount * 10 +
          (a.responseHours - b.responseHours)
      );
      break;
  }

  return hydrated;
}

export async function queryCitiesWithCounts() {
  const cities = await prisma.city.findMany({
    include: {
      _count: {
        select: {
          hosts: { where: { status: "APPROVED" } },
          guides: true,
        },
      },
    },
    orderBy: { nameEn: "asc" },
  });

  return cities.map((c) => ({
    ...c,
    highlightsEn: safeJsonArray(c.highlightsEn),
    highlightsZh: safeJsonArray(c.highlightsZh),
    hostCount: c._count.hosts,
    guideCount: c._count.guides,
  }));
}
