import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, startPerfTrace } from '../lib/firebase';
import {
  AppNotification,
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

const cleanString = (val: unknown, maxLen: number): string =>
  String(val ?? '').trim().slice(0, maxLen);

const cleanId = (val: string): string => {
  const sanitized = val.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  return sanitized || `id_${Date.now()}`;
};

const cleanHandle = (val: string): string => {
  const sanitized = val
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return sanitized || 'opg_shop';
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
      (s) => s && s.verified === true && s.kycStatus === 'verified' && s.inStock !== false
    );
  } catch {
    return [];
  }
}

function writeCachedVerifiedShops(list: Shop[]) {
  if (typeof window === 'undefined') return;
  try {
    const approvedActive = list.filter(
      (s) => s && s.verified === true && s.kycStatus === 'verified' && s.inStock !== false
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
      const snap = await getDoc(doc(db, 'users', uid));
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
        district: d.district ? String(d.district) : '',
        tehsil: d.tehsil ? String(d.tehsil) : '',
        state: d.state ? String(d.state) : '',
        address: String(d.address || ''),
        pincode: String(d.pincode || ''),
        lat: Number(d.lat || 0),
        lng: Number(d.lng || 0),
        locationConfirmed: Boolean(d.locationConfirmed),
        shopId: d.shopId ? String(d.shopId) : undefined,
        fatherName: d.fatherName ? String(d.fatherName) : undefined,
        block: d.block ? String(d.block) : undefined,
        bankAccount: d.bankAccount ? String(d.bankAccount) : undefined,
        ifscCode: d.ifscCode ? String(d.ifscCode) : undefined,
        photoUrl: d.photoUrl ? String(d.photoUrl) : '',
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
    role: 'customer' | 'retailer';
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
    city?: string;
    pincode?: string;
    fatherName?: string;
    bankAccount?: string;
    ifscCode?: string;
    lat: number;
    lng: number;
    locationConfirmed: boolean;
    shopId?: string;
    photoUrl?: string;
  }
) {
  const safeUid = cleanId(uid);
  const path = `users/${safeUid}`;
  try {
    if (!auth.currentUser) {
      throw new Error('Authentication required before saving user profile.');
    }
    const ref = doc(db, 'users', safeUid);
    let meta = profileMetaCache.get(safeUid);
    if (!meta) {
      const existing = await getDoc(ref);
      const existingData = existing.exists() ? existing.data() || {} : {};
      meta = {
        exists: existing.exists(),
        hasUid: Boolean(existingData.uid),
        hasCreatedAt: Boolean(existingData.createdAt),
      };
      profileMetaCache.set(safeUid, meta);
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
      fullName: cleanString(payload.fullName, 100) || 'OPG Mart User',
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
      lat: safeLat,
      lng: safeLng,
      locationConfirmed: Boolean(payload.locationConfirmed && hasValidCoords),
      updatedAt: serverTimestamp(),
    };

    if (payload.shopId) {
      baseDoc.shopId = cleanId(payload.shopId);
    }

    if (payload.photoUrl !== undefined) {
      baseDoc.photoUrl = cleanString(payload.photoUrl, 65000);
    }

    if (!meta.exists) {
      await setDoc(ref, {
        ...baseDoc,
        createdAt: serverTimestamp(),
      });
      profileMetaCache.set(safeUid, { exists: true, hasUid: true, hasCreatedAt: true });
    } else {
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
          await setDoc(ref, { ...baseDoc, createdAt: serverTimestamp() });
          profileMetaCache.set(safeUid, { exists: true, hasUid: true, hasCreatedAt: true });
        } else {
          throw updateErr;
        }
      }
    }
    invalidateUserProfileCache(safeUid);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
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
    const existing = await getDoc(userRef);
    const cleanUrl = cleanString(photoUrl, 65000);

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
    invalidateUserProfileCache(safeUid);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveShop(
  shop: Omit<Shop, 'materials' | 'distanceKm' | 'mapCoords'>,
  isNew: boolean
) {
  const safeShopId = cleanId(shop.id);
  const path = `shops/${safeShopId}`;
  try {
    const activeUid = auth.currentUser?.uid;
    if (!activeUid) {
      throw new Error('Authentication required before saving shop details.');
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
    const address = cleanString(shop.address || [city, state].filter(Boolean).join(', ') || 'India', 300);
    const pincode = cleanString(shop.pincode, 12);
    const rawGst = cleanString(shop.gstNumber, 20);
    const gstNumber =
      !rawGst || ['NA', 'N/A', 'NONE', 'NIL'].includes(rawGst.toUpperCase()) ? 'UNREG' : rawGst;
    const contact = cleanString(shop.contact, 24);

    if (shopName.length < 2) {
      throw new Error('Shop name must be at least 2 characters.');
    }
    if (city.length < 2) {
      throw new Error('City / Town / Village is required.');
    }
    if (state.length < 2) {
      throw new Error('State is required.');
    }
    if (address.length < 3) {
      throw new Error('Shop address must be at least 3 characters.');
    }
    if (pincode.length < 4) {
      throw new Error('Enter a valid 4 to 12 character PIN code.');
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

    const ref = doc(db, 'shops', safeShopId);
    const fare5Km = safeNum(shop.fare5Km, 50, 0);
    const fare10Km = safeNum(shop.fare10Km, 100, 0);
    const fare15Km = safeNum(shop.fare15Km, 150, 0);

    const body: Record<string, unknown> = {
      id: safeShopId,
      ownerUid: isNew ? activeUid! : cleanId(shop.ownerUid),
      name: shopName,
      handle: cleanHandle(shop.handle || shopName),
      ownerName,
      shopType: cleanString(shop.shopType || 'Building Material', 100),
      bio: cleanString(shop.bio || '', 300),
      verified: isNew ? false : Boolean(shop.verified),
      kycStatus: isNew ? 'pending' : shop.kycStatus,
      rating: safeNum(shop.rating, 5, 0, 5),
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

    if (shop.ownerPhoto) body.ownerPhoto = shop.ownerPhoto.slice(0, 64500);
    if (shop.shopPhoto) body.shopPhoto = shop.shopPhoto.slice(0, 64500);

    if (isNew) {
      await setDoc(ref, {
        ...body,
        createdAt: serverTimestamp(),
      });
    } else {
      delete body.id;
      delete body.ownerUid;
      delete body.verified;
      delete body.kycStatus;
      delete body.rating;
      delete body.reviewCount;
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists() && !existingSnap.data()?.createdAt) {
        body.createdAt = serverTimestamp();
      }
      await updateDoc(ref, body);
    }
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
    await updateDoc(doc(db, 'shops', shopId), {
      verified,
      kycStatus: kycStatus ?? (verified ? 'verified' : 'pending'),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateShopCategory(shopId: string, shopType: string) {
  const safeShopId = cleanId(shopId);
  const path = `shops/${safeShopId}`;
  try {
    const cleaned = cleanString(shopType, 100);
    if (!cleaned) {
      throw new Error('Shop category cannot be empty.');
    }
    await updateDoc(doc(db, 'shops', safeShopId), {
      shopType: cleaned,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function addShopMaterial(material: MaterialItem) {
  const safeShopId = cleanId(material.shopId);
  const safeMatId = cleanId(material.id);
  const path = `shops/${safeShopId}/materials/${safeMatId}`;
  try {
    const safeName = cleanString(material.name, 120);
    if (safeName.length < 2) {
      throw new Error('Product name must be at least 2 characters.');
    }
    const safeType = cleanString(material.type || 'General', 60) || 'General';
    const safeUnit = cleanString(material.unit || 'Piece', 20) || 'Piece';
    const safeCompany = cleanString(material.company || '', 80);

    const payload: Record<string, unknown> = {
      id: safeMatId,
      shopId: safeShopId,
      ownerUid: cleanId(material.ownerUid),
      type: safeType,
      name: safeName,
      company: safeCompany,
      unit: safeUnit,
      purchaseRate: Math.max(0, Number(material.purchaseRate) || 0),
      saleRate: Math.max(0, Number(material.saleRate) || 0),
      stock: Math.max(0, Number(material.stock) || 0),
      gstPercent: Math.min(28, Math.max(0, Number(material.gstPercent) || 0)),
      listed: Boolean(material.listed),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (material.variant !== undefined && material.variant.trim()) {
      payload.variant = cleanString(material.variant, 120);
    }
    if (material.quantityLabel !== undefined && material.quantityLabel.trim()) {
      payload.quantityLabel = cleanString(material.quantityLabel, 60);
    }
    if (material.description !== undefined && material.description.trim()) {
      payload.description = cleanString(material.description, 500);
    }
    if (material.photoUrl && material.photoUrl.length <= 65000) {
      payload.photoUrl = material.photoUrl;
    }
    await setDoc(doc(db, 'shops', safeShopId, 'materials', safeMatId), payload);
    patchShopMaterialsCache(safeShopId, (prev) => [
      { ...material, id: safeMatId, shopId: safeShopId },
      ...prev.filter((item) => item.id !== safeMatId),
    ]);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateShopMaterial(material: MaterialItem) {
  const safeShopId = cleanId(material.shopId);
  const safeMatId = cleanId(material.id);
  const path = `shops/${safeShopId}/materials/${safeMatId}`;
  try {
    const safeName = cleanString(material.name, 120);
    if (safeName.length < 2) {
      throw new Error('Product name must be at least 2 characters.');
    }
    const safeType = cleanString(material.type || 'General', 60) || 'General';
    const safeUnit = cleanString(material.unit || 'Piece', 20) || 'Piece';
    const safeCompany = cleanString(material.company || '', 80);

    const payload: Record<string, unknown> = {
      type: safeType,
      name: safeName,
      company: safeCompany,
      unit: safeUnit,
      variant: cleanString(material.variant || '', 120),
      quantityLabel: cleanString(material.quantityLabel || '', 60),
      description: cleanString(material.description || '', 500),
      purchaseRate: Math.max(0, Number(material.purchaseRate) || 0),
      saleRate: Math.max(0, Number(material.saleRate) || 0),
      stock: Math.max(0, Number(material.stock) || 0),
      gstPercent: Math.min(28, Math.max(0, Number(material.gstPercent) || 0)),
      listed: Boolean(material.listed),
      photoUrl:
        material.photoUrl && material.photoUrl.length <= 65000 ? material.photoUrl : '',
      updatedAt: serverTimestamp(),
    };
    await updateDoc(doc(db, 'shops', safeShopId, 'materials', safeMatId), payload);
    patchShopMaterialsCache(safeShopId, (prev) => [
      { ...material, id: safeMatId, shopId: safeShopId },
      ...prev.filter((item) => item.id !== safeMatId),
    ]);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

function mapMaterialDoc(
  shopId: string,
  d: { id: string; data: () => Record<string, unknown> }
): MaterialItem {
  const data = d.data();
  return {
    id: String(data.id || d.id),
    shopId: String(data.shopId || shopId),
    ownerUid: String(data.ownerUid || ''),
    type: String(data.type || 'General'),
    name: String(data.name || ''),
    company: String(data.company || ''),
    unit: String(data.unit || 'Piece'),
    variant: data.variant ? String(data.variant) : undefined,
    quantityLabel: data.quantityLabel ? String(data.quantityLabel) : undefined,
    description: data.description ? String(data.description) : undefined,
    purchaseRate: Number(data.purchaseRate || 0),
    saleRate: Number(data.saleRate || 0),
    stock: Number(data.stock || 0),
    gstPercent: Number(data.gstPercent || 0),
    listed: Boolean(data.listed),
    photoUrl: data.photoUrl ? String(data.photoUrl) : undefined,
  };
}

export async function fetchShopMaterials(
  shopId: string,
  options?: { forceRefresh?: boolean; maxItems?: number }
): Promise<MaterialItem[]> {
  const safeShopId = cleanId(shopId);
  const path = `shops/${safeShopId}/materials`;
  const now = Date.now();
  const maxItems = Math.min(Math.max(options?.maxItems ?? 1000, 1), 1000);

  if (!options?.forceRefresh) {
    const cached = materialsCache.get(safeShopId);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }
    const pending = materialsInFlight.get(safeShopId);
    if (pending) return pending;
  }

  const req = (async (): Promise<MaterialItem[]> => {
    try {
      const q = query(
        collection(db, 'shops', safeShopId, 'materials'),
        where('listed', '==', true),
        limit(maxItems)
      );
      const snap = await getDocs(q);
      const mapped = snap.docs.map((d) => mapMaterialDoc(safeShopId, d));
      materialsCache.set(safeShopId, {
        value: mapped,
        expiresAt: Date.now() + MATERIALS_CACHE_TTL_MS,
      });
      return mapped;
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
  maxItems = 1000
): Unsubscribe {
  const safeShopId = cleanId(shopId);
  const path = `shops/${safeShopId}/materials`;
  const colRef = collection(db, 'shops', safeShopId, 'materials');
  const safeLimit = Math.min(Math.max(maxItems, 1), 1000);
  const q =
    isCurrentOwner && ownerUid
      ? query(colRef, where('ownerUid', '==', ownerUid), limit(safeLimit))
      : query(colRef, where('listed', '==', true), limit(safeLimit));

  return onSnapshot(
    q,
    (snap) => {
      const mapped = snap.docs.map((d) => mapMaterialDoc(safeShopId, d));
      materialsCache.set(safeShopId, {
        value: mapped,
        expiresAt: Date.now() + MATERIALS_CACHE_TTL_MS,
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
    rating: Number(data.rating || 5),
    reviewCount: Number(data.reviewCount || 0),
    distanceKm: 0,
    lat: Number(data.lat || 0),
    lng: Number(data.lng || 0),
    address: String(data.address || ''),
    city: String(data.city || ''),
    state: String(data.state || ''),
    pincode: String(data.pincode || ''),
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
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const mapped = mapShopDoc(snap.docs[0]);
    try {
      const mats = await fetchShopMaterials(mapped.id);
      return { ...mapped, materials: mats };
    } catch {
      return mapped;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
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
    if (isAdmin) return query(baseCol, limit(250));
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

  let registeredDocs: Shop[] = [];
  let ownedDocs: Shop[] = [];
  let registeredSnapshotReady = false;
  let lastError: string | null = null;
  let emitTimer: number | null = null;
  let perfStopped = false;
  let unsub1: Unsubscribe = () => {};
  let disposed = false;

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
  }

  const runEmitMerged = () => {
    const mergedMap = new Map<string, Shop>();
    for (const s of [...registeredDocs, ...ownedDocs]) {
      mergedMap.set(s.id, s);
    }
    const mergedList = Array.from(mergedMap.values());
    const instantList = mergedList.map((s) => {
      const cached = materialsCache.get(cleanId(s.id));
      return cached ? { ...s, materials: cached.value } : s;
    });

    if (!isAdmin && registeredSnapshotReady) {
      writeCachedVerifiedShops(registeredDocs);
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
    unsub1 = onSnapshot(
      buildRegisteredQuery(useGeo),
      (snap) => {
        lastError = null;
        registeredSnapshotReady = true;
        registeredDocs = snap.docs.map((d) => mapShopDoc(d));
        scheduleEmit();
      },
      (err) => {
        const msg = err instanceof Error ? err.message : String(err);
        const code = (err as { code?: string })?.code || '';
        if (useGeo && (code === 'failed-precondition' || msg.toLowerCase().includes('index'))) {
          geoIndexUnavailable = true;
          attachRegisteredListener(false);
          return;
        }
        console.error(`Firestore shop list warning (${path}):`, err);
        lastError = 'Unable to load nearby shops right now. Please check your connection and try again.';
        onStatus?.({ loading: false, error: lastError });
      }
    );
  };

  attachRegisteredListener(hasGeoBounds);

  let unsub2: Unsubscribe = () => {};
  if (qOwned) {
    unsub2 = onSnapshot(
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

  return () => {
    disposed = true;
    if (emitTimer !== null) {
      window.clearTimeout(emitTimer);
      emitTimer = null;
    }
    unsub1();
    unsub2();
  };
}

export async function createOrderAndNotifyRetailer(order: Order) {
  const safeOrderId = cleanId(order.id);
  const orderPath = `orders/${safeOrderId}`;
  try {
    const docPayload: Record<string, unknown> = {
      id: safeOrderId,
      customerUid: cleanId(order.customerUid),
      retailerUid: cleanId(order.retailerUid),
      shopId: cleanId(order.shopId),
      shopName: cleanString(order.shopName, 100),
      shopDistanceKm: Math.min(15, Math.max(0, Number(order.shopDistanceKm))),
      shopRating: Number(order.shopRating || 5),
      customerName: cleanString(order.customerName, 100),
      customerPhone: cleanString(order.customerPhone || '', 24),
      projectName: cleanString(order.projectName, 120),
      deliveryAddress: cleanString(order.deliveryAddress, 300),
      customerLat: Number(order.customerLat),
      customerLng: Number(order.customerLng),
      shopLat: Number(order.shopLat),
      shopLng: Number(order.shopLng),
      deliveryMode: order.deliveryMode,
      items: order.items.slice(0, 30),
      subtotal: Math.max(0, Number(order.subtotal)),
      gstAmount: Math.max(0, Number(order.gstAmount)),
      deliveryCharge: Math.max(0, Number(order.deliveryCharge)),
      totalAmount: Math.max(0, Number(order.totalAmount)),
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      status: 'Pending Acceptance',
      deliveryPartnerName: cleanString(order.deliveryPartnerName, 100),
      deliveryPartnerPhone: cleanString(order.deliveryPartnerPhone, 24),
      vehicleNumber: cleanString(order.vehicleNumber, 32),
      liveTrackingActive: Boolean(order.liveTrackingActive),
      timeline: order.timeline.slice(0, 5),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (order.orderNote) docPayload.orderNote = cleanString(order.orderNote, 400);
    if (order.paymentSessionId) docPayload.paymentSessionId = cleanString(order.paymentSessionId, 160);

    await setDoc(doc(db, 'orders', safeOrderId), docPayload);

    // Real-time push notification document for the retailer
    const itemsPreview = order.items
      .map((i) => `${i.name} (${i.quantityLabel})`)
      .join(', ');
    const notifId = cleanId(`notif_${safeOrderId}_${Date.now()}`);
    await setDoc(doc(db, 'notifications', notifId), {
      id: notifId,
      recipientUid: cleanId(order.retailerUid),
      senderUid: cleanId(order.customerUid),
      orderId: safeOrderId,
      shopId: cleanId(order.shopId),
      title: cleanString(`New Order ${safeOrderId} Received!`, 118),
      body: cleanString(
        `${order.customerName}: ${itemsPreview} · ₹${order.totalAmount.toLocaleString('en-IN')} (${order.shopDistanceKm} km) · Address: ${order.deliveryAddress}`,
        295
      ),
      type: 'new_order',
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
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

    await updateDoc(doc(db, 'orders', params.order.id), updateBody);

    const notifId = cleanId(`notif_${params.order.id}_${Date.now()}`);
    const bodyText =
      params.nextStatus === 'Accepted by Retailer'
        ? `${params.order.shopName} accepted your order (₹${params.order.totalAmount.toLocaleString('en-IN')}). Your Bill / Invoice is ready to download!`
        : `${params.order.shopName} updated your order status to "${params.nextStatus}".`;
    await setDoc(doc(db, 'notifications', notifId), {
      id: notifId,
      recipientUid: cleanId(params.order.customerUid),
      senderUid: cleanId(params.senderUid),
      orderId: cleanId(params.order.id),
      shopId: cleanId(params.order.shopId),
      title: cleanString(`Order ${params.order.id}: ${params.nextStatus}`, 118),
      body: cleanString(bodyText, 295),
      type: 'status_update',
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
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
    await updateDoc(doc(db, 'orders', orderId), {
      liveDeliveryLat: lat,
      liveDeliveryLng: lng,
      liveLocationUpdatedAt: serverTimestamp(),
      liveTrackingActive: active,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function markOrderPaymentConfirmed(orderId: string, sessionId: string) {
  const path = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      paymentStatus: 'paid',
      paymentSessionId: cleanString(sessionId, 160),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeToUserOrders(
  uid: string,
  isAdmin: boolean,
  onOrders: (orders: Order[]) => void,
  roleHint?: UserRole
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
      shopRating: Number(data.shopRating || 5),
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
    return onSnapshot(
      query(colRef, limit(80)),
      (snap) => {
        onOrders(snap.docs.map((d) => mapOrder(d)));
      },
      (err) => {
        console.error(`Firestore admin orders listener warning (${path}):`, err);
      }
    );
  }

  if (roleHint === 'customer') {
    return onSnapshot(
      query(colRef, where('customerUid', '==', uid), limit(50)),
      (snap) => {
        onOrders(snap.docs.map((d) => mapOrder(d)));
      },
      (err) => {
        console.error(`Firestore customer orders listener warning (${path}):`, err);
      }
    );
  }

  if (roleHint === 'retailer') {
    return onSnapshot(
      query(colRef, where('retailerUid', '==', uid), limit(50)),
      (snap) => {
        onOrders(snap.docs.map((d) => mapOrder(d)));
      },
      (err) => {
        console.error(`Firestore retailer orders listener warning (${path}):`, err);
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

  const u1 = onSnapshot(
    query(colRef, where('customerUid', '==', uid), limit(50)),
    (snap) => {
      custOrders = snap.docs.map((d) => mapOrder(d));
      emit();
    },
    (err) => {
      console.error(`Firestore customer orders listener warning (${path}):`, err);
    }
  );

  const u2 = onSnapshot(
    query(colRef, where('retailerUid', '==', uid), limit(50)),
    (snap) => {
      retOrders = snap.docs.map((d) => mapOrder(d));
      emit();
    },
    (err) => {
      console.error(`Firestore retailer orders listener warning (${path}):`, err);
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
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => {
        const data = d.data();
        const ts = data.createdAt as { toDate?: () => Date } | undefined;
        return {
          id: String(data.id || d.id),
          recipientUid: String(data.recipientUid || ''),
          senderUid: String(data.senderUid || ''),
          orderId: String(data.orderId || ''),
          shopId: String(data.shopId || ''),
          title: String(data.title || ''),
          body: String(data.body || ''),
          type: (data.type as AppNotification['type']) || 'status_update',
          read: Boolean(data.read),
          createdAtLabel: ts?.toDate ? ts.toDate().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : 'Now',
        };
      });
      onNotifs(list.reverse());
    },
    (err) => {
      console.error(`Firestore notifications listener warning (${path}):`, err);
    }
  );
}

export async function markNotificationRead(notifId: string) {
  const path = `notifications/${notifId}`;
  try {
    await updateDoc(doc(db, 'notifications', notifId), {
      read: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeToProjects(
  uid: string,
  onProjects: (projects: ProjectItem[]) => void
): Unsubscribe {
  const path = 'projects';
  const q = query(collection(db, 'projects'), where('ownerUid', '==', uid), limit(40));
  return onSnapshot(
    q,
    (snap) => {
      const items: ProjectItem[] = snap.docs.map((d) => {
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
    const activeUid = auth.currentUser?.uid;
    if (!activeUid) {
      throw new Error('Authentication required before saving project.');
    }
    const todayLabel = new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const body = {
      id: safeId,
      ownerUid: cleanId(project.ownerUid || activeUid),
      title: cleanString(project.title, 120) || 'Untitled Project',
      status: project.status,
      customerName: cleanString(project.customerName, 100) || 'Project Owner',
      address: cleanString(project.address, 250) || 'Site Address',
      areaSqFt: Math.max(0, Number(project.areaSqFt) || 0),
      floors: cleanString(project.floors, 30) || 'G+1',
      startDate: cleanString(project.startDate, 30) || todayLabel,
      artworkType: project.artworkType,
      cementBags: Math.max(0, Number(project.materialsSummary.cementBags) || 0),
      bricksPcs: Math.max(0, Number(project.materialsSummary.bricksPcs) || 0),
      steelTons: Math.max(0, Number(project.materialsSummary.steelTons) || 0),
      estimatedBudget: Math.max(0, Number(project.estimatedBudget) || 0),
      progressPercent: Math.min(100, Math.max(0, Number(project.progressPercent) || 0)),
      updatedAt: serverTimestamp(),
    };
    if (isNew) {
      await setDoc(doc(db, 'projects', safeId), {
        ...body,
        createdAt: serverTimestamp(),
      });
    } else {
      const projectRef = doc(db, 'projects', safeId);
      const patch: Record<string, unknown> = { ...body };
      delete patch.id;
      delete patch.ownerUid;
      delete patch.startDate;
      const existingSnap = await getDoc(projectRef);
      if (existingSnap.exists() && !existingSnap.data()?.createdAt) {
        patch.createdAt = serverTimestamp();
      }
      await updateDoc(projectRef, patch);
    }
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
    await deleteDoc(doc(db, 'projects', safeId));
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
  return onSnapshot(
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
    await setDoc(doc(db, 'walletTransactions', safeId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeToAllUsersAdmin(onUsers: (users: UserDirectoryRecord[]) => void): Unsubscribe {
  const path = 'users';
  return onSnapshot(
    query(collection(db, 'users'), limit(100)),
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
          photoUrl: data.photoUrl ? String(data.photoUrl) : '',
        };
      });
      onUsers(list);
    },
    (err) => {
      console.error(`Firestore admin users listener warning (${path}):`, err);
    }
  );
}

export async function deleteMaterialFromShop(shopId: string, materialId: string) {
  const safeShopId = cleanId(shopId);
  const safeMatId = cleanId(materialId);
  const path = `shops/${safeShopId}/materials/${safeMatId}`;
  try {
    await deleteDoc(doc(db, 'shops', safeShopId, 'materials', safeMatId));
    patchShopMaterialsCache(safeShopId, (prev) => prev.filter((item) => item.id !== safeMatId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
