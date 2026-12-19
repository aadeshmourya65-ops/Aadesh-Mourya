import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildMaterialWritePayload,
  generateUniqueDocId,
  validateMaterialPayloadAgainstRules,
} from '../src/services/firestoreService';
import { formatFirestorePermissionError } from '../src/lib/firebase';
import type { MaterialItem } from '../src/types/opm';

const MATERIAL_REQUIRED_KEYS = [
  'id',
  'shopId',
  'ownerUid',
  'type',
  'name',
  'company',
  'unit',
  'purchaseRate',
  'saleRate',
  'stock',
  'gstPercent',
  'listed',
  'createdAt',
  'updatedAt',
];

const MATERIAL_ALLOWED_KEYS = new Set([
  'id',
  'shopId',
  'ownerUid',
  'type',
  'subcategory',
  'name',
  'company',
  'brand',
  'model',
  'barcode',
  'sku',
  'barcodeFormat',
  'unit',
  'variant',
  'color',
  'material',
  'size',
  'weight',
  'packagingDetails',
  'additionalInfo',
  'productSourceUrl',
  'quantityLabel',
  'description',
  'features',
  'specifications',
  'aiDetectedCategory',
  'fieldsRequiringConfirmation',
  'deliveryAvailable',
  'aiAssisted',
  'aiPhotoshootUsed',
  'photoshootStatus',
  'bgMode',
  'confirmedByRetailer',
  'searchKeywords',
  'mrp',
  'purchaseRate',
  'saleRate',
  'basePrice',
  'gstAmount',
  'finalPrice',
  'gstMode',
  'gstInclusive',
  'gstClassification',
  'hsnCode',
  'stock',
  'gstPercent',
  'listed',
  'photoUrl',
  'photoUrls',
  'catalogPhotos',
  'variants',
  'createdAt',
  'updatedAt',
]);

const MATERIAL_UPDATE_ALLOWED_KEYS = new Set([
  'type',
  'subcategory',
  'name',
  'company',
  'brand',
  'model',
  'barcode',
  'sku',
  'barcodeFormat',
  'unit',
  'variant',
  'color',
  'material',
  'size',
  'weight',
  'packagingDetails',
  'additionalInfo',
  'productSourceUrl',
  'quantityLabel',
  'description',
  'features',
  'specifications',
  'aiDetectedCategory',
  'fieldsRequiringConfirmation',
  'deliveryAvailable',
  'aiAssisted',
  'aiPhotoshootUsed',
  'photoshootStatus',
  'bgMode',
  'confirmedByRetailer',
  'searchKeywords',
  'mrp',
  'purchaseRate',
  'saleRate',
  'basePrice',
  'gstAmount',
  'finalPrice',
  'gstMode',
  'gstInclusive',
  'gstClassification',
  'hsnCode',
  'stock',
  'gstPercent',
  'listed',
  'photoUrl',
  'photoUrls',
  'catalogPhotos',
  'variants',
  'ownerUid',
  'createdAt',
  'updatedAt',
]);

function utf8Bytes(str: string): number {
  return new TextEncoder().encode(str).length;
}

function makeBaseMaterial(overrides: Partial<MaterialItem> = {}): MaterialItem {
  return {
    id: 'mat-1797251658771-754',
    shopId: 'shop-1796637645658',
    ownerUid: 'WqmJSog1jPNEEsxg0AasYw2maG72',
    type: 'बिल्डिंग और कंस्ट्रक्शन सामग्री',
    subcategory: 'सीमेंट और कंक्रीट',
    name: 'अल्ट्राटेक वेदर प्लस सीमेंट ५० किलो बोरी',
    company: 'अल्ट्राटेक सीमेंट लिमिटेड',
    brand: 'UltraTech',
    model: 'Weather Plus 50KG',
    unit: 'किलोग्राम / बोरी',
    color: 'स्लेटी ग्रे',
    size: '५० किलोग्राम स्टैंडर्ड पैक',
    weight: '50 kg',
    packagingDetails: 'वाटरप्रूफ लैमिनेटेड बोरी पैकेजिंग निर्माण कार्य के लिए उपयुक्त',
    additionalInfo: 'आईएसआई प्रमाणित सीमेंट और ताज़ा बैच स्टॉक में उपलब्ध',
    purchaseRate: 360,
    saleRate: 410,
    basePrice: 320.31,
    gstAmount: 89.69,
    finalPrice: 410,
    gstMode: 'inclusive',
    gstInclusive: true,
    gstClassification: 'सीमेंट एवं निर्माण सामग्री (28% GST)',
    hsnCode: '252329',
    stock: 250,
    gstPercent: 28,
    listed: true,
    features: ['उच्च मजबूती और नमी रोधी फॉर्मूला'],
    specifications: [
      { label: 'ग्रेड एवं प्रकार', value: 'पीपीसी वेदर प्लस प्रीमियम ग्रेड', confirmed: true },
    ],
    variants: [
      {
        id: 'var-1',
        label: '५० किलो स्टैंडर्ड बोरी (होम डिलीवरी सहित)',
        saleRate: 410,
        basePrice: 320.31,
        gstAmount: 89.69,
        finalPrice: 410,
        stock: 250,
      },
    ],
    ...overrides,
  };
}

