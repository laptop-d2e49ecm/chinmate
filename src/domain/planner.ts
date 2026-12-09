export interface PlannerInput {
  citySlug: string;
  days: number;
  guests: number;
  budgetPerHourCny: number;
  languages: string[];
  interests: string[];
  freeText: string;
  locale: "en" | "zh-CN";
}

export interface HostCandidate {
  id: string;
  displayName: string;
  hostTier: string;
  citySlug: string;
  cityNameEn: string;
  cityNameZh: string;
  taglineEn: string;
  taglineZh: string;
  languages: string[];
  specialties: string[];
  hourlyRateCny: number;
  maxGuests: number;
  responseHours: number;
  avatarUrl: string;
  avgRating: number;
  reviewCount: number;
}

export interface RankedHostRecommendation {
  host: HostCandidate;
  score: number;
  reasons: string[];
}

export interface DayPlan {
  day: number;
  title: string;
  morning: string;
  afternoon: string;
  evening: string;
  suggestedHoursWithHost: number;
}

export interface PlannerResult {
  engine: "rule" | "llm";
  summary: string;
  recommendations: RankedHostRecommendation[];
  itinerary: DayPlan[];
  travelTips: string[];
}

const INTEREST_KEYWORDS: Record<string, string[]> = {
  food: ["food", "eat", "dim sum", "noodle", "spicy", "crayfish", "美食", "吃", "小吃", "湘菜", "夜市", "烤鸭"],
  history: ["history", "museum", "forbidden", "palace", "mawangdui", "han", "历史", "博物馆", "故宫", "马王堆", "岳麓书院", "人文"],
  business: ["business", "supplier", "factory", "interpret", "meeting", "商务", "口译", "翻译", "展会"],
  family: ["family", "kid", "child", "parent", "亲子", "孩子", "家庭"],
  architecture: ["architecture", "art deco", "lane", "hutong", "798", "建筑", "弄堂", "胡同", "洋房"],
  nature: ["nature", "great wall", "hike", "river", "island", "自然", "长城", "橘子洲", "岳麓山", "徒步"],
  nightlife: ["night", "bar", "market", "music", "夜生活", "夜市", "夜景", "酒吧"],
  photography: ["photo", "camera", "shoot", "摄影", "拍照"],
  "city-walk": ["walk", "local", "coffee", "alley", "漫步", "城市", "咖啡"],
};

export function extractInterestsFromText(text: string): string[] {
  const lower = text.toLowerCase();
  const detected: string[] = [];
  for (const [tag, keywords] of Object.entries(INTEREST_KEYWORDS)) {
    if (keywords.some((kw) => lower.includes(kw))) {
      detected.push(tag);
    }
  }
  return detected;
}

export function rankHostsForTrip(
  candidates: HostCandidate[],
  input: PlannerInput
): RankedHostRecommendation[] {
  const combinedInterests = Array.from(
    new Set([...input.interests, ...extractInterestsFromText(input.freeText)])
  );
  const prefersCulturalCompanion =
    combinedInterests.includes("history") || combinedInterests.includes("architecture");
  const isZh = input.locale === "zh-CN";

  const scored = candidates.map((host) => {
    let score = 20;
    const reasons: string[] = [];

    if (host.citySlug === input.citySlug) {
      score += 30;
      reasons.push(
        isZh
          ? `常驻${host.cityNameZh}，熟悉本地片区与交通`
          : `Based in ${host.cityNameEn} with deep local knowledge`
      );
    }

    const isCultural =
      host.hostTier === "CULTURAL_COMPANION" || host.hostTier === "LICENSED_GUIDE";
    if (prefersCulturalCompanion && isCultural) {
      score += 10;
      reasons.push(
        isZh
          ? "深度人文同行者，擅长历史街区故事分享、博物馆陪行与官方导览预约协助"
          : "Cultural Companion—ideal for historic walks, cultural context, and official museum audio-guide setup"
      );
    }

    const matchedLangs = input.languages.filter((lang) =>
      host.languages.some((hl) => hl.toLowerCase() === lang.toLowerCase())
    );
    if (matchedLangs.length > 0) {
      score += Math.min(16, matchedLangs.length * 10);
      reasons.push(
        isZh
          ? `支持沟通语言：${matchedLangs.join("、")}`
          : `Fluent in requested language(s): ${matchedLangs.join(", ")}`
      );
    }

    const matchedInterests = combinedInterests.filter((tag) =>
      host.specialties.includes(tag)
    );
    if (matchedInterests.length > 0) {
      score += Math.min(20, matchedInterests.length * 8);
      reasons.push(
        isZh
          ? `专长高度匹配：${matchedInterests.join(" / ")}`
          : `Strong specialty fit: ${matchedInterests.join(", ")}`
      );
    }

    if (host.hourlyRateCny <= input.budgetPerHourCny) {
      score += 8;
      reasons.push(
        isZh
          ? `时薪 ¥${host.hourlyRateCny}/小时，符合预算（定金仅需 30%）`
          : `¥${host.hourlyRateCny}/hr within budget (30% deposit to lock)`
      );
    }

    if (host.maxGuests >= input.guests) {
      score += 5;
    } else {
      score -= 18;
      reasons.push(
        isZh
          ? `注意：该向导单次最多接待 ${host.maxGuests} 人`
          : `Note: hosts up to ${host.maxGuests} guests per booking`
      );
    }

    if (host.reviewCount > 0 && host.avgRating >= 4.8) {
      score += 5;
    }

    return {
      host,
      score: Math.max(0, Math.min(99, score)),
      reasons: reasons.slice(0, 3),
    };
  });

  return scored.sort((a, b) => b.score - a.score).slice(0, 3);
}

