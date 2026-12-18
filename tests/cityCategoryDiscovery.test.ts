import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCityCategoryDiscoveryResults,
  extractDynamicLocationsFromItems,
  isDistributorEligibleForPublicDiscovery,
  isShopEligibleForPublicDiscovery,
  toDiscoveryBusinessItems,
} from '../src/utils/cityCategoryDiscovery';
import type { Distributor, Shop } from '../src/types/opm';

function makeShop(overrides: Partial<Shop> = {}): Shop {
  return {
    id: 'shop-1',
    ownerUid: 'uid-r1',
    name: 'Bareilly Traders',
    handle: 'bareilly_traders',
    ownerName: 'Ramesh Verma',
    verified: true,
    kycStatus: 'verified',
    rating: 4.7,
    reviewCount: 10,
    distanceKm: 2,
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
    id: 'dist-1',
    ownerUid: 'uid-d1',
    fullName: 'Rajesh Gupta',
    mobile: '9837112233',
    email: 'dist@example.in',
    companyName: 'Bareilly Infra Wholesale',
    officeAddress: 'Transport Nagar, Bareilly',
    city: 'Bareilly',
    district: 'Bareilly',
    state: 'Uttar Pradesh',
    pincode: '243001',
    lat: 28.367,
    lng: 79.4304,
    categories: ['building_material', 'hardware', 'paint'],
    categoryLabels: [
      'Building Material',
      'Hardware & Sanitary',
      'Paint & Polish Shop',
    ],
    verified: true,
    kycStatus: 'verified',
    active: true,
    accountStatus: 'active',
    ...overrides,
  };
}

const bareillyShop = makeShop({
  id: 'shop-bly-1',
  name: 'Rohilkhand Cement Store',
  city: 'Bareilly',
  district: 'Bareilly',
  shopType: 'Building Material',
});

const bareillyGroceryShop = makeShop({
  id: 'shop-bly-2',
  name: 'Bareilly Grocery Mart',
  city: 'Bareilly',
  district: 'Bareilly',
  shopType: 'Grocery & General Store',
});

const pilibhitShop = makeShop({
  id: 'shop-plb-1',
  name: 'Pilibhit Medical & Pharma',
  address: 'Station Road, Pilibhit, Uttar Pradesh',
  city: 'Pilibhit',
  district: 'Pilibhit',
  pincode: '262001',
  shopType: 'Medical Store & Pharmacy',
});

const bareillyDist = makeDistributor({
  id: 'dist-bly-1',
  companyName: 'Bareilly Multi-Category Supply',
  city: 'Bareilly',
  district: 'Bareilly',
  categories: ['building_material', 'hardware', 'paint'],
});

const pilibhitDist = makeDistributor({
  id: 'dist-plb-1',
  companyName: 'Pilibhit Agro Distributors',
  officeAddress: 'Market Yard, Pilibhit',
  city: 'Pilibhit',
  district: 'Pilibhit',
  pincode: '262001',
  categories: ['kirana'],
  categoryLabels: ['Grocery & General Store'],
});

test('1. Strict city/district isolation: Bareilly selection returns ONLY Bareilly businesses', () => {
  const result = buildCityCategoryDiscoveryResults({
    shops: [bareillyShop, bareillyGroceryShop, pilibhitShop],
    distributors: [bareillyDist, pilibhitDist],
    selectedLocation: 'Bareilly',
  });

  const ids = result.items.map((item) => item.id).sort();
  assert.deepEqual(ids, ['dist-bly-1', 'shop-bly-1', 'shop-bly-2']);
  assert.equal(result.retailerCount, 2);
  assert.equal(result.distributorCount, 1);
});

test('2. Strict city/district isolation: Pilibhit selection returns ONLY Pilibhit businesses', () => {
  const result = buildCityCategoryDiscoveryResults({
    shops: [bareillyShop, bareillyGroceryShop, pilibhitShop],
    distributors: [bareillyDist, pilibhitDist],
    selectedLocation: 'Pilibhit',
  });

  const ids = result.items.map((item) => item.id).sort();
  assert.deepEqual(ids, ['dist-plb-1', 'shop-plb-1']);
  assert.equal(result.retailerCount, 1);
  assert.equal(result.distributorCount, 1);
});

