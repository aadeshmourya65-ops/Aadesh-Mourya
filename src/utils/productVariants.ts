import type { CartItem, MaterialItem, ProductVariant } from '../types/opm';
import { calculateProductGstPricing, resolveStoredProductGstPricing } from './gstCalculator';
import {
  type VariantDimensionKey,
  getProductGalleryUrls,
  resolveUniversalCategoryProfile,
} from './universalProductCategory';

export interface VariantSelectionState {
  color?: string;
  size?: string;
  ram?: string;
  storage?: string;
  material?: string;
  weight?: string;
}

export interface VariantDimensionMeta {
  key: VariantDimensionKey;
  label: string;
  labelHi: string;
  placeholder: string;
}

export const VARIANT_DIMENSION_METADATA: Record<VariantDimensionKey, VariantDimensionMeta> = {
  color: {
    key: 'color',
    label: 'Colour',
    labelHi: 'रंग',
    placeholder: 'e.g. Navy Blue / Black',
  },
  size: {
    key: 'size',
    label: 'Size',
    labelHi: 'साइज',
    placeholder: 'e.g. M / L / XL / UK 8',
  },
  ram: {
    key: 'ram',
    label: 'RAM',
    labelHi: 'रैम (RAM)',
    placeholder: 'e.g. 8 GB',
  },
  storage: {
    key: 'storage',
    label: 'Storage',
    labelHi: 'स्टोरेज',
    placeholder: 'e.g. 128 GB / 256 GB',
  },
  material: {
    key: 'material',
    label: 'Material',
    labelHi: 'मटेरियल',
    placeholder: 'e.g. Pure Cotton / Teak Wood',
  },
  weight: {
    key: 'weight',
    label: 'Weight / Pack',
    labelHi: 'वज़न / पैक',
    placeholder: 'e.g. 1 Kg / 50 Kg / 500 g',
  },
};

export function getCategoryVariantDimensions(category?: string): VariantDimensionKey[] {
  return resolveUniversalCategoryProfile(category).variantDimensions;
}

export function buildVariantLabel(input: {
  color?: string;
  size?: string;
  ram?: string;
  storage?: string;
  material?: string;
  weight?: string;
  fallbackLabel?: string;
}): string {
  const ramStorage = [input.ram?.trim(), input.storage?.trim()].filter(Boolean).join(' / ');
  const parts = [
    input.color?.trim(),
    input.size?.trim(),
    ramStorage,
    input.material?.trim(),
    input.weight?.trim(),
  ].filter(Boolean);
  if (parts.length > 0) {
    return parts.join(' · ').slice(0, 120);
  }
  return (input.fallbackLabel || 'Standard').trim().slice(0, 120);
}

export function recalculateVariantPricing(params: {
  variant: Omit<ProductVariant, 'basePrice' | 'gstAmount' | 'finalPrice'> & {
    basePrice?: number;
    gstAmount?: number;
    finalPrice?: number;
  };
  gstPercent: number;
  gstInclusive: boolean;
}): ProductVariant {
  const entered = Math.max(0, Number(params.variant.saleRate) || 0);
  const pricing = calculateProductGstPricing({
    enteredPrice: entered,
    gstPercent: params.gstPercent,
    gstInclusive: params.gstInclusive,
  });
  return {
    ...params.variant,
    label: buildVariantLabel({
      ...params.variant,
      fallbackLabel: params.variant.label,
    }),
    saleRate: pricing.basePrice,
    basePrice: pricing.basePrice,
    gstAmount: pricing.gstAmount,
    finalPrice: pricing.finalPrice,
    stock: Math.max(0, Math.floor(Number(params.variant.stock) || 0)),
  };
}

export function getProductVariantsList(product: MaterialItem | null | undefined): ProductVariant[] {
  if (!product || !Array.isArray(product.variants)) return [];
  return product.variants.filter(
    (v): v is ProductVariant => Boolean(v && v.id && v.label && Number.isFinite(v.saleRate))
  );
}

export function getActiveVariantDimensionOptions(
  variants: ProductVariant[]
): Array<{ key: VariantDimensionKey; values: string[] }> {
  const keys: VariantDimensionKey[] = ['color', 'ram', 'storage', 'size', 'material', 'weight'];
  const out: Array<{ key: VariantDimensionKey; values: string[] }> = [];

  for (const key of keys) {
    const seen = new Set<string>();
    const values: string[] = [];
    for (const v of variants) {
      const raw = typeof v[key] === 'string' ? v[key]?.trim() : '';
      if (raw && !seen.has(raw.toLowerCase())) {
        seen.add(raw.toLowerCase());
        values.push(raw);
      }
    }
    if (values.length > 0) {
      out.push({ key, values });
    }
  }

  return out;
}

