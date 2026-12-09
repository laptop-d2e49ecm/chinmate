import React from "react";
import { notFound } from "next/navigation";
import { LOCALES, Locale } from "@/lib/i18n";
import { getCurrentUser } from "@/lib/auth";
import { CurrencyProvider } from "@/components/CurrencyProvider";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { ConciergeWidget } from "@/components/ConciergeWidget";
import { CookieConsentBanner } from "@/components/CookieConsentBanner";

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!(LOCALES as readonly string[]).includes(locale)) {
    notFound();
  }
  const typedLocale = locale as Locale;
  const user = await getCurrentUser();

  return (
    <CurrencyProvider>
      <div className="flex min-h-screen flex-col">
        <Header locale={typedLocale} user={user} />
        <main className="flex-1">{children}</main>
        <Footer locale={typedLocale} />
        <ConciergeWidget locale={typedLocale} />
        <CookieConsentBanner locale={typedLocale} />
      </div>
    </CurrencyProvider>
  );
}
