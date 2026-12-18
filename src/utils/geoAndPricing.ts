import { getAuthHeader } from '../lib/firebase';
import { CartItem, CustomerProfile, RetailerProfile, Shop } from '../types/opm';
import {
  INDIAN_STATE_ALIASES,
  normalizeDevanagariDigits,
  normalizeIndianAddressForSearch,
  normalizeIndianState,
  parseStructuredIndianAddress,
} from './indianAddress';
import { computeCustomerOrderGstSummary } from './gstCalculator';
import { fetchApiJson } from './apiClient';

export function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    (Math.abs(lat) > 0.0005 || Math.abs(lng) > 0.0005)
  );
}

// Haversine straight-line geographical distance in KM (reference & <=15km pre-filter only, NEVER road distance)
export function calculateDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export const calculateHaversineKm = calculateDistanceKm;

export function calculateShopDeliveryFare(shop: Shop, distanceKm: number): number {
  if (distanceKm <= 5) return shop.fare5Km ?? shop.deliveryBaseFee;
  if (distanceKm <= 10) return shop.fare10Km ?? shop.deliveryBaseFee + 5 * shop.deliveryExtraPerKm;
  if (distanceKm <= 15) return shop.fare15Km ?? shop.deliveryBaseFee + 10 * shop.deliveryExtraPerKm;
  const base15 = shop.fare15Km ?? shop.deliveryBaseFee + 10 * shop.deliveryExtraPerKm;
  return base15 + Math.ceil(distanceKm - 15) * shop.deliveryExtraPerKm;
}

export function computeOrderPricing(
  cart: CartItem[],
  shop: Shop,
  deliveryMode: 'standard' | 'self-pickup',
  buyerSupply?: {
    buyerState?: string;
    buyerAddress?: string;
    buyerGstin?: string;
  }
) {
  const effectiveKm = shop.straightLineKm ?? shop.distanceKm;
  const deliveryCharge =
    cart.length === 0 || deliveryMode === 'self-pickup'
      ? 0
      : calculateShopDeliveryFare(shop, effectiveKm);

  return computeCustomerOrderGstSummary({
    cart: cart.map((item) => ({
      name: item.name,
      unit: item.unit,
      pricePerUnit: item.pricePerUnit,
      basePrice: item.basePrice,
      finalPrice: item.finalPrice,
      gstPercent: Number.isFinite(item.gstPercent) ? item.gstPercent : 0,
      gstInclusive: item.gstInclusive,
      hsnCode: item.hsnCode,
      quantity: item.quantity,
    })),
    deliveryCharge,
    sellerState: shop.state,
    sellerGstin: shop.gstNumber,
    sellerAddress: shop.address,
    buyerState: buyerSupply?.buyerState,
    buyerAddress: buyerSupply?.buyerAddress,
    buyerGstin: buyerSupply?.buyerGstin,
  });
}

interface CacheRecord<T> {
  v: T;
  exp: number;
}

const PIN_STORAGE_KEY = 'opm_pin_cache_v1';
const GEO_STORAGE_KEY = 'opm_geo_cache_v1';
const REV_STORAGE_KEY = 'opm_rev_cache_v1';
const ROAD_STORAGE_KEY = 'opm_road_metrics_v1';
const LAST_GPS_STORAGE_KEY = 'opm_last_gps_v1';

function readPersistentBucket<T>(storageKey: string): Record<string, CacheRecord<T>> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, CacheRecord<T>>;
    if (!parsed || typeof parsed !== 'object') return {};
    const now = Date.now();
    const cleaned: Record<string, CacheRecord<T>> = {};
    for (const [k, rec] of Object.entries(parsed)) {
      if (rec && typeof rec.exp === 'number' && rec.exp > now) {
        cleaned[k] = rec;
      }
    }
    return cleaned;
  } catch {
    return {};
  }
}

function writePersistentBucket<T>(
  storageKey: string,
  bucket: Record<string, CacheRecord<T>>,
  maxEntries: number
) {
  if (typeof window === 'undefined') return;
  try {
    const entries = Object.entries(bucket)
      .filter(([, rec]) => rec && rec.exp > Date.now())
      .sort((a, b) => a[1].exp - b[1].exp);
    const trimmed = entries.slice(-maxEntries);
    window.localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(trimmed)));
  } catch {
    // Ignore quota/storage restrictions cleanly
  }
}

function createPersistentStore<T>(storageKey: string, maxMem = 250, maxPersist = 80) {
  const mem = new Map<string, CacheRecord<T>>();
  let hydrated = false;

  const ensureHydrated = () => {
    if (hydrated) return;
    hydrated = true;
    const disk = readPersistentBucket<T>(storageKey);
    for (const [k, rec] of Object.entries(disk)) {
      mem.set(k, rec);
    }
  };

  const get = (key: string): T | null => {
    ensureHydrated();
    const hit = mem.get(key);
    if (!hit) return null;
    if (hit.exp <= Date.now()) {
      mem.delete(key);
      return null;
    }
    return hit.v;
  };

  const set = (key: string, value: T, ttlMs: number) => {
    ensureHydrated();
    if (mem.size >= maxMem) {
      const oldest = mem.keys().next().value;
      if (oldest !== undefined) mem.delete(oldest);
    }
    mem.set(key, { v: value, exp: Date.now() + ttlMs });
    const snapshot: Record<string, CacheRecord<T>> = {};
    mem.forEach((rec, k) => {
      snapshot[k] = rec;
    });
    writePersistentBucket(storageKey, snapshot, maxPersist);
  };

  const clear = () => {
    mem.clear();
    hydrated = true;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(storageKey);
      } catch {
        // Ignore storage errors
      }
    }
  };

  return { get, set, clear };
}

