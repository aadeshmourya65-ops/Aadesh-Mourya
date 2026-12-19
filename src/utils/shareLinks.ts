import type { MaterialItem, Shop } from '../types/opm';
import { resolveStoredProductGstPricing } from './gstCalculator';

export interface SharedTarget {
  shopId: string;
  productId?: string;
}

const PENDING_SHARED_LINK_KEY = 'opm_pending_shared_link';
const VALID_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export function sanitizeShareDocId(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || !VALID_DOC_ID_RE.test(trimmed)) return null;
  return trimmed;
}

export function parseSharedTargetFromSearch(search: string): SharedTarget | null {
  if (!search) return null;
  try {
    const cleanSearch = search.startsWith('?') ? search.slice(1) : search;
    const params = new URLSearchParams(cleanSearch);
    const shopId = sanitizeShareDocId(params.get('shopId') ?? params.get('shop'));
    if (!shopId) return null;
    const productId = sanitizeShareDocId(
      params.get('productId') ?? params.get('product') ?? params.get('materialId')
    );
    return productId ? { shopId, productId } : { shopId };
  } catch {
    return null;
  }
}

export function persistPendingSharedTarget(target: SharedTarget | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!target) {
      window.sessionStorage.removeItem(PENDING_SHARED_LINK_KEY);
      return;
    }
    window.sessionStorage.setItem(PENDING_SHARED_LINK_KEY, JSON.stringify(target));
  } catch {
    // Ignore restricted sessionStorage in private WebViews
  }
}

export function readPersistedSharedTarget(): SharedTarget | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_SHARED_LINK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SharedTarget> | null;
    const shopId = sanitizeShareDocId(parsed?.shopId);
    if (!shopId) return null;
    const productId = sanitizeShareDocId(parsed?.productId);
    return productId ? { shopId, productId } : { shopId };
  } catch {
    return null;
  }
}

export function buildShopShareUrl(params: {
  baseUrl?: string;
  shopId: string;
  productId?: string;
}): string {
  const safeShopId = sanitizeShareDocId(params.shopId);
  const safeProductId = sanitizeShareDocId(params.productId);
  const fallbackOrigin =
    typeof window !== 'undefined' ? window.location.origin + window.location.pathname : 'https://opmmart.in/';
  const rawBase = params.baseUrl?.trim() || fallbackOrigin;

  try {
    const url = new URL(rawBase, typeof window !== 'undefined' ? window.location.origin : 'https://opmmart.in');
    [
      '_opm_v',
      'open_order',
      'notif_type',
      'target_role',
      'payment_status',
      'session_id',
      'order_id',
      'shop',
      'shopId',
      'product',
      'productId',
      'materialId',
    ].forEach((k) => url.searchParams.delete(k));
    if (safeShopId) {
      url.searchParams.set('shopId', safeShopId);
    }
    if (safeProductId) {
      url.searchParams.set('productId', safeProductId);
    }
    url.hash = '';
    return url.toString();
  } catch {
    const query = new URLSearchParams();
    if (safeShopId) query.set('shopId', safeShopId);
    if (safeProductId) query.set('productId', safeProductId);
    const qs = query.toString();
    return qs ? `${rawBase.split('?')[0]}?${qs}` : rawBase;
  }
}

export function buildShopSharePayload(params: {
  shop: Pick<Shop, 'id' | 'name' | 'shopType' | 'city' | 'district'>;
  product?: Pick<MaterialItem, 'id' | 'name' | 'unit'> &
    Partial<
      Pick<
        MaterialItem,
        'basePrice' | 'finalPrice' | 'gstPercent' | 'gstAmount' | 'gstInclusive' | 'gstMode'
      >
    >;
  baseUrl?: string;
}): {
  url: string;
  title: string;
  text: string;
  clipboardText: string;
} {
  const { shop, product } = params;
  const url = buildShopShareUrl({
    baseUrl: params.baseUrl,
    shopId: shop.id,
    productId: product?.id,
  });

  if (product) {
    const pricing = resolveStoredProductGstPricing(product);
    const priceLabel = `₹${pricing.finalPrice.toLocaleString('en-IN')}/${product.unit}`;
    const title = `${product.name} — ${shop.name}`;
    const text = `${product.name} (${priceLabel}) at ${shop.name} on OPM MART`;
    return {
      url,
      title,
      text,
      clipboardText: `${text}\n${url}`,
    };
  }

  const place = [shop.city, shop.district].filter(Boolean).join(', ');
  const detailParts = [shop.shopType, place].filter(Boolean).join(' · ');
  const title = `${shop.name} — OPM MART`;
  const text = detailParts ? `${shop.name} (${detailParts}) on OPM MART` : `${shop.name} on OPM MART`;
  return {
    url,
    title,
    text,
    clipboardText: `${text}\n${url}`,
  };
}

export async function shareLinkWithFallback(payload: {
  title: string;
  text: string;
  url: string;
  clipboardText: string;
}): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: payload.title,
        text: payload.text,
        url: payload.url,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall back to clipboard if Web Share failed (e.g. desktop / WebView restriction)
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(payload.clipboardText);
      return 'copied';
    } catch {
      // Try DOM textarea fallback below
    }
  }

  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = payload.clipboardText;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (ok) return 'copied';
    } catch {
      // Ignore copy failure
    }
  }

  return 'failed';
}
