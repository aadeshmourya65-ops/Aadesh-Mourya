import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_LANGUAGE,
  getLanguageOption,
  isSupportedLanguage,
  LANGUAGE_CONFIRMED_KEY,
  LANGUAGE_STORAGE_KEY,
  LanguageCode,
  LanguageOption,
} from './languages';
import { LiveUiTranslator } from './LiveUiTranslator';
import { ensureLocaleLoaded, getActiveDict, subscribeLocaleLoads } from './localeRegistry';
import { en, TranslationKey } from './translations/en';

export type TemplateVars = Record<string, string | number>;

function interpolate(template: string, vars?: TemplateVars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, key) =>
    vars[key] !== undefined && vars[key] !== null ? String(vars[key]) : match
  );
}

export function getStoredLanguage(): LanguageCode {
  if (typeof window === 'undefined') return DEFAULT_LANGUAGE;
  try {
    const raw = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isSupportedLanguage(raw) ? raw : DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

export function isLanguageConfirmed(): boolean {
  return true;
}

let activeLanguageRef: LanguageCode = getStoredLanguage();

export function getActiveLanguage(): LanguageCode {
  return activeLanguageRef;
}

export function translateByKey(
  key: TranslationKey,
  vars?: TemplateVars,
  lang?: LanguageCode
): string {
  const effectiveLang = lang ?? activeLanguageRef;
  const dict = getActiveDict(effectiveLang);
  const template = dict[key] || en[key] || key;
  return interpolate(template, vars);
}

interface LanguageContextValue {
  language: LanguageCode;
  isHi: boolean;
  languageInfo: LanguageOption;
  needsOnboarding: boolean;
  isSelectorOpen: boolean;
  setLanguage: (code: LanguageCode) => void;
  syncLanguageFromProfile: (preferredLanguage?: LanguageCode | string | null) => void;
  openLanguageSelector: () => void;
  closeLanguageSelector: () => void;
  t: (key: TranslationKey, vars?: TemplateVars) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<LanguageCode>(() => {
    const initial = getStoredLanguage();
    activeLanguageRef = initial;
    return initial;
  });
  const [bundleVersion, setBundleVersion] = useState(0);
  const [isSelectorOpen, setIsSelectorOpen] = useState(false);

  useEffect(() => subscribeLocaleLoads(() => setBundleVersion((v) => v + 1)), []);

  const applyLanguage = useCallback((code: LanguageCode) => {
    activeLanguageRef = code;
    void ensureLocaleLoaded(code);
    setLanguageState(code);
    if (typeof document !== 'undefined') {
      document.documentElement.lang = code;
    }
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, code);
      window.localStorage.setItem(LANGUAGE_CONFIRMED_KEY, 'true');
    } catch {
      // Ignore storage write errors
    }
  }, []);

  useEffect(() => {
    activeLanguageRef = language;
    void ensureLocaleLoaded(language);
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
      document.title = translateByKey('app.docTitle', undefined, language);
    }
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
      window.localStorage.setItem(LANGUAGE_CONFIRMED_KEY, 'true');
    } catch {
      // Ignore storage write errors
    }
  }, [language, bundleVersion]);

  const setLanguage = useCallback(
    (code: LanguageCode) => {
      if (!isSupportedLanguage(code)) return;
      applyLanguage(code);
    },
    [applyLanguage]
  );

  const syncLanguageFromProfile = useCallback(
    (preferredLanguage?: LanguageCode | string | null) => {
      if (isSupportedLanguage(preferredLanguage)) {
        applyLanguage(preferredLanguage);
      }
    },
    [applyLanguage]
  );

  const openLanguageSelector = useCallback(() => setIsSelectorOpen(true), []);
  const closeLanguageSelector = useCallback(() => setIsSelectorOpen(false), []);

  const t = useCallback(
    (key: TranslationKey, vars?: TemplateVars) => {
      void bundleVersion;
      return translateByKey(key, vars, language);
    },
    [language, bundleVersion]
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      isHi: language === 'hi',
      languageInfo: getLanguageOption(language),
      needsOnboarding: false,
      isSelectorOpen,
      setLanguage,
      syncLanguageFromProfile,
      openLanguageSelector,
      closeLanguageSelector,
      t,
    }),
    [
      language,
      isSelectorOpen,
      setLanguage,
      syncLanguageFromProfile,
      openLanguageSelector,
      closeLanguageSelector,
      t,
    ]
  );

  return (
    <LanguageContext.Provider value={value}>
      <LiveUiTranslator language={language} />
      {children}
    </LanguageContext.Provider>
  );
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    const fallbackLang = activeLanguageRef || DEFAULT_LANGUAGE;
    return {
      language: fallbackLang,
      isHi: fallbackLang === 'hi',
      languageInfo: getLanguageOption(fallbackLang),
      needsOnboarding: false,
      isSelectorOpen: false,
      setLanguage: () => undefined,
      syncLanguageFromProfile: () => undefined,
      openLanguageSelector: () => undefined,
      closeLanguageSelector: () => undefined,
      t: (key, vars) => translateByKey(key, vars, fallbackLang),
    };
  }
  return ctx;
}
