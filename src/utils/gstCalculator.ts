import { normalizeIndianState } from './indianAddress';

export const GST_SLABS = [0, 5, 12, 18, 28] as const;
export type GstSlab = (typeof GST_SLABS)[number];
export type GstMode = 'exclusive' | 'inclusive';
export type GstTaxType = 'CGST_SGST' | 'IGST';
export type GstTaxStatus = 'taxable' | 'nil-rated' | 'exempt' | 'zero-rated' | 'non-gst';

export interface GstProductClassification {
  id: string;
  label: string;
  hsnCode: string;
  gstPercent: GstSlab;
  taxStatus: GstTaxStatus;
  sector: string;
  keywords: string[];
  note: string;
}

export const GST_PRODUCT_CLASSIFICATIONS: GstProductClassification[] = [
  // 0% Exempt / Nil-Rated / Zero-Rated / Non-GST
  {
    id: 'fresh_produce_dairy',
    label: 'Exempt · Fresh Fruits, Vegetables, Unpacked Milk & Curd',
    hsnCode: '0701',
    gstPercent: 0,
    taxStatus: 'exempt',
    sector: 'Grocery & Daily Needs',
    keywords: ['fresh fruit', 'vegetable', 'sabzi', 'potato', 'tomato', 'onion', 'banana', 'apple', 'mango', 'milk', 'doodh', 'curd', 'dahi', 'egg', 'paneer fresh'],
    note: 'Exempt fresh agricultural & dairy produce (0% GST)',
  },
  {
    id: 'unpacked_food_grains',
    label: 'Nil-Rated · Unbranded / Loose Grains, Atta, Pulses, Bread & Salt',
    hsnCode: '1001',
    gstPercent: 0,
    taxStatus: 'nil-rated',
    sector: 'Grocery & Staples',
    keywords: ['loose grain', 'unpacked', 'loose atta', 'loose rice', 'salt', 'namak', 'bread', 'roti', 'gur', 'jaggery loose'],
    note: 'Nil-rated unbranded & loose essential food staples (0% GST)',
  },
  {
    id: 'books_printed_materials',
    label: 'Exempt · Printed Books, Newspapers & Exercise Notebooks',
    hsnCode: '4901',
    gstPercent: 0,
    taxStatus: 'exempt',
    sector: 'Books & Stationery',
    keywords: ['book', 'textbook', 'newspaper', 'novel', 'copy', 'notebook'],
    note: 'Exempt educational & printed reading material (0% GST)',
  },
  {
    id: 'seeds_organic_manure',
    label: 'Exempt · Agricultural Seeds & Organic Manure / Fertilizer',
    hsnCode: '3101',
    gstPercent: 0,
    taxStatus: 'exempt',
    sector: 'Agriculture & Farm',
    keywords: ['seed', 'beej', 'organic manure', 'compost', 'vermicompost', 'khad'],
    note: 'Exempt farm seeds & unbranded organic inputs (0% GST)',
  },
  {
    id: 'export_zero_rated',
    label: 'Zero-Rated · SEZ / Export Supply Goods',
    hsnCode: '0000',
    gstPercent: 0,
    taxStatus: 'zero-rated',
    sector: 'Zero-Rated Supply',
    keywords: ['export supply', 'sez', 'zero rated'],
    note: 'Zero-rated supply under Section 16 of IGST Act (0% GST)',
  },
  {
    id: 'non_gst_fuels',
    label: 'Non-GST · Petroleum Fuels, Diesel, Petrol & Natural Gas',
    hsnCode: '2710',
    gstPercent: 0,
    taxStatus: 'non-gst',
    sector: 'Non-GST Supply',
    keywords: ['petrol', 'diesel', 'aviation fuel', 'natural gas', 'crude oil', 'non gst', 'non-gst'],
    note: 'Non-GST supply outside GST levy (0% GST)',
  },

  // 5% Essential Goods & Mass Construction Materials
  {
    id: 'bricks_sand_aggregate',
    label: 'Bricks, Fly-Ash Bricks, River Sand, Morang & Aggregate',
    hsnCode: '6810',
    gstPercent: 5,
    taxStatus: 'taxable',
    sector: 'Building Material',
    keywords: ['brick', 'bricks', 'eent', 'fly ash', 'sand', 'balu', 'morang', 'reti', 'aggregate', 'gitty', 'bajri', 'gravel', 'dust', 'stone crush', 'rodi'],
    note: 'Core masonry materials: sand, gravel, stone dust & bricks (5% GST)',
  },
  {
    id: 'packaged_staples_spices',
    label: 'Pre-Packaged Grains, Atta, Rice, Oil, Tea, Sugar & Spices',
    hsnCode: '1006',
    gstPercent: 5,
    taxStatus: 'taxable',
    sector: 'Grocery & Staples',
    keywords: ['packaged atta', 'ashirvaad', 'fortune', 'mustard oil', 'refined oil', 'rice', 'chawal', 'dal', 'pulses', 'sugar', 'cheeni', 'tea', 'chai', 'coffee', 'spice', 'masala', 'haldi', 'mirch', 'besan', 'suji', 'maida', 'poha'],
    note: 'Pre-packaged & labelled daily staples (5% GST)',
  },
  {
    id: 'apparel_economy',
    label: 'Clothing, Garments & Footwear (Sale Value up to ₹1,000)',
    hsnCode: '6205',
    gstPercent: 5,
    taxStatus: 'taxable',
    sector: 'Clothing & Footwear',
    keywords: ['tshirt', 't-shirt', 'shirt', 'kurta', 'saree', 'jeans', 'trouser', 'legging', 'salwar', 'chappal', 'sandal', 'cloth', 'garment'],
    note: 'Apparel & footwear priced up to ₹1,000 per piece (5% GST)',
  },
  {
    id: 'essential_medicines',
    label: 'Medicines, Formulations & Essential Pharma Supplies',
    hsnCode: '3004',
    gstPercent: 5,
    taxStatus: 'taxable',
    sector: 'Medical & Pharmacy',
    keywords: ['medicine', 'tablet', 'capsule', 'syrup', 'insulin', 'ORS', 'dawai', 'ointment', 'bandage'],
    note: 'Essential pharmaceutical formulations (5% GST)',
  },

  // 12% Processed Foods, Premium Garments & Instruments
  {
    id: 'processed_dairy_beverages',
    label: 'Ghee, Butter, Cheese, Fruit Juices & Packaged Namkeen',
    hsnCode: '0405',
    gstPercent: 12,
    taxStatus: 'taxable',
    sector: 'Grocery & FMCG',
    keywords: ['ghee', 'butter', 'makkhan', 'cheese', 'juice', 'fruit drink', 'namkeen', 'bhujia', 'pickle', 'achar', 'jam', 'dry fruit', 'cashew', 'almond'],
    note: 'Dairy fats, fruit juices & processed snacks (12% GST)',
  },
  {
    id: 'apparel_premium',
    label: 'Clothing, Garments & Footwear (Sale Value above ₹1,000)',
    hsnCode: '6203',
    gstPercent: 12,
    taxStatus: 'taxable',
    sector: 'Clothing & Footwear',
    keywords: ['blazer', 'coat', 'sherwani', 'lehenga', 'suit', 'jacket', 'branded shoes', 'sneaker', 'leather shoe'],
    note: 'Apparel & footwear priced above ₹1,000 per piece (12% GST)',
  },
  {
    id: 'medical_devices_ayurvedic',
    label: 'Medical Instruments, Diagnostic Kits & Ayurvedic Tonics',
    hsnCode: '9018',
    gstPercent: 12,
    taxStatus: 'taxable',
    sector: 'Medical & Wellness',
    keywords: ['thermometer', 'bp monitor', 'glucometer', 'syringe', 'oximeter', 'nebulizer', 'surgical'],
    note: 'Medical & diagnostic equipment (12% GST)',
  },
  {
    id: 'solar_lighting_eco',
    label: 'Solar Panels, Solar Water Heaters & Bicycles',
    hsnCode: '8541',
    gstPercent: 12,
    taxStatus: 'taxable',
    sector: 'Electrical & Eco',
    keywords: ['solar', 'bicycle', 'cycle', 'sewing machine', 'led street'],
    note: 'Renewable energy equipment & bicycles (12% GST)',
  },

  // 18% Standard Hardware, Steel, Tiles, Pipes, Paints, Electronics, FMCG
  {
    id: 'tmt_steel_iron',
    label: 'TMT Steel Bars (Sariya), Iron Rods, Angles & Sheets',
    hsnCode: '7214',
    gstPercent: 18,
    taxStatus: 'taxable',
    sector: 'Building Material',
    keywords: ['steel', 'tmt', 'sariya', 'saria', 'iron', 'rebar', 'angle', 'channel', 'binding wire', 'gi sheet', 'tin sheet', 'ms pipe'],
    note: 'Iron & steel construction reinforcement products (18% GST)',
  },
  {
    id: 'tiles_marble_sanitary',
    label: 'Ceramic Tiles, Granite, Marble & Sanitaryware',
    hsnCode: '6907',
    gstPercent: 18,
    taxStatus: 'taxable',
    sector: 'Building Material',
    keywords: ['tile', 'tiles', 'vitrified', 'ceramic', 'marble', 'granite', 'sanitary', 'wash basin', 'commode', 'sink', 'faucet', 'tap'],
    note: 'Flooring tiles, stone & bathroom sanitaryware (18% GST)',
  },
  {
    id: 'paints_putty_plumbing',
    label: 'Paints, Wall Putty, Waterproofing, PVC & CPVC Pipes',
    hsnCode: '3208',
    gstPercent: 18,
    taxStatus: 'taxable',
    sector: 'Hardware & Plumbing',
    keywords: ['paint', 'primer', 'putty', 'distemper', 'emulsion', 'varnish', 'waterproof', 'pvc', 'cpvc', 'upvc', 'pipe', 'tank', 'adhesive', 'fevicol', 'dr fixit'],
    note: 'Surface coatings, adhesives & plumbing pipes (18% GST)',
  },
  {
    id: 'electrical_hardware_plywood',
    label: 'Wires, Switches, Motors, Plywood, Locks & Hand Tools',
    hsnCode: '8544',
    gstPercent: 18,
    taxStatus: 'taxable',
    sector: 'Electrical & Hardware',
    keywords: ['wire', 'cable', 'switch', 'socket', 'mcb', 'fan', 'led bulb', 'tube light', 'motor', 'pump', 'plywood', 'ply', 'mica', 'laminate', 'door', 'lock', 'hinge', 'screw', 'nail', 'hammer', 'drill', 'hardware'],
    note: 'Electrical accessories, carpentry & hardware tools (18% GST)',
  },
  {
    id: 'electronics_mobiles_it',
    label: 'Mobiles, Laptops, TVs (up to 32"), Appliances & Accessories',
    hsnCode: '8517',
    gstPercent: 18,
    taxStatus: 'taxable',
    sector: 'Electronics & Appliances',
    keywords: ['mobile', 'phone', 'smartphone', 'laptop', 'computer', 'printer', 'speaker', 'charger', 'fridge', 'refrigerator', 'washing machine', 'mixer', 'grinder', 'geyser', 'inverter', 'battery inverter'],
    note: 'Standard consumer electronics, IT & appliances (18% GST)',
  },
  {
    id: 'fmcg_personal_care',
    label: 'Soap, Shampoo, Detergent, Toothpaste, Biscuits & Cosmetics',
    hsnCode: '3401',
    gstPercent: 18,
    taxStatus: 'taxable',
    sector: 'Grocery & Personal Care',
    keywords: ['soap', 'sabun', 'shampoo', 'detergent', 'surf', 'washing powder', 'toothpaste', 'brush', 'hair oil', 'cream', 'lotion', 'biscuit', 'chocolate', 'noodle', 'maggi', 'sauce', 'ketchup', 'cosmetic'],
    note: 'Packaged FMCG, hygiene & personal care goods (18% GST)',
  },
  {
    id: 'furniture_kitchenware',
    label: 'Furniture, Plastic Ware & General Household Goods',
    hsnCode: '9403',
    gstPercent: 18,
    taxStatus: 'taxable',
    sector: 'Home & Kitchen',
    keywords: ['chair', 'table', 'almirah', 'sofa', 'bed', 'mattress', 'bucket', 'cooker', 'utensil', 'steel utensil', 'container'],
    note: 'Standard furniture & household utilities (18% GST)',
  },

  // 28% Highest Slab
  {
    id: 'cement_portland',
    label: 'Cement (OPC, PPC, PSC & White Cement)',
    hsnCode: '2523',
    gstPercent: 28,
    taxStatus: 'taxable',
    sector: 'Building Material',
    keywords: ['cement', 'ultratech', 'acc', 'ambuja', 'shree', 'bangur', 'birla', 'wonder cement', 'jk cement', 'dalmia', 'ppc', 'opc', 'white cement'],
    note: 'Portland & slag cement (28% GST)',
  },
  {
    id: 'luxury_appliances_ac',
    label: 'Air Conditioners (AC), Dishwashers & Digital Projectors',
    hsnCode: '8415',
    gstPercent: 28,
    taxStatus: 'taxable',
    sector: 'Electronics & Appliances',
    keywords: ['air conditioner', 'split ac', 'window ac', 'dishwasher', 'projector'],
    note: 'High-slab cooling & luxury appliances (28% GST)',
  },
  {
    id: 'automotive_tyres_parts',
    label: 'Automotive Tyres, Tubes, Auto Batteries & Spare Parts',
    hsnCode: '4011',
    gstPercent: 28,
    taxStatus: 'taxable',
    sector: 'Auto & Industrial',
    keywords: ['tyre', 'tire', 'auto part', 'car battery', 'bike part', 'tractor part', 'lubricant luxury'],
    note: 'Automotive tyres & specified spare parts (28% GST)',
  },
  {
    id: 'aerated_soft_drinks',
    label: 'Aerated / Carbonated Soft Drinks & Energy Drinks',
    hsnCode: '2202',
    gstPercent: 28,
    taxStatus: 'taxable',
    sector: 'Beverages',
    keywords: ['cold drink', 'soft drink', 'cola', 'pepsi', 'coca cola', 'sprite', 'thums up', 'soda', 'energy drink'],
    note: 'Aerated & sweetened carbonated beverages (28% GST)',
  },
];

