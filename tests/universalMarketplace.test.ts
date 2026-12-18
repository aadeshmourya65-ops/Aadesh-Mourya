import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCategoryVisionInstructions,
  buildEmptySpecsForCategory,
  getProductGalleryUrls,
  MAX_PRODUCT_PHOTOS,
  resolveUniversalCategoryProfile,
  sanitizeAiExtractedProduct,
  UNIVERSAL_CATEGORY_LIST,
} from '../src/utils/universalProductCategory';
import { findMatchingShopProducts, searchShopCatalog } from '../src/utils/productSearch';
import { calculateProductGstPricing, resolveStoredProductGstPricing } from '../src/utils/gstCalculator';
import { MaterialItem, Shop } from '../src/types/opm';

test('supports all 20 explicit universal retail categories plus dynamic custom categories', () => {
  const expectedCategories = [
    'Mobile Phones',
    'Electronics',
    'Cement',
    'Sand',
    'Bricks',
    'Steel',
    'Building Materials',
    'Hardware',
    'Paint',
    'Vegetables',
    'Fruits',
    'Grocery',
    'Clothing',
    'Footwear',
    'Furniture',
    'Medical',
    'Stationery',
    'Cosmetics',
    'Dairy',
    'Restaurant/Food',
  ];

  for (const cat of expectedCategories) {
    assert.ok(UNIVERSAL_CATEGORY_LIST.includes(cat), `Missing category ${cat}`);
    const profile = resolveUniversalCategoryProfile(cat);
    assert.equal(profile.label, cat);
    assert.ok(profile.specFields.length >= 3, `Expected spec template fields for ${cat}`);
    assert.ok(profile.visionFocus.length > 20);
  }

  const custom = resolveUniversalCategoryProfile('Solar Inverters');
  assert.equal(custom.id, 'custom');
  assert.equal(custom.label, 'Solar Inverters');
  assert.ok(custom.specFields.includes('Brand'));

  const mobileSpecs = buildEmptySpecsForCategory('Mobile Phones', [
    { label: 'Brand', value: 'Samsung', confirmed: true },
    { label: 'Storage', value: '128 GB', confirmed: true },
  ]);
  assert.equal(mobileSpecs.find((s) => s.label === 'Brand')?.value, 'Samsung');
  assert.equal(mobileSpecs.find((s) => s.label === 'RAM')?.value, '');
  assert.equal(mobileSpecs.find((s) => s.label === 'RAM')?.confirmed, false);

  const cementSpecs = buildEmptySpecsForCategory('Cement');
  assert.deepEqual(
    cementSpecs.map((s) => s.label),
    ['Brand', 'Bag Weight', 'Cement Type', 'Grade', 'Packaging']
  );

  const promptGuide = buildCategoryVisionInstructions('Clothing');
  assert.match(promptGuide, /Clothing/i);
  assert.match(promptGuide, /Fabric/i);
});

