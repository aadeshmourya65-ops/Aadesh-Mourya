import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertNoUndefinedDeep,
  buildWholesaleOrderFirestorePayload,
  buildWholesaleStatusUpdatePayload,
  sanitizeWholesaleOrderItem,
  stripUndefinedDeep,
  validateWholesaleOrderInput,
} from '../src/utils/wholesaleOrderSanitizer';
import type { WholesaleOrder, WholesaleOrderItem } from '../src/types/opm';

class MockServerTimestampSentinel {
  readonly _methodName = 'serverTimestamp';
}

function makeOrder(overrides: Partial<WholesaleOrder> = {}): WholesaleOrder {
  const itemWithUndefinedHsn: WholesaleOrderItem = sanitizeWholesaleOrderItem({
    productId: 'dist-prod-1',
    name: 'UltraTech Cement OPC 43',
    categoryLabel: 'Cement',
    unit: 'Bag',
    wholesalePrice: 360,
    basePrice: 360,
    finalPrice: 460.8,
    gstInclusive: false,
    hsnCode: undefined,
    quantity: 20,
    gstPercent: 28,
    lineCgst: 1008,
    lineSgst: 1008,
    lineIgst: 0,
    lineSubtotal: 7200,
    lineGst: 2016,
    lineTotal: 9216,
  });

  return {
    id: 'WO-1796895366587',
    retailerUid: 'ret-uid-1',
    shopId: 'shop-1',
    shopName: 'Sharma Building Store',
    shopOwnerName: 'Rajesh Sharma',
    shopCategory: 'Building Material',
    retailerPhone: '9876543210',
    retailerGstin: undefined,
    distributorId: 'dist-1',
    distributorOwnerUid: 'dist-uid-1',
    distributorCompanyName: 'Bareilly Wholesale Depot',
    distributorName: 'Vikram Gupta',
    distributorPhone: '9811122233',
    distributorGstin: undefined,
    state: 'Uttar Pradesh',
    district: 'Bareilly',
    deliveryAddress: 'Civil Lines, Bareilly, Uttar Pradesh',
    orderNote: undefined,
    items: [itemWithUndefinedHsn],
    subtotal: 7200,
    gstAmount: 2016,
    cgstAmount: 1008,
    sgstAmount: 1008,
    igstAmount: 0,
    taxType: 'CGST_SGST',
    sellerState: 'Uttar Pradesh',
    buyerState: 'Uttar Pradesh',
    placeOfSupplyState: 'Uttar Pradesh',
    isInterState: false,
    totalAmount: 9216,
    status: 'New Order',
    createdAt: 'Just now',
    timeline: [
      { key: 'placed', label: 'New Order', timestamp: '10:30 AM', completed: true, active: true },
      { key: 'accepted', label: 'Accepted', timestamp: '', completed: false, active: false },
    ],
    ...overrides,
  };
}

test('sanitizeWholesaleOrderItem omits undefined hsnCode and optional properties cleanly', () => {
  const raw: WholesaleOrderItem = {
    productId: 'p1',
    name: 'TMT Steel Bar',
    categoryLabel: 'Steel',
    unit: 'Ton',
    wholesalePrice: 54000,
    basePrice: undefined,
    finalPrice: undefined,
    gstInclusive: undefined,
    hsnCode: undefined,
    quantity: 2,
    gstPercent: 18,
    lineSubtotal: 108000,
    lineGst: 19440,
    lineTotal: 127440,
  };

  const sanitized = sanitizeWholesaleOrderItem(raw);
  assert.equal('hsnCode' in sanitized, false);
  assert.equal('basePrice' in sanitized, false);
  assert.equal('finalPrice' in sanitized, false);
  assert.equal('gstInclusive' in sanitized, false);
  assertNoUndefinedDeep(sanitized, 'item');
});

test('buildWholesaleOrderFirestorePayload strips nested undefined fields and preserves serverTimestamp sentinels', () => {
  const createdSentinel = new MockServerTimestampSentinel();
  const updatedSentinel = new MockServerTimestampSentinel();

  // Simulate dirty raw order directly with undefined inside items[] and top-level
  const dirtyOrder = makeOrder({
    items: [
      {
        productId: 'prod-no-hsn',
        name: 'Red Clay Bricks',
        categoryLabel: 'Bricks',
        unit: '1000 Pcs',
        wholesalePrice: 6500,
        hsnCode: undefined,
        quantity: 5,
        gstPercent: 12,
        lineSubtotal: 32500,
        lineGst: 3900,
        lineTotal: 36400,
      },
    ],
    orderNote: undefined,
    retailerGstin: undefined,
    distributorGstin: undefined,
  });

  const payload = buildWholesaleOrderFirestorePayload(dirtyOrder, {
    createdAt: createdSentinel,
    updatedAt: updatedSentinel,
  });

  assert.strictEqual(payload.createdAt, createdSentinel);
  assert.strictEqual(payload.updatedAt, updatedSentinel);
  assert.equal('orderNote' in payload, false);
  assert.equal('retailerGstin' in payload, false);
  assert.equal('distributorGstin' in payload, false);

  const items = payload.items as Record<string, unknown>[];
  assert.equal(items.length, 1);
  assert.equal('hsnCode' in items[0], false);
  assertNoUndefinedDeep(payload, 'wholesaleOrders/WO-1796895366587');
});

test('stripUndefinedDeep removes undefined in nested plain objects & arrays without corrupting class sentinels', () => {
  const sentinel = new MockServerTimestampSentinel();
  const input = {
    a: 1,
    b: undefined,
    nested: { x: 'ok', y: undefined },
    arr: [{ k: 'v', u: undefined }, undefined],
    ts: sentinel,
  };
  const cleaned = stripUndefinedDeep(input);
  assert.deepEqual(Object.keys(cleaned), ['a', 'nested', 'arr', 'ts']);
  assert.equal('y' in cleaned.nested, false);
  assert.equal(cleaned.arr.length, 1);
  assert.equal('u' in (cleaned.arr[0] as Record<string, unknown>), false);
  assert.strictEqual(cleaned.ts, sentinel);
});

test('validateWholesaleOrderInput catches missing required retailer, distributor, product, or address fields', () => {
  assert.match(
    validateWholesaleOrderInput(makeOrder({ deliveryAddress: 'ab' })) || '',
    /delivery address/i
  );
  assert.match(
    validateWholesaleOrderInput(makeOrder({ retailerPhone: '' })) || '',
    /phone/i
  );
  assert.match(
    validateWholesaleOrderInput(makeOrder({ distributorOwnerUid: '' })) || '',
    /distributor/i
  );
  assert.match(
    validateWholesaleOrderInput(makeOrder({ items: [] })) || '',
    /product/i
  );
  assert.equal(validateWholesaleOrderInput(makeOrder()), null);
});

test('buildWholesaleStatusUpdatePayload omits undefined dispatchNote and enforces zero undefined', () => {
  const ts = new MockServerTimestampSentinel();
  const body = buildWholesaleStatusUpdatePayload({
    nextStatus: 'Dispatched',
    nextTimeline: [
      { key: 'placed', label: 'New Order', timestamp: '10:30 AM', completed: true, active: false },
      { key: 'dispatched', label: 'Dispatched', timestamp: '12:00 PM', completed: true, active: true },
    ],
    dispatchNote: undefined,
    updatedAt: ts,
  });

  assert.equal('dispatchNote' in body, false);
  assert.strictEqual(body.updatedAt, ts);
  assert.equal(body.status, 'Dispatched');
  assertNoUndefinedDeep(body, 'updateBody');
});
