import type { LanguageCode } from './languages';
import type { LocaleBundle } from './translations/localeTypes';
import { en, type TranslationDict } from './translations/en';
import { hi } from './translations/hi';

const bundleCache = new Map<LanguageCode, LocaleBundle>();
const bundleLoaders = new Map<LanguageCode, Promise<LocaleBundle | null>>();
const listeners = new Set<() => void>();

export function subscribeLocaleLoads(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function notifyLocaleLoads() {
  for (const cb of listeners) {
    try {
      cb();
    } catch {
      // Ignore listener errors
    }
  }
}

async function importLocaleModule(code: LanguageCode): Promise<LocaleBundle | null> {
  switch (code) {
    case 'pa':
      return (await import('./translations/locales/pa')).default;
    case 'mr':
      return (await import('./translations/locales/mr')).default;
    case 'gu':
      return (await import('./translations/locales/gu')).default;
    case 'ta':
      return (await import('./translations/locales/ta')).default;
    case 'te':
      return (await import('./translations/locales/te')).default;
    case 'kn':
      return (await import('./translations/locales/kn')).default;
    case 'ml':
      return (await import('./translations/locales/ml')).default;
    case 'bn':
      return (await import('./translations/locales/bn')).default;
    case 'or':
      return (await import('./translations/locales/or')).default;
    case 'as':
      return (await import('./translations/locales/as')).default;
    case 'ur':
      return (await import('./translations/locales/ur')).default;
    case 'ne':
      return (await import('./translations/locales/ne')).default;
    case 'kok':
      return (await import('./translations/locales/kok')).default;
    case 'mai':
      return (await import('./translations/locales/mai')).default;
    case 'sa':
      return (await import('./translations/locales/sa')).default;
    case 'sd':
      return (await import('./translations/locales/sd')).default;
    case 'mni':
      return (await import('./translations/locales/mni')).default;
    case 'brx':
      return (await import('./translations/locales/brx')).default;
    case 'doi':
      return (await import('./translations/locales/doi')).default;
    case 'ks':
      return (await import('./translations/locales/ks')).default;
    case 'sat':
      return (await import('./translations/locales/sat')).default;
    default:
      return null;
  }
}

export function getLoadedLocaleBundle(code: LanguageCode): LocaleBundle | null {
  return bundleCache.get(code) || null;
}

export async function ensureLocaleLoaded(code: LanguageCode): Promise<LocaleBundle | null> {
  if (code === 'en' || code === 'hi') return null;
  const cached = bundleCache.get(code);
  if (cached) return cached;
  const inflight = bundleLoaders.get(code);
  if (inflight) return inflight;

  const loader = importLocaleModule(code)
    .then((bundle) => {
      if (bundle) {
        bundleCache.set(code, bundle);
        notifyLocaleLoads();
      }
      return bundle;
    })
    .catch((err) => {
      console.warn(`Failed to load locale bundle for ${code}:`, err);
      return null;
    })
    .finally(() => {
      bundleLoaders.delete(code);
    });

  bundleLoaders.set(code, loader);
  return loader;
}

export function getActiveDict(code: LanguageCode): TranslationDict {
  if (code === 'en') return en;
  if (code === 'hi') return hi;
  return bundleCache.get(code)?.dict || en;
}

export function getLocalizedValueFromBundle(
  code: LanguageCode,
  section: 'categories' | 'units' | 'phrases',
  key: string
): string | undefined {
  if (code === 'en' || code === 'hi') return undefined;
  return bundleCache.get(code)?.[section]?.[key];
}
