import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  DICTIONARIES,
  isUiRtl,
  loadSavedCurrency,
  loadSavedUiLanguage,
  saveCurrency,
  saveUiLanguage,
  type CurrencyCode,
  type TranslationDict,
  type UiLanguage,
} from '../lib/i18n';

interface I18nContextValue {
  uiLang: UiLanguage;
  setUiLang: (lang: UiLanguage) => void;
  currency: CurrencyCode;
  setCurrency: (currency: CurrencyCode) => void;
  isRtlUi: boolean;
  t: TranslationDict;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [uiLang, setUiLangState] = useState<UiLanguage>(() => loadSavedUiLanguage());
  const [currency, setCurrencyState] = useState<CurrencyCode>(() => loadSavedCurrency());

  const rtl = isUiRtl(uiLang);

  useEffect(() => {
    try {
      if (typeof document !== 'undefined' && document.documentElement) {
        document.documentElement.lang = uiLang;
        document.documentElement.dir = rtl ? 'rtl' : 'ltr';
      }
    } catch {
      // ignore
    }
  }, [uiLang, rtl]);

  const setUiLang = (lang: UiLanguage) => {
    setUiLangState(lang);
    saveUiLanguage(lang);
  };

  const setCurrency = (curr: CurrencyCode) => {
    setCurrencyState(curr);
    saveCurrency(curr);
  };

  const value = useMemo<I18nContextValue>(
    () => ({
      uiLang,
      setUiLang,
      currency,
      setCurrency,
      isRtlUi: rtl,
      t: DICTIONARIES[uiLang] ?? DICTIONARIES.en,
    }),
    [uiLang, currency, rtl]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used inside I18nProvider');
  }
  return ctx;
}
