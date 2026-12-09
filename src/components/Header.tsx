"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Briefcase,
  ChevronDown,
  Globe,
  LogOut,
  Menu,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
  X,
} from "lucide-react";
import { DICT, Locale } from "@/lib/i18n";
import { SUPPORTED_CURRENCIES, CurrencyCode } from "@/domain/currency";
import { useCurrency } from "@/components/CurrencyProvider";

interface HeaderProps {
  locale: Locale;
  user: {
    id: string;
    preferredName: string;
    email: string;
    role: string;
  } | null;
}

export function Header({ locale, user }: HeaderProps) {
  const dict = DICT[locale];
  const pathname = usePathname();
  const router = useRouter();
  const { currency, setCurrency } = useCurrency();
  const [mobileOpen, setMobileOpen] = useState(false);

  const otherLocale: Locale = locale === "en" ? "zh-CN" : "en";
  const switchedPath = pathname.startsWith(`/${locale}`)
    ? `/${otherLocale}${pathname.slice(locale.length + 1)}`
    : `/${otherLocale}`;

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setMobileOpen(false);
    router.refresh();
  };

  const navItems = [
    { href: `/${locale}/hosts`, label: dict.nav.hosts, highlight: false },
    { href: `/${locale}/planner`, label: dict.nav.planner, highlight: true },
    { href: `/${locale}/guides`, label: dict.nav.guides, highlight: false },
    { href: `/${locale}/how-it-works`, label: dict.nav.howItWorks, highlight: false },
    ...(user?.role === "TRAVELER"
      ? [{ href: `/${locale}/bookings`, label: dict.nav.bookings, highlight: false }]
      : []),
    ...(user?.role === "HOST"
      ? [{ href: `/${locale}/host-dashboard`, label: dict.nav.hostDashboard, highlight: false }]
      : []),
    ...(user?.role === "ADMIN"
      ? [{ href: `/${locale}/admin`, label: dict.nav.admin, highlight: false }]
      : []),
  ];

  const profileHref =
    user?.role === "ADMIN"
      ? `/${locale}/admin`
      : user?.role === "HOST"
      ? `/${locale}/host-dashboard`
      : `/${locale}/bookings`;

  return (
    <header className="sticky top-0 z-40 border-b border-[#E8E2D9] bg-[#FAF7F2]/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link
          href={`/${locale}`}
          className="flex shrink-0 items-center gap-2 text-2xl font-extrabold tracking-tight"
        >
          <span className="text-[#13224A]">Chin</span>
          <span className="-ml-2 text-[#2563EB]">Mate</span>
          {locale === "zh-CN" && (
            <span className="hidden rounded-full bg-[#EEF4FF] px-2.5 py-0.5 text-xs font-semibold text-[#2563EB] sm:inline-block">
              同行中国
            </span>
          )}
        </Link>

        <nav className="hidden items-center gap-1 lg:flex">
          {navItems.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium transition ${
                  item.highlight
                    ? active
                      ? "bg-[#2563EB] text-white"
                      : "bg-[#EEF4FF] text-[#2563EB] hover:bg-[#DBEAFE]"
                    : active
                    ? "bg-[#13224A]/10 text-[#13224A]"
                    : "text-[#4B587C] hover:bg-[#13224A]/5 hover:text-[#13224A]"
                }`}
              >
                {item.highlight && <Sparkles className="h-3.5 w-3.5" />}
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-2.5 lg:flex">
          <div className="relative">
            <select
              aria-label="Currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="clean-select cursor-pointer rounded-full border border-[#E8E2D9] bg-white py-1.5 pl-3 pr-7 text-xs font-semibold text-[#13224A] focus:border-[#2563EB] focus:outline-none"
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#4B587C]" />
          </div>

          <Link
            href={switchedPath}
            className="inline-flex items-center gap-1 rounded-full border border-[#E8E2D9] bg-white px-3 py-1.5 text-xs font-semibold text-[#13224A] transition hover:border-[#2563EB]"
          >
            <Globe className="h-3.5 w-3.5 text-[#2563EB]" />
            {locale === "en" ? "中文" : "EN"}
          </Link>

          {user ? (
            <div className="flex items-center gap-2">
              <Link
                href={profileHref}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E8E2D9] bg-white px-3 py-1.5 text-xs font-semibold text-[#13224A] hover:border-[#2563EB]"
              >
                {user.role === "ADMIN" ? (
                  <ShieldCheck className="h-3.5 w-3.5 text-[#2563EB]" />
                ) : user.role === "HOST" ? (
                  <Briefcase className="h-3.5 w-3.5 text-amber-600" />
                ) : (
                  <UserIcon className="h-3.5 w-3.5 text-[#2563EB]" />
                )}
                <span className="max-w-[110px] truncate">{user.preferredName}</span>
              </Link>
              <Link
                href={`/${locale}/login`}
                className="rounded-full border border-[#E8E2D9] px-2.5 py-1.5 text-[11px] font-semibold text-[#4B587C] hover:border-[#2563EB] hover:text-[#2563EB]"
              >
                {locale === "zh-CN" ? "切身份" : "Switch"}
              </Link>
              <button
                onClick={handleLogout}
                title={dict.nav.logout}
                className="rounded-full p-2 text-[#4B587C] hover:bg-[#13224A]/5 hover:text-[#13224A]"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <Link
              href={`/${locale}/login`}
              className="rounded-full bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#1D4ED8]"
            >
              {dict.nav.login}
            </Link>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          aria-label="Toggle menu"
          className="inline-flex items-center justify-center rounded-xl border border-[#E8E2D9] bg-white p-2 text-[#13224A] lg:hidden"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="border-t border-[#E8E2D9] bg-white px-4 pb-5 pt-3 lg:hidden">
          <div className="flex flex-col gap-1.5">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-semibold ${
                  item.highlight
                    ? "bg-[#EEF4FF] text-[#2563EB]"
                    : "text-[#13224A] hover:bg-[#FAF7F2]"
                }`}
              >
                {item.highlight && <Sparkles className="h-4 w-4" />}
                {item.label}
              </Link>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-[#E8E2D9] pt-4">
            <Link
              href={switchedPath}
              onClick={() => setMobileOpen(false)}
              className="inline-flex items-center gap-1 rounded-full border border-[#E8E2D9] bg-[#FAF7F2] px-3 py-1.5 text-xs font-semibold text-[#13224A]"
            >
              <Globe className="h-3.5 w-3.5 text-[#2563EB]" />
              {locale === "en" ? "切换到中文" : "Switch to English"}
            </Link>
            <Link
              href={`/${locale}/login`}
              onClick={() => setMobileOpen(false)}
              className="ml-auto rounded-full bg-[#2563EB] px-4 py-1.5 text-xs font-semibold text-white"
            >
              {dict.nav.login}
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
