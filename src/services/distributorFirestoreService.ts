import {
  collection,
  deleteDoc,
  doc,
  documentId,
  DocumentData,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  QueryDocumentSnapshot,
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
  formatFirestorePermissionError,
  getFirestoreTimestampMicros,
  handleFirestoreError,
  OperationType,
  subscribeResilientSnapshot,
} from '../lib/firebase';
import {
  Distributor,
  DistributorProduct,
  Shop,
  UserRole,
  WholesaleOrder,
  WholesaleOrderStatus,
  WholesaleOrderTimelineStep,
} from '../types/opm';
import { normalizeCategoryIds, resolveCategoryLabels } from '../utils/districtMatching';
import { isApprovedActiveDistributor, isApprovedActiveRetailer } from '../utils/businessRoleGuards';
import { dispatchOrderPushNotification } from './fcmFirestoreService';
import {
  assertNoUndefinedDeep,
  buildWholesaleOrderFirestorePayload,
  buildWholesaleStatusUpdatePayload,
  stripUndefinedDeep,
} from '../utils/wholesaleOrderSanitizer';

const cleanString = (val: unknown, maxLen: number): string =>
  String(val ?? '').trim().slice(0, maxLen);

const cleanId = (val: string): string => {
  const sanitized = String(val || '')
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 128);
  return sanitized || `id_${Date.now()}`;
};

function mapDistributorDoc(d: { id: string; data: () => Record<string, unknown> }): Distributor {
  const data = d.data();
  const rawCategories = Array.isArray(data.categories)
    ? data.categories.map((c) => String(c))
    : [];
  const categories = normalizeCategoryIds(rawCategories);
  const categoryLabels = Array.isArray(data.categoryLabels)
    ? data.categoryLabels.map((c) => String(c))
    : resolveCategoryLabels(categories);

  return {
    id: String(data.id || d.id),
    ownerUid: String(data.ownerUid || ''),
    fullName: String(data.fullName || ''),
    companyName: String(data.companyName || ''),
    mobile: String(data.mobile || ''),
    email: String(data.email || ''),
    state: String(data.state || ''),
    district: String(data.district || ''),
    tehsil: data.tehsil ? String(data.tehsil) : undefined,
    villageLocality: data.villageLocality ? String(data.villageLocality) : undefined,
    town: data.town ? String(data.town) : undefined,
    city: String(data.city || ''),
    officeAddress: String(data.officeAddress || ''),
    pincode: String(data.pincode || ''),
    country: data.country ? String(data.country) : 'India',
    gstNumber: data.gstNumber ? String(data.gstNumber) : '',
    categories,
    categoryLabels,
    photoUrl: data.photoUrl ? String(data.photoUrl) : undefined,
    lat: Number(data.lat || 0),
    lng: Number(data.lng || 0),
    locationSource: data.locationSource
      ? (data.locationSource as Distributor['locationSource'])
      : undefined,
    verified: Boolean(data.verified),
    kycStatus:
      (data.kycStatus as Distributor['kycStatus']) ||
      (data.verified ? 'verified' : 'pending'),
    active: data.active === undefined ? true : Boolean(data.active),
    accountStatus:
      (data.accountStatus as Distributor['accountStatus']) || 'active',
    adminNote: data.adminNote ? String(data.adminNote) : undefined,
  };
}

function mapDistributorProductDoc(
  distributorId: string,
  d: { id: string; data: () => Record<string, unknown> }
): DistributorProduct {
  const data = d.data();
  return {
    id: String(data.id || d.id),
    distributorId: String(data.distributorId || distributorId),
    ownerUid: String(data.ownerUid || ''),
    categoryId: String(data.categoryId || 'other'),
    categoryLabel: String(data.categoryLabel || 'Other'),
    name: String(data.name || ''),
    brand: data.brand ? String(data.brand) : '',
    barcode: data.barcode ? String(data.barcode) : undefined,
    sku: data.sku ? String(data.sku) : undefined,
    barcodeFormat: data.barcodeFormat ? String(data.barcodeFormat) : undefined,
    unit: String(data.unit || 'Piece'),
    minOrderQty: data.minOrderQty !== undefined ? Number(data.minOrderQty) : 1,
    wholesalePrice: Number(data.wholesalePrice || 0),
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
    gstPercent: Number(data.gstPercent ?? 18),
    description: data.description ? String(data.description) : '',
    photoUrl:
      data.photoUrl
        ? String(data.photoUrl)
        : Array.isArray(data.photoUrls) && data.photoUrls[0]
          ? String(data.photoUrls[0])
          : undefined,
    photoUrls: Array.isArray(data.photoUrls)
      ? data.photoUrls
          .map((u) => (typeof u === 'string' ? u.trim() : ''))
          .filter(Boolean)
          .slice(0, 12)
      : undefined,
    bgMode:
      data.bgMode === 'white' || data.bgMode === 'transparent' || data.bgMode === 'original'
        ? data.bgMode
        : undefined,
    aiPhotoshootUsed:
      data.aiPhotoshootUsed !== undefined ? Boolean(data.aiPhotoshootUsed) : undefined,
    photoshootStatus:
      data.photoshootStatus === 'none' ||
      data.photoshootStatus === 'studio-enhanced' ||
      data.photoshootStatus === 'ai-generated'
        ? data.photoshootStatus
        : undefined,
    listed: data.listed === undefined ? true : Boolean(data.listed),
  };
}

function mapVerifiedShopRow(d: { id: string; data: () => Record<string, unknown> }): Shop {
  const data = d.data();
  const rawShopType =
    data.shopType ?? data.category ?? data.categoryId ?? data.businessCategory;
  return {
    id: String(data.id || d.id),
    ownerUid: String(data.ownerUid || ''),
    name: String(data.name || ''),
    handle: String(data.handle || ''),
    ownerName: String(data.ownerName || ''),
    shopType: rawShopType ? String(rawShopType) : undefined,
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
    city: String(data.city || data.town || ''),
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
    mapCoords: { x: 50, y: 50 },
    materials: [],
  };
}