export const GST_STATE_CODES: Record<string, string> = {
  '01': 'Jammu and Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '25': 'Dadra and Nagar Haveli and Daman and Diu',
  '26': 'Dadra and Nagar Haveli and Daman and Diu',
  '27': 'Maharashtra',
  '28': 'Andhra Pradesh',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman and Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
};

const CANONICAL_STATES = Array.from(
  new Set([
    ...Object.values(GST_STATE_CODES),
    'Andaman and Nicobar Islands',
    'Lakshadweep',
  ])
);

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function normalizeGstSlab(rate: number | string | undefined | null, fallback = 0): number {
  const num = Number(rate);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(28, Math.max(0, roundCurrency(num)));
}

export function getGstClassificationById(id?: string | null): GstProductClassification | undefined {
  if (!id) return undefined;
  return GST_PRODUCT_CLASSIFICATIONS.find((c) => c.id === id);
}

export function suggestGstClassification(params: {
  name?: string;
  category?: string;
  brand?: string;
  price?: number;
}): GstProductClassification | null {
  const haystack = `${params.name || ''} ${params.category || ''} ${params.brand || ''}`
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!haystack) return null;

  const price = Number(params.price || 0);

  // Special threshold rule for Clothing & Footwear: <= 1000 is 5%, > 1000 is 12%
  if (
    /\b(shirt|tshirt|t shirt|kurta|saree|jeans|trouser|garment|cloth|clothing|apparel|jacket|suit|shoes|footwear|sandal|chappal)\b/.test(
      haystack
    )
  ) {
    if (price > 1000) {
      return getGstClassificationById('apparel_premium') ?? null;
    }
    return getGstClassificationById('apparel_economy') ?? null;
  }

  let best: GstProductClassification | null = null;
  let bestScore = 0;

  for (const cls of GST_PRODUCT_CLASSIFICATIONS) {
    let score = 0;
    for (const kw of cls.keywords) {
      if (haystack.includes(kw)) {
        // Longer / multi-word keyword gets higher precision weight
        score += kw.includes(' ') ? 6 : Math.max(2, Math.min(5, Math.floor(kw.length / 2)));
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = cls;
    }
  }

  if (best && bestScore > 0) return best;

  // Do NOT invent or force a single fixed GST rate from broad category labels alone.
  return null;
}

