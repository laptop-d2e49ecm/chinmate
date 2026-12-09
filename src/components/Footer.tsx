"use client";

import React from "react";
import Link from "next/link";
import { DICT, Locale } from "@/lib/i18n";
import { useCurrency } from "@/components/CurrencyProvider";

export function Footer({ locale }: { locale: Locale }) {
  const dict = DICT[locale];
  const { currency } = useCurrency();
  const isZh = locale === "zh-CN";

  return (
    <footer className="mt-20 border-t border-[#E8E2D9] bg-white">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-8 md:grid-cols-4">
          <div className="md:col-span-2">
            <div className="text-xl font-extrabold tracking-tight">
              <span className="text-[#13224A]">Chin</span>
              <span className="text-[#2563EB]">Mate</span>
            </div>
            <p className="mt-2 text-sm font-medium text-[#13224A]">{dict.brandTag}</p>
            <p className="mt-3 max-w-md text-xs leading-relaxed text-[#4B587C]">
              {dict.footer.disclaimer}
            </p>
            <p className="mt-2 text-xs text-[#4B587C]">
              {dict.footer.settledNote} ({isZh ? "当前展示币种" : "Display currency"}:{" "}
              <strong className="text-[#13224A]">{currency}</strong>)
            </p>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#13224A]">
              {isZh ? "首批 3 座精选城市" : "3 Launch Cities"}
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-[#4B587C]">
              <li>
                <Link href={`/${locale}/cities/shanghai`} className="hover:text-[#2563EB]">
                  {isZh ? "上海 · Shanghai" : "Shanghai"}
                </Link>
              </li>
              <li>
                <Link href={`/${locale}/cities/beijing`} className="hover:text-[#2563EB]">
                  {isZh ? "北京 · Beijing" : "Beijing"}
                </Link>
              </li>
              <li>
                <Link href={`/${locale}/cities/changsha`} className="hover:text-[#2563EB]">
                  {isZh ? "长沙 · Changsha" : "Changsha"}
                </Link>
              </li>
              <li>
                <Link href={`/${locale}/planner`} className="hover:text-[#2563EB]">
                  {dict.nav.planner}
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#13224A]">
              {isZh ? "担保托管与规则" : "Trust & Escrow"}
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-[#4B587C]">
              <li>
                <Link href={`/${locale}/how-it-works`} className="hover:text-[#2563EB]">
                  {dict.footer.howItWorks}
                </Link>
              </li>
              <li>
                <Link href={`/${locale}/safety`} className="hover:text-[#2563EB]">
                  {dict.footer.safety}
                </Link>
              </li>
              <li>
                <Link href={`/${locale}/refund-policy`} className="hover:text-[#2563EB]">
                  {dict.footer.refund}
                </Link>
              </li>
              <li>
                <Link href={`/${locale}/terms`} className="hover:text-[#2563EB]">
                  {dict.footer.terms}
                </Link>
              </li>
              <li>
                <Link href={`/${locale}/privacy`} className="hover:text-[#2563EB]">
                  {dict.footer.privacy}
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-2 border-t border-[#E8E2D9] pt-6 text-xs text-[#4B587C] sm:flex-row sm:items-center">
          <span>© 2026 ChinMate v1.3 · Local Host Matching · 30% Deposit + Platform Escrow</span>
          <span>hello@chinmate.demo · 15-Min Ops Alert & 12h Concierge SLA</span>
        </div>
      </div>
    </footer>
  );
}
