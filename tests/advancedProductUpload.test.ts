import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import {
  lookupProductByBarcode,
  normalizeAndDetectBarcode,
} from '../server/barcodeLookupService';
import { enhanceProductPhotoWithBgRemoval } from '../server/imageEnhancementService';
import {
  SHOP_CATEGORIES,
  getProductFormConfig,
} from '../src/utils/shopCategories';
import { resolveUniversalCategoryProfile } from '../src/utils/universalProductCategory';

test('normalizeAndDetectBarcode classifies EAN-13, EAN-8, UPC-A, Code-128, and invalid barcodes accurately', () => {
  const ean13 = normalizeAndDetectBarcode('8901058851238');
  assert.equal(ean13.valid, true);
  assert.equal(ean13.format, 'EAN-13');
  assert.equal(ean13.barcode, '8901058851238');

  const upca = normalizeAndDetectBarcode('012345678905');
  assert.equal(upca.valid, true);
  assert.equal(upca.format, 'UPC-A');
  assert.equal(upca.checkDigitValid, true);

  const ean8 = normalizeAndDetectBarcode('96385074');
  assert.equal(ean8.valid, true);
  assert.equal(ean8.format, 'EAN-8');
  assert.equal(ean8.checkDigitValid, true);

  const sku = normalizeAndDetectBarcode('SKU-OPM-402');
  assert.equal(sku.valid, true);
  assert.equal(sku.format, 'Code-128 / SKU');

  const invalid = normalizeAndDetectBarcode('12');
  assert.equal(invalid.valid, false);
  assert.equal(invalid.format, 'Code-128 / SKU');
});

test('lookupProductByBarcode rejects short/invalid barcode cleanly without throwing', async () => {
  const res = await lookupProductByBarcode({ barcode: '123' });
  assert.equal(res.found, false);
  assert.equal(res.source, 'validation');
});

test('all 17 shop categories resolve valid form configurations and universal profiles', () => {
  assert.equal(SHOP_CATEGORIES.length, 17);
  for (const cat of SHOP_CATEGORIES) {
    const formEn = getProductFormConfig(cat.displayValue, 'en');
    const formHi = getProductFormConfig(cat.displayValue, 'hi');
    assert.ok(formEn.defaultProductType, `${cat.id} missing defaultProductType`);
    assert.ok(formEn.unitOptions.length >= 2, `${cat.id} missing unitOptions`);
    assert.ok(formEn.headerTitleHi && formHi.headerTitleHi, `${cat.id} missing titles`);

    const profile = resolveUniversalCategoryProfile(formEn.defaultProductType || cat.displayValue);
    assert.ok(profile.specFields.length >= 2, `${cat.id} missing universal specFields`);
    assert.ok(profile.recommendedUnits.length >= 2, `${cat.id} missing recommendedUnits`);
  }
});

test('enhanceProductPhotoWithBgRemoval removes hand/clutter outside subjectBounds and outputs both Pure White #FFFFFF WebP and Transparent PNG', async () => {
  // Synthetic 640x640 product photo: light grey wall background + brown skin-tone hand strip at bottom-left + bright blue product centered
  const width = 640;
  const height = 640;
  const channels = 3;
  const raw = Buffer.alloc(width * height * channels);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * channels;
      // Default messy shop/wall gray
      let r = 205;
      let g = 200;
      let b = 195;

      // Dangling hand area outside the product bounding box (bottom-left corner)
      if (y > 460 && x < 210) {
        r = 185;
        g = 128;
        b = 98;
      }

      // Crisp centered product box: [ymin=200, xmin=250, ymax=800, xmax=750] => pixel [128..512, 160..480]
      if (y >= 160 && y <= 480 && x >= 190 && x <= 450) {
        r = 22;
        g = 86;
        b = 198;
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
    }
  }

  const inputJpg = await sharp(raw, { raw: { width, height, channels } })
    .jpeg({ quality: 92 })
    .toBuffer();

  const enhanced = await enhanceProductPhotoWithBgRemoval({
    imageBase64: inputJpg.toString('base64'),
    mimeType: 'image/jpeg',
    includeCutout: true,
    subjectBounds: [240, 290, 760, 710],
  });

  assert.equal(enhanced.width, 1200);
  assert.equal(enhanced.height, 1200);
  assert.ok(enhanced.enhancedBase64.length > 500, 'Expected valid WebP output');
  assert.ok(enhanced.cutoutPngBase64 && enhanced.cutoutPngBase64.length > 500, 'Expected transparent PNG cutout');

  // Verify corner pixel on Pure White WebP is #FFFFFF (255,255,255)
  const webpMeta = await sharp(Buffer.from(enhanced.enhancedBase64, 'base64'))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  assert.equal(webpMeta.data[0], 255);
  assert.equal(webpMeta.data[1], 255);
  assert.equal(webpMeta.data[2], 255);

  // Verify PNG cutout has transparent corner pixel (alpha === 0)
  const pngMeta = await sharp(Buffer.from(enhanced.cutoutPngBase64!, 'base64'))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  assert.equal(pngMeta.info.channels, 4);
  assert.equal(pngMeta.data[3], 0);
});

test('firestore.rules and firebase-blueprint.json stay synced with barcode, mrp, and bgMode', () => {
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const blueprintText = fs.readFileSync(
    path.resolve(process.cwd(), 'firebase-blueprint.json'),
    'utf8'
  );

  for (const field of ['barcode', 'mrp', 'bgMode']) {
    assert.ok(rulesText.includes(`'${field}'`), `firestore.rules missing ${field}`);
    assert.ok(blueprintText.includes(`"${field}"`), `firebase-blueprint.json missing ${field}`);
  }
});