test('1. Owner create material payload matches firestore.rules & keeps Hindi UTF-8 byte limits safe', () => {
  const ownerUid = 'WqmJSog1jPNEEsxg0AasYw2maG72';
  const mat = makeBaseMaterial();
  const { safeShopId, safeMatId, payload } = buildMaterialWritePayload(mat, 'create', ownerUid);

  assert.equal(safeShopId, 'shop-1796637645658');
  assert.equal(safeMatId, 'mat-1797251658771-754');
  assert.equal(payload.ownerUid, ownerUid);
  assert.equal(payload.shopId, 'shop-1796637645658');

  for (const key of MATERIAL_REQUIRED_KEYS) {
    assert.equal(key in payload, true, `Missing required material key: ${key}`);
  }
  for (const key of Object.keys(payload)) {
    assert.equal(MATERIAL_ALLOWED_KEYS.has(key), true, `Disallowed material key on create: ${key}`);
  }

  assert.ok(utf8Bytes(String(payload.type)) <= 120);
  assert.ok(utf8Bytes(String(payload.unit)) <= 48);
  assert.ok(utf8Bytes(String(payload.name)) >= 2 && utf8Bytes(String(payload.name)) <= 240);
  assert.ok(utf8Bytes(String(payload.company)) <= 160);
  assert.ok(utf8Bytes(String(payload.gstClassification)) <= 200);
});

test('2. Unlimited scale (1,000 to 10,000+): unique doc IDs & zero artificial caps in pagination', () => {
  const generated = new Set<string>();
  for (let i = 0; i < 2500; i += 1) {
    const id = generateUniqueDocId('mat');
    assert.match(id, /^[a-zA-Z0-9_-]{8,96}$/);
    generated.add(id);
  }
  assert.equal(generated.size, 2500, 'All generated document IDs must be strictly unique');

  const fsServiceSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/firestoreService.ts'),
    'utf8'
  );
  assert.equal(/Math\.min\([^)]*\b1000\b/.test(fsServiceSrc), false, 'Must not cap shop materials at 1000');
  assert.match(fsServiceSrc, /export async function fetchShopMaterialsPage/);
  assert.match(fsServiceSrc, /export async function fetchProjectsPage/);
  assert.match(fsServiceSrc, /startAfter\(/);
  assert.match(fsServiceSrc, /existingSnap\.exists\(\)/);
});

test('3. Owner edit and delete comply with firestore.rules update allow-list and legacy safety', () => {
  const ownerUid = 'WqmJSog1jPNEEsxg0AasYw2maG72';
  const mat = makeBaseMaterial({ saleRate: 425, stock: 120 });
  const { payload } = buildMaterialWritePayload(mat, 'update', ownerUid);

  for (const key of Object.keys(payload)) {
    assert.equal(
      MATERIAL_UPDATE_ALLOWED_KEYS.has(key),
      true,
      `Key "${key}" is not allowed in owner material update rules`
    );
  }
  assert.equal('id' in payload, false);
  assert.equal('shopId' in payload, false);

  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(rules, /allow delete: if isValidId\(shopId\)[\s\S]*isAuthenticatedUser\(\)[\s\S]*get\(\/databases\/\$\(database\)\/documents\/shops\/\$\(shopId\)\)\.data\.ownerUid == request\.auth\.uid/);
  assert.match(rules, /\(!\('ownerUid' in existing\(\)\) \|\| existing\(\)\.ownerUid == ''\)/);
});

