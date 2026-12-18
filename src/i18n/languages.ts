export type LanguageCode =
  | 'en'
  | 'hi'
  | 'pa'
  | 'mr'
  | 'gu'
  | 'ta'
  | 'te'
  | 'kn'
  | 'ml'
  | 'bn'
  | 'or'
  | 'as'
  | 'ur'
  | 'ne'
  | 'kok'
  | 'mai'
  | 'sa'
  | 'sd'
  | 'mni'
  | 'brx'
  | 'doi'
  | 'ks'
  | 'sat';

export interface LanguageOption {
  code: LanguageCode;
  nativeName: string;
  englishName: string;
  hindiName: string;
  scriptName: string;
  regionHint: string;
  localeCode: string;
  rtl?: boolean;
}

export const DEFAULT_LANGUAGE: LanguageCode = 'en';
export const LANGUAGE_STORAGE_KEY = 'opg_marts_language';
export const LANGUAGE_CONFIRMED_KEY = 'opg_marts_language_confirmed';

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  {
    code: 'en',
    nativeName: 'English',
    englishName: 'English',
    hindiName: 'अंग्रेज़ी',
    scriptName: 'Latin',
    regionHint: 'All India · Default',
    localeCode: 'en-IN',
  },
  {
    code: 'hi',
    nativeName: 'हिन्दी',
    englishName: 'Hindi',
    hindiName: 'हिन्दी',
    scriptName: 'Devanagari',
    regionHint: 'North & Central India',
    localeCode: 'hi-IN',
  },
  {
    code: 'pa',
    nativeName: 'ਪੰਜਾਬੀ',
    englishName: 'Punjabi',
    hindiName: 'पंजाबी',
    scriptName: 'Gurmukhi',
    regionHint: 'Punjab · Chandigarh',
    localeCode: 'pa-IN',
  },
  {
    code: 'mr',
    nativeName: 'मराठी',
    englishName: 'Marathi',
    hindiName: 'मराठी',
    scriptName: 'Devanagari',
    regionHint: 'Maharashtra · Goa',
    localeCode: 'mr-IN',
  },
  {
    code: 'gu',
    nativeName: 'ગુજરાતી',
    englishName: 'Gujarati',
    hindiName: 'गुजराती',
    scriptName: 'Gujarati',
    regionHint: 'Gujarat · Daman & Diu',
    localeCode: 'gu-IN',
  },
  {
    code: 'ta',
    nativeName: 'தமிழ்',
    englishName: 'Tamil',
    hindiName: 'तमिल',
    scriptName: 'Tamil',
    regionHint: 'Tamil Nadu · Puducherry',
    localeCode: 'ta-IN',
  },
  {
    code: 'te',
    nativeName: 'తెలుగు',
    englishName: 'Telugu',
    hindiName: 'तेलुगु',
    scriptName: 'Telugu',
    regionHint: 'Andhra Pradesh · Telangana',
    localeCode: 'te-IN',
  },
  {
    code: 'kn',
    nativeName: 'ಕನ್ನಡ',
    englishName: 'Kannada',
    hindiName: 'कन्नड़',
    scriptName: 'Kannada',
    regionHint: 'Karnataka',
    localeCode: 'kn-IN',
  },
  {
    code: 'ml',
    nativeName: 'മലയാളം',
    englishName: 'Malayalam',
    hindiName: 'मलयालम',
    scriptName: 'Malayalam',
    regionHint: 'Kerala · Lakshadweep',
    localeCode: 'ml-IN',
  },
  {
    code: 'bn',
    nativeName: 'বাংলা',
    englishName: 'Bengali',
    hindiName: 'बंगाली',
    scriptName: 'Bengali',
    regionHint: 'West Bengal · Tripura',
    localeCode: 'bn-IN',
  },
  {
    code: 'or',
    nativeName: 'ଓଡ଼ିଆ',
    englishName: 'Odia',
    hindiName: 'ओड़िया',
    scriptName: 'Odia',
    regionHint: 'Odisha',
    localeCode: 'or-IN',
  },
  {
    code: 'as',
    nativeName: 'অসমীয়া',
    englishName: 'Assamese',
    hindiName: 'असमिया',
    scriptName: 'Assamese',
    regionHint: 'Assam',
    localeCode: 'as-IN',
  },
  {
    code: 'ur',
    nativeName: 'اردو',
    englishName: 'Urdu',
    hindiName: 'उर्दू',
    scriptName: 'Perso-Arabic',
    regionHint: 'Pan-India Scheduled',
    localeCode: 'ur-IN',
    rtl: true,
  },
  {
    code: 'ne',
    nativeName: 'नेपाली',
    englishName: 'Nepali',
    hindiName: 'नेपाली',
    scriptName: 'Devanagari',
    regionHint: 'Sikkim · Darjeeling',
    localeCode: 'ne-IN',
  },
  {
    code: 'kok',
    nativeName: 'कोंकणी',
    englishName: 'Konkani',
    hindiName: 'कोंकणी',
    scriptName: 'Devanagari',
    regionHint: 'Goa · Konkan Coast',
    localeCode: 'kok-IN',
  },
  {
    code: 'mai',
    nativeName: 'मैथिली',
    englishName: 'Maithili',
    hindiName: 'मैथिली',
    scriptName: 'Devanagari',
    regionHint: 'Bihar · Mithila',
    localeCode: 'mai-IN',
  },
  {
    code: 'sa',
    nativeName: 'संस्कृतम्',
    englishName: 'Sanskrit',
    hindiName: 'संस्कृत',
    scriptName: 'Devanagari',
    regionHint: 'Classical Indian Language',
    localeCode: 'sa-IN',
  },
  {
    code: 'sd',
    nativeName: 'سنڌي · सिन्धी',
    englishName: 'Sindhi',
    hindiName: 'सिन्धी',
    scriptName: 'Arabic / Devanagari',
    regionHint: 'Gujarat · Maharashtra · Rajasthan',
    localeCode: 'sd-IN',
    rtl: true,
  },
  {
    code: 'mni',
    nativeName: 'ꯃꯩꯇꯩꯂꯣꯟ',
    englishName: 'Manipuri (Meitei)',
    hindiName: 'मणिपुरी (मैतै)',
    scriptName: 'Meetei Mayek',
    regionHint: 'Manipur',
    localeCode: 'mni-IN',
  },
  {
    code: 'brx',
    nativeName: 'बड़ो',
    englishName: 'Bodo',
    hindiName: 'बोडो',
    scriptName: 'Devanagari',
    regionHint: 'Bodoland · Assam',
    localeCode: 'brx-IN',
  },
  {
    code: 'doi',
    nativeName: 'डोगरी',
    englishName: 'Dogri',
    hindiName: 'डोगरी',
    scriptName: 'Devanagari',
    regionHint: 'Jammu · Himachal',
    localeCode: 'doi-IN',
  },
  {
    code: 'ks',
    nativeName: 'کٲشُر · कॉशुर',
    englishName: 'Kashmiri',
    hindiName: 'कश्मीरी',
    scriptName: 'Perso-Arabic / Devanagari',
    regionHint: 'Kashmir Valley',
    localeCode: 'ks-IN',
    rtl: true,
  },
  {
    code: 'sat',
    nativeName: 'ᱥᱟᱱᱛᱟᱲᱤ',
    englishName: 'Santali',
    hindiName: 'संताली',
    scriptName: 'Ol Chiki',
    regionHint: 'Jharkhand · Odisha · Bengal',
    localeCode: 'sat-IN',
  },
];

export const SUPPORTED_LANGUAGE_CODES: LanguageCode[] = SUPPORTED_LANGUAGES.map((l) => l.code);

const SUPPORTED_SET = new Set<string>(SUPPORTED_LANGUAGE_CODES);

export function isSupportedLanguage(code: string | null | undefined): code is LanguageCode {
  return typeof code === 'string' && SUPPORTED_SET.has(code);
}

export function getLanguageOption(code?: LanguageCode): LanguageOption {
  return SUPPORTED_LANGUAGES.find((item) => item.code === code) || SUPPORTED_LANGUAGES[0];
}
