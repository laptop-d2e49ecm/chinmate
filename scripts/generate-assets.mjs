import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const ensureDir = (dir) => fs.mkdirSync(path.join(root, dir), { recursive: true });

ensureDir("public/images/cities");
ensureDir("public/images/hosts");
ensureDir("public/images/hero");

// 1. Editorial City Travel Posters (warm, modern architectural silhouettes)
const cities = [
  {
    slug: "shanghai",
    label: "SHANGHAI · 上海",
    sub: "Art Deco Lanes & Bund Skyline",
    bg1: "#172554",
    bg2: "#2563EB",
    accent: "#F59E0B",
    skyline: `
      <rect x="65" y="210" width="38" height="190" rx="4" fill="#0F172A" opacity="0.82"/>
      <rect x="115" y="165" width="46" height="235" rx="4" fill="#1E293B" opacity="0.9"/>
      <path d="M220 400 L220 190 L228 95 L236 190 L236 400 Z" fill="#0F172A"/>
      <circle cx="228" cy="185" r="24" fill="#F59E0B"/>
      <circle cx="228" cy="185" r="15" fill="#FDE68A"/>
      <circle cx="228" cy="128" r="13" fill="#F59E0B"/>
      <path d="M310 400 L330 108 L368 108 L385 400 Z" fill="#1E293B" opacity="0.92"/>
      <path d="M402 400 L424 148 L458 160 L470 400 Z" fill="#0F172A" opacity="0.86"/>
      <rect x="490" y="215" width="54" height="185" rx="4" fill="#1E293B" opacity="0.78"/>
    `,
  },
  {
    slug: "xian",
    label: "XI'AN · 西安",
    sub: "Ancient Chang'an & Tang Pagoda",
    bg1: "#7C2D12",
    bg2: "#D97706",
    accent: "#FEF3C7",
    skyline: `
      <path d="M185 330 L415 330 L435 400 L165 400 Z" fill="#451A03" opacity="0.9"/>
      <path d="M235 280 L365 280 L355 330 L245 330 Z" fill="#78350F"/>
      <path d="M220 280 L380 280 L365 262 L235 262 Z" fill="#290F02"/>
      <path d="M252 224 L348 224 L340 262 L260 262 Z" fill="#78350F"/>
      <path d="M238 224 L362 224 L346 206 L254 206 Z" fill="#290F02"/>
      <path d="M268 172 L332 172 L325 206 L275 206 Z" fill="#78350F"/>
      <path d="M254 172 L346 172 L328 152 L272 152 Z" fill="#290F02"/>
      <path d="M286 124 L314 124 L300 96 Z" fill="#290F02"/>
      <rect x="40" y="345" width="520" height="55" fill="#290F02" opacity="0.88"/>
      <rect x="60" y="330" width="26" height="20" fill="#290F02"/>
      <rect x="106" y="330" width="26" height="20" fill="#290F02"/>
      <rect x="468" y="330" width="26" height="20" fill="#290F02"/>
      <rect x="514" y="330" width="26" height="20" fill="#290F02"/>
    `,
  },
  {
    slug: "beijing",
    label: "BEIJING · 北京",
    sub: "Imperial Roofs & Quiet Hutongs",
    bg1: "#7F1D1D",
    bg2: "#B91C1C",
    accent: "#FCD34D",
    skyline: `
      <path d="M90 315 Q300 265 510 315 L540 345 L60 345 Z" fill="#450A0A"/>
      <rect x="125" y="340" width="350" height="60" fill="#991B1B"/>
      <path d="M165 245 Q300 185 435 245 L465 270 L135 270 Z" fill="#450A0A"/>
      <rect x="195" y="268" width="210" height="52" fill="#7F1D1D"/>
      <path d="M225 182 Q300 130 375 182 L395 200 L205 200 Z" fill="#F59E0B"/>
      <circle cx="300" cy="134" r="10" fill="#FDE68A"/>
      <rect x="160" y="352" width="16" height="48" fill="#F59E0B" opacity="0.85"/>
      <rect x="235" y="352" width="16" height="48" fill="#F59E0B" opacity="0.85"/>
      <rect x="349" y="352" width="16" height="48" fill="#F59E0B" opacity="0.85"/>
      <rect x="424" y="352" width="16" height="48" fill="#F59E0B" opacity="0.85"/>
    `,
  },
  {
    slug: "chengdu",
    label: "CHENGDU · 成都",
    sub: "Bamboo Teahouses & Spice Craft",
    bg1: "#064E3B",
    bg2: "#059669",
    accent: "#FDE68A",
    skyline: `
      <rect x="108" y="110" width="12" height="290" fill="#022C22" opacity="0.7"/>
      <rect x="155" y="135" width="10" height="265" fill="#022C22" opacity="0.55"/>
      <rect x="442" y="105" width="12" height="295" fill="#022C22" opacity="0.72"/>
      <rect x="488" y="145" width="9" height="255" fill="#022C22" opacity="0.5"/>
      <ellipse cx="132" cy="180" rx="28" ry="8" transform="rotate(-22 132 180)" fill="#34D399" opacity="0.75"/>
      <ellipse cx="425" cy="190" rx="30" ry="8" transform="rotate(24 425 190)" fill="#34D399" opacity="0.75"/>
      <path d="M180 300 Q300 245 420 300 L445 320 L155 320 Z" fill="#022C22"/>
      <rect x="210" y="320" width="180" height="80" fill="#065F46"/>
      <circle cx="300" cy="215" r="44" fill="#FFFFFF" opacity="0.95"/>
      <circle cx="272" cy="182" r="14" fill="#0F172A"/>
      <circle cx="328" cy="182" r="14" fill="#0F172A"/>
      <ellipse cx="284" cy="212" rx="10" ry="13" transform="rotate(-15 284 212)" fill="#0F172A"/>
      <ellipse cx="316" cy="212" rx="10" ry="13" transform="rotate(15 316 212)" fill="#0F172A"/>
      <circle cx="285" cy="210" r="3" fill="#FFFFFF"/>
      <circle cx="315" cy="210" r="3" fill="#FFFFFF"/>
      <ellipse cx="300" cy="226" rx="7" ry="5" fill="#0F172A"/>
    `,
  },
  {
    slug: "hangzhou",
    label: "HANGZHOU · 杭州",
    sub: "Misty West Lake & Longjing Hills",
    bg1: "#0F4C5C",
    bg2: "#0EA5E9",
    accent: "#BAE6FD",
    skyline: `
      <path d="M0 300 Q150 220 310 280 T600 250 L600 400 L0 400 Z" fill="#0C4A6E" opacity="0.65"/>
      <path d="M0 330 Q200 265 390 315 T600 295 L600 400 L0 400 Z" fill="#082F49" opacity="0.85"/>
      <path d="M170 345 Q300 278 430 345" stroke="#FAF7F2" stroke-width="10" fill="none" stroke-linecap="round"/>
      <line x1="215" y1="322" x2="215" y2="352" stroke="#FAF7F2" stroke-width="4"/>
      <line x1="300" y1="311" x2="300" y2="352" stroke="#FAF7F2" stroke-width="4"/>
      <line x1="385" y1="322" x2="385" y2="352" stroke="#FAF7F2" stroke-width="4"/>
      <path d="M448 255 L488 255 L468 228 Z" fill="#082F49"/>
      <rect x="456" y="255" width="24" height="32" fill="#082F49"/>
      <rect x="0" y="348" width="600" height="52" fill="#0369A1" opacity="0.5"/>
    `,
  },
  {
    slug: "guangzhou",
    label: "GUANGZHOU · 广州",
    sub: "Canton Tower & Morning Yum Cha",
    bg1: "#312E81",
    bg2: "#7C3AED",
    accent: "#F472B6",
    skyline: `
      <rect x="70" y="240" width="52" height="160" rx="4" fill="#1E1B4B" opacity="0.8"/>
      <rect x="136" y="195" width="44" height="205" rx="4" fill="#1E1B4B" opacity="0.9"/>
      <path d="M275 400 Q296 250 282 115 L318 115 Q304 250 325 400 Z" fill="#F472B6" opacity="0.92"/>
      <line x1="300" y1="62" x2="300" y2="118" stroke="#FDE68A" stroke-width="5" stroke-linecap="round"/>
      <path d="M278 360 L322 330 M281 300 L318 270 M285 240 L314 210 M284 180 L315 150" stroke="#1E1B4B" stroke-width="3" opacity="0.55"/>
      <rect x="385" y="210" width="56" height="190" rx="4" fill="#1E1B4B" opacity="0.88"/>
      <rect x="456" y="255" width="66" height="145" rx="4" fill="#1E1B4B" opacity="0.75"/>
    `,
  },
];