export function inferGstTaxStatus(
  gstPercent: number,
  classification?: string | null
): GstTaxStatus {
  const safeRate = normalizeGstSlab(gstPercent, 0);
  const lower = String(classification || '').toLowerCase();
  if (lower.includes('non-gst') || lower.includes('non gst')) return 'non-gst';
  if (lower.includes('zero-rated') || lower.includes('zero rated')) return 'zero-rated';
  if (lower.includes('nil-rated') || lower.includes('nil rated')) return 'nil-rated';
  if (lower.includes('exempt')) return 'exempt';
  if (safeRate > 0) return 'taxable';
  return 'exempt';
}

export interface CalculatedProductGstPricing {
  enteredPrice: number;
  basePrice: number;
  gstPercent: number;
  gstAmount: number;
  finalPrice: number;
  gstInclusive: boolean;
  gstMode: GstMode;
  taxStatus: GstTaxStatus;
  cgstPercent: number;
  sgstPercent: number;
  igstPercent: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
}

export function calculateProductGstPricing(params: {
  enteredPrice: number;
  gstPercent: number;
  gstInclusive?: boolean;
  taxStatus?: GstTaxStatus;
}): CalculatedProductGstPricing {
  const entered = roundCurrency(Math.max(0, Number(params.enteredPrice) || 0));
  const nonTaxableStatus =
    params.taxStatus && params.taxStatus !== 'taxable' ? params.taxStatus : undefined;
  const gstPercent = nonTaxableStatus ? 0 : normalizeGstSlab(params.gstPercent, 0);
  const gstInclusive = Boolean(params.gstInclusive);
  const gstMode: GstMode = gstInclusive ? 'inclusive' : 'exclusive';
  const taxStatus: GstTaxStatus = nonTaxableStatus || (gstPercent === 0 ? 'exempt' : 'taxable');

  let basePrice = entered;
  let gstAmount = 0;
  let finalPrice = entered;

  if (gstPercent > 0 && entered > 0) {
    if (gstInclusive) {
      finalPrice = entered;
      basePrice = roundCurrency(finalPrice / (1 + gstPercent / 100));
      gstAmount = roundCurrency(finalPrice - basePrice);
    } else {
      basePrice = entered;
      gstAmount = roundCurrency((basePrice * gstPercent) / 100);
      finalPrice = roundCurrency(basePrice + gstAmount);
    }
  }

  const cgstPercent = roundCurrency(gstPercent / 2);
  const sgstPercent = roundCurrency(gstPercent / 2);
  const cgstAmount = roundCurrency(gstAmount / 2);
  const sgstAmount = roundCurrency(gstAmount - cgstAmount);

  return {
    enteredPrice: entered,
    basePrice,
    gstPercent,
    gstAmount,
    finalPrice,
    gstInclusive,
    gstMode,
    taxStatus,
    cgstPercent,
    sgstPercent,
    igstPercent: gstPercent,
    cgstAmount,
    sgstAmount,
    igstAmount: gstAmount,
  };
}

