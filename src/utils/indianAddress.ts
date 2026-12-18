export const INDIAN_STATE_ALIASES: Record<string, string> = {
  up: 'Uttar Pradesh',
  'u.p': 'Uttar Pradesh',
  'u.p.': 'Uttar Pradesh',
  'uttar pradesh': 'Uttar Pradesh',
  rj: 'Rajasthan',
  raj: 'Rajasthan',
  rajasthan: 'Rajasthan',
  br: 'Bihar',
  bihar: 'Bihar',
  mp: 'Madhya Pradesh',
  'm.p': 'Madhya Pradesh',
  'm.p.': 'Madhya Pradesh',
  'madhya pradesh': 'Madhya Pradesh',
  mh: 'Maharashtra',
  maharashtra: 'Maharashtra',
  uk: 'Uttarakhand',
  ua: 'Uttarakhand',
  uttarakhand: 'Uttarakhand',
  dl: 'Delhi',
  ncr: 'Delhi',
  delhi: 'Delhi',
  'new delhi': 'Delhi',
  hr: 'Haryana',
  haryana: 'Haryana',
  pb: 'Punjab',
  punjab: 'Punjab',
  gj: 'Gujarat',
  gujarat: 'Gujarat',
  wb: 'West Bengal',
  'west bengal': 'West Bengal',
  tn: 'Tamil Nadu',
  'tamil nadu': 'Tamil Nadu',
  ka: 'Karnataka',
  karnataka: 'Karnataka',
  kl: 'Kerala',
  kerala: 'Kerala',
  ap: 'Andhra Pradesh',
  'andhra pradesh': 'Andhra Pradesh',
  ts: 'Telangana',
  tg: 'Telangana',
  telangana: 'Telangana',
  or: 'Odisha',
  od: 'Odisha',
  odisha: 'Odisha',
  orissa: 'Odisha',
  jh: 'Jharkhand',
  jharkhand: 'Jharkhand',
  cg: 'Chhattisgarh',
  ct: 'Chhattisgarh',
  chhattisgarh: 'Chhattisgarh',
  as: 'Assam',
  assam: 'Assam',
  hp: 'Himachal Pradesh',
  'himachal pradesh': 'Himachal Pradesh',
  jk: 'Jammu and Kashmir',
  'jammu and kashmir': 'Jammu and Kashmir',
  ga: 'Goa',
  goa: 'Goa',
  tr: 'Tripura',
  tripura: 'Tripura',
  mn: 'Manipur',
  manipur: 'Manipur',
  ml: 'Meghalaya',
  meghalaya: 'Meghalaya',
  mz: 'Mizoram',
  mizoram: 'Mizoram',
  nl: 'Nagaland',
  nagaland: 'Nagaland',
  sk: 'Sikkim',
  sikkim: 'Sikkim',
  ar: 'Arunachal Pradesh',
  'arunachal pradesh': 'Arunachal Pradesh',
  ch: 'Chandigarh',
  chandigarh: 'Chandigarh',
  py: 'Puducherry',
  puducherry: 'Puducherry',
  la: 'Ladakh',
  ladakh: 'Ladakh',
};

export function normalizeDevanagariDigits(input: string): string {
  return String(input || '').trim();
}

export function normalizeIndianState(rawState: string): string {
  const cleaned = String(rawState || '')
    .trim()
    .replace(/\.+$/, '')
    .replace(/\s+/g, ' ');
  if (!cleaned) return '';
  return INDIAN_STATE_ALIASES[cleaned.toLowerCase()] || cleaned;
}

const ENGLISH_PLACE_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\bfateh?\s*ganj\s+(?:best|west)\b/gi, 'Fatehganj West'],
  [/\bfat[eh]{1,2}\s*ganj\s+(?:best|west)\b/gi, 'Fatehganj West'],
  [/\bfateh?\s*ganj\s+(?:east)\b/gi, 'Fatehganj East'],
  [/\bfateh?\s*gunj\b/gi, 'Fatehganj'],
  [/\bfatheganj\b/gi, 'Fatehganj'],
  [/\b(?:bareli|barelly|bareily|bareilley)\b/gi, 'Bareilly'],
  [/\bbhitora\b/gi, 'Bhitaura'],
  [/\b(?:unasee|unsi|oonasi)\b/gi, 'Unasi'],
  [/\b(?:mirganj|meer\s*gunj)\b/gi, 'Meerganj'],
  [/\b(?:parvaria|parwaria|parwariyaa)\b/gi, 'Parwariya'],
  [/\b(?:khatausa|khatosa)\b/gi, 'Khatose'],
  [/\bfareedpur\b/gi, 'Faridpur'],
  [/\bbaheree\b/gi, 'Baheri'],
  [/\bnawabgunj\b/gi, 'Nawabganj'],
];