const escXml = (s) => s.replace(/&/g, "&amp;");

for (const c of cities) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400" width="600" height="400">
  <defs>
    <linearGradient id="bg-${c.slug}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${c.bg1}"/>
      <stop offset="100%" stop-color="${c.bg2}"/>
    </linearGradient>
    <radialGradient id="sun-${c.slug}" cx="78%" cy="24%" r="36%">
      <stop offset="0%" stop-color="${c.accent}" stop-opacity="0.95"/>
      <stop offset="100%" stop-color="${c.accent}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="600" height="400" fill="url(#bg-${c.slug})"/>
  <circle cx="465" cy="98" r="95" fill="url(#sun-${c.slug})"/>
  <circle cx="465" cy="98" r="38" fill="${c.accent}" opacity="0.9"/>
  ${c.skyline}
  <rect x="28" y="28" width="210" height="32" rx="16" fill="#0F172A" fill-opacity="0.38"/>
  <text x="44" y="49" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="700" letter-spacing="1.4" fill="#FAF7F2">${escXml(c.label)}</text>
  <text x="32" y="378" font-family="system-ui, -apple-system, sans-serif" font-size="15" font-weight="600" fill="#FAF7F2" opacity="0.92">${escXml(c.sub)}</text>
</svg>`;
  fs.writeFileSync(path.join(root, `public/images/cities/${c.slug}.svg`), svg);
}

// 2. Stylized Editorial Host Portrait Avatars (12 unique, warm, approachable)
const hostPalettes = [
  { id: 1, initials: "CL", city: "Shanghai", bg1: "#FDE68A", bg2: "#F59E0B", shirt: "#1E3A8A", hair: "#1E293B", skin: "#F3C6A5" },
  { id: 2, initials: "LZ", city: "Shanghai", bg1: "#BFDBFE", bg2: "#2563EB", shirt: "#0F172A", hair: "#0F172A", skin: "#EAB896" },
  { id: 3, initials: "SA", city: "Xi'an", bg1: "#FED7AA", bg2: "#EA580C", shirt: "#7C2D12", hair: "#1C1917", skin: "#F5CBA7" },
  { id: 4, initials: "MC", city: "Xi'an", bg1: "#E2E8F0", bg2: "#475569", shirt: "#1E40AF", hair: "#0F172A", skin: "#E5B28D" },
  { id: 5, initials: "NW", city: "Beijing", bg1: "#FECACA", bg2: "#DC2626", shirt: "#1E293B", hair: "#18181B", skin: "#F6CEB2" },
  { id: 6, initials: "DZ", city: "Beijing", bg1: "#C7D2FE", bg2: "#4F46E5", shirt: "#14532D", hair: "#1E293B", skin: "#E3AF8A" },
  { id: 7, initials: "YT", city: "Chengdu", bg1: "#A7F3D0", bg2: "#059669", shirt: "#9A3412", hair: "#1C1917", skin: "#F4C9A8" },
  { id: 8, initials: "KL", city: "Chengdu", bg1: "#DDD6FE", bg2: "#7C3AED", shirt: "#0F172A", hair: "#1E1B4B", skin: "#E8B794" },
  { id: 9, initials: "MZ", city: "Hangzhou", bg1: "#BAE6FD", bg2: "#0284C7", shirt: "#065F46", hair: "#172554", skin: "#F6D0B4" },
  { id: 10, initials: "SX", city: "Hangzhou", bg1: "#FDE68A", bg2: "#0D9488", shirt: "#1E3A8A", hair: "#1E293B", skin: "#EBB996" },
  { id: 11, initials: "IH", city: "Guangzhou", bg1: "#FBCFE8", bg2: "#DB2777", shirt: "#1E1B4B", hair: "#18181B", skin: "#F5CAA9" },
  { id: 12, initials: "RL", city: "Guangzhou", bg1: "#FDE68A", bg2: "#2563EB", shirt: "#7C2D12", hair: "#0F172A", skin: "#E4B08B" },
];

for (const h of hostPalettes) {
  const isLongHair = h.id % 2 === 1;
  const hairSvg = isLongHair
    ? `<path d="M136 165 Q200 72 264 165 L270 250 Q200 265 130 250 Z" fill="${h.hair}"/>`
    : `<path d="M142 152 Q200 84 258 152 Q245 128 200 124 Q155 128 142 152 Z" fill="${h.hair}"/>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400">
  <defs>
    <linearGradient id="hbg-${h.id}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${h.bg1}"/>
      <stop offset="100%" stop-color="${h.bg2}"/>
    </linearGradient>
  </defs>
  <rect width="400" height="400" fill="url(#hbg-${h.id})"/>
  <circle cx="320" cy="84" r="64" fill="#FFFFFF" opacity="0.22"/>
  <circle cx="72" cy="326" r="78" fill="#FFFFFF" opacity="0.16"/>
  ${hairSvg}
  <path d="M98 400 C106 312 146 286 200 286 C254 286 294 312 302 400 Z" fill="${h.shirt}"/>
  <rect x="180" y="236" width="40" height="58" rx="18" fill="${h.skin}"/>
  <ellipse cx="200" cy="186" rx="58" ry="68" fill="${h.skin}"/>
  <circle cx="179" cy="180" r="5" fill="#1E293B"/>
  <circle cx="221" cy="180" r="5" fill="#1E293B"/>
  <path d="M180 212 Q200 228 220 212" stroke="#9A3412" stroke-width="4.5" fill="none" stroke-linecap="round"/>
  <rect x="24" y="24" width="112" height="30" rx="15" fill="#0F172A" fill-opacity="0.32"/>
  <text x="80" y="44" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="700" fill="#FFFFFF">${h.city}</text>
  <circle cx="352" cy="40" r="22" fill="#FFFFFF" fill-opacity="0.92"/>
  <text x="352" y="45" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="14" font-weight="800" fill="#13224A">${h.initials}</text>
</svg>`;
  fs.writeFileSync(path.join(root, `public/images/hosts/host-${h.id}.svg`), svg);
}

// 3. Hero Editorial Collage Artworks
const heroCards = [
  {
    name: "walk",
    bg1: "#1E3A8A",
    bg2: "#2563EB",
    title: "Golden-Hour Alley Walks",
    tag: "SHANGHAI · XI'AN · BEIJING",
    art: `<circle cx="420" cy="110" r="70" fill="#FDE68A" opacity="0.88"/>
          <path d="M0 320 L150 220 L150 400 L0 400 Z" fill="#0F172A" opacity="0.5"/>
          <path d="M600 320 L430 210 L430 400 L600 400 Z" fill="#0F172A" opacity="0.5"/>
          <path d="M210 400 L275 245 L325 245 L390 400 Z" fill="#FEF3C7" opacity="0.25"/>
          <circle cx="275" cy="272" r="18" fill="#FAF7F2"/>
          <path d="M250 355 C254 306 296 306 300 355 Z" fill="#F59E0B"/>
          <circle cx="332" cy="276" r="16" fill="#FAF7F2"/>
          <path d="M310 355 C314 312 350 312 354 355 Z" fill="#38BDF8"/>`,
  },
  {
    name: "food",
    bg1: "#9A3412",
    bg2: "#EA580C",
    title: "Hidden Dim Sum & Noodles",
    tag: "REAL LOCAL TABLES",
    art: `<circle cx="300" cy="210" r="122" fill="#FEF3C7" opacity="0.18"/>
          <circle cx="245" cy="225" r="76" fill="#FAF7F2" opacity="0.92"/>
          <circle cx="245" cy="225" r="56" fill="#FDE68A"/>
          <circle cx="226" cy="212" r="16" fill="#FFFFFF"/>
          <circle cx="264" cy="216" r="16" fill="#FFFFFF"/>
          <circle cx="245" cy="246" r="16" fill="#FFFFFF"/>
          <circle cx="390" cy="195" r="58" fill="#7C2D12"/>
          <circle cx="390" cy="195" r="44" fill="#DC2626"/>
          <line x1="330" y1="95" x2="465" y2="150" stroke="#FDE68A" stroke-width="7" stroke-linecap="round"/>
          <line x1="336" y1="112" x2="465" y2="162" stroke="#FDE68A" stroke-width="7" stroke-linecap="round"/>`,
  },
  {
    name: "ai",
    bg1: "#0F172A",
    bg2: "#1D4ED8",
    title: "AI Trip & Host Matcher",
    tag: "SMART PLANNING",
    art: `<rect x="70" y="95" width="460" height="210" rx="22" fill="#FFFFFF" fill-opacity="0.1" stroke="#93C5FD" stroke-opacity="0.35" stroke-width="2"/>
          <rect x="102" y="130" width="180" height="16" rx="8" fill="#93C5FD"/>
          <rect x="102" y="162" width="320" height="12" rx="6" fill="#FFFFFF" opacity="0.6"/>
          <rect x="102" y="186" width="260" height="12" rx="6" fill="#FFFFFF" opacity="0.4"/>
          <rect x="102" y="226" width="126" height="42" rx="21" fill="#2563EB"/>
          <rect x="242" y="226" width="126" height="42" rx="21" fill="#F59E0B"/>
          <circle cx="468" cy="150" r="28" fill="#F59E0B"/>`,
  },
];

for (const hc of heroCards) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400" width="600" height="400">
  <defs>
    <linearGradient id="hc-${hc.name}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${hc.bg1}"/>
      <stop offset="100%" stop-color="${hc.bg2}"/>
    </linearGradient>
  </defs>
  <rect width="600" height="400" fill="url(#hc-${hc.name})"/>
  ${hc.art}
  <rect x="26" y="26" width="215" height="30" rx="15" fill="#0F172A" fill-opacity="0.4"/>
  <text x="42" y="46" font-family="system-ui, -apple-system, sans-serif" font-size="12" font-weight="700" letter-spacing="1.2" fill="#FAF7F2">${escXml(hc.tag)}</text>
  <text x="30" y="372" font-family="system-ui, -apple-system, sans-serif" font-size="22" font-weight="800" fill="#FFFFFF">${escXml(hc.title)}</text>
</svg>`;
  fs.writeFileSync(path.join(root, `public/images/hero/${hc.name}.svg`), svg);
}

console.log("Generated local editorial SVG assets in public/images/");