test('sanitizes AI vision output strictly without inventing prices, weights, or unknown text', () => {
  const dirty = sanitizeAiExtractedProduct(
    {
      identified: true,
      productName: 'UltraTech Weather Plus Cement',
      category: 'Cement',
      brand: 'UltraTech',
      model: 'N/A',
      colour: 'unknown',
      quantity: '50 Kg',
      unit: 'Bag',
      description: 'Water-repellent Portland Pozzolana Cement bag for damp-proof masonry.',
      features: ['Water repellent', 'High durability', 'Water repellent', '₹390 MRP'],
      specifications: [
        { label: 'Bag Weight', value: '50 Kg', confirmed: true },
        { label: 'Cement Type', value: 'PPC', confirmed: true },
        { label: 'Grade', value: 'unclear', confirmed: false },
        { label: 'Suggested Price', value: '₹410', confirmed: true },
      ],
      hsnCode: '252329',
      gstPercent: '28',
      gstTaxStatus: 'taxable',
      confidence: 'high',
    },
    'Cement'
  );

  assert.equal(dirty.identified, true);
  assert.equal(dirty.category, 'Cement');
  assert.equal(dirty.brand, 'UltraTech');
  assert.equal(dirty.model, '');
  assert.equal(dirty.colour, '');
  assert.deepEqual(dirty.features, ['Water repellent', 'High durability']);
  assert.equal(dirty.specifications.some((s) => /410|₹/.test(s.value)), false);
  assert.equal(dirty.specifications.some((s) => s.label === 'Grade'), false);
  assert.equal(dirty.hsnCode, '252329');
  assert.equal(dirty.gstPercent, '28');
  // Unreadable / seller-owned fields MUST be surfaced for retailer confirmation
  assert.ok(dirty.fieldsRequiringConfirmation.includes('Selling Price'));
  assert.ok(dirty.fieldsRequiringConfirmation.includes('Available Stock'));
  assert.ok(dirty.fieldsRequiringConfirmation.includes('Grade'));
  assert.ok(dirty.fieldsRequiringConfirmation.includes('Packaging'));
});

test('manages 1 to 12 product gallery photos cleanly and caps duplicates', () => {
  const photos = Array.from({ length: 15 }, (_, i) => `https://cdn.example.com/p-${i + 1}.jpg`);
  photos.push('https://cdn.example.com/p-1.jpg');

  const urls = getProductGalleryUrls({
    photoUrl: 'https://cdn.example.com/cover.jpg',
    photoUrls: photos,
  });

  assert.equal(urls.length, MAX_PRODUCT_PHOTOS);
  assert.equal(MAX_PRODUCT_PHOTOS, 12);
  assert.equal(urls[0], 'https://cdn.example.com/p-1.jpg');
  assert.equal(new Set(urls).size, 12);
});

test('reads and preserves exact retailer photo order for 1, 5, 10, and 12 product photos', () => {
  for (const count of [1, 5, 10, 12]) {
    const orderedUrls = Array.from(
      { length: count },
      (_, idx) => `https://firebasestorage.googleapis.com/v0/b/opg-marts.firebasestorage.app/o/photo_${idx + 1}.jpg`
    );
    const resolved = getProductGalleryUrls({
      photoUrl: orderedUrls[0],
      photoUrls: orderedUrls,
    });
    assert.equal(resolved.length, count);
    assert.deepEqual(resolved, orderedUrls);
  }
});

test('preserves multi-photo fallback data URIs, legacy arrays, and filters broken data URIs in order', () => {
  for (const count of [1, 5, 10, 12]) {
    const fallbackDataUrls = Array.from(
      { length: count },
      (_, idx) => `data:image/jpeg;base64,AAA_${idx + 1}`
    );
    const resolved = getProductGalleryUrls({
      photoUrl: fallbackDataUrls[0],
      photoUrls: fallbackDataUrls,
    });
    assert.equal(resolved.length, count);
    assert.deepEqual(resolved, fallbackDataUrls);
  }

  const legacyResolved = getProductGalleryUrls({
    images: ['https://cdn.example.com/1.jpg', 'data:image/jpeg;base64,BBB_2', 'data:image/jpeg;truncated'],
    photoUrl: 'https://cdn.example.com/1.jpg',
  });
  assert.deepEqual(legacyResolved, [
    'https://cdn.example.com/1.jpg',
    'data:image/jpeg;base64,BBB_2',
  ]);
});