export interface GeocodedResult {
  placeId?: string;
  lat: number;
  lng: number;
  formattedAddress?: string;
  villageLocality?: string;
  town?: string;
  city?: string;
  tehsil?: string;
  district?: string;
  state?: string;
  pincode?: string;
  provider?: string;
  precision?: 'rooftop' | 'street' | 'locality' | 'coarse' | 'pincode-centroid';
  resultType?: string;
  confidence?: number;
  requiresPinConfirmation?: boolean;
  candidates?: AddressSuggestion[];
  warning?: string;
}

export interface ReverseGeocodeResult {
  lat: number;
  lng: number;
  formattedAddress: string;
  addressLine1: string;
  villageLocality?: string;
  town?: string;
  city: string;
  tehsil?: string;
  district: string;
  state: string;
  pincode: string;
  provider?: string;
}

export interface AddressSuggestion {
  id: string;
  placeId?: string;
  needsPlaceDetails?: boolean;
  formatted: string;
  addressLine1: string;
  villageLocality?: string;
  town?: string;
  city: string;
  tehsil?: string;
  district: string;
  state: string;
  pincode: string;
  lat: number;
  lng: number;
  resultType?: string;
  matchPrecision?: 'exact' | 'street' | 'locality' | 'coarse';
  confidence?: number;
  requiresPinConfirmation?: boolean;
}

export interface IndianPincodeInfo {
  pincode: string;
  city: string;
  tehsil: string;
  district: string;
  state: string;
  localities: string[];
  lat: number;
  lng: number;
  formattedAddress: string;
}

const PIN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const GEO_TTL_MS = 24 * 60 * 60 * 1000;
const REV_TTL_MS = 12 * 60 * 60 * 1000;
const AUTO_TTL_MS = 15 * 60 * 1000;

const pincodeStore = createPersistentStore<IndianPincodeInfo>(PIN_STORAGE_KEY, 200, 80);
const geocodeStore = createPersistentStore<GeocodedResult>(GEO_STORAGE_KEY, 250, 80);
const reverseStore = createPersistentStore<ReverseGeocodeResult>(REV_STORAGE_KEY, 160, 50);
const autocompleteMemCache = new Map<
  string,
  { value: { configured: boolean; provider?: string; suggestions: AddressSuggestion[]; error?: string }; exp: number }
>();

const inFlightPin = new Map<string, Promise<IndianPincodeInfo>>();
const inFlightGeo = new Map<string, Promise<GeocodedResult>>();
const inFlightRev = new Map<string, Promise<ReverseGeocodeResult>>();
const inFlightAuto = new Map<
  string,
  Promise<{ configured: boolean; provider?: string; suggestions: AddressSuggestion[]; error?: string }>
>();

function saveLastGpsFix(lat: number, lng: number) {
  if (typeof window === 'undefined' || !isValidLatLng(lat, lng)) return;
  try {
    window.localStorage.setItem(
      LAST_GPS_STORAGE_KEY,
      JSON.stringify({ lat, lng, ts: Date.now() })
    );
  } catch {
    // Ignore
  }
}

export function clearGeoAndDistanceCaches() {
  pincodeStore.clear();
  geocodeStore.clear();
  reverseStore.clear();
  autocompleteMemCache.clear();
  inFlightPin.clear();
  inFlightGeo.clear();
  inFlightRev.clear();
  inFlightAuto.clear();
  if (typeof window !== 'undefined') {
    try {
      [
        PIN_STORAGE_KEY,
        GEO_STORAGE_KEY,
        REV_STORAGE_KEY,
        ROAD_STORAGE_KEY,
        LAST_GPS_STORAGE_KEY,
      ].forEach((k) => window.localStorage.removeItem(k));
    } catch {
      // Ignore storage errors
    }
  }
}

export function getLastSavedGpsFix(maxAgeMs = 15 * 60 * 1000): { lat: number; lng: number } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LAST_GPS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { lat?: number; lng?: number; ts?: number };
    if (
      typeof parsed.lat === 'number' &&
      typeof parsed.lng === 'number' &&
      typeof parsed.ts === 'number' &&
      Date.now() - parsed.ts <= maxAgeMs &&
      isValidLatLng(parsed.lat, parsed.lng)
    ) {
      return { lat: parsed.lat, lng: parsed.lng };
    }
  } catch {
    // Ignore
  }
  return null;
}

