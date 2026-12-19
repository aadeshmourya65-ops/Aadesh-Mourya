export interface NormalizedBarcodeResult {
  valid: boolean;
  barcode: string;
  format: 'EAN-13' | 'EAN-8' | 'UPC-A' | 'UPC-E' | 'Code-128 / SKU';
  checkDigitValid?: boolean;
}

export interface BarcodeLookupProduct {
  barcode: string;
  format: string;
  productName: string;
  brand: string;
  category: string;
  subcategory: string;
  model: string;
  colour: string;
  material: string;
  sizeOrVariant: string;
  weight: string;
  quantity: string;
  unit: string;
  packagingDetails: string;
  additionalInfo: string;
  description: string;
  features: string[];
  imageUrl?: string;
}

export interface BarcodeLookupResponse {
  found: boolean;
  barcode: string;
  format: string;
  source: string;
  message: string;
  product?: BarcodeLookupProduct;
}

function verifyGs1CheckDigit(digits: string): boolean {
  if (!/^\d{8}$|^\d{12}$|^\d{13}$|^\d{14}$/.test(digits)) return false;
  const arr = digits.split('').map((d) => Number(d));
  const check = arr[arr.length - 1];
  const body = arr.slice(0, -1).reverse();
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    sum += body[i] * (i % 2 === 0 ? 3 : 1);
  }
  const computed = (10 - (sum % 10)) % 10;
  return computed === check;
}

export function normalizeAndDetectBarcode(raw: string): NormalizedBarcodeResult {
  const cleaned = String(raw || '')
    .trim()
    .replace(/\s+/g, '')
    .slice(0, 64);

  if (!cleaned || cleaned.length < 4 || !/^[a-zA-Z0-9\-_.]+$/.test(cleaned)) {
    return {
      valid: false,
      barcode: cleaned,
      format: 'Code-128 / SKU',
    };
  }

  if (/^\d{13}$/.test(cleaned)) {
    return {
      valid: true,
      barcode: cleaned,
      format: 'EAN-13',
      checkDigitValid: verifyGs1CheckDigit(cleaned),
    };
  }
  if (/^\d{12}$/.test(cleaned)) {
    return {
      valid: true,
      barcode: cleaned,
      format: 'UPC-A',
      checkDigitValid: verifyGs1CheckDigit(cleaned),
    };
  }
  if (/^\d{8}$/.test(cleaned)) {
    return {
      valid: true,
      barcode: cleaned,
      format: 'EAN-8',
      checkDigitValid: verifyGs1CheckDigit(cleaned),
    };
  }
  if (/^\d{6,7}$/.test(cleaned)) {
    return {
      valid: true,
      barcode: cleaned,
      format: 'UPC-E',
    };
  }

  return {
    valid: true,
    barcode: cleaned,
    format: 'Code-128 / SKU',
  };
}

function mapOpenFactsCategory(rawTagsOrString: string, shopHint?: string): string {
  const hay = `${rawTagsOrString} ${shopHint || ''}`.toLowerCase();
  if (
    hay.includes('milk') ||
    hay.includes('dairy') ||
    hay.includes('curd') ||
    hay.includes('butter') ||
    hay.includes('paneer') ||
    hay.includes('ghee') ||
    hay.includes('cheese')
  ) {
    return 'Dairy & Milk Shop';
  }
  if (
    hay.includes('cosmetic') ||
    hay.includes('shampoo') ||
    hay.includes('lotion') ||
    hay.includes('cream') ||
    hay.includes('makeup') ||
    hay.includes('soap') ||
    hay.includes('beauty') ||
    hay.includes('skin') ||
    hay.includes('hair')
  ) {
    return 'Cosmetics & Beauty';
  }
  if (
    hay.includes('pharma') ||
    hay.includes('medicine') ||
    hay.includes('tablet') ||
    hay.includes('syrup') ||
    hay.includes('medical') ||
    hay.includes('supplement')
  ) {
    return 'Medical & Pharmacy';
  }
  if (hay.includes('fruit')) return 'Fruits & Vegetables';
  if (hay.includes('vegetable')) return 'Fruits & Vegetables';
  if (
    hay.includes('food') ||
    hay.includes('beverage') ||
    hay.includes('snack') ||
    hay.includes('grocery') ||
    hay.includes('biscuit') ||
    hay.includes('tea') ||
    hay.includes('coffee') ||
    hay.includes('noodle') ||
    hay.includes('oil') ||
    hay.includes('rice') ||
    hay.includes('spice') ||
    hay.includes('flour')
  ) {
    return 'Grocery';
  }
  if (hay.includes('phone') || hay.includes('smartphone') || hay.includes('charger')) {
    return 'Mobile Phones';
  }
  if (hay.includes('electronic') || hay.includes('appliance') || hay.includes('battery')) {
    return 'Electronics';
  }
  if (hay.includes('paint') || hay.includes('primer') || hay.includes('putty')) {
    return 'Paint & Polish';
  }
  if (hay.includes('stationery') || hay.includes('book') || hay.includes('pen') || hay.includes('paper')) {
    return 'Stationery & Books';
  }
  if (hay.includes('shoe') || hay.includes('footwear') || hay.includes('sandal')) {
    return 'Footwear';
  }
  if (hay.includes('cloth') || hay.includes('shirt') || hay.includes('garment')) {
    return 'Clothing';
  }
  if (hay.includes('hardware') || hay.includes('tool') || hay.includes('pipe')) {
    return 'Hardware & Tools';
  }
  return shopHint?.trim() || 'Grocery';
}

