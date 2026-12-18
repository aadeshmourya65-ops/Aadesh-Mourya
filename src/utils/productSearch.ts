import { MaterialItem, Shop } from '../types/opm';
import { isApprovedActiveRetailer } from './businessRoleGuards';
import { resolveStoredProductGstPricing } from './gstCalculator';
import {
  getShopCategoryDisplayName,
  resolveCategoryIdFromShopType,
  searchShopCategories,
  ShopCategoryDefinition,
} from './shopCategories';
import { getProductListingThumbnailUrl } from './universalProductCategory';

export interface ProductSearchMatch {
  shop: Shop;
  matchedProducts: MaterialItem[];
  bestScore: number;
}

/**
 * Normalize text for fast case-insensitive & punctuation-tolerant Hindi + English search.
 */
export function normalizeProductQuery(value: string): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[()\-_/.,:;'"!?|।]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Only products explicitly listed and with stock > 0 are treated as genuinely available in store.
 */
export function isMaterialAvailable(item: MaterialItem | null | undefined): boolean {
  if (!item) return false;
  if (item.listed === false) return false;
  if (Number(item.stock) <= 0 || !Number.isFinite(Number(item.stock))) return false;
  return Boolean((item.name || '').trim());
}

/**
 * Bilingual Hindi (Devanagari + Hinglish) and English synonym groups for everyday retail and construction products.
 */
const PRODUCT_SYNONYM_CLUSTERS: string[][] = [
  ['mobile', 'phone', 'smartphone', 'cellphone', 'android', 'iphone', 'handset', 'मोबाइल', 'फोन', 'फ़ोन', 'स्मार्टफोन', 'स्मार्टफ़ोन'],
  ['charger', 'adapter', 'cable', 'चार्जर', 'केबल', 'एडाप्टर'],
  ['earphone', 'earphones', 'headphone', 'headphones', 'earbuds', 'ईयरफोन', 'हेडफोन', 'ईयरबड्स'],
  ['shoe', 'shoes', 'footwear', 'sneaker', 'sneakers', 'boot', 'boots', 'slipper', 'slippers', 'sandal', 'sandals', 'जूता', 'जूते', 'चप्पल', 'सैंडल', 'फ़ुटवियर'],
  ['rice', 'basmati', 'grain', 'चावल', 'बासमती', 'chawal'],
  ['oil', 'cooking oil', 'mustard', 'refined', 'तेल', 'सरसों तेल', 'tel'],
  ['clothes', 'cloth', 'clothing', 'garment', 'garments', 'apparel', 'dress', 'wear', 'textile', 'कपड़ा', 'कपड़े', 'वस्त्र', 'रेडीमेड', 'kapda', 'kapde'],
  ['shirt', 'tshirt', 't-shirt', 'jeans', 'pant', 'trouser', 'ethnic', 'suit', 'शर्ट', 'जींस', 'पैंट', 'सूट', 'साड़ी', 'कुर्ता'],
  ['milk', 'dairy', 'fresh milk', 'दूध', 'डेयरी', 'doodh'],
  ['cottage cheese', 'paneer', 'cheese', 'पनीर', 'चीज़'],
  ['curd', 'yogurt', 'दही', 'dahi'],
  ['butter', 'clarified butter', 'ghee', 'मक्खन', 'घी'],
  ['flour', 'wheat', 'wheat flour', 'all purpose flour', 'आटा', 'मैदा', 'गेहूं', 'गेहूँ', 'aata', 'atta'],
  ['pulses', 'lentil', 'lentils', 'दाल', 'dal'],
  ['sugar', 'jaggery', 'चीनी', 'शक्कर', 'गुड़', 'cheeni'],
  ['salt', 'spices', 'spice', 'turmeric', 'chilli', 'seasoning', 'नमक', 'मसाला', 'मसाले', 'हल्दी', 'मिर्च'],
  ['tea', 'coffee', 'beverage', 'चाय', 'कॉफी', 'पेय'],
  ['biscuit', 'biscuits', 'bread', 'cake', 'bakery', 'snacks', 'बिस्कुट', 'ब्रेड', 'केक', 'बेकरी', 'नाश्ता'],
  ['soap', 'shampoo', 'detergent', 'cleaner', 'साबुन', 'शैंपू', 'सर्फ', 'डिटर्जेंट'],
  ['medicine', 'medicines', 'tablet', 'tablets', 'syrup', 'capsule', 'pharmacy', 'medical', 'दवा', 'दवाई', 'दवाइयां', 'दवाइयाँ', 'मेडिकल', 'फ़ार्मेसी', 'सिरप', 'गोली'],
  ['vegetable', 'vegetables', 'veggies', 'potato', 'onion', 'tomato', 'greens', 'सब्जी', 'सब्ज़ी', 'सब्जियां', 'सब्ज़ियाँ', 'आलू', 'प्याज', 'प्याज़', 'टमाटर', 'sabzi'],
  ['fruit', 'fruits', 'apple', 'banana', 'mango', 'dry fruit', 'फल', 'सेब', 'आम', 'केला', 'अनार', 'मेवा'],
  ['book', 'books', 'notebook', 'register', 'pen', 'pencil', 'bag', 'stationery', 'किताब', 'पुस्तक', 'कॉपी', 'रजिस्टर', 'पेन', 'पेंसिल', 'बैग', 'स्टेशनरी'],
  ['cement', 'opc', 'ppc', 'concrete', 'सीमेंट', 'बोरी', 'कंक्रीट'],
  ['steel', 'iron', 'rebar', 'tmt', 'bar', 'bars', 'rod', 'सरिया', 'स्टील', 'टीएमटी', 'लोहा', 'sariya', 'saria'],
  ['brick', 'bricks', 'block', 'blocks', 'ईंट', 'ईंटें', 'ईंटों', 'भट्ठा', 'eent', 'ent'],
  ['sand', 'river sand', 'm-sand', 'plaster sand', 'बालू', 'रेत', 'रेती', 'मोरंग', 'मोरम', 'balu', 'morang'],
  ['aggregate', 'gravel', 'stone', 'ballast', 'crushed stone', 'गिट्टी', 'बजरी', 'रोड़ी', 'रोडी', 'gitti', 'bajri'],
  ['tile', 'tiles', 'marble', 'granite', 'flooring', 'टाइल', 'टाइल्स', 'मार्बल', 'ग्रेनाइट'],
  ['paint', 'paints', 'emulsion', 'enamel', 'distemper', 'putty', 'primer', 'polish', 'पेंट', 'रंग', 'पुट्टी', 'प्राइमर', 'डिस्टेंपर', 'पॉलिश'],
  ['pipe', 'pipes', 'pvc', 'cpvc', 'upvc', 'tap', 'plumbing', 'hardware', 'पाइप', 'नल', 'प्लंबिंग', 'हार्डवेयर', 'ताला', 'प्लाईवुड'],
  ['wire', 'cable', 'bulb', 'led', 'fan', 'cooler', 'battery', 'inverter', 'electronics', 'तार', 'बल्ब', 'पंखा', 'कूलर', 'बैटरी', 'इन्वटर', 'इलेक्ट्रॉनिक्स', 'बिजली'],
  ['chair', 'table', 'sofa', 'bed', 'wardrobe', 'mattress', 'furniture', 'कुर्सी', 'मेज', 'मेज़', 'सोफा', 'सोफ़ा', 'पलंग', 'बेड', 'अलमारी', 'गद्दा', 'फर्नीचर', 'फ़र्नीचर'],
  ['cream', 'perfume', 'makeup', 'cosmetic', 'cosmetics', 'skincare', 'क्रीम', 'परफ्यूम', 'मेकअप', 'सौंदर्य', 'श्रृंगार'],
  ['grocery', 'kirana', 'ration', 'किराना', 'राशन', 'जनरल स्टोर'],
  ['restaurant', 'hotel', 'food', 'meal', 'thali', 'रेस्टोरेंट', 'होटल', 'खाना', 'भोजन', 'थाली'],
];

const TOKEN_SYNONYM_MAP = new Map<string, string[]>();
for (const cluster of PRODUCT_SYNONYM_CLUSTERS) {
  const normalizedCluster = Array.from(
    new Set(cluster.map((w) => normalizeProductQuery(w)).filter(Boolean))
  );
  for (const term of normalizedCluster) {
    const existing = TOKEN_SYNONYM_MAP.get(term) ?? [];
    TOKEN_SYNONYM_MAP.set(term, Array.from(new Set([...existing, ...normalizedCluster])));
  }
}

export function expandSearchToken(token: string): string[] {
  const clean = normalizeProductQuery(token);
  if (!clean) return [];
  const expanded = new Set<string>([clean]);

  const direct = TOKEN_SYNONYM_MAP.get(clean);
  if (direct) {
    for (const alt of direct) expanded.add(alt);
  }

  if (clean.length >= 4 && clean.endsWith('s') && !clean.endsWith('ss')) {
    const singular = clean.slice(0, -1);
    expanded.add(singular);
    const singularAlts = TOKEN_SYNONYM_MAP.get(singular);
    if (singularAlts) {
      for (const alt of singularAlts) expanded.add(alt);
    }
  }

  return Array.from(expanded);
}

export function buildProductSearchFields(item: MaterialItem) {
  const specText = Array.isArray(item.specifications)
    ? item.specifications.map((s) => `${s.label} ${s.value}`).join(' ')
    : '';
  const featuresText = Array.isArray(item.features) ? item.features.join(' ') : '';
  const keywordsText = Array.isArray(item.searchKeywords) ? item.searchKeywords.join(' ') : '';

  const primary = normalizeProductQuery(
    [
      item.name,
      item.barcode || '',
      item.sku || '',
      item.brand || '',
      item.model || '',
      item.company,
      item.variant || '',
      item.quantityLabel || '',
    ].join(' ')
  );
  const secondary = normalizeProductQuery(
    [item.type, item.barcodeFormat || '', item.description || '', specText, featuresText, keywordsText].join(' ')
  );
  const combined = `${primary} ${secondary}`.trim();
  const primaryWords = primary.split(' ').filter(Boolean);
  return { primary, secondary, combined, primaryWords };
}

function scoreMaterialMatch(item: MaterialItem, queryNorm: string, queryTokens: string[]): number {
  const { primary, combined, primaryWords } = buildProductSearchFields(item);
  if (!combined) return 0;

  if (normalizeProductQuery(item.name) === queryNorm) return 120;
  if (primary.includes(queryNorm)) return 95;
  if (combined.includes(queryNorm)) return 78;

  if (queryTokens.length === 0) return 0;

  let totalScore = 0;
  for (const token of queryTokens) {
    const variants = expandSearchToken(token);
    let bestTokenScore = 0;

    for (const variant of variants) {
      if (!variant) continue;
      if (primaryWords.includes(variant)) {
        bestTokenScore = Math.max(bestTokenScore, variant === token ? 45 : 35);
      } else if (primary.includes(variant)) {
        bestTokenScore = Math.max(bestTokenScore, variant === token ? 36 : 28);
      } else if (combined.includes(variant)) {
        bestTokenScore = Math.max(bestTokenScore, variant === token ? 24 : 18);
      }
    }

    if (bestTokenScore === 0) {
      return 0;
    }
    totalScore += bestTokenScore;
  }

  return totalScore;
}

/**
 * Returns real, in-stock, listed products from a shop that match the customer's search query.
 */
export function findMatchingShopProducts(shop: Shop, rawQuery: string): MaterialItem[] {
  const queryNorm = normalizeProductQuery(rawQuery);
  if (!queryNorm) return [];
  const safeMaterials = Array.isArray(shop.materials) ? shop.materials : [];
  if (safeMaterials.length === 0) return [];

  const queryTokens = queryNorm.split(' ').filter(Boolean);
  const scored: { item: MaterialItem; score: number }[] = [];

  for (const item of safeMaterials) {
    if (!isMaterialAvailable(item)) continue;
    const score = scoreMaterialMatch(item, queryNorm, queryTokens);
    if (score > 0) {
      scored.push({ item, score });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || a.item.saleRate - b.item.saleRate)
    .map((entry) => entry.item);
}

/**
 * Filters verified-radius shops by optional product search query against real shop inventories.
 * When productQuery is empty, returns all shops within the selected radius unchanged.
 */
export function filterShopsByProductQuery(
  shopsInRadius: Shop[],
  rawQuery: string
): {
  filteredShops: Shop[];
  matchedProductsByShopId: Record<string, MaterialItem[]>;
} {
  const queryNorm = normalizeProductQuery(rawQuery);
  if (!queryNorm) {
    return { filteredShops: shopsInRadius, matchedProductsByShopId: {} };
  }

  const matchedProductsByShopId: Record<string, MaterialItem[]> = {};
  const filteredShops: Shop[] = [];

  for (const shop of shopsInRadius) {
    const matches = findMatchingShopProducts(shop, queryNorm);
    if (matches.length > 0) {
      matchedProductsByShopId[shop.id] = matches;
      filteredShops.push(shop);
    }
  }

  return { filteredShops, matchedProductsByShopId };
}

/**
 * Live search strictly within a single shop's catalog across Product Name, Category, Brand,
 * Variant, Pack Size, and Description.
 */
export function searchShopCatalog(
  materials: MaterialItem[],
  rawQuery: string,
  options?: { includeOutOfStock?: boolean }
): MaterialItem[] {
  const safeMaterials = Array.isArray(materials) ? materials : [];
  const queryNorm = normalizeProductQuery(rawQuery);
  const includeOutOfStock = options?.includeOutOfStock !== false;

  if (!queryNorm) {
    return includeOutOfStock
      ? safeMaterials
      : safeMaterials.filter((item) => isMaterialAvailable(item));
  }

  const queryTokens = queryNorm.split(' ').filter(Boolean);
  const scored: { item: MaterialItem; score: number; inStock: boolean }[] = [];

  for (const item of safeMaterials) {
    if (!item || !(item.name || '').trim()) continue;
    const inStock = isMaterialAvailable(item);
    if (!includeOutOfStock && !inStock) continue;

    const score = scoreMaterialMatch(item, queryNorm, queryTokens);
    if (score > 0) {
      scored.push({ item, score, inStock });
    }
  }

  return scored
    .sort((a, b) => {
      if (a.inStock !== b.inStock) return a.inStock ? -1 : 1;
      return b.score - a.score || a.item.saleRate - b.item.saleRate;
    })
    .map((entry) => entry.item);
}

export interface SmartProductSuggestion {
  product: MaterialItem;
  shop: Shop;
  finalPrice: number;
  thumbnailUrl?: string;
  brandLabel: string;
  isNearby: boolean;
  distanceKm?: number;
  score: number;
}

export interface SmartShopSuggestion {
  shop: Shop;
  categoryLabelEn: string;
  categoryLabelHi: string;
  isNearby: boolean;
  distanceKm?: number;
  matchedProductCount: number;
  score: number;
}

export interface SmartCategorySuggestion {
  category: ShopCategoryDefinition;
  shopCount: number;
  productCount: number;
}

export interface CustomerSmartSuggestions {
  products: SmartProductSuggestion[];
  shops: SmartShopSuggestion[];
  categories: SmartCategorySuggestion[];
}

function scoreShopMatch(
  shop: Shop,
  queryNorm: string,
  queryTokens: string[],
  matchedProductCount: number
): number {
  const catEn = getShopCategoryDisplayName(shop.shopType, 'en');
  const catHi = getShopCategoryDisplayName(shop.shopType, 'hi');
  const nameNorm = normalizeProductQuery(shop.name);
  const primary = normalizeProductQuery(
    [shop.name, shop.shopType || '', catEn, catHi, shop.ownerName || ''].join(' ')
  );
  const location = normalizeProductQuery(
    [shop.town || '', shop.city || '', shop.district || '', shop.address || '', shop.bio || ''].join(' ')
  );
  const combined = `${primary} ${location}`.trim();

  let score = 0;
  if (nameNorm === queryNorm) {
    score = 130;
  } else if (nameNorm.includes(queryNorm)) {
    score = 100;
  } else if (primary.includes(queryNorm)) {
    score = 82;
  } else if (combined.includes(queryNorm)) {
    score = 65;
  } else if (queryTokens.length > 0) {
    let allTokensHit = true;
    let tokScore = 0;
    for (const token of queryTokens) {
      const variants = expandSearchToken(token);
      let best = 0;
      for (const variant of variants) {
        if (!variant) continue;
        if (nameNorm.includes(variant)) {
          best = Math.max(best, variant === token ? 40 : 30);
        } else if (primary.includes(variant)) {
          best = Math.max(best, variant === token ? 32 : 22);
        } else if (combined.includes(variant)) {
          best = Math.max(best, variant === token ? 18 : 12);
        }
      }
      if (best === 0) {
        allTokensHit = false;
        break;
      }
      tokScore += best;
    }
    if (allTokensHit) score = tokScore;
  }

  if (score === 0 && matchedProductCount > 0) {
    score = 25 + Math.min(20, matchedProductCount * 5);
  }
  return score;
}

/**
 * Builds bilingual (Hindi + English) live search suggestions across real Firestore products,
 * shops, brands, and categories with nearby (<=15 km) shops prioritized first.
 */
export function buildCustomerSmartSuggestions(params: {
  shops: Shop[];
  nearbyShops: Shop[];
  materialsByShopId?: Record<string, MaterialItem[]>;
  query: string;
  maxProducts?: number;
  maxShops?: number;
  maxCategories?: number;
  strictNearbyOnly?: boolean;
}): CustomerSmartSuggestions {
  const {
    shops,
    nearbyShops,
    materialsByShopId = {},
    query,
    maxProducts = 7,
    maxShops = 4,
    maxCategories = 4,
    strictNearbyOnly = false,
  } = params;

  const queryNorm = normalizeProductQuery(query);
  const maxP = Math.max(1, maxProducts);
  const maxS = Math.max(1, maxShops);
  const maxC = Math.max(1, maxCategories);

  // Deduplicate approved shops with nearbyShops metadata taking precedence
  const nearbyIds = new Set(nearbyShops.map((s) => s.id));
  const mergedShopMap = new Map<string, Shop>();
  for (const s of nearbyShops) {
    if (isApprovedActiveRetailer(s)) mergedShopMap.set(s.id, s);
  }
  if (!strictNearbyOnly) {
    for (const s of shops) {
      if (isApprovedActiveRetailer(s) && !mergedShopMap.has(s.id)) {
        mergedShopMap.set(s.id, s);
      }
    }
  }
  const approvedShops = Array.from(mergedShopMap.values());

  const resolveShopMaterials = (shop: Shop): MaterialItem[] => {
    const own = Array.isArray(shop.materials) ? shop.materials : [];
    if (own.length > 0) return own;
    return materialsByShopId[shop.id] ?? [];
  };

  if (!queryNorm) {
    // When empty, return only active categories backed by real Firestore shops/products + top nearby products
    const countsByCat = new Map<string, { shops: number; products: number }>();
    const featuredProducts: SmartProductSuggestion[] = [];

    for (const shop of approvedShops) {
      const catId = resolveCategoryIdFromShopType(shop.shopType);
      const mats = resolveShopMaterials(shop).filter((m) => isMaterialAvailable(m));
      const entry = countsByCat.get(catId) ?? { shops: 0, products: 0 };
      entry.shops += 1;
      entry.products += mats.length;
      countsByCat.set(catId, entry);

      if (nearbyIds.has(shop.id)) {
        for (const m of mats.slice(0, 2)) {
          const pricing = resolveStoredProductGstPricing(m);
          featuredProducts.push({
            product: m,
            shop,
            finalPrice: pricing.finalPrice,
            thumbnailUrl: getProductListingThumbnailUrl(m),
            brandLabel: (m.brand || m.company || '').trim(),
            isNearby: true,
            distanceKm:
              typeof shop.straightLineKm === 'number' ? shop.straightLineKm : shop.distanceKm,
            score: 10,
          });
        }
      }
    }

    const categories: SmartCategorySuggestion[] = searchShopCategories('')
      .matches.map((category) => {
        const stats = countsByCat.get(category.id) ?? { shops: 0, products: 0 };
        return {
          category,
          shopCount: stats.shops,
          productCount: stats.products,
        };
      })
      .filter((c) => c.shopCount > 0 || c.productCount > 0)
      .sort((a, b) => b.productCount - a.productCount || b.shopCount - a.shopCount)
      .slice(0, maxC);

    return {
      products: featuredProducts.slice(0, maxP),
      shops: [],
      categories,
    };
  }

  const queryTokens = queryNorm.split(' ').filter(Boolean);
  const productSuggestions: SmartProductSuggestion[] = [];
  const shopSuggestions: SmartShopSuggestion[] = [];
  const categoryStats = new Map<string, { shops: number; products: number }>();

  for (const shop of approvedShops) {
    const isNearby = nearbyIds.has(shop.id);
    const distKm = isNearby
      ? typeof shop.straightLineKm === 'number'
        ? shop.straightLineKm
        : shop.distanceKm
      : undefined;
    const mats = resolveShopMaterials(shop);
    const shopCatId = resolveCategoryIdFromShopType(shop.shopType);

    let shopMatchedProdCount = 0;
    for (const m of mats) {
      if (!isMaterialAvailable(m)) continue;
      const catEntry = categoryStats.get(shopCatId) ?? { shops: 0, products: 0 };
      catEntry.products += 1;
      categoryStats.set(shopCatId, catEntry);

      const pScore = scoreMaterialMatch(m, queryNorm, queryTokens);
      if (pScore > 0) {
        shopMatchedProdCount += 1;
        const pricing = resolveStoredProductGstPricing(m);
        productSuggestions.push({
          product: m,
          shop,
          finalPrice: pricing.finalPrice,
          thumbnailUrl: getProductListingThumbnailUrl(m),
          brandLabel: (m.brand || m.company || '').trim(),
          isNearby,
          distanceKm: distKm,
          score: pScore + (isNearby ? 25 : 0),
        });
      }
    }

    const prevCat = categoryStats.get(shopCatId) ?? { shops: 0, products: 0 };
    prevCat.shops += 1;
    categoryStats.set(shopCatId, prevCat);

    const sScore = scoreShopMatch(shop, queryNorm, queryTokens, shopMatchedProdCount);
    if (sScore > 0) {
      shopSuggestions.push({
        shop,
        categoryLabelEn: getShopCategoryDisplayName(shop.shopType, 'en'),
        categoryLabelHi: getShopCategoryDisplayName(shop.shopType, 'hi'),
        isNearby,
        distanceKm: distKm,
        matchedProductCount: shopMatchedProdCount,
        score: sScore + (isNearby ? 25 : 0),
      });
    }
  }

  productSuggestions.sort((a, b) => {
    if (a.isNearby !== b.isNearby) return a.isNearby ? -1 : 1;
    if (b.score !== a.score) return b.score - a.score;
    return (a.distanceKm ?? 999) - (b.distanceKm ?? 999);
  });

  shopSuggestions.sort((a, b) => {
    if (a.isNearby !== b.isNearby) return a.isNearby ? -1 : 1;
    if (b.score !== a.score) return b.score - a.score;
    return (a.distanceKm ?? 999) - (b.distanceKm ?? 999);
  });

  const { matches: catMatches } = searchShopCategories(queryNorm);
  const categories: SmartCategorySuggestion[] = catMatches
    .map((category) => {
      const stats = categoryStats.get(category.id) ?? { shops: 0, products: 0 };
      return {
        category,
        shopCount: stats.shops,
        productCount: stats.products,
      };
    })
    .slice(0, maxC);

  return {
    products: productSuggestions.slice(0, maxP),
    shops: shopSuggestions.slice(0, maxS),
    categories,
  };
}

