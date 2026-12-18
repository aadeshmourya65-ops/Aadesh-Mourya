import assert from 'node:assert/strict';
import test from 'node:test';
import type { MaterialItem, ProductVariant } from '../src/types/opm';
import {
  buildCartItemForProduct,
  findBestMatchingVariant,
  getActiveVariantDimensionOptions,
  getCartLineKey,
  getCategoryVariantDimensions,
  recalculateVariantPricing,
  resolveEffectiveProductGallery,
  resolveEffectiveVariantPricing,
  resolveEffectiveVariantStock,
} from '../src/utils/productVariants';
import {
  resolveUniversalCategoryProfile,
  sanitizeAiExtractedProduct,
} from '../src/utils/universalProductCategory';

test("Women's Clothing (Salwar Suit): AI scan preserves embroidery/colour and never invents unverified tags", () => {
  const sanitized = sanitizeAiExtractedProduct(
    {
      identified: true,
      productName: 'Maroon Embroidered Festive Salwar Suit',
      category: "Women's Clothing",
      subcategory: 'Salwar Suit',
      colour: 'Maroon & Gold',
      material: 'Pure Cotton',
      sizeOrVariant: 'Unstitched / M Tag Visible',
      features: ['Floral Zari Embroidery', 'Included Dupatta', '₹1,499 MRP'], // price text must be stripped
      specifications: [
        { label: 'Fabric', value: 'Pure Cotton' },
        { label: 'Work', value: 'Thread Embroidery' },
        { label: 'Wash Care', value: 'Unknown' }, // uncertain value must be cleared
      ],
      fieldsRequiringConfirmation: ['Size Tag', 'Wash Care', 'Selling Price'],
      hsnCode: '6204',
      gstPercent: '5',
      confidence: 'high',
      subjectBounds: [40, 120, 960, 880],
      detailFocusBounds: [220, 320, 540, 680],
      lightingDiagnosis: {
        brightnessAdjust: 12,
        contrastAdjust: 10,
        warmth: 'neutral',
        backgroundClutterDetected: true,
        backdropHex: '#FAF9F6',
      },
    },
    "Women's Clothing"
  );

  assert.equal(sanitized.category, "Women's Clothing");
  assert.equal(sanitized.subcategory, 'Salwar Suit');
  assert.equal(sanitized.colour, 'Maroon & Gold');
  assert.equal(sanitized.material, 'Pure Cotton');
  assert.equal(sanitized.recommendedShotPlan.length, 6);
  assert.deepEqual(sanitized.recommendedVariantDimensions, ['color', 'size', 'material']);
  assert.ok(sanitized.features.every((f) => !f.includes('1,499')));
  assert.ok(sanitized.specifications.some((s) => s.label === 'Work' && s.value === 'Thread Embroidery'));
  assert.ok(!sanitized.specifications.some((s) => s.value === 'Unknown'));
  assert.deepEqual(sanitized.subjectBounds, [40, 120, 960, 880]);
  assert.deepEqual(sanitized.detailFocusBounds, [220, 320, 540, 680]);
  assert.equal(sanitized.lightingDiagnosis.backgroundClutterDetected, true);
  assert.ok(sanitized.missingAnglePrompt.length > 10);
});

test("Men's Clothing, Footwear, and Mobile Phones profiles provide distinct category shot plans & variant axes", () => {
  const mens = resolveUniversalCategoryProfile("Men's Clothing");
  const footwear = resolveUniversalCategoryProfile('Footwear');
  const mobile = resolveUniversalCategoryProfile('Mobile Phones');
  const furniture = resolveUniversalCategoryProfile('Furniture');
  const grocery = resolveUniversalCategoryProfile('Grocery');

  assert.deepEqual(mens.variantDimensions, ['color', 'size', 'material']);
  assert.equal(mens.shotPlans.length, 6);
  assert.deepEqual(footwear.variantDimensions, ['color', 'size', 'material']);
  assert.equal(footwear.defaultUnit, 'Pair');
  assert.equal(footwear.shotPlans.length, 6);
  assert.deepEqual(mobile.variantDimensions, ['ram', 'storage', 'color']);
  assert.equal(mobile.shotPlans.some((s) => s.angleKey === 'camera-module-macro'), true);
  assert.ok(furniture.variantDimensions.includes('material'));
  assert.ok(grocery.variantDimensions.includes('weight'));
  assert.deepEqual(getCategoryVariantDimensions('Mobile Phones'), ['ram', 'storage', 'color']);
});

