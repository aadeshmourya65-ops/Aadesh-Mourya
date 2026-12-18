import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCustomerSmartSuggestions } from '../src/utils/productSearch';
import type { MaterialItem, Shop } from '../src/types/opm';

function makeMaterial(overrides: Partial<MaterialItem>): MaterialItem {
  return {
    id: 'mat-1',
    shopId: 'shop-1',
    ownerUid: 'owner-1',
    type: 'Cement',
    name: 'UltraTech OPC Cement 50kg',
    company: 'UltraTech',
    brand: 'UltraTech',
    unit: 'Bag',
    purchaseRate: 340,
    saleRate: 380,
    gstPercent: 28,
    gstInclusive: false,
    stock: 45,
    listed: true,
    photoUrl: 'https://example.com/cement-thumb.webp',
    ...overrides,
  };
}

function makeShop(overrides: Partial<Shop>): Shop {
  return {
    id: 'shop-1',
    ownerUid: 'owner-1',
    name: 'Sharma Building Store',
    handle: 'sharma_building',
    ownerName: 'Rajesh Sharma',
    shopType: 'Building Material',
    verified: true,
    kycStatus: 'verified',
    accountStatus: 'active',
    rating: 4.8,
    reviewCount: 24,
    distanceKm: 2.4,
    straightLineKm: 2.4,
    lat: 28.367,
    lng: 79.4304,
    address: 'Civil Lines, Bareilly',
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

const cementShop = makeShop({
  id: 'shop-cement',
  name: 'Sharma Building Material',
  shopType: 'Building Material',
  distanceKm: 1.8,
  straightLineKm: 1.8,
  materials: [
    makeMaterial({
      id: 'm-cem',
      shopId: 'shop-cement',
      name: 'UltraTech Cement 50kg',
      type: 'Cement',
      brand: 'UltraTech',
      finalPrice: 486,
      photoUrl: 'https://cdn.example.com/ultratech.webp',
    }),
    makeMaterial({
      id: 'm-sariya',
      shopId: 'shop-cement',
      name: 'Tata Tiscon TMT Bar 12mm',
      type: 'Steel',
      brand: 'Tata',
      unit: 'Ton',
      saleRate: 58000,
      finalPrice: 68440,
      gstPercent: 18,
    }),
    makeMaterial({
      id: 'm-out-of-stock',
      shopId: 'shop-cement',
      name: 'Out of Stock Cement',
      stock: 0,
    }),
  ],
});

const kiranaShop = makeShop({
  id: 'shop-kirana',
  name: 'Gupta Kirana & General Store',
  shopType: 'Grocery & General Store',
  distanceKm: 3.1,
  straightLineKm: 3.1,
  materials: [
    makeMaterial({
      id: 'm-aata',
      shopId: 'shop-kirana',
      name: 'Aashirvaad Shudh Chakki Atta 5kg',
      type: 'Grains & Flours',
      brand: 'Aashirvaad',
      company: 'ITC',
      unit: 'Pack',
      saleRate: 220,
      gstPercent: 5,
      finalPrice: 231,
      photoUrl: 'https://cdn.example.com/atta.webp',
    }),
  ],
});

const unapprovedShop = makeShop({
  id: 'shop-unverified',
  name: 'Pending Store',
  verified: false,
  kycStatus: 'pending',
  materials: [
    makeMaterial({
      id: 'm-secret',
      shopId: 'shop-unverified',
      name: 'Hidden Cement',
    }),
  ],
});

test('supports Hindi Devanagari search across real Firestore products, shops, and categories', () => {
  const cementRes = buildCustomerSmartSuggestions({
    shops: [cementShop, kiranaShop, unapprovedShop],
    nearbyShops: [cementShop, kiranaShop],
    query: 'सीमेंट',
  });
  assert.equal(cementRes.products.length, 1);
  assert.equal(cementRes.products[0].product.id, 'm-cem');
  assert.equal(cementRes.products[0].shop.id, 'shop-cement');
  assert.equal(cementRes.products[0].thumbnailUrl, 'https://cdn.example.com/ultratech.webp');
  assert.equal(cementRes.products[0].isNearby, true);

  const flourRes = buildCustomerSmartSuggestions({
    shops: [cementShop, kiranaShop, unapprovedShop],
    nearbyShops: [cementShop, kiranaShop],
    query: 'आटा',
  });
  assert.equal(flourRes.products.length, 1);
  assert.equal(flourRes.products[0].product.id, 'm-aata');
  assert.equal(flourRes.products[0].finalPrice, 231);

  const kiranaRes = buildCustomerSmartSuggestions({
    shops: [cementShop, kiranaShop, unapprovedShop],
    nearbyShops: [cementShop, kiranaShop],
    query: 'किराना',
  });
  assert.ok(kiranaRes.shops.some((s) => s.shop.id === 'shop-kirana'));
  assert.ok(kiranaRes.categories.some((c) => c.category.id === 'kirana'));
});

test('supports English brand, product, and shop search without returning unapproved or out-of-stock items', () => {
  const res = buildCustomerSmartSuggestions({
    shops: [cementShop, kiranaShop, unapprovedShop],
    nearbyShops: [cementShop, kiranaShop],
    query: 'Cement',
  });
  assert.equal(res.products.length, 1);
  assert.equal(res.products[0].product.name, 'UltraTech Cement 50kg');
  assert.equal(
    res.shops.some((s) => s.shop.id === 'shop-unverified'),
    false
  );

  const brandRes = buildCustomerSmartSuggestions({
    shops: [cementShop, kiranaShop],
    nearbyShops: [cementShop, kiranaShop],
    query: 'Aashirvaad',
  });
  assert.equal(brandRes.products.length, 1);
  assert.equal(brandRes.products[0].brandLabel, 'Aashirvaad');
});

test('empty query exposes only real Firestore-backed categories & products (zero fake results)', () => {
  const emptyRes = buildCustomerSmartSuggestions({
    shops: [],
    nearbyShops: [],
    query: '',
  });
  assert.equal(emptyRes.products.length, 0);
  assert.equal(emptyRes.shops.length, 0);
  assert.equal(emptyRes.categories.length, 0);
});
