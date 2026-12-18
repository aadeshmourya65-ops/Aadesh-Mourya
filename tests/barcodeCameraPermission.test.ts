import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  classifyCameraError,
  isAndroidDevice,
  requestCameraMediaStreamWithFallback,
  tryOpenNativeAppSettings,
} from '../src/utils/cameraPermission';
import {
  buildProductSearchFields,
  findMatchingShopProducts,
} from '../src/utils/productSearch';
import type { MaterialItem, Shop } from '../src/types/opm';

test('classifyCameraError differentiates temporary denial vs permanent denial vs insecure vs busy hardware', () => {
  const tempDenied = classifyCameraError(
    Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }),
    { queriedPermission: 'prompt', elapsedMs: 1200, isSecureContext: true, hasMediaDevices: true }
  );
  assert.equal(tempDenied.state, 'denied');
  assert.equal(tempDenied.canRetry, true);
  assert.equal(tempDenied.needsAppSettings, false);

  const permDenied = classifyCameraError(
    Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }),
    { queriedPermission: 'denied', elapsedMs: 25, isSecureContext: true, hasMediaDevices: true }
  );
  assert.equal(permDenied.state, 'permanently_denied');
  assert.equal(permDenied.canRetry, true);
  assert.equal(permDenied.needsAppSettings, true);

  const insecure = classifyCameraError(null, {
    isSecureContext: false,
    hasMediaDevices: false,
  });
  assert.equal(insecure.state, 'insecure_context');
  assert.equal(insecure.canRetry, false);

  const unsupported = classifyCameraError(null, {
    isSecureContext: true,
    hasMediaDevices: false,
  });
  assert.equal(unsupported.state, 'unsupported');
  assert.equal(unsupported.canRetry, false);

  const noCam = classifyCameraError(
    Object.assign(new Error('Requested device not found'), { name: 'NotFoundError' }),
    { isSecureContext: true, hasMediaDevices: true }
  );
  assert.equal(noCam.state, 'no_camera');
  assert.equal(noCam.canRetry, true);

  const camBusy = classifyCameraError(
    Object.assign(new Error('Could not start video source'), { name: 'NotReadableError' }),
    { isSecureContext: true, hasMediaDevices: true }
  );
  assert.equal(camBusy.state, 'camera_in_use');
  assert.equal(camBusy.canRetry, true);
});

test('isAndroidDevice detects Android user agents across Chrome and WebView', () => {
  assert.equal(
    isAndroidDevice(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36'
    ),
    true
  );
  assert.equal(
    isAndroidDevice(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36'
    ),
    false
  );
});

test('requestCameraMediaStreamWithFallback falls back on OverconstrainedError and aborts immediately on NotAllowedError', async () => {
  const originalNavigator = globalThis.navigator;
  try {
    // Case 1: Tier 1 fails OverconstrainedError -> Tier 2 succeeds
    let calls = 0;
    const fakeStream = { getTracks: () => [] } as unknown as MediaStream;
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        mediaDevices: {
          getUserMedia: async () => {
            calls += 1;
            if (calls === 1) {
              throw Object.assign(new Error('Constraint not satisfied'), {
                name: 'OverconstrainedError',
              });
            }
            return fakeStream;
          },
        },
      },
    });
    const resolved = await requestCameraMediaStreamWithFallback();
    assert.equal(resolved, fakeStream);
    assert.equal(calls, 2);

    // Case 2: NotAllowedError must NOT retry additional tiers (would waste gesture / cause multi-prompt)
    let deniedCalls = 0;
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        mediaDevices: {
          getUserMedia: async () => {
            deniedCalls += 1;
            throw Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' });
          },
        },
      },
    });
    await assert.rejects(() => requestCameraMediaStreamWithFallback(), /Permission denied/);
    assert.equal(deniedCalls, 1);
  } finally {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: originalNavigator,
    });
  }
});

test('tryOpenNativeAppSettings detects Android/Capacitor bridge and returns false in plain desktop/browser', () => {
  assert.equal(tryOpenNativeAppSettings(), false);

  const originalWindow = (globalThis as { window?: unknown }).window;
  let openedNative = false;
  try {
    (globalThis as { window?: unknown }).window = {
      Android: {
        openAppSettings: () => {
          openedNative = true;
        },
      },
    };
    assert.equal(tryOpenNativeAppSettings(), true);
    assert.equal(openedNative, true);
  } finally {
    (globalThis as { window?: unknown }).window = originalWindow;
  }
});

