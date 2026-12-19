import { getAuthHeader } from '../lib/firebase';
import {
  MAX_PRODUCT_PHOTOS,
  sanitizeAiExtractedProduct,
  type SanitizedAiProductResult,
  type VisionLightingAnalysis,
} from './universalProductCategory';
import { fetchApiJson } from './apiClient';

export type AiScannedProductResult = SanitizedAiProductResult & {
  linkMetadata?: {
    requestedUrl?: string;
    fetchedOk: boolean;
    domain?: string;
    title?: string;
    warning?: string;
  };
  studioCapabilities?: {
    visionModel: string;
    generativeModelAvailable: boolean;
    studioMode:
      | 'vision-guided-studio'
      | 'vision-guided-bg-removal-studio'
      | 'neural-bg-removal-studio'
      | 'offline-manual';
  };
};

export interface EnhancedBgPhotoResult {
  file: File;
  previewUrl: string;
  cutoutFile?: File;
  cutoutPreviewUrl?: string;
  width: number;
  height: number;
  originalBytes: number;
  enhancedBytes: number;
  providerUsed: string;
  bgRemoved: boolean;
  foregroundCoverage: number;
  processingMs: number;
}

export interface BatchEnhanceProgressItem {
  index: number;
  total: number;
  completedCount: number;
  fileName: string;
  result?: EnhancedBgPhotoResult;
  error?: string;
}

export function base64ToFile(base64Data: string, mimeType: string, filename: string): File {
  const clean = base64Data.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], filename, { type: mimeType });
}

export async function prepareImageForAiVision(
  file: File,
  maxDim = 820,
  quality = 0.74
): Promise<{ imageBase64: string; mimeType: 'image/jpeg' }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('Invalid image file'));
    reader.onerror = () => reject(new Error('Could not read the selected photo.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(new Error('Unsupported photo format. Please select a JPG, PNG, or WebP image.'));
    image.src = dataUrl;
  });

  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const targetW = Math.max(1, Math.round(img.width * scale));
  const targetH = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not process the selected photo.');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const jpegDataUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = jpegDataUrl.replace(/^data:image\/jpeg;base64,/, '');
  return {
    imageBase64: base64,
    mimeType: 'image/jpeg',
  };
}

export interface BarcodeCatalogLookupResult {
  found: boolean;
  barcode: string;
  format: string;
  source: string;
  message: string;
  product?: {
    barcode: string;
    format: string;
    productName: string;
    brand: string;
    category: string;
    subcategory: string;
    model: string;
    colour: string;
    material: string;
    sizeOrVariant: string;
    weight: string;
    quantity: string;
    unit: string;
    packagingDetails: string;
    additionalInfo: string;
    description: string;
    features: string[];
    imageUrl?: string;
  };
}

export interface AiUploadServiceStatus {
  visionConfigured: boolean;
  visionModel: string;
  bgRemoval?: {
    activeProvider: string;
    perPhotoCostLabel?: string;
  };
  services?: Array<{
    id: string;
    name: string;
    configured: boolean;
    costLabel: string;
  }>;
  note?: string;
}

export async function fetchAiUploadCapabilities(): Promise<AiUploadServiceStatus | null> {
  const authHeaders = await getAuthHeader().catch(() => ({} as Record<string, string>));
  if (!authHeaders.Authorization) return null;
  try {
    const { res, data } = await fetchApiJson<AiUploadServiceStatus>('/api/ai/photoshoot-status', {
      headers: { ...authHeaders },
      timeoutMs: 6000,
    });
    if (!res.ok) return null;
    return data;
  } catch {
    return null;
  }
}

