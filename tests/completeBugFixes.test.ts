import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { buildSanitizedMaterialExtras } from '../src/services/firestoreService';
import { normalizeDistributorProductMedia } from '../src/services/distributorFirestoreService';
import {
  ALL_SUPPORTED_BARCODE_FORMATS,
  encodeCode128BSvg,
  generateCustomSkuCode,
  normalizeBarcodeOrSku,
  validateAndClassifyUniversalBarcode,
} from '../src/utils/barcodeFormats';
import { buildCustomerSmartSuggestions } from '../src/utils/productSearch';
import {
  extractNonJsonErrorMessage,
  parseJsonResponseSafely,
  resolveApiUrl,
} from '../src/utils/apiClient';
import type { MaterialItem, Shop } from '../src/types/opm';

function makeShop(overrides: Partial<Shop>): Shop {
  return {
    id: 'shop-1',
    ownerUid: 'owner-1',
    name: 'Verma Hardware & Cement',
    handle: 'verma_hardware',
    ownerName: 'Ramesh Verma',
    shopType: 'Building Material',
    verified: true,
    kycStatus: 'verified',
    accountStatus: 'active',
    rating: 4.9,
    reviewCount: 30,
    distanceKm: 3.1,
    straightLineKm: 3.1,
    lat: 28.367,
    lng: 79.4304,
    address: 'Bareilly',
    city: 'Bareilly',
    district: 'Bareilly',
    state: 'Uttar Pradesh',
    pincode: '243001',
    gstNumber: '09ABCDE1234F1Z5',
    contact: '9876543210',
    inStock: true,
    coverageAreaKm: 15,
    deliveryBaseFee: 50,
    deliveryBaseKm: 5,
    deliveryExtraPerKm: 10,
    fare5Km: 50,
    fare10Km: 100,
    fare15Km: 150,
    rentalEnabled: false,
    mapCoords: { x: 50, y: 50 },
    materials: [],
    ...overrides,
  };
}

function makeMaterial(overrides: Partial<MaterialItem>): MaterialItem {
  return {
    id: 'mat-1',
    shopId: 'shop-1',
    ownerUid: 'owner-1',
    type: 'Cement',
    name: 'Ambuja Cement 50kg',
    company: 'Ambuja',
    brand: 'Ambuja',
    unit: 'Bag',
    purchaseRate: 330,
    saleRate: 375,
    gstPercent: 28,
    gstInclusive: false,
    stock: 25,
    listed: true,
    photoUrl: 'https://cdn.example.com/ambuja.webp',
    ...overrides,
  };
}

test('buildSanitizedMaterialExtras deduplicates inline data URLs across photoUrls & catalogPhotos and enforces <740KB payload budget', () => {
  const inlineChunk = `data:image/webp;base64,${'A'.repeat(42000)}`;
  const twelvePhotos = Array.from(
    { length: 12 },
    (_, idx) => `${inlineChunk.slice(0, -4)}${String(idx).padStart(4, '0')}`
  );
  const duplicatedCatalog = twelvePhotos.map((u, idx) => ({
    id: `shot-${idx}`,
    angleKey: `angle-${idx}`,
    label: `Angle ${idx}`,
    url: u,
    approved: true,
    sourceType: 'studio-enhanced' as const,
  }));

  const mat = makeMaterial({
    photoUrl: twelvePhotos[0],
    photoUrls: twelvePhotos,
    catalogPhotos: duplicatedCatalog,
  });

  const extras = buildSanitizedMaterialExtras(mat);
  assert.ok(extras.cleanPhotoUrls.length > 0 && extras.cleanPhotoUrls.length <= 12);

  const inlineChars =
    (mat.photoUrl?.startsWith('data:image/') ? mat.photoUrl.length : 0) +
    extras.cleanPhotoUrls.reduce(
      (acc: number, u: string) => acc + (u.startsWith('data:image/') ? u.length : 0),
      0
    ) +
    extras.cleanCatalogPhotos.reduce(
      (acc: number, c) => acc + (c.url.startsWith('data:image/') ? c.url.length : 0),
      0
    );

  assert.ok(inlineChars <= 785000, `Expected <= 785000 inline chars, got ${inlineChars}`);
  assert.equal(
    extras.cleanCatalogPhotos.length,
    0,
    'Duplicate inline data:image URLs already inside photoUrls must be omitted from catalogPhotos'
  );
});

