import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ADMIN_EMAIL,
  buildDistributorProductPhotoPath,
  buildDistributorProfilePhotoPath,
  buildRetailerMaterialPhotoPath,
  buildRetailerShopProfilePhotoPath,
  buildUserProfilePhotoPath,
  formatFirestorePermissionError,
  formatStorageUploadError,
  getConfiguredStorageBucket,
} from '../src/lib/firebase';
import { buildShopWritePayload } from '../src/services/firestoreService';
import type { Shop } from '../src/types/opm';

function makeValidShop(overrides: Partial<Omit<Shop, 'materials' | 'distanceKm' | 'mapCoords'>> = {}): Omit<Shop, 'materials' | 'distanceKm' | 'mapCoords'> {
  return {
    id: 'shop-1796562762999',
    ownerUid: 'retailer_uid_001',
    name: 'Om Sai Hardware & Cement',
    handle: 'om_sai_hardware_cement',
    ownerName: 'Ramesh Verma',
    shopType: 'Building Material',
    bio: 'Cement, TMT Bar & Sand',
    verified: false,
    kycStatus: 'pending',
    rating: 5,
    reviewCount: 0,
    lat: 28.367,
    lng: 79.4304,
    address: '12 Civil Lines, Bareilly, Uttar Pradesh - 243001',
    villageLocality: 'Civil Lines',
    town: 'Bareilly',
    city: 'Bareilly',
    tehsil: 'Bareilly',
    district: 'Bareilly',
    state: 'Uttar Pradesh',
    pincode: '243001',
    country: 'India',
    locationSource: 'gps',
    gstNumber: 'UNREG',
    panNumber: 'ABCDE1234F',
    upiId: 'ramesh@okicici',
    contact: '+919837001122',
    inStock: true,
    coverageAreaKm: 15,
    deliveryBaseFee: 50,
    deliveryBaseKm: 5,
    deliveryExtraPerKm: 10,
    fare5Km: 50,
    fare10Km: 100,
    fare15Km: 150,
    rentalEnabled: false,
    ...overrides,
  };
}

test('1. Firebase Storage bucket is pinned to the active Firebase project bucket', () => {
  const bucket = getConfiguredStorageBucket();
  assert.equal(bucket, 'opg-marts.firebasestorage.app');
  assert.equal(ADMIN_EMAIL, 'aadeshmourya65@gmail.com');
});

test('2. Storage upload path builders align exactly with Customer, Retailer, and Distributor Storage Rules', () => {
  assert.equal(
    buildUserProfilePhotoPath('cust_uid_123', 'jpg'),
    'users/cust_uid_123/profile-photo.jpg'
  );

  assert.equal(
    buildRetailerMaterialPhotoPath({
      shopId: 'shop-1796',
      ownerUid: 'ret_uid_456',
      materialId: 'mat-9988',
      index: 0,
      nonce: 'abc123',
      ext: 'webp',
    }),
    'shops/shop-1796/materials/ret_uid_456/mat-9988/photo_1_abc123.webp'
  );

  assert.equal(
    buildRetailerShopProfilePhotoPath({
      shopId: 'shop-1796',
      ownerUid: 'ret_uid_456',
      kind: 'shopPhoto',
      nonce: 'xyz789',
      ext: 'jpg',
    }),
    'shops/shop-1796/profile/ret_uid_456/shopPhoto_xyz789.jpg'
  );

  assert.equal(
    buildDistributorProductPhotoPath({
      distributorId: 'dist-321',
      ownerUid: 'dist_uid_789',
      productId: 'dprod-55',
      index: 0,
      nonce: 'n1',
      ext: 'webp',
    }),
    'distributors/dist-321/products/dist_uid_789/dprod-55/photo_1_n1.webp'
  );

  assert.equal(
    buildDistributorProfilePhotoPath({
      distributorId: 'dist-321',
      ownerUid: 'dist_uid_789',
      nonce: 'n2',
      ext: 'jpg',
    }),
    'distributors/dist-321/profile/dist_uid_789/logo_n2.jpg'
  );

  assert.throws(() => buildUserProfilePhotoPath('', 'jpg'), /Invalid owner UID/);
  assert.throws(
    () =>
      buildRetailerMaterialPhotoPath({
        shopId: 'shop-1',
        ownerUid: 'bad/uid with spaces',
        materialId: 'mat-1',
        index: 0,
        nonce: 'a',
        ext: 'webp',
      }),
    /Invalid owner UID/
  );
  assert.throws(
    () =>
      buildDistributorProductPhotoPath({
        distributorId: 'dist-1',
        ownerUid: '   ',
        productId: 'prod-1',
        index: 0,
        nonce: 'b',
        ext: 'webp',
      }),
    /Invalid owner UID/
  );
});