export function findBestMatchingVariant(
  variants: ProductVariant[],
  selection: VariantSelectionState,
  changedKey?: VariantDimensionKey
): ProductVariant | null {
  if (variants.length === 0) return null;

  const exactMatches = variants.filter((v) => {
    return (
      (!selection.color || !v.color || v.color.toLowerCase() === selection.color.toLowerCase()) &&
      (!selection.size || !v.size || v.size.toLowerCase() === selection.size.toLowerCase()) &&
      (!selection.ram || !v.ram || v.ram.toLowerCase() === selection.ram.toLowerCase()) &&
      (!selection.storage || !v.storage || v.storage.toLowerCase() === selection.storage.toLowerCase()) &&
      (!selection.material || !v.material || v.material.toLowerCase() === selection.material.toLowerCase()) &&
      (!selection.weight || !v.weight || v.weight.toLowerCase() === selection.weight.toLowerCase())
    );
  });

  if (exactMatches.length > 0) {
    return exactMatches.find((v) => v.stock > 0) || exactMatches[0];
  }

  if (changedKey && selection[changedKey]) {
    const keyTarget = selection[changedKey]!.toLowerCase();
    const keyMatches = variants.filter(
      (v) => typeof v[changedKey] === 'string' && v[changedKey]!.trim().toLowerCase() === keyTarget
    );
    if (keyMatches.length > 0) {
      return keyMatches.find((v) => v.stock > 0) || keyMatches[0];
    }
  }

  return variants.find((v) => v.stock > 0) || variants[0];
}

export function resolveEffectiveVariantPricing(
  product: MaterialItem,
  variant?: ProductVariant | null
) {
  if (!variant) {
    return resolveStoredProductGstPricing(product);
  }
  const gstPercent = Number.isFinite(product.gstPercent) ? product.gstPercent : 0;
  const basePrice = Number.isFinite(variant.basePrice) ? variant.basePrice : variant.saleRate;
  const finalPrice = Number.isFinite(variant.finalPrice)
    ? variant.finalPrice
    : Math.round(basePrice * (1 + gstPercent / 100) * 100) / 100;
  const gstAmount = Number.isFinite(variant.gstAmount)
    ? variant.gstAmount
    : Math.round((finalPrice - basePrice) * 100) / 100;
  return {
    basePrice,
    gstPercent,
    gstAmount,
    finalPrice,
    gstMode: product.gstMode || 'exclusive',
    gstInclusive: Boolean(product.gstInclusive),
  };
}

export function resolveEffectiveVariantStock(
  product: MaterialItem,
  variant?: ProductVariant | null
): number {
  if (variant) {
    return Math.max(0, Number(variant.stock) || 0);
  }
  const variants = getProductVariantsList(product);
  if (variants.length > 0) {
    return variants.reduce((sum, v) => sum + Math.max(0, Number(v.stock) || 0), 0);
  }
  return Math.max(0, Number(product.stock) || 0);
}

export function resolveEffectiveProductGallery(
  product: MaterialItem | null | undefined,
  variant?: ProductVariant | null
): Array<{ url: string; label?: string; angleKey?: string }> {
  if (!product) return [];

  const catalogByUrl = new Map<string, { label?: string; angleKey?: string }>();
  if (Array.isArray(product.catalogPhotos)) {
    for (const cp of product.catalogPhotos) {
      if (cp?.approved === false || !cp?.url) continue;
      catalogByUrl.set(cp.url.trim(), { label: cp.label, angleKey: cp.angleKey });
    }
  }

  const ordered: string[] = [];
  const seen = new Set<string>();
  const push = (u?: string) => {
    if (!u) return;
    const trimmed = u.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    ordered.push(trimmed);
  };

  if (variant) {
    push(variant.photoUrl);
    if (Array.isArray(variant.photoUrls)) {
      variant.photoUrls.forEach(push);
    }
  }

  getProductGalleryUrls(product).forEach(push);

  return ordered.map((url, idx) => {
    const meta = catalogByUrl.get(url);
    return {
      url,
      label: meta?.label || (variant && idx === 0 && variant.photoUrl === url ? variant.label : undefined),
      angleKey: meta?.angleKey,
    };
  });
}

export function getCartLineKey(item: { materialId: string; variantId?: string }): string {
  return item.variantId ? `${item.materialId}::${item.variantId}` : item.materialId;
}

export function buildCartItemForProduct(
  material: MaterialItem,
  quantity: number,
  variant?: ProductVariant | null
): CartItem {
  const pricing = resolveEffectiveVariantPricing(material, variant);
  const displayName =
    variant && variant.label
      ? `${material.name} (${variant.label})`
      : material.name;
  return {
    materialId: material.id,
    variantId: variant?.id,
    variantLabel: variant?.label,
    variantPhotoUrl: variant?.photoUrl || material.photoUrl,
    shopId: material.shopId,
    name: displayName.slice(0, 160),
    company: material.company,
    type: material.type,
    unit: material.unit,
    pricePerUnit: pricing.basePrice,
    basePrice: pricing.basePrice,
    finalPrice: pricing.finalPrice,
    gstInclusive: pricing.gstInclusive,
    gstPercent: pricing.gstPercent,
    hsnCode: material.hsnCode,
    quantity: Math.max(1, Math.floor(quantity)),
  };
}