const CITY_DAY_TEMPLATES: Record<
  string,
  { en: Omit<DayPlan, "day">[]; zh: Omit<DayPlan, "day">[] }
> = {
  shanghai: {
    en: [
      {
        title: "Art Deco Lanes, Coffee & Bund Ferry",
        morning: "Former French Concession walk (Wukang & Anfu Rd) + local breakfast",
        afternoon: "Jing'an lane-house heritage & indie coffee with your Local Companion",
        evening: "2 RMB Huangpu ferry crossing + Bund sunset illumination & shengjianbao",
        suggestedHoursWithHost: 4,
      },
      {
        title: "Old Town Heritage & Modern Design",
        morning: "Old Town lanes & Shanghai Museum visit (Cultural Companion assists with official audio-guide & booking)",
        afternoon: "West Bund art galleries or Suzhou Creek creative parks",
        evening: "Zero-kickback family-run Shanghainese dinner & jazz bar",
        suggestedHoursWithHost: 4,
      },
    ],
    zh: [
      {
        title: "法租界老弄堂、社区咖啡与 2 元轮渡",
        morning: "武康路与安福路清晨漫步 + 地道本帮早点",
        afternoon: "与城市生活玩家探访静安石库门建筑与社区独立咖啡",
        evening: "2 元黄浦江轮渡看日落 + 外滩亮灯与现煎生煎包",
        suggestedHoursWithHost: 4,
      },
      {
        title: "老城文脉与当代艺术街区",
        morning: "老城厢街区漫步与上海博物馆陪行（同行者协助预约门票与租用官方讲解器）",
        afternoon: "西岸美术馆大道或苏州河创意园区慢游",
        evening: "零回扣本地老字号本帮菜与爵士清吧",
        suggestedHoursWithHost: 4,
      },
    ],
  },
  beijing: {
    en: [
      {
        title: "Imperial Axis Context & Drum Tower Hutongs",
        morning: "Forbidden City visit with a Cultural Companion (ticket booking prep + official audio-guide & palace history context)",
        afternoon: "Jingshan panoramic hill & quiet Gulou hutong teahouse",
        evening: "Authentic wood-fired Peking duck dinner (paid directly at menu price)",
        suggestedHoursWithHost: 5,
      },
      {
        title: "Mutianyu Great Wall Smooth Day Escape",
        morning: "Early transit to Mutianyu Great Wall + scenic cable car",
        afternoon: "Relaxed ridge hike & fun toboggan ride down",
        evening: "Hutong craft beer or traditional Beijing hotpot",
        suggestedHoursWithHost: 6,
      },
    ],
    zh: [
      {
        title: "中轴线人文陪行与鼓楼胡同品茶",
        morning: "与深度人文同行者游览故宫（协助 7 天实名预约与官方语音导览，畅聊明清历史故事）",
        afternoon: "登景山俯瞰紫禁城全景 + 鼓楼静谧胡同茶馆小憩",
        evening: "本地人常去的果木烤鸭晚餐（现场按菜单原价自付）",
        suggestedHoursWithHost: 5,
      },
      {
        title: "慕田峪长城错峰顺畅一日行",
        morning: "清晨出发直达慕田峪长城，乘缆车登城避开旅行团高峰",
        afternoon: "精华段徒步拍照 + 趣味滑道下山",
        evening: "老北京铜锅涮肉或胡同精酿微醺",
        suggestedHoursWithHost: 6,
      },
    ],
  },
  changsha: {
    en: [
      {
        title: "2,100-Year Han Treasures & Sleepless Night Markets",
        morning: "Hunan Museum Mawangdui visit with a Cultural Companion (booking & official audio-guide setup)",
        afternoon: "Yuelu Mountain bamboo paths & historic academy neighborhood walk",
        evening: "Xiang River sunset at Orange Isle + tailored-spice night market walk",
        suggestedHoursWithHost: 4,
      },
      {
        title: "Riverside Coffee, Vintage Alleys & Hunan Flavor",
        morning: "Relaxed local rice-noodle breakfast + Chaozong historic alley walk",
        afternoon: "Changsha indie tea & coffee culture with your City Life Host",
        evening: "Authentic neighborhood Hunan stir-fry & night skyline stroll",
        suggestedHoursWithHost: 4,
      },
    ],
    zh: [
      {
        title: "马王堆千年文明与长沙不夜美食街",
        morning: "与深度人文同行者陪行湖南省博物院（协助提前预约与官方讲解器租用，分享楚汉人文背景）",
        afternoon: "岳麓山周边书院文脉漫步与爱晚亭观景",
        evening: "橘子洲头湘江日落 + 城市生活玩家带你按辣度定制地道夜市美食",
        suggestedHoursWithHost: 4,
      },
      {
        title: "老街米粉、潮宗街咖啡与湘江夜色",
        morning: "嗦一碗地道长沙早粉 + 漫步历史老巷潮宗街",
        afternoon: "打卡本土新式茶饮与社区独立咖啡馆",
        evening: "避开网红排队坑的社区老牌湘菜馆晚餐",
        suggestedHoursWithHost: 4,
      },
    ],
  },
};