test('3. Storage and Firestore permission error formatters separate root causes cleanly', () => {
  const storageUnauthorized = Object.assign(
    new Error('Firebase Storage: User does not have permission to access shops/s1/materials/u1/m1/photo.webp.'),
    { code: 'storage/unauthorized' }
  );
  const formattedStorage = formatStorageUploadError(storageUnauthorized);
  assert.match(formattedStorage, /Storage permission denied/i);
  assert.match(formattedStorage, /storage\/unauthorized/);

  const unauthErr = Object.assign(new Error('Not signed in'), { code: 'storage/unauthenticated' });
  assert.match(formatStorageUploadError(unauthErr), /Authentication expired/i);

  const bucketErr = Object.assign(new Error('Bucket missing'), { code: 'storage/bucket-not-found' });
  assert.match(formatStorageUploadError(bucketErr), /opg-marts\.firebasestorage\.app/);

  const unknownErr = Object.assign(
    new Error('Firebase Storage: An unknown error occurred, please check the error payload for server response. (storage/unknown)'),
    { code: 'storage/unknown' }
  );
  assert.match(formatStorageUploadError(unknownErr), /opg-marts\.firebasestorage\.app/);
  assert.match(formatStorageUploadError(unknownErr), /not found or not enabled/i);

  const firestoreErr = new Error(
    JSON.stringify({
      error: 'Missing or insufficient permissions.',
      operationType: 'update',
      path: 'shops/shop-1/materials/mat-9',
    })
  );
  const formattedFirestore = formatFirestorePermissionError(firestoreErr);
  assert.match(formattedFirestore, /Database permission denied/);
  assert.match(formattedFirestore, /update on shops\/shop-1\/materials\/mat-9/);
});

test('4. storage.rules enforces authenticated owner/admin boundaries and blocks unrestricted public writes', () => {
  const rulesPath = path.resolve(process.cwd(), 'storage.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  // Default deny all
  assert.match(rules, /match \/{allPaths=\*\*}\s*\{\s*allow read, write: if false;/);

  // Never allow open public writes or anonymous auth writes
  assert.equal(/allow\s+(read,\s*)?write\s*:\s*if\s+true/.test(rules), false);
  assert.match(rules, /sign_in_provider != 'anonymous'/);
  assert.match(rules, /request\.auth\.token\.email\.lower\(\) == 'aadeshmourya65@gmail\.com'/);
  assert.match(rules, /request\.resource\.size <= 5 \* 1024 \* 1024/);
  assert.match(rules, /request\.resource\.contentType\.matches\('image\/\.\*'\)/);

  // Role paths for Customer, Retailer, Distributor, and Admin override
  assert.match(rules, /match \/users\/\{userId\}\/\{fileName\}/);
  assert.match(rules, /match \/customers\/\{userId\}\/\{folder\}\/\{fileName\}/);
  assert.match(rules, /match \/shops\/\{shopId\}\/materials\/\{ownerUid\}\/\{materialId\}\/\{fileName\}/);
  assert.match(rules, /match \/shops\/\{shopId\}\/profile\/\{ownerUid\}\/\{fileName\}/);
  assert.match(rules, /match \/distributors\/\{distributorId\}\/products\/\{ownerUid\}\/\{productId\}\/\{fileName\}/);
  assert.match(rules, /match \/distributors\/\{distributorId\}\/profile\/\{ownerUid\}\/\{fileName\}/);
});

test('5. firestore.rules safely backfills missing createdAt/kycStatus on legacy shop/material/distributor docs without loosening ownership', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  assert.match(
    rules,
    /\!\('kycStatus' in existing\(\)\) && incoming\(\)\.kycStatus == \(existing\(\)\.verified == true \? 'verified' : 'pending'\)/
  );
  assert.match(
    rules,
    /\(\!\('createdAt' in existing\(\)\) \|\| \!\(existing\(\)\.createdAt is timestamp\)\) && incoming\(\)\.createdAt == request\.time/
  );
});

test('6. buildShopWritePayload enforces valid GPS coordinates and rejects pincode-centroid fallback', () => {
  const valid = buildShopWritePayload(makeValidShop(), 'retailer_uid_001', true);
  assert.equal(valid.safeShopId, 'shop-1796562762999');
  assert.equal(valid.body.locationSource, 'gps');

  assert.throws(
    () =>
      buildShopWritePayload(
        makeValidShop({ locationSource: 'pincode-centroid' }),
        'retailer_uid_001',
        true
      ),
    /PIN-code centroid cannot be saved/
  );
});
