"use client";

import * as React from "react";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { gql, useSubscription } from "@apollo/client";
import { usePathname } from "next/navigation";

type I18nContextValue = {
  locale: Locale;
  translate: (key: string) => string;
  setLocale: (locale: Locale) => void;
  overrides: Record<string, string>;
};

const TRANSLATION_UPDATED_SUBSCRIPTION = gql`
  subscription OnTranslationUpdated {
    translationUpdated {
      key
      locale
      value
    }
  }
`;

const I18nContext = React.createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [locale, setLocaleState] = React.useState<Locale>(DEFAULT_LOCALE);
  const [overrides, setOverrides] = React.useState<Record<string, string>>({});
  const dictionary = getDictionary(locale);

  // Define public routes that don't need real-time translation updates (SSE)
  // This prevents unauthenticated SSE connection attempts on the login page
  const isPublicRoute = React.useMemo(() => {
    if (!pathname) return false;
    return (
      pathname.startsWith("/login") ||
      pathname.startsWith("/forgot-password") ||
      pathname.startsWith("/reset-password") ||
      pathname.startsWith("/setup-password") ||
      pathname.startsWith("/force-change-password") ||
      pathname.startsWith("/privacy") ||
      pathname.startsWith("/terms") ||
      pathname.startsWith("/transfer")
    );
  }, [pathname]);

  // Initial Hydration
  React.useEffect(() => {
    async function hydrate() {
      try {
        const response = await fetch(`/api/i18n/${locale}/overrides`);
        if (response.ok) {
          const data = await response.json();
          setOverrides(data);
        }
      } catch (error) {
        console.error("Failed to hydrate translations:", error);
      }
    }
    hydrate();
  }, [locale]);

  // Real-time updates via Subscription - Only on authenticated routes
  const { data: subData } = useSubscription(TRANSLATION_UPDATED_SUBSCRIPTION, {
    skip: isPublicRoute,
  });

  React.useEffect(() => {
    if (subData?.translationUpdated) {
      const { key, locale: updateLocale, value } = subData.translationUpdated;
      if (updateLocale === locale) {
        setOverrides((prev) => {
          const next = { ...prev };
          if (value === null) {
            delete next[key];
          } else {
            next[key] = value;
          }
          return next;
        });
      }
    }
  }, [subData, locale]);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = window.localStorage.getItem("locale");
    if (stored) setLocaleState(stored);
  }, []);

  function setLocale(next: Locale) {
    setLocaleState(next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("locale", next);
    }
  }

  function translate(path: string): string {
    // Check dynamic overrides first (Performance: O(1))
    // We check if the key exists in overrides, even if the value is an empty string
    if (Object.prototype.hasOwnProperty.call(overrides, path)) {
      return overrides[path];
    }

    // Fallback to static dictionary (Nested traversal)
    const parts = path.split(".");
    let current: any = dictionary;

    for (const part of parts) {
      if (current && Object.prototype.hasOwnProperty.call(current, part)) {
        current = current[part];
      } else {
        return path;
      }
    }

    return typeof current === "string" ? current : path;
  }

  return (
    <I18nContext.Provider value={{ locale, translate, setLocale, overrides }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  const context = React.useContext(I18nContext);
  if (!context) {
    // Return default implementation for SSR/build time
    return {
      locale: DEFAULT_LOCALE,
      translate: (key: string) => key,
      setLocale: () => {},
    };
  }
  return context;
}
