import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterApprovedActiveRetailers,
  filterPermittedDistributorsForRetailer,
  formatAuthenticLocationLabel,
  getAuthenticLocalPlaceName,
  getDistributorBusinessImage,
  getDistributorProductImage,
  getRetailerOwnerImage,
  getRetailerShopImage,
  isApprovedActiveDistributor,
  isApprovedActiveRetailer,
} from '../src/utils/businessRoleGuards';
import {
  calculateDistanceKm,
  fetchRoadDistancesBatchViaServer,
} from '../src/utils/geoAndPricing';
import type { Distributor, DistributorProduct, Shop } from '../src/types/opm';

function makeShop(overrides: Partial<Shop> = {}): Shop {
  return {
    id: 'shop-1',
    ownerUid: 'uid-r1',
    name: 'Fatehganj Traders',
    handle: 'fatehganj_traders',
    ownerName: 'Ramesh Verma',
    ownerPhoto: 'https://example.com/retailer-owner.jpg',
    shopPhoto: 'https://example.com/retailer-shop.jpg',
    verified: true,
    kycStatus: 'verified',
    rating: 4.8,
    reviewCount: 14,
    distanceKm: 2.1,
    lat: 28.4582,
    lng: 79.3125,
    address: 'Unasi Chauraha, Fatehganj West, Bareilly',
    villageLocality: 'Unasi Chauraha',
    town: 'Fatehganj West',
    city: 'Fatehganj West',
    tehsil: 'Meerganj',
    district: 'Bareilly',
    state: 'Uttar Pradesh',
    pincode: '243501',
    country: 'India',
    locationSource: 'map-pin',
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
    id: 'dist-1',
    ownerUid: 'uid-d1',
    fullName: 'Rajesh Gupta',
    mobile: '9837112233',
    email: 'dist@example.in',
    companyName: 'Rohilkhand Wholesale Depot',
    officeAddress: 'Transport Nagar, Bareilly',
    city: 'Bareilly',
    district: 'Bareilly',
    state: 'Uttar Pradesh',
    pincode: '243001',
    photoUrl: 'https://example.com/distributor-warehouse.jpg',
    lat: 28.367,
    lng: 79.4304,
    categories: ['building_material'],
    categoryLabels: ['Building Material'],
    verified: true,
    kycStatus: 'verified',
    active: true,
    accountStatus: 'active',
    ...overrides,
  };
}

test('1. Role approval & active guards strictly gate retailers and distributors', () => {
  const activeShop = makeShop();
  const suspendedShop = makeShop({ id: 'shop-sus', accountStatus: 'suspended' });
  const unverifiedShop = makeShop({ id: 'shop-unv', verified: false, kycStatus: 'pending' });
  const rejectedShop = makeShop({ id: 'shop-rej', verified: true, kycStatus: 'rejected' });

  assert.equal(isApprovedActiveRetailer(activeShop), true);
  assert.equal(isApprovedActiveRetailer(suspendedShop), false);
  assert.equal(isApprovedActiveRetailer(unverifiedShop), false);
  assert.equal(isApprovedActiveRetailer(rejectedShop), false);

  assert.deepEqual(
    filterApprovedActiveRetailers([activeShop, suspendedShop, unverifiedShop, rejectedShop]).map(
      (s) => s.id
    ),
    ['shop-1']
  );

  const activeDist = makeDistributor();
  const inactiveDist = makeDistributor({ id: 'dist-off', active: false });
  assert.equal(isApprovedActiveDistributor(activeDist), true);
  assert.equal(isApprovedActiveDistributor(inactiveDist), false);

  assert.equal(
    filterPermittedDistributorsForRetailer([activeDist, inactiveDist], 'customer').length,
    0
  );
  assert.equal(
    filterPermittedDistributorsForRetailer([activeDist, inactiveDist], 'guest').length,
    0
  );
  assert.deepEqual(
    filterPermittedDistributorsForRetailer([activeDist, inactiveDist], 'retailer').map((d) => d.id),
    ['dist-1']
  );
});