test('4. Cross-shop unauthorized user / Shop B owner is strictly blocked in rules & client checks', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(
    rules,
    /allow create:[\s\S]*incoming\(\)\.ownerUid == request\.auth\.uid[\s\S]*get\(\/databases\/\$\(database\)\/documents\/shops\/\$\(shopId\)\)\.data\.ownerUid == request\.auth\.uid/
  );
  assert.match(
    rules,
    /allow update:[\s\S]*get\(\/databases\/\$\(database\)\/documents\/shops\/\$\(shopId\)\)\.data\.ownerUid == request\.auth\.uid/
  );

  const fsServiceSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/firestoreService.ts'),
    'utf8'
  );
  assert.match(fsServiceSrc, /verifyAuthorizedShopOwnerForMaterialWrite/);
  assert.match(fsServiceSrc, /Only the owner of shop/);

  const permissionHint = formatFirestorePermissionError(
    new Error(
      JSON.stringify({
        error: 'FirebaseError: Missing or insufficient permissions.',
        operationType: 'create',
        path: 'shops/shop-1796637645658/materials/mat-1797251658771-754',
      })
    )
  );
  assert.match(permissionHint, /permission denied/i);
  assert.match(permissionHint, /try again/i);
});

test('5. Logged-out and anonymous users are blocked; pre-create getDoc checks are null-safe', () => {
  assert.throws(
    () => buildMaterialWritePayload(makeBaseMaterial(), 'create', ''),
    /Authenticated owner UID is required/
  );

  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.equal(/allow\s+read\s*,\s*write\s*:\s*if\s+true/.test(rules), false);
  assert.match(
    rules,
    /function isAuthenticatedUser\(\)[\s\S]*sign_in_provider != 'anonymous'/
  );
  assert.match(
    rules,
    /allow get: if isValidId\(shopId\) && isValidId\(materialId\) && isSignedIn\(\) && \([\s\S]*resource != null/
  );
});

test('6. Admin permissions and duplicate-submit / retry UI safeguards remain intact', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(rules, /match \/\{path=\*\*\}\/materials\/\{materialId\}/);
  assert.match(rules, /allow get: if isValidId\(materialId\) && isAdmin\(\);/);
  assert.match(rules, /allow list: if isBootstrappedAdmin\(\);/);

  const formSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/ProjectsAndMaterials.tsx'),
    'utf8'
  );
  assert.match(formSrc, /savingRef\.current/);
  assert.match(formSrc, /draftMaterialIdRef\.current/);
  assert.match(formSrc, /Retry Save/);
});

test('7. Root-cause regressions: case-insensitive admin email, ownerUid shop priority, and clean create stage isolation', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const storageRules = fs.readFileSync(path.resolve(process.cwd(), 'storage.rules'), 'utf8');
  assert.match(rules, /request\.auth\.token\.email\.lower\(\)\s*==\s*'aadeshmourya65@gmail\.com'/);
  assert.match(storageRules, /request\.auth\.token\.email\.lower\(\)\s*==\s*'aadeshmourya65@gmail\.com'/);

  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.match(
    appSrc,
    /const myRetailerShop = useMemo\(\(\) => \{\s*if \(!authUser \|\| authUser\.isAnonymous\) return undefined;\s*const owned = shops\.find\(\(s\) => s\.ownerUid === authUser\.uid\);/
  );
  assert.match(appSrc, /ownerUid=\{myRetailerShop\.ownerUid \|\| authUser\.uid\}/);

  const fsServiceSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/firestoreService.ts'),
    'utf8'
  );
  assert.match(fsServiceSrc, /handleFirestoreError\(err,\s*OperationType\.GET,\s*`shops\/\$\{safeShopId\}`\)/);
  assert.match(fsServiceSrc, /await currentUser\.getIdToken\(true\)/);

  // Ensure addShopMaterial create path handles 12 inline fallback photos + variants cleanly inside rules bounds
  const inlineImg = `data:image/webp;base64,${'A'.repeat(1024)}`;
  const richMat = makeBaseMaterial({
    id: generateUniqueDocId('mat'),
    purchaseRate: 0,
    stock: 0,
    mrp: 500,
    photoUrl: inlineImg,
    photoUrls: Array.from({ length: 12 }, (_, idx) => `https://cdn.example.com/p-${idx}.webp`),
    photoshootStatus: 'studio-enhanced',
    bgMode: 'white',
    confirmedByRetailer: true,
    aiAssisted: true,
    aiPhotoshootUsed: true,
    searchKeywords: ['cement', 'ultratech', '50kg'],
  });
  const { payload } = buildMaterialWritePayload(richMat, 'create', richMat.ownerUid!);
  for (const key of MATERIAL_REQUIRED_KEYS) {
    assert.equal(key in payload, true);
  }
  for (const key of Object.keys(payload)) {
    assert.equal(MATERIAL_ALLOWED_KEYS.has(key), true, `Unexpected create payload key: ${key}`);
  }
});

