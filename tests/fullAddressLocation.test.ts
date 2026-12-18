import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateGoogleResultPrecision,
  extractIndianComponentsFromGoogle,
  parseStructuredIndianAddress,
} from '../src/utils/indianAddress';
import { calculateDistanceKm, formatFullCustomerAddress } from '../src/utils/geoAndPricing';
import { isApprovedActiveRetailer } from '../src/utils/businessRoleGuards';
import { buildShopWritePayload } from '../src/services/firestoreService';
import type { Shop } from '../src/types/opm';

function makeShop(overrides: Partial<Shop> = {}): Shop {
  return {
    id: 'shop-fgw-1',
    ownerUid: 'uid-fgw-1',
    name: 'Fatehganj West Builders & Cement',
    handle: 'fatehganj_builders',
    ownerName: 'Rajendra Gangwar',
    verified: true,
    kycStatus: 'verified',
    rating: 4.8,
    reviewCount: 24,
    distanceKm: 0,
    lat: 28.4586,
    lng: 79.3056,
    address: 'Main Market, Fatehganj West, Tehsil Meerganj, Bareilly, Uttar Pradesh',
    villageLocality: 'Main Market',
    town: 'Fatehganj West',
    city: 'Fatehganj West',
    tehsil: 'Meerganj',
    district: 'Bareilly',
    state: 'Uttar Pradesh',
    pincode: '243501',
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

test('1. Single-field complete address parser handles Bareilly villages, mohallas, tehsil, district, state, and PIN', () => {
  const parwariya = parseStructuredIndianAddress(
    'Parwariya Village, Fatehganj West, Tehsil Meerganj, District Bareilly, Uttar Pradesh, PIN 243501'
  );
  assert.equal(parwariya.villageOrMohalla, 'Parwariya');
  assert.equal(parwariya.nearbyTown, 'Fatehganj West');
  assert.equal(parwariya.tehsil, 'Meerganj');
  assert.equal(parwariya.district, 'Bareilly');
  assert.equal(parwariya.state, 'Uttar Pradesh');
  assert.equal(parwariya.pincode, '243501');
  assert.equal(parwariya.isPinOnly, false);
  assert.equal(parwariya.hasLocalPlaceTokens, true);

  const khatose = parseStructuredIndianAddress('Khatose Soriya, Bareilly, Uttar Pradesh');
  assert.equal(khatose.villageOrMohalla, 'Khatose Soriya');
  assert.equal(khatose.district, 'Bareilly');
  assert.equal(khatose.state, 'Uttar Pradesh');
  assert.equal(khatose.pincode, '');
  assert.equal(khatose.isPinOnly, false);

  const mohallaQila = parseStructuredIndianAddress('Mohalla Qila, Bareilly, UP 243003');
  assert.equal(mohallaQila.villageOrMohalla, 'Qila');
  assert.equal(mohallaQila.district, 'Bareilly');
  assert.equal(mohallaQila.state, 'Uttar Pradesh');
  assert.equal(mohallaQila.pincode, '243003');
  assert.equal(mohallaQila.isPinOnly, false);

  const bhitaura = parseStructuredIndianAddress('Bhitaura, Fatehganj West, Meerganj, Bareilly, 243501');
  assert.equal(bhitaura.villageOrMohalla, 'Bhitaura');
  assert.equal(bhitaura.nearbyTown, 'Fatehganj West');
  assert.equal(bhitaura.tehsil, 'Meerganj');
  assert.equal(bhitaura.district, 'Bareilly');
  assert.equal(bhitaura.pincode, '243501');

  const pinOnly = parseStructuredIndianAddress('243501');
  assert.equal(pinOnly.pincode, '243501');
  assert.equal(pinOnly.isPinOnly, true);
});

test('2. Google Places/Geocoding Indian component extraction and coarse/postal_code precision guard', () => {
  const extracted = extractIndianComponentsFromGoogle([
    { longText: 'Parwariya', types: ['sublocality_level_1', 'sublocality', 'political'] },
    { longText: 'Fatehganj West', types: ['locality', 'political'] },
    { longText: 'Meerganj Tehsil', types: ['administrative_area_level_3', 'political'] },
    { longText: 'Bareilly District', types: ['administrative_area_level_2', 'political'] },
    { longText: 'Uttar Pradesh', types: ['administrative_area_level_1', 'political'] },
    { longText: '243501', types: ['postal_code'] },
  ]);
  assert.equal(extracted.villageLocality, 'Parwariya');
  assert.equal(extracted.town, 'Fatehganj West');
  assert.equal(extracted.tehsil, 'Meerganj');
  assert.equal(extracted.district, 'Bareilly');
  assert.equal(extracted.state, 'Uttar Pradesh');
  assert.equal(extracted.pincode, '243501');

  const parsedVillage = parseStructuredIndianAddress(
    'Parwariya Village, Fatehganj West, Tehsil Meerganj, District Bareilly, UP 243501'
  );
  // Postal-code-only Google hit must trigger coarse + manual pin confirmation
  const postalOnlyPrecision = evaluateGoogleResultPrecision(['postal_code'], 'APPROXIMATE', parsedVillage);
  assert.equal(postalOnlyPrecision.precision, 'coarse');
  assert.equal(postalOnlyPrecision.requiresPinConfirmation, true);

  // District-only hit when user typed a specific village must require confirmation
  const adminOnlyPrecision = evaluateGoogleResultPrecision(
    ['administrative_area_level_2', 'political'],
    'APPROXIMATE',
    parsedVillage
  );
  assert.equal(adminOnlyPrecision.precision, 'coarse');
  assert.equal(adminOnlyPrecision.requiresPinConfirmation, true);

  // Sublocality/village hit is precise and does not force coarse confirmation
  const villagePrecision = evaluateGoogleResultPrecision(
    ['sublocality_level_1', 'political'],
    'GEOMETRIC_CENTER',
    parsedVillage
  );
  assert.equal(villagePrecision.precision, 'locality');
  assert.equal(villagePrecision.requiresPinConfirmation, false);
});

test('3. Shared PIN code villages maintain distinct coordinates, distinct KM distances, and strict <=15 KM non-centroid shop filtering', () => {
  // Both villages share PIN 243501 but sit at different real coordinates around Fatehganj West
  const parwariyaCoords = { lat: 28.4975, lng: 79.3182 }; // ~4.5 km NNE of Fatehganj West
  const khatoseCoords = { lat: 28.4867, lng: 79.2958 }; // ~3.3 km NW of Fatehganj West

  const fatehganjShop = makeShop({
    id: 'shop-fgw-valid',
    lat: 28.4586,
    lng: 79.3056,
    pincode: '243501',
    locationSource: 'geocoded-address',
  });
  // Unconfirmed legacy pincode-centroid shop at same PIN (must be excluded!)
  const centroidShop = makeShop({
    id: 'shop-fgw-centroid',
    lat: 28.459,
    lng: 79.306,
    pincode: '243501',
    locationSource: 'pincode-centroid',
  });
  // Shop beyond 15 KM (Bareilly outer / Faridpur ~38 km)
  const farShop = makeShop({
    id: 'shop-far-38km',
    town: 'Faridpur',
    city: 'Faridpur',
    lat: 28.2089,
    lng: 79.5387,
    pincode: '243503',
    locationSource: 'geocoded-address',
  });

  const kmFromParwariya = calculateDistanceKm(
    parwariyaCoords.lat,
    parwariyaCoords.lng,
    fatehganjShop.lat,
    fatehganjShop.lng
  );
  const kmFromKhatose = calculateDistanceKm(
    khatoseCoords.lat,
    khatoseCoords.lng,
    fatehganjShop.lat,
    fatehganjShop.lng
  );
  assert.notEqual(kmFromParwariya, kmFromKhatose);
  assert.ok(kmFromParwariya > 3 && kmFromParwariya < 6);
  assert.ok(kmFromKhatose > 2 && kmFromKhatose < 5);

  const discoverFor = (lat: number, lng: number) =>
    [fatehganjShop, centroidShop, farShop]
      .filter((s) => isApprovedActiveRetailer(s) && s.locationSource !== 'pincode-centroid')
      .map((s) => ({ ...s, distanceKm: calculateDistanceKm(lat, lng, s.lat, s.lng) }))
      .filter((s) => s.distanceKm <= 15);

  assert.deepEqual(
    discoverFor(parwariyaCoords.lat, parwariyaCoords.lng).map((s) => s.id),
    ['shop-fgw-valid']
  );

  // Full saved customer address formats cleanly with village + town + tehsil + district + state + PIN
  const formatted = formatFullCustomerAddress({
    address: 'Parwariya Village',
    villageLocality: 'Parwariya',
    town: 'Fatehganj West',
    tehsil: 'Meerganj',
    district: 'Bareilly',
    state: 'Uttar Pradesh',
    pincode: '243501',
  });
  assert.ok(formatted.includes('Parwariya'));
  assert.ok(formatted.includes('Fatehganj West'));
  assert.ok(formatted.includes('Meerganj'));
  assert.ok(formatted.includes('Bareilly'));
  assert.ok(formatted.includes('243501'));
});

test('4. Firestore shop payload rejects pincode-centroid locationSource', () => {
  assert.throws(() => {
    buildShopWritePayload(
      makeShop({ locationSource: 'pincode-centroid' }),
      'uid-fgw-1',
      false
    );
  }, /PIN-code centroid cannot be saved/);
});
