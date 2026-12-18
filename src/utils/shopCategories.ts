import { SUPPORTED_LANGUAGE_CODES, type LanguageCode } from '../i18n/languages';
import { getLoadedLocaleBundle, getLocalizedValueFromBundle } from '../i18n/localeRegistry';

export interface ShopCategoryDefinition {
  id: string;
  nameHi: string;
  nameEn: string;
  /** Value saved to shops/{shopId}.shopType (<= 100 chars) */
  displayValue: string;
  emoji: string;
  keywords: string[];
}

export interface ProductFormFieldConfig {
  categoryId: string;
  headerTitleHi: string;
  headerSubtitleEn: string;
  photoLabel: string;
  defaultProductType: string;
  productTypeOptions?: string[];
  companyLabel: string;
  companyPlaceholder: string;
  companyRequired: boolean;
  defaultCompany: string;
  itemNameLabel: string;
  itemNamePlaceholder: string;
  showVariantField: boolean;
  variantLabel: string;
  variantPlaceholder: string;
  defaultVariant: string;
  quantityLabel: string;
  quantityPlaceholder: string;
  defaultQuantityLabel: string;
  unitLabel: string;
  unitOptions: string[];
  defaultUnit: string;
  priceLabel: string;
  purchasePriceLabel: string;
  stockLabel: string;
  descriptionLabel: string;
  descriptionPlaceholder: string;
  defaultSaleRate: string;
  defaultPurchaseRate: string;
  defaultStock: string;
  defaultGst: string;
}

export const SHOP_CATEGORIES: ShopCategoryDefinition[] = [
  {
    id: 'kirana',
    nameHi: 'किराना व जनरल स्टोर',
    nameEn: 'Grocery & General Store',
    displayValue: 'Grocery & General Store',
    emoji: '🛒',
    keywords: [
      'kirana', 'kirana store', 'grocery', 'grocery store', 'general store', 'general stores',
      'provision', 'supermarket', 'mart', 'staples',
      'wheat flour', 'pulses', 'rice', 'oil', 'spices', 'sugar', 'tea', 'biscuit',
      'किराना', 'किराना स्टोर', 'जनरल स्टोर', 'राशन', 'आटा', 'दाल', 'चावल', 'तेल', 'मसाले',
    ],
  },
  {
    id: 'clothing',
    nameHi: 'कपड़े व रेडीमेड वस्त्र',
    nameEn: 'Clothing & Garments',
    displayValue: 'Clothing & Garments',
    emoji: '👕',
    keywords: [
      'cloth', 'clothes', 'clothing', 'garment', 'garments', 'fashion', 'apparel', 'boutique',
      'ethnic wear', 'suit', 'shirt', 'tshirt', 'jeans', 'textile', 'tailor', 'readymade',
      'कपड़ा', 'कपड़े', 'वस्त्र', 'रेडीमेड', 'शर्ट', 'जींस',
    ],
  },
  {
    id: 'building_material',
    nameHi: 'भवन निर्माण सामग्री',
    nameEn: 'Building Material',
    displayValue: 'Building Material',
    emoji: '🧱',
    keywords: [
      'building', 'material', 'materials', 'construction', 'construction material', 'construction materials',
      'building material', 'building materials', 'building material store', 'builders',
      'cement', 'cement agency', 'cement steel', 'bricks', 'brick', 'eent', 'ent', 'eenten', 'kiln', 'bhatta',
      'steel', 'rebar', 'tmt', 'sariya', 'saria', 'iron rod',
      'sand', 'balu', 'baalu', 'ret', 'reti', 'morang', 'moram', 'stone dust',
      'aggregate', 'gravel', 'bajri', 'bajari', 'gitti', 'rodi', 'concrete', 'rcc',
      'tiles', 'tile', 'marble', 'granite',
      'बिल्डिंग', 'बिल्डिंग मटेरियल', 'भवन सामग्री', 'भवन निर्माण सामग्री', 'निर्माण', 'निर्माण सामग्री',
      'सीमेंट', 'ईंट', 'ईंटें', 'ईंटों', 'भट्ठा',
      'सरिया', 'स्टील', 'टीएमटी', 'बालू', 'रेत', 'रेती', 'मोरंग', 'मोरम',
      'बजरी', 'गिट्टी', 'रोड़ी', 'कंक्रीट', 'टाइल्स', 'मार्बल', 'ग्रेनाइट',
    ],
  },
  {
    id: 'paint',
    nameHi: 'पेंट व पॉलिश दुकान',
    nameEn: 'Paint & Polish Shop',
    displayValue: 'Paint & Polish Shop',
    emoji: '🎨',
    keywords: [
      'paint', 'paints', 'paint store', 'paints & polish', 'color', 'colour', 'asian paints', 'berger', 'nerolac', 'dulux',
      'putty', 'primer', 'distemper', 'enamel', 'emulsion', 'varnish', 'brush', 'roller', 'polish',
      'पेंट', 'पेंट स्टोर', 'रंग', 'पुट्टी', 'प्राइमर', 'डिस्टेंपर', 'वार्निश',
    ],
  },
  {
    id: 'hardware',
    nameHi: 'हार्डवेयर व सैनिटरी',
    nameEn: 'Hardware & Sanitary',
    displayValue: 'Hardware & Sanitary',
    emoji: '🔧',
    keywords: [
      'hardware', 'hardware store', 'tools', 'tool', 'pipe', 'plumbing', 'sanitary', 'sanitaryware', 'sanitary ware', 'tap', 'nut', 'bolt',
      'lock', 'door', 'fitting', 'screw', 'plywood', 'glass', 'wire', 'pump',
      'हार्डवेयर', 'हार्डवेयर स्टोर', 'पाइप', 'प्लंबिंग', 'सैनिटरी', 'ताला', 'औज़ार', 'प्लाईवुड',
    ],
  },
  {
    id: 'restaurant',
    nameHi: 'रेस्टोरेंट व होटल',
    nameEn: 'Restaurant & Hotel',
    displayValue: 'Restaurant & Hotel',
    emoji: '🍽️',
    keywords: [
      'restaurant', 'hotel', 'diner', 'food', 'cafe', 'fast food', 'sweets', 'bakery',
      'meals', 'snacks', 'catering', 'tiffin', 'kitchen', 'beverages',
      'होटल', 'रेस्टोरेंट', 'भोजन', 'मिठाई', 'नाश्ता',
    ],
  },
  {
    id: 'vegetable',
    nameHi: 'सब्जी मंडी व दुकान',
    nameEn: 'Vegetable Shop',
    displayValue: 'Vegetable Shop',
    emoji: '🥬',
    keywords: [
      'vegetable', 'vegetables', 'vegetable store', 'sabzi', 'veggies', 'greens', 'market', 'fresh', 'potato',
      'onion', 'tomato', 'organic', 'सब्जी', 'सब्जी दुकान', 'सब्ज़ियाँ', 'आलू', 'प्याज़', 'टमाटर',
    ],
  },
  {
    id: 'fruit',
    nameHi: 'फल दुकान',
    nameEn: 'Fruit Shop',
    displayValue: 'Fruit Shop',
    emoji: '🍎',
    keywords: [
      'fruit', 'fruits', 'fruit store', 'mango', 'apple', 'banana', 'juice', 'dry fruit', 'fresh fruit',
      'फल', 'फल दुकान', 'आम', 'सेब', 'केला', 'जूस',
    ],
  },
  {
    id: 'electronics',
    nameHi: 'इलेक्ट्रॉनिक्स व इलेक्ट्रिकल',
    nameEn: 'Electronics & Electrical',
    displayValue: 'Electronics & Electrical',
    emoji: '📺',
    keywords: [
      'electronic', 'electronics', 'electronics store', 'electrical', 'electricals', 'electrical store', 'electric',
      'tv', 'fridge', 'ac', 'cooler', 'fan', 'bulb', 'led', 'wire', 'switch', 'inverter', 'battery', 'appliance',
      'इलेक्ट्रॉनिक्स', 'बिजली', 'पंखा', 'बल्ब', 'तार', 'स्विच', 'बैटरी',
    ],
  },
  {
    id: 'mobile',
    nameHi: 'मोबाइल व एक्सेसरीज़',
    nameEn: 'Mobile & Accessories',
    displayValue: 'Mobile & Accessories',
    emoji: '📱',
    keywords: [
      'mobile', 'phone', 'smartphone', 'iphone', 'android', 'charger', 'earphone', 'repair',
      'sim', 'recharge', 'cover', 'tempered', 'gadget', 'मोबाइल', 'फ़ोन', 'चार्जर', 'रिपेयर',
    ],
  },
  {
    id: 'footwear',
    nameHi: 'जूते-चप्पल दुकान',
    nameEn: 'Footwear & Shoes',
    displayValue: 'Footwear & Shoes',
    emoji: '👟',
    keywords: [
      'footwear', 'shoe', 'shoes', 'slipper', 'slippers', 'sandal', 'sandals',
      'sneaker', 'boot', 'leather', 'जूते', 'चप्पल', 'सैंडल',
    ],
  },
  {
    id: 'furniture',
    nameHi: 'फ़र्नीचर व लकड़ी कार्य',
    nameEn: 'Furniture & Woodwork',
    displayValue: 'Furniture & Woodwork',
    emoji: '🛋️',
    keywords: [
      'furniture', 'sofa', 'bed', 'chair', 'table', 'wardrobe', 'cupboard', 'mattress', 'wood', 'carpenter',
      'फ़र्नीचर', 'सोफ़ा', 'पलंग', 'कुर्सी', 'मेज़', 'अलमारी', 'लकड़ी',
    ],
  },
  {
    id: 'medical',
    nameHi: 'मेडिकल स्टोर व फ़ार्मेसी',
    nameEn: 'Medical Store & Pharmacy',
    displayValue: 'Medical Store & Pharmacy',
    emoji: '💊',
    keywords: [
      'medical', 'medicine', 'pharmacy', 'chemist', 'drug', 'tablet', 'syrup', 'clinic', 'health',
      'मेडिकल', 'दवा', 'दवाई', 'फ़ार्मेसी', 'स्वास्थ्य',
    ],
  },
  {
    id: 'stationery',
    nameHi: 'स्टेशनरी व पुस्तक भंडार',
    nameEn: 'Stationery & Books',
    displayValue: 'Stationery & Books',
    emoji: '📚',
    keywords: [
      'stationery', 'stationary', 'book', 'books', 'notebook', 'register', 'pen', 'pencil', 'bag',
      'school', 'office', 'print', 'स्टेशनरी', 'किताब', 'कॉपी', 'पेन', 'स्कूल',
    ],
  },
  {
    id: 'cosmetic',
    nameHi: 'कॉस्मेटिक व सौंदर्य स्टोर',
    nameEn: 'Cosmetic & Beauty Store',
    displayValue: 'Cosmetic & Beauty Store',
    emoji: '💄',
    keywords: [
      'cosmetic', 'cosmetics', 'beauty', 'makeup', 'cream', 'lipstick', 'perfume', 'salon',
      'shampoo', 'soap', 'jewellery', 'bangles', 'skincare', 'सौंदर्य', 'क्रीम', 'श्रृंगार',
    ],
  },
  {
    id: 'dairy',
    nameHi: 'डेयरी व दूध दुकान',
    nameEn: 'Dairy & Milk Shop',
    displayValue: 'Dairy & Milk Shop',
    emoji: '🥛',
    keywords: [
      'dairy', 'milk', 'cottage cheese', 'curd', 'yogurt', 'clarified butter', 'butter', 'cheese', 'ice cream',
      'डेयरी', 'दूध', 'दही', 'पनीर', 'मक्खन', 'घी',
    ],
  },
  {
    id: 'other',
    nameHi: 'अन्य दुकानें',
    nameEn: 'Other Shops',
    displayValue: 'Other Shops',
    emoji: '🏪',
    keywords: [
      'other', 'custom', 'shop', 'store', 'traders', 'enterprises', 'mart', 'service',
      'अन्य', 'दुकान', 'स्टोर', 'ट्रेडर्स',
    ],
  },
];