export function transliterateDevanagari(text: string): string {
  return String(text || '');
}

export function normalizeIndianAddressForSearch(raw: string): string {
  let out = String(raw || '').trim();
  if (!out) return '';

  for (const [pattern, replacement] of ENGLISH_PLACE_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }

  out = out.replace(
    /\b(u\.?p\.?|rj|raj|br|m\.?p\.?|mh|uk|ua|dl|hr|pb|gj|wb|tn|ka|kl|ap|ts|tg|or|od|jh|cg|ct|as|hp|jk)\b/gi,
    (tok) => INDIAN_STATE_ALIASES[tok.toLowerCase().replace(/\./g, '')] || tok
  );

  return out
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/^,\s*|\s*,$/g, '')
    .trim();
}

export interface ParsedIndianAddress {
  raw: string;
  normalized: string;
  houseOrPlot: string;
  villageOrMohalla: string;
  nearbyTown: string;
  tehsil: string;
  district: string;
  state: string;
  pincode: string;
  cleanedPlaceQuery: string;
  hasLocalPlaceTokens: boolean;
  isPinOnly: boolean;
}

const KNOWN_INDIAN_STATES_LOWER = new Set(
  Object.values(INDIAN_STATE_ALIASES).map((s) => s.toLowerCase())
);

function stripAdminLabelPrefix(seg: string, kind: 'village' | 'tehsil' | 'district' | 'house'): string {
  const s = seg.trim();
  if (kind === 'village') {
    return s
      .replace(/^(?:village|vill\.?|gram|ga[nv]v?|mohalla|locality|ward)\s*[:\-]?\s*/i, '')
      .replace(/\s+(?:village|gram)$/i, '')
      .trim();
  }
  if (kind === 'tehsil') {
    return s
      .replace(/^(?:tehsil|tahsil|taluka|taluk|block|sub[\s\-]?district)\s*[:\-]?\s*/i, '')
      .replace(/\s+(?:tehsil|tahsil|block)$/i, '')
      .trim();
  }
  if (kind === 'district') {
    return s
      .replace(/^(?:district|dist\.?|distt\.?|zila|jila)\s*[:\-]?\s*/i, '')
      .replace(/\s+(?:district|dist\.?)$/i, '')
      .trim();
  }
  return s
    .replace(/^(?:house\s*no\.?|h\.?\s*no\.?|plot\s*no\.?|flat\s*no\.?|shop\s*no\.?)\s*[:\-]?\s*/i, '')
    .trim();
}

