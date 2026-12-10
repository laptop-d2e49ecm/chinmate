export const LOCALES = ["en", "zh-CN"] as const;
export type Locale = (typeof LOCALES)[number];

export function normalizeLocale(input?: string): Locale {
  return input === "zh-CN" ? "zh-CN" : "en";
}

export type HostStyleTier = "CULTURAL_COMPANION" | "CITY_HOST";

export function normalizeHostTier(tier?: string | null): HostStyleTier {
  if (tier === "CULTURAL_COMPANION" || tier === "LICENSED_GUIDE") {
    return "CULTURAL_COMPANION";
  }
  return "CITY_HOST";
}

export const HOST_TIER_LABELS: Record<
  string,
  { en: string; "zh-CN": string; badgeTone: string; descEn: string; descZh: string }
> = {
  CULTURAL_COMPANION: {
    en: "Cultural Companion",
    "zh-CN": "深度人文同行者",
    badgeTone: "bg-indigo-50 text-indigo-800 border-indigo-200",
    descEn:
      "Manually vetted local storyteller for historic neighborhood walks, architecture context, museum accompaniment, and official audio-guide setup.",
    descZh:
      "擅长历史街区 City Walk、建筑人文故事与博物馆陪行（景区内协助租用官方讲解器或预约官方讲解，严守合规边界）。",
  },
  CITY_HOST: {
    en: "City Life Host",
    "zh-CN": "城市生活玩家",
    badgeTone: "bg-amber-50 text-amber-900 border-amber-200",
    descEn:
      "Manually interviewed local friend for authentic eateries, night markets, hidden alleys, translation, and cashless transit help.",
    descZh:
      "经平台实名面试的本地朋友，擅长地道寻味、老巷夜市、商务随行翻译与无现金生活协助。",
  },
  // Backwards-compatible aliases for legacy DB values
  LICENSED_GUIDE: {
    en: "Cultural Companion",
    "zh-CN": "深度人文同行者",
    badgeTone: "bg-indigo-50 text-indigo-800 border-indigo-200",
    descEn:
      "Manually vetted local storyteller for historic neighborhood walks, architecture context, museum accompaniment, and official audio-guide setup.",
    descZh:
      "擅长历史街区 City Walk、建筑人文故事与博物馆陪行（景区内协助租用官方讲解器或预约官方讲解，严守合规边界）。",
  },
  LOCAL_COMPANION: {
    en: "City Life Host",
    "zh-CN": "城市生活玩家",
    badgeTone: "bg-amber-50 text-amber-900 border-amber-200",
    descEn:
      "Manually interviewed local friend for authentic eateries, night markets, hidden alleys, translation, and cashless transit help.",
    descZh:
      "经平台实名面试的本地朋友，擅长地道寻味、老巷夜市、商务随行翻译与无现金生活协助。",
  },
};

export const SPECIALTY_LABELS: Record<string, { en: string; "zh-CN": string }> = {
  food: { en: "Food & Night Markets", "zh-CN": "地道美食" },
  history: { en: "History & Museums", "zh-CN": "历史与博物馆" },
  "city-walk": { en: "City Walks", "zh-CN": "城市漫步" },
  culture: { en: "Local Culture", "zh-CN": "人文民俗" },
  architecture: { en: "Architecture", "zh-CN": "建筑美学" },
  business: { en: "Business & Interpretation", "zh-CN": "商务口译" },
  family: { en: "Family-Friendly", "zh-CN": "亲子出行" },
  "first-visit": { en: "First-Time China", "zh-CN": "首次来华" },
  photography: { en: "Photography", "zh-CN": "纪实摄影" },
  nature: { en: "Nature & Trails", "zh-CN": "自然与徒步" },
  nightlife: { en: "Nightlife", "zh-CN": "夜色生活" },
};

export const STATUS_LABELS: Record<
  string,
  { en: string; "zh-CN": string; tone: string }
