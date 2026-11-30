import { createContext, useContext, useMemo, type ReactNode } from 'react';

import type { RegionId } from '../constants/regions';
import { zhHant } from './locales/zh-Hant';
import type { Locale, TranslationDictionary, TranslationParams } from './types';

const DEFAULT_LOCALE: Locale = 'zh-Hant';

const dictionaries: Record<Locale, TranslationDictionary> = {
  'zh-Hant': zhHant,
};

function getNestedValue(dictionary: TranslationDictionary, key: string): string | undefined {
  const value = key.split('.').reduce<unknown>((current, segment) => {
    if (current && typeof current === 'object' && segment in current) {
      return (current as Record<string, unknown>)[segment];
    }
    return undefined;
  }, dictionary);

  return typeof value === 'string' ? value : undefined;
}

function interpolate(template: string, params?: TranslationParams): string {
  if (!params) {
    return template;
  }
  return template.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(params[name] ?? ''));
}

type I18nContextValue = {
  locale: Locale;
  t: (key: string, params?: TranslationParams) => string;
  getRegionLabel: (regionId: RegionId) => string;
  getPrefectureLabel: (prefecture: string) => string;
};

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const value = useMemo<I18nContextValue>(() => {
    const dictionary = dictionaries[DEFAULT_LOCALE];
    return {
      locale: DEFAULT_LOCALE,
      t: (key, params) => interpolate(getNestedValue(dictionary, key) ?? key, params),
      getRegionLabel: (regionId) => dictionary.region[regionId] ?? regionId,
      getPrefectureLabel: (prefecture) => dictionary.prefecture[prefecture] ?? prefecture,
    };
  }, []);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const value = useContext(I18nContext);
  if (!value) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return value;
}