export function parseStructuredIndianAddress(rawInput: string): ParsedIndianAddress {
  const raw = String(rawInput || '').trim();
  if (!raw) {
    return {
      raw: '',
      normalized: '',
      houseOrPlot: '',
      villageOrMohalla: '',
      nearbyTown: '',
      tehsil: '',
      district: '',
      state: '',
      pincode: '',
      cleanedPlaceQuery: '',
      hasLocalPlaceTokens: false,
      isPinOnly: false,
    };
  }

  let pincode = '';
  const withoutPin = raw
    .replace(/\b(?:pin\s*code|pincode|pin|postal\s*code)\s*[:\-]?\s*([1-9]\d{5})\b/gi, (_, p: string) => {
      if (!pincode) pincode = p;
      return ' ';
    })
    .replace(/\b([1-9]\d{5})\b/g, (_, p: string) => {
      if (!pincode) pincode = p;
      return ' ';
    });

  const normalized = normalizeIndianAddressForSearch(withoutPin);
  const rawSegments = normalized
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s && !/^india$/i.test(s));

  let houseOrPlot = '';
  let villageOrMohalla = '';
  let nearbyTown = '';
  let tehsil = '';
  let district = '';
  let state = '';
  const unlabeled: string[] = [];

  for (const seg of rawSegments) {
    const stateCandidate = normalizeIndianState(seg);
    if (KNOWN_INDIAN_STATES_LOWER.has(stateCandidate.toLowerCase())) {
      state = stateCandidate;
      continue;
    }
    if (/^(?:house\s*no\.?|h\.?\s*no\.?|plot\s*no\.?|flat\s*no\.?|shop\s*no\.?)\b/i.test(seg)) {
      const val = stripAdminLabelPrefix(seg, 'house');
      if (val && !houseOrPlot) houseOrPlot = val;
      continue;
    }
    if (/^(?:tehsil|tahsil|taluka|taluk|block|sub[\s\-]?district)\b|\b(?:tehsil|tahsil)$/i.test(seg)) {
      const val = stripAdminLabelPrefix(seg, 'tehsil');
      if (val && !tehsil) tehsil = val;
      continue;
    }
    if (/^(?:district|dist\.?|distt\.?|zila|jila)\b|\bdistrict$/i.test(seg)) {
      const val = stripAdminLabelPrefix(seg, 'district');
      if (val && !district) district = val;
      continue;
    }
    if (/^(?:village|vill\.?|gram|mohalla|locality|ward)\b|\b(?:village|gram|mohalla)$/i.test(seg)) {
      const val = stripAdminLabelPrefix(seg, 'village');
      if (val && !villageOrMohalla) {
        villageOrMohalla = val;
      } else if (val) {
        unlabeled.push(val);
      }
      continue;
    }
    unlabeled.push(seg);
  }

  // Assign remaining unlabeled hierarchical segments from fine (left) to coarse (right)
  if (unlabeled.length > 0) {
    if (!district && (unlabeled.length >= 2 || (Boolean(villageOrMohalla) && !tehsil && unlabeled.length === 1))) {
      district = unlabeled.pop() || '';
    }
    if (!villageOrMohalla && unlabeled.length > 0) {
      villageOrMohalla = unlabeled.shift() || '';
    }
    if (!nearbyTown && unlabeled.length > 0) {
      nearbyTown = unlabeled.shift() || '';
    }
    if (!tehsil && unlabeled.length > 0) {
      tehsil = unlabeled.shift() || '';
    }
    if (!district && unlabeled.length > 0) {
      district = unlabeled.shift() || '';
    }
  }

  // If the entire remaining text was only a district or state with no sub-place
  const placeParts: string[] = [];
  const seen = new Set<string>();
  const pushUnique = (val: string) => {
    const clean = val.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    placeParts.push(clean);
  };

  pushUnique(villageOrMohalla);
  pushUnique(nearbyTown);
  pushUnique(tehsil);
  pushUnique(district);
  pushUnique(state);

  const cleanedPlaceQuery = placeParts.join(', ');
  const isPinOnly = Boolean(pincode && placeParts.length === 0 && !houseOrPlot);
  const hasLocalPlaceTokens = Boolean(villageOrMohalla || nearbyTown || tehsil || district);

  return {
    raw,
    normalized,
    houseOrPlot,
    villageOrMohalla,
    nearbyTown,
    tehsil,
    district,
    state,
    pincode,
    cleanedPlaceQuery,
    hasLocalPlaceTokens,
    isPinOnly,
  };
}

export interface GoogleAddressComponentInput {
  longText?: string;
  shortText?: string;
  long_name?: string;
  short_name?: string;
  types?: string[];
}

export interface ExtractedGoogleIndianComponents {
  villageLocality: string;
  town: string;
  city: string;
  tehsil: string;
  district: string;
  state: string;
  pincode: string;
  routeOrPremise: string;
}

export function extractIndianComponentsFromGoogle(
  components: GoogleAddressComponentInput[] | undefined | null
): ExtractedGoogleIndianComponents {
  const list = Array.isArray(components) ? components : [];
  const findByTypes = (candidateTypes: string[]): string => {
    for (const wanted of candidateTypes) {
      const hit = list.find((c) => Array.isArray(c.types) && c.types.includes(wanted));
      if (hit) {
        const text = String(hit.longText || hit.long_name || hit.shortText || hit.short_name || '').trim();
        if (text) return text;
      }
    }
    return '';
  };

  const sublocality = findByTypes([
    'sublocality_level_3',
    'sublocality_level_2',
    'sublocality_level_1',
    'sublocality',
    'neighborhood',
    'colloquial_area',
  ]);
  const town = findByTypes(['locality', 'administrative_area_level_4']);
  const tehsil = findByTypes(['administrative_area_level_3']).replace(/\s+(?:Tehsil|Tahsil)$/i, '').trim();
  const district = findByTypes(['administrative_area_level_2'])
    .replace(/\s+(?:District|Dist\.?)$/i, '')
    .trim();
  const rawState = findByTypes(['administrative_area_level_1']);
  const state = normalizeIndianState(rawState);
  const pincodeMatch = findByTypes(['postal_code']).match(/\b([1-9]\d{5})\b/);
  const pincode = pincodeMatch ? pincodeMatch[1] : '';
  const routeOrPremise = findByTypes(['premise', 'subpremise', 'route']);

  const villageLocality =
    sublocality ||
    (town && district && town.toLowerCase() !== district.toLowerCase() ? town : '') ||
    '';
  const city = villageLocality || town || tehsil || district || '';

  return {
    villageLocality,
    town,
    city,
    tehsil,
    district,
    state,
    pincode,
    routeOrPremise,
  };
}

