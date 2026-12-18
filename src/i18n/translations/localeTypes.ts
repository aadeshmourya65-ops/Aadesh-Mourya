import type { LanguageCode } from '../languages';
import type { TranslationDict } from './en';

export interface LocaleBundle {
  dict: TranslationDict;
  categories: Record<string, string>;
  units: Record<string, string>;
  phrases: Record<string, string>;
}

export type LazyLocaleCode = Exclude<LanguageCode, 'en' | 'hi'>;