test('Mobile Phones Multi-Variant selection, GST pricing, stock aggregation & distinct Cart lines work seamlessly', () => {
  const v8_128_black: ProductVariant = recalculateVariantPricing({
    variant: {
      id: 'var-1',
      label: '',
      ram: '8 GB',
      storage: '128 GB',
      color: 'Obsidian Black',
      saleRate: 15999,
      stock: 0, // out of stock!
      photoUrl: 'https://cdn.example.com/phone-black.webp',
    },
    gstPercent: 18,
    gstInclusive: true,
  });

  const v8_256_black: ProductVariant = recalculateVariantPricing({
    variant: {
      id: 'var-2',
      label: '',
      ram: '8 GB',
      storage: '256 GB',
      color: 'Obsidian Black',
      saleRate: 17999,
      stock: 6,
      photoUrl: 'https://cdn.example.com/phone-black-256.webp',
    },
    gstPercent: 18,
    gstInclusive: true,
  });

  const v12_256_blue: ProductVariant = recalculateVariantPricing({
    variant: {
      id: 'var-3',
      label: '',
      ram: '12 GB',
      storage: '256 GB',
      color: 'Glacier Blue',
      saleRate: 19999,
      stock: 4,
      photoUrl: 'https://cdn.example.com/phone-blue.webp',
    },
    gstPercent: 18,
    gstInclusive: true,
  });

  assert.equal(v8_128_black.label, 'Obsidian Black · 8 GB / 128 GB');
  assert.equal(v8_256_black.finalPrice, 17999);
  assert.equal(v12_256_blue.finalPrice, 19999);

  const product: MaterialItem = {
    id: 'mat-phone-1',
    shopId: 'shop-1',
    ownerUid: 'owner-1',
    type: 'Mobile Phones',
    subcategory: '5G Smartphone',
    name: 'Nova X1 5G',
    company: 'NovaTech',
    unit: 'Piece',
    purchaseRate: 0,
    saleRate: v8_128_black.basePrice,
    basePrice: v8_128_black.basePrice,
    gstAmount: v8_128_black.gstAmount,
    finalPrice: v8_128_black.finalPrice,
    gstInclusive: true,
    gstPercent: 18,
    stock: 10,
    listed: true,
    photoUrl: 'https://cdn.example.com/cover.webp',
    photoUrls: ['https://cdn.example.com/cover.webp', 'https://cdn.example.com/camera.webp'],
    catalogPhotos: [
      {
        id: 'cp-1',
        url: 'https://cdn.example.com/cover.webp',
        angleKey: 'studio-front',
        label: 'Clean Studio Front',
        sourceType: 'studio-enhanced',
        approved: true,
      },
      {
        id: 'cp-2',
        url: 'https://cdn.example.com/camera.webp',
        angleKey: 'camera-module-macro',
        label: 'Camera & Body Detail',
        sourceType: 'studio-enhanced',
        approved: true,
      },
      {
        id: 'cp-3',
        url: 'https://cdn.example.com/rejected-shot.webp',
        angleKey: 'back-angle',
        label: 'Rejected Shot',
        sourceType: 'studio-enhanced',
        approved: false,
      },
    ],
    variants: [v8_128_black, v8_256_black, v12_256_blue],
  };

  const options = getActiveVariantDimensionOptions(product.variants!);
  assert.deepEqual(
    options.map((o) => o.key),
    ['color', 'ram', 'storage']
  );

  // Switching storage to 256 GB while color is Obsidian Black picks v8_256_black cleanly
  const matched = findBestMatchingVariant(
    product.variants!,
    { color: 'Obsidian Black', ram: '8 GB', storage: '256 GB' },
    'storage'
  );
  assert.equal(matched?.id, 'var-2');

  // Switching color to Glacier Blue falls back cleanly to v12_256_blue (available variant for that color)
  const blueMatch = findBestMatchingVariant(
    product.variants!,
    { color: 'Glacier Blue', ram: '8 GB', storage: '256 GB' },
    'color'
  );
  assert.equal(blueMatch?.id, 'var-3');

  // Total stock across variants = 0 + 6 + 4 = 10, specific stock for blueMatch = 4
  assert.equal(resolveEffectiveVariantStock(product, null), 10);
  assert.equal(resolveEffectiveVariantStock(product, blueMatch), 4);

  // Gallery places variant photo first, attaches catalog labels, and excludes rejected shots
  const gallery = resolveEffectiveProductGallery(product, blueMatch);
  assert.equal(gallery[0].url, 'https://cdn.example.com/phone-blue.webp');
  assert.equal(gallery[1].label, 'Clean Studio Front');
  assert.equal(gallery[2].label, 'Camera & Body Detail');
  assert.ok(!gallery.some((g) => g.url.includes('rejected-shot')));

  // Pricing & Cart line isolation for multiple variants in the same cart
  const p256 = resolveEffectiveVariantPricing(product, matched);
  assert.equal(p256.finalPrice, 17999);

  const lineA = buildCartItemForProduct(product, 1, matched);
  const lineB = buildCartItemForProduct(product, 2, blueMatch);
  assert.notEqual(getCartLineKey(lineA), getCartLineKey(lineB));
  assert.equal(lineA.name, 'Nova X1 5G (Obsidian Black · 8 GB / 256 GB)');
  assert.equal(lineB.finalPrice, 19999);
});