test('3. Empty state: returns 0 items for unregistered city or empty category in city', () => {
  const emptyCity = buildCityCategoryDiscoveryResults({
    shops: [bareillyShop, pilibhitShop],
    distributors: [bareillyDist, pilibhitDist],
    selectedLocation: 'Agra',
  });
  assert.equal(emptyCity.items.length, 0);

  const emptyCategoryInBareilly = buildCityCategoryDiscoveryResults({
    shops: [bareillyShop, pilibhitShop],
    distributors: [bareillyDist, pilibhitDist],
    selectedLocation: 'Bareilly',
    selectedCategory: 'medical',
  });
  assert.equal(emptyCategoryInBareilly.items.length, 0);
});

test('4. Zero hardcoding: newly approved shops/distributors in any new Indian city appear dynamically', () => {
  const sitapurShop = makeShop({
    id: 'shop-sitapur-1',
    name: 'Sitapur Hardware Palace',
    address: 'Lalbagh Crossing, Sitapur, Uttar Pradesh',
    city: 'Sitapur',
    district: 'Sitapur',
    pincode: '261001',
    shopType: 'Hardware & Sanitary',
  });
  const moradabadDist = makeDistributor({
    id: 'dist-mbd-1',
    companyName: 'Moradabad Brass & Electricals',
    officeAddress: 'Kanth Road, Moradabad',
    city: 'Moradabad',
    district: 'Moradabad',
    pincode: '244001',
    categories: ['electrical'],
    categoryLabels: ['Electronics & Electrical'],
  });

  const result = buildCityCategoryDiscoveryResults({
    shops: [bareillyShop, sitapurShop],
    distributors: [moradabadDist],
    selectedLocation: 'Sitapur',
  });

  assert.deepEqual(result.items.map((i) => i.id), ['shop-sitapur-1']);

  const availableKeys = result.availableLocations.map((loc) => loc.key);
  assert.ok(availableKeys.includes('sitapur'));
  assert.ok(availableKeys.includes('moradabad'));
  assert.ok(availableKeys.includes('bareilly'));

  const moradabadOnly = buildCityCategoryDiscoveryResults({
    shops: [bareillyShop, sitapurShop],
    distributors: [moradabadDist],
    selectedLocation: 'Moradabad',
    selectedCategory: 'electrical',
  });
  assert.deepEqual(moradabadOnly.items.map((i) => i.id), ['dist-mbd-1']);
});

test('5. Multi-select category matching for Distributors & single category matching for Retailers', () => {
  for (const cat of ['building_material', 'hardware', 'paint']) {
    const res = buildCityCategoryDiscoveryResults({
      shops: [bareillyShop, bareillyGroceryShop],
      distributors: [bareillyDist],
      selectedLocation: 'Bareilly',
      selectedCategory: cat,
    });
    assert.ok(
      res.items.some((i) => i.id === 'dist-bly-1'),
      `Distributor should match selected category ${cat}`
    );
    assert.equal(
      res.items.some((i) => i.id === 'shop-bly-2'),
      false,
      `Grocery shop should NOT match category ${cat}`
    );
  }

  const groceryOnly = buildCityCategoryDiscoveryResults({
    shops: [bareillyShop, bareillyGroceryShop],
    distributors: [bareillyDist],
    selectedLocation: 'Bareilly',
    selectedCategory: 'kirana',
  });
  assert.deepEqual(groceryOnly.items.map((i) => i.id), ['shop-bly-2']);
});

test('6. Pending, Rejected, Deactivated, and Suspended shops & distributors never appear', () => {
  const pendingShop = makeShop({ id: 's-pending', verified: false, kycStatus: 'pending' });
  const rejectedShop = makeShop({ id: 's-rejected', verified: true, kycStatus: 'rejected' });
  const inactiveShop = makeShop({ id: 's-inactive', inStock: false });
  const deactivatedShop = makeShop({ id: 's-deactivated', accountStatus: 'deactivated' });
  const suspendedShop = makeShop({ id: 's-suspended', accountStatus: 'suspended' });

  const pendingDist = makeDistributor({ id: 'd-pending', verified: false, kycStatus: 'pending' });
  const rejectedDist = makeDistributor({ id: 'd-rejected', verified: true, kycStatus: 'rejected' });
  const inactiveDist = makeDistributor({ id: 'd-inactive', active: false });
  const deactivatedDist = makeDistributor({ id: 'd-deactivated', accountStatus: 'deactivated' });
  const suspendedDist = makeDistributor({ id: 'd-suspended', accountStatus: 'suspended' });

  for (const badShop of [pendingShop, rejectedShop, inactiveShop, deactivatedShop, suspendedShop]) {
    assert.equal(isShopEligibleForPublicDiscovery(badShop), false);
  }
  for (const badDist of [pendingDist, rejectedDist, inactiveDist, deactivatedDist, suspendedDist]) {
    assert.equal(isDistributorEligibleForPublicDiscovery(badDist), false);
  }

  const res = buildCityCategoryDiscoveryResults({
    shops: [bareillyShop, pendingShop, rejectedShop, inactiveShop, deactivatedShop, suspendedShop],
    distributors: [
      bareillyDist,
      pendingDist,
      rejectedDist,
      inactiveDist,
      deactivatedDist,
      suspendedDist,
    ],
    selectedLocation: 'Bareilly',
  });

  assert.deepEqual(res.items.map((i) => i.id).sort(), ['dist-bly-1', 'shop-bly-1']);
});

