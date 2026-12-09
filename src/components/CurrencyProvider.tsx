"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import {
  CurrencyCode,
  formatPriceFromCny,
  normalizeCurrency,
} from "@/domain/currency";

interface CurrencyContextValue {
  currency: CurrencyCode;
  setCurrency: (code: CurrencyCode) => void;
  formatPrice: (amountCny: number) => string;
}

const CurrencyContext = createContext<CurrencyContextValue>({
  currency: "CNY",
  setCurrency: () => {},
  formatPrice: (cny) => formatPriceFromCny(cny, "CNY"),
});

export function CurrencyProvider({ children }: { children: React.ReactNode }) {
  const [currency, setCurrencyState] = useState<CurrencyCode>("CNY");

  useEffect(() => {
    const saved = window.localStorage.getItem("chinmate_currency");
    if (saved) {
      setCurrencyState(normalizeCurrency(saved));
    }
  }, []);

  const setCurrency = (code: CurrencyCode) => {
    setCurrencyState(code);
    window.localStorage.setItem("chinmate_currency", code);
  };

  return (
    <CurrencyContext.Provider
      value={{
        currency,
        setCurrency,
        formatPrice: (amountCny) => formatPriceFromCny(amountCny, currency),
      }}
    >
      {children}
    </CurrencyContext.Provider>
  );
}

export function useCurrency() {
  return useContext(CurrencyContext);
}
