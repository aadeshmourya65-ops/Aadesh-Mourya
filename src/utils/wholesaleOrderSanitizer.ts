import {
  WholesaleOrder,
  WholesaleOrderItem,
  WholesaleOrderStatus,
  WholesaleOrderTimelineStep,
} from '../types/opm';

const cleanText = (val: unknown, maxLen: number): string =>
  String(val ?? '').trim().slice(0, maxLen);

const cleanSafeId = (val: unknown): string => {
  const sanitized = String(val ?? '')
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 128);
  return sanitized;
};

const safeNonNegNumber = (val: unknown, fallback = 0): number => {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return num;
};

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Recursively removes keys with `undefined` values from plain objects and
 * removes `undefined` elements from arrays, while preserving Firebase SDK
 * class sentinels such as `FieldValue` (`serverTimestamp()`), `Timestamp`,
 * and `Date` instances untouched.
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    const cleaned: unknown[] = [];
    for (const item of value) {
      if (item !== undefined) {
        cleaned.push(stripUndefinedDeep(item));
      }
    }
    return cleaned as unknown as T;
  }

  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) continue;
      out[k] = stripUndefinedDeep(v);
    }
    return out as T;
  }

  return value;
}

/**
 * Runtime invariant check ensuring no `undefined` exists anywhere inside
 * plain objects or arrays prior to calling Firestore `setDoc` / `updateDoc`.
 */
export function assertNoUndefinedDeep(value: unknown, path = 'payload'): void {
  if (value === undefined) {
    throw new Error(`Invalid Firestore payload: unsupported undefined value at ${path}`);
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      assertNoUndefinedDeep(value[i], `${path}[${i}]`);
    }
    return;
  }
  if (isPlainObject(value)) {
    for (const [key, entry] of Object.entries(value)) {
      if (entry === undefined) {
        throw new Error(`Invalid Firestore payload: unsupported undefined field "${path}.${key}"`);
      }
      assertNoUndefinedDeep(entry, `${path}.${key}`);
    }
  }
}

export function sanitizeWholesaleOrderItem(raw: WholesaleOrderItem): WholesaleOrderItem {
  const item: WholesaleOrderItem = {
    productId: cleanSafeId(raw.productId) || `prod_${Date.now()}`,
    name: cleanText(raw.name, 120) || 'Wholesale Item',
    categoryLabel: cleanText(raw.categoryLabel, 100) || 'Other',
    unit: cleanText(raw.unit, 24) || 'Unit',
    wholesalePrice: safeNonNegNumber(raw.wholesalePrice),
    quantity: Math.max(1, Math.floor(safeNonNegNumber(raw.quantity, 1))),
    gstPercent: Math.min(28, safeNonNegNumber(raw.gstPercent)),
    lineSubtotal: safeNonNegNumber(raw.lineSubtotal),
    lineGst: safeNonNegNumber(raw.lineGst),
    lineTotal: safeNonNegNumber(raw.lineTotal),
  };

  if (raw.basePrice !== undefined && Number.isFinite(Number(raw.basePrice))) {
    item.basePrice = safeNonNegNumber(raw.basePrice);
  }
  if (raw.finalPrice !== undefined && Number.isFinite(Number(raw.finalPrice))) {
    item.finalPrice = safeNonNegNumber(raw.finalPrice);
  }
  if (typeof raw.gstInclusive === 'boolean') {
    item.gstInclusive = raw.gstInclusive;
  }
  const hsn = cleanText(raw.hsnCode, 16);
  if (hsn) {
    item.hsnCode = hsn;
  }
  if (raw.lineCgst !== undefined && Number.isFinite(Number(raw.lineCgst))) {
    item.lineCgst = safeNonNegNumber(raw.lineCgst);
  }
  if (raw.lineSgst !== undefined && Number.isFinite(Number(raw.lineSgst))) {
    item.lineSgst = safeNonNegNumber(raw.lineSgst);
  }
  if (raw.lineIgst !== undefined && Number.isFinite(Number(raw.lineIgst))) {
    item.lineIgst = safeNonNegNumber(raw.lineIgst);
  }

  return stripUndefinedDeep(item);
}

export function sanitizeWholesaleTimeline(
  timeline: WholesaleOrderTimelineStep[]
): WholesaleOrderTimelineStep[] {
  const validKeys = new Set(['placed', 'accepted', 'processing', 'dispatched', 'completed']);
  return (Array.isArray(timeline) ? timeline : [])
    .filter((step) => Boolean(step))
    .slice(0, 6)
    .map((step) => ({
      key: validKeys.has(step.key) ? step.key : 'placed',
      label: cleanText(step.label, 40) || 'New Order',
      timestamp: cleanText(step.timestamp, 40),
      completed: Boolean(step.completed),
      active: Boolean(step.active),
    }));
}

export interface WholesaleValidationOptions {
  isHi?: boolean;
}