export function resolveStoredProductGstPricing(item: {
  basePrice?: number;
  saleRate?: number;
  wholesalePrice?: number;
  gstPercent?: number;
  gstAmount?: number;
  finalPrice?: number;
  gstInclusive?: boolean;
  gstMode?: GstMode;
}): CalculatedProductGstPricing {
  const gstInclusive = Boolean(item.gstInclusive || item.gstMode === 'inclusive');
  const gstPercent = normalizeGstSlab(item.gstPercent, 0);
  const storedBase =
    item.basePrice !== undefined && Number.isFinite(Number(item.basePrice))
      ? Number(item.basePrice)
      : item.saleRate !== undefined && Number.isFinite(Number(item.saleRate))
      ? Number(item.saleRate)
      : item.wholesalePrice !== undefined && Number.isFinite(Number(item.wholesalePrice))
      ? Number(item.wholesalePrice)
      : 0;

  if (
    gstInclusive &&
    item.finalPrice !== undefined &&
    Number.isFinite(Number(item.finalPrice)) &&
    Number(item.finalPrice) >= 0
  ) {
    return calculateProductGstPricing({
      enteredPrice: Number(item.finalPrice),
      gstPercent,
      gstInclusive: true,
    });
  }

  // Our saved saleRate / wholesalePrice is always pre-GST basePrice
  const computed = calculateProductGstPricing({
    enteredPrice: storedBase,
    gstPercent,
    gstInclusive: false,
  });

  if (gstInclusive) {
    return {
      ...computed,
      enteredPrice: computed.finalPrice,
      gstInclusive: true,
      gstMode: 'inclusive',
    };
  }

  return computed;
}

