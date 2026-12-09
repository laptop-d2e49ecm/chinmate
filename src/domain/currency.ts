export const SUPPORTED_CURRENCIES = [
  "CNY",
  "USD",
  "EUR",
  "GBP",
  "JPY",
  "KRW",
  "AUD",
  "SGD",
] as const;

export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];

interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  rateFromCny: number; // 1 CNY = X target currency
  decimals: number;
}

export const CURRENCY_TABLE: Record<CurrencyCode, CurrencyMeta> = {
  CNY: { code: "CNY", symbol: "¥", rateFromCny: 1, decimals: 0 },
  USD: { code: "USD", symbol: "$", rateFromCny: 0.138, decimals: 0 },
  EUR: { code: "EUR", symbol: "€", rateFromCny: 0.128, decimals: 0 },
  GBP: { code: "GBP", symbol: "£", rateFromCny: 0.11, decimals: 0 },
  JPY: { code: "JPY", symbol: "¥", rateFromCny: 21.2, decimals: 0 },
  KRW: { code: "KRW", symbol: "₩", rateFromCny: 192, decimals: 0 },
  AUD: { code: "AUD", symbol: "A$", rateFromCny: 0.212, decimals: 0 },
  SGD: { code: "SGD", symbol: "S$", rateFromCny: 0.186, decimals: 0 },
};

export function normalizeCurrency(code?: string | null): CurrencyCode {
  if (!code) return "CNY";
  const upper = code.toUpperCase() as CurrencyCode;
  return upper in CURRENCY_TABLE ? upper : "CNY";
}

export function convertFromCny(amountCny: number, target: CurrencyCode): number {
  const meta = CURRENCY_TABLE[target];
  const raw = amountCny * meta.rateFromCny;
  return meta.decimals === 0 ? Math.round(raw) : Number(raw.toFixed(meta.decimals));
}

export function formatPriceFromCny(amountCny: number, target: CurrencyCode): string {
  const meta = CURRENCY_TABLE[target];
  const converted = convertFromCny(amountCny, target);
  return `${meta.symbol}${converted.toLocaleString("en-US")}`;
}