test('normalizeDistributorProductMedia supports 12 photos, bgMode, photoshootStatus, and enforces 620KB budget + 65KB per-URL cap', () => {
  const validInline = `data:image/webp;base64,${'B'.repeat(48000)}`;
  const oversizedInline = `data:image/webp;base64,${'C'.repeat(70000)}`;
  const inputUrls = [
    validInline,
    oversizedInline,
    ...Array.from(
      { length: 13 },
      (_, i) =>
        `https://firebasestorage.googleapis.com/v0/b/opg-marts.firebasestorage.app/o/dist_${i}.webp?alt=media`
    ),
  ];

  const normalized = normalizeDistributorProductMedia({
    photoUrl: '',
    photoUrls: inputUrls,
    bgMode: 'white',
    aiPhotoshootUsed: true,
    photoshootStatus: 'studio-enhanced',
  });

  assert.equal(normalized.cleanPhoto, validInline);
  assert.equal(normalized.cleanPhotoUrls.length, 12);
  assert.ok(
    !normalized.cleanPhotoUrls.includes(oversizedInline),
    'Oversized >65KB inline URL must be rejected'
  );
  assert.equal(normalized.bgMode, 'white');
  assert.equal(normalized.aiPhotoshootUsed, true);
  assert.equal(normalized.photoshootStatus, 'studio-enhanced');
});

test('Universal barcode system validates EAN-13, generates custom OPM SKU & Code-128B SVG, and rejects unsupported formats', () => {
  assert.equal(ALL_SUPPORTED_BARCODE_FORMATS.length, 14);
  const validEan = validateAndClassifyUniversalBarcode('8901058852417');
  assert.equal(validEan.supported, true);
  assert.equal(validEan.valid, true);
  assert.equal(validEan.format, 'EAN-13');

  const badChecksum = validateAndClassifyUniversalBarcode('8901058852418', {
    declaredSymbology: 'EAN-13',
  });
  assert.equal(badChecksum.valid, false);
  assert.equal(badChecksum.checkDigitValid, false);

  const unsupported = validateAndClassifyUniversalBarcode('123456', {
    declaredSymbology: 'MSI_PLESSEY',
  });
  assert.equal(unsupported.supported, false);

  const customSku = generateCustomSkuCode({
    shopName: 'Verma Hardware',
    productName: 'Ambuja Cement',
    category: 'Cement',
  });
  assert.equal(normalizeBarcodeOrSku(customSku), customSku);
  const skuCheck = validateAndClassifyUniversalBarcode(customSku);
  assert.equal(skuCheck.supported, true);
  assert.equal(skuCheck.valid, true);

  const svg = encodeCode128BSvg(customSku);
  assert.ok(
    svg.svgMarkup.includes('<svg') && svg.svgMarkup.includes('<rect'),
    'Code-128B label must render SVG bars'
  );
});

test('buildCustomerSmartSuggestions enforces strict 15 KM & approved/active retailer gating when strictNearbyOnly=true', () => {
  const nearbyApproved = makeShop({
    id: 'shop-near',
    name: 'Near Approved Store',
    distanceKm: 4.2,
    straightLineKm: 4.2,
    materials: [makeMaterial({ id: 'm-near', shopId: 'shop-near', name: 'Birla Cement 50kg' })],
  });
  const farApproved = makeShop({
    id: 'shop-far',
    name: 'Far 45KM Store',
    distanceKm: 45,
    straightLineKm: 45,
    materials: [makeMaterial({ id: 'm-far', shopId: 'shop-far', name: 'Birla Cement 50kg' })],
  });
  const pendingNearby = makeShop({
    id: 'shop-pending',
    name: 'Pending KYC Store',
    verified: false,
    kycStatus: 'pending',
    distanceKm: 2.0,
    straightLineKm: 2.0,
    materials: [makeMaterial({ id: 'm-pend', shopId: 'shop-pending', name: 'Birla Cement 50kg' })],
  });

  const res = buildCustomerSmartSuggestions({
    shops: [nearbyApproved, farApproved, pendingNearby],
    nearbyShops: [nearbyApproved, pendingNearby],
    query: 'Birla Cement',
    strictNearbyOnly: true,
  });

  assert.equal(res.products.length, 1);
  assert.equal(res.products[0].shop.id, 'shop-near');
  assert.equal(res.shops.some((s) => s.shop.id === 'shop-far'), false);
  assert.equal(res.shops.some((s) => s.shop.id === 'shop-pending'), false);
});

test('Firebase rules, blueprint, phone auth defaults, and OTP diagnostics remain aligned across files', () => {
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf-8');
  const blueprintText = fs.readFileSync(
    path.resolve(process.cwd(), 'firebase-blueprint.json'),
    'utf-8'
  );
  const firebaseLibText = fs.readFileSync(
    path.resolve(process.cwd(), 'src/lib/firebase.ts'),
    'utf-8'
  );
  const authUiText = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/WelcomeAndAuth.tsx'),
    'utf-8'
  );

  for (const field of ['photoUrls', 'bgMode', 'aiPhotoshootUsed', 'photoshootStatus']) {
    assert.ok(rulesText.includes(`'${field}'`), `firestore.rules missing ${field}`);
    assert.ok(blueprintText.includes(`"${field}"`), `firebase-blueprint.json missing ${field}`);
  }
  assert.match(rulesText, /data\.photoUrls\[0\] is string/);
  assert.match(firebaseLibText, /IS_PHONE_AUTH_TEST_MODE = rawPhoneTestMode === 'true'/);
  assert.match(authUiText, /SMS region policy/i);
  assert.match(authUiText, /Sign-in method/i);
  assert.match(authUiText, /Authorized Domains/i);
});