function mapWholesaleOrderDoc(
  d: { id: string; data: () => Record<string, unknown> }
): WholesaleOrder {
  const data = d.data();
  const createdTimestamp = data.createdAt as { toDate?: () => Date } | undefined;
  const createdStr = createdTimestamp?.toDate
    ? createdTimestamp.toDate().toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Just now';

  return {
    id: String(data.id || d.id),
    retailerUid: String(data.retailerUid || ''),
    shopId: String(data.shopId || ''),
    shopName: String(data.shopName || ''),
    shopOwnerName: String(data.shopOwnerName || ''),
    shopCategory: String(data.shopCategory || ''),
    retailerPhone: String(data.retailerPhone || ''),
    retailerGstin: data.retailerGstin ? String(data.retailerGstin) : undefined,
    distributorId: String(data.distributorId || ''),
    distributorOwnerUid: String(data.distributorOwnerUid || ''),
    distributorCompanyName: String(data.distributorCompanyName || ''),
    distributorName: String(data.distributorName || ''),
    distributorPhone: String(data.distributorPhone || ''),
    distributorGstin: data.distributorGstin ? String(data.distributorGstin) : undefined,
    state: String(data.state || ''),
    district: String(data.district || ''),
    deliveryAddress: String(data.deliveryAddress || ''),
    orderNote: data.orderNote ? String(data.orderNote) : undefined,
    dispatchNote: data.dispatchNote ? String(data.dispatchNote) : undefined,
    items: Array.isArray(data.items) ? (data.items as WholesaleOrder['items']) : [],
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
    totalAmount: Number(data.totalAmount || 0),
    status: (data.status as WholesaleOrderStatus) || 'New Order',
    createdAt: createdStr,
    timeline: Array.isArray(data.timeline)
      ? (data.timeline as WholesaleOrderTimelineStep[])
      : [],
  };
}