test('2. Business image separation blocks distributor photos from customer/guest and unapproved business photos', () => {
  const shop = makeShop();
  const unapprovedShop = makeShop({ verified: false, kycStatus: 'pending' });
  const dist = makeDistributor();
  const distProduct: DistributorProduct = {
    id: 'dp-1',
    distributorId: 'dist-1',
    ownerUid: 'uid-d1',
    categoryId: 'building_material',
    categoryLabel: 'Building Material',
    name: 'OPC Cement 50kg',
    unit: 'Bag',
    wholesalePrice: 340,
    stock: 500,
    gstPercent: 28,
    photoUrl: 'https://example.com/wholesale-cement.jpg',
    listed: true,
  };

  assert.equal(getRetailerShopImage(shop), 'https://example.com/retailer-shop.jpg');
  assert.equal(getRetailerOwnerImage(shop), 'https://example.com/retailer-owner.jpg');
  assert.equal(getRetailerShopImage(unapprovedShop), '');
  assert.equal(
    getRetailerShopImage(unapprovedShop, { allowUnapprovedOwnerView: true }),
    'https://example.com/retailer-shop.jpg'
  );

  assert.equal(getDistributorBusinessImage(dist, 'customer'), '');
  assert.equal(getDistributorBusinessImage(dist, 'guest'), '');
  assert.equal(
    getDistributorBusinessImage(dist, 'retailer'),
    'https://example.com/distributor-warehouse.jpg'
  );

  assert.equal(getDistributorProductImage(distProduct, 'customer'), '');
  assert.equal(getDistributorProductImage(distProduct, 'guest'), '');
  assert.equal(
    getDistributorProductImage(distProduct, 'retailer'),
    'https://example.com/wholesale-cement.jpg'
  );
});

test('3. Authentic local place formatting keeps Fatehganj West separate from Bareilly district', () => {
  const place = getAuthenticLocalPlaceName({
    villageLocality: 'Bhitura',
    town: 'Fatehganj West',
    city: 'Fatehganj West',
    tehsil: 'Meerganj',
    district: 'Bareilly',
    state: 'Uttar Pradesh',
  });
  assert.equal(place, 'Bhitura, Fatehganj West');

  const full = formatAuthenticLocationLabel(
    {
      villageLocality: 'Bhitura',
      town: 'Fatehganj West',
      city: 'Fatehganj West',
      tehsil: 'Meerganj',
      district: 'Bareilly',
      state: 'Uttar Pradesh',
      pincode: '243501',
      country: 'India',
    },
    { includeCountry: true, includePincode: true }
  );
  assert.equal(
    full,
    'Bhitura, Fatehganj West, Meerganj, Bareilly, Uttar Pradesh, India - 243501'
  );
});

test('4. GPS distance accuracy and honest routing fallback (no 1.15x fake estimation or 0 km)', async () => {
  // Bhitura (28.4685, 79.2980) -> Unasi Chauraha, Fatehganj West (28.4565, 79.3145)
  const km = calculateDistanceKm(28.4685, 79.298, 28.4565, 79.3145);
  assert.ok(km >= 1.8 && km <= 2.4, `Expected ~2.1 km between Bhitura and Unasi Chauraha, got ${km}`);

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ error: 'Routing unavailable' }), {
      status: 503,
      headers: { 'content-type': 'application/json' },
    })) as typeof fetch;

  try {
    const res = await fetchRoadDistancesBatchViaServer({
      originLat: 28.4685,
      originLng: 79.298,
      destinations: [{ id: 'shop-unasi', lat: 28.4565, lng: 79.3145 }],
    });
    const metric = res.resultsById['shop-unasi'];
    assert.ok(metric);
    assert.equal(metric.straightLineKm, km);
    assert.equal(metric.roadDistanceKm, null);
    assert.equal(metric.routeAvailable, false);
    assert.equal(metric.distanceSource, 'straight-line-gps');
    assert.equal(metric.isEstimated, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
