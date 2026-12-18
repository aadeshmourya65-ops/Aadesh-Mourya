import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildShopWritePayload } from '../src/services/firestoreService';
import type { Shop } from '../src/types/opm';

function makeBaseShopInput(overrides: Partial<Omit<Shop, 'materials' | 'distanceKm' | 'mapCoords'>> = {}): Omit<Shop, 'materials' | 'distanceKm' | 'mapCoords'> {
  return {
    id: 'shop-1796562762919',
    ownerUid: 'phone_user_uid_12345',
    name: 'Shree Ganesh Building Store',
    handle: 'shree_ganesh_building_store',
    ownerName: 'Mahesh Kumar',
    shopType: 'Building Material',
    bio: 'Cement, Steel & Sand',
    verified: false,
    kycStatus: 'pending',
    rating: 5,
    reviewCount: 0,
    lat: 28.367,
    lng: 79.4304,
    address: 'Plot 14, Fatehganj West, Bareilly, Uttar Pradesh - 243501',
    villageLocality: 'Bhitura',
    town: 'Fatehganj West',
    city: 'Fatehganj West',
    tehsil: 'Meerganj',
    district: 'Bareilly',
    state: 'Uttar Pradesh',
    pincode: '243501',
    country: 'India',
    locationSource: 'gps',
    gstNumber: 'UNREG',
    panNumber: 'ABCDE1234F',
    upiId: 'mahesh@okaxis',
    contact: '+919837001122',
    inStock: true,
    coverageAreaKm: 15,
    deliveryBaseFee: 50,
    deliveryBaseKm: 5,
    deliveryExtraPerKm: 10,
    fare5Km: 50,
    fare10Km: 100,
    fare15Km: 150,
    rentalEnabled: true,
    minCharge: 50,
    maxCharge: 250,
    ...overrides,
  };
}

const SHOP_REQUIRED_KEYS = [
  'id', 'ownerUid', 'name', 'handle', 'ownerName', 'verified', 'kycStatus',
  'lat', 'lng', 'address', 'city', 'state', 'pincode', 'gstNumber',
  'contact', 'inStock', 'coverageAreaKm', 'fare5Km', 'fare10Km', 'fare15Km',
  'rentalEnabled', 'updatedAt',
];

const SHOP_ALLOWED_KEYS = new Set([
  'id', 'ownerUid', 'name', 'handle', 'ownerName', 'shopType', 'ownerPhoto', 'shopPhoto', 'bio',
  'verified', 'kycStatus', 'accountStatus', 'adminNote', 'rating', 'reviewCount', 'lat', 'lng',
  'address', 'villageLocality', 'town', 'city', 'tehsil', 'district', 'state', 'pincode', 'country',
  'locationSource', 'gstNumber', 'panNumber', 'upiId',
  'contact', 'inStock', 'coverageAreaKm', 'deliveryBaseFee', 'deliveryBaseKm',
  'deliveryExtraPerKm', 'fare5Km', 'fare10Km', 'fare15Km', 'rentalEnabled',
  'minCharge', 'maxCharge', 'loadingChargeEnabled', 'loadingCharge',
  'unloadingChargeEnabled', 'unloadingCharge', 'returnChargeEnabled',
  'returnCharge', 'createdAt', 'updatedAt',
]);

const SHOP_OWNER_MUTABLE_KEYS = new Set([
  'name', 'handle', 'ownerName', 'shopType', 'ownerPhoto', 'shopPhoto', 'bio',
  'lat', 'lng', 'address', 'villageLocality', 'town', 'city', 'tehsil',
  'district', 'state', 'pincode', 'country', 'locationSource', 'gstNumber',
  'panNumber', 'upiId', 'contact', 'inStock', 'coverageAreaKm',
  'deliveryBaseFee', 'deliveryBaseKm', 'deliveryExtraPerKm',
  'fare5Km', 'fare10Km', 'fare15Km', 'rentalEnabled',
  'minCharge', 'maxCharge', 'loadingChargeEnabled', 'loadingCharge',
  'unloadingChargeEnabled', 'unloadingCharge', 'returnChargeEnabled',
  'returnCharge', 'createdAt', 'updatedAt',
]);

test('1. Shop create payload satisfies all Firestore Security Rules schema & ownership constraints', () => {
  const uid = 'phoneAuthUid998877';
  const input = makeBaseShopInput({
    ownerUid: 'spoofed_other_uid', // Must be overridden by activeUid on create
    verified: true, // Must be forced to false on create
    kycStatus: 'verified', // Must be forced to pending on create
    gstNumber: 'NA', // Must normalize to 'UNREG' (>= 5 chars)
    name: 'राम ट्रेडर्स', // Non-ASCII shop name must produce valid ASCII handle
    handle: '',
  });

  const { safeShopId, body } = buildShopWritePayload(input, uid, true);
  assert.equal(safeShopId, 'shop-1796562762919');
  assert.match(safeShopId, /^[a-zA-Z0-9_\-]+$/);
  assert.equal(body.ownerUid, uid);
  assert.equal(body.verified, false);
  assert.equal(body.kycStatus, 'pending');
  assert.equal(body.gstNumber, 'UNREG');
  assert.match(String(body.handle), /^[a-zA-Z0-9_]{1,60}$/);
  assert.equal('adminNote' in body, false);
  assert.equal('accountStatus' in body, false);

  for (const reqKey of SHOP_REQUIRED_KEYS) {
    assert.equal(reqKey in body, true, `Missing required shop key: ${reqKey}`);
  }
  for (const key of Object.keys(body)) {
    assert.equal(SHOP_ALLOWED_KEYS.has(key), true, `Unexpected shop key: ${key}`);
  }
});

test('2. Shop update payload strips admin/immutable fields and blocks non-owner updates', () => {
  const uid = 'ownerUid_abc';
  const input = makeBaseShopInput({
    ownerUid: uid,
    verified: true,
    kycStatus: 'verified',
    city: 'Bareilly',
  });

  const { body } = buildShopWritePayload(input, uid, false);
  for (const immutable of ['id', 'ownerUid', 'verified', 'kycStatus', 'rating', 'reviewCount', 'accountStatus', 'adminNote']) {
    assert.equal(immutable in body, false, `Immutable field leaked into update payload: ${immutable}`);
  }
  for (const key of Object.keys(body)) {
    assert.equal(SHOP_OWNER_MUTABLE_KEYS.has(key), true, `Disallowed key in owner update: ${key}`);
  }

  assert.throws(
    () => buildShopWritePayload(makeBaseShopInput({ ownerUid: 'another_retailer_uid' }), uid, false),
    /Only the shop owner can update this shop/
  );
  assert.throws(
    () => buildShopWritePayload(input, '', true),
    /Authentication required/
  );
});

test('3. firestore.rules safely checks token fields for Phone Auth and enforces strict shop security', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  assert.equal(/allow\s+read\s*,\s*write\s*:\s*if\s+true/.test(rules), false, 'Must never allow global read/write');
  assert.match(rules, /'email_verified' in request\.auth\.token/);
  assert.match(rules, /'email' in request\.auth\.token/);
  assert.match(rules, /'sign_in_provider' in request\.auth\.token\.firebase/);
  assert.match(rules, /incoming\(\)\.ownerUid == request\.auth\.uid/);
  assert.match(rules, /existing\(\)\.ownerUid == request\.auth\.uid/);
});
