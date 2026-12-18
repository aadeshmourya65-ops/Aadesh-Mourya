import { Distributor, Shop } from '../types/opm';
import {
  findCategoryDefinition,
  resolveCategoryIdFromShopType,
  SHOP_CATEGORIES,
  ShopCategoryDefinition,
} from './shopCategories';
import {
  inferDistrictAndStateFromPincode,
  normalizeCategoryIds,
  normalizeDistrictName,
  normalizeStateName,
  resolveShopDistrictAndState,
} from './districtMatching';

export type DiscoveryBusinessTypeFilter = 'all' | 'retailer' | 'distributor';

export interface BusinessLocationProfile {
  villageLocality?: string;
  town?: string;
  tehsil?: string;
  cityDisplay: string;
  districtDisplay: string;
  stateDisplay: string;
  countryDisplay?: string;
  pincode: string;
  cityKey: string;
  districtKey: string;
  primaryKey: string;
  primaryDisplay: string;
  allLocationKeys: string[];
}

export interface DiscoveryBusinessItem {
  key: string;
  id: string;
  businessType: 'retailer' | 'distributor';
  businessTypeLabel: string;
  name: string;
  ownerName: string;
  address: string;
  contact: string;
  gstNumber?: string;
  verified: boolean;
  photoUrl?: string;
  location: BusinessLocationProfile;
  categoryIds: string[];
  categoryLabels: string[];
  primaryCategoryLabel: string;
  shop?: Shop;
  distributor?: Distributor;
}

export interface DynamicLocationOption {
  key: string;
  displayName: string;
  stateDisplay: string;
  retailerCount: number;
  distributorCount: number;
  totalCount: number;
}

export interface CityCategoryDiscoveryInput {
  shops: Shop[];
  distributors: Distributor[];
  selectedLocation?: string;
  selectedCategory?: string;
  businessTypeFilter?: DiscoveryBusinessTypeFilter;
  searchQuery?: string;
  viewerRole?: 'customer' | 'retailer' | 'distributor' | 'admin';
  allowDistributors?: boolean;
}

export interface CityCategoryDiscoveryResult {
  items: DiscoveryBusinessItem[];
  allEligibleItems: DiscoveryBusinessItem[];
  availableLocations: DynamicLocationOption[];
  categoryCounts: Record<string, number>;
  retailerCount: number;
  distributorCount: number;
  locationMatchCount: number;
}