export async function getCurrentBrowserGps(): Promise<{ lat: number; lng: number }> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new Error('GPS geolocation is not supported by this browser.');
  }

  const requestOnce = (options: PositionOptions) =>
    new Promise<{ lat: number; lng: number }>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const lat = Number(position.coords.latitude.toFixed(6));
          const lng = Number(position.coords.longitude.toFixed(6));
          saveLastGpsFix(lat, lng);
          resolve({ lat, lng });
        },
        (err) => reject(err),
        options
      );
    });

  try {
    // Primary: preserve full high-accuracy GPS while accepting fresh 15s hardware fix quickly
    return await requestOnce({
      enableHighAccuracy: true,
      timeout: 7000,
      maximumAge: 15000,
    });
  } catch (err) {
    const code = (err as GeolocationPositionError | undefined)?.code;
    if (code === 1) {
      throw new Error(
        'GPS permission is disabled. Please enter your street, city, or pincode manually below.'
      );
    }
    // Single network/wifi-assisted fallback ONLY if high-accuracy GPS timed out or was unavailable
    try {
      return await requestOnce({
        enableHighAccuracy: false,
        timeout: 4500,
        maximumAge: 60000,
      });
    } catch (fallbackErr) {
      const fbCode = (fallbackErr as GeolocationPositionError | undefined)?.code;
      if (fbCode === 1) {
        throw new Error(
          'GPS permission is disabled. Please enter your street, city, or pincode manually below.'
        );
      }
      if (fbCode === 2) {
        throw new Error(
          'GPS position unavailable. Please enter your street, city, or pincode manually below.'
        );
      }
      throw new Error('GPS request timed out. You can type your address below.');
    }
  }
}

function buildGeocodeKey(params: {
  address: string;
  city: string;
  tehsil?: string;
  district?: string;
  state?: string;
  pincode?: string;
}): string {
  return [
    params.address.trim().toLowerCase(),
    params.city.trim().toLowerCase(),
    (params.tehsil || '').trim().toLowerCase(),
    (params.district || '').trim().toLowerCase(),
    (params.state || '').trim().toLowerCase(),
  ].join('|');
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit,
  timeoutMs = 10000
): Promise<{ res: Response; data: T }> {
  const { res, data } = await fetchApiJson<T>(url, { ...init, timeoutMs });
  return { res, data };
}

export async function geocodeAddressViaServer(params: {
  query?: string;
  address: string;
  city: string;
  tehsil?: string;
  district?: string;
  state?: string;
  pincode?: string;
}): Promise<GeocodedResult> {
  const key = buildGeocodeKey(params);
  const cached = geocodeStore.get(key);
  if (cached && isValidLatLng(cached.lat, cached.lng)) {
    return cached;
  }

  const pending = inFlightGeo.get(key);
  if (pending) return pending;

  const req = (async (): Promise<GeocodedResult> => {
    const headers = await getAuthHeader();
    const { res, data } = await fetchJsonWithTimeout<Partial<GeocodedResult> & { error?: string }>(
      '/api/maps/geocode',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          ...params,
          query: params.query || params.address || '',
          pincode: params.pincode || '',
        }),
      },
      10000
    );
    if (!res.ok || typeof data.lat !== 'number' || typeof data.lng !== 'number') {
      throw new Error(data.error || 'Could not resolve address coordinates.');
    }
    const result: GeocodedResult = {
      placeId: data.placeId,
      lat: data.lat,
      lng: data.lng,
      formattedAddress: data.formattedAddress,
      villageLocality: data.villageLocality,
      town: data.town,
      city: data.city,
      tehsil: data.tehsil,
      district: data.district,
      state: data.state,
      pincode: data.pincode,
      provider: data.provider,
      precision: data.precision,
      resultType: data.resultType,
      confidence: data.confidence,
      requiresPinConfirmation: data.requiresPinConfirmation,
      candidates: Array.isArray(data.candidates) ? data.candidates : undefined,
      warning: data.warning,
    };
    geocodeStore.set(key, result, GEO_TTL_MS);
    return result;
  })().finally(() => {
    inFlightGeo.delete(key);
  });

  inFlightGeo.set(key, req);
  return req;
}

export function getCachedReverseGeocode(lat: number, lng: number): ReverseGeocodeResult | null {
  if (!isValidLatLng(lat, lng)) return null;
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  return reverseStore.get(key);
}

export async function reverseGeocodeViaServer(
  lat: number,
  lng: number
): Promise<ReverseGeocodeResult> {
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = reverseStore.get(key);
  if (cached) return cached;

  const pending = inFlightRev.get(key);
  if (pending) return pending;

  const req = (async (): Promise<ReverseGeocodeResult> => {
    const headers = await getAuthHeader();
    const { res, data } = await fetchJsonWithTimeout<ReverseGeocodeResult & { error?: string }>(
      '/api/maps/reverse',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ lat, lng }),
      },
      10000
    );
    if (!res.ok) {
      throw new Error(data.error || 'Could not detect address from GPS coordinates.');
    }
    reverseStore.set(key, data, REV_TTL_MS);
    return data;
  })().finally(() => {
    inFlightRev.delete(key);
  });

  inFlightRev.set(key, req);
  return req;
}

export function getCachedIndianPincode(pin: string): IndianPincodeInfo | null {
  const cleanPin = pin.trim();
  if (!/^[1-9]\d{5}$/.test(cleanPin)) return null;
  return pincodeStore.get(cleanPin);
}

