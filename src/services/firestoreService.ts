import {
  collection,
  deleteDoc,
  doc,
  DocumentData,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  query,
  Query,
  QueryDocumentSnapshot,
  QuerySnapshot,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  db,
  executeFirestoreWithRetry,
  extractFirestoreErrorCode,
  formatFirestorePermissionError,
  getFirestoreTimestampMicros,
  handleFirestoreError,
  isCurrentUserBootstrappedAdmin,
  OperationType,
  startPerfTrace,
  subscribeResilientSnapshot,
} from '../lib/firebase';
import { isSupportedLanguage, type LanguageCode } from '../i18n/languages';
import { inferDistrictAndStateFromPincode } from '../utils/pincodeDistrictHint';
import { clearGeoAndDistanceCaches } from '../utils/geoAndPricing';
import { clearImageRuntimeCache } from '../utils/imageCache';
import { dispatchOrderPushNotification } from './fcmFirestoreService';
import { normalizeBarcodeOrSku } from '../utils/barcodeFormats';
import {
  AppNotification,
  BarcodeLinkRecord,
  MaterialItem,
  Order,
  OrderStatus,
  OrderTimelineStep,
  ProjectItem,
  Shop,
  UserDirectoryRecord,
  UserRole,
  WalletTransaction,
} from '../types/opm';

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder();

export function getUtf8ByteLength(val: string): number {
  return utf8Encoder.encode(val).length;
}

/**
 * Truncates text cleanly by exact UTF-8 byte count (matching Firestore Rules string.size())
 * without ever splitting surrogate pairs or multi-byte characters.
 */
export function cleanUtf8String(val: unknown, maxBytes: number): string {
  const trimmed = String(val ?? '').trim();
  if (!trimmed || maxBytes <= 0) return '';
  const encoded = utf8Encoder.encode(trimmed);
  if (encoded.length <= maxBytes) return trimmed;
  let cut = maxBytes;
  // Walk back from any UTF-8 continuation byte (10xxxxxx) so we slice cleanly on code point boundaries
  while (cut > 0 && (encoded[cut] & 0xc0) === 0x80) {
    cut -= 1;
  }
  return utf8Decoder.decode(encoded.subarray(0, cut)).trim();
}

const cleanString = (val: unknown, maxLen: number): string =>
  cleanUtf8String(val, maxLen);

const cleanId = (val: string): string => {
  const sanitized = val.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  return sanitized || `id_${Date.now()}`;
};

let monotonicIdCounter = 0;

/**
 * Generates collision-free Firestore document IDs safe for 1,000,000+ records per collection.
 * Always matches ^[a-zA-Z0-9_-]+$ and <= 128 chars.
 */
export function generateUniqueDocId(prefix: string): string {
  const safePrefix = cleanId(prefix).replace(/^_+|_+$/g, '').slice(0, 24) || 'doc';
  monotonicIdCounter = (monotonicIdCounter + 1) % 1_000_000;
  const ts = Date.now().toString(36);
  const seq = monotonicIdCounter.toString(36);
  let randPart = '';
  if (typeof globalThis.crypto !== 'undefined') {
    if (typeof globalThis.crypto.randomUUID === 'function') {
      randPart = globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    } else if (typeof globalThis.crypto.getRandomValues === 'function') {
      const buf = new Uint8Array(6);
      globalThis.crypto.getRandomValues(buf);
      randPart = Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
    }
  }
  if (!randPart) {
    randPart = `${Math.random().toString(36).slice(2, 8)}${Math.random().toString(36).slice(2, 8)}`;
  }
  return `${safePrefix}-${ts}-${seq}-${randPart}`;
}

const cleanHandle = (val: string): string => {
  const sanitized = val
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return sanitized || 'opm_shop';
};

const PROFILE_CACHE_TTL_MS = 90_000;
const MATERIALS_CACHE_TTL_MS = 120_000;
const SHOPS_LOCAL_CACHE_KEY = 'opm_verified_shops_v1';
const SHOPS_LOCAL_CACHE_TTL_MS = 15 * 60 * 1000;

const profileCache = new Map<string, { value: UserDirectoryRecord | null; expiresAt: number }>();
const profileMetaCache = new Map<string, { exists: boolean; hasUid: boolean; hasCreatedAt: boolean }>();
const profileInFlight = new Map<string, Promise<UserDirectoryRecord | null>>();

const materialsCache = new Map<string, { value: MaterialItem[]; expiresAt: number }>();
const materialsInFlight = new Map<string, Promise<MaterialItem[]>>();

let geoIndexUnavailable = false;

function readCachedVerifiedShops(): Shop[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SHOPS_LOCAL_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { exp?: number; shops?: Shop[] };
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp <= Date.now() || !Array.isArray(parsed.shops)) {
      return [];
    }
    return parsed.shops.filter(
      (s) =>
        s &&
        (s.verified === true || s.kycStatus === 'verified') &&
        s.kycStatus !== 'rejected' &&
        s.inStock !== false &&
        s.accountStatus !== 'suspended' &&
        s.accountStatus !== 'deactivated'
    );
  } catch {
    return [];
  }
}