function cleanRawSettlementToken(value?: string): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[\u2013\u2014().,/_-]+/g, ' ')
    .replace(/\b(district|distt|dist|division|subdistrict|sub-district|taluka|city|town|state|india)\b/gi, ' ')
    .replace(/\b[1-9]\d{5}\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalizes any Indian city / town / district string dynamically without hardcoded city limits.
 * Strips administrative labels ("District", "Dist", "City", "Sub-District", PINs).
 */
export function normalizeLocationTerm(value?: string): string {
  const cleaned = cleanRawSettlementToken(value);
  if (!cleaned) return '';

  // Map known spelling variations (e.g. "Bareli", "Barelly" -> "bareilly") via exact alias lookup,
  // while leaving any new/arbitrary city across India untouched for dynamic discovery.
  const exactDistrict = normalizeDistrictName(cleaned);
  return exactDistrict || cleaned;
}

function normalizeSettlementOnlyTerm(value?: string): string {
  return cleanRawSettlementToken(value);
}

function cleanDisplayLocationName(value?: string): string {
  return String(value ?? '')
    .replace(/\b(district|distt|dist)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isShopEligibleForPublicDiscovery(shop: Shop): boolean {
  if (!shop || !shop.id) return false;
  const approved = (shop.verified === true || shop.kycStatus === 'verified') && shop.kycStatus !== 'rejected';
  const active =
    shop.inStock !== false &&
    shop.accountStatus !== 'suspended' &&
    shop.accountStatus !== 'deactivated';
  return approved && active;
}

export function isDistributorEligibleForPublicDiscovery(dist: Distributor): boolean {
  if (!dist || !dist.id) return false;
  const approved = (dist.verified === true || dist.kycStatus === 'verified') && dist.kycStatus !== 'rejected';
  const active =
    dist.active !== false &&
    dist.accountStatus !== 'suspended' &&
    dist.accountStatus !== 'deactivated';
  return approved && active;
}

function extractAddressSegmentKeys(address?: string, stateDisplay?: string): string[] {
  const normState = normalizeStateName(stateDisplay);
  const segments = String(address ?? '')
    .replace(/\s*[-–]\s*[1-9]\d{5}\b/g, '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const keys: string[] = [];
  for (const seg of segments) {
    const rawKey = normalizeSettlementOnlyTerm(seg);
    const distKey = normalizeLocationTerm(seg);
    if (normState && normalizeStateName(seg) === normState) continue;
    if (rawKey && rawKey.length >= 2 && !keys.includes(rawKey)) keys.push(rawKey);
    if (distKey && distKey.length >= 2 && !keys.includes(distKey)) keys.push(distKey);
  }
  return keys;
}

export function extractShopLocationProfile(shop: Shop): BusinessLocationProfile {
  const resolved = resolveShopDistrictAndState(shop);
  const villageLocality = cleanDisplayLocationName(shop.villageLocality);
  const town = cleanDisplayLocationName(shop.town);
  const tehsil = cleanDisplayLocationName(shop.tehsil);
  const rawCity = cleanDisplayLocationName(town || shop.city || villageLocality);
  const rawDistrict = cleanDisplayLocationName(shop.district || resolved.districtDisplay);
  const stateDisplay = (shop.state || resolved.stateDisplay || '').trim();
  const countryDisplay = (shop.country || 'India').trim();
  const pincode = String(shop.pincode || '').trim();

  // Preserve the genuine local settlement key (e.g. "fatehganj" or "fatehganj west") separately
  // from its administrative districtKey ("bareilly") so Fatehganj never gets overwritten with Bareilly.
  const cityKey = normalizeSettlementOnlyTerm(rawCity);
  const villageKey = normalizeSettlementOnlyTerm(villageLocality);
  const tehsilKey = normalizeSettlementOnlyTerm(tehsil);
  const districtKey = normalizeLocationTerm(rawDistrict) || resolved.districtNormalized || '';
  const segmentKeys = extractAddressSegmentKeys(shop.address, stateDisplay);

  const allKeys = Array.from(
    new Set([villageKey, cityKey, tehsilKey, districtKey, ...segmentKeys].filter(Boolean))
  );

  // Authentic primary display prioritizes specific settlement (village/town/city) BEFORE district.
  const authenticLocality = villageLocality && town && villageLocality.toLowerCase() !== town.toLowerCase()
    ? `${villageLocality}, ${town}`
    : villageLocality || town || rawCity;
  const primaryDisplay =
    authenticLocality || rawDistrict || cleanDisplayLocationName(shop.address.split(',')[0]) || '';
  const primaryKey = cityKey || villageKey || districtKey || allKeys[0] || '';

  return {
    villageLocality: villageLocality || undefined,
    town: town || undefined,
    tehsil: tehsil || undefined,
    cityDisplay: authenticLocality || rawDistrict || primaryDisplay,
    districtDisplay: rawDistrict || rawCity,
    stateDisplay,
    countryDisplay,
    pincode,
    cityKey,
    districtKey,
    primaryKey,
    primaryDisplay,
    allLocationKeys: allKeys,
  };
}

export function extractDistributorLocationProfile(dist: Distributor): BusinessLocationProfile {
  const pinInferred = inferDistrictAndStateFromPincode(dist.pincode);
  const villageLocality = cleanDisplayLocationName(dist.villageLocality);
  const town = cleanDisplayLocationName(dist.town);
  const tehsil = cleanDisplayLocationName(dist.tehsil);
  const rawCity = cleanDisplayLocationName(town || dist.city || villageLocality);
  const rawDistrict = cleanDisplayLocationName(dist.district || pinInferred?.district);
  const stateDisplay = (dist.state || pinInferred?.state || '').trim();
  const countryDisplay = (dist.country || 'India').trim();
  const pincode = String(dist.pincode || '').trim();

  const cityKey = normalizeSettlementOnlyTerm(rawCity);
  const villageKey = normalizeSettlementOnlyTerm(villageLocality);
  const tehsilKey = normalizeSettlementOnlyTerm(tehsil);
  const districtKey = normalizeLocationTerm(rawDistrict);
  const segmentKeys = extractAddressSegmentKeys(dist.officeAddress, stateDisplay);

  const allKeys = Array.from(
    new Set([villageKey, cityKey, tehsilKey, districtKey, ...segmentKeys].filter(Boolean))
  );

  const authenticLocality = villageLocality && town && villageLocality.toLowerCase() !== town.toLowerCase()
    ? `${villageLocality}, ${town}`
    : villageLocality || town || rawCity;
  const primaryDisplay = authenticLocality || rawDistrict || '';
  const primaryKey = cityKey || villageKey || districtKey || allKeys[0] || '';

  return {
    villageLocality: villageLocality || undefined,
    town: town || undefined,
    tehsil: tehsil || undefined,
    cityDisplay: authenticLocality || rawDistrict || primaryDisplay,
    districtDisplay: rawDistrict || rawCity,
    stateDisplay,
    countryDisplay,
    pincode,
    cityKey,
    districtKey,
    primaryKey,
    primaryDisplay,
    allLocationKeys: allKeys,
  };
}

const DISTRICT_SPELLING_ALIASES: Record<string, string> = {
  bareilly: 'bareilly',
  'bareilly sadar': 'bareilly',
  'bareilly city': 'bareilly',
  bareli: 'bareilly',
  barelly: 'bareilly',
  bareily: 'bareilly',
  bareilley: 'bareilly',
  budaun: 'budaun',
  badaun: 'budaun',
  badayun: 'budaun',
  badaon: 'budaun',
  pilibhit: 'pilibhit',
  shahjahanpur: 'shahjahanpur',
  'shahjahan pur': 'shahjahanpur',
  rampur: 'rampur',
  moradabad: 'moradabad',
  muradabad: 'moradabad',
  'udham singh nagar': 'udham singh nagar',
  'u s nagar': 'udham singh nagar',
  'us nagar': 'udham singh nagar',
  nainital: 'nainital',
};

export function matchesSelectedLocation(
  loc: BusinessLocationProfile,
  selectedLocationQuery?: string
): boolean {
  const raw = String(selectedLocationQuery ?? '').trim();
  if (!raw || raw.toLowerCase() === 'all') return true;

  const rawSettlementKey = normalizeSettlementOnlyTerm(raw);
  const commaSegmentKeys = raw
    .split(',')
    .map((part) => normalizeSettlementOnlyTerm(part))
    .filter((k) => k.length >= 2);
  const candidateKeys = Array.from(
    new Set([rawSettlementKey, ...commaSegmentKeys].filter(Boolean))
  );
  const targetKey = normalizeLocationTerm(raw);
  const isDistrictOrSpellingQuery = Boolean(
    targetKey &&
      rawSettlementKey &&
      (rawSettlementKey === targetKey ||
        DISTRICT_SPELLING_ALIASES[rawSettlementKey] === targetKey)
  );

  if (!targetKey && candidateKeys.length === 0) return true;

  const settlementMatched = candidateKeys.some(
    (key) =>
      loc.cityKey === key ||
      loc.primaryKey === key ||
      loc.allLocationKeys.includes(key)
  );
  if (settlementMatched) return true;

  if (isDistrictOrSpellingQuery && targetKey) {
    return (
      loc.cityKey === targetKey ||
      loc.districtKey === targetKey ||
      loc.primaryKey === targetKey ||
      loc.allLocationKeys.includes(targetKey)
    );
  }

  return false;
}

function resolveCategoryIdsForShop(shop: Shop): { ids: string[]; labels: string[] } {
  const shopType = (shop.shopType || '').trim();
  if (!shopType) {
    const fallback = SHOP_CATEGORIES.find((c) => c.id === 'building_material');
    return {
      ids: ['building_material'],
      labels: [fallback?.displayValue || 'Building Material'],
    };
  }
  const catId = resolveCategoryIdFromShopType(shopType);
  const def = SHOP_CATEGORIES.find((c) => c.id === catId);
  return {
    ids: [catId],
    labels: [def?.displayValue || shopType],
  };
}

function resolveCategoryIdsForDistributor(dist: Distributor): { ids: string[]; labels: string[] } {
  const rawList = [...(dist.categories || []), ...(dist.categoryLabels || [])];
  const ids = normalizeCategoryIds(rawList);
  const resolvedLabels = new Set<string>();

  for (const id of ids) {
    const def = SHOP_CATEGORIES.find((c) => c.id === id);
    if (def) resolvedLabels.add(def.displayValue);
  }
  for (const lbl of dist.categoryLabels || []) {
    if (lbl && lbl.trim()) resolvedLabels.add(lbl.trim());
  }

  return {
    ids: ids.length > 0 ? ids : ['other'],
    labels: resolvedLabels.size > 0 ? Array.from(resolvedLabels) : ['Wholesale Supplier'],
  };
}

export function resolveTargetCategoryId(categoryFilter?: string): string {
  const clean = String(categoryFilter ?? '').trim();
  if (!clean || clean.toLowerCase() === 'all') return 'all';
  const byExactId = SHOP_CATEGORIES.find((c) => c.id === clean);
  if (byExactId) return byExactId.id;
  const byDef = findCategoryDefinition(clean);
  if (byDef) return byDef.id;
  return resolveCategoryIdFromShopType(clean);
}

export function matchesSelectedCategory(
  item: Pick<DiscoveryBusinessItem, 'categoryIds' | 'categoryLabels' | 'shop' | 'distributor'>,
  categoryFilter?: string
): boolean {
  const clean = String(categoryFilter ?? '').trim();
  if (!clean || clean.toLowerCase() === 'all') return true;

  const targetId = resolveTargetCategoryId(clean);
  if (targetId && targetId !== 'other' && item.categoryIds.includes(targetId)) {
    return true;
  }

  // Exact/custom category text matching (supports custom user categories)
  const q = clean.toLowerCase();
  const labelsMatch = item.categoryLabels.some((lbl) => lbl.toLowerCase().includes(q));
  if (labelsMatch) return true;

  if (item.shop?.shopType && item.shop.shopType.toLowerCase().includes(q)) {
    return true;
  }
  if (
    item.distributor &&
    [...(item.distributor.categories || []), ...(item.distributor.categoryLabels || [])].some((c) =>
      c.toLowerCase().includes(q)
    )
  ) {
    return true;
  }

  return false;
}

export function toDiscoveryBusinessItems(
  shops: Shop[],
  distributors: Distributor[],
  options?: { allowDistributors?: boolean }
): DiscoveryBusinessItem[] {
  const allowDistributors = options?.allowDistributors ?? true;
  const items: DiscoveryBusinessItem[] = [];
  const seenShopIds = new Set<string>();
  const seenDistIds = new Set<string>();

  for (const shop of shops) {
    if (!isShopEligibleForPublicDiscovery(shop) || seenShopIds.has(shop.id)) continue;
    seenShopIds.add(shop.id);
    const location = extractShopLocationProfile(shop);
    const cats = resolveCategoryIdsForShop(shop);
    items.push({
      key: `retailer:${shop.id}`,
      id: shop.id,
      businessType: 'retailer',
      businessTypeLabel: 'Retailer Shop',
      name: shop.name,
      ownerName: shop.ownerName,
      address: shop.address,
      contact: shop.contact,
      gstNumber: shop.gstNumber,
      verified: Boolean(shop.verified || shop.kycStatus === 'verified'),
      photoUrl: shop.shopPhoto || shop.ownerPhoto,
      location,
      categoryIds: cats.ids,
      categoryLabels: cats.labels,
      primaryCategoryLabel: shop.shopType || cats.labels[0] || 'Retail Store',
      shop,
    });
  }

  if (allowDistributors) {
    for (const dist of distributors) {
      if (!isDistributorEligibleForPublicDiscovery(dist) || seenDistIds.has(dist.id)) continue;
      seenDistIds.add(dist.id);
      const location = extractDistributorLocationProfile(dist);
      const cats = resolveCategoryIdsForDistributor(dist);
      items.push({
        key: `distributor:${dist.id}`,
        id: dist.id,
        businessType: 'distributor',
        businessTypeLabel: 'Wholesale Distributor',
        name: dist.companyName || dist.fullName,
        ownerName: dist.fullName,
        address: dist.officeAddress,
        contact: dist.mobile,
        gstNumber: dist.gstNumber,
        verified: Boolean(dist.verified || dist.kycStatus === 'verified'),
        photoUrl: dist.photoUrl,
        location,
        categoryIds: cats.ids,
        categoryLabels: cats.labels,
        primaryCategoryLabel: cats.labels.join(' · '),
        distributor: dist,
      });
    }
  }

  return items;
}

/**
 * Dynamically extracts ALL available Cities/Districts from verified & active Retailers + Distributors.
 * Zero hardcoded cities: any newly approved city/district added tomorrow appears automatically.
 */
export function extractDynamicLocationsFromItems(
  items: DiscoveryBusinessItem[]
): DynamicLocationOption[] {
  const byKey = new Map<
    string,
    {
      displayCounts: Map<string, number>;
      stateCounts: Map<string, number>;
      retailerCount: number;
      distributorCount: number;
    }
  >();

  for (const item of items) {
    // Prefer specific local settlement (e.g. Fatehganj) for option key/label when distinct from district,
    // and also index the district key so district-wide filtering finds all local towns/villages inside it.
    const key = item.location.cityKey || item.location.primaryKey || item.location.districtKey;
    const display =
      item.location.cityDisplay || item.location.primaryDisplay || item.location.districtDisplay;
    if (!key || !display) continue;

    let entry = byKey.get(key);
    if (!entry) {
      entry = {
        displayCounts: new Map(),
        stateCounts: new Map(),
        retailerCount: 0,
        distributorCount: 0,
      };
      byKey.set(key, entry);
    }

    // Prefer Title Case clean label
    const cleanDisp = display.charAt(0).toUpperCase() + display.slice(1);
    entry.displayCounts.set(cleanDisp, (entry.displayCounts.get(cleanDisp) || 0) + 1);
    if (item.location.stateDisplay) {
      entry.stateCounts.set(
        item.location.stateDisplay,
        (entry.stateCounts.get(item.location.stateDisplay) || 0) + 1
      );
    }
    if (item.businessType === 'retailer') {
      entry.retailerCount += 1;
    } else {
      entry.distributorCount += 1;
    }
  }

  const options: DynamicLocationOption[] = [];
  for (const [key, entry] of byKey.entries()) {
    let bestDisplay = key;
    let bestDisplayVotes = -1;
    for (const [disp, votes] of entry.displayCounts.entries()) {
      if (votes > bestDisplayVotes) {
        bestDisplayVotes = votes;
        bestDisplay = disp;
      }
    }

    let bestState = '';
    let bestStateVotes = -1;
    for (const [st, votes] of entry.stateCounts.entries()) {
      if (votes > bestStateVotes) {
        bestStateVotes = votes;
        bestState = st;
      }
    }

    options.push({
      key,
      displayName: bestDisplay,
      stateDisplay: bestState,
      retailerCount: entry.retailerCount,
      distributorCount: entry.distributorCount,
      totalCount: entry.retailerCount + entry.distributorCount,
    });
  }

  return options.sort((a, b) => b.totalCount - a.totalCount || a.displayName.localeCompare(b.displayName));
}

export function buildCityCategoryDiscoveryResults(
  input: CityCategoryDiscoveryInput
): CityCategoryDiscoveryResult {
  const allowDistributors =
    input.viewerRole === 'customer' ? false : (input.allowDistributors ?? true);
  const businessTypeFilter = !allowDistributors
    ? 'retailer'
    : (input.businessTypeFilter ?? 'all');
  const allEligibleItems = toDiscoveryBusinessItems(
    input.shops,
    allowDistributors ? input.distributors : [],
    { allowDistributors }
  );
  const availableLocations = extractDynamicLocationsFromItems(allEligibleItems);

  const locationAndTypeMatched = allEligibleItems.filter((item) => {
    if (businessTypeFilter !== 'all' && item.businessType !== businessTypeFilter) {
      return false;
    }
    return matchesSelectedLocation(item.location, input.selectedLocation);
  });

  // Compute category counts dynamically for the chosen location + business type filter
  const categoryCounts: Record<string, number> = { all: locationAndTypeMatched.length };
  for (const cat of SHOP_CATEGORIES) {
    categoryCounts[cat.id] = 0;
  }
  for (const item of locationAndTypeMatched) {
    const uniqueIds = Array.from(new Set(item.categoryIds));
    for (const cid of uniqueIds) {
      categoryCounts[cid] = (categoryCounts[cid] || 0) + 1;
    }
  }

  const categoryMatched = locationAndTypeMatched.filter((item) =>
    matchesSelectedCategory(item, input.selectedCategory)
  );

  const q = String(input.searchQuery ?? '').trim().toLowerCase();
  const finalItems = q
    ? categoryMatched.filter((item) => {
        const keywordHit = item.categoryIds.some((cid) => {
          const def: ShopCategoryDefinition | undefined = SHOP_CATEGORIES.find((c) => c.id === cid);
          return (
            def?.nameEn.toLowerCase().includes(q) ||
            def?.keywords.some((kw) => kw.toLowerCase().includes(q))
          );
        });
        const productHit = Boolean(
          item.shop?.materials?.some(
            (m) =>
              m.listed &&
              (m.name.toLowerCase().includes(q) ||
                m.company.toLowerCase().includes(q) ||
                m.type.toLowerCase().includes(q))
          )
        );
        return (
          keywordHit ||
          productHit ||
          item.name.toLowerCase().includes(q) ||
          item.ownerName.toLowerCase().includes(q) ||
          item.address.toLowerCase().includes(q) ||
          item.location.cityDisplay.toLowerCase().includes(q) ||
          item.location.districtDisplay.toLowerCase().includes(q) ||
          item.location.stateDisplay.toLowerCase().includes(q) ||
          item.location.pincode.toLowerCase().includes(q) ||
          item.contact.toLowerCase().includes(q) ||
          item.primaryCategoryLabel.toLowerCase().includes(q)
        );
      })
    : categoryMatched;

  finalItems.sort((a, b) => {
    // Verified first, then Retailers & Distributors ordered by name
    if (a.verified !== b.verified) return a.verified ? -1 : 1;
    if (a.businessType !== b.businessType) {
      return a.businessType === 'retailer' ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });

  let retailerCount = 0;
  let distributorCount = 0;
  for (const item of finalItems) {
    if (item.businessType === 'retailer') retailerCount += 1;
    else distributorCount += 1;
  }

  return {
    items: finalItems,
    allEligibleItems,
    availableLocations,
    categoryCounts,
    retailerCount,
    distributorCount,
    locationMatchCount: locationAndTypeMatched.length,
  };
}