export async function lookupBarcodeCatalog(
  barcode: string,
  shopCategoryHint?: string,
  barcodeFormat?: string
): Promise<BarcodeCatalogLookupResult> {
  const cleanCode = barcode.trim().replace(/\s+/g, '').slice(0, 64);
  if (!cleanCode) {
    throw new Error('Please enter or scan a valid barcode.');
  }

  const format = barcodeFormat || (/^\d{13}$/.test(cleanCode) ? 'EAN-13' : /^\d{8}$/.test(cleanCode) ? 'EAN-8' : 'Code-128 / SKU');
  const endpoints: Array<{ source: string; baseUrl: string }> = [
    { source: 'open-food-facts', baseUrl: 'https://world.openfoodfacts.org' },
    { source: 'open-beauty-facts', baseUrl: 'https://world.openbeautyfacts.org' },
    { source: 'open-products-facts', baseUrl: 'https://world.openproductsfacts.org' },
  ];

  interface OpenFactsProduct {
    product_name?: string;
    product_name_en?: string;
    brands?: string;
    quantity?: string;
    categories?: string;
    generic_name?: string;
    image_front_url?: string;
    image_url?: string;
  }

  for (const ep of endpoints) {
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), 7000);
    try {
      const res = await fetch(
        `${ep.baseUrl}/api/v2/product/${encodeURIComponent(cleanCode)}.json?fields=product_name,product_name_en,brands,quantity,categories,generic_name,image_front_url,image_url`,
        { signal: controller.signal, headers: { Accept: 'application/json' } }
      );
      if (!res.ok) continue;
      const data = (await res.json()) as { status?: number; product?: OpenFactsProduct };
      const p = data.product;
      const name = String(p?.product_name_en || p?.product_name || '').trim();
      if (data.status === 1 && name) {
        const rawQty = String(p?.quantity || '1 pcs').trim();
        const unitMatch = rawQty.match(/(\d+(?:\.\d+)?)\s*(kg|g|gm|l|ltr|ml|pcs|pack|bag|box)/i);
        const unit = unitMatch ? `${unitMatch[1]} ${unitMatch[2]}` : rawQty || '1 pcs';
        const brand = String(p?.brands || '').split(',')[0]?.trim() || 'Generic';
        const category = String(p?.categories || shopCategoryHint || 'General Store')
          .split(',')[0]
          ?.trim() || 'General Store';
        return {
          found: true,
          barcode: cleanCode,
          format,
          source: ep.source,
          message: `Matched directly from ${ep.source.replace(/-/g, ' ')}.`,
          product: {
            barcode: cleanCode,
            format,
            productName: name,
            brand,
            category,
            subcategory: String(p?.categories || '').split(',')[1]?.trim() || '',
            model: '',
            colour: '',
            material: '',
            sizeOrVariant: rawQty,
            weight: rawQty,
            quantity: '1',
            unit,
            packagingDetails: '',
            additionalInfo: `Source: ${ep.source}`,
            description: String(p?.generic_name || `${name} by ${brand} (${rawQty}).`).trim(),
            features: [brand, rawQty, category].filter(Boolean),
            imageUrl: p?.image_front_url || p?.image_url || undefined,
          },
        };
      }
    } catch {
      // Try next public catalog source
    } finally {
      globalThis.clearTimeout(timer);
    }
  }

  return {
    found: false,
    barcode: cleanCode,
    format,
    source: 'not-found',
    message: 'No product found for this barcode in public catalogs. Try Manual Entry.',
  };
}

interface BgEnhanceServerPayload {
  enhancedBase64?: string;
  cutoutPngBase64?: string;
  width?: number;
  height?: number;
  originalBytes?: number;
  enhancedBytes?: number;
  providerUsed?: string;
  bgRemoved?: boolean;
  foregroundCoverage?: number;
  processingMs?: number;
  error?: string;
}