export async function lookupIndianPincodeViaServer(pin: string): Promise<IndianPincodeInfo> {
  const cleanPin = pin.trim();
  if (!/^[1-9]\d{5}$/.test(cleanPin)) {
    throw new Error('Please enter a valid 6-digit Indian PIN code (e.g., 302001, 243001, 800001).');
  }

  const cached = pincodeStore.get(cleanPin);
  if (cached && (cached.city || cached.district || isValidLatLng(cached.lat, cached.lng))) {
    return cached;
  }

  const pending = inFlightPin.get(cleanPin);
  if (pending) return pending;

  const req = (async (): Promise<IndianPincodeInfo> => {
    const headers = await getAuthHeader();
    const { res, data } = await fetchJsonWithTimeout<Partial<IndianPincodeInfo> & { error?: string }>(
      `/api/india/pincode/${encodeURIComponent(cleanPin)}`,
      {
        method: 'GET',
        headers,
      },
      10000
    );
    if (!res.ok) {
      throw new Error(data.error || `Details not found for PIN code ${cleanPin}.`);
    }
    const info: IndianPincodeInfo = {
      pincode: data.pincode || cleanPin,
      city: data.city || '',
      tehsil: data.tehsil || '',
      district: data.district || '',
      state: data.state || '',
      localities: Array.isArray(data.localities) ? data.localities : [],
      lat: Number(data.lat || 0),
      lng: Number(data.lng || 0),
      formattedAddress: data.formattedAddress || '',
    };
    pincodeStore.set(cleanPin, info, PIN_TTL_MS);
    return info;
  })().finally(() => {
    inFlightPin.delete(cleanPin);
  });

  inFlightPin.set(cleanPin, req);
  return req;
}

export function getCachedAutocomplete(text: string): {
  configured: boolean;
  provider?: string;
  suggestions: AddressSuggestion[];
  error?: string;
} | null {
  const key = text.trim().toLowerCase();
  if (key.length < 2) return null;
  const hit = autocompleteMemCache.get(key);
  if (!hit) return null;
  if (hit.exp <= Date.now()) {
    autocompleteMemCache.delete(key);
    return null;
  }
  return hit.value;
}

export async function resolvePlaceDetailsViaServer(
  placeId: string,
  sessionToken?: string
): Promise<AddressSuggestion> {
  const headers = await getAuthHeader();
  const { res, data } = await fetchJsonWithTimeout<Partial<AddressSuggestion> & { error?: string }>(
    '/api/maps/place-details',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ placeId, sessionToken: sessionToken || '' }),
    },
    10000
  );
  if (!res.ok || typeof data.lat !== 'number' || typeof data.lng !== 'number' || !isValidLatLng(data.lat, data.lng)) {
    throw new Error(data.error || 'Unable to load coordinates for the selected address.');
  }
  return {
    id: data.id || placeId,
    placeId: data.placeId || placeId,
    needsPlaceDetails: false,
    formatted: data.formatted || data.addressLine1 || data.city || '',
    addressLine1: data.addressLine1 || data.formatted || data.city || '',
    villageLocality: data.villageLocality,
    town: data.town,
    city: data.city || '',
    tehsil: data.tehsil,
    district: data.district || '',
    state: data.state || '',
    pincode: data.pincode || '',
    lat: data.lat,
    lng: data.lng,
    resultType: data.resultType,
    matchPrecision: data.matchPrecision,
    confidence: data.confidence,
    requiresPinConfirmation: data.requiresPinConfirmation,
  };
}

export async function autocompleteAddressViaServer(
  text: string,
  signal?: AbortSignal,
  sessionToken?: string
): Promise<{
  configured: boolean;
  provider?: string;
  suggestions: AddressSuggestion[];
  error?: string;
}> {
  const trimmed = text.trim();
  if (trimmed.length < 2) {
    return { configured: true, suggestions: [] };
  }

  const key = trimmed.toLowerCase();
  const cached = getCachedAutocomplete(key);
  if (cached && !sessionToken) {
    return cached;
  }

  const existing = inFlightAuto.get(key);
  if (existing && !signal && !sessionToken) {
    return existing;
  }

  const runFetch = (async () => {
    try {
      const headers = await getAuthHeader();
      const { res, data } = await fetchApiJson<{
        configured?: boolean;
        provider?: string;
        suggestions?: AddressSuggestion[];
        error?: string;
      }>('/api/maps/autocomplete', {
        method: 'POST',
        headers,
        signal,
        timeoutMs: 10000,
        body: JSON.stringify({ text: trimmed, sessionToken: sessionToken || '' }),
      });
      if (!res.ok) {
        return {
          configured: false,
          suggestions: [],
          error: data.error || 'Address search service temporarily unavailable.',
        };
      }
      const result = {
        configured: Boolean(data.configured),
        provider: data.provider,
        suggestions: Array.isArray(data.suggestions) ? data.suggestions : [],
      };
      if (result.suggestions.length > 0 && !sessionToken) {
        if (autocompleteMemCache.size >= 150) {
          const oldest = autocompleteMemCache.keys().next().value;
          if (oldest !== undefined) autocompleteMemCache.delete(oldest);
        }
        autocompleteMemCache.set(key, { value: result, exp: Date.now() + AUTO_TTL_MS });
      }
      return result;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      return {
        configured: false,
        suggestions: [],
        error: err instanceof Error ? err.message : 'Unable to search Indian addresses right now.',
      };
    } finally {
      inFlightAuto.delete(key);
    }
  })();

  if (!signal && !sessionToken) {
    inFlightAuto.set(key, runFetch);
  }
  return runFetch;
}