test('7. extractDynamicLocationsFromItems ignores ineligible businesses so inactive cities do not leak into filters', () => {
  const pendingCityShop = makeShop({
    id: 's-kanpur-pending',
    city: 'Kanpur',
    district: 'Kanpur',
    verified: false,
    kycStatus: 'pending',
  });
  const eligibleItems = toDiscoveryBusinessItems([bareillyShop, pendingCityShop], []);
  const locations = extractDynamicLocationsFromItems(eligibleItems);

  assert.deepEqual(
    locations.map((l) => l.key),
    ['bareilly']
  );
});

test('8. Customer viewerRole strictly excludes distributors even when allowDistributors is passed', () => {
  const customerDiscovery = buildCityCategoryDiscoveryResults({
    shops: [bareillyShop, bareillyGroceryShop],
    distributors: [bareillyDist],
    selectedLocation: 'Bareilly',
    viewerRole: 'customer',
    allowDistributors: true,
    businessTypeFilter: 'all',
  });

  assert.deepEqual(
    customerDiscovery.items.map((i) => i.id).sort(),
    ['shop-bly-1', 'shop-bly-2']
  );
  assert.equal(customerDiscovery.distributorCount, 0);
  assert.equal(customerDiscovery.retailerCount, 2);
  assert.ok(customerDiscovery.items.every((i) => i.businessType === 'retailer'));
});

test('9. Smaller town and village names like Fatehganj are never overwritten by Bareilly district', () => {
  const fatehganjShop = makeShop({
    id: 'shop-fg-1',
    name: 'Fatehganj Building Traders',
    villageLocality: 'Bhitura',
    town: 'Fatehganj West',
    city: 'Fatehganj West',
    tehsil: 'Meerganj',
    district: 'Bareilly',
    state: 'Uttar Pradesh',
    pincode: '243501',
    address: 'Main Market, Bhitura, Fatehganj West, Bareilly',
  });

  const fgItems = toDiscoveryBusinessItems([fatehganjShop], [], { allowDistributors: false });
  assert.equal(fgItems.length, 1);
  assert.equal(fgItems[0].location.villageLocality, 'Bhitura');
  assert.equal(fgItems[0].location.town, 'Fatehganj West');
  assert.equal(fgItems[0].location.districtDisplay, 'Bareilly');
  assert.equal(fgItems[0].location.cityDisplay, 'Bhitura, Fatehganj West');
  assert.equal(fgItems[0].location.cityKey, 'fatehganj west');

  const locations = extractDynamicLocationsFromItems(fgItems);
  assert.equal(locations[0].key, 'fatehganj west');
  assert.equal(locations[0].displayName, 'Bhitura, Fatehganj West');

  const byTown = buildCityCategoryDiscoveryResults({
    shops: [fatehganjShop, bareillyShop],
    distributors: [],
    selectedLocation: 'Fatehganj West',
    viewerRole: 'customer',
  });
  assert.deepEqual(
    byTown.items.map((i) => i.id),
    ['shop-fg-1']
  );

  const byDistrict = buildCityCategoryDiscoveryResults({
    shops: [fatehganjShop, bareillyShop],
    distributors: [],
    selectedLocation: 'Bareilly',
    viewerRole: 'customer',
  });
  assert.deepEqual(
    byDistrict.items.map((i) => i.id).sort(),
    ['shop-bly-1', 'shop-fg-1']
  );
});