test('universal catalog search matches across brand, model, features, specifications, and custom categories', () => {
  const catalog: MaterialItem[] = [
    {
      id: 'm1',
      shopId: 's1',
      ownerUid: 'owner-1',
      name: 'Redmi Note 13 5G',
      company: 'Xiaomi',
      brand: 'Xiaomi',
      model: 'Note 13 5G',
      type: 'Mobile Phones',
      unit: 'Piece',
      purchaseRate: 14000,
      saleRate: 15254.24,
      basePrice: 15254.24,
      gstPercent: 18,
      gstAmount: 2745.76,
      finalPrice: 18000,
      gstMode: 'inclusive',
      gstInclusive: true,
      stock: 6,
      listed: true,
      features: ['108MP Camera', '5000mAh Battery'],
      specifications: [
        { label: 'RAM', value: '8 GB', confirmed: true },
        { label: 'Storage', value: '256 GB', confirmed: true },
        { label: 'Colour', value: 'Arctic White', confirmed: true },
      ],
    },
    {
      id: 'm2',
      shopId: 's1',
      ownerUid: 'owner-1',
      name: 'Fresh Desi Tomatoes',
      company: 'Local Farm',
      type: 'Vegetables',
      unit: 'Kg',
      purchaseRate: 30,
      saleRate: 40,
      basePrice: 40,
      gstPercent: 0,
      gstAmount: 0,
      finalPrice: 40,
      gstInclusive: false,
      stock: 50,
      listed: true,
      specifications: [{ label: 'Variety', value: 'Organic Vine Tomato', confirmed: true }],
    },
    {
      id: 'm3',
      shopId: 's1',
      ownerUid: 'owner-1',
      name: 'Cotton Kurta Set',
      company: 'Jaipur Looms',
      brand: 'Jaipur Looms',
      type: 'Clothing',
      unit: 'Set',
      purchaseRate: 800,
      saleRate: 1100,
      gstPercent: 12,
      stock: 0,
      listed: true,
    },
  ];

  // Match by RAM/Storage spec inside Mobile Phones
  const specMatches = searchShopCatalog(catalog, 'Arctic White 256 GB', { includeOutOfStock: false });
  assert.equal(specMatches.length, 1);
  assert.equal(specMatches[0].id, 'm1');

  // Match by feature
  const featureMatches = searchShopCatalog(catalog, '108MP', { includeOutOfStock: false });
  assert.equal(featureMatches.length, 1);
  assert.equal(featureMatches[0].id, 'm1');

  // Match Vegetables by organic variety specification
  const vegMatches = searchShopCatalog(catalog, 'Organic Vine', { includeOutOfStock: false });
  assert.equal(vegMatches.length, 1);
  assert.equal(vegMatches[0].id, 'm2');

  // Out-of-stock excluded in shop discovery
  const shop: Shop = {
    id: 's1',
    ownerUid: 'owner-1',
    name: 'Bharat Mega Store',
    handle: 'bharat-mega-store',
    ownerName: 'Amit Kumar',
    contact: '9876543210',
    address: 'Fatehganj West',
    city: 'Bareilly',
    tehsil: 'Meerganj',
    district: 'Bareilly',
    state: 'Uttar Pradesh',
    pincode: '243501',
    gstNumber: '09ABCDE1234F1Z5',
    lat: 28.45,
    lng: 79.31,
    distanceKm: 2.5,
    coverageAreaKm: 15,
    rating: 4.8,
    reviewCount: 24,
    verified: true,
    kycStatus: 'verified',
    inStock: true,
    deliveryBaseFee: 50,
    deliveryBaseKm: 5,
    deliveryExtraPerKm: 10,
    fare5Km: 50,
    fare10Km: 100,
    fare15Km: 150,
    rentalEnabled: false,
    mapCoords: { x: 0, y: 0 },
    materials: catalog,
  };
  assert.equal(findMatchingShopProducts(shop, 'Cotton Kurta').length, 0);

  // Verify inclusive mobile phone pricing avoids double GST
  const storedPricing = resolveStoredProductGstPricing(catalog[0]);
  assert.equal(storedPricing.finalPrice, 18000);
  const exclSample = calculateProductGstPricing({ enteredPrice: 100, gstPercent: 18, gstInclusive: false });
  assert.equal(exclSample.finalPrice, 118);
});