export async function removeBackgroundAndEnhanceViaServer(
  file: File,
  options?: {
    category?: string;
    aspectRatio?: '1:1' | '4:5';
    lighting?: VisionLightingAnalysis;
    includeCutout?: boolean;
    subjectBounds?: [number, number, number, number];
    addStudioShadow?: boolean;
    webpQuality?: number;
    signal?: AbortSignal;
    maxRetries?: number;
  }
): Promise<EnhancedBgPhotoResult> {
  const authHeaders = await getAuthHeader();
  if (!authHeaders.Authorization) {
    throw new Error('Please sign in to remove background and enhance photos.');
  }

  const prepared = await prepareImageForAiVision(file, 1400, 0.9);
  const maxRetries = Math.max(0, Math.min(3, options?.maxRetries ?? 2));
  let lastError: Error | null = null;
  let payload: BgEnhanceServerPayload | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (options?.signal?.aborted) {
      throw new DOMException('Background removal aborted', 'AbortError');
    }

    const attemptController = new AbortController();
    const timeoutId = window.setTimeout(() => attemptController.abort(), 35000);
    const onExternalAbort = () => attemptController.abort();
    options?.signal?.addEventListener('abort', onExternalAbort, { once: true });

    let responseStatus: number | null = null;
    try {
      const { res: response, data: parsed } = await fetchApiJson<BgEnhanceServerPayload>(
        '/api/ai/remove-background-enhance',
        {
          method: 'POST',
          headers: {
            ...authHeaders,
            'Content-Type': 'application/json',
          },
          signal: attemptController.signal,
          body: JSON.stringify({
            imageBase64: prepared.imageBase64,
            mimeType: prepared.mimeType,
            category: (options?.category || '').slice(0, 100),
            aspectRatio: options?.aspectRatio,
            brightnessAdjust: options?.lighting?.brightnessAdjust,
            contrastAdjust: options?.lighting?.contrastAdjust,
            addStudioShadow: options?.addStudioShadow ?? true,
            includeCutout: options?.includeCutout ?? true,
            ...(options?.subjectBounds ? { subjectBounds: options.subjectBounds } : {}),
            webpQuality: options?.webpQuality ?? 86,
          }),
        }
      );
      responseStatus = response.status;
      if (response.ok && parsed.enhancedBase64) {
        payload = parsed;
        lastError = null;
        break;
      }
      const msg =
        parsed.error ||
        `Background removal failed (HTTP ${response.status}). You can keep the original or retry.`;
      lastError = new Error(msg);
      const retryable = responseStatus === 408 || responseStatus === 429 || responseStatus >= 500;
      if (attempt < maxRetries && retryable) {
        await new Promise((resolve) => window.setTimeout(resolve, 650 * (attempt + 1)));
        continue;
      }
      throw lastError;
    } catch (err) {
      const timedOut =
        err instanceof DOMException && err.name === 'AbortError' && !options?.signal?.aborted;
      const errObj = timedOut
        ? new Error('Background removal request timed out. Retrying...')
        : err instanceof Error
          ? err
          : new Error('Background removal failed for this photo.');
      lastError = errObj;
      const retryable =
        timedOut ||
        (responseStatus === null && !(err instanceof DOMException && err.name === 'AbortError'));
      if (attempt < maxRetries && !options?.signal?.aborted && retryable) {
        await new Promise((resolve) => window.setTimeout(resolve, 650 * (attempt + 1)));
        continue;
      }
      throw lastError;
    } finally {
      window.clearTimeout(timeoutId);
      options?.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  if (!payload || !payload.enhancedBase64) {
    throw (
      lastError ||
      new Error('Background removal failed for this photo. You can keep the original or retry.')
    );
  }

  const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_') || 'product';
  const outFile = base64ToFile(
    payload.enhancedBase64,
    'image/webp',
    `${baseName}_studio_${Date.now()}.webp`
  );
  const previewUrl = URL.createObjectURL(outFile);

  let cutoutFile: File | undefined;
  let cutoutPreviewUrl: string | undefined;
  if (payload.cutoutPngBase64) {
    cutoutFile = base64ToFile(
      payload.cutoutPngBase64,
      'image/png',
      `${baseName}_cutout_${Date.now()}.png`
    );
    cutoutPreviewUrl = URL.createObjectURL(cutoutFile);
  }

  return {
    file: outFile,
    previewUrl,
    cutoutFile,
    cutoutPreviewUrl,
    width: Number(payload.width || 1200),
    height: Number(payload.height || 1200),
    originalBytes: Number(payload.originalBytes || file.size),
    enhancedBytes: Number(payload.enhancedBytes || outFile.size),
    providerUsed: String(payload.providerUsed || 'neural-local-sharp'),
    bgRemoved: Boolean(payload.bgRemoved),
    foregroundCoverage: Number(payload.foregroundCoverage || 0),
    processingMs: Number(payload.processingMs || 0),
  };
}

export async function batchEnhanceProductPhotos(params: {
  files: File[];
  category?: string;
  lighting?: VisionLightingAnalysis;
  includePrimaryCutout?: boolean;
  includeAllCutouts?: boolean;
  primarySubjectBounds?: [number, number, number, number];
  concurrency?: number;
  signal?: AbortSignal;
  onItemComplete?: (item: BatchEnhanceProgressItem) => void;
}): Promise<Array<EnhancedBgPhotoResult | null>> {
  const batch = params.files.slice(0, MAX_PRODUCT_PHOTOS);
  const results: Array<EnhancedBgPhotoResult | null> = new Array(batch.length).fill(null);
  if (batch.length === 0) return results;

  const limit = Math.max(1, Math.min(3, params.concurrency ?? 2));
  let cursor = 0;
  let completedCount = 0;

  const worker = async () => {
    while (cursor < batch.length) {
      if (params.signal?.aborted) break;
      const idx = cursor++;
      const file = batch[idx];
      try {
        const res = await removeBackgroundAndEnhanceViaServer(file, {
          category: params.category,
          lighting: params.lighting,
          includeCutout:
            Boolean(params.includeAllCutouts ?? true) ||
            Boolean(params.includePrimaryCutout && idx === 0),
          subjectBounds: idx === 0 ? params.primarySubjectBounds : undefined,
          signal: params.signal,
        });
        results[idx] = res;
        completedCount += 1;
        params.onItemComplete?.({
          index: idx,
          total: batch.length,
          completedCount,
          fileName: file.name,
          result: res,
        });
      } catch (err) {
        completedCount += 1;
        params.onItemComplete?.({
          index: idx,
          total: batch.length,
          completedCount,
          fileName: file.name,
          error: err instanceof Error ? err.message : 'Enhancement failed',
        });
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(limit, batch.length) }, () => worker()));
  return results;
}

export interface ProductScanOptions {
  shopCategoryHint?: string;
  selectedCategory?: string;
  productUrl?: string;
}

export async function scanProductPhotosWithAi(
  files: File[],
  options?: ProductScanOptions | string
): Promise<AiScannedProductResult> {
  return analyzeProductPhotoshootWithAi(files, options, '/api/ai/scan-product');
}

export async function analyzeProductPhotoshootWithAi(
  files: File[],
  options?: ProductScanOptions | string,
  endpoint = '/api/ai/analyze-product-photoshoot'
): Promise<AiScannedProductResult> {
  const authHeaders = await getAuthHeader();
  if (!authHeaders.Authorization) {
    throw new Error('Please sign in to analyze product photos or link.');
  }

  const shopCategoryHint =
    typeof options === 'string' ? options : options?.shopCategoryHint || '';
  const selectedCategory =
    typeof options === 'string' ? '' : options?.selectedCategory || '';
  const productUrl =
    typeof options === 'string' ? '' : (options?.productUrl || '').trim();

  const batch = files.slice(0, MAX_PRODUCT_PHOTOS);
  if (batch.length === 0 && !productUrl) {
    throw new Error('Please upload at least one product photo or enter a product link.');
  }

  const targetDim = batch.length >= 7 ? 680 : batch.length >= 4 ? 760 : 840;
  const targetQuality = batch.length >= 7 ? 0.68 : 0.74;

  const preparedImages =
    batch.length > 0
      ? await Promise.all(batch.map((file) => prepareImageForAiVision(file, targetDim, targetQuality)))
      : undefined;

  const { res: response, data: payload } = await fetchApiJson<
    Partial<AiScannedProductResult> & { error?: string }
  >(endpoint, {
    method: 'POST',
    headers: {
      ...authHeaders,
      'Content-Type': 'application/json',
    },
    timeoutMs: 45000,
    body: JSON.stringify({
      ...(preparedImages && preparedImages.length > 0 ? { images: preparedImages } : {}),
      ...(productUrl ? { productUrl: productUrl.slice(0, 500) } : {}),
      shopCategoryHint: shopCategoryHint.slice(0, 100),
      selectedCategory: selectedCategory.slice(0, 100),
    }),
  });

  if (!response.ok) {
    throw new Error(
      payload.error ||
        `Could not analyze product details automatically (${response.status}). You can fill in the details manually.`
    );
  }

  return {
    ...sanitizeAiExtractedProduct(payload, selectedCategory || shopCategoryHint),
    linkMetadata: payload.linkMetadata,
    studioCapabilities: payload.studioCapabilities,
  };
}

export async function analyzeProductLinkWithAi(
  productUrl: string,
  options?: { files?: File[]; shopCategoryHint?: string; selectedCategory?: string }
): Promise<AiScannedProductResult> {
  return analyzeProductPhotoshootWithAi(
    options?.files || [],
    {
      shopCategoryHint: options?.shopCategoryHint,
      selectedCategory: options?.selectedCategory,
      productUrl,
    },
    '/api/ai/analyze-product-link'
  );
}

export async function scanProductPhotoWithAi(
  file: File,
  shopCategoryHint?: string
): Promise<AiScannedProductResult> {
  return scanProductPhotosWithAi([file], { shopCategoryHint });
}
