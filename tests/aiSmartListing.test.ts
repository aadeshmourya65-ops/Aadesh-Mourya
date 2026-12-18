import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractStructuredTextFromHtml,
  validateSafePublicProductUrl,
} from '../server/productLinkExtractor';
import { sanitizeAiExtractedProduct } from '../src/utils/universalProductCategory';

test('sanitizeAiExtractedProduct extracts weight, packagingDetails & additionalInfo without hallucinating uncertain values', () => {
  const result = sanitizeAiExtractedProduct(
    {
      identified: true,
      productName: 'UltraTech PPC Cement 50 Kg',
      category: 'Cement',
      subcategory: 'PPC Cement',
      brand: 'UltraTech',
      model: '53 Grade',
      colour: 'Grey',
      material: 'Portland Pozzolana',
      sizeOrVariant: '50 Kg Bag',
      weight: '50 Kg',
      unit: 'Bag',
      packagingDetails: 'Moisture-resistant laminated HDPE bag, MRP ₹410',
      additionalInfo: 'BIS IS 1489 Part 1 certified · 1 Year Shelf Stability if dry',
      description: 'High-strength PPC cement suitable for slab, plaster & masonry.',
      features: ['Crack resistant', 'Low heat of hydration'],
      hsnCode: '2523',
      gstPercent: '28',
      confidence: 'high',
    },
    'Building Materials'
  );

  assert.equal(result.productName, 'UltraTech PPC Cement 50 Kg');
  assert.equal(result.weight, '50 Kg');
  // cleanVisibleSpecValue blocks price/MRP strings so AI never leaks price text into packagingDetails
  assert.equal(result.packagingDetails, '');
  assert.equal(result.additionalInfo, 'BIS IS 1489 Part 1 certified · 1 Year Shelf Stability if dry');

  const uncertain = sanitizeAiExtractedProduct({
    identified: true,
    productName: 'Steel Water Bottle',
    brand: 'unknown',
    weight: 'approx',
    packagingDetails: 'Sealed corrugated retail box',
    additionalInfo: 'BPA free food-grade stainless steel',
  });

  assert.equal(uncertain.brand, '');
  assert.equal(uncertain.weight, '');
  assert.equal(uncertain.packagingDetails, 'Sealed corrugated retail box');
  assert.equal(uncertain.additionalInfo, 'BPA free food-grade stainless steel');
});

test('validateSafePublicProductUrl blocks private/internal SSRF targets and non-HTTP schemes', async () => {
  const blockedUrls = [
    'http://localhost:3000/test',
    'http://127.0.0.1/admin',
    'http://169.254.169.254/latest/meta-data/',
    'http://10.0.0.5/internal',
    'http://192.168.1.10/router',
    'http://[::1]:8080/',
    'javascript:alert(1)',
    'file:///etc/passwd',
    'https://user:secret@example.com/item',
  ];

  for (const url of blockedUrls) {
    await assert.rejects(validateSafePublicProductUrl(url));
  }

  const publicIpUrl = await validateSafePublicProductUrl('https://8.8.8.8/product');
  assert.equal(publicIpUrl.hostname, '8.8.8.8');
});

test('extractStructuredTextFromHtml parses product title, meta, JSON-LD and strips scripts/styles', () => {
  const sampleHtml = `
    <!doctype html>
    <html>
      <head>
        <title>Bajaj GX 8 Mixer Grinder 750W | Official Store</title>
        <meta name="description" content="750W Titan motor with 3 stainless steel jars." />
        <meta property="product:brand" content="Bajaj" />
        <style>.hidden { display: none; }</style>
        <script type="application/ld+json">
          {"@type":"Product","name":"Bajaj GX 8","brand":"Bajaj","weight":"4.2 Kg","model":"GX-8"}
        </script>
        <script>window.__hack = "ignore script text";</script>
      </head>
      <body>
        <h1>Bajaj GX 8 750W Mixer Grinder</h1>
        <p>Includes 3 Stainless Steel Jars, 2 Year Product Warranty.</p>
      </body>
    </html>
  `;

  const extracted = extractStructuredTextFromHtml(sampleHtml);
  assert.equal(extracted.title, 'Bajaj GX 8 Mixer Grinder 750W | Official Store');
  assert.ok(extracted.summaryText.includes('Meta Info:'));
  assert.ok(extracted.summaryText.includes('Product Structured Data:'));
  assert.ok(extracted.summaryText.includes('750W Titan motor'));
  assert.ok(!extracted.summaryText.includes('ignore script text'));
  assert.ok(!extracted.summaryText.includes('display: none'));
});