function inferUnitFromQuantityString(quantityRaw: string): string {
  const q = quantityRaw.toLowerCase();
  if (q.includes('500 g') || q.includes('500g')) return '500g';
  if (q.includes('250 g') || q.includes('250g')) return '250g';
  if (q.includes('500 ml') || q.includes('500ml')) return '500ml';
  if (q.includes('kg') || q.includes('kilogram')) return 'Kg';
  if (q.includes(' l') || q.includes('litre') || q.includes('liter')) return 'Litre';
  if (q.includes('ml')) return 'Bottle';
  if (q.includes('tablet') || q.includes('capsule')) return 'Strip';
  if (q.includes('pack')) return 'Pack';
  if (q.includes('box')) return 'Box';
  if (q.includes('g')) return 'Packet';
  return 'Piece';
}

function sanitizeImageHttpUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('https://')) return undefined;
  return trimmed.slice(0, 500);
}

let upcItemDbCooldownUntil = 0;

export function getBarcodeProviderStatus(): {
  upcItemDbRateLimited: boolean;
  upcItemDbCooldownUntilMs: number;
} {
  return {
    upcItemDbRateLimited: Date.now() < upcItemDbCooldownUntil,
    upcItemDbCooldownUntilMs: upcItemDbCooldownUntil,
  };
}