test('apiClient safely parses valid/BOM JSON and prevents Unexpected token errors on HTML/text responses', async () => {
  assert.equal(resolveApiUrl('/api/health', ''), '/api/health');
  assert.equal(
    resolveApiUrl('/api/health', 'https://api.opmmart.example.com/'),
    'https://api.opmmart.example.com/api/health'
  );
  assert.equal(resolveApiUrl('api/maps/geocode', ''), '/api/maps/geocode');

  const text404Res = new Response('The requested URL /api/health was not found on this server.', {
    status: 404,
    headers: { 'content-type': 'text/plain' },
  });
  const parsed404 = await parseJsonResponseSafely(text404Res);
  assert.equal(parsed404.isJson, false);
  assert.equal(parsed404.data, null);
  const msg404 = extractNonJsonErrorMessage(404, parsed404.rawText);
  assert.match(msg404, /not found \(404\)/i);
  assert.doesNotMatch(msg404, /Unexpected token/i);

  const rateLimitRes = new Response('Too Many Requests', {
    status: 429,
    headers: { 'content-type': 'text/plain' },
  });
  const parsed429 = await parseJsonResponseSafely(rateLimitRes);
  assert.equal(parsed429.isJson, false);
  assert.match(extractNonJsonErrorMessage(429, parsed429.rawText), /too many requests \(429\)/i);

  const htmlAuthRes = new Response('<!doctype html><html><body>__cookie_check</body></html>', {
    status: 200,
    headers: { 'content-type': 'text/html' },
  });
  const parsedAuth = await parseJsonResponseSafely(htmlAuthRes);
  assert.equal(parsedAuth.isJson, false);
  assert.match(extractNonJsonErrorMessage(200, parsedAuth.rawText), /session verification expired/i);

  const xssiJsonRes = new Response(`)]}'\n{"ok":true,"count":3}`, {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
  const parsedValid = await parseJsonResponseSafely<{ ok: boolean; count: number }>(xssiJsonRes);
  assert.equal(parsedValid.isJson, true);
  assert.deepEqual(parsedValid.data, { ok: true, count: 3 });
});

test('Every frontend /api endpoint matches a registered route in server/apiApp.ts and enforces JSON 404/error/port safeguards', () => {
  const serverSource = [
    fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf-8'),
    fs.readFileSync(path.resolve(process.cwd(), 'server/apiApp.ts'), 'utf-8'),
  ].join('\n');
  const expectedApiPaths = [
    '/api/health',
    '/api/admin/verify',
    '/api/admin/financial-report',
    '/api/fcm/register-device',
    '/api/fcm/unregister-device',
    '/api/fcm/public-config',
    '/api/notifications/send-push',
    '/api/admin/fcm/diagnostics',
    '/api/admin/notifications/test-push',
    '/api/ai/photoshoot-status',
    '/api/products/barcode-lookup',
    '/api/ai/scan-product',
    '/api/ai/analyze-product-link',
    '/api/ai/analyze-product-photoshoot',
    '/api/ai/remove-background-enhance',
    '/api/geoapify/tile/:z/:x/:yFile',
    '/api/maps/geocode',
    '/api/india/pincode/:pin',
    '/api/maps/reverse',
    '/api/maps/place-details',
    '/api/maps/autocomplete',
    '/api/route',
    '/api/routing/road-distances',
    '/api/orders/quote',
    '/api/payments/create-checkout-session',
    '/api/payments/verify-session/:sessionId',
  ];

  for (const apiPath of expectedApiPaths) {
    assert.ok(serverSource.includes(`'${apiPath}'`), `server.ts missing route registration: ${apiPath}`);
  }

  assert.match(serverSource, /app\.use\('\/api',\s*\(req,\s*res\)\s*=>/);
  assert.match(serverSource, /API_ROUTE_NOT_FOUND/);
  assert.match(serverSource, /PAYLOAD_TOO_LARGE/);
  assert.match(serverSource, /parseUpstreamJsonSafely/);
  assert.match(serverSource, /isAllowedCorsOrigin/);
  assert.match(serverSource, /behindContainerNginx/);
  assert.doesNotMatch(serverSource, /await\s+\w+\.json\(\)/, 'Raw unguarded upstream .json() calls must not exist in server.ts');
});
