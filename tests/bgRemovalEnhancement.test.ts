import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import {
  enhanceProductPhotoWithBgRemoval,
  getBgRemovalProviderStatus,
} from '../server/imageEnhancementService.ts';

test('getBgRemovalProviderStatus reports real built-in neural-local-sharp provider cleanly', () => {
  const status = getBgRemovalProviderStatus();
  assert.equal(status.neuralLocalReady, true);
  assert.ok(['remove-bg', 'clipdrop', 'neural-local-sharp'].includes(status.activeProvider));
});

test('enhanceProductPhotoWithBgRemoval removes cluttered room background onto pure #FFFFFF WebP and preserves authentic subject color', async () => {
  // Synthetic product shot: dark cluttered shop wall/shelf background + distinct red product centerpiece
  const svg = [
    '<svg width="480" height="480" xmlns="http://www.w3.org/2000/svg">',
    '  <rect width="480" height="480" fill="#4b5563"/>',
    '  <rect x="24" y="24" width="90" height="420" fill="#6b7280"/>',
    '  <rect x="360" y="30" width="95" height="410" fill="#374151"/>',
    '  <rect x="145" y="85" width="190" height="300" rx="22" fill="#b91c1c"/>',
    '</svg>',
  ].join('');
  const pngBuffer = await sharp(Buffer.from(svg)).png().toBuffer();

  const out = await enhanceProductPhotoWithBgRemoval({
    imageBase64: pngBuffer.toString('base64'),
    mimeType: 'image/png',
    category: 'Clothing',
    includeCutout: true,
    webpQuality: 88,
  });

  assert.equal(out.mimeType, 'image/webp');
  assert.equal(out.width, 1200);
  assert.equal(out.height, 1200);
  assert.equal(out.bgRemoved, true);
  assert.ok(out.foregroundCoverage > 0.05);
  assert.ok(out.enhancedBytes > 200);
  assert.ok(out.cutoutPngBase64 && out.cutoutPngBase64.length > 100);

  const webpBuf = Buffer.from(out.enhancedBase64, 'base64');
  // WebP RIFF...WEBP magic bytes check
  assert.equal(webpBuf.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(webpBuf.subarray(8, 12).toString('ascii'), 'WEBP');

  // Top-left & top-right studio corners MUST be Pure White (#FFFFFF)
  const topLeft = await sharp(webpBuf).extract({ left: 4, top: 4, width: 1, height: 1 }).raw().toBuffer();
  const topRight = await sharp(webpBuf).extract({ left: 1194, top: 4, width: 1, height: 1 }).raw().toBuffer();
  assert.deepEqual(Array.from(topLeft), [255, 255, 255]);
  assert.deepEqual(Array.from(topRight), [255, 255, 255]);

  // Center of product must preserve authentic crimson/red hue (R >> G & R >> B)
  const center = await sharp(webpBuf).extract({ left: 600, top: 600, width: 1, height: 1 }).raw().toBuffer();
  assert.ok(center[0] > 150 && center[0] > center[1] * 3 && center[0] > center[2] * 3);
});

test('enhanceProductPhotoWithBgRemoval supports 4:5 catalog portrait framing and validates empty payloads', async () => {
  await assert.rejects(
    () =>
      enhanceProductPhotoWithBgRemoval({
        imageBase64: '   ',
        mimeType: 'image/jpeg',
      }),
    /empty|invalid/i
  );

  const svg =
    '<svg width="360" height="360" xmlns="http://www.w3.org/2000/svg"><rect width="360" height="360" fill="#64748b"/><circle cx="180" cy="180" r="95" fill="#1d4ed8"/></svg>';
  const pngBuffer = await sharp(Buffer.from(svg)).png().toBuffer();

  const portrait = await enhanceProductPhotoWithBgRemoval({
    imageBase64: pngBuffer.toString('base64'),
    mimeType: 'image/png',
    category: 'Footwear',
    aspectRatio: '4:5',
  });

  assert.equal(portrait.mimeType, 'image/webp');
  assert.equal(portrait.width, 960);
  assert.equal(portrait.height, 1200);
});