export async function getDistributorByOwnerUid(ownerUid: string): Promise<Distributor | null> {
  const safeUid = cleanId(ownerUid);
  if (!safeUid) return null;
  const path = 'distributors';
  try {
    const q = query(collection(db, 'distributors'), where('ownerUid', '==', safeUid), limit(2));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    return mapDistributorDoc(snap.docs[0]);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveDistributor(distributor: Distributor, isNew: boolean) {
  const safeId = cleanId(distributor.id);
  const path = `distributors/${safeId}`;
  try {
    const activeUid = auth.currentUser?.uid;
    if (!activeUid) {
      throw new Error('Authentication required before saving distributor profile.');
    }

    const fullName = cleanString(distributor.fullName, 100);
    const companyName = cleanString(distributor.companyName, 120);
    const mobile = cleanString(distributor.mobile, 24);
    const email = cleanString(distributor.email, 120);
    const state = cleanString(distributor.state, 80);
    const district = cleanString(distributor.district, 80);
    const city = cleanString(distributor.city || district, 80);
    const officeAddress = cleanString(distributor.officeAddress, 300);
    const pincode = cleanString(distributor.pincode, 12);
    const categories = normalizeCategoryIds(distributor.categories);
    const categoryLabels = resolveCategoryLabels(categories);

    if (fullName.length < 2) throw new Error('Full Name must be at least 2 characters.');
    if (companyName.length < 2) throw new Error('Distributor / Company Name is required.');
    if (mobile.length < 6) throw new Error('Valid Mobile Number is required.');
    if (state.length < 2) throw new Error('State is required.');
    if (district.length < 2) throw new Error('District is required.');
    if (officeAddress.length < 3) throw new Error('Full Office Address is required.');
    if (pincode && (pincode.length < 4 || pincode.length > 12)) {
      throw new Error('Optional PIN Code must be 4 to 12 characters if provided.');
    }
    if (categories.length === 0) throw new Error('Select at least 1 supply category.');

    const rawLat = Number(distributor.lat);
    const rawLng = Number(distributor.lng);
    const lat = Number.isFinite(rawLat) && Math.abs(rawLat) <= 90 ? rawLat : 0;
    const lng = Number.isFinite(rawLng) && Math.abs(rawLng) <= 180 ? rawLng : 0;

    const body: Record<string, unknown> = {
      id: safeId,
      ownerUid: isNew ? activeUid : cleanId(distributor.ownerUid),
      fullName,
      companyName,
      mobile,
      email,
      state,
      district,
      city,
      officeAddress,
      pincode,
      gstNumber: cleanString(distributor.gstNumber || '', 20),
      categories: categories.slice(0, 20),
      categoryLabels: categoryLabels.slice(0, 20),
      lat,
      lng,
      verified: isNew ? false : Boolean(distributor.verified),
      kycStatus: isNew ? 'pending' : distributor.kycStatus,
      active: isNew ? true : Boolean(distributor.active),
      updatedAt: serverTimestamp(),
    };

    if (distributor.villageLocality) {
      body.villageLocality = cleanString(distributor.villageLocality, 80);
    }
    if (distributor.town) {
      body.town = cleanString(distributor.town, 80);
    }
    if (distributor.tehsil) {
      body.tehsil = cleanString(distributor.tehsil, 80);
    }
    if (distributor.country) {
      body.country = cleanString(distributor.country, 60);
    }
    if (distributor.locationSource) {
      body.locationSource = distributor.locationSource;
    }

    if (distributor.photoUrl !== undefined && distributor.photoUrl.length <= 65000) {
      body.photoUrl = cleanString(distributor.photoUrl, 65000);
    }

    const ref = doc(db, 'distributors', safeId);
    let hasAttemptedCreate = false;
    let beforeUpdatedAtMicros = 0;

    await executeFirestoreWithRetry(
      async () => {
        if (isNew) {
          if (hasAttemptedCreate) {
            const existingOnRetry = await getDocFromServer(ref).catch(() => null);
            if (existingOnRetry?.exists()) {
              const existingData = existingOnRetry.data() || {};
              beforeUpdatedAtMicros = getFirestoreTimestampMicros(existingData.updatedAt);
              const patch: Record<string, unknown> = { ...body };
              delete patch.id;
              delete patch.ownerUid;
              delete patch.verified;
              delete patch.kycStatus;
              if (!existingData.createdAt) {
                patch.createdAt = serverTimestamp();
              } else {
                patch.createdAt = existingData.createdAt;
              }
              await updateDoc(ref, patch);
              return;
            }
          }
          hasAttemptedCreate = true;
          await setDoc(ref, {
            ...body,
            createdAt: serverTimestamp(),
          });
        } else {
          delete body.id;
          delete body.ownerUid;
          delete body.verified;
          delete body.kycStatus;
          const existingSnap = await getDoc(ref);
          if (existingSnap.exists()) {
            beforeUpdatedAtMicros = getFirestoreTimestampMicros(existingSnap.data()?.updatedAt);
            if (!existingSnap.data()?.createdAt) {
              body.createdAt = serverTimestamp();
            } else {
              body.createdAt = existingSnap.data()?.createdAt;
            }
          }
          await updateDoc(ref, body);
        }
      },
      {
        operationKey: `saveDistributor:${safeId}:${isNew ? 'create' : 'update'}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 22000,
        confirmTimeoutMs: 24000,
        verifyServerWritten: async () => {
          const snap = await getDocFromServer(ref);
          if (!snap.exists()) return false;
          if (isNew || beforeUpdatedAtMicros === 0) return true;
          return getFirestoreTimestampMicros(snap.data()?.updatedAt) > beforeUpdatedAtMicros;
        },
      }
    );
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function adminToggleDistributorKyc(
  distributorId: string,
  verified: boolean,
  kycStatus?: Distributor['kycStatus']
) {
  const safeId = cleanId(distributorId);
  const path = `distributors/${safeId}`;
  try {
    await executeFirestoreWithRetry(
      () =>
        updateDoc(doc(db, 'distributors', safeId), {
          verified,
          kycStatus: kycStatus ?? (verified ? 'verified' : 'pending'),
          updatedAt: serverTimestamp(),
        }),
      {
        operationKey: `adminToggleDistKyc:${safeId}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 20000,
        confirmTimeoutMs: 22000,
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeToDistributors(
  uid: string,
  isAdmin: boolean,
  onDistributors: (items: Distributor[]) => void,
  onError?: (errMsg: string) => void
): Unsubscribe {
  const path = 'distributors';
  const colRef = collection(db, 'distributors');

  if (isAdmin) {
    return subscribeResilientSnapshot(
      query(colRef, limit(500)),
      (snap) => {
        onError?.('');
        onDistributors(snap.docs.map((d) => mapDistributorDoc(d)));
      },
      (err) => {
        console.error(`Firestore admin distributors listener warning (${path}):`, err);
        onError?.(formatFirestorePermissionError(err));
      }
    );
  }

  let verifiedDocs: Distributor[] = [];
  let legacyVerifiedDocs: Distributor[] = [];
  let ownedDocs: Distributor[] = [];

  const emitMerged = () => {
    const map = new Map<string, Distributor>();
    for (const d of [...legacyVerifiedDocs, ...verifiedDocs, ...ownedDocs]) {
      if (d.ownerUid === uid || isApprovedActiveDistributor(d)) {
        map.set(d.id, d);
      }
    }
    onDistributors(Array.from(map.values()));
  };

  const u1 = subscribeResilientSnapshot(
    query(colRef, where('kycStatus', '==', 'verified'), limit(150)),
    (snap) => {
      onError?.('');
      verifiedDocs = snap.docs.map((d) => mapDistributorDoc(d));
      emitMerged();
    },
    (err) => {
      console.error(`Firestore distributors listener warning (${path}):`, err);
      onError?.(formatFirestorePermissionError(err));
    }
  );

  const u2 = subscribeResilientSnapshot(
    query(colRef, where('ownerUid', '==', uid), limit(5)),
    (snap) => {
      ownedDocs = snap.docs.map((d) => mapDistributorDoc(d));
      emitMerged();
    },
    (err) => {
      console.error(`Firestore owned distributor listener warning (${path}):`, err);
    }
  );

  const u3 = subscribeResilientSnapshot(
    query(colRef, where('verified', '==', true), limit(150)),
    (snap) => {
      legacyVerifiedDocs = snap.docs.map((d) => mapDistributorDoc(d));
      emitMerged();
    },
    () => undefined
  );

  return () => {
    u1();
    u2();
    u3();
  };
}

function isMissingIndexError(err: unknown): boolean {
  const code = (err as { code?: string })?.code || '';
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return code === 'failed-precondition' || msg.includes('index');
}

/**
 * Real-time subscription across verified active retailer shops in Firestore (District-level discovery, NOT 15KM radius).
 * Uses guaranteed single-field Firestore indexes (no orderBy(documentId()) composite index dependency).
 */
export function subscribeToDistrictRetailerShops(
  onShops: (shops: Shop[]) => void,
  onError?: (errMsg: string) => void,
  onRawShops?: (rawShops: Shop[]) => void
): Unsubscribe {
  const path = 'shops';
  const colRef = collection(db, 'shops');
  let kycVerified: Shop[] = [];
  let flagVerified: Shop[] = [];
  let err1: string | null = null;
  let err2: string | null = null;

  const emit = () => {
    const rawMap = new Map<string, Shop>();
    const approvedMap = new Map<string, Shop>();
    for (const s of [...flagVerified, ...kycVerified]) {
      rawMap.set(s.id, s);
      if (isApprovedActiveRetailer(s)) {
        approvedMap.set(s.id, s);
      }
    }
    onRawShops?.(Array.from(rawMap.values()));
    onShops(Array.from(approvedMap.values()));
  };

  const emitError = () => {
    // Only report an error if both listeners failed or the primary kycStatus listener failed without verified fallback data
    if (err1 && err2) {
      onError?.(err1);
    } else if (err1 && flagVerified.length === 0) {
      onError?.(err1);
    } else if (err2 && kycVerified.length === 0) {
      onError?.(err2);
    } else {
      onError?.('');
    }
  };

  const u1 = subscribeResilientSnapshot(
    query(colRef, where('kycStatus', '==', 'verified'), limit(500)),
    (snap) => {
      err1 = null;
      kycVerified = snap.docs.map((d) => mapVerifiedShopRow(d));
      emit();
      emitError();
    },
    (err) => {
      console.error(`Firestore district retailers listener warning (${path}):`, err);
      err1 = formatFirestorePermissionError(err);
      emitError();
    }
  );

  const u2 = subscribeResilientSnapshot(
    query(colRef, where('verified', '==', true), limit(500)),
    (snap) => {
      err2 = null;
      flagVerified = snap.docs.map((d) => mapVerifiedShopRow(d));
      emit();
      emitError();
    },
    (err) => {
      console.error(`Firestore verified retailers listener warning (${path}):`, err);
      err2 = formatFirestorePermissionError(err);
      emitError();
    }
  );

  return () => {
    u1();
    u2();
  };
}

export interface DistrictRetailerPageResult {
  shops: Shop[];
  kycCursor: QueryDocumentSnapshot<DocumentData> | null;
  flagCursor: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}

/**
 * Cursor-paginated Firestore fetch for approved, active retailer shops.
 * Automatically falls back to single-field queries if composite documentId indexes are unavailable.
 */
export async function fetchVerifiedRetailerShopsPage(options?: {
  pageSize?: number;
  kycCursor?: QueryDocumentSnapshot<DocumentData> | null;
  flagCursor?: QueryDocumentSnapshot<DocumentData> | null;
}): Promise<DistrictRetailerPageResult> {
  const pageSize = Math.min(250, Math.max(20, Number(options?.pageSize || 120)));
  const colRef = collection(db, 'shops');
  const map = new Map<string, Shop>();

  let nextKycCursor: QueryDocumentSnapshot<DocumentData> | null = options?.kycCursor ?? null;
  let nextFlagCursor: QueryDocumentSnapshot<DocumentData> | null = options?.flagCursor ?? null;
  let kycHasMore = false;
  let flagHasMore = false;

  try {
    const kycQuery = options?.kycCursor
      ? query(
          colRef,
          where('kycStatus', '==', 'verified'),
          orderBy(documentId()),
          startAfter(options.kycCursor),
          limit(pageSize)
        )
      : query(
          colRef,
          where('kycStatus', '==', 'verified'),
          orderBy(documentId()),
          limit(pageSize)
        );
    const kycSnap = await getDocs(kycQuery);
    kycHasMore = kycSnap.docs.length === pageSize;
    if (kycSnap.docs.length > 0) {
      nextKycCursor = kycSnap.docs[kycSnap.docs.length - 1];
      for (const d of kycSnap.docs) {
        const mapped = mapVerifiedShopRow(d);
        if (isApprovedActiveRetailer(mapped)) {
          map.set(mapped.id, mapped);
        }
      }
    }
  } catch (err) {
    if (isMissingIndexError(err)) {
      try {
        const fallbackSnap = await getDocs(
          query(colRef, where('kycStatus', '==', 'verified'), limit(500))
        );
        kycHasMore = false;
        for (const d of fallbackSnap.docs) {
          const mapped = mapVerifiedShopRow(d);
          if (isApprovedActiveRetailer(mapped)) {
            map.set(mapped.id, mapped);
          }
        }
      } catch (fallbackErr) {
        console.error('Fallback verified retailers (kycStatus) fetch warning:', fallbackErr);
      }
    } else {
      console.error('Paginated verified retailers (kycStatus) fetch warning:', err);
    }
  }

  try {
    const flagQuery = options?.flagCursor
      ? query(
          colRef,
          where('verified', '==', true),
          orderBy(documentId()),
          startAfter(options.flagCursor),
          limit(pageSize)
        )
      : query(
          colRef,
          where('verified', '==', true),
          orderBy(documentId()),
          limit(pageSize)
        );
    const flagSnap = await getDocs(flagQuery);
    flagHasMore = flagSnap.docs.length === pageSize;
    if (flagSnap.docs.length > 0) {
      nextFlagCursor = flagSnap.docs[flagSnap.docs.length - 1];
      for (const d of flagSnap.docs) {
        const mapped = mapVerifiedShopRow(d);
        if (isApprovedActiveRetailer(mapped)) {
          map.set(mapped.id, mapped);
        }
      }
    }
  } catch (err) {
    if (isMissingIndexError(err)) {
      try {
        const fallbackFlagSnap = await getDocs(
          query(colRef, where('verified', '==', true), limit(500))
        );
        flagHasMore = false;
        for (const d of fallbackFlagSnap.docs) {
          const mapped = mapVerifiedShopRow(d);
          if (isApprovedActiveRetailer(mapped)) {
            map.set(mapped.id, mapped);
          }
        }
      } catch {
        // Non-fatal fallback if verified flag query is unavailable
      }
    }
  }

  return {
    shops: Array.from(map.values()),
    kycCursor: nextKycCursor,
    flagCursor: nextFlagCursor,
    hasMore: kycHasMore || flagHasMore,
  };
}

/**
 * Targeted indexed query for a distributor's exact state + district.
 * Safely degrades to single-field verified queries if composite indexes are unavailable
 * or if stored retailer district/state spelling differs from exact query string.
 */
export async function fetchTargetedDistrictRetailerShops(
  stateName?: string,
  districtName?: string,
  maxRows = 250
): Promise<Shop[]> {
  const safeDistrict = cleanString(districtName || '', 80);
  const safeState = cleanString(stateName || '', 80);
  if (!safeDistrict) return [];

  const colRef = collection(db, 'shops');
  const map = new Map<string, Shop>();
  const rowLimit = Math.min(300, Math.max(25, maxRows));

  const titleCase = (val: string) =>
    val
      .trim()
      .replace(/\s+/g, ' ')
      .split(' ')
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
      .join(' ');

  const districtCandidates = Array.from(
    new Set([
      safeDistrict,
      titleCase(safeDistrict),
      safeDistrict.toLowerCase(),
      safeDistrict.toUpperCase(),
    ])
  ).filter(Boolean);

  const stateCandidates = safeState
    ? Array.from(new Set([safeState, titleCase(safeState)])).filter(Boolean)
    : [''];

  let compositeIndexFailed = false;

  for (const distVal of districtCandidates.slice(0, 3)) {
    for (const stateVal of stateCandidates.slice(0, 2)) {
      try {
        const q = stateVal
          ? query(
              colRef,
              where('kycStatus', '==', 'verified'),
              where('state', '==', stateVal),
              where('district', '==', distVal),
              limit(rowLimit)
            )
          : query(
              colRef,
              where('kycStatus', '==', 'verified'),
              where('district', '==', distVal),
              limit(rowLimit)
            );
        const snap = await getDocs(q);
        for (const d of snap.docs) {
          const mapped = mapVerifiedShopRow(d);
          if (isApprovedActiveRetailer(mapped)) {
            map.set(mapped.id, mapped);
          }
        }
      } catch (err) {
        if (isMissingIndexError(err)) {
          compositeIndexFailed = true;
        }
      }
    }
  }

  // Fallback to guaranteed single-field verified queries if composite indexes are missing
  // or if exact string match returned 0 rows (e.g. retailer stored district inside city/address/pincode or different casing).
  if (compositeIndexFailed || map.size === 0) {
    try {
      const kycSnap = await getDocs(
        query(colRef, where('kycStatus', '==', 'verified'), limit(500))
      );
      for (const d of kycSnap.docs) {
        const mapped = mapVerifiedShopRow(d);
        if (isApprovedActiveRetailer(mapped)) {
          map.set(mapped.id, mapped);
        }
      }
    } catch (err) {
      console.error('Targeted district retailers kyc fallback warning:', err);
    }

    try {
      const flagSnap = await getDocs(
        query(colRef, where('verified', '==', true), limit(500))
      );
      for (const d of flagSnap.docs) {
        const mapped = mapVerifiedShopRow(d);
        if (isApprovedActiveRetailer(mapped)) {
          map.set(mapped.id, mapped);
        }
      }
    } catch {
      // Non-fatal fallback
    }
  }

  return Array.from(map.values());
}

function sanitizeDistributorPhotoUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:image/')) {
    if (trimmed.length > 65000 || !trimmed.includes(';base64,')) return '';
    return trimmed;
  }
  return trimmed.slice(0, 2048);
}

export function normalizeDistributorProductMedia(
  product: Pick<
    DistributorProduct,
    'photoUrl' | 'photoUrls' | 'bgMode' | 'aiPhotoshootUsed' | 'photoshootStatus'
  >
) {
  const MAX_INLINE_BUDGET = 620000;
  let remaining = MAX_INLINE_BUDGET;

  const rawUrls = Array.isArray(product.photoUrls)
    ? product.photoUrls
        .map((u) => sanitizeDistributorPhotoUrl(u))
        .filter((u): u is string => u.length > 0)
        .slice(0, 12)
    : [];

  const cleanPhotoUrls: string[] = [];
  for (const u of rawUrls) {
    if (u.startsWith('data:image/')) {
      if (u.length <= remaining) {
        remaining -= u.length;
        cleanPhotoUrls.push(u);
      }
    } else {
      cleanPhotoUrls.push(u);
    }
  }

  let cleanPhoto = sanitizeDistributorPhotoUrl(product.photoUrl);
  if (!cleanPhoto && cleanPhotoUrls[0]) {
    cleanPhoto = cleanPhotoUrls[0];
  } else if (cleanPhoto.startsWith('data:image/') && !cleanPhotoUrls.includes(cleanPhoto)) {
    if (cleanPhoto.length > remaining && cleanPhotoUrls[0]) {
      cleanPhoto = cleanPhotoUrls[0];
    }
  }

  const bgMode =
    product.bgMode === 'white' || product.bgMode === 'transparent' || product.bgMode === 'original'
      ? product.bgMode
      : undefined;
  const aiPhotoshootUsed =
    typeof product.aiPhotoshootUsed === 'boolean' ? product.aiPhotoshootUsed : undefined;
  const photoshootStatus =
    product.photoshootStatus === 'none' ||
    product.photoshootStatus === 'studio-enhanced' ||
    product.photoshootStatus === 'ai-generated'
      ? product.photoshootStatus
      : undefined;

  return {
    cleanPhoto,
    cleanPhotoUrls,
    bgMode,
    aiPhotoshootUsed,
    photoshootStatus,
  };
}

export async function addDistributorProduct(product: DistributorProduct) {
  const safeDistId = cleanId(product.distributorId);
  const safeProdId = cleanId(product.id);
  const path = `distributors/${safeDistId}/products/${safeProdId}`;
  try {
    const currentUser = auth.currentUser;
    if (!currentUser || currentUser.isAnonymous) {
      throw new Error('Authentication required before adding wholesale products.');
    }
    const safeName = cleanString(product.name, 120);
    if (safeName.length < 2) {
      throw new Error('Product name must be at least 2 characters.');
    }
    const media = normalizeDistributorProductMedia(product);
    const payload: Record<string, unknown> = {
      id: safeProdId,
      distributorId: safeDistId,
      ownerUid: cleanId(product.ownerUid || currentUser.uid),
      categoryId: cleanString(product.categoryId, 60) || 'other',
      categoryLabel: cleanString(product.categoryLabel, 100) || 'Other',
      name: safeName,
      brand: cleanString(product.brand || '', 80),
      unit: cleanString(product.unit || 'Piece', 24) || 'Piece',
      minOrderQty: Math.max(1, Number(product.minOrderQty) || 1),
      wholesalePrice: Math.max(0, Number(product.wholesalePrice) || 0),
      stock: Math.max(0, Number(product.stock) || 0),
      gstPercent: Math.min(28, Math.max(0, Number(product.gstPercent) || 0)),
      description: cleanString(product.description || '', 500),
      listed: Boolean(product.listed),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (product.barcode && product.barcode.trim()) {
      payload.barcode = cleanString(product.barcode, 64);
    }
    if (product.sku && product.sku.trim()) {
      payload.sku = cleanString(product.sku, 64);
    }
    if (product.barcodeFormat && product.barcodeFormat.trim()) {
      payload.barcodeFormat = cleanString(product.barcodeFormat, 32);
    }
    if (product.basePrice !== undefined && Number.isFinite(product.basePrice)) {
      payload.basePrice = Math.max(0, Number(product.basePrice));
    }
    if (product.gstAmount !== undefined && Number.isFinite(product.gstAmount)) {
      payload.gstAmount = Math.max(0, Number(product.gstAmount));
    }
    if (product.finalPrice !== undefined && Number.isFinite(product.finalPrice)) {
      payload.finalPrice = Math.max(0, Number(product.finalPrice));
    }
    if (product.gstMode === 'exclusive' || product.gstMode === 'inclusive') {
      payload.gstMode = product.gstMode;
    }
    if (typeof product.gstInclusive === 'boolean') {
      payload.gstInclusive = product.gstInclusive;
    }
    if (product.gstClassification && product.gstClassification.trim()) {
      payload.gstClassification = cleanString(product.gstClassification, 100);
    }
    if (product.hsnCode && product.hsnCode.trim()) {
      payload.hsnCode = cleanString(product.hsnCode, 16);
    }
    if (media.cleanPhoto) {
      payload.photoUrl = media.cleanPhoto;
    }
    if (media.cleanPhotoUrls.length > 0) {
      payload.photoUrls = media.cleanPhotoUrls;
    }
    if (media.bgMode) {
      payload.bgMode = media.bgMode;
    }
    if (media.aiPhotoshootUsed !== undefined) {
      payload.aiPhotoshootUsed = media.aiPhotoshootUsed;
    }
    if (media.photoshootStatus) {
      payload.photoshootStatus = media.photoshootStatus;
    }
    const prodRef = doc(db, 'distributors', safeDistId, 'products', safeProdId);
    let hasAttemptedCreate = false;
    await executeFirestoreWithRetry(
      async () => {
        if (hasAttemptedCreate) {
          const existingOnRetry = await getDocFromServer(prodRef).catch(() => null);
          if (existingOnRetry?.exists()) {
            return;
          }
        }
        hasAttemptedCreate = true;
        await setDoc(prodRef, payload);
      },
      {
        operationKey: `addDistProd:${safeDistId}:${safeProdId}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 22000,
        confirmTimeoutMs: 26000,
        verifyServerWritten: async () => {
          const snap = await getDocFromServer(prodRef);
          return snap.exists();
        },
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateDistributorProduct(product: DistributorProduct) {
  const safeDistId = cleanId(product.distributorId);
  const safeProdId = cleanId(product.id);
  const path = `distributors/${safeDistId}/products/${safeProdId}`;
  try {
    const currentUser = auth.currentUser;
    if (!currentUser || currentUser.isAnonymous) {
      throw new Error('Authentication required before updating wholesale products.');
    }
    const prodRef = doc(db, 'distributors', safeDistId, 'products', safeProdId);
    const existingSnap = await executeFirestoreWithRetry(
      () => getDoc(prodRef),
      {
        operationKey: `getDistProdForUpdate:${safeDistId}:${safeProdId}`,
        requireAuth: true,
        maxRetries: 3,
        timeoutMs: 15000,
      }
    );
    if (!existingSnap.exists()) {
      await addDistributorProduct(product);
      return;
    }

    const beforeUpdatedAtMicros = getFirestoreTimestampMicros(existingSnap.data()?.updatedAt);
    const safeName = cleanString(product.name, 120);
    if (safeName.length < 2) {
      throw new Error('Product name must be at least 2 characters.');
    }
    const media = normalizeDistributorProductMedia(product);
    const payload: Record<string, unknown> = {
      categoryId: cleanString(product.categoryId, 60) || 'other',
      categoryLabel: cleanString(product.categoryLabel, 100) || 'Other',
      name: safeName,
      brand: cleanString(product.brand || '', 80),
      barcode: cleanString(product.barcode || '', 64),
      sku: cleanString(product.sku || '', 64),
      barcodeFormat: cleanString(product.barcodeFormat || '', 32),
      unit: cleanString(product.unit || 'Piece', 24) || 'Piece',
      minOrderQty: Math.max(1, Number(product.minOrderQty) || 1),
      wholesalePrice: Math.max(0, Number(product.wholesalePrice) || 0),
      stock: Math.max(0, Number(product.stock) || 0),
      gstPercent: Math.min(28, Math.max(0, Number(product.gstPercent) || 0)),
      description: cleanString(product.description || '', 500),
      photoUrl: media.cleanPhoto,
      photoUrls: media.cleanPhotoUrls,
      listed: Boolean(product.listed),
      updatedAt: serverTimestamp(),
    };
    if (media.bgMode) {
      payload.bgMode = media.bgMode;
    }
    if (media.aiPhotoshootUsed !== undefined) {
      payload.aiPhotoshootUsed = media.aiPhotoshootUsed;
    }
    if (media.photoshootStatus) {
      payload.photoshootStatus = media.photoshootStatus;
    }
    if (!existingSnap.data()?.createdAt) {
      payload.createdAt = serverTimestamp();
    } else {
      payload.createdAt = existingSnap.data()?.createdAt;
    }
    if (product.basePrice !== undefined && Number.isFinite(product.basePrice)) {
      payload.basePrice = Math.max(0, Number(product.basePrice));
    }
    if (product.gstAmount !== undefined && Number.isFinite(product.gstAmount)) {
      payload.gstAmount = Math.max(0, Number(product.gstAmount));
    }
    if (product.finalPrice !== undefined && Number.isFinite(product.finalPrice)) {
      payload.finalPrice = Math.max(0, Number(product.finalPrice));
    }
    if (product.gstMode === 'exclusive' || product.gstMode === 'inclusive') {
      payload.gstMode = product.gstMode;
    }
    if (typeof product.gstInclusive === 'boolean') {
      payload.gstInclusive = product.gstInclusive;
    }
    if (product.gstClassification !== undefined) {
      payload.gstClassification = cleanString(product.gstClassification, 100);
    }
    if (product.hsnCode !== undefined) {
      payload.hsnCode = cleanString(product.hsnCode, 16);
    }
    await executeFirestoreWithRetry(
      () => updateDoc(prodRef, payload),
      {
        operationKey: `updateDistProd:${safeDistId}:${safeProdId}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 22000,
        confirmTimeoutMs: 26000,
        verifyServerWritten: async () => {
          const snap = await getDocFromServer(prodRef);
          if (!snap.exists()) return false;
          if (beforeUpdatedAtMicros === 0) return true;
          return getFirestoreTimestampMicros(snap.data()?.updatedAt) > beforeUpdatedAtMicros;
        },
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteDistributorProduct(distributorId: string, productId: string) {
  const safeDistId = cleanId(distributorId);
  const safeProdId = cleanId(productId);
  const path = `distributors/${safeDistId}/products/${safeProdId}`;
  try {
    const prodRef = doc(db, 'distributors', safeDistId, 'products', safeProdId);
    await executeFirestoreWithRetry(
      () => deleteDoc(prodRef),
      {
        operationKey: `deleteDistProd:${safeDistId}:${safeProdId}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 20000,
        confirmTimeoutMs: 22000,
        verifyServerWritten: async () => {
          const snap = await getDocFromServer(prodRef);
          return !snap.exists();
        },
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeToDistributorProducts(
  distributorId: string,
  ownerUid: string | null,
  isOwner: boolean,
  onProducts: (items: DistributorProduct[]) => void
): Unsubscribe {
  const safeDistId = cleanId(distributorId);
  const path = `distributors/${safeDistId}/products`;
  const colRef = collection(db, 'distributors', safeDistId, 'products');
  const q =
    isOwner && ownerUid
      ? query(colRef, where('ownerUid', '==', ownerUid), limit(250))
      : query(colRef, where('listed', '==', true), limit(250));

  return subscribeResilientSnapshot(
    q,
    (snap) => {
      onProducts(snap.docs.map((d) => mapDistributorProductDoc(safeDistId, d)));
    },
    (err) => {
      console.error(`Firestore distributor products listener warning (${path}):`, err);
    }
  );
}

export async function fetchDistributorProducts(distributorId: string): Promise<DistributorProduct[]> {
  const safeDistId = cleanId(distributorId);
  const path = `distributors/${safeDistId}/products`;
  try {
    const q = query(
      collection(db, 'distributors', safeDistId, 'products'),
      where('listed', '==', true),
      limit(250)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDistributorProductDoc(safeDistId, d));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createWholesaleOrderAndNotify(order: WholesaleOrder) {
  const safeOrderId = cleanId(order.id);
  const path = `wholesaleOrders/${safeOrderId}`;
  try {
    const payload = buildWholesaleOrderFirestorePayload(order, {
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const orderRef = doc(db, 'wholesaleOrders', safeOrderId);
    let hasAttemptedCreate = false;
    await executeFirestoreWithRetry(
      async () => {
        if (hasAttemptedCreate) {
          const existingOnRetry = await getDocFromServer(orderRef).catch(() => null);
          if (existingOnRetry?.exists()) return;
        }
        hasAttemptedCreate = true;
        await setDoc(orderRef, payload);
      },
      {
        operationKey: `createWholesaleOrder:${safeOrderId}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 22000,
        confirmTimeoutMs: 24000,
        verifyServerWritten: async () => {
          const snap = await getDocFromServer(orderRef);
          return snap.exists();
        },
      }
    );

    const preview = order.items.map((i) => `${i.name} × ${i.quantity}`).join(', ');
    const notifId = cleanId(`notif_ws_${safeOrderId}_${Date.now()}`);
    const notifTitle = cleanString(`New Wholesale Order ${safeOrderId}`, 118);
    const notifBody = cleanString(
      `${order.shopName || 'Retailer'} (${order.district || ''}): ${preview} · ₹${Number(order.totalAmount || 0).toLocaleString('en-IN')}`,
      295
    );
    const notifPayload = stripUndefinedDeep({
      id: notifId,
      recipientUid: cleanId(order.distributorOwnerUid),
      senderUid: cleanId(order.retailerUid),
      orderId: safeOrderId,
      shopId: cleanId(order.shopId),
      title: notifTitle,
      body: notifBody,
      type: 'new_order',
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    assertNoUndefinedDeep(notifPayload, `notifications/${notifId}`);
    void setDoc(doc(db, 'notifications', notifId), notifPayload).catch((notifErr) => {
      console.warn('Wholesale order notification delivery warning:', notifErr);
    });
    void dispatchOrderPushNotification({
      recipientUid: cleanId(order.distributorOwnerUid),
      recipientRole: 'distributor',
      title: notifTitle,
      body: notifBody,
      orderId: safeOrderId,
      shopId: cleanId(order.shopId),
      type: 'new_order',
    });
    void dispatchOrderPushNotification({
      recipientUid: 'admin',
      recipientRole: 'admin',
      title: notifTitle,
      body: cleanString(`${notifBody} -> ${order.distributorCompanyName || 'Distributor'}`, 295),
      orderId: safeOrderId,
      shopId: cleanId(order.shopId),
      type: 'new_order',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateWholesaleOrderStatusAndNotify(params: {
  order: WholesaleOrder;
  senderUid: string;
  nextStatus: WholesaleOrderStatus;
  nextTimeline: WholesaleOrderTimelineStep[];
  dispatchNote?: string;
}) {
  const safeOrderId = cleanId(params.order.id);
  const path = `wholesaleOrders/${safeOrderId}`;
  try {
    const updateBody = buildWholesaleStatusUpdatePayload({
      nextStatus: params.nextStatus,
      nextTimeline: params.nextTimeline,
      dispatchNote: params.dispatchNote,
      updatedAt: serverTimestamp(),
    });

    await executeFirestoreWithRetry(
      () => updateDoc(doc(db, 'wholesaleOrders', safeOrderId), updateBody),
      {
        operationKey: `wholesaleOrderStatus:${safeOrderId}:${params.nextStatus}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 20000,
        confirmTimeoutMs: 24000,
      }
    );

    const notifId = cleanId(`notif_ws_${safeOrderId}_${Date.now()}`);
    const distName = params.order.distributorCompanyName || 'Distributor';
    let detailMsg = `${distName} updated your wholesale order to "${params.nextStatus}".`;
    if (params.nextStatus === 'Accepted') {
      detailMsg = `${distName} accepted wholesale order ${safeOrderId} (₹${Number(params.order.totalAmount || 0).toLocaleString('en-IN')}).`;
    } else if (params.nextStatus === 'Dispatched') {
      detailMsg = `${distName} dispatched wholesale order ${safeOrderId}${params.dispatchNote ? ` (${params.dispatchNote})` : ''}.`;
    } else if (params.nextStatus === 'Completed') {
      detailMsg = `Wholesale order ${safeOrderId} from ${distName} has been delivered & completed.`;
    } else if (params.nextStatus === 'Rejected') {
      detailMsg = `${distName} rejected wholesale order ${safeOrderId}${params.dispatchNote ? `: ${params.dispatchNote}` : '.'}`;
    }

    const statusTitle = cleanString(`Wholesale Order ${safeOrderId}: ${params.nextStatus}`, 118);
    const statusBody = cleanString(detailMsg, 295);
    const notifPayload = stripUndefinedDeep({
      id: notifId,
      recipientUid: cleanId(params.order.retailerUid),
      senderUid: cleanId(params.senderUid),
      orderId: safeOrderId,
      shopId: cleanId(params.order.shopId),
      title: statusTitle,
      body: statusBody,
      type: 'status_update',
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    assertNoUndefinedDeep(notifPayload, `notifications/${notifId}`);
    void setDoc(doc(db, 'notifications', notifId), notifPayload).catch((notifErr) => {
      console.warn('Wholesale status notification delivery warning:', notifErr);
    });
    void dispatchOrderPushNotification({
      recipientUid: cleanId(params.order.retailerUid),
      recipientRole: 'retailer',
      title: statusTitle,
      body: statusBody,
      orderId: safeOrderId,
      shopId: cleanId(params.order.shopId),
      type: 'status_update',
    });
    if (params.nextStatus === 'Completed' || params.nextStatus === 'Rejected') {
      void dispatchOrderPushNotification({
        recipientUid: 'admin',
        recipientRole: 'admin',
        title: statusTitle,
        body: statusBody,
        orderId: safeOrderId,
        shopId: cleanId(params.order.shopId),
        type: 'status_update',
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeToWholesaleOrders(
  uid: string,
  isAdmin: boolean,
  roleHint: UserRole,
  onOrders: (orders: WholesaleOrder[]) => void,
  onError?: (errMsg: string) => void
): Unsubscribe {
  const path = 'wholesaleOrders';
  const colRef = collection(db, 'wholesaleOrders');

  if (isAdmin) {
    return subscribeResilientSnapshot(
      query(colRef, limit(500)),
      (snap) => {
        onError?.('');
        onOrders(snap.docs.map((d) => mapWholesaleOrderDoc(d)));
      },
      (err) => {
        console.error(`Firestore admin wholesaleOrders warning (${path}):`, err);
        onError?.(formatFirestorePermissionError(err));
      }
    );
  }

  if (roleHint === 'distributor') {
    return subscribeResilientSnapshot(
      query(colRef, where('distributorOwnerUid', '==', uid), limit(80)),
      (snap) => {
        onError?.('');
        onOrders(snap.docs.map((d) => mapWholesaleOrderDoc(d)));
      },
      (err) => {
        console.error(`Firestore distributor wholesaleOrders warning (${path}):`, err);
      }
    );
  }

  if (roleHint === 'retailer') {
    return subscribeResilientSnapshot(
      query(colRef, where('retailerUid', '==', uid), limit(80)),
      (snap) => {
        onError?.('');
        onOrders(snap.docs.map((d) => mapWholesaleOrderDoc(d)));
      },
      (err) => {
        console.error(`Firestore retailer wholesaleOrders warning (${path}):`, err);
      }
    );
  }

  onOrders([]);
  return () => {};
}