async function fetchJsonWithTimeout(
  url: string,
  timeoutMs = 4500,
  onStatus?: (status: number) => void
): Promise<Record<string, unknown> | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'OPM-MART-Catalog/1.0 (+https://opmmart.local)',
      },
    });
    onStatus?.(res.status);
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return data;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function queryOpenFactsHost(
  host: string,
  sourceLabel: string,
  barcode: string,
  shopHint?: string
): Promise<{ source: string; product: BarcodeLookupProduct } | null> {
  const url = `https://${host}/api/v2/product/${encodeURIComponent(barcode)}.json?fields=product_name,product_name_en,brands,categories,categories_tags,quantity,packaging,generic_name,ingredients_text,image_front_url,image_url,code`;
  const json = await fetchJsonWithTimeout(url, 4500);
  if (!json || Number(json.status) !== 1 || !json.product || typeof json.product !== 'object') {
    return null;
  }

  const p = json.product as Record<string, unknown>;
  const name = String(p.product_name_en || p.product_name || p.generic_name || '').trim().slice(0, 120);
  if (name.length < 2) return null;

  const brand = String(p.brands || '')
    .split(',')[0]
    .trim()
    .slice(0, 80);
  const rawCats = [
    typeof p.categories === 'string' ? p.categories : '',
    Array.isArray(p.categories_tags) ? p.categories_tags.join(' ') : '',
  ]
    .filter(Boolean)
    .join(' ');
  const quantity = String(p.quantity || '').trim().slice(0, 60);
  const packaging = String(p.packaging || '')
    .replace(/en:/gi, '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 4)
    .join(', ')
    .slice(0, 240);
  const genericDesc = String(p.generic_name || '').trim();
  const ingredients = String(p.ingredients_text || '').trim();
  const descriptionParts = [
    genericDesc && genericDesc.toLowerCase() !== name.toLowerCase() ? genericDesc : '',
    brand ? `Brand: ${brand}` : '',
    quantity ? `Net Quantity / Pack: ${quantity}` : '',
    ingredients ? `Key Contents: ${ingredients.slice(0, 220)}` : '',
  ].filter(Boolean);

  const features = [
    brand ? `Authentic ${brand} product` : '',
    quantity ? `Pack size: ${quantity}` : '',
    packaging ? `Packaging: ${packaging}` : '',
  ].filter(Boolean);

  const mappedCat = mapOpenFactsCategory(rawCats, shopHint);
  const unit = inferUnitFromQuantityString(quantity);
  const imageUrl = sanitizeImageHttpUrl(p.image_front_url || p.image_url);

  return {
    source: sourceLabel,
    product: {
      barcode,
      format: normalizeAndDetectBarcode(barcode).format,
      productName: name,
      brand,
      category: mappedCat,
      subcategory: String(p.categories || '')
        .split(',')[0]
        .replace(/en:/gi, '')
        .trim()
        .slice(0, 80),
      model: '',
      colour: '',
      material: '',
      sizeOrVariant: quantity,
      weight: quantity,
      quantity,
      unit,
      packagingDetails: packaging,
      additionalInfo: `Barcode (${barcode}) matched via ${sourceLabel}. Please verify MRP, Selling Price & Stock before publishing.`,
      description: descriptionParts.join('. ').slice(0, 950) || `${name}${brand ? ` by ${brand}` : ''}`,
      features,
      imageUrl,
    },
  };
}

async function queryUpcItemDbTrial(
  barcode: string,
  shopHint?: string
): Promise<{ source: string; product: BarcodeLookupProduct } | null> {
  if (!/^\d{8,14}$/.test(barcode)) return null;
  if (Date.now() < upcItemDbCooldownUntil) return null;
  const url = `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(barcode)}`;
  const json = await fetchJsonWithTimeout(url, 4000, (status) => {
    if (status === 429) {
      upcItemDbCooldownUntil = Date.now() + 10 * 60 * 1000;
    }
  });
  const items = Array.isArray(json?.items) ? (json.items as Array<Record<string, unknown>>) : [];
  if (items.length === 0) return null;
  const item = items[0];
  const name = String(item.title || '').trim().slice(0, 120);
  if (name.length < 2) return null;

  const brand = String(item.brand || '').trim().slice(0, 80);
  const rawCat = String(item.category || '').trim();
  const color = String(item.color || '').trim().slice(0, 60);
  const size = String(item.size || '').trim().slice(0, 80);
  const weight = String(item.weight || '').trim().slice(0, 60);
  const model = String(item.model || '').trim().slice(0, 80);
  const desc = String(item.description || '').trim().slice(0, 950);
  const imgs = Array.isArray(item.images) ? item.images : [];
  const imageUrl = imgs.map((u) => sanitizeImageHttpUrl(u)).find(Boolean);

  return {
    source: 'UPCitemdb Public Catalog',
    product: {
      barcode,
      format: normalizeAndDetectBarcode(barcode).format,
      productName: name,
      brand,
      category: mapOpenFactsCategory(rawCat, shopHint),
      subcategory: rawCat.split('>').pop()?.trim().slice(0, 80) || '',
      model,
      colour: color,
      material: '',
      sizeOrVariant: size,
      weight,
      quantity: size || weight,
      unit: inferUnitFromQuantityString(size || weight),
      packagingDetails: '',
      additionalInfo: `Barcode (${barcode}) matched via UPCitemdb Free Trial Catalog. Please verify MRP, Selling Price & Stock.`,
      description: desc || `${name}${brand ? ` by ${brand}` : ''}`,
      features: [
        brand ? `Brand: ${brand}` : '',
        model ? `Model: ${model}` : '',
        color ? `Colour: ${color}` : '',
      ].filter(Boolean),
      imageUrl,
    },
  };
}

export async function lookupProductByBarcode(params: {
  barcode: string;
  shopCategoryHint?: string;
}): Promise<BarcodeLookupResponse> {
  const normalized = normalizeAndDetectBarcode(params.barcode);
  if (!normalized.valid) {
    return {
      found: false,
      barcode: normalized.barcode,
      format: normalized.format,
      source: 'validation',
      message: 'Please enter or scan a valid barcode (at least 4 digits/characters).',
    };
  }

  const attempts = await Promise.allSettled([
    queryOpenFactsHost('world.openfoodfacts.org', 'Open Food Facts', normalized.barcode, params.shopCategoryHint),
    queryOpenFactsHost('world.openbeautyfacts.org', 'Open Beauty Facts', normalized.barcode, params.shopCategoryHint),
    queryOpenFactsHost('world.openproductsfacts.org', 'Open Products Facts', normalized.barcode, params.shopCategoryHint),
    queryUpcItemDbTrial(normalized.barcode, params.shopCategoryHint),
  ]);

  for (const res of attempts) {
    if (res.status === 'fulfilled' && res.value) {
      return {
        found: true,
        barcode: normalized.barcode,
        format: normalized.format,
        source: res.value.source,
        message: `Product found in ${res.value.source} for ${normalized.format} (${normalized.barcode}).`,
        product: res.value.product,
      };
    }
  }

  return {
    found: false,
    barcode: normalized.barcode,
    format: normalized.format,
    source: 'not-found',
    message: `No catalog match found for ${normalized.format} (${normalized.barcode}). Use Photo + AI Auto Fill or Manual Entry below.`,
  };
}
