import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const forceReset = process.argv.includes("--force");
  const existingCities = await prisma.city.count();

  if (existingCities > 0 && !forceReset) {
    console.log(
      `Database already seeded (${existingCities} cities found). Skipping seed (pass --force to reset).`
    );
    return;
  }

  console.log("Seeding ChinMate v1.2 (3 launch cities: Shanghai, Beijing, Changsha)...");

  await prisma.bookingMessage.deleteMany();
  await prisma.review.deleteMany();
  await prisma.bookingRequest.deleteMany();
  await prisma.conciergeInquiry.deleteMany();
  await prisma.travelGuide.deleteMany();
  await prisma.hostProfile.deleteMany();
  await prisma.city.deleteMany();
  await prisma.user.deleteMany();

  const demoPasswordHash = await bcrypt.hash("demo1234", 10);

  // 1. Demo Traveler + Admin
  const travelerDemo = await prisma.user.create({
    data: {
      email: "traveler@chinmate.demo",
      passwordHash: demoPasswordHash,
      preferredName: "Alex Rivera",
      role: "TRAVELER",
    },
  });

  const traveler2 = await prisma.user.create({
    data: {
      email: "sophie@chinmate.demo",
      passwordHash: demoPasswordHash,
      preferredName: "Sophie Laurent",
      role: "TRAVELER",
    },
  });

  await prisma.user.create({
    data: {
      email: "admin@chinmate.demo",
      passwordHash: demoPasswordHash,
      preferredName: "Spencer (Admin)",
      role: "ADMIN",
    },
  });

  // 2. 3 Curated Launch Cities (Shanghai, Beijing, Changsha)
  const citiesData = [
    {
      slug: "shanghai",
      region: "East China",
      nameEn: "Shanghai",
      nameZh: "上海",
      summaryEn:
        "Art Deco lane houses, specialty coffee alleys, Bund skyline ferry rides, and late-night soup dumplings.",
      summaryZh:
        "梧桐树下的石库门弄堂、精品咖啡街区、外滩轮渡江景与深夜现煎生煎小笼。",
      highlightsEn: JSON.stringify([
        "Former French Concession hidden lane walks",
        "Zero-kickback local dim sum & breakfast stalls",
        "Bund skyline & modern design district",
      ]),
      highlightsZh: JSON.stringify([
        "法租界老弄堂与洋房建筑漫步",
        "零回扣地道早点与本帮小馆寻味",
        "外滩天际线与当代设计街区",
      ]),
      heroImage: "/images/cities/shanghai.svg",
      featured: true,
    },
    {
      slug: "beijing",
      region: "North China",
      nameEn: "Beijing",
      nameZh: "北京",
      summaryEn:
        "Imperial Forbidden City narratives, quiet hutong teahouses, Mutianyu Great Wall escapes, and contemporary art.",
      summaryZh:
        "故宫深度合规讲解、静谧胡同茶馆、慕田峪长城错峰出行与当代艺术街区。",
      highlightsEn: JSON.stringify([
        "PRC-Licensed Tour Guides for Forbidden City & museums",
        "Quiet Drum Tower hutong tea & Peking duck evening",
        "Smooth Mutianyu Great Wall transit planning",
      ]),
      highlightsZh: JSON.stringify([
        "国家持证导游合规深度讲解故宫与博物馆",
        "老北京鼓楼胡同品茶与地道烤鸭夜宴",
        "慕田峪长城错峰顺畅出行规划",
      ]),
      heroImage: "/images/cities/beijing.svg",
      featured: true,
    },
    {
      slug: "changsha",
      region: "Central China",
      nameEn: "Changsha",
      nameZh: "长沙",
      summaryEn:
        "China's sleepless culinary capital—Xiang River sunsets, Yuelu Academy history, stinky tofu alleys, and craft milk tea.",
      summaryZh:
        "中国最具烟火气的不夜美食之都——橘子洲头日落、岳麓书院文脉、地道湘菜夜市与新式茶饮。",
      highlightsEn: JSON.stringify([
        "Hunan Museum Mawangdui Han Dynasty stories",
        "Authentic night-market food walk beyond tourist traps",
        "Orange Isle & Yuelu Mountain golden-hour trails",
      ]),
      highlightsZh: JSON.stringify([
        "湖南省博物院马王堆汉墓深度解读",
        "避开游客坑的坡子街与老社区地道湘菜夜市",
        "橘子洲头与岳麓山爱晚亭黄昏漫步",
      ]),
      heroImage: "/images/cities/changsha.svg",
      featured: true,
    },
  ];

  const cityMap: Record<string, string> = {};
  for (const c of citiesData) {
    const created = await prisma.city.create({ data: c });
    cityMap[c.slug] = created.id;
  }

  // 3. 9 Vetted Bilingual Hosts (3 per city, mixing LICENSED_GUIDE & LOCAL_COMPANION)
  const hostsSeed = [
    // SHANGHAI
    {
      email: "claire.sh@chinmate.demo",
      citySlug: "shanghai",
      displayName: "Claire Lin",
      hostTier: "LOCAL_COMPANION",
      licenseVerified: false,
      taglineEn: "Urban designer & hidden Shanghai Art Deco lane storyteller",
      taglineZh: "城市设计师与上海老弄堂建筑漫步向导",
      bioEn:
        "Born and raised in Jing'an, I worked in urban design for 6 years. I love turning an afternoon stroll into a mix of 1930s Art Deco lanes, family-run noodle shops, and authentic everyday Shanghai—100% private and zero shopping stops.",
      bioZh:
        "土生土长的静安人，曾从事城市设计 6 年。喜欢把午后漫步变成老洋房建筑、社区老面馆与当代上海日常的深度体验，全程纯玩零购物回扣。",
      gender: "WOMAN",
      languages: ["English", "Mandarin", "Shanghainese"],
      specialties: ["architecture", "food", "city-walk", "photography"],
      hourlyRateCny: 160,
      minHours: 3,
      maxHours: 8,
      maxGuests: 4,
      slots: ["09:00", "13:30", "17:00"],
      avatarUrl: "/images/hosts/host-1.svg",
      responseHours: 4,
    },
    {
      email: "daniel.sh@chinmate.demo",
      citySlug: "shanghai",
      displayName: "Daniel Zhou",
      hostTier: "LICENSED_GUIDE",
      licenseVerified: true,
      taglineEn: "PRC-Licensed Tour Guide for Yu Garden, Shanghai Museum & Bund history",
      taglineZh: "国家持证导游 · 豫园、上海博物馆与外滩近代史深度讲解",
      bioEn:
        "Certified PRC Tour Guide with 8 years of bilingual storytelling experience. Ideal if you want legally compliant inside-monument commentary at Yu Garden, Shanghai Museum, or Zhujiajiao water town alongside smooth local logistics.",
      bioZh:
        "持有国家导游资格证 8 年，擅长在上海博物馆、豫园及外滩历史建筑群内提供合法合规的深度英文讲解，并协助搞定交通与预约。",
      gender: "MAN",
      languages: ["English", "Mandarin", "Japanese"],
      specialties: ["history", "culture", "architecture", "first-visit"],
      hourlyRateCny: 195,
      minHours: 3,
      maxHours: 8,
      maxGuests: 5,
      slots: ["09:00", "13:00", "16:30"],
      avatarUrl: "/images/hosts/host-2.svg",
      responseHours: 3,
    },
    {
      email: "leo.sh@chinmate.demo",
      citySlug: "shanghai",
      displayName: "Leo Zhang",
      hostTier: "LOCAL_COMPANION",
      licenseVerified: false,
      taglineEn: "Bilingual business interpreter & Shanghai coffee/nightlife buddy",
      taglineZh: "双语商务陪同口译与上海精品咖啡/夜生活搭子",
      bioEn:
        "Former global product manager who helps international founders navigate factory/supplier meetings by day and discovers hidden jazz bars & late-night wontons by night.",
      bioZh:
        "前跨境产品经理，白天协助海外访客商务拜访与展会口译，晚上带你解锁社区独立咖啡、爵士清吧与深夜小馄饨。",
      gender: "MAN",
      languages: ["English", "Mandarin"],
      specialties: ["business", "nightlife", "food", "first-visit"],
      hourlyRateCny: 180,
      minHours: 3,
      maxHours: 8,
      maxGuests: 4,
      slots: ["09:30", "14:00", "18:30"],
      avatarUrl: "/images/hosts/host-4.svg",
      responseHours: 4,
    },

    // BEIJING
    {
      email: "grace.bj@chinmate.demo",
      citySlug: "beijing",
      displayName: "Grace Liu",
      hostTier: "LICENSED_GUIDE",
      licenseVerified: true,
      taglineEn: "PRC-Licensed Tour Guide · Forbidden City, Temple of Heaven & Great Wall",
      taglineZh: "国家持证导游 · 故宫、天坛与慕田峪长城深度合规讲解",
      bioEn:
        "Licensed Beijing historian who brings Ming and Qing palace stories to life without textbook boredom. I help navigate 7-day real-name ticket bookings and design relaxed, crowd-beating routes for families and first-timers.",
      bioZh:
        "北京国家持证导游，擅长把明清皇城故事讲得生动有趣，协助提前规划故宫 7 天实名预约与错峰路线，非常适合首次来华与亲子家庭。",
      gender: "WOMAN",
      languages: ["English", "Mandarin", "French"],
      specialties: ["history", "culture", "family", "first-visit"],
      hourlyRateCny: 200,
      minHours: 4,
      maxHours: 8,
      maxGuests: 5,
      slots: ["08:30", "13:30"],
      avatarUrl: "/images/hosts/host-5.svg",
      responseHours: 4,
    },
    {
      email: "david.bj@chinmate.demo",
      citySlug: "beijing",
      displayName: "David Zhao",
      hostTier: "LOCAL_COMPANION",
      licenseVerified: false,
      taglineEn: "Hutong courtyard host, Great Wall hiker & Peking duck connoisseur",
      taglineZh: "老北京胡同文化、长城徒步与地道京味美食陪伴者",
      bioEn:
        "Longtime Drum Tower resident and outdoor hiker. Skip crowded bus tours—we'll explore quiet hutong teahouses, craft breweries, and authentic roast duck spots at your own pace.",
      bioZh:
        "住在鼓楼胡同里的徒步发烧友，带你避开跟团大巴，慢悠悠逛老胡同茶馆、胡同精酿和本地人常去的挂炉烤鸭店。",
      gender: "MAN",
      languages: ["English", "Mandarin"],
      specialties: ["food", "city-walk", "nature", "photography"],
      hourlyRateCny: 165,
      minHours: 3,
      maxHours: 8,
      maxGuests: 4,
      slots: ["09:00", "13:30", "17:30"],
      avatarUrl: "/images/hosts/host-6.svg",
      responseHours: 5,
    },
    {
      email: "nina.bj@chinmate.demo",
      citySlug: "beijing",
      displayName: "Nina Wu",
      hostTier: "LOCAL_COMPANION",
      licenseVerified: false,
      taglineEn: "Contemporary 798 art walker & bilingual Beijing lifestyle companion",
      taglineZh: "798 当代艺术街区与北京文艺生活方式向导",
      bioEn:
        "Curator and photographer who introduces international visitors to Beijing's modern creative scene, indie bookstores, and cozy neighborhood dumplings.",
      bioZh:
        "策展人兼摄影师，带你发现北京古典皇城之外的当代艺术区、独立书店与社区手工饺子馆。",
      gender: "WOMAN",
      languages: ["English", "Mandarin", "German"],
      specialties: ["architecture", "photography", "culture", "city-walk"],
      hourlyRateCny: 170,
      minHours: 3,
      maxHours: 7,
      maxGuests: 4,
      slots: ["10:00", "14:00", "17:30"],
      avatarUrl: "/images/hosts/host-9.svg",
      responseHours: 4,
    },

    // CHANGSHA
    {
      email: "maya.cs@chinmate.demo",
      citySlug: "changsha",
      displayName: "Maya Tang (唐麦)",
      hostTier: "LOCAL_COMPANION",
      licenseVerified: false,
      taglineEn: "Changsha night-market foodie & spice-level survival buddy",
      taglineZh: "长沙不夜城美食猎人与湘菜辣度调节搭子",
      bioEn:
        "Born in Changsha and obsessed with Hunan flavors! Whether you love fiery chili crayfish or need mild local classics, I'll guide you through bustling night markets, craft tea shops, and Xiang River sunset walks.",
      bioZh:
        "土生土长的长沙妹子！不管你是无辣不欢想吃口味虾，还是只能微辣想尝地道湘味，我都能带你逛老巷夜市、喝本土茶饮、看湘江日落。",
      gender: "WOMAN",
      languages: ["English", "Mandarin", "Korean"],
      specialties: ["food", "nightlife", "city-walk", "photography"],
      hourlyRateCny: 130,
      minHours: 3,
      maxHours: 8,
      maxGuests: 4,
      slots: ["10:00", "14:30", "18:00"],
      avatarUrl: "/images/hosts/host-3.svg",
      responseHours: 3,
    },
    {
      email: "owen.cs@chinmate.demo",
      citySlug: "changsha",
      displayName: "Owen Chen",
      hostTier: "LICENSED_GUIDE",
      licenseVerified: true,
      taglineEn: "PRC-Licensed Tour Guide · Hunan Museum Mawangdui & Yuelu Academy",
      taglineZh: "国家持证导游 · 湖南省博物院马王堆汉墓与岳麓书院深度讲解",
      bioEn:
        "Certified PRC Tour Guide specializing in 2,100-year-old Han Dynasty treasures at Hunan Museum and 1,000-year-old Yuelu Academy. Perfect for curious travelers and families who want real historical depth.",
      bioZh:
        "国家持证导游，专注湖南省博物院 2100 年马王堆汉墓文物与千年学府岳麓书院的合法深度双语讲解，适合历史与亲子游客。",
      gender: "MAN",
      languages: ["English", "Mandarin"],
      specialties: ["history", "culture", "family", "first-visit"],
      hourlyRateCny: 155,
      minHours: 3,
      maxHours: 8,
      maxGuests: 5,
      slots: ["09:00", "13:30"],
      avatarUrl: "/images/hosts/host-8.svg",
      responseHours: 4,
    },
    {
      email: "iris.cs@chinmate.demo",
      citySlug: "changsha",
      displayName: "Iris Luo",
      hostTier: "LOCAL_COMPANION",
      licenseVerified: false,
      taglineEn: "Orange Isle sunset walker, indie coffee host & Changsha youth culture",
      taglineZh: "橘子洲头漫步、长沙独立咖啡与青年潮流街区向导",
      bioEn:
        "Media producer in Changsha who shows travelers why young Chinese call Changsha the happiest city in China—relaxed riverside parks, vintage alleys, and effortless Alipay/DiDi setup.",
      bioZh:
        "长沙媒体制作人，带你亲身体验为什么年轻人说长沙是“中国最具幸福感的城市”——江畔散步、老街文创与顺畅的无现金出行。",
      gender: "WOMAN",
      languages: ["English", "Mandarin", "Spanish"],
      specialties: ["city-walk", "food", "nature", "first-visit"],
      hourlyRateCny: 135,
      minHours: 3,
      maxHours: 8,
      maxGuests: 4,
      slots: ["09:30", "14:00", "17:30"],
      avatarUrl: "/images/hosts/host-11.svg",
      responseHours: 4,
    },
  ];

  const hostMap: Record<string, string> = {};
  const hostUserMap: Record<string, string> = {};
  for (const h of hostsSeed) {
    const user = await prisma.user.create({
      data: {
        email: h.email,
        passwordHash: demoPasswordHash,
        preferredName: h.displayName,
        role: "HOST",
      },
    });
    const host = await prisma.hostProfile.create({
      data: {
        userId: user.id,
        cityId: cityMap[h.citySlug],
        displayName: h.displayName,
        hostTier: h.hostTier,
        licenseVerified: h.licenseVerified,
        taglineEn: h.taglineEn,
        taglineZh: h.taglineZh,
        bioEn: h.bioEn,
        bioZh: h.bioZh,
        gender: h.gender,
        languagesJson: JSON.stringify(h.languages),
        specialtiesJson: JSON.stringify(h.specialties),
        hourlyRateCny: h.hourlyRateCny,
        minHours: h.minHours,
        maxHours: h.maxHours,
        maxGuests: h.maxGuests,
        availabilitySlotsJson: JSON.stringify(h.slots),
        avatarUrl: h.avatarUrl,
        galleryJson: JSON.stringify([h.avatarUrl, `/images/cities/${h.citySlug}.svg`]),
        status: "APPROVED",
        verifiedIdentity: true,
        responseHours: h.responseHours,
      },
    });
    hostMap[h.email] = host.id;
    hostUserMap[h.email] = user.id;
  }

  // 4. Seed Completed Reviews + Live Multi-Stage Demo Bookings (so user can test EVERY v1.2 stage immediately!)
  const bCompleted = await prisma.bookingRequest.create({
    data: {
      bookingCode: "CM-2026-1001",
      travelerId: traveler2.id,
      hostId: hostMap["claire.sh@chinmate.demo"],
      date: "2026-11-20",
      startTime: "13:30",
      durationHours: 4,
      guests: 2,
      totalCny: 640,
      depositCny: 192,
      balanceCny: 448,
      displayCurrency: "USD",
      notes: "Art Deco lanes and non-touristy local lunch.",
      status: "COMPLETED",
      escrowStatus: "RELEASED_TO_HOST",
      meetingPointEn: "Exit 3, Jing'an Temple Metro Station (Line 2/7)",
      meetingPointZh: "上海静安寺地铁站 3 号口",
      driverNoteZh: "师傅您好，请送我去【静安寺地铁站 3 号口（南京西路与常德路交叉口）】，谢谢！",
    },
  });

  await prisma.review.create({
    data: {
      bookingId: bCompleted.id,
      hostId: hostMap["claire.sh@chinmate.demo"],
      travelerId: traveler2.id,
      rating: 5,
      commentEn:
        "Claire showed us serene 1930s lanes we would never have found alone, and the bilingual Taxi Card made getting back to our hotel effortless!",
      commentZh:
        "Claire 带我们走了很多安静的 1930 年代老弄堂，完全零购物推销，双语打车卡回酒店也超方便！",
    },
  });

  const bCompleted2 = await prisma.bookingRequest.create({
    data: {
      bookingCode: "CM-2026-1002",
      travelerId: traveler2.id,
      hostId: hostMap["grace.bj@chinmate.demo"],
      date: "2026-11-25",
      startTime: "08:30",
      durationHours: 5,
      guests: 3,
      totalCny: 1000,
      depositCny: 300,
      balanceCny: 700,
      displayCurrency: "EUR",
      notes: "Forbidden City inside narrative for family of 3.",
      status: "COMPLETED",
      escrowStatus: "RELEASED_TO_HOST",
      meetingPointEn: "East Gate of Forbidden City (Donghuamen Bridge)",
      meetingPointZh: "北京故宫东华门桥西侧",
      driverNoteZh: "师傅您好，请送我去【北京故宫东华门附近下车】，谢谢！",
    },
  });

  await prisma.review.create({
    data: {
      bookingId: bCompleted2.id,
      hostId: hostMap["grace.bj@chinmate.demo"],
      travelerId: traveler2.id,
      rating: 5,
      commentEn:
        "Booking a PRC-Licensed Guide like Grace made the Forbidden City unforgettable—she handled all historical context legally inside the palace.",
      commentZh:
        "预约国家持证导游 Grace 太值了！故宫里的深度历史讲解非常专业，全程合规舒心。",
    },
  });

  // Live Demo Booking #1 (SUBMITTED -> ready for Claire Lin Host to accept in /host-dashboard!)
  const bSubmitted = await prisma.bookingRequest.create({
    data: {
      bookingCode: "CM-2026-3001",
      travelerId: travelerDemo.id,
      hostId: hostMap["claire.sh@chinmate.demo"],
      date: "2026-12-22",
      startTime: "13:30",
      durationHours: 4,
      guests: 2,
      totalCny: 640,
      depositCny: 192,
      balanceCny: 448,
      displayCurrency: "USD",
      notes: "Hi Claire! We love hidden coffee shops and Art Deco lanes. No spicy food please.",
      status: "SUBMITTED",
      escrowStatus: "NONE",
    },
  });

  await prisma.bookingMessage.create({
    data: {
      bookingId: bSubmitted.id,
      senderId: travelerDemo.id,
      senderRole: "TRAVELER",
      content:
        "Hi Claire! Excited to explore Jing'an lanes with you. Is 13:30 on Dec 22 good for you?",
    },
  });

  // Live Demo Booking #2 (CONFIRMED -> ready for Alex Traveler to pay 30% deposit and unlock Taxi Card!)
  await prisma.bookingRequest.create({
    data: {
      bookingCode: "CM-2026-3002",
      travelerId: travelerDemo.id,
      hostId: hostMap["maya.cs@chinmate.demo"],
      date: "2026-12-26",
      startTime: "18:00",
      durationHours: 4,
      guests: 2,
      totalCny: 520,
      depositCny: 156,
      balanceCny: 364,
      displayCurrency: "USD",
      notes: "Changsha night market + mild-spice Hunan dishes!",
      status: "CONFIRMED",
      escrowStatus: "NONE",
    },
  });

  // Live Demo Booking #3 (DEPOSIT_PAID -> Taxi Card unlocked! Ready to pay 70% Escrow Balance OR test 72h cancel!)
  const bDepositPaid = await prisma.bookingRequest.create({
    data: {
      bookingCode: "CM-2026-3003",
      travelerId: travelerDemo.id,
      hostId: hostMap["claire.sh@chinmate.demo"],
      date: "2026-12-29",
      startTime: "09:00",
      durationHours: 4,
      guests: 2,
      totalCny: 640,
      depositCny: 192,
      balanceCny: 448,
      displayCurrency: "USD",
      notes: "Morning French Concession walk + local breakfast!",
      status: "DEPOSIT_PAID",
      escrowStatus: "DEPOSIT_HELD",
      meetingPointEn: "Exit 3, Changshu Road Metro Station (Line 1/7), Shanghai",
      meetingPointZh: "上海常熟路地铁站 3 号口（淮海中路侧）",
      driverNoteZh: "师傅您好，请送我去【常熟路地铁站 3 号口（淮海中路与常熟路交叉口）】，谢谢！",
    },
  });

  await prisma.bookingMessage.createMany({
    data: [
      {
        bookingId: bDepositPaid.id,
        senderId: hostUserMap["claire.sh@chinmate.demo"],
        senderRole: "HOST",
        content:
          "Welcome to Shanghai! Your 30% deposit is confirmed. Let's meet at Changshu Rd Metro Exit 3—wear comfortable walking shoes!",
      },
      {
        bookingId: bDepositPaid.id,
        senderId: travelerDemo.id,
        senderRole: "TRAVELER",
        content: "Awesome, got the bilingual Taxi Card too. See you at 9:00 AM!",
      },
    ],
  });

  // Live Demo Booking #4 (BALANCE_PAID -> Full 100% held in Escrow! Ready to Confirm Completion OR File Dispute!)
  await prisma.bookingRequest.create({
    data: {
      bookingCode: "CM-2026-3004",
      travelerId: travelerDemo.id,
      hostId: hostMap["grace.bj@chinmate.demo"],
      date: "2026-12-11",
      startTime: "08:30",
      durationHours: 4,
      guests: 2,
      totalCny: 800,
      depositCny: 240,
      balanceCny: 560,
      displayCurrency: "USD",
      notes: "Forbidden City morning route with PRC-Licensed Guide.",
      status: "BALANCE_PAID",
      escrowStatus: "FULL_HELD",
      meetingPointEn: "South Meridian Gate Ticket Check Plaza, Forbidden City, Beijing",
      meetingPointZh: "北京故宫午门检票广场东侧",
      driverNoteZh: "师傅您好，请送我去【北京天安门东地铁站 / 故宫东华门】，谢谢！",
    },
  });

  // 5. Travel Guides (3 China-wide + 3 City-specific for Shanghai, Beijing, Changsha)
  const guidesSeed = [
    {
      slug: "china-payments-alipay-wechat",
      cityId: null,
      category: "PAYMENT",
      titleEn: "How to Pay in China: Alipay & WeChat Pay for Foreign Visitors",
      titleZh: "来华移动支付指南：海外游客绑定支付宝与微信支付全步骤",
      summaryEn:
        "Link Visa/Mastercard before landing, enjoy 0% fee under 200 RMB, and ride subways effortlessly.",
      summaryZh:
        "出发前绑定 Visa/Mastercard、享受单笔 200 元免手续费，以及扫码乘地铁全流程。",
      contentEn:
        "China is almost entirely cashless. Download Alipay and WeChat before departure, verify with your passport, and link an international Visa/Mastercard.\n\n1. Single payments under 200 RMB incur 0% international card fee.\n2. Activate Alipay's in-app 'Transport' QR code for Shanghai, Beijing, and Changsha metros.\n3. On ChinMate, your online fee covers only your Host's time—pay meals, tickets, and metro directly at actual local price.",
      contentZh:
        "中国城市生活已高度无现金化，建议出发前下载支付宝和微信，用护照实名并绑定国际 Visa/Mastercard。\n\n1. 单笔 200 元人民币以内消费免收国际卡手续费。\n2. 在支付宝内开通“出行”乘车码，上海、北京、长沙地铁均可直接扫码进站。\n3. ChinMate 坚持费用彻底分离：门票、餐费与交通均由游客现场按原价自付，杜绝任何隐形加价。",
      readingMinutes: 4,
    },
    {
      slug: "china-240-hour-visa-free-transit",
      cityId: null,
      category: "VISA",
      titleEn: "240-Hour Visa-Free Transit & Entry Checklist (2026)",
      titleZh: "240 小时过境免签与入境清关全清单（2026）",
      summaryEn:
        "Cross-province permissions across Shanghai, Beijing & Hunan (Changsha), onward ticket proof, and airport tips.",
      summaryZh:
        "覆盖上海、北京与湖南（长沙）跨省旅行规则、联程机票证明及机场通关贴士。",
      contentEn:
        "Eligible travelers flying Country A -> China -> Country C (including Hong Kong/Macau/Taiwan) enjoy up to 240 hours (10 days) visa-free transit across Shanghai, Beijing, and Changsha ports.\n\nChecklist:\n1. Print confirmed onward flight/train ticket to a third country/region.\n2. Save your hotel name & address in Chinese.\n3. Use ChinMate's bilingual Taxi Card straight from the airport.",
      contentZh:
        "符合条件的旅客按“国家A → 中国 → 第三国/地区（含港澳台）”行程，经上海、北京、长沙等口岸入境可享最长 240 小时（10 天）过境免签并支持跨省旅行。\n\n行前清单：\n1. 打印前往第三国/地区的已确认联程机票。\n2. 提前保存酒店中英文地址。\n3. 锁档后可直接使用 ChinMate 双语打车卡顺利沟通出行。",
      readingMinutes: 5,
    },
    {
      slug: "china-esim-and-high-speed-rail",
      cityId: null,
      category: "TRANSPORT",
      titleEn: "eSIM Connectivity & High-Speed Rail Between Shanghai, Beijing & Changsha",
      titleZh: "入境 eSIM 上网与京沪长高铁乘车实操指南",
      summaryEn:
        "Stay connected on landing and zip between Beijing, Shanghai, and Changsha at 350 km/h with just your passport.",
      summaryZh:
        "落地即联网 eSIM 指南，以及持护照刷证坐高铁畅游上海、北京、长沙全攻略。",
      contentEn:
        "Install a travel eSIM before flying so maps and messaging work immediately on landing.\n\nBullet Train Tips:\n1. Beijing ↔ Shanghai takes 4.5h; Shanghai ↔ Changsha takes 4.5h.\n2. Book on Railway 12306 (English) or Trip.com up to 15 days ahead.\n3. Scan your passport directly at the passport gate—no paper ticket needed.",
      contentZh:
        "建议出发前安装国际漫游 eSIM，落地即可顺畅查地图与在站内联系向导。\n\n高铁贴士：\n1. 北京↔上海约 4.5 小时，上海↔长沙约 4.5 小时，三城串联极其方便。\n2. 提前 15 天可通过 12306 英文版或 Trip.com 购票。\n3. 无需取纸质票，走护照通道直接刷护照进站。",
      readingMinutes: 4,
    },
    {
      slug: "shanghai-local-guide",
      cityId: cityMap["shanghai"],
      category: "CITY",
      titleEn: "Shanghai Local Playbook: Art Deco Lanes, Ferries & Dumplings",
      titleZh: "上海本地人玩法：老弄堂、2 元轮渡与生煎小笼",
      summaryEn:
        "Pair quiet Former French Concession mornings with the 2 RMB Huangpu ferry and authentic local eateries.",
      summaryZh:
        "清晨法租界梧桐街区、2 元黄浦江轮渡与零旅游陷阱的本帮小馆路线。",
      contentEn:
        "Walk Wukang & Anfu Road before 10:00 AM, explore Jing'an lane houses with a Local Companion (or book a Licensed Guide for Yu Garden & Shanghai Museum), cross the river on the 2 RMB ferry at sunset, and finish with hot shengjianbao.",
      contentZh:
        "上午 10 点前逛武康路与安福路，下午可跟本地陪伴者走静安老弄堂（若需豫园或上海博物馆深度讲解可预约国家持证导游），傍晚坐 2 元黄浦江轮渡看外滩亮灯，晚餐吃现煎生煎包。",
      readingMinutes: 4,
    },
    {
      slug: "beijing-local-guide",
      cityId: cityMap["beijing"],
      category: "CITY",
      titleEn: "Beijing Playbook: Forbidden City Rules, Hutongs & Mutianyu Wall",
      titleZh: "北京深度攻略：故宫 7 天预约、鼓楼胡同与慕田峪长城",
      summaryEn:
        "Why a PRC-Licensed Guide matters inside the Forbidden City, plus crowd-beating Great Wall logistics.",
      summaryZh:
        "为什么进故宫建议选持证导游、如何提前 7 天实名预约，以及慕田峪长城错峰技巧。",
      contentEn:
        "The Forbidden City requires real-name passport booking 7 days ahead (closed Mondays). Inside regulated imperial monuments, book a PRC-Licensed Tour Guide on ChinMate for compliant historical narration; pair your afternoon with a relaxed hutong walk.",
      contentZh:
        "故宫周一闭馆，须提前 7 天持护照实名预约。在故宫、天坛等法定景点内，推荐预约 ChinMate 的「国家持证导游」提供合规深度讲解；下午则可放慢脚步逛鼓楼胡同品茶。",
      readingMinutes: 5,
    },
    {
      slug: "changsha-local-guide",
      cityId: cityMap["changsha"],
      category: "CITY",
      titleEn: "Why Changsha Belongs on Your China Trip: Food, Han History & River Nights",
      titleZh: "为什么长沙值得专程一去：马王堆千年文明与不夜湘味",
      summaryEn:
        "Combine 2,100-year-old Mawangdui relics at Hunan Museum with Changsha's electric midnight food streets.",
      summaryZh:
        "白天看湖南省博物院 2100 年马王堆汉墓，晚上逛橘子洲头与老巷湘菜夜市。",
      contentEn:
        "Just 4.5 hours by bullet train from Shanghai, Changsha blends 2,100-year-old Han Dynasty silk treasures at Hunan Museum (book 7 days ahead!) with China's liveliest late-night culinary culture. A Local Companion helps you calibrate spice levels and order like a local.",
      contentZh:
        "从上海乘高铁仅 4.5 小时直达长沙。白天推荐预约持证导游逛湖南省博物院（需提前预约）和千年岳麓书院，傍晚去橘子洲头吹湘江晚风，晚上让本地陪伴者带你精准调节辣度、吃遍老社区地道湘菜与夜市。",
      readingMinutes: 5,
    },
  ];

  for (const g of guidesSeed) {
    await prisma.travelGuide.create({ data: g });
  }

  await prisma.conciergeInquiry.create({
    data: {
      email: "emma.uk@example.com",
      topic: "Trip Planning & Host Match",
      message:
        "Hi! Family of 3 visiting Shanghai and Changsha in December—can you recommend a Licensed Guide for Hunan Museum?",
      status: "OPEN",
    },
  });

  console.log("Seed v1.2 complete! 3 Demo Accounts:");
  console.log("  Traveler: traveler@chinmate.demo / demo1234");
  console.log("  Host:     claire.sh@chinmate.demo / demo1234");
  console.log("  Admin:    admin@chinmate.demo / demo1234");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
