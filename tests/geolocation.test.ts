import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDistanceKm,
  formatFullCustomerAddress,
  validateCustomerAddressFields,
} from '../src/utils/geoAndPricing';
import { isApprovedActiveRetailer } from '../src/utils/businessRoleGuards';
import type { Shop } from '../src/types/opm';

function makeShop(overrides: Partial<Shop> = {}): Shop {
  return {
    id: 'shop-fgw',
    ownerUid: 'uid-fgw',
    name: 'Fatehganj West Hardware & Cement',
    handle: 'fatehganj_hardware',
    ownerName: 'Suresh Kumar',
    verified: true,
    kycStatus: 'verified',
    rating: 4.7,
    reviewCount: 12,
    distanceKm: 0,
    lat: 28.4586,
    lng: 79.3056,
    address: 'Main Market, Fatehganj West, Bareilly, Uttar Pradesh',
    villageLocality: 'Main Market',
    town: 'Fatehganj West',
    city: 'Fatehganj West',
    tehsil: 'Meerganj',
    district: 'Bareilly',
    state: 'Uttar Pradesh',
    pincode: '',
    country: 'India',
    locationSource: 'geocoded-address',
    gstNumber: '09ABCDE1234F1Z5',
    contact: '9837000011',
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

test('1. Address validation works independently without PIN code and rejects malformed non-empty PINs', () => {
  // Valid village address without any PIN code
  const err1 = validateCustomerAddressFields({
    address: 'Khatose Soriya',
    city: 'Khatose Soriya',
    district: 'Bareilly',
    state: 'Uttar Pradesh',
    pincode: '',
  });
  assert.equal(err1, null);

  // Freeform village + district + state without PIN code
  const err2 = validateCustomerAddressFields({
    address: 'Khatose Soriya, Bareilly, Uttar Pradesh',
  });
  assert.equal(err2, null);

  // Invalid non-empty PIN code still returns a clear error
  const errBadPin = validateCustomerAddressFields({
    address: 'Khatose Soriya',
    city: 'Khatose Soriya',
    district: 'Bareilly',
    state: 'Uttar Pradesh',
    pincode: '123',
  });
  assert.ok(errBadPin && errBadPin.includes('PIN'));

  // Missing locality/city/district still prompts user
  const errMissingPlace = validateCustomerAddressFields({
    address: '',
    city: '',
    tehsil: '',
    district: '',
    state: '',
    pincode: '',
  });
  assert.ok(errMissingPlace);

  // Address formatting omits hyphenated PIN when PIN is empty
  const formatted = formatFullCustomerAddress({
    address: 'Khatose Soriya',
    city: 'Khatose Soriya',
    tehsil: 'Meerganj',
    district: 'Bareilly',
    state: 'Uttar Pradesh',
    pincode: '',
  });
  assert.equal(formatted, 'Khatose Soriya, Meerganj, Bareilly, Uttar Pradesh');
});

test('2. Haversine straight-line distance & 15km approved-active shop filter', () => {
  // Customer: Khatose Soriya, Bareilly, Uttar Pradesh
  const customerLat = 28.4867;
  const customerLng = 79.2958;

  // Retailer: Fatehganj West, Bareilly, Uttar Pradesh (~3.3 km away)
  const nearApprovedShop = makeShop({
    id: 'shop-near-approved',
    lat: 28.4586,
    lng: 79.3056,
  });
  // Unapproved nearby shop (must be hidden)
  const nearPendingShop = makeShop({
    id: 'shop-near-pending',
    verified: false,
    kycStatus: 'pending',
    lat: 28.46,
    lng: 79.304,
  });
  // Suspended nearby shop (must be hidden)
  const nearSuspendedShop = makeShop({
    id: 'shop-near-suspended',
    accountStatus: 'suspended',
    lat: 28.462,
    lng: 79.302,
  });
  // Approved shop beyond 15 km (e.g., Rampur / Pilibhit / Bareilly outer > 20 km)
  const farApprovedShop = makeShop({
    id: 'shop-far-approved',
    city: 'Lucknow',
    district: 'Lucknow',
    lat: 26.8467,
    lng: 80.9462,
  });

  const kmToFatehganjWest = calculateDistanceKm(
    customerLat,
    customerLng,
    nearApprovedShop.lat,
    nearApprovedShop.lng
  );
  assert.ok(
    kmToFatehganjWest >= 2.5 && kmToFatehganjWest <= 4.5,
    `Expected ~3.3 km between Khatose Soriya and Fatehganj West, got ${kmToFatehganjWest}`
  );

  const visibleShops = [nearApprovedShop, nearPendingShop, nearSuspendedShop, farApprovedShop]
    .filter((s) => isApprovedActiveRetailer(s))
    .map((s) => ({
      ...s,
      distanceKm: calculateDistanceKm(customerLat, customerLng, s.lat, s.lng),
    }))
    .filter((s) => s.distanceKm <= 15)
    .sort((a, b) => a.distanceKm - b.distanceKm);

  assert.deepEqual(
    visibleShops.map((s) => s.id),
    ['shop-near-approved']
  );
  assert.equal(visibleShops[0].distanceKm, kmToFatehganjWest);
});
