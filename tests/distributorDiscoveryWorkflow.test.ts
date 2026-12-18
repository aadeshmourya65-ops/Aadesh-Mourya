import test from 'node:test';
import assert from 'node:assert/strict';
import {
  diagnoseDistributorRetailerExclusions,
  findSmartCategoryRetailersForDistributor,
  normalizeCategoryIds,
  resolveCategoryLabels,
  resolveShopDistrictAndState,
} from '../src/utils/districtMatching';
import {
  getDistrictsForState,
  INDIAN_STATES_AND_UTS,
  resolveCanonicalDistrictDisplay,
  resolveCanonicalStateEntry,
} from '../src/utils/indianStatesAndDistricts';
import {
  isApprovedActiveDistributor,
  isApprovedActiveRetailer,
} from '../src/utils/businessRoleGuards';
import type { Distributor, MaterialItem, Shop } from '../src/types/opm';

function makeShop(overrides: Partial<Shop> = {}): Shop {
  return {
    id: 'shop-1',
    ownerUid: 'uid-r1',
    name: 'Test Shop',
    handle: 'test_shop',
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
  const categories = normalizeCategoryIds(overrides.categories || ['building_material']);
  return {
    id: 'dist-bly-1',
    ownerUid: 'uid-d1',
    fullName: 'Rajesh Gupta',
    mobile: '9837112233',
    email: 'dist@bareilly.in',
    companyName: 'Fatehganj Infra Wholesale',
    officeAddress: 'Fatehganj West, Bareilly, Uttar Pradesh',
    city: 'Bareilly',
    district: 'Bareilly',
    state: 'Uttar Pradesh',
    pincode: '243501',
    lat: 28.4582,
    lng: 79.3125,
    categories,
    categoryLabels: resolveCategoryLabels(categories),
    verified: true,
    kycStatus: 'verified',
    active: true,
    accountStatus: 'active',
    ...overrides,
  };
}

test('1. Indian States & Districts helper covers all States/UTs and Bareilly/UP districts', () => {
  assert.ok(INDIAN_STATES_AND_UTS.length >= 36);
  assert.equal(resolveCanonicalStateEntry('UP')?.name, 'Uttar Pradesh');
  assert.equal(resolveCanonicalStateEntry('उत्तर प्रदेश')?.name, 'Uttar Pradesh');

  const upDistricts = getDistrictsForState('Uttar Pradesh');
  assert.ok(upDistricts.includes('Bareilly'));
  assert.ok(upDistricts.includes('Pilibhit'));
  assert.ok(upDistricts.includes('Budaun'));
  assert.equal(resolveCanonicalDistrictDisplay('बरेली', 'Uttar Pradesh'), 'Bareilly');
});

test('2. District-wide discovery without 15 KM limit: Bareilly distributor discovers Fatehganj, Baheri & Bhojipura Building Material + subcategories', () => {
  const distributor = makeDistributor({
    state: 'Uttar Pradesh',
    district: 'Bareilly',
    officeAddress: 'Main Market, Fatehganj West, Bareilly',
    categories: ['building_material'],
  });

  const fatehganjCement = makeShop({
    id: 's-fg-cement',
    name: 'Fatehganj Cement & Sariya Depot',
    city: 'Fatehganj West',
    district: 'Bareilly',
    address: 'Fatehganj West, Bareilly',
    pincode: '243501',
    distanceKm: 2,
    shopType: 'Building Material',
  });

  const baheriSteel = makeShop({
    id: 's-baheri-steel',
    name: 'Baheri Iron & TMT Sariya',
    city: 'Baheri',
    district: 'Bareilly',
    address: 'Nainital Road, Baheri, Bareilly',
    pincode: '243201',
    distanceKm: 48, // Far beyond 15 KM
    lat: 28.7785,
    lng: 79.4958,
    shopType: 'Steel & TMT Sariya Store',
  });

  const bhojipuraBricks = makeShop({
    id: 's-bhojipura-bricks',
    name: 'Bhojipura Brick & Sand Suppliers',
    city: 'Bhojipura',
    district: 'Bareilly',
    address: 'Bhojipura Crossing, Bareilly',
    pincode: '243202',
    distanceKm: 22, // Beyond 15 KM
    lat: 28.477,
    lng: 79.439,
    shopType: 'Bricks, Sand & Gravel Yard',
  });

  const legacyShopWithMaterials: Shop = makeShop({
    id: 's-aonla-catalog',
    name: 'Aonla Traders',
    city: 'Aonla',
    district: 'Bareilly',
    address: 'Station Road, Aonla, Bareilly',
    pincode: '243301',
    distanceKm: 36,
    shopType: '',
    materials: [
      {
        id: 'm1',
        type: 'Cement',
        name: 'UltraTech OPC Cement 50kg',
        company: 'UltraTech',
        unit: 'Bag',
        purchaseRate: 350,
        saleRate: 380,
        stock: 200,
        gstPercent: 28,
        listed: true,
      } as MaterialItem,
    ],
  });

  // Unrelated categories in Bareilly -> MUST be excluded
  const bareillyGrocery = makeShop({
    id: 's-bly-kirana',
    name: 'Bareilly Super Kirana',
    shopType: 'Grocery & General Store',
  });
  const bareillyFruits = makeShop({
    id: 's-bly-fruits',
    name: 'Bareilly Fresh Fruits & Vegetables',
    shopType: 'Fruits & Vegetables',
  });
  const bareillyClothing = makeShop({
    id: 's-bly-cloth',
    name: 'Bareilly Fashion Clothing',
    shopType: 'Clothing & Garments',
  });
  const bareillyElectronics = makeShop({
    id: 's-bly-elec',
    name: 'Bareilly Electronics Hub',
    shopType: 'Electronics & Electrical',
  });

  // Other districts / states -> MUST be excluded
  const pilibhitShop = makeShop({
    id: 's-plb-bm',
    name: 'Pilibhit Building Material',
    city: 'Pilibhit',
    district: 'Pilibhit',
    state: 'Uttar Pradesh',
    pincode: '262001',
    shopType: 'Building Material',
  });
  const wrongStateShop = makeShop({
    id: 's-mh-bm',
    name: 'Mismatch State Shop',
    city: 'Bareilly',
    district: 'Bareilly',
    state: 'Maharashtra',
    pincode: '400001',
    shopType: 'Building Material',
  });

  // Pending / Rejected / Deactivated / Suspended shops -> MUST be excluded
  const pendingShop = makeShop({
    id: 's-pending',
    name: 'Pending Bareilly Cement',
    verified: false,
    kycStatus: 'pending',
  });
  const rejectedShop = makeShop({
    id: 's-rejected',
    name: 'Rejected Bareilly Cement',
    verified: true,
    kycStatus: 'rejected',
  });
  const deactivatedShop = makeShop({
    id: 's-deactivated',
    name: 'Deactivated Bareilly Cement',
    accountStatus: 'deactivated',
  });
  const suspendedShop = makeShop({
    id: 's-suspended',
    name: 'Suspended Bareilly Cement',
    accountStatus: 'suspended',
  });

  const allShops = [
    fatehganjCement,
    baheriSteel,
    bhojipuraBricks,
    legacyShopWithMaterials,
    bareillyGrocery,
    bareillyFruits,
    bareillyClothing,
    bareillyElectronics,
    pilibhitShop,
    wrongStateShop,
    pendingShop,
    rejectedShop,
    deactivatedShop,
    suspendedShop,
  ];

  const matched = findSmartCategoryRetailersForDistributor({
    distributor,
    shops: allShops,
  });

  assert.deepEqual(
    matched.map((m) => m.shop.id).sort(),
    ['s-aonla-catalog', 's-baheri-steel', 's-bhojipura-bricks', 's-fg-cement']
  );
  assert.ok(matched.every((m) => isApprovedActiveRetailer(m.shop)));

  // Check subcategory chips populated (cement, steel, bricks, sand, aggregate/gravel)
  const fgMatch = matched.find((m) => m.shop.id === 's-fg-cement');
  const baheriMatch = matched.find((m) => m.shop.id === 's-baheri-steel');
  const bhojipuraMatch = matched.find((m) => m.shop.id === 's-bhojipura-bricks');
  assert.ok((fgMatch?.matchedSubcategories || []).some((s) => s.id === 'cement'));
  assert.ok((baheriMatch?.matchedSubcategories || []).some((s) => s.id === 'steel'));
  const subIds = (bhojipuraMatch?.matchedSubcategories || []).map((s) => s.id);
  assert.ok(subIds.includes('bricks'));
  assert.ok(subIds.includes('sand'));
  assert.ok(subIds.includes('aggregate'));
});

test('3. Switching category or district & newly Admin-approved retailers update discovery automatically', () => {
  const bareillyBuilding = makeShop({
    id: 's-bly-bm',
    name: 'Bareilly Cement Store',
    district: 'Bareilly',
    shopType: 'Building Material',
  });
  const bareillyGrocery = makeShop({
    id: 's-bly-kirana',
    name: 'Bareilly Kirana Mart',
    district: 'Bareilly',
    shopType: 'Grocery & General Store',
  });
  const pilibhitGroceryPending = makeShop({
    id: 's-plb-kirana',
    name: 'Pilibhit Grocery Corner',
    city: 'Pilibhit',
    district: 'Pilibhit',
    pincode: '262001',
    shopType: 'Grocery & General Store',
    verified: false,
    kycStatus: 'pending',
  });

  // Step A: Distributor switches category to Grocery in Bareilly
  const distGroceryBareilly = makeDistributor({
    state: 'Uttar Pradesh',
    district: 'Bareilly',
    categories: ['kirana'],
  });
  const resBareillyGrocery = findSmartCategoryRetailersForDistributor({
    distributor: distGroceryBareilly,
    shops: [bareillyBuilding, bareillyGrocery, pilibhitGroceryPending],
  });
  assert.deepEqual(resBareillyGrocery.map((m) => m.shop.id), ['s-bly-kirana']);

  // Step B: Distributor updates District to Pilibhit -> pending grocery shop stays hidden
  const distGroceryPilibhit = makeDistributor({
    state: 'Uttar Pradesh',
    district: 'Pilibhit',
    officeAddress: 'Station Road, Pilibhit',
    pincode: '262001',
    categories: ['kirana'],
  });
  const beforeApprove = findSmartCategoryRetailersForDistributor({
    distributor: distGroceryPilibhit,
    shops: [bareillyBuilding, bareillyGrocery, pilibhitGroceryPending],
  });
  assert.equal(beforeApprove.length, 0);

  // Step C: Admin approves the Pilibhit Grocery shop -> automatically discovered in real time
  const pilibhitGroceryApproved = {
    ...pilibhitGroceryPending,
    verified: true,
    kycStatus: 'verified' as const,
  };
  const afterApprove = findSmartCategoryRetailersForDistributor({
    distributor: distGroceryPilibhit,
    shops: [bareillyBuilding, bareillyGrocery, pilibhitGroceryApproved],
  });
  assert.deepEqual(afterApprove.map((m) => m.shop.id), ['s-plb-kirana']);
});

test('4. Unapproved, rejected, deactivated, or suspended Distributor cannot access private retailer directory', () => {
  assert.equal(isApprovedActiveDistributor(null), false);
  assert.equal(
    isApprovedActiveDistributor(makeDistributor({ verified: false, kycStatus: 'pending' })),
    false
  );
  assert.equal(
    isApprovedActiveDistributor(makeDistributor({ verified: true, kycStatus: 'rejected' })),
    false
  );
  assert.equal(
    isApprovedActiveDistributor(makeDistributor({ active: false })),
    false
  );
  assert.equal(
    isApprovedActiveDistributor(makeDistributor({ accountStatus: 'suspended' })),
    false
  );
  assert.equal(
    isApprovedActiveDistributor(makeDistributor({ accountStatus: 'deactivated' })),
    false
  );
  assert.equal(isApprovedActiveDistributor(makeDistributor()), true);
});

test('5. Large district catalog pagination preserves all matching retailers across 12-per-page slices', () => {
  const distributor = makeDistributor({
    state: 'Uttar Pradesh',
    district: 'Bareilly',
    categories: ['building_material'],
  });
  const shops: Shop[] = Array.from({ length: 29 }, (_, idx) =>
    makeShop({
      id: `s-bly-${String(idx + 1).padStart(2, '0')}`,
      name: `Bareilly Builders ${String(idx + 1).padStart(2, '0')}`,
      district: 'Bareilly',
      shopType: 'Building Material',
    })
  );

  const matched = findSmartCategoryRetailersForDistributor({ distributor, shops });
  assert.equal(matched.length, 29);

  const page1 = matched.slice(0, 12);
  const page2 = matched.slice(12, 24);
  const page3 = matched.slice(24, 36);
  assert.equal(page1.length, 12);
  assert.equal(page2.length, 12);
  assert.equal(page3.length, 5);
  assert.equal(new Set([...page1, ...page2, ...page3].map((m) => m.shop.id)).size, 29);
});

test('6. Handles state typos, neighborhood/road stored in district field, shopType synonyms, and other-only category distributors', () => {
  const distWithTypoState = makeDistributor({
    state: 'Uttar Pardesh (UP)',
    district: 'Bareilly',
    categories: ['Building Materials'],
  });

  const civilLinesLocalityDistrict = makeShop({
    id: 's-civil-lines',
    name: 'OPM Mart Hardware & Builders',
    district: 'Civil Lines',
    city: 'Bareilly',
    state: 'U.P.',
    pincode: '243001',
    shopType: 'Building Materials',
  });

  const pilibhitRoadBareilly = makeShop({
    id: 's-plb-road',
    name: 'Pilibhit Road Cement Agency',
    district: 'Pilibhit Road',
    city: 'Bareilly',
    state: 'Utter Pradesh',
    pincode: '243006',
    shopType: 'Building Material Mart',
  });

  const resolvedRoad = resolveShopDistrictAndState(pilibhitRoadBareilly);
  assert.equal(resolvedRoad.districtNormalized, 'bareilly');
  assert.equal(resolvedRoad.stateNormalized, 'uttar pradesh');

  const matched = findSmartCategoryRetailersForDistributor({
    distributor: distWithTypoState,
    shops: [civilLinesLocalityDistrict, pilibhitRoadBareilly],
  });
  assert.deepEqual(
    matched.map((m) => m.shop.id).sort(),
    ['s-civil-lines', 's-plb-road']
  );

  // Other-only distributor discovers approved 'other' shops in same district
  const otherDist = makeDistributor({ categories: ['other'] });
  const customShop = makeShop({ id: 's-custom-other', shopType: 'Welding & Fabrication Works' });
  const otherMatched = findSmartCategoryRetailersForDistributor({
    distributor: otherDist,
    shops: [customShop],
  });
  assert.deepEqual(otherMatched.map((m) => m.shop.id), ['s-custom-other']);
});

test('7. diagnoseDistributorRetailerExclusions reports exact reasons why registered shops are excluded', () => {
  const distributor = makeDistributor({
    state: 'Uttar Pradesh',
    district: 'Bareilly',
    categories: ['building_material'],
  });

  const emptyDiag = diagnoseDistributorRetailerExclusions({
    distributor,
    shops: [],
  });
  assert.equal(emptyDiag.totalLoadedShops, 0);
  assert.match(emptyDiag.primaryExplanationEn, /No verified active shops/i);

  const kiranaBareilly = makeShop({
    id: 's-bly-kirana',
    name: 'OPM Bareilly Kirana Mart',
    shopType: 'Grocery & General Store',
  });
  const pausedBmBareilly = makeShop({
    id: 's-bly-paused',
    name: 'OPM Bareilly Paused Cement',
    shopType: 'Building Material',
    inStock: false,
  });
  const pendingBmBareilly = makeShop({
    id: 's-bly-pending',
    name: 'OPM Bareilly Pending Cement',
    verified: false,
    kycStatus: 'pending',
  });
  const wrongStateBareilly = makeShop({
    id: 's-mh-bareilly',
    name: 'Maharashtra Bareilly Shop',
    state: 'Maharashtra',
    district: 'Bareilly',
    pincode: '400001',
  });
  const pilibhitBm = makeShop({
    id: 's-plb-bm',
    name: 'Pilibhit Builders',
    district: 'Pilibhit',
    city: 'Pilibhit',
    pincode: '262001',
  });

  const diag = diagnoseDistributorRetailerExclusions({
    distributor,
    shops: [
      kiranaBareilly,
      pausedBmBareilly,
      pendingBmBareilly,
      wrongStateBareilly,
      pilibhitBm,
    ],
  });

  assert.equal(diag.totalLoadedShops, 5);
  assert.equal(diag.matchedCount, 0);
  assert.equal(diag.countsByReason.category_mismatch, 1);
  assert.equal(diag.countsByReason.out_of_stock, 1);
  assert.equal(diag.countsByReason.not_approved, 1);
  assert.equal(diag.countsByReason.state_mismatch, 1);
  assert.equal(diag.countsByReason.district_mismatch, 1);
  assert.equal(diag.otherCategoryApprovedInDistrict.length, 1);
  assert.match(diag.primaryExplanationEn, /category mismatch/i);
  assert.match(diag.primaryExplanationEn, /Grocery & General Store/i);

  // Active matched shop hidden only by subcategory filter
  const matchedShop = makeShop({
    id: 's-bly-cement',
    name: 'OPM Bareilly Cement Traders',
    shopType: 'Cement Store',
  });
  const subFilterDiag = diagnoseDistributorRetailerExclusions({
    distributor,
    shops: [matchedShop],
    subcategoryFilterId: 'bricks',
  });
  assert.equal(subFilterDiag.countsByReason.subcategory_filter, 1);
  assert.match(subFilterDiag.primaryExplanationEn, /subcategory filter/i);
});
