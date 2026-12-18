import assert from 'node:assert/strict';
import {
  doesDistrictAndStateMatch,
  findMatchingDistributorsForRetailer,
  findMatchingRetailersForDistributor,
  getNearbyDistrictKeys,
  inferDistrictAndStateFromPincode,
  isDistributorEligibleForMatching,
  isShopEligibleForMatching,
  normalizeDistrictName,
  resolveShopDistrictAndState,
} from '../src/utils/districtMatching';
import { resolveCategoryIdFromShopType, searchShopCategories } from '../src/utils/shopCategories';
import type { Distributor, Shop } from '../src/types/opm';

function makeShop(overrides: Partial<Shop> = {}): Shop {
  return {
    id: 'shop-bly-1',
    ownerUid: 'uid-r1',
    name: 'Rohilkhand Cement & Steel Store',
    handle: 'rohilkhand_cement',
    ownerName: 'Ramesh Verma',
    verified: true,
    kycStatus: 'verified',
    rating: 4.8,
    reviewCount: 15,
    distanceKm: 3.2,
    lat: 28.367,
    lng: 79.4304,
    address: 'Civil Lines, Bareilly, Uttar Pradesh',
    city: 'Bareilly',
    district: 'Bareilly',
    state: 'Uttar Pradesh',
    pincode: '243001',
    gstNumber: '09ABCDE1234F1Z5',
    contact: '9837001122',
    shopType: 'Building Material',
    inStock: true,
    accountStatus: 'active',
    deliveryBaseFee: 50,
    deliveryBaseKm: 5,
    deliveryExtraPerKm: 10,
    coverageAreaKm: 15,
    fare5Km: 50,
    fare10Km: 100,
    fare15Km: 150,
    rentalEnabled: false,
    minCharge: 50,
    maxCharge: 250,
    mapCoords: { x: 50, y: 50 },
    materials: [],
    ...overrides,
  };
}

function makeDistributor(overrides: Partial<Distributor> = {}): Distributor {
  return {
    id: 'dist-bly-1',
    ownerUid: 'uid-d1',
    fullName: 'Rajesh Gupta',
    mobile: '9837112233',
    email: 'dist@bareilly.in',
    companyName: 'Bareilly Infra Wholesale Mart',
    officeAddress: 'Transport Nagar, Bareilly',
    city: 'Bareilly',
    district: 'Bareilly',
    state: 'Uttar Pradesh',
    pincode: '243001',
    lat: 28.367,
    lng: 79.4304,
    categories: ['building_material', 'hardware'],
    categoryLabels: [
      'Building Material',
      'Hardware & Sanitary',
    ],
    verified: true,
    kycStatus: 'verified',
    active: true,
    accountStatus: 'active',
    ...overrides,
  };
}

// 1. Bareilly spelling & sub-district normalization
assert.equal(normalizeDistrictName('Bareli'), 'bareilly');
assert.equal(normalizeDistrictName('Barelly'), 'bareilly');
assert.equal(normalizeDistrictName('Fatehganj West'), 'bareilly');
assert.equal(normalizeDistrictName('Aonla'), 'bareilly');
assert.equal(normalizeDistrictName('Baheri'), 'bareilly');
assert.equal(normalizeDistrictName('Izzatnagar'), 'bareilly');
assert.equal(normalizeDistrictName('Bareilly Sadar'), 'bareilly');
assert.equal(normalizeDistrictName('Badaun'), 'budaun');

// 2. PIN code -> Bareilly & nearby district inference
assert.deepEqual(inferDistrictAndStateFromPincode('243001'), {
  district: 'Bareilly',
  state: 'Uttar Pradesh',
});
assert.deepEqual(inferDistrictAndStateFromPincode('243501'), {
  district: 'Bareilly',
  state: 'Uttar Pradesh',
});
assert.deepEqual(inferDistrictAndStateFromPincode('243601'), {
  district: 'Budaun',
  state: 'Uttar Pradesh',
});
assert.deepEqual(inferDistrictAndStateFromPincode('262001'), {
  district: 'Pilibhit',
  state: 'Uttar Pradesh',
});
assert.ok(getNearbyDistrictKeys('Bareilly').includes('pilibhit'));
assert.ok(getNearbyDistrictKeys('243001').includes('budaun'));