function buildItinerary(input: PlannerInput): DayPlan[] {
  const clampedDays = Math.max(1, Math.min(5, input.days));
  const isZh = input.locale === "zh-CN";
  const cityTpl = CITY_DAY_TEMPLATES[input.citySlug] || CITY_DAY_TEMPLATES.shanghai;
  const list = isZh ? cityTpl.zh : cityTpl.en;
  const days: DayPlan[] = [];
  for (let i = 0; i < clampedDays; i++) {
    days.push({ day: i + 1, ...list[i % list.length] });
  }
  return days;
}

export async function generateSmartPlan(
  candidates: HostCandidate[],
  input: PlannerInput
): Promise<PlannerResult> {
  const recommendations = rankHostsForTrip(candidates, input);
  const itinerary = buildItinerary(input);
  const isZh = input.locale === "zh-CN";

  const travelTips = isZh
    ? [
        "0 元提交预约请求 → 本地 Host 接单后仅付 30% 定金锁档（解锁双语打车卡与站内聊天），行前 24h 将 70% 尾款付至平台担保托管。",
        "喜欢历史街区与博物馆文化背景请优先选「深度人文同行者」（景区内协助租官方讲解器/官方讲解）；美食探店与夜市漫步选「城市生活玩家」。",
        "玩完后 24 小时无异议平台才放款给本地 Host；如遇严重体验不符可发起争议冻结托管款，极简 72 小时前取消可 100% 全退定金。",
      ]
    : [
        "0 upfront charge to inquire -> pay 30% deposit after Host confirms (unlocks bilingual Taxi Card & chat), then 70% balance into Platform Escrow 24h before start.",
        "Pick a Cultural Companion for historic neighborhood walks & museum visits (they help arrange official museum audio guides), or a City Life Host for food alleys & daily life.",
        "Platform Escrow releases funds to your Host only after your outing—if anything goes seriously wrong, freeze escrow via Dispute within 24h.",
      ];

  const topHost = recommendations[0]?.host;
  const summary = isZh
    ? `已为你匹配 ${recommendations.length} 位严选本地同行者${
        topHost ? `（首选推荐 ${topHost.displayName}，匹配度 ${recommendations[0].score}%）` : ""
      }，并生成 ${itinerary.length} 天轻松不赶路的本地体验草案。`
    : `Matched ${recommendations.length} vetted Local Hosts${
        topHost ? ` (top pick: ${topHost.displayName} at ${recommendations[0].score}% fit)` : ""
      } with a relaxed ${itinerary.length}-day itinerary.`;

  return { engine: "rule", summary, recommendations, itinerary, travelTips };
}