function normalizeText(value: string): string {
  return value
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[()\-_/.,&+|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const HAS_DEVANAGARI_REGEX = /[\u0900-\u097F]/;

export function textMatchesKeyword(normalizedHaystack: string, rawKeyword: string): boolean {
  const kw = normalizeText(rawKeyword);
  if (!kw || !normalizedHaystack) return false;
  if (` ${normalizedHaystack} `.includes(` ${kw} `)) {
    return true;
  }
  if (HAS_DEVANAGARI_REGEX.test(kw) && kw.length >= 3) {
    return normalizedHaystack.includes(kw);
  }
  if (kw.length >= 6 && !kw.includes(' ')) {
    const tokens = normalizedHaystack.split(' ');
    return tokens.some((tok) => tok.startsWith(kw));
  }
  return false;
}

export function searchShopCategories(rawQuery: string): {
  matches: ShopCategoryDefinition[];
  hasExactMatch: boolean;
} {
  const q = normalizeText(rawQuery);
  if (!q) {
    return { matches: SHOP_CATEGORIES, hasExactMatch: true };
  }
  const tokens = q.split(' ').filter(Boolean);

  const scored = SHOP_CATEGORIES.map((cat) => {
    const hayEn = normalizeText(cat.nameEn);
    const hayHi = normalizeText(cat.nameHi);
    const hayVal = normalizeText(cat.displayValue);
    const hayKeywords = cat.keywords.map(normalizeText);
    const fullHaystack = [hayEn, hayHi, hayVal, ...hayKeywords].join(' ');

    let score = 0;
    let exact = false;

    if (hayEn === q || hayHi === q || hayVal === q || hayKeywords.includes(q)) {
      score += 100;
      exact = true;
    } else if (
      hayEn.includes(q) ||
      hayHi.includes(q) ||
      hayKeywords.some((k) => k.includes(q) || q.includes(k))
    ) {
      score += 65;
    } else {
      let tokenHits = 0;
      for (const tok of tokens) {
        if (fullHaystack.includes(tok)) {
          tokenHits += 1;
          score += 20;
        } else if (tok.length >= 3) {
          const stem = tok.slice(0, Math.max(3, tok.length - 1));
          if (fullHaystack.includes(stem)) {
            tokenHits += 1;
            score += 12;
          }
        }
      }
      if (tokenHits === 0) {
        score = 0;
      }
    }

    return { cat, score, exact };
  })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  return {
    matches: scored.map((s) => s.cat),
    hasExactMatch: scored.some((s) => s.exact),
  };
}

function getLoadedLocalizedCategoryLabels(catId: string): string[] {
  const labels: string[] = [];
  for (const code of SUPPORTED_LANGUAGE_CODES) {
    if (code === 'en' || code === 'hi') continue;
    const bundle = getLoadedLocaleBundle(code);
    const val = bundle?.categories?.[catId];
    if (val) labels.push(val);
  }
  return labels;
}

export function resolveCategoryIdFromShopType(shopType?: string): string {
  const clean = normalizeText(shopType || '');
  if (!clean) return 'building_material';

  for (const cat of SHOP_CATEGORIES) {
    if (
      normalizeText(cat.displayValue) === clean ||
      normalizeText(cat.nameEn) === clean ||
      normalizeText(cat.nameHi) === clean ||
      cat.id === clean ||
      getLoadedLocalizedCategoryLabels(cat.id).some((lbl) => normalizeText(lbl) === clean)
    ) {
      return cat.id;
    }
  }
  let bestCatId = '';
  let bestScore = 0;
  for (const cat of SHOP_CATEGORIES) {
    if (cat.id === 'other') continue;
    let score = 0;
    const candidates = [
      cat.nameEn,
      cat.nameHi,
      ...cat.keywords,
      ...getLoadedLocalizedCategoryLabels(cat.id),
    ];
    for (const candidate of candidates) {
      if (textMatchesKeyword(clean, candidate)) {
        const kwLen = normalizeText(candidate).length;
        // Downweight overly generic retail words when a specific category keyword also matches
        const isGeneric = kwLen <= 4 && /^(mart|shop|store|food)$/i.test(normalizeText(candidate));
        const weight = isGeneric ? 2 : kwLen + 10;
        if (weight > score) {
          score = weight;
        }
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCatId = cat.id;
    }
  }
  return bestCatId || 'other';
}

export function resolveAllMatchingCategoryIdsFromText(rawText?: string): string[] {
  const clean = normalizeText(rawText || '');
  if (!clean) return [];
  const matched: string[] = [];
  for (const cat of SHOP_CATEGORIES) {
    if (cat.id === 'other') continue;
    const localized = getLoadedLocalizedCategoryLabels(cat.id);
    const directExact =
      normalizeText(cat.displayValue) === clean ||
      normalizeText(cat.nameEn) === clean ||
      normalizeText(cat.nameHi) === clean ||
      cat.id === clean ||
      localized.some((lbl) => normalizeText(lbl) === clean);
    if (
      directExact ||
      textMatchesKeyword(clean, cat.nameEn) ||
      textMatchesKeyword(clean, cat.nameHi) ||
      cat.keywords.some((k) => textMatchesKeyword(clean, k)) ||
      localized.some((lbl) => textMatchesKeyword(clean, lbl))
    ) {
      matched.push(cat.id);
    }
  }
  return matched;
}

export function findCategoryDefinition(shopType?: string): ShopCategoryDefinition | undefined {
  const id = resolveCategoryIdFromShopType(shopType);
  return SHOP_CATEGORIES.find((c) => c.id === id);
}

export function getShopCategoryDisplayName(
  shopTypeOrId?: string,
  lang: LanguageCode = 'en'
): string {
  const raw = (shopTypeOrId || '').trim();
  if (!raw) {
    const def = SHOP_CATEGORIES.find((c) => c.id === 'building_material');
    if (!def) return 'Building Material';
    if (lang === 'hi') return def.nameHi;
    if (lang === 'en') return def.nameEn;
    return getLocalizedValueFromBundle(lang, 'categories', def.id) || def.nameEn;
  }
  const exact = SHOP_CATEGORIES.find(
    (c) =>
      c.id === raw ||
      normalizeText(c.displayValue) === normalizeText(raw) ||
      normalizeText(c.nameEn) === normalizeText(raw) ||
      normalizeText(c.nameHi) === normalizeText(raw)
  );
  if (exact) {
    if (lang === 'hi') return exact.nameHi;
    if (lang === 'en') return exact.nameEn;
    return getLocalizedValueFromBundle(lang, 'categories', exact.id) || exact.nameEn;
  }
  if (lang !== 'en' && lang !== 'hi') {
    return (
      getLocalizedValueFromBundle(lang, 'categories', raw) ||
      getLocalizedValueFromBundle(lang, 'phrases', raw) ||
      raw
    );
  }
  return raw;
}

const UNIT_HI_MAP: Record<string, string> = {
  Bag: 'बोरी',
  Pcs: 'पीस',
  Piece: 'पीस',
  kg: 'किग्रा',
  Kg: 'किग्रा',
  '500g': '५०० ग्राम',
  '250g': '२५० ग्राम',
  Ton: 'टन',
  'Sq.Ft': 'वर्ग फुट',
  Box: 'बॉक्स',
  Litre: 'लीटर',
  '500ml': '५०० मिली',
  '4L Bucket': '४ ली. बाल्टी',
  '10L Bucket': '१० ली. बाल्टी',
  '20L Drum': '२० ली. ड्रम',
  Packet: 'पैकेट',
  Pack: 'पैक',
  Set: 'सेट',
  Pair: 'जोड़ी',
  Meter: 'मीटर',
  Feet: 'फुट',
  Plate: 'प्लेट',
  Half: 'हाफ',
  Full: 'फुल',
  Cup: 'कप',
  Bundle: 'गट्ठा',
  Dozen: 'दर्जन',
  Combo: 'कॉम्बो',
  Strip: 'पत्ता',
  Bottle: 'बोतल',
  Quintal: 'क्विंटल',
};

const CATEGORY_LABEL_HI_MAP: Record<string, string> = {
  Paint: 'पेंट',
  Primer: 'प्राइमर',
  'Wall Putty': 'वॉल पुट्टी',
  Distemper: 'डिस्टेंपर',
  Enamel: 'इनेमल',
  'Varnish & Brush': 'वार्निश व ब्रश',
  Grocery: 'किराना',
  'Grains & Flours': 'अनाज व आटा',
  'Cooking Oil': 'खाना पकाने का तेल',
  'Spices & Seasoning': 'मसाले',
  'Snacks & Drinks': 'स्नैक्स व पेय',
  Household: 'घरेलू सामान',
  Garments: 'वस्त्र',
  'Men Wear': 'पुरुष परिधान',
  'Women Wear': 'महिला परिधान',
  'Kids Wear': 'बच्चों के कपड़े',
  'Ethnic Wear': 'पारंपरिक परिधान',
  'Winter Wear': 'सर्दियों के कपड़े',
  Hardware: 'हार्डवेयर',
  'Pipes & Plumbing': 'पाइप व प्लंबिंग',
  Tools: 'औज़ार',
  'Door Fittings': 'दरवाज़ा फिटिंग',
  Sanitary: 'सैनिटरी',
  'Plywood & Locks': 'प्लाईवुड व ताले',
  'Food & Meals': 'भोजन व व्यंजन',
  'Meal Platter': 'स्पेशल थाली',
  'Snacks & Fast Food': 'नाश्ता व फ़ास्ट फ़ूड',
  'Sweets & Bakery': 'मिठाई व बेकरी',
  Beverages: 'पेय पदार्थ',
  Vegetables: 'सब्ज़ियाँ',
  'Leafy Greens': 'हरी पत्तेदार सब्ज़ियाँ',
  'Root Vegetables': 'जड़ वाली सब्ज़ियाँ',
  'Organic Veggies': 'जैविक सब्ज़ियाँ',
  Fruits: 'फल',
  'Seasonal Fruits': 'मौसमी फल',
  'Imported Fruits': 'आयातित फल',
  'Dry Fruits': 'सूखे मेवे',
  Electronics: 'इलेक्ट्रॉनिक्स',
  'Home Appliances': 'घरेलू उपकरण',
  'Lighting & LED': 'लाइटिंग व एलईडी',
  'Fans & Coolers': 'पंखे व कूलर',
  'Inverter & Battery': 'इन्वटर व बैटरी',
  'Mobile & Accessories': 'मोबाइल व एक्सेसरीज़',
  Smartphones: 'स्मार्टफ़ोन',
  'Chargers & Cables': 'चार्जर व केबल',
  'Audio & Earbuds': 'ऑडियो व ईयरबड्स',
  'Covers & Glass': 'कवर व ग्लास',
  Footwear: 'फ़ुटवियर',
  'Sports Shoes': 'स्पोर्ट्स जूते',
  'Formal Shoes': 'फ़ॉर्मल जूते',
  'Sandals & Slippers': 'सैंडल व चप्पल',
  'Kids Footwear': 'बच्चों के जूते',
  Furniture: 'फ़र्नीचर',
  'Sofa & Chairs': 'सोफ़ा व कुर्सियाँ',
  'Beds & Mattresses': 'पलंग व गद्दे',
  'Tables & Desks': 'मेज़ व डेस्क',
  'Wardrobes & Storage': 'अलमारी व स्टोरेज',
  'Medical & Health': 'मेडिकल व स्वास्थ्य',
  'OTC Medicines': 'सामान्य दवाइयाँ',
  'Syrups & Tonics': 'सिरप व टॉनिक',
  'First Aid & Surgical': 'प्राथमिक उपचार व सर्जिकल',
  'Baby & Nutrition': 'शिशु व पोषण',
  Stationery: 'स्टेशनरी',
  'Notebooks & Registers': 'कॉपियाँ व रजिस्टर',
  'Pens & Art': 'पेन व कला सामग्री',
  Books: 'पुस्तकें',
  'School Bags & Kits': 'स्कूल बैग व किट',
  'Cosmetics & Beauty': 'सौंदर्य व प्रसाधन',
  'Skin Care': 'त्वचा देखभाल',
  Makeup: 'मेकअप',
  'Hair Care': 'बाल देखभाल',
  'Fragrance & Accessories': 'परफ़्यूम व श्रृंगार',
  'Dairy & Milk': 'डेयरी व दूध',
  'Fresh Milk': 'ताज़ा दूध',
  'Cheese & Yogurt': 'पनीर व दही',
  'Butter & Cream': 'मक्खन व क्रीम',
  'Dairy Beverages': 'डेयरी पेय',
  Cement: 'सीमेंट',
  Bricks: 'ईंटें',
  Steel: 'सरिया व स्टील',
  Sand: 'बालू व रेत',
  Aggregate: 'गिट्टी व बजरी',
  Tiles: 'टाइल्स',
  'Pipes & Electrical': 'पाइप व बिजली सामान',
  'General Product': 'सामान्य उत्पाद',
  Other: 'अन्य',
};

export function getLocalizedUnitLabel(unit: string, lang: LanguageCode = 'en'): string {
  const clean = (unit || '').trim();
  if (!clean) {
    if (lang === 'hi') return 'पीस';
    if (lang === 'en') return 'Piece';
    return getLocalizedValueFromBundle(lang, 'units', 'Piece') || 'Piece';
  }
  if (lang === 'hi') return UNIT_HI_MAP[clean] || clean;
  if (lang === 'en') return clean;
  return getLocalizedValueFromBundle(lang, 'units', clean) || clean;
}

export function getLocalizedProductCategoryLabel(
  category: string,
  lang: LanguageCode = 'en'
): string {
  const clean = (category || '').trim();
  if (!clean) {
    if (lang === 'hi') return 'अन्य';
    if (lang === 'en') return 'Other';
    return getLocalizedValueFromBundle(lang, 'categories', 'Other') || 'Other';
  }
  if (lang === 'hi') return CATEGORY_LABEL_HI_MAP[clean] || clean;
  if (lang === 'en') return clean;
  return (
    getLocalizedValueFromBundle(lang, 'categories', clean) ||
    getLocalizedValueFromBundle(lang, 'phrases', clean) ||
    clean
  );
}

/**
 * Category-specific product upload fields for AddMaterialView
 */
export function getProductFormConfig(
  shopType?: string,
  lang: LanguageCode = 'en'
): ProductFormFieldConfig {
  const catId = resolveCategoryIdFromShopType(shopType);
  const isHi = lang === 'hi';

  switch (catId) {
    case 'paint':
      return {
        categoryId: 'paint',
        headerTitleHi: isHi ? 'पेंट उत्पाद जोड़ें (पेंट दुकान)' : 'Add Paint Product (Paint Shop)',
        headerSubtitleEn: isHi
          ? 'पेंट फ़ोटो, कंपनी, शेड/रंग, लीटर व मूल्य दर्ज करें'
          : 'Paint Photo, Company, Shade/Color, Litre/Quantity & Price',
        photoLabel: isHi ? 'पेंट उत्पाद की फ़ोटो अपलोड करें' : 'Upload Paint Product Photo',
        defaultProductType: 'Paint',
        productTypeOptions: ['Paint', 'Primer', 'Wall Putty', 'Distemper', 'Enamel', 'Varnish & Brush'],
        companyLabel: isHi ? 'कंपनी का नाम *' : 'Company Name *',
        companyPlaceholder: isHi ? 'जैसे एशियन पेंट्स, बर्जर, नेरोलैक' : 'e.g. Asian Paints, Berger, Nerolac',
        companyRequired: true,
        defaultCompany: isHi ? 'एशियन पेंट्स' : 'Asian Paints',
        itemNameLabel: isHi ? 'पेंट का नाम *' : 'Paint Name *',
        itemNamePlaceholder: isHi ? 'जैसे एपेक्स अल्टीमा एक्सटीरियर इमल्शन' : 'e.g. Apex Ultima Exterior Emulsion',
        showVariantField: true,
        variantLabel: isHi ? 'रंग / शेड' : 'Color / Shade',
        variantPlaceholder: isHi ? 'जैसे आइवरी व्हाइट, स्काई ब्लू' : 'e.g. Ivory White, Sky Blue, Terracotta',
        defaultVariant: isHi ? 'शुद्ध सफ़ेद' : 'Pure White',
        quantityLabel: isHi ? 'मात्रा / पैक आकार' : 'Volume / Pack Size',
        quantityPlaceholder: isHi ? 'जैसे ४ लीटर बाल्टी, २० लीटर ड्रम' : 'e.g. 4 Litre Bucket, 20 Litre Drum',
        defaultQuantityLabel: isHi ? '४ लीटर' : '4 Litre',
        unitLabel: isHi ? 'इकाई' : 'Unit',
        unitOptions: ['Litre', '4L Bucket', '10L Bucket', '20L Drum', 'Kg', 'Piece'],
        defaultUnit: 'Litre',
        priceLabel: isHi ? 'बिक्री मूल्य (₹) *' : 'Selling Price (₹) *',
        purchasePriceLabel: isHi ? 'खरीद मूल्य (₹)' : 'Purchase Price (₹)',
        stockLabel: isHi ? 'उपलब्ध स्टॉक' : 'Available Stock',
        descriptionLabel: isHi ? 'विवरण' : 'Description',
        descriptionPlaceholder: isHi
          ? 'फ़िनिश, कवरेज, वॉटरप्रूफ़िंग व उपयोग का विवरण लिखें...'
          : 'Enter finish, coverage, waterproofing, and usage details...',
        defaultSaleRate: '420',
        defaultPurchaseRate: '360',
        defaultStock: '40',
        defaultGst: '18',
      };

    case 'kirana':
      return {
        categoryId: 'kirana',
        headerTitleHi: isHi ? 'किराना उत्पाद जोड़ें (किराना व जनरल स्टोर)' : 'Add Grocery Product (Grocery & General Store)',
        headerSubtitleEn: isHi
          ? 'वस्तु फ़ोटो, ब्रांड, उत्पाद का नाम, वज़न/पैक व मूल्य'
          : 'Item Photo, Brand, Product Name, Weight/Pack & Price',
        photoLabel: isHi ? 'उत्पाद की फ़ोटो अपलोड करें' : 'Upload Product Photo',
        defaultProductType: 'Grocery',
        productTypeOptions: ['Grocery', 'Grains & Flours', 'Cooking Oil', 'Spices & Seasoning', 'Snacks & Drinks', 'Household'],
        companyLabel: isHi ? 'ब्रांड / कंपनी' : 'Brand / Company',
        companyPlaceholder: isHi ? 'जैसे आशीर्वाद, फ़ॉर्च्यून, टाटा या स्थानीय ब्रांड' : 'e.g. Aashirvaad, Fortune, Tata, or Local Brand',
        companyRequired: false,
        defaultCompany: isHi ? 'स्थानीय / ताज़ा' : 'Local / Fresh',
        itemNameLabel: isHi ? 'उत्पाद का नाम *' : 'Product Name *',
        itemNamePlaceholder: isHi ? 'जैसे चक्की आटा, अरहर दाल, सरसों तेल' : 'e.g. Whole Wheat Flour, Yellow Lentils, Mustard Oil',
        showVariantField: true,
        variantLabel: isHi ? 'किस्म / स्वाद' : 'Variety / Flavour',
        variantPlaceholder: isHi ? 'जैसे शुद्ध देशी, क्लासिक, जैविक ग्रेड' : 'e.g. Cold Pressed, Classic, Organic Grade',
        defaultVariant: isHi ? 'उत्तम गुणवत्ता' : 'Premium Quality',
        quantityLabel: isHi ? 'वज़न / पैक आकार' : 'Weight / Pack Size',
        quantityPlaceholder: isHi ? 'जैसे ५ किग्रा पैक, १ लीटर बोतल' : 'e.g. 5 Kg Pack, 1 Litre Bottle',
        defaultQuantityLabel: isHi ? '१ किग्रा' : '1 Kg',
        unitLabel: isHi ? 'इकाई' : 'Unit',
        unitOptions: ['Kg', '500g', '250g', 'Litre', 'Packet', 'Piece', 'Box'],
        defaultUnit: 'Kg',
        priceLabel: isHi ? 'बिक्री मूल्य (₹) *' : 'Selling Price (₹) *',
        purchasePriceLabel: isHi ? 'खरीद मूल्य (₹)' : 'Purchase Price (₹)',
        stockLabel: isHi ? 'उपलब्ध स्टॉक' : 'Available Stock',
        descriptionLabel: isHi ? 'विवरण' : 'Description',
        descriptionPlaceholder: isHi
          ? 'ताज़गी, पैक तिथि या उत्पाद का विवरण लिखें...'
          : 'Enter freshness, pack date, or product details...',
        defaultSaleRate: '65',
        defaultPurchaseRate: '55',
        defaultStock: '100',
        defaultGst: '5',
      };

    case 'clothing':
      return {
        categoryId: 'clothing',
        headerTitleHi: isHi ? 'कपड़ा उत्पाद जोड़ें (कपड़ा दुकान)' : 'Add Clothing Product (Clothing Shop)',
        headerSubtitleEn: isHi
          ? 'कपड़े की फ़ोटो, ब्रांड, नाम, रंग व आकार दर्ज करें'
          : 'Apparel Photo, Brand, Item Name, Color & Size',
        photoLabel: isHi ? 'कपड़े की फ़ोटो अपलोड करें' : 'Upload Clothing Photo',
        defaultProductType: 'Garments',
        productTypeOptions: ['Garments', 'Men Wear', 'Women Wear', 'Kids Wear', 'Ethnic Wear', 'Winter Wear'],
        companyLabel: isHi ? 'ब्रांड / कंपनी' : 'Brand / Company',
        companyPlaceholder: isHi ? 'जैसे रेमंड, एलन सॉली या स्थानीय बुटीक' : 'e.g. Raymond, Allen Solly, Local Boutique',
        companyRequired: false,
        defaultCompany: isHi ? 'फ़ैशन हब' : 'Fashion Hub',
        itemNameLabel: isHi ? 'वस्त्र का नाम *' : 'Clothing Item Name *',
        itemNamePlaceholder: isHi ? 'जैसे सूती शर्ट, सिल्क सूट, डेनिम जींस' : 'e.g. Cotton Formal Shirt, Silk Dress, Denim Jeans',
        showVariantField: true,
        variantLabel: isHi ? 'रंग व आकार' : 'Color & Size',
        variantPlaceholder: isHi ? 'जैसे नेवी ब्लू · आकार एल / एक्सएल' : 'e.g. Navy Blue · Size L / XL (38-42)',
        defaultVariant: isHi ? 'नीला · मध्यम आकार' : 'Blue · Size L',
        quantityLabel: isHi ? 'पैक / सेट जानकारी' : 'Pack / Set Info',
        quantityPlaceholder: isHi ? 'जैसे १ पीस, २-पीस सेट' : 'e.g. Single Piece, 2-Piece Set',
        defaultQuantityLabel: isHi ? '१ पीस' : '1 Piece',
        unitLabel: isHi ? 'इकाई' : 'Unit',
        unitOptions: ['Piece', 'Set', 'Pair', 'Meter'],
        defaultUnit: 'Piece',
        priceLabel: isHi ? 'बिक्री मूल्य (₹) *' : 'Selling Price (₹) *',
        purchasePriceLabel: isHi ? 'खरीद मूल्य (₹)' : 'Purchase Price (₹)',
        stockLabel: isHi ? 'स्टॉक (संख्या)' : 'Stock (Pieces)',
        descriptionLabel: isHi ? 'कपड़ा व देखभाल विवरण' : 'Fabric & Care Details',
        descriptionPlaceholder: isHi
          ? 'कपड़े का प्रकार (सूती/रेशमी), फ़िट व धुलाई निर्देश लिखें...'
          : 'Enter fabric type (Cotton/Silk), fit, and wash instructions...',
        defaultSaleRate: '699',
        defaultPurchaseRate: '480',
        defaultStock: '25',
        defaultGst: '5',
      };

    case 'hardware':
      return {
        categoryId: 'hardware',
        headerTitleHi: isHi ? 'हार्डवेयर वस्तु जोड़ें (हार्डवेयर दुकान)' : 'Add Hardware Item (Hardware Store)',
        headerSubtitleEn: isHi
          ? 'उत्पाद फ़ोटो, कंपनी, वस्तु का नाम, आकार व मूल्य'
          : 'Product Photo, Company, Item Name, Size/Inch & Price',
        photoLabel: isHi ? 'हार्डवेयर वस्तु की फ़ोटो अपलोड करें' : 'Upload Hardware Item Photo',
        defaultProductType: 'Hardware',
        productTypeOptions: ['Hardware', 'Pipes & Plumbing', 'Tools', 'Door Fittings', 'Sanitary', 'Plywood & Locks'],
        companyLabel: isHi ? 'कंपनी का नाम' : 'Company Name',
        companyPlaceholder: isHi ? 'जैसे एस्ट्रल, जैगुआर, गोदरेज, बॉश' : 'e.g. Astral, Jaquar, Godrej, Bosch, Taparia',
        companyRequired: false,
        defaultCompany: isHi ? 'एस्ट्रल' : 'Astral',
        itemNameLabel: isHi ? 'वस्तु का नाम *' : 'Item Name *',
        itemNamePlaceholder: isHi ? 'जैसे सीपीवीसी पाइप, पीतल नल, दरवाज़ा ताला' : 'e.g. CPVC Pipe, Brass Tap, Door Lock',
        showVariantField: true,
        variantLabel: isHi ? 'आकार / सामग्री' : 'Size / Material',
        variantPlaceholder: isHi ? 'जैसे १ इंच · भारी पीतल / स्टेनलेस स्टील' : 'e.g. 1 Inch · Heavy Brass / Stainless Steel',
        defaultVariant: isHi ? 'मानक आकार' : 'Standard Size',
        quantityLabel: isHi ? 'लंबाई / पैक मात्रा' : 'Length / Pack Quantity',
        quantityPlaceholder: isHi ? 'जैसे १० फुट पाइप, ५० का बॉक्स' : 'e.g. 10 Feet Pipe, Box of 50',
        defaultQuantityLabel: isHi ? '१ पीस' : '1 Piece',
        unitLabel: isHi ? 'इकाई' : 'Unit',
        unitOptions: ['Piece', 'Set', 'Kg', 'Meter', 'Feet', 'Box'],
        defaultUnit: 'Piece',
        priceLabel: isHi ? 'बिक्री मूल्य (₹) *' : 'Selling Price (₹) *',
        purchasePriceLabel: isHi ? 'खरीद मूल्य (₹)' : 'Purchase Price (₹)',
        stockLabel: isHi ? 'उपलब्ध स्टॉक' : 'Available Stock',
        descriptionLabel: isHi ? 'विवरण' : 'Description',
        descriptionPlaceholder: isHi
          ? 'मज़बूती, माप, वारंटी व उपयोग की जानकारी लिखें...'
          : 'Enter durability, dimensions, warranty, and usage details...',
        defaultSaleRate: '240',
        defaultPurchaseRate: '180',
        defaultStock: '50',
        defaultGst: '18',
      };

    case 'restaurant':
      return {
        categoryId: 'restaurant',
        headerTitleHi: isHi ? 'मेनू व्यंजन जोड़ें (रेस्टोरेंट व होटल)' : 'Add Menu Dish / Meal (Restaurant & Hotel)',
        headerSubtitleEn: isHi
          ? 'व्यंजन फ़ोटो, प्रकार, नाम, प्लेट मात्रा व मूल्य'
          : 'Dish Photo, Kitchen/Type, Dish Name, Portion & Price',
        photoLabel: isHi ? 'व्यंजन की फ़ोटो अपलोड करें' : 'Upload Dish Photo',
        defaultProductType: 'Food & Meals',
        productTypeOptions: ['Food & Meals', 'Meal Platter', 'Snacks & Fast Food', 'Sweets & Bakery', 'Beverages'],
        companyLabel: isHi ? 'रसोई / भोजन प्रकार' : 'Kitchen / Cuisine Type',
        companyPlaceholder: isHi ? 'जैसे शुद्ध शाकाहारी, विशेष रसोई' : 'e.g. Pure Veg, Special Kitchen, Bakery',
        companyRequired: false,
        defaultCompany: isHi ? 'शुद्ध शाकाहारी रसोई' : 'Pure Veg Kitchen',
        itemNameLabel: isHi ? 'व्यंजन का नाम *' : 'Dish / Item Name *',
        itemNamePlaceholder: isHi ? 'जैसे स्पेशल पनीर थाली, मसाला डोसा, बिरयानी' : 'e.g. Special Cottage Cheese Meal, Masala Dosa, Veg Biryani',
        showVariantField: true,
        variantLabel: isHi ? 'प्लेट मात्रा / स्वाद' : 'Portion / Spice Level',
        variantPlaceholder: isHi ? 'जैसे फुल प्लेट · मध्यम मसाला' : 'e.g. Full Plate · Medium Spicy',
        defaultVariant: isHi ? 'फुल प्लेट' : 'Full Plate',
        quantityLabel: isHi ? 'परोसने की मात्रा' : 'Serving Size',
        quantityPlaceholder: isHi ? 'जैसे १ फुल भोजन प्लेट' : 'e.g. 1 Full Meal Plate',
        defaultQuantityLabel: isHi ? '१ प्लेट' : '1 Plate',
        unitLabel: isHi ? 'इकाई' : 'Unit',
        unitOptions: ['Plate', 'Half', 'Full', 'Kg', 'Box', 'Cup'],
        defaultUnit: 'Plate',
        priceLabel: isHi ? 'मेनू मूल्य (₹) *' : 'Menu Price (₹) *',
        purchasePriceLabel: isHi ? 'लागत मूल्य (₹)' : 'Cost Price (₹)',
        stockLabel: isHi ? 'उपलब्ध प्लेटें' : 'Available Servings',
        descriptionLabel: isHi ? 'सामग्री व विवरण' : 'Ingredients & Details',
        descriptionPlaceholder: isHi
          ? 'थाली या व्यंजन में क्या शामिल है इसका विवरण लिखें...'
          : 'Describe what is included in the meal and preparation details...',
        defaultSaleRate: '160',
        defaultPurchaseRate: '90',
        defaultStock: '50',
        defaultGst: '5',
      };

    case 'vegetable':
      return {
        categoryId: 'vegetable',
        headerTitleHi: isHi ? 'ताज़ी सब्जी जोड़ें (सब्जी दुकान)' : 'Add Fresh Vegetable (Vegetable Shop)',
        headerSubtitleEn: isHi
          ? 'सब्जी फ़ोटो, नाम, गुणवत्ता, वज़न व मूल्य'
          : 'Vegetable Photo, Name, Quality, Weight & Price',
        photoLabel: isHi ? 'सब्जी की फ़ोटो अपलोड करें' : 'Upload Vegetable Photo',
        defaultProductType: 'Vegetables',
        productTypeOptions: ['Vegetables', 'Leafy Greens', 'Root Vegetables', 'Organic Veggies'],
        companyLabel: isHi ? 'खेत / स्रोत (वैकल्पिक)' : 'Farm / Origin (Optional)',
        companyPlaceholder: isHi ? 'जैसे स्थानीय खेत, जैविक उपज' : 'e.g. Local Farm, Organic Produce',
        companyRequired: false,
        defaultCompany: isHi ? 'ताज़ा खेत उपज' : 'Fresh Farm',
        itemNameLabel: isHi ? 'सब्जी का नाम *' : 'Vegetable Name *',
        itemNamePlaceholder: isHi ? 'जैसे ताज़ा टमाटर, नया आलू, हरी मटर' : 'e.g. Fresh Tomatoes, New Potatoes, Green Peas',
        showVariantField: true,
        variantLabel: isHi ? 'गुणवत्ता / किस्म' : 'Grade / Variety',
        variantPlaceholder: isHi ? 'जैसे ए-ग्रेड / ताज़ा जैविक' : 'e.g. Grade-A / Organic Fresh',
        defaultVariant: isHi ? 'ताज़ा ए-ग्रेड' : 'Fresh Grade-A',
        quantityLabel: isHi ? 'वज़न पैक' : 'Weight Pack',
        quantityPlaceholder: isHi ? 'जैसे १ किग्रा, ५०० ग्राम, ५ किग्रा' : 'e.g. 1 Kg, 500 Gram, 5 Kg',
        defaultQuantityLabel: isHi ? '१ किग्रा' : '1 Kg',
        unitLabel: isHi ? 'इकाई' : 'Unit',
        unitOptions: ['Kg', '500g', '250g', 'Bundle', 'Piece'],
        defaultUnit: 'Kg',
        priceLabel: isHi ? 'बिक्री मूल्य (₹) *' : 'Selling Price (₹) *',
        purchasePriceLabel: isHi ? 'खरीद मूल्य (₹)' : 'Purchase Price (₹)',
        stockLabel: isHi ? 'उपलब्ध स्टॉक' : 'Available Stock',
        descriptionLabel: isHi ? 'विवरण' : 'Description',
        descriptionPlaceholder: isHi
          ? 'ताज़गी व फसल गुणवत्ता का विवरण लिखें...'
          : 'Enter freshness, harvest quality, and storage details...',
        defaultSaleRate: '40',
        defaultPurchaseRate: '28',
        defaultStock: '80',
        defaultGst: '0',
      };

    case 'fruit':
      return {
        categoryId: 'fruit',
        headerTitleHi: isHi ? 'ताज़ा फल जोड़ें (फल दुकान)' : 'Add Fresh Fruit (Fruit Shop)',
        headerSubtitleEn: isHi
          ? 'फल फ़ोटो, किस्म, वज़न/दर्जन व मूल्य'
          : 'Fruit Photo, Variety, Weight/Dozen & Price',
        photoLabel: isHi ? 'फल की फ़ोटो अपलोड करें' : 'Upload Fruit Photo',
        defaultProductType: 'Fruits',
        productTypeOptions: ['Fruits', 'Seasonal Fruits', 'Imported Fruits', 'Dry Fruits'],
        companyLabel: isHi ? 'स्रोत / गुणवत्ता' : 'Origin / Grade',
        companyPlaceholder: isHi ? 'जैसे शिमला बाग़ान, ताज़ा फल' : 'e.g. Shimla Orchard, Fresh Import',
        companyRequired: false,
        defaultCompany: isHi ? 'ताज़ा बाग़ान' : 'Fresh Orchard',
        itemNameLabel: isHi ? 'फल का नाम *' : 'Fruit Name *',
        itemNamePlaceholder: isHi ? 'जैसे कश्मीरी सेब, मीठा आम, अनार' : 'e.g. Kashmiri Apples, Sweet Mangoes, Fresh Pomegranates',
        showVariantField: true,
        variantLabel: isHi ? 'किस्म / गुणवत्ता' : 'Variety / Grade',
        variantPlaceholder: isHi ? 'जैसे रॉयल गाला, मीठा पका फल' : 'e.g. Royal Gala, Sweet Ripe, Seedless',
        defaultVariant: isHi ? 'मीठा ए-ग्रेड' : 'Sweet Grade-A',
        quantityLabel: isHi ? 'वज़न / दर्जन' : 'Weight / Dozen',
        quantityPlaceholder: isHi ? 'जैसे १ किग्रा, १ दर्जन, २ किग्रा बॉक्स' : 'e.g. 1 Kg, 1 Dozen, 2 Kg Box',
        defaultQuantityLabel: isHi ? '१ किग्रा' : '1 Kg',
        unitLabel: isHi ? 'इकाई' : 'Unit',
        unitOptions: ['Kg', '500g', 'Dozen', 'Box', 'Piece'],
        defaultUnit: 'Kg',
        priceLabel: isHi ? 'बिक्री मूल्य (₹) *' : 'Selling Price (₹) *',
        purchasePriceLabel: isHi ? 'खरीद मूल्य (₹)' : 'Purchase Price (₹)',
        stockLabel: isHi ? 'उपलब्ध स्टॉक' : 'Available Stock',
        descriptionLabel: isHi ? 'विवरण' : 'Description',
        descriptionPlaceholder: isHi
          ? 'ताज़गी, पकाव व पैकेजिंग विवरण लिखें...'
          : 'Enter freshness, ripeness, and packaging details...',
        defaultSaleRate: '120',
        defaultPurchaseRate: '90',
        defaultStock: '60',
        defaultGst: '0',
      };

    case 'electronics':
      return {
        categoryId: 'electronics',
        headerTitleHi: isHi ? 'इलेक्ट्रॉनिक्स वस्तु जोड़ें (इलेक्ट्रॉनिक्स दुकान)' : 'Add Electronics Item (Electronics Shop)',
        headerSubtitleEn: isHi
          ? 'फ़ोटो, ब्रांड, मॉडल नाम, क्षमता/रंग व वारंटी'
          : 'Photo, Brand, Model Name, Capacity/Color & Warranty',
        photoLabel: isHi ? 'इलेक्ट्रॉनिक्स फ़ोटो अपलोड करें' : 'Upload Electronics Photo',
        defaultProductType: 'Electronics',
        productTypeOptions: ['Electronics', 'Home Appliances', 'Lighting & LED', 'Fans & Coolers', 'Inverter & Battery'],
        companyLabel: isHi ? 'ब्रांड / कंपनी *' : 'Brand / Company *',
        companyPlaceholder: isHi ? 'जैसे एलजी, सैमसंग, हैवेल्स, क्रॉम्प्टन' : 'e.g. LG, Samsung, Havells, Crompton, Luminous',
        companyRequired: true,
        defaultCompany: isHi ? 'हैवेल्स' : 'Havells',
        itemNameLabel: isHi ? 'उत्पाद / मॉडल नाम *' : 'Product / Model Name *',
        itemNamePlaceholder: isHi ? 'जैसे हाई स्पीड सीलिंग पंखा, स्मार्ट टीवी' : 'e.g. High Speed Ceiling Fan, LED Smart TV 32"',
        showVariantField: true,
        variantLabel: isHi ? 'विशिष्टता / रंग / वारंटी' : 'Specs / Color / Warranty',
        variantPlaceholder: isHi ? 'जैसे भूरा · १२०० मिमी · २ वर्ष वारंटी' : 'e.g. Brown · 1200mm · 2 Year Warranty',
        defaultVariant: isHi ? '२ वर्ष वारंटी' : '2 Year Warranty',
        quantityLabel: isHi ? 'पैकेज विवरण' : 'Package Contents',
        quantityPlaceholder: isHi ? 'जैसे वारंटी कार्ड सहित १ बॉक्स' : 'e.g. 1 Box with Warranty Card',
        defaultQuantityLabel: isHi ? '१ पीस' : '1 Unit',
        unitLabel: isHi ? 'इकाई' : 'Unit',
        unitOptions: ['Piece', 'Set', 'Box', 'Meter'],
        defaultUnit: 'Piece',
        priceLabel: isHi ? 'बिक्री मूल्य (₹) *' : 'Selling Price (₹) *',
        purchasePriceLabel: isHi ? 'खरीद मूल्य (₹)' : 'Purchase Price (₹)',
        stockLabel: isHi ? 'स्टॉक (संख्या)' : 'Stock (Units)',
        descriptionLabel: isHi ? 'विशेषताएँ व वारंटी' : 'Features & Warranty',
        descriptionPlaceholder: isHi
          ? 'बिजली खपत, वारंटी व मुख्य विशेषताएँ लिखें...'
          : 'Enter power rating, warranty terms, and key specifications...',
        defaultSaleRate: '2150',
        defaultPurchaseRate: '1750',
        defaultStock: '15',
        defaultGst: '18',
      };

    case 'mobile':
      return {
        categoryId: 'mobile',
        headerTitleHi: isHi ? 'मोबाइल / एक्सेसरी जोड़ें (मोबाइल दुकान)' : 'Add Mobile / Accessory (Mobile Shop)',
        headerSubtitleEn: isHi
          ? 'फ़ोटो, ब्रांड, मॉडल, रैम/स्टोरेज व रंग'
          : 'Photo, Brand, Model, RAM/Storage & Color',
        photoLabel: isHi ? 'डिवाइस की फ़ोटो अपलोड करें' : 'Upload Device Photo',
        defaultProductType: 'Mobile & Accessories',
        productTypeOptions: ['Mobile & Accessories', 'Smartphones', 'Chargers & Cables', 'Audio & Earbuds', 'Covers & Glass'],
        companyLabel: isHi ? 'ब्रांड / कंपनी *' : 'Brand / Company *',
        companyPlaceholder: isHi ? 'जैसे सैमसंग, रेडमी, वीवो, रियलमी, बोट' : 'e.g. Samsung, Redmi, Vivo, Realme, Apple, Boat',
        companyRequired: true,
        defaultCompany: isHi ? 'सैमसंग' : 'Samsung',
        itemNameLabel: isHi ? 'मॉडल / उत्पाद नाम *' : 'Model / Product Name *',
        itemNamePlaceholder: isHi ? 'जैसे गैलेक्सी ५जी फ़ोन, फ़ास्ट चार्जर ३३डब्ल्यू' : 'e.g. Galaxy M35 5G, Fast Charger 33W',
        showVariantField: true,
        variantLabel: isHi ? 'रैम / स्टोरेज व रंग' : 'RAM / Storage & Color',
        variantPlaceholder: isHi ? 'जैसे ८जीबी / १२८जीबी · गहरा नीला' : 'e.g. 8GB / 128GB · Midnight Blue',
        defaultVariant: isHi ? '८जीबी / १२८जीबी · काला' : '8GB/128GB · Black',
        quantityLabel: isHi ? 'बॉक्स सामग्री' : 'Box Contents',
        quantityPlaceholder: isHi ? 'जैसे सीलबंद बॉक्स + चार्जर + बिल' : 'e.g. Sealed Box + Charger + Invoice',
        defaultQuantityLabel: isHi ? '१ बॉक्स' : '1 Box',
        unitLabel: isHi ? 'इकाई' : 'Unit',
        unitOptions: ['Piece', 'Box', 'Combo'],
        defaultUnit: 'Piece',
        priceLabel: isHi ? 'बिक्री मूल्य (₹) *' : 'Selling Price (₹) *',
        purchasePriceLabel: isHi ? 'खरीद मूल्य (₹)' : 'Purchase Price (₹)',
        stockLabel: isHi ? 'स्टॉक (संख्या)' : 'Stock (Units)',
        descriptionLabel: isHi ? 'स्पेसिफिकेशन व वारंटी' : 'Specs & Warranty',
        descriptionPlaceholder: isHi
          ? 'बैटरी, कैमरा, नेटवर्क व ब्रांड वारंटी विवरण लिखें...'
          : 'Enter battery, camera, 5G support, and brand warranty details...',
        defaultSaleRate: '14999',
        defaultPurchaseRate: '13200',
        defaultStock: '10',
        defaultGst: '18',
      };

    case 'footwear':
      return {
        categoryId: 'footwear',
        headerTitleHi: isHi ? 'जूता-चप्पल उत्पाद जोड़ें (फ़ुटवियर दुकान)' : 'Add Footwear Product (Footwear Shop)',
        headerSubtitleEn: isHi
          ? 'फ़ोटो, ब्रांड, जूते/चप्पल का नाम, आकार व रंग'
          : 'Photo, Brand, Footwear Name, Size & Color',
        photoLabel: isHi ? 'जूते-चप्पल की फ़ोटो अपलोड करें' : 'Upload Footwear Photo',
        defaultProductType: 'Footwear',
        productTypeOptions: ['Footwear', 'Sports Shoes', 'Formal Shoes', 'Sandals & Slippers', 'Kids Footwear'],
        companyLabel: isHi ? 'ब्रांड / कंपनी' : 'Brand / Company',
        companyPlaceholder: isHi ? 'जैसे बाटा, रिलैक्सो, कैंपस, पैरागॉन' : 'e.g. Bata, Relaxo, Campus, Sparx, Paragon',
        companyRequired: false,
        defaultCompany: isHi ? 'कैंपस' : 'Campus',
        itemNameLabel: isHi ? 'उत्पाद का नाम *' : 'Footwear Product Name *',
        itemNamePlaceholder: isHi ? 'जैसे रनिंग स्पोर्ट्स शूज़, आरामदायक चप्पल' : 'e.g. Running Sports Shoes, Daily Comfort Slipper',
        showVariantField: true,
        variantLabel: isHi ? 'आकार व रंग' : 'Size & Color',
        variantPlaceholder: isHi ? 'जैसे आकार ८ · काला व सफ़ेद' : 'e.g. Size 8 · Black & White',
        defaultVariant: isHi ? 'आकार ८ · काला' : 'Size 8 · Black',
        quantityLabel: isHi ? 'पैक जानकारी' : 'Pack Info',
        quantityPlaceholder: isHi ? 'जैसे बॉक्स के साथ १ जोड़ी' : 'e.g. 1 Pair with Box',
        defaultQuantityLabel: isHi ? '१ जोड़ी' : '1 Pair',
        unitLabel: isHi ? 'इकाई' : 'Unit',
        unitOptions: ['Pair', 'Box'],
        defaultUnit: 'Pair',
        priceLabel: isHi ? 'बिक्री मूल्य (₹) *' : 'Selling Price (₹) *',
        purchasePriceLabel: isHi ? 'खरीद मूल्य (₹)' : 'Purchase Price (₹)',
        stockLabel: isHi ? 'स्टॉक (जोड़ियाँ)' : 'Stock (Pairs)',
        descriptionLabel: isHi ? 'तला व सामग्री विवरण' : 'Sole & Material Details',
        descriptionPlaceholder: isHi
          ? 'सोल की गुणवत्ता, आराम व उपलब्ध आकार लिखें...'
          : 'Enter sole material, comfort features, and available sizes...',
        defaultSaleRate: '799',
        defaultPurchaseRate: '550',
        defaultStock: '30',
        defaultGst: '12',
      };

    case 'furniture':
      return {
        categoryId: 'furniture',
        headerTitleHi: isHi ? 'फ़र्नीचर उत्पाद जोड़ें (फ़र्नीचर दुकान)' : 'Add Furniture Product (Furniture Shop)',
        headerSubtitleEn: isHi
          ? 'फ़ोटो, कार्यशाला/ब्रांड, नाम, लकड़ी/माप व मूल्य'
          : 'Photo, Workshop/Brand, Item Name, Wood/Size & Price',
        photoLabel: isHi ? 'फ़र्नीचर की फ़ोटो अपलोड करें' : 'Upload Furniture Photo',
        defaultProductType: 'Furniture',
        productTypeOptions: ['Furniture', 'Sofa & Chairs', 'Beds & Mattresses', 'Tables & Desks', 'Wardrobes & Storage'],
        companyLabel: isHi ? 'ब्रांड / कार्यशाला' : 'Brand / Workshop',
        companyPlaceholder: isHi ? 'जैसे गोदरेज, नीलकमल या स्थानीय कारीगर' : 'e.g. Godrej Interio, Nilkamal, Timber Craft',
        companyRequired: false,
        defaultCompany: isHi ? 'टिंबर क्राफ़्ट' : 'Timber Craft',
        itemNameLabel: isHi ? 'फ़र्नीचर का नाम *' : 'Furniture Name *',
        itemNamePlaceholder: isHi ? 'जैसे ५-सीटर लकड़ी का सोफ़ा, स्टोरेज डबल बेड' : 'e.g. 5-Seater Wooden Sofa, Double Bed with Storage',
        showVariantField: true,
        variantLabel: isHi ? 'सामग्री व माप' : 'Material & Dimensions',
        variantPlaceholder: isHi ? 'जैसे सागौन लकड़ी · अखरोट रंग · ६x६ फुट' : 'e.g. Teak Wood Finish · Walnut Brown · 6x6 Ft',
        defaultVariant: isHi ? 'अखरोट फ़िनिश' : 'Walnut Finish',
        quantityLabel: isHi ? 'सेट / पीस जानकारी' : 'Set / Piece Info',
        quantityPlaceholder: isHi ? 'जैसे पूरा ५-सीटर सेट' : 'e.g. Complete 5-Seater Set',
        defaultQuantityLabel: isHi ? '१ पीस' : '1 Piece',
        unitLabel: isHi ? 'इकाई' : 'Unit',
        unitOptions: ['Piece', 'Set', 'Pair'],
        defaultUnit: 'Piece',
        priceLabel: isHi ? 'बिक्री मूल्य (₹) *' : 'Selling Price (₹) *',
        purchasePriceLabel: isHi ? 'लागत मूल्य (₹)' : 'Cost Price (₹)',
        stockLabel: isHi ? 'स्टॉक (संख्या)' : 'Stock (Units)',
        descriptionLabel: isHi ? 'माप व वारंटी' : 'Dimensions & Warranty',
        descriptionPlaceholder: isHi
          ? 'माप, लकड़ी/फ़ोम गुणवत्ता व डिलीवरी जानकारी लिखें...'
          : 'Enter dimensions, wood/foam quality, and delivery information...',
        defaultSaleRate: '12500',
        defaultPurchaseRate: '9500',
        defaultStock: '5',
        defaultGst: '18',
      };

    case 'medical':
      return {
        categoryId: 'medical',
        headerTitleHi: isHi ? 'दवा / मेडिकल उत्पाद जोड़ें (मेडिकल स्टोर)' : 'Add Pharmacy / Medical Product (Medical Store)',
        headerSubtitleEn: isHi
          ? 'फ़ोटो, फ़ार्मा कंपनी, दवा का नाम, पैक व मूल्य'
          : 'Photo, Pharma Company, Medicine/Product, Pack & Price',
        photoLabel: isHi ? 'उत्पाद फ़ोटो अपलोड करें' : 'Upload Product Photo',
        defaultProductType: 'Medical & Health',
        productTypeOptions: ['Medical & Health', 'OTC Medicines', 'Syrups & Tonics', 'First Aid & Surgical', 'Baby & Nutrition'],
        companyLabel: isHi ? 'फ़ार्मा कंपनी *' : 'Pharma Company *',
        companyPlaceholder: isHi ? 'जैसे सिप्ला, सन फ़ार्मा, डाबर, हिमालया' : 'e.g. Cipla, Sun Pharma, Dabur, Himalaya',
        companyRequired: true,
        defaultCompany: isHi ? 'सिप्ला' : 'Cipla',
        itemNameLabel: isHi ? 'दवा / उत्पाद का नाम *' : 'Medicine / Product Name *',
        itemNamePlaceholder: isHi ? 'जैसे डिजिटल थर्मामीटर, ओआरएस पैक, कफ़ सिरप' : 'e.g. Digital Thermometer, ORS Pack, Herbal Cough Syrup',
        showVariantField: true,
        variantLabel: isHi ? 'क्षमता / पैक प्रकार' : 'Strength / Pack Type',
        variantPlaceholder: isHi ? 'जैसे १०० मिली बोतल / १० गोली पत्ता' : 'e.g. 100 ml Bottle / Strip of 10',
        defaultVariant: isHi ? '१०० मिली पैक' : '100 ml Pack',
        quantityLabel: isHi ? 'पैक आकार' : 'Pack Size',
        quantityPlaceholder: isHi ? 'जैसे १ बोतल, १ पत्ता (१० गोलियाँ)' : 'e.g. 1 Bottle, 1 Strip (10 Tabs)',
        defaultQuantityLabel: isHi ? '१ पैक' : '1 Pack',
        unitLabel: isHi ? 'इकाई' : 'Unit',
        unitOptions: ['Strip', 'Bottle', 'Box', 'Piece', 'Pack'],
        defaultUnit: 'Pack',
        priceLabel: isHi ? 'बिक्री मूल्य (₹) *' : 'Selling Price (MRP/Sale ₹) *',
        purchasePriceLabel: isHi ? 'खरीद मूल्य (₹)' : 'Purchase Price (₹)',
        stockLabel: isHi ? 'स्टॉक (पैक)' : 'Stock (Packs)',
        descriptionLabel: isHi ? 'उपयोग व वैधता जानकारी' : 'Usage & Expiry Info',
        descriptionPlaceholder: isHi
          ? 'उपयोग विधि, रखरखाव व बैच विवरण लिखें...'
          : 'Enter usage instructions, storage, and batch details...',
        defaultSaleRate: '110',
        defaultPurchaseRate: '82',
        defaultStock: '50',
        defaultGst: '12',
      };

    case 'stationery':
      return {
        categoryId: 'stationery',
        headerTitleHi: isHi ? 'स्टेशनरी / पुस्तक जोड़ें (स्टेशनरी दुकान)' : 'Add Stationery / Book Item (Stationery Shop)',
        headerSubtitleEn: isHi
          ? 'फ़ोटो, ब्रांड, वस्तु का नाम, पृष्ठ/आकार व मूल्य'
          : 'Photo, Brand, Item Name, Size/Pages & Price',
        photoLabel: isHi ? 'स्टेशनरी फ़ोटो अपलोड करें' : 'Upload Stationery Photo',
        defaultProductType: 'Stationery',
        productTypeOptions: ['Stationery', 'Notebooks & Registers', 'Pens & Art', 'Books', 'School Bags & Kits'],
        companyLabel: isHi ? 'ब्रांड / प्रकाशक' : 'Brand / Publisher',
        companyPlaceholder: isHi ? 'जैसे क्लासमेट, सेलो, रेनॉल्ड्स, एनसीईआरटी' : 'e.g. Classmate, Cello, Reynolds, NCERT',
        companyRequired: false,
        defaultCompany: isHi ? 'क्लासमेट' : 'Classmate',
        itemNameLabel: isHi ? 'वस्तु / पुस्तक का नाम *' : 'Item / Book Name *',
        itemNamePlaceholder: isHi ? 'जैसे ३०० पेज रजिस्टर, जेल पेन बॉक्स' : 'e.g. Classmate Long Register 300 Pages, Gel Pen Box',
        showVariantField: true,
        variantLabel: isHi ? 'पृष्ठ / रंग / आकार' : 'Pages / Color / Size',
        variantPlaceholder: isHi ? 'जैसे ३०० पृष्ठ · नीली स्याही' : 'e.g. 300 Pages · Ruled A4 / Blue Ink',
        defaultVariant: isHi ? 'ए४ · २०० पृष्ठ' : 'A4 · 200 Pages',
        quantityLabel: isHi ? 'पैक मात्रा' : 'Pack Quantity',
        quantityPlaceholder: isHi ? 'जैसे ६ कॉपियों का पैक, १० पेन बॉक्स' : 'e.g. Pack of 6 Notebooks, Box of 10 Pens',
        defaultQuantityLabel: isHi ? '१ पीस' : '1 Piece',
        unitLabel: isHi ? 'इकाई' : 'Unit',
        unitOptions: ['Piece', 'Pack', 'Dozen', 'Box', 'Set'],
        defaultUnit: 'Piece',
        priceLabel: isHi ? 'बिक्री मूल्य (₹) *' : 'Selling Price (₹) *',
        purchasePriceLabel: isHi ? 'खरीद मूल्य (₹)' : 'Purchase Price (₹)',
        stockLabel: isHi ? 'उपलब्ध स्टॉक' : 'Available Stock',
        descriptionLabel: isHi ? 'विवरण' : 'Description',
        descriptionPlaceholder: isHi
          ? 'कागज़ गुणवत्ता, आकार व स्कूल/कार्यालय उपयोग लिखें...'
          : 'Enter paper quality, size, and school/office usage details...',
        defaultSaleRate: '60',
        defaultPurchaseRate: '42',
        defaultStock: '120',
        defaultGst: '12',
      };

    case 'cosmetic':
      return {
        categoryId: 'cosmetic',
        headerTitleHi: isHi ? 'सौंदर्य उत्पाद जोड़ें (कॉस्मेटिक दुकान)' : 'Add Cosmetic Product (Cosmetic Shop)',
        headerSubtitleEn: isHi
          ? 'फ़ोटो, ब्रांड, उत्पाद नाम, शेड/वज़न व मूल्य'
          : 'Photo, Brand, Product Name, Shade/ml & Price',
        photoLabel: isHi ? 'कॉस्मेटिक फ़ोटो अपलोड करें' : 'Upload Cosmetic Photo',
        defaultProductType: 'Cosmetics & Beauty',
        productTypeOptions: ['Cosmetics & Beauty', 'Skin Care', 'Makeup', 'Hair Care', 'Fragrance & Accessories'],
        companyLabel: isHi ? 'ब्रांड / कंपनी' : 'Brand / Company',
        companyPlaceholder: isHi ? 'जैसे लक्मे, मामाअर्थ, निविया, पॉन्ड्स' : 'e.g. Lakme, Mamaearth, Loreal, Nivea, Ponds',
        companyRequired: false,
        defaultCompany: isHi ? 'लक्मे' : 'Lakme',
        itemNameLabel: isHi ? 'उत्पाद का नाम *' : 'Product Name *',
        itemNamePlaceholder: isHi ? 'जैसे विटामिन सी फ़ेस क्रीम, मैट लिपस्टिक' : 'e.g. Vitamin C Face Cream, Matte Lipstick',
        showVariantField: true,
        variantLabel: isHi ? 'शेड / मात्रा' : 'Shade / Volume',
        variantPlaceholder: isHi ? 'जैसे रोज़ पिंक · ५० ग्राम / १०० मिली' : 'e.g. Rose Pink · 50g / 100ml',
        defaultVariant: isHi ? 'नेचुरल ग्लो · ५० ग्राम' : 'Natural Glow · 50g',
        quantityLabel: isHi ? 'आकार / मात्रा' : 'Size / Volume',
        quantityPlaceholder: isHi ? 'जैसे ५० ग्राम जार, १०० मिली बोतल' : 'e.g. 50g Jar, 100ml Bottle',
        defaultQuantityLabel: isHi ? '१ पैक' : '1 Pack',
        unitLabel: isHi ? 'इकाई' : 'Unit',
        unitOptions: ['Piece', 'Pack', 'Bottle', 'Set', 'Box'],
        defaultUnit: 'Piece',
        priceLabel: isHi ? 'बिक्री मूल्य (₹) *' : 'Selling Price (₹) *',
        purchasePriceLabel: isHi ? 'खरीद मूल्य (₹)' : 'Purchase Price (₹)',
        stockLabel: isHi ? 'उपलब्ध स्टॉक' : 'Available Stock',
        descriptionLabel: isHi ? 'विवरण' : 'Description',
        descriptionPlaceholder: isHi
          ? 'त्वचा प्रकार, सामग्री व उपयोग विधि लिखें...'
          : 'Enter skin type suitability, ingredients, and usage details...',
        defaultSaleRate: '249',
        defaultPurchaseRate: '185',
        defaultStock: '35',
        defaultGst: '18',
      };

    case 'dairy':
      return {
        categoryId: 'dairy',
        headerTitleHi: isHi ? 'डेयरी / दूध उत्पाद जोड़ें (डेयरी दुकान)' : 'Add Dairy / Milk Product (Dairy & Milk Shop)',
        headerSubtitleEn: isHi
          ? 'फ़ोटो, डेयरी नाम, उत्पाद, फ़ैट/लीटर व मूल्य'
          : 'Photo, Dairy Name, Product, Fat/Litre & Price',
        photoLabel: isHi ? 'डेयरी उत्पाद फ़ोटो अपलोड करें' : 'Upload Dairy Product Photo',
        defaultProductType: 'Dairy & Milk',
        productTypeOptions: ['Dairy & Milk', 'Fresh Milk', 'Cheese & Yogurt', 'Butter & Cream', 'Dairy Beverages'],
        companyLabel: isHi ? 'डेयरी / ब्रांड' : 'Dairy / Brand',
        companyPlaceholder: isHi ? 'जैसे अमूल, मदर डेयरी, ताज़ा फ़ार्म डेयरी' : 'e.g. Amul, Mother Dairy, Fresh Farm Dairy',
        companyRequired: false,
        defaultCompany: isHi ? 'ताज़ा फ़ार्म डेयरी' : 'Fresh Farm Dairy',
        itemNameLabel: isHi ? 'उत्पाद का नाम *' : 'Product Name *',
        itemNamePlaceholder: isHi ? 'जैसे ताज़ा फ़ुल क्रीम दूध, शुद्ध मक्खन, ताज़ा पनीर' : 'e.g. Fresh Full Cream Milk, Pure Butter, Fresh Cottage Cheese',
        showVariantField: true,
        variantLabel: isHi ? 'फ़ैट / किस्म' : 'Fat / Variety',
        variantPlaceholder: isHi ? 'जैसे फ़ुल क्रीम ६% फ़ैट / ताज़ा' : 'e.g. Full Cream 6% Fat / Fresh Cultured',
        defaultVariant: isHi ? 'शुद्ध फ़ुल क्रीम' : 'Full Cream Pure',
        quantityLabel: isHi ? 'मात्रा / वज़न' : 'Volume / Weight',
        quantityPlaceholder: isHi ? 'जैसे १ लीटर, ५०० मिली, २५० ग्राम' : 'e.g. 1 Litre, 500 ml, 250g',
        defaultQuantityLabel: isHi ? '१ लीटर' : '1 Litre',
        unitLabel: isHi ? 'इकाई' : 'Unit',
        unitOptions: ['Litre', '500ml', 'Kg', '250g', '500g', 'Cup'],
        defaultUnit: 'Litre',
        priceLabel: isHi ? 'बिक्री मूल्य (₹) *' : 'Selling Price (₹) *',
        purchasePriceLabel: isHi ? 'खरीद मूल्य (₹)' : 'Purchase Price (₹)',
        stockLabel: isHi ? 'दैनिक स्टॉक' : 'Daily Stock',
        descriptionLabel: isHi ? 'शुद्धता व ताज़गी' : 'Purity & Freshness',
        descriptionPlaceholder: isHi
          ? 'शुद्धता, ताज़गी व सुबह/शाम डिलीवरी समय लिखें...'
          : 'Enter purity, freshness, and morning/evening delivery schedule...',
        defaultSaleRate: '68',
        defaultPurchaseRate: '56',
        defaultStock: '100',
        defaultGst: '0',
      };

    case 'building_material':
      return {
        categoryId: 'building_material',
        headerTitleHi: isHi ? 'निर्माण सामग्री जोड़ें (भवन निर्माण सामग्री)' : 'Add Building Material (Building Material)',
        headerSubtitleEn: isHi
          ? 'सामग्री फ़ोटो, प्रकार, कंपनी, दर व स्टॉक'
          : 'Material Photo, Type, Company, Rate & Stock',
        photoLabel: isHi ? 'सामग्री की फ़ोटो अपलोड करें' : 'Upload Material Photo',
        defaultProductType: 'Cement',
        productTypeOptions: ['Cement', 'Bricks', 'Steel', 'Sand', 'Aggregate', 'Tiles'],
        companyLabel: isHi ? 'कंपनी का नाम *' : 'Company Name *',
        companyPlaceholder: isHi ? 'जैसे अल्ट्राटेक, टाटा टिस्कॉन, अवध ईंट भट्ठा' : 'e.g. UltraTech, Tata Tiscon, Awadh Kiln',
        companyRequired: true,
        defaultCompany: isHi ? 'अल्ट्राटेक' : 'UltraTech',
        itemNameLabel: isHi ? 'उत्पाद का नाम *' : 'Product Name *',
        itemNamePlaceholder: isHi ? 'जैसे अल्ट्राटेक ओपीसी ५३ सीमेंट' : 'e.g. UltraTech OPC 53 Cement',
        showVariantField: true,
        variantLabel: isHi ? 'ग्रेड / आकार' : 'Grade / Size',
        variantPlaceholder: isHi ? 'जैसे ओपीसी ५३ / १२ मिमी सरिया / २x२ फुट' : 'e.g. OPC 53 / 12mm TMT / 2x2 ft',
        defaultVariant: isHi ? 'मानक ग्रेड' : 'Standard Grade',
        quantityLabel: isHi ? 'मात्रा / पैक' : 'Quantity / Pack',
        quantityPlaceholder: isHi ? 'जैसे ५० किग्रा बोरी / १००० ईंटें' : 'e.g. 50 Kg Bag / 1000 Bricks',
        defaultQuantityLabel: isHi ? '५० किग्रा बोरी' : '50 Kg Bag',
        unitLabel: isHi ? 'इकाई' : 'Unit',
        unitOptions: ['Bag', 'Pcs', 'kg', 'Ton', 'Sq.Ft', 'Box'],
        defaultUnit: 'Bag',
        priceLabel: isHi ? 'बिक्री दर (₹) *' : 'Sale Rate (₹) *',
        purchasePriceLabel: isHi ? 'खरीद दर (₹)' : 'Purchase Rate (₹)',
        stockLabel: isHi ? 'स्टॉक' : 'Stock',
        descriptionLabel: isHi ? 'विवरण' : 'Description',
        descriptionPlaceholder: isHi
          ? 'ग्रेड, वज़न व डिलीवरी विवरण लिखें...'
          : 'Enter grade, weight, and delivery details...',
        defaultSaleRate: '380',
        defaultPurchaseRate: '350',
        defaultStock: '200',
        defaultGst: '18',
      };

    default:
      return {
        categoryId: 'other',
        headerTitleHi: isHi
          ? `${shopType ? `${getShopCategoryDisplayName(shopType, 'hi')} ` : ''}उत्पाद जोड़ें`
          : `Add ${shopType ? shopType : 'Custom Shop'} Product`,
        headerSubtitleEn: isHi
          ? 'फ़ोटो, ब्रांड, उत्पाद नाम, आकार, मात्रा व मूल्य अपलोड करें'
          : 'Upload Photo, Brand, Product Name, Variant/Size, Quantity & Price',
        photoLabel: isHi ? 'उत्पाद की फ़ोटो अपलोड करें' : 'Upload Product Photo',
        defaultProductType: (shopType || 'General Product').slice(0, 48),
        companyLabel: isHi ? 'कंपनी / ब्रांड (वैकल्पिक)' : 'Company / Brand (Optional)',
        companyPlaceholder: isHi ? 'ब्रांड का नाम लिखें (या स्थानीय ब्रांड)' : 'Enter brand name (or Local Brand)',
        companyRequired: false,
        defaultCompany: isHi ? 'स्थानीय / दुकान ब्रांड' : 'Local / Store Brand',
        itemNameLabel: isHi ? 'उत्पाद का नाम *' : 'Product Name *',
        itemNamePlaceholder: isHi ? 'पूरा उत्पाद नाम दर्ज करें' : 'Enter full product name',
        showVariantField: true,
        variantLabel: isHi ? 'रंग / आकार / प्रकार' : 'Color / Size / Type',
        variantPlaceholder: isHi ? 'जैसे लाल · मध्यम आकार / विशेष संस्करण' : 'e.g. Red · Medium Size / Special Edition',
        defaultVariant: isHi ? 'मानक' : 'Standard',
        quantityLabel: isHi ? 'मात्रा / आकार / पैक' : 'Quantity / Size / Pack',
        quantityPlaceholder: isHi ? 'जैसे १ लीटर, ५०० ग्राम, १ पीस' : 'e.g. 1 Litre, 500g, 1 Piece',
        defaultQuantityLabel: isHi ? '१ पीस' : '1 Piece',
        unitLabel: isHi ? 'इकाई' : 'Unit',
        unitOptions: ['Piece', 'Kg', 'Litre', 'Packet', 'Box', 'Set', 'Dozen'],
        defaultUnit: 'Piece',
        priceLabel: isHi ? 'बिक्री मूल्य (₹) *' : 'Selling Price (₹) *',
        purchasePriceLabel: isHi ? 'खरीद मूल्य (₹)' : 'Purchase Price (₹)',
        stockLabel: isHi ? 'उपलब्ध स्टॉक' : 'Available Stock',
        descriptionLabel: isHi ? 'विवरण' : 'Description',
        descriptionPlaceholder: isHi
          ? 'उत्पाद की विशेषताएँ, गुणवत्ता व उपयोग लिखें...'
          : 'Describe product features, quality, and usage details...',
        defaultSaleRate: '250',
        defaultPurchaseRate: '200',
        defaultStock: '50',
        defaultGst: '18',
      };
  }
}

export interface CategorySubcategoryDefinition {
  id: string;
  parentCategoryId: string;
  nameEn: string;
  nameHi: string;
  emoji: string;
  keywords: string[];
}

export const CATEGORY_SUBCATEGORIES: Record<string, CategorySubcategoryDefinition[]> = {
  building_material: [
    {
      id: 'cement',
      parentCategoryId: 'building_material',
      nameEn: 'Cement',
      nameHi: 'सीमेंट',
      emoji: '🪨',
      keywords: [
        'cement', 'opc', 'ppc', 'psc', 'ultratech', 'acc', 'ambuja', 'shree cement',
        'jk cement', 'jk lakshmi', 'birla', 'bangur', 'dalmia', 'wonder cement',
        'सीमेंट', 'अल्ट्राटेक', 'अंबुजा',
      ],
    },
    {
      id: 'steel',
      parentCategoryId: 'building_material',
      nameEn: 'Steel & Rebar',
      nameHi: 'सरिया व स्टील',
      emoji: '🔩',
      keywords: [
        'steel', 'rebar', 'tmt', 'sariya', 'saria', 'iron', 'iron rod',
        'tata tiscon', 'jindal', 'kamdhenu', 'sail', 'binding wire',
        'सरिया', 'स्टील', 'टीएमटी', 'लोहा',
      ],
    },
    {
      id: 'bricks',
      parentCategoryId: 'building_material',
      nameEn: 'Bricks & Blocks',
      nameHi: 'ईंटें व ब्लॉक',
      emoji: '🧱',
      keywords: [
        'brick', 'bricks', 'eent', 'ent', 'eenten', 'kiln', 'bhatta', 'fly ash', 'aac block',
        'ईंट', 'ईंटें', 'ईंटों', 'भट्ठा', 'ब्लॉक',
      ],
    },
    {
      id: 'sand',
      parentCategoryId: 'building_material',
      nameEn: 'Sand',
      nameHi: 'बालू व रेत',
      emoji: '⏳',
      keywords: [
        'sand', 'balu', 'baalu', 'ret', 'reti', 'morang', 'moram', 'river sand', 'stone dust',
        'बालू', 'रेत', 'रेती', 'मोरंग', 'मोरम', 'डस्ट',
      ],
    },
    {
      id: 'aggregate',
      parentCategoryId: 'building_material',
      nameEn: 'Gravel & Aggregate',
      nameHi: 'बजरी व गिट्टी',
      emoji: '🪨',
      keywords: [
        'aggregate', 'gravel', 'bajri', 'bajari', 'gitti', 'rodi', 'crushed stone', 'ballast', 'concrete', 'rcc',
        'बजरी', 'गिट्टी', 'रोड़ी', 'कंक्रीट',
      ],
    },
    {
      id: 'tiles',
      parentCategoryId: 'building_material',
      nameEn: 'Tiles & Marble',
      nameHi: 'टाइल्स व मार्बल',
      emoji: '💠',
      keywords: [
        'tile', 'tiles', 'marble', 'granite', 'kajaria', 'somany', 'kota stone', 'flooring',
        'टाइल्स', 'टाइल', 'मार्बल', 'ग्रेनाइट', 'संगमरमर',
      ],
    },
  ],
  paint: [
    {
      id: 'paint_emulsion',
      parentCategoryId: 'paint',
      nameEn: 'Paint & Emulsion',
      nameHi: 'पेंट व इमल्शन',
      emoji: '🎨',
      keywords: ['paint', 'paints', 'emulsion', 'color', 'colour', 'asian paints', 'berger', 'nerolac', 'dulux', 'पेंट', 'रंग'],
    },
    {
      id: 'primer',
      parentCategoryId: 'paint',
      nameEn: 'Primer',
      nameHi: 'प्राइमर',
      emoji: '🖌️',
      keywords: ['primer', 'प्राइमर'],
    },
    {
      id: 'wall_putty',
      parentCategoryId: 'paint',
      nameEn: 'Wall Putty',
      nameHi: 'वॉल पुट्टी',
      emoji: '🪣',
      keywords: ['putty', 'wall putty', 'jk wall putty', 'birla white putty', 'पुट्टी', 'वॉल पुट्टी'],
    },
    {
      id: 'distemper_enamel',
      parentCategoryId: 'paint',
      nameEn: 'Distemper & Enamel',
      nameHi: 'डिस्टेंपर व इनेमल',
      emoji: '🖌️',
      keywords: ['distemper', 'enamel', 'डिस्टेंपर', 'इनेमल'],
    },
    {
      id: 'varnish_brush',
      parentCategoryId: 'paint',
      nameEn: 'Varnish & Polish',
      nameHi: 'वार्निश व पॉलिश',
      emoji: '✨',
      keywords: ['varnish', 'polish', 'brush', 'roller', 'वार्निश', 'पॉलिश', 'ब्रश'],
    },
  ],
  hardware: [
    {
      id: 'pipes_plumbing',
      parentCategoryId: 'hardware',
      nameEn: 'Pipes & Plumbing',
      nameHi: 'पाइप व प्लंबिंग',
      emoji: '🚰',
      keywords: ['pipe', 'pipes', 'cpvc', 'upvc', 'pvc', 'plumbing', 'astral', 'supreme', 'पाइप', 'प्लंबिंग'],
    },
    {
      id: 'sanitary',
      parentCategoryId: 'hardware',
      nameEn: 'Sanitary & Bathware',
      nameHi: 'सैनिटरी व बाथवेयर',
      emoji: '🚿',
      keywords: ['sanitary', 'tap', 'basin', 'jaquar', 'bath', 'pump', 'सैनिटरी', 'नल'],
    },
    {
      id: 'tools',
      parentCategoryId: 'hardware',
      nameEn: 'Tools & Fasteners',
      nameHi: 'औज़ार व नट-बोल्ट',
      emoji: '🔧',
      keywords: ['tool', 'tools', 'nut', 'bolt', 'screw', 'bosch', 'taparia', 'औज़ार'],
    },
    {
      id: 'fittings_locks',
      parentCategoryId: 'hardware',
      nameEn: 'Door Fittings & Locks',
      nameHi: 'दरवाज़ा फिटिंग व ताले',
      emoji: '🔐',
      keywords: ['door', 'fitting', 'fittings', 'lock', 'locks', 'godrej', 'ताला', 'ताले', 'दरवाज़ा'],
    },
    {
      id: 'plywood_glass',
      parentCategoryId: 'hardware',
      nameEn: 'Plywood & Locks',
      nameHi: 'प्लाईवुड व ग्लास',
      emoji: '🪵',
      keywords: ['plywood', 'glass', 'sunmica', 'laminate', 'प्लाईवुड'],
    },
  ],
  kirana: [
    {
      id: 'grains_flours',
      parentCategoryId: 'kirana',
      nameEn: 'Grains & Flours',
      nameHi: 'अनाज व आटा',
      emoji: '🌾',
      keywords: ['grain', 'grains', 'flour', 'atta', 'aata', 'wheat', 'rice', 'pulses', 'dal', 'अनाज', 'आटा', 'चावल', 'दाल'],
    },
    {
      id: 'cooking_oil',
      parentCategoryId: 'kirana',
      nameEn: 'Cooking Oil',
      nameHi: 'खाना पकाने का तेल',
      emoji: '🫙',
      keywords: ['cooking oil', 'mustard oil', 'refined', 'fortune', 'तेल', 'सरसों'],
    },
    {
      id: 'spices',
      parentCategoryId: 'kirana',
      nameEn: 'Spices & Seasoning',
      nameHi: 'मसाले',
      emoji: '🌶️',
      keywords: ['spice', 'spices', 'masala', 'sugar', 'salt', 'मसाले', 'नमक', 'चीनी'],
    },
    {
      id: 'snacks_drinks',
      parentCategoryId: 'kirana',
      nameEn: 'Snacks & Drinks',
      nameHi: 'स्नैक्स व पेय',
      emoji: '🍪',
      keywords: ['biscuit', 'snacks', 'tea', 'coffee', 'drinks', 'namkeen', 'बिस्कुट', 'चाय'],
    },
    {
      id: 'household',
      parentCategoryId: 'kirana',
      nameEn: 'Household',
      nameHi: 'घरेलू सामान',
      emoji: '🧴',
      keywords: ['household', 'detergent', 'soap', 'surf', 'घरेलू'],
    },
  ],
  clothing: [
    {
      id: 'men_wear',
      parentCategoryId: 'clothing',
      nameEn: 'Men Wear',
      nameHi: 'पुरुष परिधान',
      emoji: '👔',
      keywords: ['men wear', 'shirt', 'jeans', 'trouser', 'mens', 'शर्ट', 'जींस'],
    },
    {
      id: 'women_wear',
      parentCategoryId: 'clothing',
      nameEn: 'Women Wear',
      nameHi: 'महिला परिधान',
      emoji: '👗',
      keywords: ['women wear', 'suit', 'kurti', 'saree', 'sari', 'lehenga', 'साड़ी', 'सूट'],
    },
    {
      id: 'kids_wear',
      parentCategoryId: 'clothing',
      nameEn: 'Kids Wear',
      nameHi: 'बच्चों के कपड़े',
      emoji: '🧒',
      keywords: ['kids wear', 'children', 'kids', 'बच्चों'],
    },
    {
      id: 'ethnic_wear',
      parentCategoryId: 'clothing',
      nameEn: 'Ethnic & Garments',
      nameHi: 'वस्त्र व पारंपरिक परिधान',
      emoji: '🥻',
      keywords: ['ethnic', 'garment', 'garments', 'textile', 'fabric', 'readymade', 'वस्त्र', 'रेडीमेड'],
    },
  ],
  electronics: [
    {
      id: 'appliances',
      parentCategoryId: 'electronics',
      nameEn: 'Home Appliances',
      nameHi: 'घरेलू उपकरण',
      emoji: '📺',
      keywords: ['appliance', 'appliances', 'tv', 'fridge', 'washing machine', 'ac', 'टीवी', 'फ्रिज'],
    },
    {
      id: 'lighting_led',
      parentCategoryId: 'electronics',
      nameEn: 'Lighting & LED',
      nameHi: 'लाइटिंग व एलईडी',
      emoji: '💡',
      keywords: ['bulb', 'led', 'light', 'lighting', 'बल्ब', 'लाइट'],
    },
    {
      id: 'fans_coolers',
      parentCategoryId: 'electronics',
      nameEn: 'Fans & Coolers',
      nameHi: 'पंखे व कूलर',
      emoji: '🌀',
      keywords: ['fan', 'fans', 'cooler', 'coolers', 'पंखा', 'पंखे', 'कूलर'],
    },
    {
      id: 'inverter_battery',
      parentCategoryId: 'electronics',
      nameEn: 'Inverter, Wire & Battery',
      nameHi: 'इन्वटर, तार व बैटरी',
      emoji: '🔋',
      keywords: ['inverter', 'battery', 'switch', 'wire', 'electrical', 'बैटरी', 'तार', 'स्विच', 'बिजली'],
    },
  ],
  mobile: [
    {
      id: 'smartphones',
      parentCategoryId: 'mobile',
      nameEn: 'Smartphones',
      nameHi: 'स्मार्टफ़ोन',
      emoji: '📱',
      keywords: ['smartphone', 'smartphones', 'mobile', 'phone', 'iphone', 'android', 'मोबाइल', 'फ़ोन'],
    },
    {
      id: 'chargers_cables',
      parentCategoryId: 'mobile',
      nameEn: 'Chargers & Cables',
      nameHi: 'चार्जर व केबल',
      emoji: '🔌',
      keywords: ['charger', 'cable', 'adapter', 'powerbank', 'चार्जर', 'केबल'],
    },
    {
      id: 'audio',
      parentCategoryId: 'mobile',
      nameEn: 'Audio & Earbuds',
      nameHi: 'ऑडियो व ईयरबड्स',
      emoji: '🎧',
      keywords: ['earphone', 'earbuds', 'headphone', 'speaker', 'ऑडियो', 'ईयरबड्स'],
    },
    {
      id: 'covers_glass',
      parentCategoryId: 'mobile',
      nameEn: 'Covers & Glass',
      nameHi: 'कवर व ग्लास',
      emoji: '🛡️',
      keywords: ['cover', 'tempered', 'glass', 'repair', 'कवर', 'रिपेयर'],
    },
  ],
  medical: [
    {
      id: 'otc_medicines',
      parentCategoryId: 'medical',
      nameEn: 'OTC Medicines',
      nameHi: 'दवाइयाँ',
      emoji: '💊',
      keywords: ['medicine', 'medicines', 'tablet', 'capsule', 'chemist', 'pharmacy', 'दवा', 'दवाई', 'दवाइयाँ'],
    },
    {
      id: 'syrups_tonics',
      parentCategoryId: 'medical',
      nameEn: 'Syrups & Tonics',
      nameHi: 'सिरप व टॉनिक',
      emoji: '🧴',
      keywords: ['syrup', 'syrups', 'tonic', 'tonics', 'सिरप', 'टॉनिक'],
    },
    {
      id: 'first_aid',
      parentCategoryId: 'medical',
      nameEn: 'First Aid & Surgical',
      nameHi: 'प्राथमिक उपचार व सर्जिकल',
      emoji: '🩹',
      keywords: ['first aid', 'surgical', 'bandage', 'thermometer', 'सर्जिकल'],
    },
  ],
  furniture: [
    {
      id: 'sofa_chairs',
      parentCategoryId: 'furniture',
      nameEn: 'Sofa & Chairs',
      nameHi: 'सोफ़ा व कुर्सियाँ',
      emoji: '🛋️',
      keywords: ['sofa', 'chair', 'chairs', 'सोफ़ा', 'कुर्सी'],
    },
    {
      id: 'beds_mattresses',
      parentCategoryId: 'furniture',
      nameEn: 'Beds & Mattresses',
      nameHi: 'पलंग व गद्दे',
      emoji: '🛏️',
      keywords: ['bed', 'beds', 'mattress', 'mattresses', 'पलंग', 'गद्दे'],
    },
    {
      id: 'tables_storage',
      parentCategoryId: 'furniture',
      nameEn: 'Tables & Wardrobes',
      nameHi: 'मेज़ व अलमारी',
      emoji: '🪑',
      keywords: ['table', 'desk', 'wardrobe', 'cupboard', 'wood', 'मेज़', 'अलमारी', 'लकड़ी'],
    },
  ],
  footwear: [
    {
      id: 'sports_shoes',
      parentCategoryId: 'footwear',
      nameEn: 'Sports & Casual Shoes',
      nameHi: 'स्पोर्ट्स व कैज़ुअल जूते',
      emoji: '👟',
      keywords: ['shoe', 'shoes', 'sneaker', 'sports shoes', 'formal shoes', 'जूते'],
    },
    {
      id: 'sandals_slippers',
      parentCategoryId: 'footwear',
      nameEn: 'Sandals & Slippers',
      nameHi: 'सैंडल व चप्पल',
      emoji: '🩴',
      keywords: ['sandal', 'sandals', 'slipper', 'slippers', 'चप्पल', 'सैंडल'],
    },
  ],
  stationery: [
    {
      id: 'notebooks',
      parentCategoryId: 'stationery',
      nameEn: 'Notebooks & Registers',
      nameHi: 'कॉपियाँ व रजिस्टर',
      emoji: '📓',
      keywords: ['notebook', 'notebooks', 'register', 'कॉपी', 'कॉपियाँ', 'रजिस्टर'],
    },
    {
      id: 'pens_art',
      parentCategoryId: 'stationery',
      nameEn: 'Pens & Art',
      nameHi: 'पेन व कला सामग्री',
      emoji: '🖊️',
      keywords: ['pen', 'pencil', 'art', 'पेन'],
    },
    {
      id: 'books',
      parentCategoryId: 'stationery',
      nameEn: 'Books & School Bags',
      nameHi: 'पुस्तकें व बैग',
      emoji: '📚',
      keywords: ['book', 'books', 'bag', 'school', 'किताब', 'पुस्तकें'],
    },
  ],
  cosmetic: [
    {
      id: 'skincare',
      parentCategoryId: 'cosmetic',
      nameEn: 'Skin Care',
      nameHi: 'त्वचा देखभाल',
      emoji: '🧴',
      keywords: ['skin care', 'cream', 'face wash', 'soap', 'क्रीम'],
    },
    {
      id: 'makeup',
      parentCategoryId: 'cosmetic',
      nameEn: 'Makeup & Beauty',
      nameHi: 'मेकअप व सौंदर्य',
      emoji: '💄',
      keywords: ['makeup', 'lipstick', 'beauty', 'bangles', 'jewellery', 'सौंदर्य', 'श्रृंगार'],
    },
    {
      id: 'hair_fragrance',
      parentCategoryId: 'cosmetic',
      nameEn: 'Hair Care & Fragrance',
      nameHi: 'बाल देखभाल व परफ़्यूम',
      emoji: '✨',
      keywords: ['shampoo', 'hair care', 'perfume', 'परफ़्यूम'],
    },
  ],
  dairy: [
    {
      id: 'fresh_milk',
      parentCategoryId: 'dairy',
      nameEn: 'Fresh Milk',
      nameHi: 'ताज़ा दूध',
      emoji: '🥛',
      keywords: ['milk', 'fresh milk', 'दूध'],
    },
    {
      id: 'paneer_curd',
      parentCategoryId: 'dairy',
      nameEn: 'Cheese & Yogurt',
      nameHi: 'पनीर व दही',
      emoji: '🧀',
      keywords: ['cheese', 'cottage cheese', 'paneer', 'curd', 'yogurt', 'पनीर', 'दही'],
    },
    {
      id: 'butter_ghee',
      parentCategoryId: 'dairy',
      nameEn: 'Butter & Ghee',
      nameHi: 'मक्खन व घी',
      emoji: '🧈',
      keywords: ['butter', 'ghee', 'clarified butter', 'मक्खन', 'घी'],
    },
  ],
  vegetable: [
    {
      id: 'vegetables_all',
      parentCategoryId: 'vegetable',
      nameEn: 'Fresh Vegetables',
      nameHi: 'ताज़ी सब्ज़ियाँ',
      emoji: '🥬',
      keywords: ['vegetable', 'vegetables', 'potato', 'onion', 'tomato', 'सब्जी', 'सब्ज़ियाँ'],
    },
  ],
  fruit: [
    {
      id: 'fresh_fruits',
      parentCategoryId: 'fruit',
      nameEn: 'Seasonal & Dry Fruits',
      nameHi: 'ताज़ा फल व सूखे मेवे',
      emoji: '🍎',
      keywords: ['fruit', 'fruits', 'mango', 'apple', 'banana', 'dry fruit', 'फल', 'सूखे मेवे'],
    },
  ],
  restaurant: [
    {
      id: 'meals',
      parentCategoryId: 'restaurant',
      nameEn: 'Food, Snacks & Sweets',
      nameHi: 'भोजन, नाश्ता व मिठाई',
      emoji: '🍽️',
      keywords: ['food', 'meals', 'snacks', 'sweets', 'bakery', 'hotel', 'restaurant', 'भोजन', 'मिठाई', 'नाश्ता'],
    },
  ],
};

export function getCategorySubcategories(categoryId: string): CategorySubcategoryDefinition[] {
  return CATEGORY_SUBCATEGORIES[categoryId] || [];
}

export function detectMatchingSubcategoriesInText(
  categoryId: string,
  rawText: string
): CategorySubcategoryDefinition[] {
  const subs = getCategorySubcategories(categoryId);
  if (subs.length === 0) return [];
  const clean = normalizeText(rawText);
  if (!clean) return [];
  return subs.filter((sub) => {
    if (
      textMatchesKeyword(clean, sub.nameEn) ||
      textMatchesKeyword(clean, sub.nameHi) ||
      textMatchesKeyword(clean, sub.id)
    ) {
      return true;
    }
    return sub.keywords.some((kw) => textMatchesKeyword(clean, kw));
  });
}