// 3. Legacy document compatibility (verified: true with pending kycStatus, or kycStatus: verified with verified: false)
assert.equal(
  isShopEligibleForMatching(makeShop({ verified: true, kycStatus: 'pending' })),
  true
);
assert.equal(
  isShopEligibleForMatching(makeShop({ verified: false, kycStatus: 'verified' })),
  true
);
assert.equal(
  isShopEligibleForMatching(makeShop({ verified: true, kycStatus: 'rejected' })),
  false
);
assert.equal(
  isDistributorEligibleForMatching(makeDistributor({ verified: true, kycStatus: 'pending' })),
  true
);
assert.equal(
  isDistributorEligibleForMatching(makeDistributor({ verified: false, kycStatus: 'verified' })),
  true
);
assert.equal(
  isDistributorEligibleForMatching(makeDistributor({ verified: false, kycStatus: 'rejected' })),
  false
);

// 4. Blank district or town name resolved from Bareilly PIN code & address
const townShop = makeShop({
  city: 'Fatehganj West',
  district: '',
  state: '',
  address: 'Main Market, Fatehganj West',
  pincode: '243501',
});
const resolved = resolveShopDistrictAndState(townShop);
assert.equal(resolved.districtDisplay, 'Bareilly');
assert.equal(resolved.districtNormalized, 'bareilly');
assert.equal(resolved.stateDisplay, 'Uttar Pradesh');

// 5. District matching: exact + nearby district ordering
assert.equal(
  doesDistrictAndStateMatch('Uttar Pradesh', 'Bareli', 'UP', 'Bareilly Sadar'),
  true
);
assert.equal(
  doesDistrictAndStateMatch('Uttar Pradesh', 'Badaun', 'Uttar Pradesh', 'Bareilly', {
    allowNearby: true,
  }),
  true
);

const blyShop = makeShop({ id: 'shop-bly', district: 'Bareli', city: 'Aonla', pincode: '243301' });
const pilibhitShop = makeShop({
  id: 'shop-plb',
  name: 'Pilibhit Builders',
  district: 'Pilibhit',
  city: 'Pilibhit',
  pincode: '262001',
});
const lucknowShop = makeShop({
  id: 'shop-lko',
  name: 'Lucknow Mart',
  district: 'Lucknow',
  city: 'Lucknow',
  pincode: '226001',
});

const blyDist = makeDistributor({ id: 'd-bly', district: 'Bareilly' });
const pilibhitDist = makeDistributor({
  id: 'd-plb',
  companyName: 'Pilibhit Steel Traders',
  district: 'Pilibhit',
  pincode: '262001',
});
const lucknowDist = makeDistributor({
  id: 'd-lko',
  companyName: 'Lucknow Cement Depot',
  district: 'Lucknow',
  pincode: '226001',
});

const matchedRetailersExactOnly = findMatchingRetailersForDistributor({
  distributor: blyDist,
  shops: [blyShop, pilibhitShop, lucknowShop],
  includeNearbyDistricts: false,
});
assert.deepEqual(
  matchedRetailersExactOnly.map((m) => m.shop.id),
  ['shop-bly']
);

const matchedRetailersWithNearby = findMatchingRetailersForDistributor({
  distributor: blyDist,
  shops: [pilibhitShop, blyShop, lucknowShop],
  includeNearbyDistricts: true,
});
assert.deepEqual(
  matchedRetailersWithNearby.map((m) => m.shop.id),
  ['shop-bly', 'shop-plb']
);
assert.equal(matchedRetailersWithNearby[0].isNearbyDistrict, false);
assert.equal(matchedRetailersWithNearby[1].isNearbyDistrict, true);

const matchedDistributorsWithNearby = findMatchingDistributorsForRetailer({
  distributors: [pilibhitDist, blyDist, lucknowDist],
  state: 'Uttar Pradesh',
  district: 'Bareli',
  categoryIdOrShopType: 'Cement & Steel',
  includeNearbyDistricts: true,
});
assert.deepEqual(
  matchedDistributorsWithNearby.map((d) => d.id),
  ['d-bly', 'd-plb']
);

// 6. Category keyword matching (Cement / Steel / Paint)
assert.equal(resolveCategoryIdFromShopType('Cement & Steel Depot'), 'building_material');
assert.ok(searchShopCategories('cement').matches.some((c) => c.id === 'building_material'));

console.log('ALL_BAREILLY_DISCOVERY_TESTS_PASSED');