> = {
  SUBMITTED: {
    en: "Pending Host Acceptance",
    "zh-CN": "待向导确认档期",
    tone: "bg-blue-50 text-blue-700 border-blue-200",
  },
  CONFIRMED: {
    en: "Confirmed · Pay 30% Deposit",
    "zh-CN": "向导已接单 · 待付 30% 定金",
    tone: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  DEPOSIT_PAID: {
    en: "30% Deposit Locked · Taxi Card Ready",
    "zh-CN": "30% 定金已锁档 · 打车卡已解锁",
    tone: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  BALANCE_PAID: {
    en: "100% Held in Platform Escrow",
    "zh-CN": "尾款已付 · 平台担保托管中",
    tone: "bg-teal-50 text-teal-800 border-teal-200",
  },
  DISPUTED: {
    en: "Dispute Open · Escrow Frozen",
    "zh-CN": "争议审理中 · 托管款已冻结",
    tone: "bg-rose-50 text-rose-700 border-rose-200",
  },
  DISPUTE_RESOLVED: {
    en: "Dispute Resolved (Not Auto-Completed)",
    "zh-CN": "争议已裁决（不自动等同履约完成）",
    tone: "bg-amber-50 text-amber-800 border-amber-200",
  },
  COMPLETED: {
    en: "Fulfillment Completed",
    "zh-CN": "服务履约完成",
    tone: "bg-slate-100 text-slate-700 border-slate-200",
  },
  CANCELLED: {
    en: "Cancelled",
    "zh-CN": "已取消",
    tone: "bg-zinc-100 text-zinc-600 border-zinc-200",
  },
  REFUNDED: {
    en: "Legacy Refunded (Read-Only)",
    "zh-CN": "历史已退款终态（只读兼容）",
    tone: "bg-purple-50 text-purple-700 border-purple-200",
  },
};

export const ESCROW_LABELS: Record<string, { en: string; "zh-CN": string }> = {
  NONE: { en: "No funds recorded (0 upfront)", "zh-CN": "暂未收款（0 元意向单）" },
  DEPOSIT_HELD: {
    en: "Simulated 30% Deposit Held",
    "zh-CN": "30% 模拟定金托管中（非真实收款）",
  },
  FULL_HELD: {
    en: "Simulated 100% Held in Escrow",
    "zh-CN": "100% 模拟全款托管中（非真实收款）",
  },
  DISPUTED_FROZEN: {
    en: "Simulated Escrow Frozen Pending Review",
    "zh-CN": "模拟托管款已冻结，等待管理员裁决",
  },
  PENDING_SETTLEMENT: {
    en: "Pending Independent Settlement Confirmation (Simulated)",
    "zh-CN": "待管理员独立结算确认（模拟台账，尚未释放）",
  },
  PARTIALLY_REFUNDED_PENDING_SETTLEMENT: {
    en: "Simulated Partial Refund Recorded · Remainder Pending Settlement",
    "zh-CN": "已记录部分模拟退款 · 剩余款项待独立结算确认",
  },
  RELEASED_TO_HOST: {
    en: "Simulated Settlement Released to Host (Not Real Bank Transfer)",
    "zh-CN": "已记录模拟结算释放（非现实银行到账）",
  },
  REFUNDED: {
    en: "Simulated Full Refund Recorded (Not Real Bank Transfer)",
    "zh-CN": "已记录全额模拟退款（非现实银行到账）",
  },
};

export const DISPUTE_OUTCOME_LABELS: Record<
  string,
  { en: string; "zh-CN": string }
> = {
  NONE: { en: "No Dispute", "zh-CN": "无争议" },
  PENDING: { en: "Dispute Pending Review", "zh-CN": "争议审理中" },
  REJECTED_0_PERCENT: {
    en: "0% Refund · Dispute Rejected",
    "zh-CN": "0% 退款 · 争议驳回",
  },
  PARTIAL_REFUND: {
    en: "Partial Simulated Refund (1%–99%)",
    "zh-CN": "部分模拟退款（1%–99%）",
  },
  FULL_REFUND: {
    en: "100% Full Simulated Refund",
    "zh-CN": "100% 全额模拟退款",
  },
};

export const CANCEL_REQUEST_LABELS: Record<
  string,
  { en: string; "zh-CN": string }
> = {
  NONE: { en: "No Host Cancel Request", "zh-CN": "无向导取消申请" },
  PENDING: {
    en: "Host Cancel Request Pending Admin Review",
    "zh-CN": "向导已提交取消申请 · 待管理员审核",
  },
  APPROVED: {
    en: "Host Cancel Request Approved",
    "zh-CN": "向导取消申请已批准",
  },
  REJECTED: {
    en: "Host Cancel Request Rejected",
    "zh-CN": "向导取消申请已驳回",
  },
  SUPERSEDED: {
    en: "Host Cancel Request Superseded by Traveler Cancellation",
    "zh-CN": "向导取消申请已因游客取消自动关闭",
  },
};

export const DICT = {
  en: {
    brand: "ChinMate",
    brandTag: "A local's knowledge, a buddy's warmth",
    nav: {
      hosts: "Explore Hosts",
      planner: "AI Trip Planner",
      guides: "China Guides",
      howItWorks: "How It Works",
      bookings: "My Bookings",
      hostDashboard: "Host Workspace",
      admin: "Admin Console",
      login: "Log in",
      logout: "Log out",
    },
    hero: {
      badge: "CURATED LAUNCH CITIES: SHANGHAI · BEIJING · CHANGSHA",
      titleLine1: "Explore China",
      titleLine2: "with a vetted local Host",
      subtitle:
        "Connect with vetted Cultural Companions and City Life Hosts for private 1-on-1 city walks, authentic food, and translation. Zero upfront fee to inquire, 30% deposit to lock, and 100% platform escrow protection.",
      allCities: "All 3 launch cities",
      datePlaceholder: "Date (optional)",
      findHost: "Find a Host",
      aiCta: "Not sure who to pick? Try AI Trip & Host Matcher",
    },
    sections: {
      featuredHosts: "Meet your vetted local Hosts",
      featuredHostsSub:
        "Cultural Companions & City Life Hosts · Information-matching only, zero shopping kickbacks.",
      viewAllHosts: "Browse all Hosts",
      useCasesEyebrow: "YOUR VISIT, YOUR WAY",
      useCasesTitle: "Personal local companionship shaped around your trip",
      howEyebrow: "HOW BOOKING & ESCROW WORK",
      howTitle: "0 upfront to inquire, 30% deposit to lock, escrow-protected payout",
      citiesEyebrow: "3 LAUNCH CITIES",
      citiesTitle: "Shanghai, Beijing & Changsha — Local Hosts + Playbooks",
      trustEyebrow: "PLATFORM ESCROW & TRANSPARENCY",
      trustTitle: "Built to protect both travelers and local Hosts",
    },
    footer: {
      disclaimer:
        "ChinMate is an independent information-matching platform connecting travelers with vetted Local Hosts and Cultural Companions—not a travel agency. We do not organize group tours or book flights/hotels. Online fees cover Host companionship time only; tickets, meals, and transit are paid directly at actual local cost with zero kickbacks.",
      settledNote: "Display prices convert dynamically; final settlement is anchored transparently in CNY.",
      safety: "Safety & Escrow",
      refund: "72h Cancellation & Refunds",
      howItWorks: "How It Works",
      terms: "Terms of Service",
      privacy: "Privacy Policy (GDPR)",
    },
  },
  "zh-CN": {
    brand: "ChinMate · 同行中国",
    brandTag: "本地人的见识，老朋友的温度",
    nav: {
      hosts: "探索同行者",
      planner: "AI 智能规划",
      guides: "入境攻略",
      howItWorks: "预约与担保",
      bookings: "我的预约",
      hostDashboard: "Host 工作台",
      admin: "运营后台",
      login: "登录 / 切换身份",
      logout: "退出登录",
    },
    hero: {
      badge: "首批精选 3 城：上海 · 北京 · 长沙 ｜ 平台担保托管",
      titleLine1: "和靠谱本地朋友",
      titleLine2: "真正看懂中国",
      subtitle:
        "严选「深度人文同行者」与「城市生活玩家」，1 对 1 私人城市漫步、地道寻味与随行翻译，全程零购物回扣、费用彻底分离。0 元提交请求 → 30% 定金锁档拿双语打车卡 → 尾款进平台担保托管，玩完满意再结算。",
      allCities: "全部 3 座精选城市",
      datePlaceholder: "出行日期（选填）",
      findHost: "寻找本地 Host",
      aiCta: "不知道怎么选？试试 AI 智能同行者匹配与行程规划",
    },
    sections: {
      featuredHosts: "认识严选本地同行者（两种风格 · 零回扣）",
      featuredHostsSub: "聚焦上海、北京、长沙，仅做信息撮合与本地陪同，门票餐费现场原价自付。",
      viewAllHosts: "查看全部本地 Host",
      useCasesEyebrow: "按你的节奏出行",
      useCasesTitle: "深度人文同行与城市生活体验各有所长",
      howEyebrow: "定金锁档 + 平台担保托管",
      howTitle: "既降低游客首单压力，又保护本地 Host 不白跑",
      citiesEyebrow: "首批聚焦 3 城",
      citiesTitle: "上海、北京、长沙一站式本地 Host 与出行攻略",
      trustEyebrow: "担保托管与极简退改",
      trustTitle: "钱先托管在平台，玩完无异议才打款给本地 Host",
    },
    footer: {
      disclaimer:
        "ChinMate（同行中国）仅提供信息撮合与本地生活/文化陪同对接服务，并非旅行社，不组团、不代订机票酒店、不提供持证导游服务；线上仅收本地 Host 时间费，门票餐费与交通现场按原价自付，严禁购物回扣。",
      settledNote: "前端支持 8 种货币实时参考换算，底层定金、尾款与退款统一以人民币（CNY）精准核算。",
      safety: "安全与担保托管机制",
      refund: "极简 72h 两档退改规则",
      howItWorks: "完整预约流程",
      terms: "服务条款 (Terms)",
      privacy: "隐私政策 (GDPR)",
    },
  },
} as const;