export function validateWholesaleOrderInput(
  order: WholesaleOrder,
  opts?: WholesaleValidationOptions
): string | null {
  const isHi = Boolean(opts?.isHi);
  if (!order) {
    return isHi ? 'थोक ऑर्डर विवरण उपलब्ध नहीं है।' : 'Wholesale order details are missing.';
  }
  if (!cleanSafeId(order.id)) {
    return isHi ? 'ऑर्डर आईडी अमान्य है।' : 'Order ID is missing or invalid.';
  }
  if (!cleanSafeId(order.retailerUid)) {
    return isHi
      ? 'खुदरा विक्रेता खाता प्रमाणित नहीं है। कृपया पुनः लॉगिन करें।'
      : 'Retailer account UID is missing. Please sign in again.';
  }
  if (!cleanSafeId(order.shopId) || !cleanText(order.shopName, 120)) {
    return isHi
      ? 'कृपया थोक ऑर्डर देने से पहले अपनी दुकान चुनें।'
      : 'Shop ID or shop name is missing.';
  }
  if (!cleanText(order.shopOwnerName, 100)) {
    return isHi ? 'दुकान मालिक का नाम आवश्यक है।' : 'Shop owner name is required.';
  }
  if (!cleanText(order.retailerPhone, 24)) {
    return isHi ? 'खुदरा विक्रेता का मोबाइल नंबर आवश्यक है।' : 'Retailer phone number is required.';
  }
  if (!cleanSafeId(order.distributorId) || !cleanSafeId(order.distributorOwnerUid)) {
    return isHi
      ? 'चयनित वितरक की जानकारी अधूरी है।'
      : 'Selected distributor details are incomplete.';
  }
  if (!cleanText(order.distributorCompanyName, 120) || !cleanText(order.distributorName, 100)) {
    return isHi ? 'वितरक कंपनी का नाम आवश्यक है।' : 'Distributor company name is required.';
  }
  if (!cleanText(order.distributorPhone, 24)) {
    return isHi ? 'वितरक का मोबाइल नंबर आवश्यक है।' : 'Distributor phone number is required.';
  }
  if (!cleanText(order.state, 80) || !cleanText(order.district, 80)) {
    return isHi
      ? 'ऑर्डर के लिए राज्य और जिला आवश्यक हैं।'
      : 'Distributor state and district are required.';
  }
  if (cleanText(order.deliveryAddress, 300).length < 3) {
    return isHi
      ? 'कृपया कम से कम ३ अक्षरों का मान्य डिलीवरी पता दर्ज करें।'
      : 'Please enter a valid delivery address (at least 3 characters).';
  }
  if (!Array.isArray(order.items) || order.items.length === 0) {
    return isHi
      ? 'कृपया कम से कम १ थोक उत्पाद चुनें।'
      : 'Please select at least 1 wholesale product.';
  }
  for (let idx = 0; idx < order.items.length; idx += 1) {
    const it = order.items[idx];
    if (!it || !cleanSafeId(it.productId) || !cleanText(it.name, 120)) {
      return isHi
        ? `उत्पाद #${idx + 1} की आईडी या नाम अधूरा है।`
        : `Product #${idx + 1} is missing ID or name.`;
    }
    if (!Number.isFinite(Number(it.quantity)) || Number(it.quantity) <= 0) {
      return isHi
        ? `"${it.name}" की मात्रा शून्य से अधिक होनी चाहिए।`
        : `Quantity for "${it.name}" must be greater than zero.`;
    }
    if (
      !Number.isFinite(Number(it.wholesalePrice)) ||
      Number(it.wholesalePrice) < 0 ||
      !Number.isFinite(Number(it.lineTotal)) ||
      Number(it.lineTotal) < 0
    ) {
      return isHi
        ? `"${it.name}" का मूल्य अमान्य है।`
        : `Price for "${it.name}" is invalid.`;
    }
  }
  if (
    !Number.isFinite(Number(order.subtotal)) ||
    Number(order.subtotal) < 0 ||
    !Number.isFinite(Number(order.gstAmount)) ||
    Number(order.gstAmount) < 0 ||
    !Number.isFinite(Number(order.totalAmount)) ||
    Number(order.totalAmount) < 0
  ) {
    return isHi
      ? 'कुल राशि की गणना अमान्य है। कृपया आइटम दोबारा जांचें।'
      : 'Order totals are invalid. Please verify cart quantities.';
  }
  if (!Array.isArray(order.timeline) || order.timeline.length === 0) {
    return isHi ? 'ऑर्डर टाइमलाइन अधूरी है।' : 'Order timeline is missing.';
  }
  return null;
}

const VALID_WHOLESALE_STATUSES = new Set<WholesaleOrderStatus>([
  'New Order',
  'Accepted',
  'Processing',
  'Dispatched',
  'Completed',
  'Rejected',
]);

/**
 * Builds the exact Firestore-ready `wholesaleOrders/{orderId}` payload with:
 * - all required schema fields validated
 * - all nested items[] and timeline[] deeply sanitized
 * - optional undefined/blank fields omitted instead of passed as `undefined`
 * - zero `undefined` anywhere in the payload tree
 */