test('buildProductSearchFields & findMatchingShopProducts match product barcodes accurately', () => {
  const sampleProduct = {
    id: 'mat-barcode-1',
    shopId: 'shop-1',
    ownerUid: 'owner-1',
    type: 'Kirana & Grocery',
    company: 'Nestle',
    name: 'Maggi 2-Minute Noodles 70g',
    brand: 'Nestle',
    unit: 'Packet',
    barcode: '8901058851238',
    purchaseRate: 11,
    saleRate: 14,
    stock: 100,
    gstPercent: 5,
    listed: true,
  } as unknown as MaterialItem;

  const sampleShop = {
    id: 'shop-1',
    name: 'Shree Kirana Store',
    shopType: 'Kirana & Grocery',
    city: 'Bareilly',
    address: 'Civil Lines, Bareilly',
    approved: true,
    blocked: false,
    materials: [sampleProduct],
  } as unknown as Shop;

  const fields = buildProductSearchFields(sampleProduct);
  assert.ok(fields.primary.includes('8901058851238'));

  const hits = findMatchingShopProducts(sampleShop, '8901058851238');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].id, 'mat-barcode-1');
  assert.equal(hits[0].shopId, 'shop-1');
});

test('metadata.json, LiveBarcodeScanner, and all 4 roles support camera permission, fallbacks, and crash-free scanning', () => {
  const root = process.cwd();
  const metadata = JSON.parse(fs.readFileSync(path.join(root, 'metadata.json'), 'utf8'));
  assert.ok(
    Array.isArray(metadata.requestFramePermissions) &&
      metadata.requestFramePermissions.includes('camera'),
    'metadata.json must request camera frame permission'
  );

  const scannerSource = fs.readFileSync(
    path.join(root, 'src/components/LiveBarcodeScanner.tsx'),
    'utf8'
  );
  // Ensure MediaStream is acquired BEFORE dynamic @zxing imports so Android Chrome keeps user gesture
  const streamIdx = scannerSource.indexOf('requestCameraMediaStreamWithFallback()');
  const zxingImportIdx = scannerSource.indexOf("import('@zxing/browser')");
  assert.ok(streamIdx > 0 && zxingImportIdx > streamIdx, 'Stream must be acquired before @zxing dynamic import');
  assert.ok(scannerSource.includes('decodeFromStream'), 'Must use decodeFromStream on already acquired stream');
  assert.ok(scannerSource.includes('playsInline') && scannerSource.includes('muted') && scannerSource.includes('autoPlay'));
  assert.ok(scannerSource.includes('Request Camera Permission Again'));
  assert.ok(scannerSource.includes('Open App Settings'));
  assert.ok(scannerSource.includes('Gallery Photo Upload'));
  assert.ok(scannerSource.includes('Snap Barcode Photo'));
  assert.ok(scannerSource.includes('Enter barcode, SKU, or QR payload'));

  // All 4 roles embed LiveBarcodeScanner
  const customerSearch = fs.readFileSync(path.join(root, 'src/components/CustomerSmartSearchBar.tsx'), 'utf8');
  const retailerView = fs.readFileSync(path.join(root, 'src/components/ProjectsAndMaterials.tsx'), 'utf8');
  const distributorView = fs.readFileSync(path.join(root, 'src/components/DistributorViews.tsx'), 'utf8');
  const adminView = fs.readFileSync(path.join(root, 'src/components/AdminDashboard.tsx'), 'utf8');

  assert.ok(customerSearch.includes('<LiveBarcodeScanner'), 'Customer role must support Barcode Scanner');
  assert.ok(retailerView.includes('<LiveBarcodeScanner'), 'Retailer role must support Barcode Scanner');
  assert.ok(distributorView.includes('<LiveBarcodeScanner'), 'Distributor role must support Barcode Scanner');
  assert.ok(adminView.includes('<LiveBarcodeScanner'), 'Admin role must support Barcode Scanner');
});