export function composeIndianAddressLine(parts: {
  houseNo?: string;
  address?: string;
  landmark?: string;
}): string {
  const house = (parts.houseNo || '').trim();
  const street = (parts.address || '').trim();
  const landmark = (parts.landmark || '').trim();

  const segments: string[] = [];
  const pushUnique = (val: string) => {
    if (!val) return;
    const norm = val.toLowerCase();
    const alreadyPresent = segments.some(
      (s) => s.toLowerCase() === norm || s.toLowerCase().includes(norm)
    );
    if (!alreadyPresent) {
      segments.push(val);
    }
  };

  if (house && !street.toLowerCase().includes(house.toLowerCase())) {
    pushUnique(house);
  }
  pushUnique(street);
  if (landmark && !street.toLowerCase().includes(landmark.toLowerCase())) {
    pushUnique(landmark);
  }

  return segments.join(', ').slice(0, 250);
}

export function formatFullCustomerAddress(profile: Partial<CustomerProfile>): string {
  const line = composeIndianAddressLine({
    houseNo: profile.houseNo,
    address: profile.address,
    landmark: profile.landmark,
  });

  const parts: string[] = [];
  const pushIfDistinct = (raw?: string) => {
    const val = (raw || '').trim();
    if (!val) return;
    const lower = val.toLowerCase();
    const exists = parts.some((p) => {
      const pl = p.toLowerCase();
      return pl === lower || pl.split(',').some((tok) => tok.trim() === lower);
    });
    if (!exists) {
      parts.push(val);
    }
  };

  if (line) parts.push(line);
  pushIfDistinct(profile.villageLocality);
  pushIfDistinct(profile.town);
  pushIfDistinct(profile.city);
  pushIfDistinct(profile.tehsil);
  pushIfDistinct(profile.district);
  pushIfDistinct(profile.state);

  const base = parts.join(', ');
  const pin = (profile.pincode || '').trim();
  if (!pin) return base;
  if (base && new RegExp(`\\b${pin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(base)) {
    return base;
  }
  return base ? `${base} - ${pin}` : `PIN: ${pin}`;
}

export function parseFreeformIndianAddress(raw: string): {
  villageLocality: string;
  town: string;
  tehsil: string;
  district: string;
  city: string;
  state: string;
  pincode: string;
} {
  const parsed = parseStructuredIndianAddress(raw || '');
  const city = parsed.villageOrMohalla || parsed.nearbyTown || parsed.tehsil || parsed.district || '';
  return {
    villageLocality: parsed.villageOrMohalla,
    town: parsed.nearbyTown,
    tehsil: parsed.tehsil,
    district: parsed.district,
    city,
    state: parsed.state,
    pincode: parsed.pincode,
  };
}

export function validateCustomerAddressFields(fields: {
  address?: string;
  city?: string;
  tehsil?: string;
  district?: string;
  state?: string;
  pincode?: string;
}): string | null {
  const addr = (fields.address || '').trim();
  const parsedFromFreeform = parseFreeformIndianAddress(addr);

  const city = (fields.city || '').trim() || parsedFromFreeform.city;
  const tehsil = (fields.tehsil || '').trim() || parsedFromFreeform.tehsil;
  const district = (fields.district || '').trim() || parsedFromFreeform.district;
  const state = normalizeIndianState((fields.state || '').trim()) || parsedFromFreeform.state;
  const pin = normalizeDevanagariDigits((fields.pincode || '').trim()) || parsedFromFreeform.pincode;

  if (pin && !/^[1-9]\d{5}$/.test(pin)) {
    return 'Invalid optional PIN code: If provided, please enter a valid 6-digit Indian PIN code (e.g., 243501).';
  }

  const missing: string[] = [];
  if (!addr && !city && !tehsil && !district) {
    missing.push('Village / Mohalla / Locality / Landmark');
  }
  if (!city && !tehsil && !district) {
    missing.push('Village / Town / District');
  }
  if (!state && !district && !city) {
    missing.push('District or State');
  }

  if (missing.length > 0) {
    return `Incomplete address: Please enter ${missing.join(', ')} or choose from Google Maps address search.`;
  }
  return null;
}

export interface MotorcycleRouteResult {
  distanceKm: number;
  durationMinutes: number;
  coordinates: Array<[number, number]>;
  provider?: string;
}

export interface RoadDistanceResult {
  id: string;
  straightLineKm: number | null;
  roadDistanceKm: number | null;
  durationMinutes: number | null;
  within15KmRoad: boolean;
  routeAvailable: boolean;
  distanceSource?: 'routing-api' | 'straight-line-gps';
  isEstimated?: boolean;
  provider?: string;
  error?: string;
}

const CLIENT_ROAD_CACHE_TTL_MS = 30 * 60 * 1000;
const ROUTE_CACHE_TTL_MS = 15 * 60 * 1000;
const roadMetricsStore = createPersistentStore<RoadDistanceResult>(ROAD_STORAGE_KEY, 400, 200);
const routeMemCache = new Map<string, { value: MotorcycleRouteResult; exp: number }>();
const inFlightRoute = new Map<string, Promise<MotorcycleRouteResult>>();

function clientRoadKey(originLat: number, originLng: number, destLat: number, destLng: number): string {
  return `${originLat.toFixed(4)},${originLng.toFixed(4)}->${destLat.toFixed(4)},${destLng.toFixed(4)}`;
}

export function getCachedRoadMetricsForShops(
  originLat: number,
  originLng: number,
  destinations: Array<{ id: string; lat: number; lng: number }>
): { cachedResultsById: Record<string, RoadDistanceResult>; uncachedCount: number } {
  const cachedResultsById: Record<string, RoadDistanceResult> = {};
  let uncachedCount = 0;

  if (!isValidLatLng(originLat, originLng)) {
    return { cachedResultsById, uncachedCount: destinations.length };
  }

  for (const dest of destinations) {
    if (!isValidLatLng(dest.lat, dest.lng)) {
      cachedResultsById[dest.id] = {
        id: dest.id,
        straightLineKm: null,
        roadDistanceKm: null,
        durationMinutes: null,
        within15KmRoad: false,
        routeAvailable: false,
        error: 'Invalid or missing shop coordinates',
      };
      continue;
    }

    const straightLineKm = calculateDistanceKm(originLat, originLng, dest.lat, dest.lng);
    if (straightLineKm > 15) {
      cachedResultsById[dest.id] = {
        id: dest.id,
        straightLineKm,
        roadDistanceKm: null,
        durationMinutes: null,
        within15KmRoad: false,
        routeAvailable: false,
      };
      continue;
    }

    const key = clientRoadKey(originLat, originLng, dest.lat, dest.lng);
    const cached = roadMetricsStore.get(key);
    if (cached) {
      cachedResultsById[dest.id] = { ...cached, id: dest.id };
    } else {
      uncachedCount += 1;
    }
  }

  return { cachedResultsById, uncachedCount };
}

export async function fetchRoadDistancesBatchViaServer(params: {
  originLat: number;
  originLng: number;
  destinations: Array<{ id: string; lat: number; lng: number }>;
  signal?: AbortSignal;
}): Promise<{
  resultsById: Record<string, RoadDistanceResult>;
  routingServiceError: string | null;
}> {
  if (!isValidLatLng(params.originLat, params.originLng)) {
    throw new Error('Valid customer GPS coordinates are required.');
  }

  const resultsById: Record<string, RoadDistanceResult> = {};
  const uncached: Array<{ id: string; lat: number; lng: number }> = [];

  for (const dest of params.destinations) {
    if (!isValidLatLng(dest.lat, dest.lng)) {
      resultsById[dest.id] = {
        id: dest.id,
        straightLineKm: null,
        roadDistanceKm: null,
        durationMinutes: null,
        within15KmRoad: false,
        routeAvailable: false,
        error: 'Invalid or missing shop coordinates',
      };
      continue;
    }

    const straightLineKm = calculateDistanceKm(
      params.originLat,
      params.originLng,
      dest.lat,
      dest.lng
    );
    if (straightLineKm > 15) {
      resultsById[dest.id] = {
        id: dest.id,
        straightLineKm,
        roadDistanceKm: null,
        durationMinutes: null,
        within15KmRoad: false,
        routeAvailable: false,
      };
      continue;
    }

    const key = clientRoadKey(params.originLat, params.originLng, dest.lat, dest.lng);
    const cached = roadMetricsStore.get(key);
    if (cached) {
      resultsById[dest.id] = { ...cached, id: dest.id };
    } else {
      uncached.push(dest);
    }
  }

  if (uncached.length === 0) {
    return { resultsById, routingServiceError: null };
  }

  let routingServiceError: string | null = null;
  const buildHonestStraightLineFallbackMetric = (
    id: string,
    lat: number,
    lng: number,
    reason?: string
  ): RoadDistanceResult => {
    const straightLineKm = calculateDistanceKm(params.originLat, params.originLng, lat, lng);
    return {
      id,
      straightLineKm,
      roadDistanceKm: null,
      durationMinutes: null,
      within15KmRoad: false,
      routeAvailable: false,
      distanceSource: 'straight-line-gps',
      isEstimated: true,
      provider: 'haversine-gps-fallback',
      error: reason || 'Road route temporarily unavailable; showing GPS straight-line distance.',
    };
  };

  for (let i = 0; i < uncached.length; i += 50) {
    const chunk = uncached.slice(i, i + 50);
    const timeoutController = new AbortController();
    let timedOut = false;
    const onExternalAbort = () => timeoutController.abort();
    if (params.signal) {
      if (params.signal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      params.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
    const timer = globalThis.setTimeout(() => {
      timedOut = true;
      timeoutController.abort();
    }, 10000);
    try {
      const headers = await getAuthHeader();
      const { res, data } = await fetchApiJson<{
        results?: RoadDistanceResult[];
        routingServiceError?: string | null;
        error?: string;
      }>('/api/routing/road-distances', {
        method: 'POST',
        headers,
        signal: timeoutController.signal,
        body: JSON.stringify({
          originLat: params.originLat,
          originLng: params.originLng,
          destinations: chunk,
        }),
      });
      if (!res.ok) {
        throw new Error(data.error || 'Unable to calculate road distances from routing service.');
      }
      if (data.routingServiceError) {
        routingServiceError = data.routingServiceError;
      }
      const coordById = new Map(chunk.map((c) => [c.id, c]));
      for (const item of data.results || []) {
        const coords = coordById.get(item.id);
        if (item.routeAvailable && item.roadDistanceKm !== null) {
          const enriched: RoadDistanceResult = {
            ...item,
            distanceSource: 'routing-api',
            isEstimated: false,
          };
          resultsById[item.id] = enriched;
          if (coords) {
            roadMetricsStore.set(
              clientRoadKey(params.originLat, params.originLng, coords.lat, coords.lng),
              enriched,
              CLIENT_ROAD_CACHE_TTL_MS
            );
          }
        } else if (coords) {
          resultsById[item.id] = buildHonestStraightLineFallbackMetric(
            item.id,
            coords.lat,
            coords.lng,
            item.error
          );
        } else {
          resultsById[item.id] = item;
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError' && !timedOut) {
        throw err;
      }
      routingServiceError =
        timedOut
          ? 'Road routing service timed out; showing GPS straight-line distance.'
          : err instanceof Error
            ? err.message
            : 'Road routing service unavailable; showing GPS straight-line distance.';
      for (const coords of chunk) {
        resultsById[coords.id] = buildHonestStraightLineFallbackMetric(
          coords.id,
          coords.lat,
          coords.lng,
          routingServiceError
        );
      }
    } finally {
      globalThis.clearTimeout(timer);
      if (params.signal) {
        params.signal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  return { resultsById, routingServiceError };
}

export async function fetchMotorcycleRouteViaServer(params: {
  fromLat: number;
  fromLng: number;
  toLat: number;
  toLng: number;
}): Promise<MotorcycleRouteResult> {
  if (!isValidLatLng(params.fromLat, params.fromLng) || !isValidLatLng(params.toLat, params.toLng)) {
    throw new Error('Valid GPS coordinates are needed for both customer and shop.');
  }

  const key = clientRoadKey(params.fromLat, params.fromLng, params.toLat, params.toLng);
  const cached = routeMemCache.get(key);
  if (cached && cached.exp > Date.now()) {
    return cached.value;
  }

  const pending = inFlightRoute.get(key);
  if (pending) return pending;

  const req = (async (): Promise<MotorcycleRouteResult> => {
    const headers = await getAuthHeader();
    const { res, data } = await fetchApiJson<{
      distanceKm?: number;
      roadDistanceKm?: number;
      durationMinutes?: number;
      coordinates?: Array<[number, number]>;
      provider?: string;
      error?: string;
    }>('/api/route', {
      method: 'POST',
      headers,
      timeoutMs: 12000,
      body: JSON.stringify(params),
    });
    if (!res.ok || !Array.isArray(data.coordinates)) {
      throw new Error(data.error || 'Unable to load road directions.');
    }
    const routeResult: MotorcycleRouteResult = {
      distanceKm: Number(data.roadDistanceKm ?? data.distanceKm ?? 0),
      durationMinutes: Number(data.durationMinutes || 1),
      coordinates: data.coordinates,
      provider: data.provider,
    };
    if (routeMemCache.size >= 120) {
      const oldest = routeMemCache.keys().next().value;
      if (oldest !== undefined) routeMemCache.delete(oldest);
    }
    routeMemCache.set(key, { value: routeResult, exp: Date.now() + ROUTE_CACHE_TTL_MS });
    return routeResult;
  })().finally(() => {
    inFlightRoute.delete(key);
  });

  inFlightRoute.set(key, req);
  return req;
}

export async function fetchServerOrderQuote(params: {
  shop: Shop;
  customerLat: number;
  customerLng: number;
  cart: CartItem[];
  deliveryMode: 'standard' | 'self-pickup';
}): Promise<{
  distanceKm: number;
  roadDistanceKm?: number;
  straightLineKm?: number;
  durationMinutes?: number;
  subtotal: number;
  gstAmount: number;
  deliveryCharge: number;
  totalAmount: number;
}> {
  if (!isValidLatLng(params.customerLat, params.customerLng) || !isValidLatLng(params.shop.lat, params.shop.lng)) {
    throw new Error('Valid GPS coordinates are required for customer and shop before ordering.');
  }
  const headers = await getAuthHeader();
  const { res, data } = await fetchApiJson<{
    distanceKm: number;
    roadDistanceKm?: number;
    straightLineKm?: number;
    durationMinutes?: number;
    subtotal: number;
    gstAmount: number;
    deliveryCharge: number;
    totalAmount: number;
    error?: string;
  }>('/api/orders/quote', {
    method: 'POST',
    headers,
    timeoutMs: 12000,
    body: JSON.stringify({
      shopLat: params.shop.lat,
      shopLng: params.shop.lng,
      customerLat: params.customerLat,
      customerLng: params.customerLng,
      coverageAreaKm: params.shop.coverageAreaKm,
      fare5Km: params.shop.fare5Km,
      fare10Km: params.shop.fare10Km,
      fare15Km: params.shop.fare15Km,
      deliveryExtraPerKm: params.shop.deliveryExtraPerKm,
      deliveryMode: params.deliveryMode,
      items: params.cart.map((c) => ({
        name: c.name,
        saleRate: c.basePrice ?? c.pricePerUnit,
        quantity: c.quantity,
        gstPercent: Number.isFinite(c.gstPercent) ? c.gstPercent : 0,
        gstInclusive: Boolean(c.gstInclusive),
        finalPrice: c.finalPrice,
      })),
    }),
  });
  if (!res.ok) {
    throw new Error(data.error || 'Order validation failed on server.');
  }
  return data;
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    if (Notification.permission === 'granted') return 'granted';
    if (Notification.permission === 'denied') return 'denied';
    const result = await Notification.requestPermission();
    return result || 'default';
  } catch {
    return 'unsupported';
  }
}

export function showBrowserNotification(
  title: string,
  body: string,
  meta?: { orderId?: string; type?: string; role?: string; url?: string }
) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const tag = meta?.orderId
    ? `opm-order-${meta.orderId}-${meta.type || 'alert'}`
    : `opm-mart-${meta?.type || 'alert'}`;

  const params = new URLSearchParams();
  if (meta?.orderId) params.set('open_order', meta.orderId);
  if (meta?.type) params.set('notif_type', meta.type);
  if (meta?.role) params.set('target_role', meta.role);
  const fallbackUrl = `/${params.toString() ? `?${params.toString()}` : ''}`;
  const rawUrl = typeof meta?.url === 'string' ? meta.url.trim() : '';
  const safeUrl =
    rawUrl && rawUrl.startsWith('/') && !rawUrl.startsWith('//')
      ? rawUrl
      : fallbackUrl;

  const dispatchClientClick = () => {
    try {
      window.focus();
      window.dispatchEvent(
        new CustomEvent('opm-notification-click', {
          detail: {
            orderId: meta?.orderId || '',
            notifType: meta?.type || 'status_update',
            role: meta?.role || '',
            url: safeUrl,
          },
        })
      );
    } catch {
      // Ignore focus/dispatch error
    }
  };

  if ('serviceWorker' in navigator) {
    void (async () => {
      try {
        const regs = await navigator.serviceWorker.getRegistrations();
        const fcmReg =
          regs.find((r) =>
            Boolean(
              r.active?.scriptURL.includes('firebase-messaging-sw.js') ||
                r.waiting?.scriptURL.includes('firebase-messaging-sw.js')
            )
          ) || (await navigator.serviceWorker.ready.catch(() => null));
        if (fcmReg && typeof fcmReg.showNotification === 'function') {
          await fcmReg.showNotification(title, {
            body,
            icon: '/pwa-192x192.png',
            badge: '/pwa-192x192.png',
            tag,
            renotify: true,
            vibrate: [220, 100, 220],
            data: {
              orderId: meta?.orderId || '',
              type: meta?.type || 'status_update',
              role: meta?.role || '',
              url: safeUrl,
            },
          } as NotificationOptions);
          return;
        }
      } catch {
        // Fallback to window Notification constructor below
      }
      try {
        const notif = new Notification(title, { body, icon: '/pwa-192x192.png', tag });
        notif.onclick = () => {
          notif.close();
          dispatchClientClick();
        };
      } catch {
        // Some mobile/iframe environments restrict direct constructor
      }
    })();
    return;
  }

  try {
    const notif = new Notification(title, { body, icon: '/pwa-192x192.png', tag });
    notif.onclick = () => {
      notif.close();
      dispatchClientClick();
    };
  } catch {
    // Some mobile/iframe environments restrict direct constructor
  }
}

export const EMPTY_CUSTOMER_PROFILE: CustomerProfile = {
  fullName: '',
  mobile: '',
  email: '',
  gender: 'Male',
  dob: '',
  address: '',
  state: '',
  district: '',
  tehsil: '',
  city: '',
  pincode: '',
  lat: 0,
  lng: 0,
  locationConfirmed: false,
  photoUrl: '',
};

export const EMPTY_RETAILER_PROFILE: RetailerProfile = {
  fullName: '',
  fatherName: '',
  mobile: '',
  email: '',
  dob: '',
  shopName: '',
  shopType: 'Building Material',
  bio: '',
  country: 'India',
  state: '',
  district: '',
  tehsil: '',
  block: '',
  city: '',
  ward: '',
  pincode: '',
  houseNo: '',
  landmark: '',
  lat: 0,
  lng: 0,
  gstNumber: '',
  gstVerified: false,
  panNumber: '',
  businessType: 'Retailer',
  bankAccount: '',
  ifscCode: '',
  upiId: '',
  establishedDate: '',
  coverageAreaKm: 15,
  deliveryBaseFee: 50,
  deliveryBaseKm: 5,
  deliveryExtraPerKm: 10,
  fare5Km: 50,
  fare10Km: 100,
  fare15Km: 150,
};