export function extractStateFromGstin(gstin?: string | null): string {
  const cleaned = String(gstin || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
  if (!/^\d{2}[A-Z0-9]{5,}$/.test(cleaned)) return '';
  const code = cleaned.slice(0, 2);
  return GST_STATE_CODES[code] || '';
}

export function resolveIndianGstState(
  rawState?: string | null,
  gstin?: string | null,
  addressFallback?: string | null
): string {
  const direct = normalizeIndianState(String(rawState || ''));
  if (direct) return direct;

  const fromGst = extractStateFromGstin(gstin);
  if (fromGst) return fromGst;

  const addr = String(addressFallback || '').trim();
  if (addr) {
    const lowerAddr = addr.toLowerCase();
    for (const stateName of CANONICAL_STATES) {
      if (lowerAddr.includes(stateName.toLowerCase())) {
        return stateName;
      }
    }
    const shortMatch = lowerAddr.match(/\b(u\.?p\.?|m\.?p\.?|rj|br|mh|uk|dl|hr|pb|gj|wb|tn|ka|kl|ap|ts|tg|od|or|jh|cg|as|hp|jk)\b/i);
    if (shortMatch) {
      return normalizeIndianState(shortMatch[1]);
    }
  }

  return '';
}

export interface PlaceOfSupplyResult {
  taxType: GstTaxType;
  isInterState: boolean;
  sellerState: string;
  buyerState: string;
  placeOfSupplyState: string;
}

export function determinePlaceOfSupplyTaxType(params: {
  sellerState?: string | null;
  sellerGstin?: string | null;
  sellerAddress?: string | null;
  buyerState?: string | null;
  buyerGstin?: string | null;
  buyerAddress?: string | null;
}): PlaceOfSupplyResult {
  const sellerState = resolveIndianGstState(
    params.sellerState,
    params.sellerGstin,
    params.sellerAddress
  );
  const buyerState = resolveIndianGstState(
    params.buyerState,
    params.buyerGstin,
    params.buyerAddress
  );

  const isInterState = Boolean(
    sellerState &&
      buyerState &&
      sellerState.toLowerCase() !== buyerState.toLowerCase()
  );

  const taxType: GstTaxType = isInterState ? 'IGST' : 'CGST_SGST';
  const placeOfSupplyState = buyerState || sellerState || '';

  return {
    taxType,
    isInterState,
    sellerState,
    buyerState: buyerState || sellerState,
    placeOfSupplyState,
  };
}

export function splitGstByTaxType(
  gstAmount: number,
  taxType: GstTaxType
): { cgstAmount: number; sgstAmount: number; igstAmount: number } {
  const totalGst = roundCurrency(Math.max(0, Number(gstAmount) || 0));
  if (taxType === 'IGST') {
    return {
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: totalGst,
    };
  }
  const cgstAmount = roundCurrency(totalGst / 2);
  const sgstAmount = roundCurrency(totalGst - cgstAmount);
  return {
    cgstAmount,
    sgstAmount,
    igstAmount: 0,
  };
}

export function computeLineItemTotals(params: {
  unitBasePrice: number;
  gstPercent: number;
  quantity: number;
  gstInclusive?: boolean;
  unitFinalPrice?: number;
  taxType: GstTaxType;
}): {
  lineSubtotal: number;
  lineGst: number;
  lineCgst: number;
  lineSgst: number;
  lineIgst: number;
  lineTotal: number;
} {
  const qty = Math.max(0, Number(params.quantity) || 0);
  const gstPct = normalizeGstSlab(params.gstPercent, 0);
  const unitBase = Math.max(0, Number(params.unitBasePrice) || 0);
  const inclusive = Boolean(params.gstInclusive);

  let lineSubtotal = 0;
  let lineGst = 0;
  let lineTotal = 0;

  if (
    inclusive &&
    params.unitFinalPrice !== undefined &&
    Number.isFinite(Number(params.unitFinalPrice)) &&
    Number(params.unitFinalPrice) >= 0
  ) {
    lineTotal = roundCurrency(Number(params.unitFinalPrice) * qty);
    if (gstPct > 0) {
      lineSubtotal = roundCurrency(lineTotal / (1 + gstPct / 100));
      lineGst = roundCurrency(lineTotal - lineSubtotal);
    } else {
      lineSubtotal = lineTotal;
      lineGst = 0;
    }
  } else {
    lineSubtotal = roundCurrency(unitBase * qty);
    lineGst = gstPct > 0 ? roundCurrency((lineSubtotal * gstPct) / 100) : 0;
    lineTotal = roundCurrency(lineSubtotal + lineGst);
  }

  const split = splitGstByTaxType(lineGst, params.taxType);

  return {
    lineSubtotal,
    lineGst,
    lineCgst: split.cgstAmount,
    lineSgst: split.sgstAmount,
    lineIgst: split.igstAmount,
    lineTotal,
  };
}

export interface CustomerOrderGstCartItemInput {
  name: string;
  unit: string;
  pricePerUnit: number;
  basePrice?: number;
  finalPrice?: number;
  gstPercent: number;
  gstInclusive?: boolean;
  quantity: number;
  hsnCode?: string;
}

export function computeCustomerOrderGstSummary(params: {
  cart: CustomerOrderGstCartItemInput[];
  deliveryCharge: number;
  sellerState?: string | null;
  sellerGstin?: string | null;
  sellerAddress?: string | null;
  buyerState?: string | null;
  buyerGstin?: string | null;
  buyerAddress?: string | null;
}) {
  const supply = determinePlaceOfSupplyTaxType({
    sellerState: params.sellerState,
    sellerGstin: params.sellerGstin,
    sellerAddress: params.sellerAddress,
    buyerState: params.buyerState,
    buyerGstin: params.buyerGstin,
    buyerAddress: params.buyerAddress,
  });

  let subtotal = 0;
  let gstAmount = 0;

  const lineItems = params.cart.map((item) => {
    const unitBase =
      item.basePrice !== undefined && Number.isFinite(Number(item.basePrice))
        ? Number(item.basePrice)
        : Number(item.pricePerUnit || 0);
    const gstPct = normalizeGstSlab(item.gstPercent, 0);
    const calc = computeLineItemTotals({
      unitBasePrice: unitBase,
      gstPercent: gstPct,
      quantity: item.quantity,
      gstInclusive: item.gstInclusive,
      unitFinalPrice: item.finalPrice,
      taxType: supply.taxType,
    });

    subtotal += calc.lineSubtotal;
    gstAmount += calc.lineGst;

    return {
      name: item.name,
      quantityLabel: `${item.quantity} ${item.unit}`,
      amount: calc.lineSubtotal,
      gstPercent: gstPct,
      gstAmount: calc.lineGst,
      cgstAmount: calc.lineCgst,
      sgstAmount: calc.lineSgst,
      igstAmount: calc.lineIgst,
      finalAmount: calc.lineTotal,
      gstInclusive: Boolean(item.gstInclusive),
      ...(item.hsnCode && String(item.hsnCode).trim()
        ? { hsnCode: String(item.hsnCode).trim() }
        : {}),
    };
  });

  subtotal = roundCurrency(subtotal);
  gstAmount = roundCurrency(gstAmount);
  const taxSplit = splitGstByTaxType(gstAmount, supply.taxType);
  const deliveryCharge = roundCurrency(Math.max(0, Number(params.deliveryCharge) || 0));
  const totalAmount = roundCurrency(subtotal + gstAmount + deliveryCharge);

  return {
    lineItems,
    subtotal,
    gstAmount,
    cgstAmount: taxSplit.cgstAmount,
    sgstAmount: taxSplit.sgstAmount,
    igstAmount: taxSplit.igstAmount,
    taxType: supply.taxType,
    isInterState: supply.isInterState,
    sellerState: supply.sellerState,
    buyerState: supply.buyerState,
    placeOfSupplyState: supply.placeOfSupplyState,
    deliveryCharge,
    totalAmount,
  };
}

export interface WholesaleGstItemInput {
  wholesalePrice: number;
  basePrice?: number;
  finalPrice?: number;
  quantity: number;
  gstPercent: number;
  gstInclusive?: boolean;
}

export function computeWholesaleOrderGstSummary(params: {
  items: WholesaleGstItemInput[];
  sellerState?: string | null;
  sellerGstin?: string | null;
  sellerAddress?: string | null;
  buyerState?: string | null;
  buyerGstin?: string | null;
  buyerAddress?: string | null;
}) {
  const supply = determinePlaceOfSupplyTaxType({
    sellerState: params.sellerState,
    sellerGstin: params.sellerGstin,
    sellerAddress: params.sellerAddress,
    buyerState: params.buyerState,
    buyerGstin: params.buyerGstin,
    buyerAddress: params.buyerAddress,
  });

  let subtotal = 0;
  let gstAmount = 0;

  const lineBreakdown = params.items.map((item) => {
    const unitBase =
      item.basePrice !== undefined && Number.isFinite(Number(item.basePrice))
        ? Number(item.basePrice)
        : Number(item.wholesalePrice || 0);
    const calc = computeLineItemTotals({
      unitBasePrice: unitBase,
      gstPercent: normalizeGstSlab(item.gstPercent, 0),
      quantity: item.quantity,
      gstInclusive: item.gstInclusive,
      unitFinalPrice: item.finalPrice,
      taxType: supply.taxType,
    });
    subtotal += calc.lineSubtotal;
    gstAmount += calc.lineGst;
    return calc;
  });

  subtotal = roundCurrency(subtotal);
  gstAmount = roundCurrency(gstAmount);
  const taxSplit = splitGstByTaxType(gstAmount, supply.taxType);
  const totalAmount = roundCurrency(subtotal + gstAmount);

  return {
    lineBreakdown,
    subtotal,
    gstAmount,
    cgstAmount: taxSplit.cgstAmount,
    sgstAmount: taxSplit.sgstAmount,
    igstAmount: taxSplit.igstAmount,
    taxType: supply.taxType,
    isInterState: supply.isInterState,
    sellerState: supply.sellerState,
    buyerState: supply.buyerState,
    placeOfSupplyState: supply.placeOfSupplyState,
    totalAmount,
  };
}
