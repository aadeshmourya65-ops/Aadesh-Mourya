import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildShopSharePayload,
  buildShopShareUrl,
  parseSharedTargetFromSearch,
  sanitizeShareDocId,
} from '../src/utils/shareLinks';

test('sanitizeShareDocId allows safe Firestore IDs and rejects traversal or empty values', () => {
  assert.equal(sanitizeShareDocId('shop-1796637645658'), 'shop-1796637645658');
  assert.equal(sanitizeShareDocId('mat_mxres77e-1'), 'mat_mxres77e-1');
  assert.equal(sanitizeShareDocId('  shop-abc  '), 'shop-abc');
  assert.equal(sanitizeShareDocId(''), null);
  assert.equal(sanitizeShareDocId('../../etc/passwd'), null);
  assert.equal(sanitizeShareDocId('shop id with spaces'), null);
});

test('parseSharedTargetFromSearch extracts shopId and optional productId cleanly', () => {
  assert.deepEqual(parseSharedTargetFromSearch('?shopId=shop-101'), {
    shopId: 'shop-101',
  });
  assert.deepEqual(parseSharedTargetFromSearch('?shopId=shop-101&productId=mat-202'), {
    shopId: 'shop-101',
    productId: 'mat-202',
  });
  assert.deepEqual(parseSharedTargetFromSearch('shop=shop-9&materialId=mat-8'), {
    shopId: 'shop-9',
    productId: 'mat-8',
  });
  assert.equal(parseSharedTargetFromSearch('?open_order=OPG123'), null);
  assert.equal(parseSharedTargetFromSearch(''), null);
});

test('buildShopShareUrl strips transient query params and builds canonical deep link', () => {
  const shopUrl = buildShopShareUrl({
    baseUrl: 'https://opmmart.in/?_opm_v=123&open_order=OPG1&payment_status=paid',
    shopId: 'shop-555',
  });
  assert.equal(shopUrl, 'https://opmmart.in/?shopId=shop-555');

  const productUrl = buildShopShareUrl({
    baseUrl: 'https://opmmart.in/',
    shopId: 'shop-555',
    productId: 'mat-777',
  });
  assert.equal(productUrl, 'https://opmmart.in/?shopId=shop-555&productId=mat-777');
});

test('buildShopSharePayload always includes clickable deep link URL in clipboardText', () => {
  const shopPayload = buildShopSharePayload({
    baseUrl: 'https://opmmart.in/',
    shop: {
      id: 'shop-555',
      name: 'Shree Ganesh Traders',
      shopType: 'Building Material',
      city: 'Bareilly',
      district: 'Bareilly',
    },
  });
  assert.equal(shopPayload.url, 'https://opmmart.in/?shopId=shop-555');
  assert.ok(shopPayload.clipboardText.includes('Shree Ganesh Traders'));
  assert.ok(shopPayload.clipboardText.includes('https://opmmart.in/?shopId=shop-555'));

  const productPayload = buildShopSharePayload({
    baseUrl: 'https://opmmart.in/',
    shop: {
      id: 'shop-555',
      name: 'Shree Ganesh Traders',
      shopType: 'Building Material',
      city: 'Bareilly',
      district: 'Bareilly',
    },
    product: {
      id: 'mat-777',
      name: 'UltraTech Cement 50kg',
      unit: 'Bag',
      basePrice: 350,
      finalPrice: 413,
      gstPercent: 18,
      gstInclusive: true,
    },
  });
  assert.equal(productPayload.url, 'https://opmmart.in/?shopId=shop-555&productId=mat-777');
  assert.ok(productPayload.clipboardText.includes('UltraTech Cement 50kg'));
  assert.ok(productPayload.clipboardText.includes('₹413/Bag'));
  assert.ok(
    productPayload.clipboardText.includes('https://opmmart.in/?shopId=shop-555&productId=mat-777')
  );
});