export function buildWholesaleOrderFirestorePayload(
  order: WholesaleOrder,
  timestamps: { createdAt: unknown; updatedAt: unknown }
): Record<string, unknown> {
  const err = validateWholesaleOrderInput(order);
  if (err) {
    throw new Error(err);
  }

  const safeOrderId = cleanSafeId(order.id);
  const sanitizedItems = order.items.slice(0, 40).map(sanitizeWholesaleOrderItem);
  const sanitizedTimeline = sanitizeWholesaleTimeline(order.timeline);

  const payload: Record<string, unknown> = {
    id: safeOrderId,
    retailerUid: cleanSafeId(order.retailerUid),
    shopId: cleanSafeId(order.shopId),
    shopName: cleanText(order.shopName, 120),
    shopOwnerName: cleanText(order.shopOwnerName, 100),
    shopCategory: cleanText(order.shopCategory, 100) || 'Retail Store',
    retailerPhone: cleanText(order.retailerPhone, 24),
    distributorId: cleanSafeId(order.distributorId),
    distributorOwnerUid: cleanSafeId(order.distributorOwnerUid),
    distributorCompanyName: cleanText(order.distributorCompanyName, 120),
    distributorName: cleanText(order.distributorName, 100),
    distributorPhone: cleanText(order.distributorPhone, 24),
    state: cleanText(order.state, 80),
    district: cleanText(order.district, 80),
    deliveryAddress: cleanText(order.deliveryAddress, 300),
    items: sanitizedItems,
    subtotal: safeNonNegNumber(order.subtotal),
    gstAmount: safeNonNegNumber(order.gstAmount),
    totalAmount: safeNonNegNumber(order.totalAmount),
    status: VALID_WHOLESALE_STATUSES.has(order.status) ? order.status : 'New Order',
    timeline: sanitizedTimeline,
    createdAt: timestamps.createdAt,
    updatedAt: timestamps.updatedAt,
  };

  const note = cleanText(order.orderNote, 400);
  if (note) payload.orderNote = note;

  const retGst = cleanText(order.retailerGstin, 20);
  if (retGst) payload.retailerGstin = retGst;

  const distGst = cleanText(order.distributorGstin, 20);
  if (distGst) payload.distributorGstin = distGst;

  if (order.taxType === 'CGST_SGST' || order.taxType === 'IGST') {
    payload.taxType = order.taxType;
  }
  if (order.cgstAmount !== undefined && Number.isFinite(Number(order.cgstAmount))) {
    payload.cgstAmount = safeNonNegNumber(order.cgstAmount);
  }
  if (order.sgstAmount !== undefined && Number.isFinite(Number(order.sgstAmount))) {
    payload.sgstAmount = safeNonNegNumber(order.sgstAmount);
  }
  if (order.igstAmount !== undefined && Number.isFinite(Number(order.igstAmount))) {
    payload.igstAmount = safeNonNegNumber(order.igstAmount);
  }
  const sellerState = cleanText(order.sellerState, 80);
  if (sellerState) payload.sellerState = sellerState;

  const buyerState = cleanText(order.buyerState, 80);
  if (buyerState) payload.buyerState = buyerState;

  const posState = cleanText(order.placeOfSupplyState, 80);
  if (posState) payload.placeOfSupplyState = posState;

  if (typeof order.isInterState === 'boolean') {
    payload.isInterState = order.isInterState;
  }

  const finalPayload = stripUndefinedDeep(payload);
  assertNoUndefinedDeep(finalPayload, `wholesaleOrders/${safeOrderId}`);
  return finalPayload;
}

export function buildWholesaleStatusUpdatePayload(params: {
  nextStatus: WholesaleOrderStatus;
  nextTimeline: WholesaleOrderTimelineStep[];
  dispatchNote?: string;
  updatedAt: unknown;
}): Record<string, unknown> {
  if (!VALID_WHOLESALE_STATUSES.has(params.nextStatus)) {
    throw new Error(`Invalid wholesale order status: ${String(params.nextStatus)}`);
  }
  const sanitizedTimeline = sanitizeWholesaleTimeline(params.nextTimeline);
  if (sanitizedTimeline.length === 0) {
    throw new Error('Wholesale order status update requires a non-empty timeline.');
  }
  const updateBody: Record<string, unknown> = {
    status: params.nextStatus,
    timeline: sanitizedTimeline,
    updatedAt: params.updatedAt,
  };
  if (params.dispatchNote !== undefined) {
    const cleanedNote = cleanText(params.dispatchNote, 400);
    if (cleanedNote) {
      updateBody.dispatchNote = cleanedNote;
    }
  }
  const finalUpdate = stripUndefinedDeep(updateBody);
  assertNoUndefinedDeep(finalUpdate, 'wholesaleOrders.update');
  return finalUpdate;
}