export type GoogleMatchPrecision = 'rooftop' | 'street' | 'locality' | 'coarse';

export function evaluateGoogleResultPrecision(
  types: string[] | undefined | null,
  granularity?: string,
  parsedQuery?: ParsedIndianAddress
): { precision: GoogleMatchPrecision; requiresPinConfirmation: boolean } {
  const tSet = new Set((Array.isArray(types) ? types : []).map((t) => String(t).toLowerCase()));
  const gran = String(granularity || '').toUpperCase();

  const hasExactType =
    tSet.has('premise') ||
    tSet.has('subpremise') ||
    tSet.has('street_address') ||
    tSet.has('point_of_interest') ||
    tSet.has('establishment');
  const hasStreetType = tSet.has('route') || tSet.has('intersection');
  const hasLocalityType =
    tSet.has('sublocality') ||
    tSet.has('sublocality_level_1') ||
    tSet.has('sublocality_level_2') ||
    tSet.has('sublocality_level_3') ||
    tSet.has('neighborhood') ||
    tSet.has('locality') ||
    tSet.has('administrative_area_level_4') ||
    tSet.has('colloquial_area');
  const hasOnlyAdminOrPin =
    !hasExactType &&
    !hasStreetType &&
    !hasLocalityType &&
    (tSet.has('postal_code') ||
      tSet.has('administrative_area_level_1') ||
      tSet.has('administrative_area_level_2') ||
      tSet.has('administrative_area_level_3') ||
      tSet.has('country'));

  if (hasOnlyAdminOrPin) {
    return { precision: 'coarse', requiresPinConfirmation: true };
  }

  // If user asked for a specific village/mohalla, reject pure district/tehsil/PIN hits as unconfirmed coarse fallback
  if (parsedQuery?.villageOrMohalla && !hasExactType && !hasStreetType && !hasLocalityType) {
    return { precision: 'coarse', requiresPinConfirmation: true };
  }

  if (gran === 'ROOFTOP' || hasExactType) {
    return { precision: 'rooftop', requiresPinConfirmation: false };
  }
  if (gran === 'RANGE_INTERPOLATED' || hasStreetType) {
    return { precision: 'street', requiresPinConfirmation: false };
  }
  if (hasLocalityType) {
    return { precision: 'locality', requiresPinConfirmation: false };
  }
  return { precision: 'coarse', requiresPinConfirmation: true };
}

export type CardinalDirection = 'west' | 'east' | 'north' | 'south';

export function detectDirectionTokens(text: string): Set<CardinalDirection> {
  const norm = normalizeIndianAddressForSearch(text).toLowerCase();
  const dirs = new Set<CardinalDirection>();
  if (/\bwest\b/.test(norm)) dirs.add('west');
  if (/\beast\b/.test(norm)) dirs.add('east');
  if (/\bnorth\b/.test(norm)) dirs.add('north');
  if (/\bsouth\b/.test(norm)) dirs.add('south');
  return dirs;
}

const LOCALITY_STOPWORDS = new Set([
  'road',
  'rd',
  'street',
  'st',
  'lane',
  'avenue',
  'colony',
  'enclave',
  'sector',
  'block',
  'phase',
  'near',
  'opp',
  'opposite',
  'behind',
  'front',
  'next',
  'beside',
  'india',
  'city',
  'town',
  'village',
  'subdistrict',
  'district',
  'dist',
  'no',
  'house',
  'shop',
  'plot',
  'flat',
  'ward',
  'west',
  'east',
  'north',
  'south',
  'in',
  'on',
  'at',
  'of',
  'to',
  'by',
  'nr',
]);

export function extractLocalityMatchInfo(localityText: string): {
  normalizedPhrase: string;
  coreTokens: string[];
  directions: Set<CardinalDirection>;
} {
  const normalized = normalizeIndianAddressForSearch(localityText)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const directions = detectDirectionTokens(normalized);
  const words = normalized.split(' ').filter(Boolean);
  const coreTokens = Array.from(
    new Set(
      words.filter((w) => {
        if (LOCALITY_STOPWORDS.has(w)) return false;
        if (w.length >= 2) return true;
        return /^\d+$/.test(w);
      })
    )
  );

  return {
    normalizedPhrase: normalized,
    coreTokens,
    directions,
  };
}