test('8. Material payload handles 1-char Unicode names, catalogPhotos/variants bounds, and idempotent draft retry', () => {
  const ownerUid = 'WqmJSog1jPNEEsxg0AasYw2maG72';
  // Single Unicode code point (3 UTF-8 bytes) must be rejected cleanly before Firestore rule size() >= 2 rejects it
  assert.throws(
    () => buildMaterialWritePayload(makeBaseMaterial({ name: 'अ' }), 'create', ownerUid),
    /at least 2 characters/
  );

  // CatalogPhotos + variants with max optional fields must match firestore.rules nested hasOnly keys & bounds
  const richCatalogAndVariants = makeBaseMaterial({
    id: 'mat-mxq5ux62-1-d4f92e4c3c18',
    photoUrl: 'https://firebasestorage.googleapis.com/v0/b/opg-marts.firebasestorage.app/o/cover.webp?alt=media',
    photoUrls: [
      'https://firebasestorage.googleapis.com/v0/b/opg-marts.firebasestorage.app/o/cover.webp?alt=media',
    ],
    catalogPhotos: [
      {
        id: 'cp-1',
        angleKey: 'studio-front',
        label: 'Main Front Photo',
        url: 'https://firebasestorage.googleapis.com/v0/b/opg-marts.firebasestorage.app/o/cover.webp?alt=media',
        approved: true,
        sourceType: 'studio-enhanced',
      },
    ],
    variants: [
      {
        id: 'var-1',
        sku: 'SKU-UTC-50',
        label: '50 kg Grey Bag',
        color: 'Grey',
        size: '50kg',
        material: 'PPC',
        weight: '50 kg',
        purchaseRate: 350,
        saleRate: 410,
        basePrice: 320.31,
        gstAmount: 89.69,
        finalPrice: 410,
        stock: 100,
        photoUrl: 'https://firebasestorage.googleapis.com/v0/b/opg-marts.firebasestorage.app/o/var1.webp?alt=media',
        photoUrls: [
          'https://firebasestorage.googleapis.com/v0/b/opg-marts.firebasestorage.app/o/var1.webp?alt=media',
        ],
      },
    ],
  });
  const { payload } = buildMaterialWritePayload(richCatalogAndVariants, 'create', ownerUid);
  const catalogPhotos = payload.catalogPhotos as Array<Record<string, unknown>>;
  assert.equal(catalogPhotos.length, 1);
  assert.deepEqual(Object.keys(catalogPhotos[0]).sort(), [
    'angleKey',
    'approved',
    'id',
    'label',
    'sourceType',
    'url',
  ]);

  const variants = payload.variants as Array<Record<string, unknown>>;
  assert.equal(variants.length, 1);
  const allowedVariantKeys = new Set([
    'id', 'sku', 'label', 'color', 'size', 'ram', 'storage', 'material', 'weight',
    'purchaseRate', 'saleRate', 'basePrice', 'gstAmount', 'finalPrice', 'stock',
    'photoUrl', 'photoUrls',
  ]);
  for (const k of Object.keys(variants[0])) {
    assert.equal(allowedVariantKeys.has(k), true, `Disallowed variant key: ${k}`);
  }

  const fsServiceSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/firestoreService.ts'),
    'utf8'
  );
  assert.match(fsServiceSrc, /switchToIdempotentUpdateIfExists/);
  assert.match(fsServiceSrc, /getDocFromServer\(shopRef\)/);

  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(rules, /match \/materials\/\{materialId\}[\s\S]*allow update:[\s\S]*isAdmin\(\)\s*\|\|/);
});

test('9. Preflight rules validator passes for mat-mxres77e-1-2c1b98a9dc51 and catches schema violations', () => {
  const ownerUid = 'WqmJSog1jPNEEsxg0AasYw2maG72';
  const mat = makeBaseMaterial({
    id: 'mat-mxres77e-1-2c1b98a9dc51',
    shopId: 'shop-1796637645658',
    ownerUid,
  });

  const { safeShopId, payload: createPayload } = buildMaterialWritePayload(mat, 'create', ownerUid);
  assert.deepEqual(validateMaterialPayloadAgainstRules(createPayload, safeShopId, 'create'), []);

  const { payload: updatePayload } = buildMaterialWritePayload(mat, 'update', ownerUid);
  assert.deepEqual(validateMaterialPayloadAgainstRules(updatePayload, safeShopId, 'update'), []);

  const invalidPayload = { ...createPayload, unexpectedShadowField: true };
  const issues = validateMaterialPayloadAgainstRules(invalidPayload, safeShopId, 'create');
  assert.equal(issues.includes('disallowed key: unexpectedShadowField'), true);
});



