export {
  DEFAULT_LANGUAGE,
  LANGUAGE_CONFIRMED_KEY,
  LANGUAGE_STORAGE_KEY,
  SUPPORTED_LANGUAGE_CODES,
  SUPPORTED_LANGUAGES,
  getLanguageOption,
  isSupportedLanguage,
  type LanguageCode,
  type LanguageOption,
} from './languages';

export {
  LanguageProvider,
  getActiveLanguage,
  getStoredLanguage,
  isLanguageConfirmed,
  translateByKey,
  useLanguage,
  type TemplateVars,
} from './LanguageContext';

export {
  ensureLocaleLoaded,
  getLoadedLocaleBundle,
  getLocalizedValueFromBundle,
} from './localeRegistry';

export {
  getLocalizedCategoryLabel,
  translateAccountStatus,
  translateComplaintCategory,
  translateComplaintStatus,
  translateKycStatus,
  translateOrderStatus,
  translatePaymentMethodLabel,
  translatePaymentStatusLabel,
  translateProjectStatus,
  translateRoleLabel,
  translateSubscriptionStatus,
  translateTimelineStepLabel,
  translateWholesaleOrderStatus,
} from './domainLabels';

export { type TranslationDict, type TranslationKey } from './translations/en';