function writeCachedVerifiedShops(list: Shop[]) {
  if (typeof window === 'undefined') return;
  try {
    const approvedActive = list.filter(
      (s) =>
        s &&
        (s.verified === true || s.kycStatus === 'verified') &&
        s.kycStatus !== 'rejected' &&
        s.inStock !== false &&
        s.accountStatus !== 'suspended' &&
        s.accountStatus !== 'deactivated'
    );
    if (approvedActive.length === 0) {
      window.localStorage.removeItem(SHOPS_LOCAL_CACHE_KEY);
      return;
    }
    // Store compact shop records (without heavy base64 photos/materials) to fit localStorage safely
    const compact = approvedActive.slice(0, 60).map((s) => ({
      ...s,
      ownerPhoto: undefined,
      shopPhoto: s.shopPhoto && s.shopPhoto.length < 300 ? s.shopPhoto : undefined,
      materials: [],
    }));
    window.localStorage.setItem(
      SHOPS_LOCAL_CACHE_KEY,
      JSON.stringify({ exp: Date.now() + SHOPS_LOCAL_CACHE_TTL_MS, shops: compact })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function invalidateUserProfileCache(uid: string) {
  profileCache.delete(uid);
}

export function invalidateShopMaterialsCache(shopId: string) {
  materialsCache.delete(cleanId(shopId));
}

export function clearMaterialsMemoryCache() {
  materialsCache.clear();
  materialsInFlight.clear();
  profileCache.clear();
  profileMetaCache.clear();
  profileInFlight.clear();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(SHOPS_LOCAL_CACHE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}

export function clearAllMarketplaceBrowserCaches() {
  clearMaterialsMemoryCache();
  clearGeoAndDistanceCaches();
  clearImageRuntimeCache();
  if (typeof window !== 'undefined') {
    try {
      const toDelete: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (
          key &&
          (key.startsWith('opm_') ||
            (key.startsWith('opg_marts_') &&
              key !== 'opg_marts_language' &&
              key !== 'opg_marts_language_confirmed'))
        ) {
          toDelete.push(key);
        }
      }
      toDelete.forEach((key) => window.localStorage.removeItem(key));
      window.localStorage.removeItem('opm_followed_shops');
    } catch {
      // Ignore localStorage restrictions
    }
    try {
      window.sessionStorage.removeItem('opm_boot_retry_once');
      window.sessionStorage.removeItem('opm_chunk_reload_once');
    } catch {
      // Ignore sessionStorage restrictions
    }
  }
}

function patchShopMaterialsCache(
  shopId: string,
  updater: (prev: MaterialItem[]) => MaterialItem[]
) {
  const key = cleanId(shopId);
  const existing = materialsCache.get(key);
  if (!existing) return;
  materialsCache.set(key, {
    value: updater(existing.value),
    expiresAt: Date.now() + MATERIALS_CACHE_TTL_MS,
  });
}

export function hasShopMaterialsSnapshot(shopId: string): boolean {
  return materialsCache.has(cleanId(shopId));
}

export async function getUserProfile(
  uid: string,
  options?: { forceRefresh?: boolean }
): Promise<UserDirectoryRecord | null> {
  const path = `users/${uid}`;
  const now = Date.now();
  if (!options?.forceRefresh) {
    const cached = profileCache.get(uid);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }
    const pending = profileInFlight.get(uid);
    if (pending) return pending;
  }

  const req = (async (): Promise<UserDirectoryRecord | null> => {
    try {
      const snap = await executeFirestoreWithRetry(
        () => getDoc(doc(db, 'users', uid)),
        {
          operationKey: `getUserProfile:${uid}`,
          maxRetries: 3,
          timeoutMs: 14000,
        }
      );
      if (!snap.exists()) {
        profileMetaCache.set(uid, { exists: false, hasUid: false, hasCreatedAt: false });
        profileCache.set(uid, { value: null, expiresAt: Date.now() + 20_000 });
        return null;
      }
      const d = snap.data();
      profileMetaCache.set(uid, {
        exists: true,
        hasUid: Boolean(d.uid),
        hasCreatedAt: Boolean(d.createdAt),
      });
      const record: UserDirectoryRecord = {
        uid: String(d.uid || uid),
        role: (d.role as UserRole) || 'customer',
        fullName: String(d.fullName || ''),
        mobile: String(d.mobile || ''),
        email: String(d.email || ''),
        city: String(d.city || ''),
        villageLocality: d.villageLocality ? String(d.villageLocality) : undefined,
        town: d.town ? String(d.town) : undefined,
        district: d.district ? String(d.district) : '',
        tehsil: d.tehsil ? String(d.tehsil) : '',
        state: d.state ? String(d.state) : '',
        country: d.country ? String(d.country) : 'India',
        address: String(d.address || ''),
        pincode: String(d.pincode || ''),
        lat: Number(d.lat || 0),
        lng: Number(d.lng || 0),
        locationSource: d.locationSource
          ? (d.locationSource as UserDirectoryRecord['locationSource'])
          : undefined,
        locationConfirmed: Boolean(d.locationConfirmed),
        shopId: d.shopId ? String(d.shopId) : undefined,
        distributorId: d.distributorId ? String(d.distributorId) : undefined,
        fatherName: d.fatherName ? String(d.fatherName) : undefined,
        block: d.block ? String(d.block) : undefined,
        bankAccount: d.bankAccount ? String(d.bankAccount) : undefined,
        ifscCode: d.ifscCode ? String(d.ifscCode) : undefined,
        upiId: d.upiId ? String(d.upiId) : undefined,
        panNumber: d.panNumber ? String(d.panNumber) : undefined,
        photoUrl: d.photoUrl ? String(d.photoUrl) : '',
        accountStatus:
          (d.accountStatus as UserDirectoryRecord['accountStatus']) || 'active',
        adminNote: d.adminNote ? String(d.adminNote) : undefined,
        preferredLanguage: isSupportedLanguage(String(d.preferredLanguage || ''))
          ? (String(d.preferredLanguage) as LanguageCode)
          : undefined,
      };
      profileCache.set(uid, { value: record, expiresAt: Date.now() + PROFILE_CACHE_TTL_MS });
      return record;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
    } finally {
      profileInFlight.delete(uid);
    }
  })();

  profileInFlight.set(uid, req);
  return req;
}

export async function saveUserProfile(
  uid: string,
  payload: {
    role: 'customer' | 'retailer' | 'distributor';
    fullName: string;
    mobile: string;
    email: string;
    gender?: string;
    dob?: string;
    address?: string;
    state?: string;
    district?: string;
    tehsil?: string;
    block?: string;
    villageLocality?: string;
    town?: string;
    city?: string;
    pincode?: string;
    country?: string;
    locationSource?: UserDirectoryRecord['locationSource'];
    fatherName?: string;
    bankAccount?: string;
    ifscCode?: string;
    upiId?: string;
    panNumber?: string;
    lat: number;
    lng: number;
    locationConfirmed: boolean;
    shopId?: string;
    distributorId?: string;
    photoUrl?: string;
    preferredLanguage?: LanguageCode;
  }
) {
  const safeUid = cleanId(uid);
  const path = `users/${safeUid}`;
  try {
    if (!auth.currentUser) {
      throw new Error('Authentication required before saving user profile.');
    }
    const rawLat = Number(payload.lat);
    const rawLng = Number(payload.lng);
    const hasValidCoords =
      Number.isFinite(rawLat) &&
      Number.isFinite(rawLng) &&
      Math.abs(rawLat) <= 90 &&
      Math.abs(rawLng) <= 180 &&
      (Math.abs(rawLat) > 0.0005 || Math.abs(rawLng) > 0.0005);

    if (payload.locationConfirmed && !hasValidCoords) {
      throw new Error('Valid GPS or verified address coordinates are required before confirming location.');
    }

    const safeLat = hasValidCoords ? rawLat : 0;
    const safeLng = hasValidCoords ? rawLng : 0;

    const baseDoc: Record<string, unknown> = {
      uid: safeUid,
      role: payload.role,
      fullName: cleanString(payload.fullName, 100) || 'OPM MART User',
      mobile: cleanString(payload.mobile, 24),
      email: cleanString(payload.email, 120),
      gender: cleanString(payload.gender || 'Male', 20),
      dob: cleanString(payload.dob || '', 20),
      address: cleanString(payload.address || '', 250),
      state: cleanString(payload.state || '', 80),
      district: cleanString(payload.district || '', 80),
      tehsil: cleanString(payload.tehsil || '', 80),
      block: cleanString(payload.block || '', 80),
      city: cleanString(payload.city || '', 80),
      pincode: cleanString(payload.pincode || '', 12),
      fatherName: cleanString(payload.fatherName || '', 100),
      bankAccount: cleanString(payload.bankAccount || '', 32),
      ifscCode: cleanString(payload.ifscCode || '', 20),
      upiId: cleanString(payload.upiId || '', 80),
      panNumber: cleanString(payload.panNumber || '', 20).toUpperCase(),
      lat: safeLat,
      lng: safeLng,
      locationConfirmed: Boolean(payload.locationConfirmed && hasValidCoords),
      updatedAt: serverTimestamp(),
    };

    if (payload.villageLocality) {
      baseDoc.villageLocality = cleanString(payload.villageLocality, 80);
    }
    if (payload.town) {
      baseDoc.town = cleanString(payload.town, 80);
    }
    if (payload.country) {
      baseDoc.country = cleanString(payload.country, 60);
    }
    if (payload.locationSource && VALID_LOCATION_SOURCES.has(payload.locationSource)) {
      baseDoc.locationSource = payload.locationSource;
    }

    if (payload.shopId) {
      baseDoc.shopId = cleanId(payload.shopId);
    }

    if (payload.distributorId) {
      baseDoc.distributorId = cleanId(payload.distributorId);
    }

    if (payload.photoUrl !== undefined) {
      baseDoc.photoUrl = cleanString(payload.photoUrl, 65000);
    }

    if (isSupportedLanguage(payload.preferredLanguage)) {
      baseDoc.preferredLanguage = payload.preferredLanguage;
    }

    const ref = doc(db, 'users', safeUid);
    let wasCreateOperation = false;
    let beforeUpdatedAtMicros = 0;
    await executeFirestoreWithRetry(
      async () => {
        let meta = profileMetaCache.get(safeUid);
        if (!meta) {
          const existing = await getDoc(ref);
          const existingData = existing.exists() ? existing.data() || {} : {};
          beforeUpdatedAtMicros = getFirestoreTimestampMicros(existingData.updatedAt);
          meta = {
            exists: existing.exists(),
            hasUid: Boolean(existingData.uid),
            hasCreatedAt: Boolean(existingData.createdAt),
          };
          profileMetaCache.set(safeUid, meta);
        }

        if (!meta.exists) {
          wasCreateOperation = true;
          try {
            await setDoc(ref, {
              ...baseDoc,
              createdAt: serverTimestamp(),
            });
            profileMetaCache.set(safeUid, { exists: true, hasUid: true, hasCreatedAt: true });
          } catch (createErr) {
            const recheck = await getDocFromServer(ref).catch(() => null);
            if (recheck?.exists()) {
              wasCreateOperation = false;
              const existingData = recheck.data() || {};
              beforeUpdatedAtMicros = getFirestoreTimestampMicros(existingData.updatedAt);
              const updatePatch: Record<string, unknown> = { ...baseDoc };
              if (existingData.uid) delete updatePatch.uid;
              if (!existingData.createdAt) updatePatch.createdAt = serverTimestamp();
              await updateDoc(ref, updatePatch);
              profileMetaCache.set(safeUid, { exists: true, hasUid: true, hasCreatedAt: true });
            } else {
              throw createErr;
            }
          }
        } else {
          wasCreateOperation = false;
          const updatePatch: Record<string, unknown> = { ...baseDoc };
          if (meta.hasUid) {
            delete updatePatch.uid;
          } else {
            updatePatch.uid = safeUid;
          }
          if (!meta.hasCreatedAt) {
            updatePatch.createdAt = serverTimestamp();
          }
          try {
            await updateDoc(ref, updatePatch);
            profileMetaCache.set(safeUid, { exists: true, hasUid: true, hasCreatedAt: true });
          } catch (updateErr) {
            // Fallback if doc was removed externally since cached
            const recheck = await getDoc(ref);
            if (!recheck.exists()) {
              wasCreateOperation = true;
              await setDoc(ref, { ...baseDoc, createdAt: serverTimestamp() });
              profileMetaCache.set(safeUid, { exists: true, hasUid: true, hasCreatedAt: true });
            } else {
              throw updateErr;
            }
          }
        }
      },
      {
        operationKey: `saveUserProfile:${safeUid}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 22000,
        confirmTimeoutMs: 24000,
        verifyServerWritten: async () => {
          const snap = await getDocFromServer(ref);
          if (!snap.exists()) return false;
          if (wasCreateOperation || beforeUpdatedAtMicros === 0) return true;
          return getFirestoreTimestampMicros(snap.data()?.updatedAt) > beforeUpdatedAtMicros;
        },
      }
    );
    invalidateUserProfileCache(safeUid);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserPreferredLanguage(
  uid: string,
  preferredLanguage: LanguageCode,
  options?: { isAdmin?: boolean }
): Promise<boolean> {
  const safeUid = cleanId(uid);
  try {
    if (!auth.currentUser) {
      return false;
    }
    const userRef = doc(db, 'users', safeUid);
    return await executeFirestoreWithRetry(
      async () => {
        const existing = await getDoc(userRef);
        if (!existing.exists()) {
          if (options?.isAdmin) {
            const currentUser = auth.currentUser!;
            await setDoc(userRef, {
              uid: safeUid,
              role: 'admin',
              fullName:
                cleanString(currentUser.displayName || 'OPM Mart Admin', 100) ||
                'OPM Mart Admin',
              mobile: cleanString(currentUser.phoneNumber || '', 24),
              email: cleanString(currentUser.email || '', 120),
              lat: 0,
              lng: 0,
              locationConfirmed: false,
              preferredLanguage,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            profileMetaCache.set(safeUid, { exists: true, hasUid: true, hasCreatedAt: true });
            invalidateUserProfileCache(safeUid);
            return true;
          }
          return false;
        }
        const existingData = existing.data() || {};
        const patch: Record<string, unknown> = {
          preferredLanguage,
          updatedAt: serverTimestamp(),
        };
        if (!existingData.uid) {
          patch.uid = safeUid;
        }
        if (!existingData.createdAt) {
          patch.createdAt = serverTimestamp();
        }
        await updateDoc(userRef, patch);
        profileMetaCache.set(safeUid, { exists: true, hasUid: true, hasCreatedAt: true });
        invalidateUserProfileCache(safeUid);
        return true;
      },
      {
        operationKey: `updateUserPreferredLanguage:${safeUid}`,
        maxRetries: 2,
        confirmServerWrite: true,
      }
    );
  } catch (err) {
    console.warn('Could not persist user language preference:', err);
    return false;
  }
}

export async function updateCustomerProfilePhoto(uid: string, photoUrl: string) {
  const safeUid = cleanId(uid);
  const path = `users/${safeUid}`;
  try {
    if (!auth.currentUser) {
      throw new Error('Authentication required before updating profile photo.');
    }
    const userRef = doc(db, 'users', safeUid);
    const cleanUrl = cleanString(photoUrl, 65000);

    await executeFirestoreWithRetry(
      async () => {
        const existing = await getDoc(userRef);
        if (!existing.exists()) {
          const currentUser = auth.currentUser;
          await setDoc(userRef, {
            uid: safeUid,
            role: 'customer',
            fullName: cleanString(currentUser?.displayName || 'Customer', 100) || 'Customer',
            mobile: cleanString(currentUser?.phoneNumber || '', 24),
            email: cleanString(currentUser?.email || '', 120),
            photoUrl: cleanUrl,
            lat: 0,
            lng: 0,
            locationConfirmed: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const existingData = existing.data() || {};
          const patch: Record<string, unknown> = {
            photoUrl: cleanUrl,
            updatedAt: serverTimestamp(),
          };
          if (!existingData.uid) {
            patch.uid = safeUid;
          }
          if (!existingData.createdAt) {
            patch.createdAt = serverTimestamp();
          }
          await updateDoc(userRef, patch);
        }
      },
      {
        operationKey: `updateCustomerProfilePhoto:${safeUid}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 14000,
      }
    );
    invalidateUserProfileCache(safeUid);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

const VALID_LOCATION_SOURCES = new Set<NonNullable<Shop['locationSource']>>([
  'gps',
  'map-pin',
  'geocoded-address',
]);

export function buildShopWritePayload(
  shop: Omit<Shop, 'materials' | 'distanceKm' | 'mapCoords'>,
  activeUid: string,
  isNew: boolean
): { safeShopId: string; body: Record<string, unknown> } {
  const safeShopId = cleanId(shop.id);
  const cleanActiveUid = activeUid.trim();
  if (!cleanActiveUid || !/^[a-zA-Z0-9_\-]{1,128}$/.test(cleanActiveUid)) {
    throw new Error('Authentication required before saving shop details.');
  }
  if (!isNew && shop.ownerUid && shop.ownerUid.trim() !== cleanActiveUid) {
    throw new Error('Only the shop owner can update this shop.');
  }

  const safeNum = (val: unknown, fallback = 0, min = 0, max?: number): number => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    const clampedLow = Math.max(min, n);
    return max !== undefined ? Math.min(max, clampedLow) : clampedLow;
  };

  const shopName = cleanString(shop.name, 100);
  const ownerName = cleanString(shop.ownerName, 100) || 'Retailer';
  const city = cleanString(shop.city, 80);
  const state = cleanString(shop.state, 80);
  const address = cleanString(
    shop.address || [city, state].filter(Boolean).join(', ') || 'India',
    300
  );
  const pincode = cleanString(shop.pincode, 12);
  const rawGst = cleanString(shop.gstNumber, 20);
  const gstNumber =
    !rawGst || ['NA', 'N/A', 'NONE', 'NIL'].includes(rawGst.toUpperCase()) ? 'UNREG' : rawGst;
  const contact = cleanString(shop.contact, 24);

  if (shopName.length < 2) {
    throw new Error('Shop name must be at least 2 characters.');
  }
  if (city.length < 1) {
    throw new Error('City / Town / Village is required.');
  }
  if (state.length < 1) {
    throw new Error('State is required.');
  }
  if (address.length < 3) {
    throw new Error('Shop address must be at least 3 characters.');
  }
  if (pincode && (pincode.length < 4 || pincode.length > 12)) {
    throw new Error('Optional PIN code must be 4 to 12 characters if provided.');
  }
  if (gstNumber.length < 5) {
    throw new Error('GST number must be at least 5 characters.');
  }
  if (contact.length < 6) {
    throw new Error('Contact mobile number must be at least 6 digits.');
  }

  const shopLat = Number(shop.lat);
  const shopLng = Number(shop.lng);
  const hasValidShopCoords =
    Number.isFinite(shopLat) &&
    Number.isFinite(shopLng) &&
    Math.abs(shopLat) <= 90 &&
    Math.abs(shopLng) <= 180 &&
    (Math.abs(shopLat) > 0.0005 || Math.abs(shopLng) > 0.0005);
  if (!hasValidShopCoords) {
    throw new Error('Valid shop GPS or verified address coordinates are required before saving.');
  }

  const fare5Km = safeNum(shop.fare5Km, 50, 0);
  const fare10Km = safeNum(shop.fare10Km, 100, 0);
  const fare15Km = safeNum(shop.fare15Km, 150, 0);

  const body: Record<string, unknown> = {
    id: safeShopId,
    ownerUid: isNew ? cleanActiveUid : cleanId(shop.ownerUid || cleanActiveUid),
    name: shopName,
    handle: cleanHandle(shop.handle || shopName),
    ownerName,
    shopType: cleanString(shop.shopType || 'Building Material', 100),
    bio: cleanString(shop.bio || '', 300),
    verified: isNew ? false : Boolean(shop.verified),
    kycStatus: isNew ? 'pending' : shop.kycStatus,
    rating: safeNum(shop.rating, 0, 0, 5),
    reviewCount: safeNum(shop.reviewCount, 0, 0),
    lat: shopLat,
    lng: shopLng,
    address,
    city,
    state,
    pincode,
    gstNumber,
    panNumber: cleanString(shop.panNumber || '', 20),
    upiId: cleanString(shop.upiId || '', 80),
    contact,
    inStock: Boolean(shop.inStock),
    coverageAreaKm: safeNum(shop.coverageAreaKm, 15, 1, 50),
    deliveryBaseFee: safeNum(shop.deliveryBaseFee, fare5Km, 0),
    deliveryBaseKm: safeNum(shop.deliveryBaseKm, 5, 1),
    deliveryExtraPerKm: safeNum(shop.deliveryExtraPerKm, 10, 0),
    fare5Km,
    fare10Km,
    fare15Km,
    rentalEnabled: Boolean(shop.rentalEnabled),
    minCharge: safeNum(shop.minCharge, 50, 0),
    maxCharge: safeNum(shop.maxCharge, 250, 0),
    loadingChargeEnabled: Boolean(shop.loadingChargeEnabled),
    loadingCharge: safeNum(shop.loadingCharge, 0, 0),
    unloadingChargeEnabled: Boolean(shop.unloadingChargeEnabled),
    unloadingCharge: safeNum(shop.unloadingCharge, 0, 0),
    returnChargeEnabled: Boolean(shop.returnChargeEnabled),
    returnCharge: safeNum(shop.returnCharge, 0, 0),
    updatedAt: serverTimestamp(),
  };

  const resolvedDistrict =
    cleanString(shop.district || '', 80) ||
    cleanString(inferDistrictAndStateFromPincode(pincode)?.district || '', 80) ||
    city;
  if (resolvedDistrict) {
    body.district = resolvedDistrict;
  }
  const cleanVillage = cleanString(shop.villageLocality || '', 80);
  if (cleanVillage) {
    body.villageLocality = cleanVillage;
  }
  const cleanTown = cleanString(shop.town || '', 80);
  if (cleanTown) {
    body.town = cleanTown;
  }
  const cleanTehsil = cleanString(shop.tehsil || '', 80);
  if (cleanTehsil) {
    body.tehsil = cleanTehsil;
  }
  const cleanCountry = cleanString(shop.country || '', 60);
  if (cleanCountry) {
    body.country = cleanCountry;
  }
  if (shop.locationSource === 'pincode-centroid') {
    throw new Error('PIN-code centroid cannot be saved as exact shop GPS coordinates. Please search your full address or set the map pin.');
  }
  if (shop.locationSource && VALID_LOCATION_SOURCES.has(shop.locationSource)) {
    body.locationSource = shop.locationSource;
  }
  if (shop.ownerPhoto) body.ownerPhoto = shop.ownerPhoto.slice(0, 64500);
  if (shop.shopPhoto) body.shopPhoto = shop.shopPhoto.slice(0, 64500);

  if (!isNew) {
    delete body.id;
    delete body.ownerUid;
    delete body.verified;
    delete body.kycStatus;
    delete body.rating;
    delete body.reviewCount;
  }

  return { safeShopId, body };
}

export async function saveShop(
  shop: Omit<Shop, 'materials' | 'distanceKm' | 'mapCoords'>,
  isNew: boolean
) {
  const fallbackId = cleanId(shop.id);
  const path = `shops/${fallbackId}`;
  try {
    const currentUser = auth.currentUser;
    const activeUid = currentUser?.uid;
    if (!activeUid || currentUser.isAnonymous) {
      throw new Error('Authentication required before saving shop details.');
    }

    const { safeShopId, body } = buildShopWritePayload(shop, activeUid, isNew);
    const ref = doc(db, 'shops', safeShopId);
    let hasAttemptedWrite = false;
    let beforeShopUpdatedAtMicros = 0;

    await executeFirestoreWithRetry(
      async () => {
        if (isNew) {
          if (hasAttemptedWrite) {
            const existingOnRetry = await getDocFromServer(ref).catch(() => null);
            if (existingOnRetry?.exists()) {
              const { body: updateBody } = buildShopWritePayload(shop, activeUid, false);
              const existingData = existingOnRetry.data() || {};
              beforeShopUpdatedAtMicros = getFirestoreTimestampMicros(existingData.updatedAt);
              if (!existingData.createdAt) {
                updateBody.createdAt = serverTimestamp();
              } else {
                updateBody.createdAt = existingData.createdAt;
              }
              if (!existingData.kycStatus) {
                updateBody.kycStatus = existingData.verified === true ? 'verified' : 'pending';
              } else {
                updateBody.kycStatus = existingData.kycStatus;
              }
              await updateDoc(ref, updateBody);
              return;
            }
          }
          hasAttemptedWrite = true;
          await setDoc(ref, {
            ...body,
            createdAt: serverTimestamp(),
          });
        } else {
          const existingSnap = await getDoc(ref);
          const updateBody: Record<string, unknown> = { ...body };
          if (existingSnap.exists()) {
            const existingData = existingSnap.data() || {};
            beforeShopUpdatedAtMicros = getFirestoreTimestampMicros(existingData.updatedAt);
            if (!existingData.createdAt) {
              updateBody.createdAt = serverTimestamp();
            } else {
              updateBody.createdAt = existingData.createdAt;
            }
            if (!existingData.kycStatus) {
              updateBody.kycStatus = existingData.verified === true ? 'verified' : 'pending';
            } else {
              updateBody.kycStatus = existingData.kycStatus;
            }
          }
          await updateDoc(ref, updateBody);
        }
      },
      {
        operationKey: `saveShop:${safeShopId}:${isNew ? 'create' : 'update'}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 22000,
        confirmTimeoutMs: 24000,
        verifyServerWritten: async () => {
          const snap = await getDocFromServer(ref);
          if (!snap.exists()) return false;
          if (isNew || beforeShopUpdatedAtMicros === 0) return true;
          return getFirestoreTimestampMicros(snap.data()?.updatedAt) > beforeShopUpdatedAtMicros;
        },
      }
    );
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function adminToggleShopKyc(
  shopId: string,
  verified: boolean,
  kycStatus?: Shop['kycStatus']
) {
  const path = `shops/${shopId}`;
  try {
    await executeFirestoreWithRetry(
      () =>
        updateDoc(doc(db, 'shops', shopId), {
          verified,
          kycStatus: kycStatus ?? (verified ? 'verified' : 'pending'),
          updatedAt: serverTimestamp(),
        }),
      {
        operationKey: `adminToggleShopKyc:${shopId}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 14000,
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function markShopInStock(shopId: string): Promise<void> {
  const safeShopId = cleanId(shopId);
  if (!safeShopId) return;
  try {
    await updateDoc(doc(db, 'shops', safeShopId), {
      inStock: true,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking: never fail a product publish because of secondary inStock flag sync
  }
}

export async function updateShopCategory(shopId: string, shopType: string) {
  const safeShopId = cleanId(shopId);
  const path = `shops/${safeShopId}`;
  try {
    const cleaned = cleanUtf8String(shopType, 100);
    if (!cleaned) {
      throw new Error('Shop category cannot be empty.');
    }
    await executeFirestoreWithRetry(
      () =>
        updateDoc(doc(db, 'shops', safeShopId), {
          shopType: cleaned,
          updatedAt: serverTimestamp(),
        }),
      {
        operationKey: `updateShopCategory:${safeShopId}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 14000,
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

function sanitizeProductPhotoUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:image/')) {
    if (getUtf8ByteLength(trimmed) > 65000 || !trimmed.includes(';base64,')) return '';
    return trimmed;
  }
  return cleanUtf8String(trimmed, 2048);
}

function sanitizeSafeExternalHttpUrl(rawUrl: unknown, maxBytes = 500): string {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    const str = parsed.toString();
    return getUtf8ByteLength(str) <= maxBytes ? str : cleanUtf8String(str, maxBytes);
  } catch {
    return '';
  }
}

function safeNonNegNum(value: unknown, fallback = 0, maxVal = 1_000_000_000): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.min(maxVal, num);
}

export function buildSanitizedMaterialExtras(material: MaterialItem) {
  const MAX_TOTAL_INLINE_DATA_CHARS = 740000;
  let remainingInlineBudget = MAX_TOTAL_INLINE_DATA_CHARS;

  const mainCover = sanitizeProductPhotoUrl(material.photoUrl);
  if (mainCover.startsWith('data:image/')) {
    remainingInlineBudget = Math.max(0, remainingInlineBudget - mainCover.length);
  }

  const rawPhotoUrls = Array.isArray(material.photoUrls)
    ? material.photoUrls
        .map((u) => sanitizeProductPhotoUrl(u))
        .filter((u): u is string => u.length > 0)
        .slice(0, 12)
    : [];

  const cleanPhotoUrls: string[] = [];
  const inlinePhotoSet = new Set<string>();
  if (mainCover.startsWith('data:image/')) {
    inlinePhotoSet.add(mainCover);
  }
  for (const u of rawPhotoUrls) {
    if (u.startsWith('data:image/')) {
      if (u.length <= remainingInlineBudget) {
        remainingInlineBudget -= u.length;
        cleanPhotoUrls.push(u);
        inlinePhotoSet.add(u);
      }
    } else {
      cleanPhotoUrls.push(u);
    }
  }

  const cleanFeatures = Array.isArray(material.features)
    ? material.features
        .filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
        .map((f) => cleanUtf8String(f, 280))
        .filter(Boolean)
        .slice(0, 12)
    : [];

  const cleanSpecs = Array.isArray(material.specifications)
    ? material.specifications
        .filter((s) => s && typeof s.label === 'string' && typeof s.value === 'string')
        .map((s) => ({
          label: cleanUtf8String(s.label, 100),
          value: cleanUtf8String(s.value, 280),
          confirmed: s.confirmed !== false,
        }))
        .filter((s) => s.label && s.value)
        .slice(0, 24)
    : [];

  const cleanConfirmFields = Array.isArray(material.fieldsRequiringConfirmation)
    ? material.fieldsRequiringConfirmation
        .filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
        .map((f) => cleanUtf8String(f, 120))
        .filter(Boolean)
        .slice(0, 16)
    : [];

  const cleanKeywords = Array.isArray(material.searchKeywords)
    ? material.searchKeywords
        .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
        .map((k) => cleanUtf8String(k, 80))
        .filter(Boolean)
        .slice(0, 20)
    : [];

  const cleanCatalogPhotos: Array<{
    id: string;
    angleKey: string;
    label: string;
    url: string;
    thumbUrl?: string;
    approved: boolean;
    sourceType?: 'ai-studio' | 'studio-enhanced' | 'original-upload';
  }> = [];

  if (Array.isArray(material.catalogPhotos)) {
    for (const cp of material.catalogPhotos.slice(0, 12)) {
      if (!cp || typeof cp.url !== 'string') continue;
      const idx = cleanCatalogPhotos.length;
      const sanitizedUrl = sanitizeProductPhotoUrl(cp.url);
      if (!sanitizedUrl) continue;

      if (sanitizedUrl.startsWith('data:image/')) {
        if (inlinePhotoSet.has(sanitizedUrl)) continue;
        if (sanitizedUrl.length > remainingInlineBudget) continue;
        remainingInlineBudget -= sanitizedUrl.length;
      }

      const entry: {
        id: string;
        angleKey: string;
        label: string;
        url: string;
        thumbUrl?: string;
        approved: boolean;
        sourceType?: 'ai-studio' | 'studio-enhanced' | 'original-upload';
      } = {
        id: cleanUtf8String(cp.id || `cp-${idx + 1}`, 80) || `cp-${idx + 1}`,
        angleKey: cleanUtf8String(cp.angleKey || 'studio-front', 40) || 'studio-front',
        label: cleanUtf8String(cp.label || `View ${idx + 1}`, 160) || `View ${idx + 1}`,
        url: sanitizedUrl,
        approved: cp.approved !== false,
      };
      const cleanThumb = sanitizeProductPhotoUrl(cp.thumbUrl);
      if (cleanThumb) {
        if (!cleanThumb.startsWith('data:image/')) {
          entry.thumbUrl = cleanThumb;
        } else if (!inlinePhotoSet.has(cleanThumb) && cleanThumb.length <= remainingInlineBudget) {
          remainingInlineBudget -= cleanThumb.length;
          entry.thumbUrl = cleanThumb;
        }
      }
      if (
        cp.sourceType === 'ai-studio' ||
        cp.sourceType === 'studio-enhanced' ||
        cp.sourceType === 'original-upload'
      ) {
        entry.sourceType = cp.sourceType;
      }
      cleanCatalogPhotos.push(entry);
    }
  }

  const cleanVariants = Array.isArray(material.variants)
    ? material.variants
        .filter((v) => v && typeof v.label === 'string' && v.label.trim().length > 0)
        .slice(0, 24)
        .map((v, idx) => {
          const safeSale = safeNonNegNum(v.saleRate, 0);
          const safeBase = safeNonNegNum(v.basePrice ?? safeSale, safeSale);
          const safeGst = safeNonNegNum(v.gstAmount, 0);
          const safeFinal = safeNonNegNum(v.finalPrice ?? safeSale, safeSale);
          const safeStock = safeNonNegNum(v.stock, 0);
          const entry: {
            id: string;
            sku?: string;
            label: string;
            color?: string;
            size?: string;
            ram?: string;
            storage?: string;
            material?: string;
            weight?: string;
            purchaseRate?: number;
            saleRate: number;
            basePrice: number;
            gstAmount: number;
            finalPrice: number;
            stock: number;
            photoUrl?: string;
            photoUrls?: string[];
          } = {
            id: cleanUtf8String(v.id || `var-${idx + 1}`, 80) || `var-${idx + 1}`,
            label: cleanUtf8String(v.label, 240) || `Option ${idx + 1}`,
            saleRate: safeSale,
            basePrice: safeBase,
            gstAmount: safeGst,
            finalPrice: safeFinal,
            stock: safeStock,
          };
          if (v.sku && v.sku.trim()) entry.sku = cleanUtf8String(v.sku, 60);
          if (v.color && v.color.trim()) entry.color = cleanUtf8String(v.color, 120);
          if (v.size && v.size.trim()) entry.size = cleanUtf8String(v.size, 80);
          if (v.ram && v.ram.trim()) entry.ram = cleanUtf8String(v.ram, 32);
          if (v.storage && v.storage.trim()) entry.storage = cleanUtf8String(v.storage, 32);
          if (v.material && v.material.trim()) entry.material = cleanUtf8String(v.material, 120);
          if (v.weight && v.weight.trim()) entry.weight = cleanUtf8String(v.weight, 80);
          if (v.purchaseRate !== undefined && Number.isFinite(v.purchaseRate) && v.purchaseRate >= 0) {
            entry.purchaseRate = Number(v.purchaseRate);
          }
          const vPhoto = sanitizeProductPhotoUrl(v.photoUrl);
          if (vPhoto) {
            if (!vPhoto.startsWith('data:image/')) {
              entry.photoUrl = vPhoto;
            } else if (vPhoto.length <= remainingInlineBudget) {
              remainingInlineBudget -= vPhoto.length;
              entry.photoUrl = vPhoto;
            }
          }
          if (Array.isArray(v.photoUrls)) {
            const vUrls: string[] = [];
            for (const rawU of v.photoUrls.slice(0, 6)) {
              const sanitized = sanitizeProductPhotoUrl(rawU);
              if (!sanitized) continue;
              if (!sanitized.startsWith('data:image/')) {
                vUrls.push(sanitized);
              } else if (sanitized.length <= remainingInlineBudget) {
                remainingInlineBudget -= sanitized.length;
                vUrls.push(sanitized);
              }
            }
            if (vUrls.length > 0) entry.photoUrls = vUrls;
          }
          return entry;
        })
    : [];

  return {
    mainCover,
    cleanPhotoUrls,
    cleanFeatures,
    cleanSpecs,
    cleanConfirmFields,
    cleanKeywords,
    cleanCatalogPhotos,
    cleanVariants,
  };
}

/**
 * Pure, testable builder for Material create/update payloads matching firestore.rules isValidMaterial.
 */
export function buildMaterialWritePayload(
  material: MaterialItem,
  mode: 'create' | 'update',
  resolvedOwnerUid: string
): {
  safeShopId: string;
  safeMatId: string;
  extras: ReturnType<typeof buildSanitizedMaterialExtras>;
  payload: Record<string, unknown>;
} {
  const rawShopId = String(material.shopId || '').trim();
  const rawMatId = String(material.id || '').trim();
  const rawOwnerUid = String(resolvedOwnerUid || '').trim();
  if (!rawShopId || !rawMatId) {
    throw new Error('Valid shopId and materialId are required before saving product.');
  }
  if (!rawOwnerUid || !/^[a-zA-Z0-9_\-]{1,128}$/.test(rawOwnerUid)) {
    throw new Error('Authenticated owner UID is required before saving product.');
  }
  const safeShopId = cleanId(rawShopId);
  const safeMatId = cleanId(rawMatId);
  const safeOwnerUid = cleanId(rawOwnerUid);

  const safeName = cleanUtf8String(material.name, 240);
  if (getUtf8ByteLength(safeName) < 2 || Array.from(safeName).length < 2) {
    throw new Error('Product name must be at least 2 characters.');
  }
  const safeType = cleanUtf8String(material.type || 'General', 120) || 'General';
  const safeUnit = cleanUtf8String(material.unit || 'Piece', 48) || 'Piece';
  const safeCompany = cleanUtf8String(material.company || material.brand || '', 160);
  const extras = buildSanitizedMaterialExtras(material);

  const safePurchaseRate = safeNonNegNum(material.purchaseRate, 0);
  const safeSaleRate = safeNonNegNum(material.saleRate, 0);
  const safeStock = safeNonNegNum(material.stock, 0);
  const safeGstPercent = Math.min(28, safeNonNegNum(material.gstPercent, 0, 28));

  if (mode === 'create') {
    const payload: Record<string, unknown> = {
      id: safeMatId,
      shopId: safeShopId,
      ownerUid: safeOwnerUid,
      type: safeType,
      name: safeName,
      company: safeCompany,
      unit: safeUnit,
      purchaseRate: safePurchaseRate,
      saleRate: safeSaleRate,
      stock: safeStock,
      gstPercent: safeGstPercent,
      listed: Boolean(material.listed),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (material.subcategory && material.subcategory.trim()) {
      payload.subcategory = cleanUtf8String(material.subcategory, 160);
    }
    if (material.brand && material.brand.trim()) {
      payload.brand = cleanUtf8String(material.brand, 160);
    }
    if (material.model && material.model.trim()) {
      payload.model = cleanUtf8String(material.model, 160);
    }
    if (material.barcode && material.barcode.trim()) {
      payload.barcode = cleanUtf8String(material.barcode, 64);
    }
    if (material.sku && material.sku.trim()) {
      payload.sku = cleanUtf8String(material.sku, 64);
    }
    if (material.barcodeFormat && material.barcodeFormat.trim()) {
      payload.barcodeFormat = cleanUtf8String(material.barcodeFormat, 48);
    }
    if (material.mrp !== undefined && Number.isFinite(Number(material.mrp)) && Number(material.mrp) >= 0) {
      payload.mrp = safeNonNegNum(material.mrp, 0, 10_000_000);
    }
    if (material.basePrice !== undefined && Number.isFinite(Number(material.basePrice))) {
      payload.basePrice = safeNonNegNum(material.basePrice, 0);
    }
    if (material.gstAmount !== undefined && Number.isFinite(Number(material.gstAmount))) {
      payload.gstAmount = safeNonNegNum(material.gstAmount, 0);
    }
    if (material.finalPrice !== undefined && Number.isFinite(Number(material.finalPrice))) {
      payload.finalPrice = safeNonNegNum(material.finalPrice, 0);
    }
    if (material.gstMode === 'exclusive' || material.gstMode === 'inclusive') {
      payload.gstMode = material.gstMode;
    }
    if (typeof material.gstInclusive === 'boolean') {
      payload.gstInclusive = material.gstInclusive;
    }
    if (material.gstClassification && material.gstClassification.trim()) {
      payload.gstClassification = cleanUtf8String(material.gstClassification, 200);
    }
    if (material.hsnCode && material.hsnCode.trim()) {
      payload.hsnCode = cleanUtf8String(material.hsnCode, 16);
    }
    if (material.variant !== undefined && material.variant.trim()) {
      payload.variant = cleanUtf8String(material.variant, 240);
    }
    if (material.color !== undefined && material.color.trim()) {
      payload.color = cleanUtf8String(material.color, 120);
    }
    if (material.material !== undefined && material.material.trim()) {
      payload.material = cleanUtf8String(material.material, 160);
    }
    if (material.size !== undefined && material.size.trim()) {
      payload.size = cleanUtf8String(material.size, 160);
    }
    if (material.weight !== undefined && material.weight.trim()) {
      payload.weight = cleanUtf8String(material.weight, 120);
    }
    if (material.packagingDetails !== undefined && material.packagingDetails.trim()) {
      payload.packagingDetails = cleanUtf8String(material.packagingDetails, 480);
    }
    if (material.additionalInfo !== undefined && material.additionalInfo.trim()) {
      payload.additionalInfo = cleanUtf8String(material.additionalInfo, 1000);
    }
    const safeSourceUrl = sanitizeSafeExternalHttpUrl(material.productSourceUrl, 500);
    if (safeSourceUrl) {
      payload.productSourceUrl = safeSourceUrl;
    }
    if (material.quantityLabel !== undefined && material.quantityLabel.trim()) {
      payload.quantityLabel = cleanUtf8String(material.quantityLabel, 120);
    }
    if (material.description !== undefined && material.description.trim()) {
      payload.description = cleanUtf8String(material.description, 2000);
    }
    if (extras.mainCover) {
      payload.photoUrl = extras.mainCover;
    }
    if (extras.cleanPhotoUrls.length > 0) {
      payload.photoUrls = extras.cleanPhotoUrls;
    }
    if (extras.cleanCatalogPhotos.length > 0) {
      payload.catalogPhotos = extras.cleanCatalogPhotos;
    }
    if (extras.cleanVariants.length > 0) {
      payload.variants = extras.cleanVariants;
    }
    if (extras.cleanFeatures.length > 0) {
      payload.features = extras.cleanFeatures;
    }
    if (extras.cleanSpecs.length > 0) {
      payload.specifications = extras.cleanSpecs;
    }
    if (material.aiDetectedCategory && material.aiDetectedCategory.trim()) {
      payload.aiDetectedCategory = cleanUtf8String(material.aiDetectedCategory, 120);
    }
    if (extras.cleanConfirmFields.length > 0) {
      payload.fieldsRequiringConfirmation = extras.cleanConfirmFields;
    }
    if (typeof material.deliveryAvailable === 'boolean') {
      payload.deliveryAvailable = material.deliveryAvailable;
    }
    if (typeof material.aiAssisted === 'boolean') {
      payload.aiAssisted = material.aiAssisted;
    }
    if (typeof material.aiPhotoshootUsed === 'boolean') {
      payload.aiPhotoshootUsed = material.aiPhotoshootUsed;
    }
    if (
      material.photoshootStatus === 'none' ||
      material.photoshootStatus === 'studio-enhanced' ||
      material.photoshootStatus === 'ai-generated'
    ) {
      payload.photoshootStatus = material.photoshootStatus;
    }
    if (
      material.bgMode === 'white' ||
      material.bgMode === 'transparent' ||
      material.bgMode === 'original'
    ) {
      payload.bgMode = material.bgMode;
    }
    if (typeof material.confirmedByRetailer === 'boolean') {
      payload.confirmedByRetailer = material.confirmedByRetailer;
    }
    if (extras.cleanKeywords.length > 0) {
      payload.searchKeywords = extras.cleanKeywords;
    }
    return { safeShopId, safeMatId, extras, payload };
  }

  // mode === 'update'
  const payload: Record<string, unknown> = {
    type: safeType,
    subcategory: cleanUtf8String(material.subcategory || '', 160),
    name: safeName,
    company: safeCompany,
    brand: cleanUtf8String(material.brand || '', 160),
    model: cleanUtf8String(material.model || '', 160),
    barcode: cleanUtf8String(material.barcode || '', 64),
    sku: cleanUtf8String(material.sku || '', 64),
    barcodeFormat: cleanUtf8String(material.barcodeFormat || '', 48),
    unit: safeUnit,
    variant: cleanUtf8String(material.variant || '', 240),
    color: cleanUtf8String(material.color || '', 120),
    material: cleanUtf8String(material.material || '', 160),
    size: cleanUtf8String(material.size || '', 160),
    weight: cleanUtf8String(material.weight || '', 120),
    packagingDetails: cleanUtf8String(material.packagingDetails || '', 480),
    additionalInfo: cleanUtf8String(material.additionalInfo || '', 1000),
    productSourceUrl: sanitizeSafeExternalHttpUrl(material.productSourceUrl, 500),
    quantityLabel: cleanUtf8String(material.quantityLabel || '', 120),
    description: cleanUtf8String(material.description || '', 2000),
    mrp:
      material.mrp !== undefined && Number.isFinite(Number(material.mrp))
        ? safeNonNegNum(material.mrp, 0, 10_000_000)
        : 0,
    purchaseRate: safePurchaseRate,
    saleRate: safeSaleRate,
    stock: safeStock,
    gstPercent: safeGstPercent,
    listed: Boolean(material.listed),
    photoUrl: extras.mainCover,
    photoUrls: extras.cleanPhotoUrls,
    catalogPhotos: extras.cleanCatalogPhotos,
    variants: extras.cleanVariants,
    features: extras.cleanFeatures,
    specifications: extras.cleanSpecs,
    fieldsRequiringConfirmation: extras.cleanConfirmFields,
    deliveryAvailable: material.deliveryAvailable !== false,
    confirmedByRetailer: Boolean(material.confirmedByRetailer),
    searchKeywords: extras.cleanKeywords,
    updatedAt: serverTimestamp(),
  };
  if (material.aiDetectedCategory !== undefined) {
    payload.aiDetectedCategory = cleanUtf8String(material.aiDetectedCategory, 120);
  }
  if (typeof material.aiAssisted === 'boolean') {
    payload.aiAssisted = material.aiAssisted;
  }
  if (typeof material.aiPhotoshootUsed === 'boolean') {
    payload.aiPhotoshootUsed = material.aiPhotoshootUsed;
  }
  if (
    material.photoshootStatus === 'none' ||
    material.photoshootStatus === 'studio-enhanced' ||
    material.photoshootStatus === 'ai-generated'
  ) {
    payload.photoshootStatus = material.photoshootStatus;
  }
  if (
    material.bgMode === 'white' ||
    material.bgMode === 'transparent' ||
    material.bgMode === 'original'
  ) {
    payload.bgMode = material.bgMode;
  }
  if (material.basePrice !== undefined && Number.isFinite(Number(material.basePrice))) {
    payload.basePrice = safeNonNegNum(material.basePrice, 0);
  }
  if (material.gstAmount !== undefined && Number.isFinite(Number(material.gstAmount))) {
    payload.gstAmount = safeNonNegNum(material.gstAmount, 0);
  }
  if (material.finalPrice !== undefined && Number.isFinite(Number(material.finalPrice))) {
    payload.finalPrice = safeNonNegNum(material.finalPrice, 0);
  }
  if (material.gstMode === 'exclusive' || material.gstMode === 'inclusive') {
    payload.gstMode = material.gstMode;
  }
  if (typeof material.gstInclusive === 'boolean') {
    payload.gstInclusive = material.gstInclusive;
  }
  if (material.gstClassification !== undefined) {
    payload.gstClassification = cleanUtf8String(material.gstClassification, 200);
  }
  if (material.hsnCode !== undefined) {
    payload.hsnCode = cleanUtf8String(material.hsnCode, 16);
  }
  return { safeShopId, safeMatId, extras, payload };
}

const MATERIAL_RULE_REQUIRED_KEYS = [
  'id',
  'shopId',
  'ownerUid',
  'type',
  'name',
  'company',
  'unit',
  'purchaseRate',
  'saleRate',
  'stock',
  'gstPercent',
  'listed',
  'createdAt',
  'updatedAt',
] as const;

const MATERIAL_RULE_ALLOWED_KEYS = new Set([
  'id',
  'shopId',
  'ownerUid',
  'type',
  'subcategory',
  'name',
  'company',
  'brand',
  'model',
  'barcode',
  'sku',
  'barcodeFormat',
  'unit',
  'variant',
  'color',
  'material',
  'size',
  'weight',
  'packagingDetails',
  'additionalInfo',
  'productSourceUrl',
  'quantityLabel',
  'description',
  'features',
  'specifications',
  'aiDetectedCategory',
  'fieldsRequiringConfirmation',
  'deliveryAvailable',
  'aiAssisted',
  'aiPhotoshootUsed',
  'photoshootStatus',
  'bgMode',
  'confirmedByRetailer',
  'searchKeywords',
  'mrp',
  'purchaseRate',
  'saleRate',
  'basePrice',
  'gstAmount',
  'finalPrice',
  'gstMode',
  'gstInclusive',
  'gstClassification',
  'hsnCode',
  'stock',
  'gstPercent',
  'listed',
  'photoUrl',
  'photoUrls',
  'catalogPhotos',
  'variants',
  'createdAt',
  'updatedAt',
]);

const MATERIAL_RULE_UPDATE_ALLOWED_KEYS = new Set([
  'type',
  'subcategory',
  'name',
  'company',
  'brand',
  'model',
  'barcode',
  'sku',
  'barcodeFormat',
  'unit',
  'variant',
  'color',
  'material',
  'size',
  'weight',
  'packagingDetails',
  'additionalInfo',
  'productSourceUrl',
  'quantityLabel',
  'description',
  'features',
  'specifications',
  'aiDetectedCategory',
  'fieldsRequiringConfirmation',
  'deliveryAvailable',
  'aiAssisted',
  'aiPhotoshootUsed',
  'photoshootStatus',
  'bgMode',
  'confirmedByRetailer',
  'searchKeywords',
  'mrp',
  'purchaseRate',
  'saleRate',
  'basePrice',
  'gstAmount',
  'finalPrice',
  'gstMode',
  'gstInclusive',
  'gstClassification',
  'hsnCode',
  'stock',
  'gstPercent',
  'listed',
  'photoUrl',
  'photoUrls',
  'catalogPhotos',
  'variants',
  'ownerUid',
  'createdAt',
  'updatedAt',
]);

export function validateMaterialPayloadAgainstRules(
  payload: Record<string, unknown>,
  parentShopId: string,
  mode: 'create' | 'update'
): string[] {
  const issues: string[] = [];
  const keys = Object.keys(payload);
  const allowedSet =
    mode === 'create' ? MATERIAL_RULE_ALLOWED_KEYS : MATERIAL_RULE_UPDATE_ALLOWED_KEYS;

  if (mode === 'create') {
    for (const reqKey of MATERIAL_RULE_REQUIRED_KEYS) {
      if (!(reqKey in payload)) issues.push(`missing required key: ${reqKey}`);
    }
    if (!/^[a-zA-Z0-9_\-]{1,128}$/.test(String(payload.id || ''))) {
      issues.push('invalid id');
    }
    if (payload.shopId !== parentShopId) {
      issues.push(`shopId mismatch (${String(payload.shopId)} != ${parentShopId})`);
    }
  }
  for (const k of keys) {
    if (!allowedSet.has(k)) issues.push(`disallowed key: ${k}`);
  }

  const checkStr = (key: string, minBytes: number, maxBytes: number, required = false) => {
    if (!(key in payload)) {
      if (required) issues.push(`missing string: ${key}`);
      return;
    }
    const v = payload[key];
    if (typeof v !== 'string') {
      issues.push(`${key} is not a string`);
      return;
    }
    const bytes = getUtf8ByteLength(v);
    if (bytes < minBytes || bytes > maxBytes) {
      issues.push(`${key} byte length ${bytes} out of [${minBytes}, ${maxBytes}]`);
    }
  };

  checkStr('type', 1, 120, true);
  checkStr('name', 2, 240, true);
  checkStr('company', 0, 160, true);
  checkStr('unit', 1, 48, true);
  checkStr('subcategory', 0, 160);
  checkStr('brand', 0, 160);
  checkStr('model', 0, 160);
  checkStr('barcode', 0, 64);
  checkStr('sku', 0, 64);
  checkStr('barcodeFormat', 0, 48);
  checkStr('variant', 0, 240);
  checkStr('color', 0, 120);
  checkStr('material', 0, 160);
  checkStr('size', 0, 160);
  checkStr('weight', 0, 120);
  checkStr('packagingDetails', 0, 480);
  checkStr('additionalInfo', 0, 1000);
  checkStr('productSourceUrl', 0, 500);
  checkStr('quantityLabel', 0, 120);
  checkStr('description', 0, 2000);
  checkStr('aiDetectedCategory', 0, 120);
  checkStr('gstClassification', 0, 200);
  checkStr('hsnCode', 0, 16);
  checkStr('photoUrl', 0, 65000);

  const checkNum = (key: string, minVal: number, maxVal?: number, required = false) => {
    if (!(key in payload)) {
      if (required) issues.push(`missing number: ${key}`);
      return;
    }
    const v = payload[key];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < minVal || (maxVal !== undefined && v > maxVal)) {
      issues.push(`${key} invalid number: ${String(v)}`);
    }
  };

  checkNum('purchaseRate', 0, undefined, true);
  checkNum('saleRate', 0, undefined, true);
  checkNum('stock', 0, undefined, true);
  checkNum('gstPercent', 0, 28, true);
  checkNum('mrp', 0, 10000000);
  checkNum('basePrice', 0);
  checkNum('gstAmount', 0);
  checkNum('finalPrice', 0);

  if (typeof payload.listed !== 'boolean') issues.push('listed must be boolean');
  if ('photoshootStatus' in payload && !['none', 'studio-enhanced', 'ai-generated'].includes(String(payload.photoshootStatus))) {
    issues.push(`invalid photoshootStatus: ${String(payload.photoshootStatus)}`);
  }
  if ('bgMode' in payload && !['white', 'transparent', 'original'].includes(String(payload.bgMode))) {
    issues.push(`invalid bgMode: ${String(payload.bgMode)}`);
  }
  if ('gstMode' in payload && !['exclusive', 'inclusive'].includes(String(payload.gstMode))) {
    issues.push(`invalid gstMode: ${String(payload.gstMode)}`);
  }

  return issues;
}

async function verifyAuthorizedShopOwnerForMaterialWrite(
  safeShopId: string,
  currentUid: string
): Promise<{ shopOwnerUid: string; isAdmin: boolean }> {
  const shopRef = doc(db, 'shops', safeShopId);
  let shopSnap;
  try {
    shopSnap = await executeFirestoreWithRetry(
      async () => {
        try {
          return await getDocFromServer(shopRef);
        } catch (serverErr) {
          if (isFirestorePermissionDeniedError(serverErr)) {
            throw serverErr;
          }
          return await getDoc(shopRef);
        }
      },
      {
        operationKey: `verifyShopOwner:${safeShopId}:${currentUid}`,
        requireAuth: true,
        maxRetries: 3,
        timeoutMs: 12000,
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `shops/${safeShopId}`);
  }
  if (!shopSnap.exists()) {
    throw new Error(
      `Shop "${safeShopId}" does not exist in Firestore. Please complete shop registration first.`
    );
  }
  const shopOwnerUid = String(shopSnap.data()?.ownerUid || '').trim();
  let isAdmin = isCurrentUserBootstrappedAdmin();
  if (!isAdmin && shopOwnerUid !== currentUid) {
    try {
      const adminSnap = await getDoc(doc(db, 'admins', currentUid));
      isAdmin = adminSnap.exists();
    } catch {
      isAdmin = false;
    }
  }
  if (!isAdmin && (!shopOwnerUid || shopOwnerUid !== currentUid)) {
    throw new Error(
      `permission-denied: Only the owner of shop "${safeShopId}" (ownerUid=${shopOwnerUid || 'missing'}) can add or edit materials in this shop (signed in as ${currentUid}).`
    );
  }
  return { shopOwnerUid, isAdmin };
}

function isFirestorePermissionDeniedError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const lower = `${code} ${msg}`.toLowerCase();
  return (
    code === 'permission-denied' ||
    lower.includes('permission-denied') ||
    lower.includes('missing or insufficient permissions')
  );
}

export async function addShopMaterial(material: MaterialItem) {
  const safeShopId = cleanId(material.shopId);
  const safeMatId = cleanId(material.id);
  const path = `shops/${safeShopId}/materials/${safeMatId}`;

  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.isAnonymous) {
    handleFirestoreError(
      new Error('Authentication required before adding shop products.'),
      OperationType.CREATE,
      path
    );
  }

  const { shopOwnerUid, isAdmin } = await verifyAuthorizedShopOwnerForMaterialWrite(
    safeShopId,
    currentUser.uid
  );
  const resolvedOwnerUid = isAdmin
    ? cleanId(shopOwnerUid || material.ownerUid || currentUser.uid)
    : currentUser.uid;

  let debugPayloadSummary: Record<string, unknown> | undefined;
  try {
    const matRef = doc(db, 'shops', safeShopId, 'materials', safeMatId);
    const { extras, payload } = buildMaterialWritePayload(
      { ...material, id: safeMatId, shopId: safeShopId, ownerUid: resolvedOwnerUid },
      'create',
      resolvedOwnerUid
    );
    const ruleIssues = validateMaterialPayloadAgainstRules(payload, safeShopId, 'create');
    if (ruleIssues.length > 0) {
      throw new Error(`Invalid material payload (${ruleIssues.join('; ')})`);
    }
    debugPayloadSummary = {
      shopOwnerUid,
      resolvedOwnerUid,
      isAdmin,
      keys: Object.keys(payload),
      nameBytes: getUtf8ByteLength(String(payload.name || '')),
      typeBytes: getUtf8ByteLength(String(payload.type || '')),
      unitBytes: getUtf8ByteLength(String(payload.unit || '')),
      photoCount: extras.cleanPhotoUrls.length,
      catalogPhotoCount: extras.cleanCatalogPhotos.length,
      variantCount: extras.cleanVariants.length,
    };

    let hasAttemptedWrite = false;
    const switchToIdempotentUpdateIfExists = async (): Promise<boolean> => {
      const existingSnap = await getDocFromServer(matRef).catch(() => null);
      if (!existingSnap?.exists()) return false;
      const existingData = existingSnap.data() || {};
      const existingOwnerUid = String(existingData.ownerUid || '').trim() || resolvedOwnerUid;
      const { payload: updatePayload } = buildMaterialWritePayload(
        { ...material, id: safeMatId, shopId: safeShopId, ownerUid: existingOwnerUid },
        'update',
        existingOwnerUid
      );
      if (!existingData.ownerUid) updatePayload.ownerUid = existingOwnerUid;
      updatePayload.createdAt = existingData.createdAt || serverTimestamp();
      await updateDoc(matRef, updatePayload);
      return true;
    };

    await executeFirestoreWithRetry(
      async () => {
        if (hasAttemptedWrite) {
          if (await switchToIdempotentUpdateIfExists()) {
            return;
          }
        }
        hasAttemptedWrite = true;
        try {
          await setDoc(matRef, payload);
        } catch (writeErr) {
          if (isFirestorePermissionDeniedError(writeErr)) {
            // If a document with this stable draft ID already exists on server, setDoc hits
            // allow update and fails createdAt immutability — switch cleanly to updateDoc.
            if (await switchToIdempotentUpdateIfExists()) {
              return;
            }
            // Force-refresh Firebase ID token once in case stale emailVerified / custom claims caused rejection
            try {
              await currentUser.getIdToken(true);
            } catch {
              // Ignore token refresh failure; retry/rethrow original error below
            }
            await setDoc(matRef, payload);
          } else {
            throw writeErr;
          }
        }
      },
      {
        operationKey: `addMaterial:${safeShopId}:${safeMatId}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 22000,
        confirmTimeoutMs: 26000,
        verifyServerWritten: async () => {
          const snap = await getDocFromServer(matRef);
          return snap.exists();
        },
      }
    );

    patchShopMaterialsCache(safeShopId, (prev) => [
      {
        ...material,
        id: safeMatId,
        shopId: safeShopId,
        ownerUid: resolvedOwnerUid,
        photoUrls: extras.cleanPhotoUrls.length > 0 ? extras.cleanPhotoUrls : material.photoUrls,
        catalogPhotos:
          extras.cleanCatalogPhotos.length > 0 ? extras.cleanCatalogPhotos : material.catalogPhotos,
        variants: extras.cleanVariants.length > 0 ? extras.cleanVariants : material.variants,
      },
      ...prev.filter((item) => item.id !== safeMatId),
    ]);
  } catch (err) {
    if (isFirestorePermissionDeniedError(err) && debugPayloadSummary) {
      console.warn('[OPM Material Create Permission Diagnostic]', {
        path,
        ...debugPayloadSummary,
      });
    }
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateShopMaterial(material: MaterialItem) {
  const safeShopId = cleanId(material.shopId);
  const safeMatId = cleanId(material.id);
  const path = `shops/${safeShopId}/materials/${safeMatId}`;

  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.isAnonymous) {
    handleFirestoreError(
      new Error('Authentication required before updating shop products.'),
      OperationType.UPDATE,
      path
    );
  }

  const { shopOwnerUid, isAdmin } = await verifyAuthorizedShopOwnerForMaterialWrite(
    safeShopId,
    currentUser.uid
  );

  const matRef = doc(db, 'shops', safeShopId, 'materials', safeMatId);
  let existingSnap;
  try {
    existingSnap = await executeFirestoreWithRetry(
      () => getDoc(matRef),
      {
        operationKey: `getMaterialForUpdate:${safeShopId}:${safeMatId}`,
        requireAuth: true,
        maxRetries: 3,
        timeoutMs: 12000,
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  if (!existingSnap.exists()) {
    await addShopMaterial({
      ...material,
      id: safeMatId,
      shopId: safeShopId,
      ownerUid: isAdmin ? shopOwnerUid || currentUser.uid : currentUser.uid,
    });
    return;
  }

  try {
    const existingData = existingSnap.data() || {};
    const beforeUpdatedAtMicros = getFirestoreTimestampMicros(existingData.updatedAt);
    const existingOwnerUid = String(existingData.ownerUid || '').trim();
    const effectiveOwnerUid =
      existingOwnerUid || (isAdmin ? shopOwnerUid || currentUser.uid : currentUser.uid);

    const { extras, payload } = buildMaterialWritePayload(
      { ...material, id: safeMatId, shopId: safeShopId, ownerUid: effectiveOwnerUid },
      'update',
      effectiveOwnerUid
    );

    if (!existingOwnerUid) {
      payload.ownerUid = effectiveOwnerUid;
    }
    if (!existingData.createdAt) {
      payload.createdAt = serverTimestamp();
    } else {
      payload.createdAt = existingData.createdAt;
    }
    const updateRuleIssues = validateMaterialPayloadAgainstRules(payload, safeShopId, 'update');
    if (updateRuleIssues.length > 0) {
      throw new Error(`Invalid material update payload (${updateRuleIssues.join('; ')})`);
    }

    await executeFirestoreWithRetry(
      async () => {
        try {
          await updateDoc(matRef, payload);
        } catch (writeErr) {
          if (isFirestorePermissionDeniedError(writeErr)) {
            try {
              await currentUser.getIdToken(true);
            } catch {
              // Ignore token refresh failure; retry/rethrow original error below
            }
            await updateDoc(matRef, payload);
          } else {
            throw writeErr;
          }
        }
      },
      {
        operationKey: `updateMaterial:${safeShopId}:${safeMatId}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 22000,
        confirmTimeoutMs: 26000,
        verifyServerWritten: async () => {
          const snap = await getDocFromServer(matRef);
          if (!snap.exists()) return false;
          if (beforeUpdatedAtMicros === 0) return true;
          return getFirestoreTimestampMicros(snap.data()?.updatedAt) > beforeUpdatedAtMicros;
        },
      }
    );

    patchShopMaterialsCache(safeShopId, (prev) => [
      {
        ...material,
        id: safeMatId,
        shopId: safeShopId,
        ownerUid: effectiveOwnerUid,
        photoUrls: extras.cleanPhotoUrls.length > 0 ? extras.cleanPhotoUrls : material.photoUrls,
        catalogPhotos:
          extras.cleanCatalogPhotos.length > 0 ? extras.cleanCatalogPhotos : material.catalogPhotos,
        variants: extras.cleanVariants,
      },
      ...prev.filter((item) => item.id !== safeMatId),
    ]);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

function extractMaterialPhotoArray(data: Record<string, unknown>): string[] | undefined {
  const candidates = [data.photoUrls, data.images, data.photos, data.imageUrls];
  const collected: string[] = [];
  const seen = new Set<string>();

  const appendUrl = (raw: unknown) => {
    const clean = sanitizeProductPhotoUrl(raw);
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    collected.push(clean);
  };

  for (const cand of candidates) {
    if (Array.isArray(cand)) {
      for (const entry of cand) {
        appendUrl(entry);
        if (collected.length >= 12) break;
      }
    } else if (cand && typeof cand === 'object') {
      const numericKeys = Object.keys(cand as Record<string, unknown>).sort(
        (a, b) => Number(a) - Number(b)
      );
      for (const key of numericKeys) {
        appendUrl((cand as Record<string, unknown>)[key]);
        if (collected.length >= 12) break;
      }
    }
    if (collected.length >= 12) break;
  }

  return collected.length > 0 ? collected : undefined;
}

function mapMaterialDoc(
  shopId: string,
  d: { id: string; data: () => Record<string, unknown> }
): MaterialItem {
  const data = d.data();
  const photoUrls = extractMaterialPhotoArray(data);
  const features = Array.isArray(data.features)
    ? data.features.filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
    : undefined;
  const specifications = Array.isArray(data.specifications)
    ? data.specifications
        .filter(
          (s): s is Record<string, unknown> =>
            Boolean(s) && typeof s === 'object' && 'label' in s && 'value' in s
        )
        .map((s) => ({
          label: String(s.label || ''),
          value: String(s.value || ''),
          confirmed: s.confirmed !== false,
        }))
        .filter((s) => s.label && s.value)
    : undefined;
  const fieldsRequiringConfirmation = Array.isArray(data.fieldsRequiringConfirmation)
    ? data.fieldsRequiringConfirmation.filter(
        (f): f is string => typeof f === 'string' && f.trim().length > 0
      )
    : undefined;
  const searchKeywords = Array.isArray(data.searchKeywords)
    ? data.searchKeywords.filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
    : undefined;

  const catalogPhotos = Array.isArray(data.catalogPhotos)
    ? data.catalogPhotos
        .filter(
          (cp): cp is Record<string, unknown> =>
            Boolean(cp) && typeof cp === 'object' && typeof cp.url === 'string'
        )
        .map((cp, idx) => ({
          id: String(cp.id || `cp-${idx + 1}`),
          angleKey: String(cp.angleKey || 'studio-front'),
          label: String(cp.label || `View ${idx + 1}`),
          url: sanitizeProductPhotoUrl(cp.url),
          thumbUrl: sanitizeProductPhotoUrl(cp.thumbUrl) || undefined,
          approved: cp.approved !== false,
          sourceType:
            cp.sourceType === 'ai-studio' ||
            cp.sourceType === 'studio-enhanced' ||
            cp.sourceType === 'original-upload'
              ? (cp.sourceType as 'ai-studio' | 'studio-enhanced' | 'original-upload')
              : undefined,
        }))
        .filter((cp) => Boolean(cp.url))
    : undefined;

  const variants = Array.isArray(data.variants)
    ? data.variants
        .filter(
          (v): v is Record<string, unknown> =>
            Boolean(v) && typeof v === 'object' && typeof v.label === 'string'
        )
        .map((v, idx) => {
          const vPhotoUrls = Array.isArray(v.photoUrls)
            ? v.photoUrls.map((u) => sanitizeProductPhotoUrl(u)).filter(Boolean)
            : undefined;
          return {
            id: String(v.id || `var-${idx + 1}`),
            sku: v.sku ? String(v.sku) : undefined,
            label: String(v.label),
            color: v.color ? String(v.color) : undefined,
            size: v.size ? String(v.size) : undefined,
            ram: v.ram ? String(v.ram) : undefined,
            storage: v.storage ? String(v.storage) : undefined,
            material: v.material ? String(v.material) : undefined,
            weight: v.weight ? String(v.weight) : undefined,
            purchaseRate: v.purchaseRate !== undefined ? Number(v.purchaseRate) : undefined,
            saleRate: Number(v.saleRate || 0),
            basePrice: Number(v.basePrice ?? v.saleRate ?? 0),
            gstAmount: Number(v.gstAmount || 0),
            finalPrice: Number(v.finalPrice ?? v.saleRate ?? 0),
            stock: Number(v.stock || 0),
            photoUrl: sanitizeProductPhotoUrl(v.photoUrl) || undefined,
            photoUrls: vPhotoUrls && vPhotoUrls.length > 0 ? vPhotoUrls : undefined,
          };
        })
    : undefined;

  return {
    id: String(data.id || d.id),
    shopId: String(data.shopId || shopId),
    ownerUid: String(data.ownerUid || ''),
    type: String(data.type || 'General'),
    subcategory: data.subcategory ? String(data.subcategory) : undefined,
    name: String(data.name || ''),
    company: String(data.company || ''),
    brand: data.brand ? String(data.brand) : undefined,
    model: data.model ? String(data.model) : undefined,
    barcode: data.barcode ? String(data.barcode) : undefined,
    sku: data.sku ? String(data.sku) : undefined,
    barcodeFormat: data.barcodeFormat ? String(data.barcodeFormat) : undefined,
    unit: String(data.unit || 'Piece'),
    variant: data.variant ? String(data.variant) : undefined,
    color: data.color ? String(data.color) : undefined,
    material: data.material ? String(data.material) : undefined,
    size: data.size ? String(data.size) : undefined,
    weight: data.weight ? String(data.weight) : undefined,
    packagingDetails: data.packagingDetails ? String(data.packagingDetails) : undefined,
    additionalInfo: data.additionalInfo ? String(data.additionalInfo) : undefined,
    productSourceUrl: sanitizeSafeExternalHttpUrl(data.productSourceUrl, 500) || undefined,
    quantityLabel: data.quantityLabel ? String(data.quantityLabel) : undefined,
    description: data.description ? String(data.description) : undefined,
    features,
    specifications,
    aiDetectedCategory: data.aiDetectedCategory ? String(data.aiDetectedCategory) : undefined,
    fieldsRequiringConfirmation,
    deliveryAvailable:
      data.deliveryAvailable !== undefined ? Boolean(data.deliveryAvailable) : undefined,
    aiAssisted: data.aiAssisted !== undefined ? Boolean(data.aiAssisted) : undefined,
    aiPhotoshootUsed:
      data.aiPhotoshootUsed !== undefined ? Boolean(data.aiPhotoshootUsed) : undefined,
    photoshootStatus:
      data.photoshootStatus === 'none' ||
      data.photoshootStatus === 'studio-enhanced' ||
      data.photoshootStatus === 'ai-generated'
        ? data.photoshootStatus
        : undefined,
    bgMode:
      data.bgMode === 'white' || data.bgMode === 'transparent' || data.bgMode === 'original'
        ? data.bgMode
        : undefined,
    confirmedByRetailer:
      data.confirmedByRetailer !== undefined ? Boolean(data.confirmedByRetailer) : undefined,
    searchKeywords,
    mrp: data.mrp !== undefined && Number(data.mrp) > 0 ? Number(data.mrp) : undefined,
    purchaseRate: Number(data.purchaseRate || 0),
    saleRate: Number(data.saleRate || 0),
    basePrice: data.basePrice !== undefined ? Number(data.basePrice) : undefined,
    gstAmount: data.gstAmount !== undefined ? Number(data.gstAmount) : undefined,
    finalPrice: data.finalPrice !== undefined ? Number(data.finalPrice) : undefined,
    gstMode:
      data.gstMode === 'inclusive' || data.gstMode === 'exclusive'
        ? data.gstMode
        : undefined,
    gstInclusive: data.gstInclusive !== undefined ? Boolean(data.gstInclusive) : undefined,
    gstClassification: data.gstClassification ? String(data.gstClassification) : undefined,
    hsnCode: data.hsnCode ? String(data.hsnCode) : undefined,
    stock: Number(data.stock || 0),
    gstPercent: Number(data.gstPercent || 0),
    listed: Boolean(data.listed),
    photoUrl: data.photoUrl ? String(data.photoUrl) : undefined,
    photoUrls,
    catalogPhotos: catalogPhotos && catalogPhotos.length > 0 ? catalogPhotos : undefined,
    variants: variants && variants.length > 0 ? variants : undefined,
  };
}

export interface MaterialsPageResult {
  items: MaterialItem[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}

export async function fetchShopMaterialsPage(params: {
  shopId: string;
  ownerUid?: string | null;
  isCurrentOwner?: boolean;
  pageSize?: number;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
}): Promise<MaterialsPageResult> {
  const safeShopId = cleanId(params.shopId);
  const path = `shops/${safeShopId}/materials`;
  const pageSize = Math.max(1, Math.floor(params.pageSize ?? 120));
  const colRef = collection(db, 'shops', safeShopId, 'materials');
  try {
    const useOwnerFilter = Boolean(params.isCurrentOwner && params.ownerUid);
    const constraints = [
      ...(useOwnerFilter
        ? [where('ownerUid', '==', params.ownerUid!)]
        : [where('listed', '==', true)]),
      ...(params.cursor ? [startAfter(params.cursor)] : []),
      limit(pageSize + 1),
    ];
    const q = query(colRef, ...constraints);
    const snap = await executeFirestoreWithRetry(
      () => getDocs(q),
      { maxRetries: 3, timeoutMs: 14000 }
    );
    const hasMore = snap.docs.length > pageSize;
    const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    return {
      items: pageDocs.map((d) => mapMaterialDoc(safeShopId, d)),
      lastDoc: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
      hasMore,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchShopMaterials(
  shopId: string,
  options?: { forceRefresh?: boolean; maxItems?: number }
): Promise<MaterialItem[]> {
  const safeShopId = cleanId(shopId);
  const path = `shops/${safeShopId}/materials`;
  const now = Date.now();
  const targetMax =
    typeof options?.maxItems === 'number' && options.maxItems > 0
      ? Math.floor(options.maxItems)
      : Number.POSITIVE_INFINITY;

  if (!options?.forceRefresh && !Number.isFinite(targetMax)) {
    const cached = materialsCache.get(safeShopId);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }
    const pending = materialsInFlight.get(safeShopId);
    if (pending) return pending;
  }

  const req = (async (): Promise<MaterialItem[]> => {
    try {
      const colRef = collection(db, 'shops', safeShopId, 'materials');
      const collected: MaterialItem[] = [];
      let cursor: QueryDocumentSnapshot<DocumentData> | null = null;
      const BATCH_PAGE_SIZE = 250;

      while (collected.length < targetMax) {
        const remaining = Number.isFinite(targetMax)
          ? Math.max(1, Math.min(BATCH_PAGE_SIZE, targetMax - collected.length))
          : BATCH_PAGE_SIZE;
        const q: Query<DocumentData> = cursor
          ? query(colRef, where('listed', '==', true), startAfter(cursor), limit(remaining + 1))
          : query(colRef, where('listed', '==', true), limit(remaining + 1));
        const snap: QuerySnapshot<DocumentData> = await executeFirestoreWithRetry(
          () => getDocs(q),
          { maxRetries: 3, timeoutMs: 14000 }
        );
        const hasMore = snap.docs.length > remaining;
        const pageDocs = hasMore ? snap.docs.slice(0, remaining) : snap.docs;
        for (const d of pageDocs) {
          collected.push(mapMaterialDoc(safeShopId, d));
        }
        if (!hasMore || pageDocs.length === 0) break;
        cursor = pageDocs[pageDocs.length - 1];
      }

      materialsCache.set(safeShopId, {
        value: collected,
        expiresAt: Date.now() + MATERIALS_CACHE_TTL_MS,
      });
      return collected;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path);
    } finally {
      materialsInFlight.delete(safeShopId);
    }
  })();

  materialsInFlight.set(safeShopId, req);
  return req;
}

export async function hydrateShopMaterialsBatch(
  shopIds: string[],
  options?: { forceRefresh?: boolean; maxItems?: number }
): Promise<Map<string, MaterialItem[]>> {
  const uniqueIds = Array.from(new Set(shopIds.filter(Boolean)));
  const result = new Map<string, MaterialItem[]>();
  const BATCH_SIZE = 6;

  for (let i = 0; i < uniqueIds.length; i += BATCH_SIZE) {
    const chunk = uniqueIds.slice(i, i + BATCH_SIZE);
    await Promise.all(
      chunk.map(async (id) => {
        try {
          const items = await fetchShopMaterials(id, options);
          result.set(id, items);
        } catch {
          // Keep discovery non-blocking if one shop inventory read fails
        }
      })
    );
  }
  return result;
}

export function subscribeToShopMaterials(
  shopId: string,
  ownerUid: string | null,
  isCurrentOwner: boolean,
  onData: (items: MaterialItem[]) => void,
  pageSize = 120,
  onPageMeta?: (meta: {
    hasMore: boolean;
    lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  }) => void
): Unsubscribe {
  const safeShopId = cleanId(shopId);
  const path = `shops/${safeShopId}/materials`;
  const colRef = collection(db, 'shops', safeShopId, 'materials');
  const safePageSize = Math.max(1, Math.floor(pageSize));
  const q =
    isCurrentOwner && ownerUid
      ? query(colRef, where('ownerUid', '==', ownerUid), limit(safePageSize + 1))
      : query(colRef, where('listed', '==', true), limit(safePageSize + 1));

  return subscribeResilientSnapshot(
    q,
    (snap) => {
      const hasMore = snap.docs.length > safePageSize;
      const pageDocs = hasMore ? snap.docs.slice(0, safePageSize) : snap.docs;
      const mapped = pageDocs.map((d) => mapMaterialDoc(safeShopId, d));
      materialsCache.set(safeShopId, {
        value: mapped,
        expiresAt: Date.now() + MATERIALS_CACHE_TTL_MS,
      });
      onPageMeta?.({
        hasMore,
        lastDoc: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
      });
      onData(mapped);
    },
    (err) => {
      console.error(`Firestore materials listener warning (${path}):`, err);
    }
  );
}

function mapShopDoc(d: { id: string; data: () => Record<string, unknown> }): Shop {
  const data = d.data();
  return {
    id: String(data.id || d.id),
    ownerUid: String(data.ownerUid || ''),
    name: String(data.name || ''),
    handle: String(data.handle || ''),
    ownerName: String(data.ownerName || ''),
    shopType: data.shopType ? String(data.shopType) : undefined,
    ownerPhoto: data.ownerPhoto ? String(data.ownerPhoto) : undefined,
    shopPhoto: data.shopPhoto ? String(data.shopPhoto) : undefined,
    bio: data.bio ? String(data.bio) : undefined,
    verified: Boolean(data.verified),
    kycStatus:
      (data.kycStatus as Shop['kycStatus']) ||
      (data.verified ? 'verified' : 'pending'),
    accountStatus:
      (data.accountStatus as Shop['accountStatus']) || 'active',
    adminNote: data.adminNote ? String(data.adminNote) : undefined,
    rating: Number(data.rating ?? 0),
    reviewCount: Number(data.reviewCount || 0),
    distanceKm: 0,
    lat: Number(data.lat || 0),
    lng: Number(data.lng || 0),
    address: String(data.address || ''),
    villageLocality: data.villageLocality ? String(data.villageLocality) : undefined,
    town: data.town ? String(data.town) : undefined,
    city: String(data.city || ''),
    tehsil: data.tehsil ? String(data.tehsil) : undefined,
    district: data.district ? String(data.district) : undefined,
    state: String(data.state || ''),
    pincode: String(data.pincode || ''),
    country: data.country ? String(data.country) : 'India',
    locationSource: data.locationSource
      ? (data.locationSource as Shop['locationSource'])
      : undefined,
    gstNumber: String(data.gstNumber || ''),
    panNumber: data.panNumber ? String(data.panNumber) : undefined,
    upiId: data.upiId ? String(data.upiId) : undefined,
    contact: String(data.contact || ''),
    inStock: data.inStock === undefined ? true : Boolean(data.inStock),
    coverageAreaKm: Number(data.coverageAreaKm || 15),
    deliveryBaseFee: Number(data.deliveryBaseFee || data.fare5Km || 50),
    deliveryBaseKm: Number(data.deliveryBaseKm || 5),
    deliveryExtraPerKm: Number(data.deliveryExtraPerKm || 10),
    fare5Km: Number(data.fare5Km || 50),
    fare10Km: Number(data.fare10Km || 100),
    fare15Km: Number(data.fare15Km || 150),
    rentalEnabled: Boolean(data.rentalEnabled),
    minCharge: data.minCharge !== undefined ? Number(data.minCharge) : undefined,
    maxCharge: data.maxCharge !== undefined ? Number(data.maxCharge) : undefined,
    loadingChargeEnabled: Boolean(data.loadingChargeEnabled),
    loadingCharge: data.loadingCharge !== undefined ? Number(data.loadingCharge) : undefined,
    unloadingChargeEnabled: Boolean(data.unloadingChargeEnabled),
    unloadingCharge: data.unloadingCharge !== undefined ? Number(data.unloadingCharge) : undefined,
    returnChargeEnabled: Boolean(data.returnChargeEnabled),
    returnCharge: data.returnCharge !== undefined ? Number(data.returnCharge) : undefined,
    mapCoords: { x: 50, y: 50 },
    materials: [],
  };
}

export async function getShopByOwnerUid(ownerUid: string): Promise<Shop | null> {
  const safeUid = cleanId(ownerUid);
  if (!safeUid) return null;
  const path = 'shops';
  try {
    const q = query(collection(db, 'shops'), where('ownerUid', '==', safeUid));
    const snap = await executeFirestoreWithRetry(
      () => getDocs(q),
      {
        operationKey: `getShopByOwnerUid:${safeUid}`,
        maxRetries: 3,
        timeoutMs: 14000,
      }
    );
    if (snap.empty) return null;
    const mapped = mapShopDoc(snap.docs[0]);
    const cachedMats = materialsCache.get(cleanId(mapped.id));
    return cachedMats ? { ...mapped, materials: cachedMats.value } : mapped;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function getShopById(
  shopId: string
): Promise<{ shop: Shop | null; accessDenied?: boolean }> {
  const safeShopId = cleanId(shopId);
  if (!safeShopId) return { shop: null };
  const path = `shops/${safeShopId}`;
  try {
    const snap = await executeFirestoreWithRetry(
      () => getDoc(doc(db, 'shops', safeShopId)),
      {
        operationKey: `getShopById:${safeShopId}`,
        maxRetries: 2,
        timeoutMs: 12000,
      }
    );
    if (!snap.exists()) return { shop: null };
    const mapped = mapShopDoc(snap);
    const cachedMats = materialsCache.get(safeShopId);
    return {
      shop: cachedMats ? { ...mapped, materials: cachedMats.value } : mapped,
    };
  } catch (err) {
    const code = extractFirestoreErrorCode(err);
    if (code === 'permission-denied') {
      console.warn('[OPM Shared Shop Read Denied]', { shopId: safeShopId, path });
      return { shop: null, accessDenied: true };
    }
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function getShopMaterialById(
  shopId: string,
  materialId: string
): Promise<MaterialItem | null> {
  const safeShopId = cleanId(shopId);
  const safeMatId = cleanId(materialId);
  if (!safeShopId || !safeMatId) return null;
  const path = `shops/${safeShopId}/materials/${safeMatId}`;
  try {
    const snap = await executeFirestoreWithRetry(
      () => getDoc(doc(db, 'shops', safeShopId, 'materials', safeMatId)),
      {
        operationKey: `getShopMaterialById:${safeShopId}:${safeMatId}`,
        maxRetries: 2,
        timeoutMs: 12000,
      }
    );
    if (!snap.exists()) return null;
    return mapMaterialDoc(safeShopId, snap);
  } catch (err) {
    const code = extractFirestoreErrorCode(err);
    if (code === 'permission-denied') {
      return null;
    }
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export function subscribeToVerifiedShops(
  uid: string,
  isAdmin: boolean,
  onShops: (shops: Shop[]) => void,
  onStatus?: (status: { loading: boolean; error: string | null }) => void,
  geoCenter?: { lat: number; lng: number } | null
): Unsubscribe {
  const path = 'shops';
  const baseCol = collection(db, 'shops');
  const shopsPerf = startPerfTrace('opm_shops_first_paint');

  const hasGeoBounds = Boolean(
    !isAdmin &&
      !geoIndexUnavailable &&
      geoCenter &&
      Number.isFinite(geoCenter.lat) &&
      Number.isFinite(geoCenter.lng) &&
      (Math.abs(geoCenter.lat) > 0.0005 || Math.abs(geoCenter.lng) > 0.0005)
  );
  // 0.16 deg latitude ≈ 17.8 KM envelope (safely covers <=15 KM road distance without excluding border shops)
  const buildRegisteredQuery = (useGeo: boolean) => {
    if (isAdmin) return query(baseCol, limit(500));
    if (useGeo && geoCenter) {
      return query(
        baseCol,
        where('kycStatus', '==', 'verified'),
        where('lat', '>=', Number((geoCenter.lat - 0.16).toFixed(4))),
        where('lat', '<=', Number((geoCenter.lat + 0.16).toFixed(4))),
        limit(100)
      );
    }
    return query(baseCol, where('kycStatus', '==', 'verified'), limit(150));
  };

  const qOwned = isAdmin ? null : query(baseCol, where('ownerUid', '==', uid), limit(5));
  const qVerifiedFlag = isAdmin ? null : query(baseCol, where('verified', '==', true), limit(150));

  let registeredDocs: Shop[] = [];
  let legacyVerifiedDocs: Shop[] = [];
  let ownedDocs: Shop[] = [];
  let registeredSnapshotReady = false;
  let lastError: string | null = null;
  let emitTimer: number | null = null;
  let loadingFailsafeTimer: number | null = null;
  let perfStopped = false;
  let unsub1: Unsubscribe = () => {};
  let disposed = false;

  const clearLoadingFailsafe = () => {
    if (loadingFailsafeTimer !== null) {
      window.clearTimeout(loadingFailsafeTimer);
      loadingFailsafeTimer = null;
    }
  };

  // Instant 0ms paint from compact localStorage cache + any cached materials snapshots
  const warmShops = readCachedVerifiedShops();
  if (warmShops.length > 0 && !isAdmin) {
    const hydratedWarm = warmShops.map((s) => {
      const cached = materialsCache.get(cleanId(s.id));
      return cached ? { ...s, materials: cached.value } : s;
    });
    onShops(hydratedWarm);
    onStatus?.({ loading: false, error: null });
  } else {
    onStatus?.({ loading: true, error: null });
    loadingFailsafeTimer = window.setTimeout(() => {
      if (!disposed && !registeredSnapshotReady) {
        onStatus?.({
          loading: false,
          error: 'Network slow — unable to load shops yet. Check connection and try again.',
        });
      }
    }, 8500);
  }

  const runEmitMerged = () => {
    clearLoadingFailsafe();
    const mergedMap = new Map<string, Shop>();
    for (const s of [...legacyVerifiedDocs, ...registeredDocs, ...ownedDocs]) {
      mergedMap.set(s.id, s);
    }
    const mergedList = Array.from(mergedMap.values());
    const instantList = mergedList.map((s) => {
      const cached = materialsCache.get(cleanId(s.id));
      return cached ? { ...s, materials: cached.value } : s;
    });

    if (!isAdmin && registeredSnapshotReady) {
      writeCachedVerifiedShops([...legacyVerifiedDocs, ...registeredDocs]);
    }

    onShops(instantList);
    onStatus?.({ loading: false, error: lastError });
    if (!perfStopped) {
      perfStopped = true;
      shopsPerf.stop(instantList.length);
    }
  };

  const scheduleEmit = () => {
    if (emitTimer !== null) {
      window.clearTimeout(emitTimer);
    }
    emitTimer = window.setTimeout(() => {
      emitTimer = null;
      runEmitMerged();
    }, 15);
  };

  const attachRegisteredListener = (useGeo: boolean) => {
    if (disposed) return;
    unsub1();
    unsub1 = subscribeResilientSnapshot(
      buildRegisteredQuery(useGeo),
      (snap) => {
        lastError = null;
        registeredSnapshotReady = true;
        clearLoadingFailsafe();
        registeredDocs = snap.docs.map((d) => mapShopDoc(d));
        scheduleEmit();
      },
      (err) => {
        const rawMsg = err instanceof Error ? err.message : String(err);
        const code = (err as { code?: string })?.code || '';
        if (useGeo && (code === 'failed-precondition' || rawMsg.toLowerCase().includes('index'))) {
          geoIndexUnavailable = true;
          attachRegisteredListener(false);
          return;
        }
        clearLoadingFailsafe();
        console.error(`Firestore shop list warning (${path}):`, err);
        lastError = isAdmin
          ? `Admin shops sync error: ${formatFirestorePermissionError(err)}`
          : 'Unable to load nearby shops right now. Please check your connection and try again.';
        onStatus?.({ loading: false, error: lastError });
      },
      {
        onRecovered: () => {
          lastError = null;
          onStatus?.({ loading: false, error: null });
        },
      }
    );
  };

  attachRegisteredListener(hasGeoBounds);

  let unsub2: Unsubscribe = () => {};
  if (qOwned) {
    unsub2 = subscribeResilientSnapshot(
      qOwned,
      (snap) => {
        ownedDocs = snap.docs.map((d) => mapShopDoc(d));
        scheduleEmit();
      },
      (err) => {
        console.error(`Firestore owned shop listener warning (${path}):`, err);
      }
    );
  }

  let unsub3: Unsubscribe = () => {};
  if (qVerifiedFlag) {
    unsub3 = subscribeResilientSnapshot(
      qVerifiedFlag,
      (snap) => {
        legacyVerifiedDocs = snap.docs.map((d) => mapShopDoc(d));
        scheduleEmit();
      },
      () => undefined
    );
  }

  return () => {
    disposed = true;
    clearLoadingFailsafe();
    if (emitTimer !== null) {
      window.clearTimeout(emitTimer);
      emitTimer = null;
    }
    unsub1();
    unsub2();
    unsub3();
  };
}

const ORDER_RULE_REQUIRED_KEYS = [
  'id',
  'customerUid',
  'retailerUid',
  'shopId',
  'shopName',
  'shopDistanceKm',
  'customerName',
  'projectName',
  'deliveryAddress',
  'customerLat',
  'customerLng',
  'shopLat',
  'shopLng',
  'deliveryMode',
  'items',
  'subtotal',
  'gstAmount',
  'deliveryCharge',
  'totalAmount',
  'paymentMethod',
  'paymentStatus',
  'status',
  'deliveryPartnerName',
  'deliveryPartnerPhone',
  'vehicleNumber',
  'liveTrackingActive',
  'timeline',
  'createdAt',
  'updatedAt',
];

const ORDER_RULE_ALLOWED_KEYS = new Set([
  'id',
  'customerUid',
  'retailerUid',
  'shopId',
  'shopName',
  'shopDistanceKm',
  'shopRating',
  'customerName',
  'customerPhone',
  'projectName',
  'deliveryAddress',
  'customerLat',
  'customerLng',
  'shopLat',
  'shopLng',
  'orderNote',
  'deliveryMode',
  'items',
  'subtotal',
  'gstAmount',
  'taxType',
  'cgstAmount',
  'sgstAmount',
  'igstAmount',
  'sellerState',
  'buyerState',
  'placeOfSupplyState',
  'isInterState',
  'deliveryCharge',
  'totalAmount',
  'paymentMethod',
  'paymentStatus',
  'paymentSessionId',
  'status',
  'deliveryPartnerName',
  'deliveryPartnerPhone',
  'vehicleNumber',
  'liveDeliveryLat',
  'liveDeliveryLng',
  'liveLocationUpdatedAt',
  'liveTrackingActive',
  'timeline',
  'createdAt',
  'updatedAt',
]);

const DEFAULT_ORDER_TIMELINE: OrderTimelineStep[] = [
  { key: 'placed', label: 'Order Placed', timestamp: 'Just now', completed: true, active: true },
  { key: 'accepted', label: 'Accepted by Retailer', timestamp: 'Pending', completed: false, active: false },
  { key: 'ready', label: 'Material Ready', timestamp: 'Pending', completed: false, active: false },
  { key: 'out', label: 'Out for Delivery', timestamp: 'Pending', completed: false, active: false },
  { key: 'delivered', label: 'Delivered', timestamp: 'Pending', completed: false, active: false },
];

/**
 * Generates collision-free order IDs matching firestore.rules isValidId (^[a-zA-Z0-9_-]+$, <= 128 chars).
 */
export function generateUniqueOrderId(): string {
  monotonicIdCounter = (monotonicIdCounter + 1) % 1_000_000;
  const ts = Date.now().toString(36).toUpperCase();
  const seq = monotonicIdCounter.toString(36).toUpperCase();
  let randPart = '';
  if (typeof globalThis.crypto !== 'undefined') {
    if (typeof globalThis.crypto.getRandomValues === 'function') {
      const buf = new Uint8Array(4);
      globalThis.crypto.getRandomValues(buf);
      randPart = Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    } else if (typeof globalThis.crypto.randomUUID === 'function') {
      randPart = globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
    }
  }
  if (!randPart) {
    randPart = Math.random().toString(36).slice(2, 10).toUpperCase().padEnd(8, '0');
  }
  return `OPG${ts}${seq}${randPart}`.slice(0, 32);
}

function stripUndefinedFields<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    if (typeof v === 'number' && !Number.isFinite(v)) continue;
    out[k] = v;
  }
  return out;
}

function sanitizeOrderItems(items: Order['items']): Array<Record<string, unknown>> {
  if (!Array.isArray(items)) return [];
  return items.slice(0, 30).map((item) => {
    const raw = (item || {}) as unknown as Record<string, unknown>;
    const clean = stripUndefinedFields({
      ...raw,
      name: cleanString(raw.name, 200) || 'Material',
      quantityLabel: cleanString(raw.quantityLabel, 64) || '1 unit',
      amount: Number.isFinite(Number(raw.amount)) ? Math.max(0, Number(raw.amount)) : 0,
      gstPercent: Number.isFinite(Number(raw.gstPercent))
        ? Math.min(28, Math.max(0, Number(raw.gstPercent)))
        : 0,
      gstAmount: Number.isFinite(Number(raw.gstAmount)) ? Math.max(0, Number(raw.gstAmount)) : 0,
      cgstAmount:
        raw.cgstAmount !== undefined && Number.isFinite(Number(raw.cgstAmount))
          ? Math.max(0, Number(raw.cgstAmount))
          : undefined,
      sgstAmount:
        raw.sgstAmount !== undefined && Number.isFinite(Number(raw.sgstAmount))
          ? Math.max(0, Number(raw.sgstAmount))
          : undefined,
      igstAmount:
        raw.igstAmount !== undefined && Number.isFinite(Number(raw.igstAmount))
          ? Math.max(0, Number(raw.igstAmount))
          : undefined,
      finalAmount:
        raw.finalAmount !== undefined && Number.isFinite(Number(raw.finalAmount))
          ? Math.max(0, Number(raw.finalAmount))
          : undefined,
      gstInclusive: raw.gstInclusive === undefined ? undefined : Boolean(raw.gstInclusive),
      hsnCode: raw.hsnCode ? cleanString(raw.hsnCode, 16) : undefined,
    });
    return clean;
  });
}

function normalizeOrderTimeline(timeline: Order['timeline']): Array<Record<string, unknown>> {
  const source = Array.isArray(timeline) && timeline.length > 0 ? timeline : DEFAULT_ORDER_TIMELINE;
  const normalized: Array<Record<string, unknown>> = [];
  for (let i = 0; i < 5; i += 1) {
    const fallback = DEFAULT_ORDER_TIMELINE[i];
    const step = source[i] || fallback;
    normalized.push(
      stripUndefinedFields({
        key: cleanString(step.key, 32) || fallback.key,
        label: cleanString(step.label, 64) || fallback.label,
        timestamp: cleanString(step.timestamp, 48) || fallback.timestamp,
        completed: Boolean(step.completed),
        active: Boolean(step.active),
      })
    );
  }
  return normalized;
}

export function buildOrderWritePayload(
  order: Order,
  overrides?: {
    orderId?: string;
    customerUid?: string;
    retailerUid?: string;
    shopId?: string;
    timestampSentinel?: unknown;
  }
): {
  safeOrderId: string;
  safeShopId: string;
  safeCustomerUid: string;
  safeRetailerUid: string;
  payload: Record<string, unknown>;
} {
  const safeOrderId = cleanId(overrides?.orderId || order.id);
  const safeShopId = cleanId(overrides?.shopId || order.shopId);
  const safeCustomerUid = cleanId(overrides?.customerUid || order.customerUid);
  const safeRetailerUid = cleanId(overrides?.retailerUid || order.retailerUid);
  const deliveryMode: 'standard' | 'self-pickup' =
    order.deliveryMode === 'self-pickup' ? 'self-pickup' : 'standard';
  const paymentMethod: 'stripe' | 'cod' = order.paymentMethod === 'stripe' ? 'stripe' : 'cod';
  const allowedPaymentStatuses = new Set(['paid', 'pending', 'cod_due', 'refunded']);
  const paymentStatus = allowedPaymentStatuses.has(String(order.paymentStatus))
    ? order.paymentStatus
    : paymentMethod === 'stripe'
      ? 'pending'
      : 'cod_due';

  const rawDist = Number(order.shopDistanceKm);
  const safeDistanceKm = Number.isFinite(rawDist) ? Math.min(15, Math.max(0, rawDist)) : 0;
  const rawRating = Number(order.shopRating ?? 0);
  const safeShopRating = Number.isFinite(rawRating) ? Math.min(5, Math.max(0, rawRating)) : 0;

  const rawCustLat = Number(order.customerLat);
  const rawCustLng = Number(order.customerLng);
  const rawShopLat = Number(order.shopLat);
  const rawShopLng = Number(order.shopLng);

  const rawSubtotal = Number(order.subtotal);
  const rawGst = Number(order.gstAmount);
  const rawDelivery = Number(order.deliveryCharge);
  const rawTotal = Number(order.totalAmount);

  const tsValue = overrides?.timestampSentinel ?? serverTimestamp();

  const payload: Record<string, unknown> = {
    id: safeOrderId,
    customerUid: safeCustomerUid,
    retailerUid: safeRetailerUid,
    shopId: safeShopId,
    shopName: cleanString(order.shopName, 100) || 'Verified Shop',
    shopDistanceKm: safeDistanceKm,
    shopRating: safeShopRating,
    customerName: cleanString(order.customerName, 100) || 'Customer',
    customerPhone: cleanString(order.customerPhone || '', 24),
    projectName: cleanString(order.projectName, 120) || 'Direct Site Delivery',
    deliveryAddress: cleanString(order.deliveryAddress, 300),
    customerLat: Number.isFinite(rawCustLat) ? rawCustLat : NaN,
    customerLng: Number.isFinite(rawCustLng) ? rawCustLng : NaN,
    shopLat: Number.isFinite(rawShopLat) ? rawShopLat : NaN,
    shopLng: Number.isFinite(rawShopLng) ? rawShopLng : NaN,
    deliveryMode,
    items: sanitizeOrderItems(order.items),
    subtotal: Number.isFinite(rawSubtotal) ? Math.max(0, rawSubtotal) : 0,
    gstAmount: Number.isFinite(rawGst) ? Math.max(0, rawGst) : 0,
    deliveryCharge: Number.isFinite(rawDelivery) ? Math.max(0, rawDelivery) : 0,
    totalAmount: Number.isFinite(rawTotal) ? Math.max(0, rawTotal) : 0,
    paymentMethod,
    paymentStatus,
    status: 'Pending Acceptance',
    deliveryPartnerName:
      cleanString(order.deliveryPartnerName, 100) ||
      (deliveryMode === 'self-pickup' ? 'Self Pickup at Shop' : 'Shop Dispatch'),
    deliveryPartnerPhone: cleanString(order.deliveryPartnerPhone || '', 24),
    vehicleNumber:
      cleanString(order.vehicleNumber, 32) ||
      (deliveryMode === 'self-pickup' ? 'Self Pickup' : 'Assigned at Dispatch'),
    liveTrackingActive: Boolean(order.liveTrackingActive),
    timeline: normalizeOrderTimeline(order.timeline),
    createdAt: tsValue,
    updatedAt: tsValue,
  };

  if (order.orderNote && cleanString(order.orderNote, 400)) {
    payload.orderNote = cleanString(order.orderNote, 400);
  }
  if (order.paymentSessionId && cleanString(order.paymentSessionId, 160)) {
    payload.paymentSessionId = cleanString(order.paymentSessionId, 160);
  }
  if (order.taxType === 'CGST_SGST' || order.taxType === 'IGST') {
    payload.taxType = order.taxType;
  }
  if (order.cgstAmount !== undefined && Number.isFinite(Number(order.cgstAmount))) {
    payload.cgstAmount = Math.max(0, Number(order.cgstAmount));
  }
  if (order.sgstAmount !== undefined && Number.isFinite(Number(order.sgstAmount))) {
    payload.sgstAmount = Math.max(0, Number(order.sgstAmount));
  }
  if (order.igstAmount !== undefined && Number.isFinite(Number(order.igstAmount))) {
    payload.igstAmount = Math.max(0, Number(order.igstAmount));
  }
  if (order.sellerState && cleanString(order.sellerState, 80)) {
    payload.sellerState = cleanString(order.sellerState, 80);
  }
  if (order.buyerState && cleanString(order.buyerState, 80)) {
    payload.buyerState = cleanString(order.buyerState, 80);
  }
  if (order.placeOfSupplyState && cleanString(order.placeOfSupplyState, 80)) {
    payload.placeOfSupplyState = cleanString(order.placeOfSupplyState, 80);
  }
  if (typeof order.isInterState === 'boolean') {
    payload.isInterState = order.isInterState;
  }

  return { safeOrderId, safeShopId, safeCustomerUid, safeRetailerUid, payload };
}

export function validateOrderPayloadAgainstRules(
  payload: Record<string, unknown>,
  expectedOrderId: string
): string[] {
  const issues: string[] = [];
  for (const reqKey of ORDER_RULE_REQUIRED_KEYS) {
    if (!(reqKey in payload)) issues.push(`missing required key: ${reqKey}`);
  }
  for (const k of Object.keys(payload)) {
    if (!ORDER_RULE_ALLOWED_KEYS.has(k)) issues.push(`disallowed key: ${k}`);
  }

  const isValidRuleId = (v: unknown) =>
    typeof v === 'string' && v.length >= 1 && v.length <= 128 && /^[a-zA-Z0-9_\-]+$/.test(v);

  if (!isValidRuleId(expectedOrderId)) issues.push('invalid expectedOrderId');
  if (!isValidRuleId(payload.id) || payload.id !== expectedOrderId) {
    issues.push('id mismatch or invalid');
  }
  if (!isValidRuleId(payload.customerUid)) issues.push('invalid customerUid');
  if (!isValidRuleId(payload.retailerUid)) issues.push('invalid retailerUid');
  if (!isValidRuleId(payload.shopId)) issues.push('invalid shopId');

  const checkStr = (key: string, minBytes: number, maxBytes: number, required = false) => {
    if (!(key in payload)) {
      if (required) issues.push(`missing string: ${key}`);
      return;
    }
    const v = payload[key];
    if (typeof v !== 'string') {
      issues.push(`${key} is not a string`);
      return;
    }
    const bytes = getUtf8ByteLength(v);
    if (bytes < minBytes || bytes > maxBytes) {
      issues.push(`${key} byte length ${bytes} out of [${minBytes}, ${maxBytes}]`);
    }
  };

  checkStr('shopName', 1, 100, true);
  checkStr('customerName', 1, 100, true);
  checkStr('customerPhone', 0, 24);
  checkStr('projectName', 1, 120, true);
  checkStr('deliveryAddress', 3, 300, true);
  checkStr('orderNote', 0, 400);
  checkStr('sellerState', 0, 80);
  checkStr('buyerState', 0, 80);
  checkStr('placeOfSupplyState', 0, 80);
  checkStr('paymentSessionId', 0, 160);
  checkStr('deliveryPartnerName', 1, 100, true);
  checkStr('deliveryPartnerPhone', 0, 24, true);
  checkStr('vehicleNumber', 1, 32, true);

  const checkNum = (key: string, minVal: number, maxVal?: number, required = false) => {
    if (!(key in payload)) {
      if (required) issues.push(`missing number: ${key}`);
      return;
    }
    const v = payload[key];
    if (
      typeof v !== 'number' ||
      !Number.isFinite(v) ||
      v < minVal ||
      (maxVal !== undefined && v > maxVal)
    ) {
      issues.push(`${key} invalid number: ${String(v)}`);
    }
  };

  checkNum('shopDistanceKm', 0, 15, true);
  checkNum('shopRating', 0, 5);
  checkNum('customerLat', -90, 90, true);
  checkNum('customerLng', -180, 180, true);
  checkNum('shopLat', -90, 90, true);
  checkNum('shopLng', -180, 180, true);
  checkNum('subtotal', 0, undefined, true);
  checkNum('gstAmount', 0, undefined, true);
  checkNum('cgstAmount', 0);
  checkNum('sgstAmount', 0);
  checkNum('igstAmount', 0);
  checkNum('deliveryCharge', 0, undefined, true);
  checkNum('totalAmount', 0, undefined, true);

  if (!['standard', 'self-pickup'].includes(String(payload.deliveryMode))) {
    issues.push(`invalid deliveryMode: ${String(payload.deliveryMode)}`);
  }
  if (!['stripe', 'cod'].includes(String(payload.paymentMethod))) {
    issues.push(`invalid paymentMethod: ${String(payload.paymentMethod)}`);
  }
  if (!['paid', 'pending', 'cod_due', 'refunded'].includes(String(payload.paymentStatus))) {
    issues.push(`invalid paymentStatus: ${String(payload.paymentStatus)}`);
  }
  if (payload.status !== 'Pending Acceptance') {
    issues.push(`invalid create status: ${String(payload.status)}`);
  }
  if (typeof payload.liveTrackingActive !== 'boolean') {
    issues.push('liveTrackingActive must be boolean');
  }
  if ('taxType' in payload && !['CGST_SGST', 'IGST'].includes(String(payload.taxType))) {
    issues.push(`invalid taxType: ${String(payload.taxType)}`);
  }
  if ('isInterState' in payload && typeof payload.isInterState !== 'boolean') {
    issues.push('isInterState must be boolean');
  }
  if (
    !Array.isArray(payload.items) ||
    payload.items.length < 1 ||
    payload.items.length > 30 ||
    typeof payload.items[0] !== 'object' ||
    payload.items[0] === null
  ) {
    issues.push('items must be a non-empty array of maps (max 30)');
  }
  if (
    !Array.isArray(payload.timeline) ||
    payload.timeline.length !== 5 ||
    typeof payload.timeline[0] !== 'object' ||
    payload.timeline[0] === null
  ) {
    issues.push('timeline must contain exactly 5 step maps');
  }

  return issues;
}

export async function createOrderAndNotifyRetailer(order: Order): Promise<string> {
  const initialOrderId = cleanId(order.id || generateUniqueOrderId());
  const safeShopId = cleanId(order.shopId);
  let activeOrderId = initialOrderId;
  let orderPath = `orders/${activeOrderId}`;

  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.isAnonymous) {
    handleFirestoreError(
      new Error('Authentication required before placing an order.'),
      OperationType.CREATE,
      orderPath
    );
  }

  // Live shop preflight: rules require exists(shops/{shopId}) and shop.ownerUid == incoming().retailerUid
  let shopExists = false;
  let authoritativeRetailerUid = cleanId(order.retailerUid || '');
  try {
    const shopRef = doc(db, 'shops', safeShopId);
    const shopSnap = await executeFirestoreWithRetry(
      async () => {
        try {
          return await getDocFromServer(shopRef);
        } catch (serverErr) {
          if (isFirestorePermissionDeniedError(serverErr)) {
            throw serverErr;
          }
          return await getDoc(shopRef);
        }
      },
      {
        operationKey: `verifyOrderShop:${safeShopId}`,
        requireAuth: true,
        maxRetries: 2,
        timeoutMs: 12000,
      }
    );
    shopExists = shopSnap.exists();
    if (!shopExists) {
      throw new Error(
        `Shop "${safeShopId}" is not available in Firestore. Please refresh and choose another shop.`
      );
    }
    const liveOwnerUid = String(shopSnap.data()?.ownerUid || '').trim();
    if (!liveOwnerUid) {
      throw new Error(
        `Shop "${safeShopId}" is missing a valid owner account. Please contact support.`
      );
    }
    authoritativeRetailerUid = cleanId(liveOwnerUid);
  } catch (shopErr) {
    if (isFirestorePermissionDeniedError(shopErr)) {
      console.error('[OPM Order Shop Preflight Permission Diagnostic]', {
        orderId: activeOrderId,
        shopId: safeShopId,
        customerMatchesAuth: true,
        shopExists,
      });
      handleFirestoreError(shopErr, OperationType.GET, `shops/${safeShopId}`);
    }
    throw shopErr;
  }

  let debugRuleIssues: string[] = [];
  let orderDocAlreadyExisted = false;
  let payloadKeys: string[] = [];

  try {
    // Guard against reusing a stale/colliding order ID (setDoc on an existing doc evaluates allow update -> permission-denied)
    let idempotentlyCompleted = false;
    let candidateOrderRef = doc(db, 'orders', activeOrderId);
    try {
      const existingSnap = await getDocFromServer(candidateOrderRef);
      if (existingSnap.exists()) {
        orderDocAlreadyExisted = true;
        const existingData = existingSnap.data() || {};
        if (
          String(existingData.customerUid || '') === currentUser.uid &&
          String(existingData.shopId || '') === safeShopId &&
          String(existingData.status || '') === 'Pending Acceptance'
        ) {
          idempotentlyCompleted = true;
        } else {
          activeOrderId = generateUniqueOrderId();
          orderPath = `orders/${activeOrderId}`;
          candidateOrderRef = doc(db, 'orders', activeOrderId);
          orderDocAlreadyExisted = false;
        }
      }
    } catch (probeErr) {
      if (isFirestorePermissionDeniedError(probeErr)) {
        // Doc likely exists and belongs to another user (allow get denied) — mint a fresh unique order ID
        orderDocAlreadyExisted = true;
        activeOrderId = generateUniqueOrderId();
        orderPath = `orders/${activeOrderId}`;
        candidateOrderRef = doc(db, 'orders', activeOrderId);
      }
      // Network/offline errors during pre-check are non-fatal; proceed to write path with retry
    }

    const { payload: docPayload } = buildOrderWritePayload(order, {
      orderId: activeOrderId,
      customerUid: currentUser.uid,
      retailerUid: authoritativeRetailerUid,
      shopId: safeShopId,
    });
    payloadKeys = Object.keys(docPayload);
    debugRuleIssues = validateOrderPayloadAgainstRules(docPayload, activeOrderId);
    if (debugRuleIssues.length > 0) {
      throw new Error(`Invalid order payload (${debugRuleIssues.join('; ')})`);
    }

    if (!idempotentlyCompleted) {
      let hasAttemptedWrite = false;
      await executeFirestoreWithRetry(
        async () => {
          if (hasAttemptedWrite) {
            const existingOnRetry = await getDocFromServer(candidateOrderRef).catch(() => null);
            if (existingOnRetry?.exists()) {
              return;
            }
          }
          hasAttemptedWrite = true;
          await setDoc(candidateOrderRef, docPayload);
        },
        {
          operationKey: `createOrder:${activeOrderId}`,
          requireAuth: true,
          confirmServerWrite: true,
          maxRetries: 3,
          timeoutMs: 22000,
          confirmTimeoutMs: 24000,
          verifyServerWritten: async () => {
            const snap = await getDocFromServer(candidateOrderRef);
            return snap.exists();
          },
        }
      );
    }

    // Real-time push notification document for the retailer (runs right after order exists so rules succeed without blocking checkout UI)
    const itemsPreview = order.items
      .map((i) => `${i.name} (${i.quantityLabel})`)
      .join(', ');
    const notifId = cleanId(`notif_${activeOrderId}_${Date.now()}`);
    const orderNotifTitle = cleanString(`New Order ${activeOrderId} Received!`, 118);
    const orderNotifBody = cleanString(
      `${order.customerName}: ${itemsPreview} · ₹${Number(docPayload.totalAmount).toLocaleString('en-IN')} (${Number(docPayload.shopDistanceKm)} km) · Address: ${String(docPayload.deliveryAddress)}`,
      295
    );
    void setDoc(doc(db, 'notifications', notifId), {
      id: notifId,
      recipientUid: authoritativeRetailerUid,
      senderUid: currentUser.uid,
      orderId: activeOrderId,
      shopId: safeShopId,
      title: orderNotifTitle,
      body: orderNotifBody,
      type: 'new_order',
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }).catch((notifErr) => {
      console.warn('Retailer order notification delivery warning:', notifErr);
    });
    void dispatchOrderPushNotification({
      recipientUid: authoritativeRetailerUid,
      recipientRole: 'retailer',
      title: orderNotifTitle,
      body: orderNotifBody,
      orderId: activeOrderId,
      shopId: safeShopId,
      type: 'new_order',
    });
    void dispatchOrderPushNotification({
      recipientUid: 'admin',
      recipientRole: 'admin',
      title: cleanString(`New Order ${activeOrderId} Placed`, 118),
      body: cleanString(
        `${String(docPayload.shopName)} · ${String(docPayload.customerName)} ordered ₹${Number(docPayload.totalAmount).toLocaleString('en-IN')}`,
        295
      ),
      orderId: activeOrderId,
      shopId: safeShopId,
      type: 'new_order',
    });
    return activeOrderId;
  } catch (err) {
    if (isFirestorePermissionDeniedError(err)) {
      console.error('[OPM Order Create Permission Diagnostic]', {
        orderId: activeOrderId,
        initialOrderId,
        shopId: safeShopId,
        shopExists,
        shopOwnerMatchesRetailerUid: authoritativeRetailerUid === cleanId(order.retailerUid || ''),
        customerMatchesAuth: currentUser.uid === cleanId(order.customerUid || currentUser.uid),
        orderDocAlreadyExisted,
        ruleIssues: debugRuleIssues,
        payloadKeys,
      });
    }
    handleFirestoreError(err, OperationType.CREATE, orderPath);
  }
}

export async function updateOrderStatusAndNotify(params: {
  order: Order;
  senderUid: string;
  nextStatus: OrderStatus;
  nextTimeline: OrderTimelineStep[];
  deliveryPartnerName?: string;
  deliveryPartnerPhone?: string;
  vehicleNumber?: string;
  liveTrackingActive?: boolean;
}) {
  const path = `orders/${params.order.id}`;
  try {
    const updateBody: Record<string, unknown> = {
      status: params.nextStatus,
      timeline: params.nextTimeline.slice(0, 5),
      updatedAt: serverTimestamp(),
    };
    if (params.deliveryPartnerName !== undefined) {
      updateBody.deliveryPartnerName = cleanString(params.deliveryPartnerName, 100);
    }
    if (params.deliveryPartnerPhone !== undefined) {
      updateBody.deliveryPartnerPhone = cleanString(params.deliveryPartnerPhone, 24);
    }
    if (params.vehicleNumber !== undefined) {
      updateBody.vehicleNumber = cleanString(params.vehicleNumber, 32);
    }
    if (params.liveTrackingActive !== undefined) {
      updateBody.liveTrackingActive = params.liveTrackingActive;
    }

    await executeFirestoreWithRetry(
      () => updateDoc(doc(db, 'orders', params.order.id), updateBody),
      {
        operationKey: `orderStatus:${params.order.id}:${params.nextStatus}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 20000,
        confirmTimeoutMs: 24000,
      }
    );

    const notifId = cleanId(`notif_${params.order.id}_${Date.now()}`);
    const amountLabel = Number(params.order.totalAmount || 0).toLocaleString('en-IN');
    let bodyText = `${params.order.shopName} updated your order status to "${params.nextStatus}".`;
    if (params.nextStatus === 'Accepted by Retailer') {
      bodyText = `${params.order.shopName} accepted your order (₹${amountLabel}). Your Bill / Invoice is ready to download!`;
    } else if (params.nextStatus === 'Rejected') {
      bodyText = `${params.order.shopName} could not accept order ${params.order.id} (₹${amountLabel}). Open Orders or Support for details.`;
    } else if (params.nextStatus === 'Material Ready') {
      bodyText = `${params.order.shopName} has packed your materials and marked order ${params.order.id} ready for dispatch.`;
    } else if (params.nextStatus === 'Out for Delivery') {
      const driverPart = params.deliveryPartnerName ? ` with ${params.deliveryPartnerName}` : '';
      const vehiclePart = params.vehicleNumber ? ` (${params.vehicleNumber})` : '';
      bodyText = `Your order ${params.order.id} from ${params.order.shopName} is Out for Delivery${driverPart}${vehiclePart}! Tap to track live.`;
    } else if (params.nextStatus === 'Delivered') {
      const codPart =
        params.order.paymentMethod === 'cod' && params.order.paymentStatus !== 'paid'
          ? ` COD due: ₹${amountLabel}.`
          : '';
      bodyText = `Order ${params.order.id} from ${params.order.shopName} has been delivered.${codPart}`;
    }

    const statusNotifTitle = cleanString(
      params.nextStatus === 'Rejected'
        ? `Order ${params.order.id} Rejected`
        : params.nextStatus === 'Delivered'
          ? `Order ${params.order.id} Delivered`
          : `Order ${params.order.id}: ${params.nextStatus}`,
      118
    );
    const statusNotifBody = cleanString(bodyText, 295);
    void setDoc(doc(db, 'notifications', notifId), {
      id: notifId,
      recipientUid: cleanId(params.order.customerUid),
      senderUid: cleanId(params.senderUid),
      orderId: cleanId(params.order.id),
      shopId: cleanId(params.order.shopId),
      title: statusNotifTitle,
      body: statusNotifBody,
      type: 'status_update',
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }).catch((notifErr) => {
      console.warn('Customer order status notification delivery warning:', notifErr);
    });
    void dispatchOrderPushNotification({
      recipientUid: cleanId(params.order.customerUid),
      recipientRole: 'customer',
      title: statusNotifTitle,
      body: statusNotifBody,
      orderId: cleanId(params.order.id),
      shopId: cleanId(params.order.shopId),
      type: 'status_update',
    });

    if (params.nextStatus === 'Rejected' || params.nextStatus === 'Delivered') {
      void dispatchOrderPushNotification({
        recipientUid: 'admin',
        recipientRole: 'admin',
        title: statusNotifTitle,
        body: cleanString(`${params.order.shopName} -> ${params.order.customerName}: ${statusNotifBody}`, 295),
        orderId: cleanId(params.order.id),
        shopId: cleanId(params.order.shopId),
        type: 'status_update',
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateOrderLiveLocation(
  orderId: string,
  lat: number,
  lng: number,
  active: boolean
) {
  const path = `orders/${orderId}`;
  try {
    await executeFirestoreWithRetry(
      () =>
        updateDoc(doc(db, 'orders', orderId), {
          liveDeliveryLat: lat,
          liveDeliveryLng: lng,
          liveLocationUpdatedAt: serverTimestamp(),
          liveTrackingActive: active,
          updatedAt: serverTimestamp(),
        }),
      {
        requireAuth: true,
        maxRetries: 2,
        timeoutMs: 10000,
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function markOrderPaymentConfirmed(
  orderId: string,
  sessionId: string,
  orderContext?: {
    customerUid?: string;
    retailerUid?: string;
    shopId?: string;
    shopName?: string;
    customerName?: string;
    totalAmount?: number;
  }
) {
  const safeOrderId = cleanId(orderId);
  const path = `orders/${safeOrderId}`;
  try {
    await executeFirestoreWithRetry(
      () =>
        updateDoc(doc(db, 'orders', safeOrderId), {
          paymentStatus: 'paid',
          paymentSessionId: cleanString(sessionId, 160),
          updatedAt: serverTimestamp(),
        }),
      {
        operationKey: `orderPayment:${safeOrderId}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 20000,
        confirmTimeoutMs: 24000,
      }
    );

    const senderUid = auth.currentUser?.uid || orderContext?.customerUid || '';
    const shopId = cleanId(orderContext?.shopId || 'platform');
    const amountText =
      orderContext?.totalAmount && orderContext.totalAmount > 0
        ? `₹${Number(orderContext.totalAmount).toLocaleString('en-IN')}`
        : 'Online payment';
    const paymentTitle = cleanString(`Payment Confirmed: Order ${safeOrderId}`, 118);

    if (orderContext?.customerUid && senderUid) {
      const custNotifId = cleanId(`notif_pay_c_${safeOrderId}_${Date.now()}`);
      const custBody = cleanString(
        `${amountText} received for order ${safeOrderId}${orderContext.shopName ? ` at ${orderContext.shopName}` : ''}.`,
        295
      );
      void setDoc(doc(db, 'notifications', custNotifId), {
        id: custNotifId,
        recipientUid: cleanId(orderContext.customerUid),
        senderUid: cleanId(senderUid),
        orderId: safeOrderId,
        shopId,
        title: paymentTitle,
        body: custBody,
        type: 'payment',
        read: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
      void dispatchOrderPushNotification({
        recipientUid: cleanId(orderContext.customerUid),
        recipientRole: 'customer',
        title: paymentTitle,
        body: custBody,
        orderId: safeOrderId,
        shopId,
        type: 'payment',
      });
    }

    if (orderContext?.retailerUid && senderUid) {
      const retNotifId = cleanId(`notif_pay_r_${safeOrderId}_${Date.now()}`);
      const retBody = cleanString(
        `${orderContext.customerName || 'Customer'} paid ${amountText} online for order ${safeOrderId}.`,
        295
      );
      void setDoc(doc(db, 'notifications', retNotifId), {
        id: retNotifId,
        recipientUid: cleanId(orderContext.retailerUid),
        senderUid: cleanId(senderUid),
        orderId: safeOrderId,
        shopId,
        title: paymentTitle,
        body: retBody,
        type: 'payment',
        read: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
      void dispatchOrderPushNotification({
        recipientUid: cleanId(orderContext.retailerUid),
        recipientRole: 'retailer',
        title: paymentTitle,
        body: retBody,
        orderId: safeOrderId,
        shopId,
        type: 'payment',
      });
    }

    void dispatchOrderPushNotification({
      recipientUid: 'admin',
      recipientRole: 'admin',
      title: paymentTitle,
      body: cleanString(
        `${orderContext?.customerName || 'Customer'} -> ${orderContext?.shopName || 'Shop'} (${amountText})`,
        295
      ),
      orderId: safeOrderId,
      shopId,
      type: 'payment',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeToUserOrders(
  uid: string,
  isAdmin: boolean,
  onOrders: (orders: Order[]) => void,
  roleHint?: UserRole,
  onError?: (errMsg: string) => void
): Unsubscribe {
  const path = 'orders';
  const colRef = collection(db, 'orders');

  const mapOrder = (d: { id: string; data: () => Record<string, unknown> }): Order => {
    const data = d.data();
    const createdTimestamp = data.createdAt as { toDate?: () => Date } | undefined;
    const createdStr =
      createdTimestamp?.toDate
        ? createdTimestamp.toDate().toLocaleString('en-IN', {
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          })
        : 'Just now';

    return {
      id: String(data.id || d.id),
      customerUid: String(data.customerUid || ''),
      retailerUid: String(data.retailerUid || ''),
      shopId: String(data.shopId || ''),
      shopName: String(data.shopName || ''),
      shopDistanceKm: Number(data.shopDistanceKm || 0),
      shopRating: Number(data.shopRating ?? 0),
      customerName: String(data.customerName || ''),
      customerPhone: data.customerPhone ? String(data.customerPhone) : undefined,
      projectName: String(data.projectName || ''),
      deliveryAddress: String(data.deliveryAddress || ''),
      customerLat: Number(data.customerLat || 0),
      customerLng: Number(data.customerLng || 0),
      shopLat: Number(data.shopLat || 0),
      shopLng: Number(data.shopLng || 0),
      orderNote: data.orderNote ? String(data.orderNote) : undefined,
      deliveryMode: (data.deliveryMode as Order['deliveryMode']) || 'standard',
      items: (data.items as Order['items']) || [],
      subtotal: Number(data.subtotal || 0),
      gstAmount: Number(data.gstAmount || 0),
      taxType:
        data.taxType === 'IGST' || data.taxType === 'CGST_SGST'
          ? data.taxType
          : undefined,
      cgstAmount: data.cgstAmount !== undefined ? Number(data.cgstAmount) : undefined,
      sgstAmount: data.sgstAmount !== undefined ? Number(data.sgstAmount) : undefined,
      igstAmount: data.igstAmount !== undefined ? Number(data.igstAmount) : undefined,
      sellerState: data.sellerState ? String(data.sellerState) : undefined,
      buyerState: data.buyerState ? String(data.buyerState) : undefined,
      placeOfSupplyState: data.placeOfSupplyState ? String(data.placeOfSupplyState) : undefined,
      isInterState: data.isInterState !== undefined ? Boolean(data.isInterState) : undefined,
      deliveryCharge: Number(data.deliveryCharge || 0),
      totalAmount: Number(data.totalAmount || 0),
      paymentMethod: (data.paymentMethod as Order['paymentMethod']) || 'cod',
      paymentStatus: (data.paymentStatus as Order['paymentStatus']) || 'cod_due',
      paymentSessionId: data.paymentSessionId ? String(data.paymentSessionId) : undefined,
      status: (data.status as OrderStatus) || 'Pending Acceptance',
      createdAt: createdStr,
      deliveryPartnerName: String(data.deliveryPartnerName || ''),
      deliveryPartnerPhone: String(data.deliveryPartnerPhone || ''),
      vehicleNumber: String(data.vehicleNumber || ''),
      liveDeliveryLat: data.liveDeliveryLat !== undefined ? Number(data.liveDeliveryLat) : undefined,
      liveDeliveryLng: data.liveDeliveryLng !== undefined ? Number(data.liveDeliveryLng) : undefined,
      liveTrackingActive: Boolean(data.liveTrackingActive),
      timeline: (data.timeline as OrderTimelineStep[]) || [],
    };
  };

  if (isAdmin) {
    return subscribeResilientSnapshot(
      query(colRef, limit(500)),
      (snap) => {
        onError?.('');
        onOrders(snap.docs.map((d) => mapOrder(d)));
      },
      (err) => {
        console.error(`Firestore admin orders listener warning (${path}):`, err);
        onError?.(formatFirestorePermissionError(err));
      }
    );
  }

  if (roleHint === 'customer') {
    return subscribeResilientSnapshot(
      query(colRef, where('customerUid', '==', uid), limit(50)),
      (snap) => {
        onError?.('');
        onOrders(snap.docs.map((d) => mapOrder(d)));
      },
      (err) => {
        console.error(`Firestore customer orders listener warning (${path}):`, err);
        onError?.(formatFirestorePermissionError(err));
      }
    );
  }

  if (roleHint === 'retailer') {
    return subscribeResilientSnapshot(
      query(colRef, where('retailerUid', '==', uid), limit(50)),
      (snap) => {
        onError?.('');
        onOrders(snap.docs.map((d) => mapOrder(d)));
      },
      (err) => {
        console.error(`Firestore retailer orders listener warning (${path}):`, err);
        onError?.(formatFirestorePermissionError(err));
      }
    );
  }

  let custOrders: Order[] = [];
  let retOrders: Order[] = [];
  const emit = () => {
    const merged = new Map<string, Order>();
    for (const o of [...custOrders, ...retOrders]) {
      merged.set(o.id, o);
    }
    onOrders(Array.from(merged.values()));
  };

  const u1 = subscribeResilientSnapshot(
    query(colRef, where('customerUid', '==', uid), limit(50)),
    (snap) => {
      onError?.('');
      custOrders = snap.docs.map((d) => mapOrder(d));
      emit();
    },
    (err) => {
      console.error(`Firestore customer orders listener warning (${path}):`, err);
      onError?.(formatFirestorePermissionError(err));
    }
  );

  const u2 = subscribeResilientSnapshot(
    query(colRef, where('retailerUid', '==', uid), limit(50)),
    (snap) => {
      onError?.('');
      retOrders = snap.docs.map((d) => mapOrder(d));
      emit();
    },
    (err) => {
      console.error(`Firestore retailer orders listener warning (${path}):`, err);
      onError?.(formatFirestorePermissionError(err));
    }
  );

  return () => {
    u1();
    u2();
  };
}

export function subscribeToNotifications(
  uid: string,
  onNotifs: (notifs: AppNotification[]) => void
): Unsubscribe {
  const path = 'notifications';
  const q = query(collection(db, 'notifications'), where('recipientUid', '==', uid), limit(35));
  return subscribeResilientSnapshot(
    q,
    (snap) => {
      const withMs = snap.docs.map((d) => {
        const data = d.data();
        const ts = data.createdAt as { toDate?: () => Date; toMillis?: () => number } | undefined;
        const createdAtMs = ts?.toMillis ? ts.toMillis() : ts?.toDate ? ts.toDate().getTime() : 0;
        return {
          createdAtMs,
          item: {
            id: String(data.id || d.id),
            recipientUid: String(data.recipientUid || ''),
            senderUid: String(data.senderUid || ''),
            orderId: String(data.orderId || ''),
            shopId: String(data.shopId || ''),
            title: String(data.title || ''),
            body: String(data.body || ''),
            type: (data.type as AppNotification['type']) || 'status_update',
            read: Boolean(data.read),
            createdAtLabel: ts?.toDate
              ? ts.toDate().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
              : 'Now',
          },
        };
      });
      withMs.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onNotifs(withMs.map((entry) => entry.item));
    },
    (err) => {
      console.error(`Firestore notifications listener warning (${path}):`, err);
    }
  );
}

export async function markNotificationRead(notifId: string) {
  const path = `notifications/${notifId}`;
  try {
    await executeFirestoreWithRetry(
      () =>
        updateDoc(doc(db, 'notifications', notifId), {
          read: true,
          updatedAt: serverTimestamp(),
        }),
      {
        operationKey: `markNotifRead:${notifId}`,
        requireAuth: true,
        maxRetries: 2,
        timeoutMs: 10000,
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

function mapProjectDoc(
  uid: string,
  d: { id: string; data: () => Record<string, unknown> }
): ProjectItem {
  const data = d.data();
  return {
    id: String(data.id || d.id),
    ownerUid: String(data.ownerUid || uid),
    title: String(data.title || ''),
    status: (data.status as ProjectItem['status']) || 'Active',
    customerName: String(data.customerName || ''),
    address: String(data.address || ''),
    areaSqFt: Number(data.areaSqFt || 0),
    floors: String(data.floors || 'G+1'),
    startDate: String(data.startDate || ''),
    artworkType: (data.artworkType as ProjectItem['artworkType']) || 'dream-home',
    materialsSummary: {
      cementBags: Number(data.cementBags || 0),
      bricksPcs: Number(data.bricksPcs || 0),
      steelTons: Number(data.steelTons || 0),
    },
    estimatedBudget: Number(data.estimatedBudget || 0),
    progressPercent: Number(data.progressPercent || 0),
  };
}

export interface ProjectsPageResult {
  items: ProjectItem[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}

export async function fetchProjectsPage(
  uid: string,
  options?: { pageSize?: number; cursor?: QueryDocumentSnapshot<DocumentData> | null }
): Promise<ProjectsPageResult> {
  const path = 'projects';
  const pageSize = Math.max(1, Math.floor(options?.pageSize ?? 60));
  try {
    const colRef = collection(db, 'projects');
    const q = options?.cursor
      ? query(colRef, where('ownerUid', '==', uid), startAfter(options.cursor), limit(pageSize + 1))
      : query(colRef, where('ownerUid', '==', uid), limit(pageSize + 1));
    const snap = await executeFirestoreWithRetry(
      () => getDocs(q),
      { maxRetries: 3, timeoutMs: 14000 }
    );
    const hasMore = snap.docs.length > pageSize;
    const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    return {
      items: pageDocs.map((d) => mapProjectDoc(uid, d)),
      lastDoc: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
      hasMore,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function subscribeToProjects(
  uid: string,
  onProjects: (projects: ProjectItem[]) => void,
  pageSize = 60,
  onPageMeta?: (meta: {
    hasMore: boolean;
    lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  }) => void
): Unsubscribe {
  const path = 'projects';
  const safePageSize = Math.max(1, Math.floor(pageSize));
  const q = query(collection(db, 'projects'), where('ownerUid', '==', uid), limit(safePageSize + 1));
  return subscribeResilientSnapshot(
    q,
    (snap) => {
      const hasMore = snap.docs.length > safePageSize;
      const pageDocs = hasMore ? snap.docs.slice(0, safePageSize) : snap.docs;
      const items = pageDocs.map((d) => mapProjectDoc(uid, d));
      onPageMeta?.({
        hasMore,
        lastDoc: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
      });
      onProjects(items);
    },
    (err) => {
      console.error(`Firestore projects listener warning (${path}):`, err);
    }
  );
}

export async function saveProjectToFirestore(project: ProjectItem, isNew: boolean) {
  const safeId = cleanId(project.id);
  const path = `projects/${safeId}`;
  try {
    const currentUser = auth.currentUser;
    const activeUid = currentUser?.uid;
    if (!activeUid || currentUser?.isAnonymous) {
      throw new Error('Authentication required before saving project.');
    }
    const todayLabel = new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const body = {
      id: safeId,
      ownerUid: isNew ? activeUid : cleanId(project.ownerUid || activeUid),
      title: cleanUtf8String(project.title, 240) || 'Untitled Project',
      status: project.status,
      customerName: cleanUtf8String(project.customerName, 200) || 'Project Owner',
      address: cleanUtf8String(project.address, 500) || 'Site Address',
      areaSqFt: safeNonNegNum(project.areaSqFt, 0),
      floors: cleanUtf8String(project.floors, 60) || 'G+1',
      startDate: cleanUtf8String(project.startDate, 60) || todayLabel,
      artworkType: project.artworkType,
      cementBags: safeNonNegNum(project.materialsSummary.cementBags, 0),
      bricksPcs: safeNonNegNum(project.materialsSummary.bricksPcs, 0),
      steelTons: safeNonNegNum(project.materialsSummary.steelTons, 0),
      estimatedBudget: safeNonNegNum(project.estimatedBudget, 0),
      progressPercent: Math.min(100, safeNonNegNum(project.progressPercent, 0, 100)),
      updatedAt: serverTimestamp(),
    };
    const projectRef = doc(db, 'projects', safeId);
    let hasAttemptedCreate = false;
    let beforeProjectUpdatedAtMicros = 0;

    await executeFirestoreWithRetry(
      async () => {
        if (isNew) {
          if (hasAttemptedCreate) {
            const existingOnRetry = await getDocFromServer(projectRef).catch(() => null);
            if (existingOnRetry?.exists()) {
              return;
            }
          }
          hasAttemptedCreate = true;
          await setDoc(projectRef, {
            ...body,
            createdAt: serverTimestamp(),
          });
        } else {
          const existingSnap = await getDoc(projectRef);
          const patch: Record<string, unknown> = { ...body };
          delete patch.id;
          delete patch.ownerUid;
          delete patch.startDate;
          if (existingSnap.exists()) {
            beforeProjectUpdatedAtMicros = getFirestoreTimestampMicros(existingSnap.data()?.updatedAt);
          }
          if (existingSnap.exists() && existingSnap.data()?.createdAt) {
            patch.createdAt = existingSnap.data()?.createdAt;
          } else {
            patch.createdAt = serverTimestamp();
          }
          await updateDoc(projectRef, patch);
        }
      },
      {
        operationKey: `saveProject:${safeId}:${isNew ? 'create' : 'update'}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 22000,
        confirmTimeoutMs: 24000,
        verifyServerWritten: async () => {
          const snap = await getDocFromServer(projectRef);
          if (!snap.exists()) return false;
          if (isNew || beforeProjectUpdatedAtMicros === 0) return true;
          return getFirestoreTimestampMicros(snap.data()?.updatedAt) > beforeProjectUpdatedAtMicros;
        },
      }
    );
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteProjectFromFirestore(projectId: string) {
  const safeId = cleanId(projectId);
  const path = `projects/${safeId}`;
  try {
    if (!auth.currentUser) {
      throw new Error('Authentication required before deleting a project.');
    }
    const projectRef = doc(db, 'projects', safeId);
    await executeFirestoreWithRetry(
      () => deleteDoc(projectRef),
      {
        operationKey: `deleteProject:${safeId}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 20000,
        confirmTimeoutMs: 22000,
        verifyServerWritten: async () => {
          const snap = await getDocFromServer(projectRef);
          return !snap.exists();
        },
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeToWalletTransactions(
  uid: string,
  onTx: (txs: WalletTransaction[]) => void
): Unsubscribe {
  const path = 'walletTransactions';
  const q = query(collection(db, 'walletTransactions'), where('ownerUid', '==', uid), limit(50));
  return subscribeResilientSnapshot(
    q,
    (snap) => {
      const list: WalletTransaction[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          ownerUid: String(data.ownerUid || uid),
          role: (data.role as 'customer' | 'retailer') || 'customer',
          orderId: data.orderId ? String(data.orderId) : undefined,
          title: String(data.title || ''),
          date: String(data.date || ''),
          amount: Number(data.amount || 0),
          type: (data.type as 'credit' | 'debit') || 'credit',
          category: (data.category as WalletTransaction['category']) || 'order',
        };
      });
      onTx(list.reverse());
    },
    (err) => {
      console.error(`Firestore wallet listener warning (${path}):`, err);
    }
  );
}

export async function recordWalletTransaction(tx: WalletTransaction) {
  const safeId = cleanId(tx.id);
  const path = `walletTransactions/${safeId}`;
  try {
    const payload: Record<string, unknown> = {
      id: safeId,
      ownerUid: cleanId(tx.ownerUid),
      role: tx.role,
      title: cleanString(tx.title, 120),
      date: cleanString(tx.date, 30),
      amount: Math.max(0, Number(tx.amount)),
      type: tx.type,
      category: tx.category,
      createdAt: serverTimestamp(),
    };
    if (tx.orderId) payload.orderId = cleanId(tx.orderId);
    const walletRef = doc(db, 'walletTransactions', safeId);
    let hasAttemptedWrite = false;
    await executeFirestoreWithRetry(
      async () => {
        if (hasAttemptedWrite) {
          const existingOnRetry = await getDocFromServer(walletRef).catch(() => null);
          if (existingOnRetry?.exists()) return;
        }
        hasAttemptedWrite = true;
        await setDoc(walletRef, payload);
      },
      {
        operationKey: `walletTx:${safeId}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 20000,
        confirmTimeoutMs: 24000,
        verifyServerWritten: async () => {
          const snap = await getDocFromServer(walletRef);
          return snap.exists();
        },
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeToAllUsersAdmin(
  onUsers: (users: UserDirectoryRecord[]) => void,
  onError?: (errMsg: string) => void
): Unsubscribe {
  const path = 'users';
  return subscribeResilientSnapshot(
    query(collection(db, 'users'), limit(500)),
    (snap) => {
      const list: UserDirectoryRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid || d.id),
          role: (data.role as UserRole) || 'customer',
          fullName: String(data.fullName || ''),
          mobile: String(data.mobile || ''),
          email: String(data.email || ''),
          city: String(data.city || ''),
          district: data.district ? String(data.district) : '',
          tehsil: data.tehsil ? String(data.tehsil) : '',
          state: data.state ? String(data.state) : '',
          address: String(data.address || ''),
          pincode: String(data.pincode || ''),
          lat: Number(data.lat || 0),
          lng: Number(data.lng || 0),
          locationConfirmed: Boolean(data.locationConfirmed),
          shopId: data.shopId ? String(data.shopId) : undefined,
          distributorId: data.distributorId ? String(data.distributorId) : undefined,
          photoUrl: data.photoUrl ? String(data.photoUrl) : '',
          accountStatus:
            (data.accountStatus as UserDirectoryRecord['accountStatus']) || 'active',
          adminNote: data.adminNote ? String(data.adminNote) : undefined,
        };
      });
      onError?.('');
      onUsers(list);
    },
    (err) => {
      console.error(`Firestore admin users listener warning (${path}):`, err);
      onError?.(formatFirestorePermissionError(err));
    }
  );
}

export async function deleteMaterialFromShop(shopId: string, materialId: string) {
  const safeShopId = cleanId(shopId);
  const safeMatId = cleanId(materialId);
  const path = `shops/${safeShopId}/materials/${safeMatId}`;
  try {
    const matRef = doc(db, 'shops', safeShopId, 'materials', safeMatId);
    await executeFirestoreWithRetry(
      () => deleteDoc(matRef),
      {
        operationKey: `deleteMaterial:${safeShopId}:${safeMatId}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 20000,
        confirmTimeoutMs: 22000,
        verifyServerWritten: async () => {
          const snap = await getDocFromServer(matRef);
          return !snap.exists();
        },
      }
    );
    patchShopMaterialsCache(safeShopId, (prev) => prev.filter((item) => item.id !== safeMatId));
    const linkId = cleanId(`bl_${safeShopId}_${safeMatId}`);
    void deleteDoc(doc(db, 'barcodeLinks', linkId)).catch(() => undefined);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function syncProductBarcodeLink(
  material: MaterialItem,
  shopName?: string
): Promise<void> {
  const safeShopId = cleanId(material.shopId);
  const safeMatId = cleanId(material.id);
  const linkId = cleanId(`bl_${safeShopId}_${safeMatId}`);
  const path = `barcodeLinks/${linkId}`;
  try {
    const currentUser = auth.currentUser;
    if (!currentUser || currentUser.isAnonymous) {
      return;
    }
    const cleanBarcode = cleanString(material.barcode || '', 64);
    const cleanSku = cleanString(material.sku || '', 64);
    const linkRef = doc(db, 'barcodeLinks', linkId);
    await executeFirestoreWithRetry(
      async () => {
        if (!cleanBarcode && !cleanSku) {
          const existingSnap = await getDoc(linkRef).catch(() => null);
          if (existingSnap?.exists()) {
            await deleteDoc(linkRef);
          }
          return;
        }

        const existingSnap = await getDoc(linkRef).catch(() => null);
        const safeOwnerUid = cleanId(material.ownerUid || currentUser.uid);
        const body: Record<string, unknown> = {
          id: linkId,
          productId: safeMatId,
          shopId: safeShopId,
          ownerUid: safeOwnerUid,
          productName: cleanUtf8String(material.name, 240) || 'Product',
          listed: Boolean(material.listed),
          updatedAt: serverTimestamp(),
        };
        if (shopName && shopName.trim()) {
          body.shopName = cleanUtf8String(shopName, 240);
        }
        const brandVal = cleanUtf8String(material.brand || material.company || '', 160);
        if (brandVal) body.brand = brandVal;
        if (material.type && material.type.trim()) {
          body.category = cleanUtf8String(material.type, 120);
        }
        if (material.unit && material.unit.trim()) {
          body.unit = cleanUtf8String(material.unit, 48);
        }
        if (cleanBarcode) {
          body.barcode = cleanBarcode;
          body.barcodeNormalized = normalizeBarcodeOrSku(cleanBarcode);
        }
        if (cleanSku) {
          body.sku = cleanSku;
          body.skuNormalized = normalizeBarcodeOrSku(cleanSku);
        }
        if (material.barcodeFormat && material.barcodeFormat.trim()) {
          body.barcodeFormat = cleanUtf8String(material.barcodeFormat, 48);
        }
        if (material.mrp !== undefined && Number.isFinite(material.mrp) && Number(material.mrp) >= 0) {
          body.mrp = Math.min(10000000, Math.max(0, Number(material.mrp)));
        }
        const resolvedRate = Number(material.finalPrice ?? material.saleRate ?? 0);
        if (Number.isFinite(resolvedRate) && resolvedRate >= 0) {
          body.saleRate = Math.min(10000000, Math.max(0, resolvedRate));
        }
        const safePhoto = sanitizeProductPhotoUrl(material.photoUrl || material.photoUrls?.[0]);
        if (safePhoto && safePhoto.length <= 65000) {
          body.photoUrl = safePhoto;
        }

        if (existingSnap?.exists()) {
          const patch: Record<string, unknown> = { ...body };
          delete patch.id;
          delete patch.productId;
          delete patch.shopId;
          delete patch.ownerUid;
          if (!existingSnap.data()?.createdAt) {
            patch.createdAt = serverTimestamp();
          } else {
            patch.createdAt = existingSnap.data()?.createdAt;
          }
          await updateDoc(linkRef, patch);
        } else {
          await setDoc(linkRef, {
            ...body,
            createdAt: serverTimestamp(),
          });
        }
      },
      {
        operationKey: `syncBarcodeLink:${linkId}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 2,
        timeoutMs: 12000,
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

function mapBarcodeLinkDoc(d: { id: string; data: () => Record<string, unknown> }): BarcodeLinkRecord {
  const data = d.data();
  return {
    id: String(data.id || d.id),
    productId: String(data.productId || ''),
    shopId: String(data.shopId || ''),
    ownerUid: String(data.ownerUid || ''),
    shopName: data.shopName ? String(data.shopName) : undefined,
    productName: String(data.productName || ''),
    brand: data.brand ? String(data.brand) : undefined,
    category: data.category ? String(data.category) : undefined,
    unit: data.unit ? String(data.unit) : undefined,
    barcode: data.barcode ? String(data.barcode) : undefined,
    barcodeNormalized: data.barcodeNormalized ? String(data.barcodeNormalized) : undefined,
    sku: data.sku ? String(data.sku) : undefined,
    skuNormalized: data.skuNormalized ? String(data.skuNormalized) : undefined,
    barcodeFormat: data.barcodeFormat ? String(data.barcodeFormat) : undefined,
    mrp: data.mrp !== undefined ? Number(data.mrp) : undefined,
    saleRate: data.saleRate !== undefined ? Number(data.saleRate) : undefined,
    photoUrl: data.photoUrl ? String(data.photoUrl) : undefined,
    listed: Boolean(data.listed),
  };
}

export async function lookupFirebaseBarcodeLinks(
  rawCode: string,
  options?: { shopId?: string }
): Promise<BarcodeLinkRecord[]> {
  const norm = normalizeBarcodeOrSku(rawCode);
  if (!norm || !auth.currentUser) return [];
  const path = 'barcodeLinks';
  try {
    const colRef = collection(db, 'barcodeLinks');
    const queries = [
      executeFirestoreWithRetry(
        () => getDocs(query(colRef, where('listed', '==', true), where('barcodeNormalized', '==', norm), limit(15))),
        { maxRetries: 2, timeoutMs: 10000 }
      ),
      executeFirestoreWithRetry(
        () => getDocs(query(colRef, where('listed', '==', true), where('skuNormalized', '==', norm), limit(15))),
        { maxRetries: 2, timeoutMs: 10000 }
      ),
    ];
    if (!auth.currentUser.isAnonymous) {
      queries.push(
        executeFirestoreWithRetry(
          () => getDocs(query(colRef, where('ownerUid', '==', auth.currentUser!.uid), limit(100))),
          { maxRetries: 2, timeoutMs: 10000 }
        )
      );
    }
    const snapshots = await Promise.all(
      queries.map((p) => p.catch(() => null))
    );

    const byId = new Map<string, BarcodeLinkRecord>();
    snapshots.forEach((snap, idx) => {
      if (!snap) return;
      for (const docSnap of snap.docs) {
        const mapped = mapBarcodeLinkDoc(docSnap);
        if (idx === 2) {
          const bMatch = mapped.barcodeNormalized === norm;
          const sMatch = mapped.skuNormalized === norm;
          if (!bMatch && !sMatch) continue;
        }
        byId.set(mapped.id, mapped);
      }
    });

    const list = Array.from(byId.values());
    if (options?.shopId) {
      const targetShop = cleanId(options.shopId);
      list.sort((a, b) => {
        const aOwn = a.shopId === targetShop ? 0 : 1;
        const bOwn = b.shopId === targetShop ? 0 : 1;
        return aOwn - bOwn;
      });
    }
    return list.slice(0, 15);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function detectDuplicateBarcodeOrSku(params: {
  barcode?: string;
  sku?: string;
  shopId: string;
  existingMaterials: MaterialItem[];
  currentProductId?: string;
}): Promise<{
  hasShopDuplicate: boolean;
  shopDuplicateItem: MaterialItem | null;
  shopDuplicateReason?: 'barcode' | 'sku' | 'both';
  externalLinks: BarcodeLinkRecord[];
}> {
  const normBarcode = normalizeBarcodeOrSku(params.barcode || '');
  const normSku = normalizeBarcodeOrSku(params.sku || '');
  if (!normBarcode && !normSku) {
    return { hasShopDuplicate: false, shopDuplicateItem: null, externalLinks: [] };
  }

  let shopDuplicateItem: MaterialItem | null = null;
  let shopDuplicateReason: 'barcode' | 'sku' | 'both' | undefined;

  for (const item of params.existingMaterials || []) {
    if (!item || (params.currentProductId && item.id === params.currentProductId)) continue;
    const itemBc = normalizeBarcodeOrSku(item.barcode || '');
    const itemSku = normalizeBarcodeOrSku(item.sku || '');
    const bcHit = Boolean(normBarcode && (itemBc === normBarcode || itemSku === normBarcode));
    const skuHit = Boolean(normSku && (itemSku === normSku || itemBc === normSku));
    if (bcHit || skuHit) {
      shopDuplicateItem = item;
      shopDuplicateReason = bcHit && skuHit ? 'both' : bcHit ? 'barcode' : 'sku';
      break;
    }
  }

  const externalMap = new Map<string, BarcodeLinkRecord>();
  const codesToQuery = Array.from(new Set([normBarcode, normSku].filter(Boolean)));
  for (const code of codesToQuery) {
    try {
      const links = await lookupFirebaseBarcodeLinks(code, { shopId: params.shopId });
      for (const link of links) {
        if (params.currentProductId && link.productId === params.currentProductId && link.shopId === params.shopId) {
          continue;
        }
        externalMap.set(link.id, link);
      }
    } catch {
      // Non-blocking remote check
    }
  }

  const externalLinks = Array.from(externalMap.values());
  if (!shopDuplicateItem) {
    const ownShopLink = externalLinks.find((l) => l.shopId === params.shopId);
    if (ownShopLink) {
      shopDuplicateItem =
        params.existingMaterials.find((m) => m.id === ownShopLink.productId) || null;
      if (shopDuplicateItem) {
        shopDuplicateReason = normBarcode && ownShopLink.barcodeNormalized === normBarcode ? 'barcode' : 'sku';
      }
    }
  }

  return {
    hasShopDuplicate: Boolean(shopDuplicateItem),
    shopDuplicateItem,
    shopDuplicateReason,
    externalLinks,
  };
}

export async function linkBarcodeToExistingFirebaseProduct(params: {
  shopId: string;
  material: MaterialItem;
  barcode?: string;
  sku?: string;
  barcodeFormat?: string;
  shopName?: string;
}): Promise<MaterialItem> {
  const cleanBc = params.barcode !== undefined ? cleanString(params.barcode, 64) : params.material.barcode;
  const cleanSkuVal = params.sku !== undefined ? cleanString(params.sku, 64) : params.material.sku;
  const updated: MaterialItem = {
    ...params.material,
    shopId: cleanId(params.shopId || params.material.shopId),
    barcode: cleanBc || undefined,
    sku: cleanSkuVal || undefined,
    barcodeFormat:
      params.barcodeFormat !== undefined
        ? cleanString(params.barcodeFormat, 32) || undefined
        : params.material.barcodeFormat,
  };
  await updateShopMaterial(updated);
  await syncProductBarcodeLink(updated, params.shopName).catch(() => undefined);
  return updated;
}

export function subscribeToMyAccountStatus(
  uid: string,
  onStatus: (status: { accountStatus: 'active' | 'deactivated' | 'blocked'; adminNote?: string }) => void
): Unsubscribe {
  const safeUid = cleanId(uid);
  return subscribeResilientSnapshot(
    doc(db, 'users', safeUid),
    (snap) => {
      if (!snap.exists()) return;
      const d = snap.data();
      const raw = d.accountStatus;
      const accountStatus =
        raw === 'blocked' || raw === 'deactivated' ? raw : 'active';
      onStatus({
        accountStatus,
        adminNote: d.adminNote ? String(d.adminNote) : undefined,
      });
    },
    () => undefined
  );
}
