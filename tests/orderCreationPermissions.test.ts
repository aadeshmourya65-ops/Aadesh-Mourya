import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOrderWritePayload,
  generateUniqueOrderId,
  validateOrderPayloadAgainstRules,
} from '../src/services/firestoreService';
import { computeCustomerOrderGstSummary } from '../src/utils/gstCalculator';
import type { Order } from '../src/types/opm';

function makeBaseOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'OPG185637',
    customerUid: 'WqmJSog1jPNEEsxg0AasYw2maG72',
    retailerUid: 'WqmJSog1jPNEEsxg0AasYw2maG72',
    shopId: 'shop-1796637645658',
    shopName: 'OPM Building Materials',
    shopDistanceKm: 2.4,
    shopRating: 4.5,
    customerName: 'Aadesh Mourya',
    customerPhone: '+919876543210',
    projectName: 'Direct Site Delivery',
    deliveryAddress: 'Main Road, Sector 4, Bareilly, Uttar Pradesh',
    customerLat: 28.367,
    customerLng: 79.4304,
    shopLat: 28.3712,
    shopLng: 79.4381,
    deliveryMode: 'standard',
    items: [
      {
        name: 'UltraTech Weather Plus Cement',
        quantityLabel: '2 Bag',
        amount: 640.62,
        gstPercent: 28,
        gstAmount: 179.38,
        cgstAmount: 89.69,
        sgstAmount: 89.69,
        igstAmount: 0,
        finalAmount: 820,
        gstInclusive: true,
        hsnCode: '252329',
      },
    ],
    subtotal: 640.62,
    gstAmount: 179.38,
    cgstAmount: 89.69,
    sgstAmount: 89.69,
    igstAmount: 0,
    taxType: 'CGST_SGST',
    sellerState: 'Uttar Pradesh',
    buyerState: 'Uttar Pradesh',
    placeOfSupplyState: 'Uttar Pradesh',
    isInterState: false,
    deliveryCharge: 50,
    totalAmount: 870,
    paymentMethod: 'cod',
    paymentStatus: 'cod_due',
    status: 'Pending Acceptance',
    createdAt: 'Just now',
    deliveryPartnerName: 'Shop Dispatch',
    deliveryPartnerPhone: '+919876543210',
    vehicleNumber: 'Assigned at Dispatch',
    liveTrackingActive: false,
    timeline: [
      { key: 'placed', label: 'Order Placed', timestamp: 'Just now', completed: true, active: true },
      { key: 'accepted', label: 'Accepted by Retailer', timestamp: 'Pending', completed: false, active: false },
      { key: 'ready', label: 'Material Ready', timestamp: 'Pending', completed: false, active: false },
      { key: 'out', label: 'Out for Delivery', timestamp: 'Pending', completed: false, active: false },
      { key: 'delivered', label: 'Delivered', timestamp: 'Pending', completed: false, active: false },
    ],
    ...overrides,
  };
}

test('1. OPG185637-shaped order payload passes firestore.rules validation cleanly', () => {
  const order = makeBaseOrder();
  const { safeOrderId, payload } = buildOrderWritePayload(order, {
    timestampSentinel: { __type: 'serverTimestamp' },
  });
  assert.equal(safeOrderId, 'OPG185637');
  const issues = validateOrderPayloadAgainstRules(payload, safeOrderId);
  assert.deepEqual(issues, []);
});

test('2. buildOrderWritePayload clamps boundary values, fills empty required strings, and strips undefined', () => {
  const dirtyOrder = makeBaseOrder({
    shopDistanceKm: 24.5,
    shopRating: 6.2,
    projectName: '   ',
    customerName: '',
    deliveryPartnerName: '',
    vehicleNumber: '',
    items: [
      {
        name: 'Sand',
        quantityLabel: '1 Trolley',
        amount: 3500,
        gstPercent: 5,
        gstAmount: 175,
        hsnCode: undefined,
      },
    ],
    timeline: [
      { key: 'placed', label: 'Order Placed', timestamp: 'Just now', completed: true, active: true },
    ],
  });

  const { safeOrderId, payload } = buildOrderWritePayload(dirtyOrder, {
    timestampSentinel: { __type: 'serverTimestamp' },
  });
  assert.equal(payload.shopDistanceKm, 15);
  assert.equal(payload.shopRating, 5);
  assert.equal(payload.projectName, 'Direct Site Delivery');
  assert.equal(payload.customerName, 'Customer');
  assert.equal(payload.deliveryPartnerName, 'Shop Dispatch');
  assert.equal(payload.vehicleNumber, 'Assigned at Dispatch');
  assert.equal((payload.timeline as unknown[]).length, 5);
  const firstItem = (payload.items as Array<Record<string, unknown>>)[0];
  assert.equal('hsnCode' in firstItem, false, 'hsnCode undefined must be stripped');
  assert.deepEqual(validateOrderPayloadAgainstRules(payload, safeOrderId), []);
});

test('3. computeCustomerOrderGstSummary omits empty/undefined hsnCode', () => {
  const summary = computeCustomerOrderGstSummary({
    cart: [
      {
        name: 'Cement',
        unit: 'Bag',
        pricePerUnit: 400,
        gstPercent: 28,
        quantity: 2,
        hsnCode: undefined,
      },
      {
        name: 'Bricks',
        unit: 'Piece',
        pricePerUnit: 10,
        gstPercent: 12,
        quantity: 100,
        hsnCode: '690410',
      },
    ],
    deliveryCharge: 50,
    sellerState: 'Uttar Pradesh',
    buyerState: 'Uttar Pradesh',
  });
  assert.equal('hsnCode' in summary.lineItems[0], false);
  assert.equal(summary.lineItems[1].hsnCode, '690410');
});

test('4. validateOrderPayloadAgainstRules flags bad coordinates, short address, empty items, and NaN amounts', () => {
  const badOrder = makeBaseOrder({
    deliveryAddress: 'A',
    customerLat: Number.NaN,
    items: [],
  });
  const { safeOrderId, payload } = buildOrderWritePayload(badOrder, {
    timestampSentinel: { __type: 'serverTimestamp' },
  });
  const issues = validateOrderPayloadAgainstRules(payload, safeOrderId);
  assert.ok(issues.some((i) => i.includes('deliveryAddress')));
  assert.ok(issues.some((i) => i.includes('customerLat')));
  assert.ok(issues.some((i) => i.includes('items')));
});

test('5. generateUniqueOrderId produces collision-free rule-valid OPG order IDs', () => {
  const ids = new Set<string>();
  for (let i = 0; i < 2000; i += 1) {
    const id = generateUniqueOrderId();
    assert.match(id, /^OPG[A-Z0-9]{8,29}$/);
    ids.add(id);
  }
  assert.equal(ids.size, 2000);
});
