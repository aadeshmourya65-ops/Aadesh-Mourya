import type SharpConstructor from 'sharp';

let cachedSharp: typeof SharpConstructor | null | undefined;

async function getSharp(): Promise<typeof SharpConstructor> {
  if (cachedSharp) {
    return cachedSharp;
  }
  const mod = (await import('sharp')) as { default?: typeof SharpConstructor };
  const resolved = (mod?.default || mod) as unknown as typeof SharpConstructor;
  if (typeof resolved !== 'function') {
    throw new Error('Sharp image processor is unavailable in this runtime.');
  }
  cachedSharp = resolved;
  return resolved;
}

type RemoveBackgroundFn = (
  image: Blob,
  config?: {
    model?: 'small' | 'medium';
    output?: {
      format?: 'image/png';
      quality?: number;
    };
  }
) => Promise<Blob>;

let cachedLocalBgRemover: RemoveBackgroundFn | null | undefined;

async function getLocalNeuralBgRemover(): Promise<RemoveBackgroundFn | null> {
  if (cachedLocalBgRemover !== undefined) {
    return cachedLocalBgRemover;
  }
  if (process.env.VERCEL === '1') {
    cachedLocalBgRemover = null;
    return null;
  }
  try {
    const pkgName = '@imgly/background-removal-node';
    const mod = (await import(/* @vite-ignore */ pkgName)) as {
      removeBackground?: RemoveBackgroundFn;
    };
    cachedLocalBgRemover =
      typeof mod?.removeBackground === 'function' ? mod.removeBackground : null;
  } catch {
    cachedLocalBgRemover = null;
  }
  return cachedLocalBgRemover;
}

export type BgRemovalProviderUsed = 'remove-bg' | 'clipdrop' | 'neural-local-sharp';

export interface BgRemovalEnhanceInput {
  imageBase64: string;
  mimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
  category?: string;
  aspectRatio?: '1:1' | '4:5';
  brightnessAdjust?: number;
  contrastAdjust?: number;
  addStudioShadow?: boolean;
  includeCutout?: boolean;
  subjectBounds?: [number, number, number, number];
  webpQuality?: number;
  maxOutputDim?: number;
}

export interface BgRemovalEnhanceOutput {
  enhancedBase64: string;
  cutoutPngBase64?: string;
  mimeType: 'image/webp';
  width: number;
  height: number;
  originalBytes: number;
  enhancedBytes: number;
  providerUsed: BgRemovalProviderUsed;
  bgRemoved: boolean;
  foregroundCoverage: number;
  processingMs: number;
}

export interface BgRemovalProviderStatus {
  activeProvider: BgRemovalProviderUsed;
  removeBgConfigured: boolean;
  clipdropConfigured: boolean;
  neuralLocalReady: boolean;
  perPhotoCostLabel: string;
}

function getCleanApiKey(envName: string): string {
  const val = String(process.env[envName] || '').trim();
  if (!val || /^(?:my_|your_|replace_|todo)/i.test(val)) return '';
  return val;
}

export function getBgRemovalProviderStatus(): BgRemovalProviderStatus {
  const removeBgConfigured = Boolean(getCleanApiKey('REMOVE_BG_API_KEY'));
  const clipdropConfigured = Boolean(getCleanApiKey('CLIPDROP_API_KEY'));
  const neuralLocalReady = process.env.VERCEL !== '1';
  const activeProvider: BgRemovalProviderUsed = removeBgConfigured
    ? 'remove-bg'
    : clipdropConfigured
      ? 'clipdrop'
      : 'neural-local-sharp';

  return {
    activeProvider,
    removeBgConfigured,
    clipdropConfigured,
    neuralLocalReady,
    perPhotoCostLabel:
      activeProvider === 'neural-local-sharp'
        ? neuralLocalReady
          ? '₹0 / photo (Built-in Neural Engine + Sharp)'
          : '₹0 / photo (Sharp Studio Enhancement)'
        : `External API key active (${activeProvider}) with ₹0 local fallback`,
  };
}

function getCategoryStudioPreset(category?: string): {
  defaultAspect: '1:1' | '4:5';
  fillRatio: number;
  shadowOpacity: number;
  sharpenSigma: number;
  saturationBoost: number;
} {
  const lower = (category || '').toLowerCase();
  if (
    lower.includes('cloth') ||
    lower.includes('apparel') ||
    lower.includes('kurti') ||
    lower.includes('saree') ||
    lower.includes('salwar') ||
    lower.includes('shirt') ||
    lower.includes('garment')
  ) {
    return {
      defaultAspect: '1:1',
      fillRatio: 0.86,
      shadowOpacity: 0.08,
      sharpenSigma: 0.85,
      saturationBoost: 1.02,
    };
  }
  if (lower.includes('shoe') || lower.includes('footwear') || lower.includes('sandal')) {
    return {
      defaultAspect: '1:1',
      fillRatio: 0.82,
      shadowOpacity: 0.13,
      sharpenSigma: 0.95,
      saturationBoost: 1.02,
    };
  }
  if (
    lower.includes('mobile') ||
    lower.includes('phone') ||
    lower.includes('electronic') ||
    lower.includes('laptop') ||
    lower.includes('watch')
  ) {
    return {
      defaultAspect: '1:1',
      fillRatio: 0.84,
      shadowOpacity: 0.12,
      sharpenSigma: 1.0,
      saturationBoost: 1.01,
    };
  }
  if (
    lower.includes('cement') ||
    lower.includes('steel') ||
    lower.includes('brick') ||
    lower.includes('building') ||
    lower.includes('hardware') ||
    lower.includes('paint') ||
    lower.includes('furniture')
  ) {
    return {
      defaultAspect: '1:1',
      fillRatio: 0.85,
      shadowOpacity: 0.12,
      sharpenSigma: 0.95,
      saturationBoost: 1.01,
    };
  }
  if (
    lower.includes('grocery') ||
    lower.includes('fruit') ||
    lower.includes('vegetable') ||
    lower.includes('dairy') ||
    lower.includes('food')
  ) {
    return {
      defaultAspect: '1:1',
      fillRatio: 0.84,
      shadowOpacity: 0.1,
      sharpenSigma: 0.9,
      saturationBoost: 1.04,
    };
  }
  return {
    defaultAspect: '1:1',
    fillRatio: 0.84,
    shadowOpacity: 0.11,
    sharpenSigma: 0.9,
    saturationBoost: 1.02,
  };
}

async function runRemoveBgApi(pngBuffer: Buffer, apiKey: string): Promise<Buffer> {
  const form = new FormData();
  form.append(
    'image_file',
    new Blob([new Uint8Array(pngBuffer)], { type: 'image/png' }),
    'product.png'
  );
  form.append('size', 'auto');
  form.append('format', 'png');

  const res = await fetch('https://api.remove.bg/v1.0/removebg', {
    method: 'POST',
    headers: { 'X-Api-Key': apiKey },
    body: form,
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Remove.bg HTTP ${res.status}: ${errText.slice(0, 120)}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

async function runClipdropApi(pngBuffer: Buffer, apiKey: string): Promise<Buffer> {
  const form = new FormData();
  form.append(
    'image_file',
    new Blob([new Uint8Array(pngBuffer)], { type: 'image/png' }),
    'product.png'
  );

  const res = await fetch('https://clipdrop-api.co/remove-background/v1', {
    method: 'POST',
    headers: { 'x-api-key': apiKey },
    body: form,
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Clipdrop HTTP ${res.status}: ${errText.slice(0, 120)}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

async function runLocalNeuralSegmentation(pngBuffer: Buffer): Promise<Buffer | null> {
  const removeBackground = await getLocalNeuralBgRemover();
  if (!removeBackground) {
    return null;
  }
  const blob = new Blob([new Uint8Array(pngBuffer)], { type: 'image/png' });
  const resultBlob = await removeBackground(blob, {
    model: 'medium',
    output: {
      format: 'image/png',
      quality: 1,
    },
  });
  return Buffer.from(await resultBlob.arrayBuffer());
}

function resolveSafeSubjectWindow(
  bounds: [number, number, number, number] | undefined,
  width: number,
  height: number
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  if (!Array.isArray(bounds) || bounds.length !== 4) return null;
  const [ymin, xmin, ymax, xmax] = bounds.map((v) => Number(v));
  if (![ymin, xmin, ymax, xmax].every((v) => Number.isFinite(v))) return null;
  if (ymax <= ymin || xmax <= xmin) return null;
  const areaRatio = ((ymax - ymin) / 1000) * ((xmax - xmin) / 1000);
  // Only apply outer hand/wall trim if box is substantial (>=12%) and doesn't span nearly the entire frame
  if (areaRatio < 0.12 || areaRatio > 0.88) return null;

  const padX = Math.max(24, Math.round(((xmax - xmin) / 1000) * width * 0.08));
  const padY = Math.max(24, Math.round(((ymax - ymin) / 1000) * height * 0.08));
  return {
    minX: Math.max(0, Math.round((xmin / 1000) * width) - padX),
    minY: Math.max(0, Math.round((ymin / 1000) * height) - padY),
    maxX: Math.min(width - 1, Math.round((xmax / 1000) * width) + padX),
    maxY: Math.min(height - 1, Math.round((ymax / 1000) * height) + padY),
  };
}

/**
 * Cleans semi-transparent boundary halos on the RGBA cutout without clipping opaque product edges.
 * Optionally suppresses distant hands/clutter strictly outside Gemini's padded product bounding box.
 */
async function refineAlphaEdgesAndMeasure(
  rgbaBuffer: Buffer,
  subjectBounds?: [number, number, number, number]
): Promise<{
  refinedPng: Buffer;
  foregroundCoverage: number;
  bbox: { minX: number; minY: number; maxX: number; maxY: number } | null;
}> {
  const sharp = await getSharp();
  const { data, info } = await sharp(rgbaBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const width = info.width;
  const height = info.height;
  const totalPixels = Math.max(1, width * height);
  const safeWindow = resolveSafeSubjectWindow(subjectBounds, width, height);

  // First pass: measure coverage inside safeWindow if supplied so we never accidentally discard a cutout
  let windowFg = 0;
  if (safeWindow) {
    for (let y = safeWindow.minY; y <= safeWindow.maxY; y++) {
      for (let x = safeWindow.minX; x <= safeWindow.maxX; x++) {
        const a = data[(y * width + x) * 4 + 3];
        if (a > 36) windowFg++;
      }
    }
  }
  const applyWindowMask = Boolean(safeWindow && windowFg / totalPixels >= 0.02);

  let fgPixels = 0;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      if (
        applyWindowMask &&
        safeWindow &&
        (x < safeWindow.minX || x > safeWindow.maxX || y < safeWindow.minY || y > safeWindow.maxY)
      ) {
        data[idx + 3] = 0;
        continue;
      }

      const a = data[idx + 3];

      if (a <= 18) {
        data[idx + 3] = 0;
      } else if (a < 205) {
        const normalized = Math.max(0, Math.min(255, Math.round(((a - 18) / (205 - 18)) * 255)));
        data[idx + 3] = normalized;
        if (normalized >= 32) {
          fgPixels++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      } else {
        data[idx + 3] = 255;
        fgPixels++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const cleanedRgba = sharp(data, {
    raw: { width, height, channels: 4 },
  });

  const alphaBlurred = await cleanedRgba
    .clone()
    .extractChannel(3)
    .blur(0.45)
    .raw()
    .toBuffer();

  const rgbOnly = await cleanedRgba
    .clone()
    .removeAlpha()
    .raw()
    .toBuffer();

  const refinedPng = await sharp(rgbOnly, {
    raw: { width, height, channels: 3 },
  })
    .joinChannel(alphaBlurred, {
      raw: { width, height, channels: 1 },
    })
    .png()
    .toBuffer();

  const foregroundCoverage = fgPixels / totalPixels;
  const bbox = maxX >= minX && maxY >= minY ? { minX, minY, maxX, maxY } : null;

  return {
    refinedPng,
    foregroundCoverage,
    bbox,
  };
}

function buildSoftStudioShadowSvg(
  canvasW: number,
  canvasH: number,
  centerX: number,
  baseY: number,
  shadowW: number,
  opacity: number
): Buffer {
  const rx = Math.max(36, Math.round(shadowW * 0.42));
  const ry = Math.max(8, Math.round(rx * 0.13));
  const cy = Math.min(canvasH - ry - 12, Math.max(ry + 12, Math.round(baseY - ry * 0.15)));
  const clampedOpacity = Math.max(0.03, Math.min(0.18, opacity)).toFixed(2);
  const midOpacity = (Number(clampedOpacity) * 0.45).toFixed(3);

  const svg = [
    `<svg width="${canvasW}" height="${canvasH}" viewBox="0 0 ${canvasW} ${canvasH}" xmlns="http://www.w3.org/2000/svg">`,
    '  <defs>',
    '    <radialGradient id="opmFloorShadow" cx="50%" cy="50%" r="50%">',
    `      <stop offset="0%" stop-color="#0F172A" stop-opacity="${clampedOpacity}"/>`,
    `      <stop offset="55%" stop-color="#0F172A" stop-opacity="${midOpacity}"/>`,
    '      <stop offset="100%" stop-color="#0F172A" stop-opacity="0"/>',
    '    </radialGradient>',
    '  </defs>',
    `  <ellipse cx="${Math.round(centerX)}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#opmFloorShadow)"/>`,
    '</svg>',
  ].join('');

  return Buffer.from(svg);
}

export async function enhanceProductPhotoWithBgRemoval(
  input: BgRemovalEnhanceInput
): Promise<BgRemovalEnhanceOutput> {
  const startedAt = Date.now();
  const cleanB64 = String(input.imageBase64 || '')
    .replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '')
    .trim();

  if (!cleanB64 || cleanB64.length < 24) {
    throw new Error('Image payload is empty or invalid.');
  }

  const rawBuffer = Buffer.from(cleanB64, 'base64');
  const originalBytes = rawBuffer.length;
  if (originalBytes < 64 || originalBytes > 10 * 1024 * 1024) {
    throw new Error('Image size must be between 64 bytes and 10 MB.');
  }

  const preset = getCategoryStudioPreset(input.category);
  const aspect = input.aspectRatio || preset.defaultAspect;
  const maxDim = Math.max(720, Math.min(1600, input.maxOutputDim ?? 1200));
  const canvasW = aspect === '4:5' ? Math.round(maxDim * 0.8) : maxDim;
  const canvasH = aspect === '4:5' ? maxDim : maxDim;
  const webpQuality = Math.max(60, Math.min(95, input.webpQuality ?? 86));

  const sharp = await getSharp();
  // Normalize EXIF orientation + clamp working dimensions to HD
  const orientedWorkingPng = await sharp(rawBuffer)
    .rotate()
    .resize({
      width: 1400,
      height: 1400,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .png()
    .toBuffer();

  // Step 1: Real Pixel Background Removal (Remove.bg -> Clipdrop -> Built-in Neural Segmentation)
  let rawCutoutBuffer: Buffer | null = null;
  let providerUsed: BgRemovalProviderUsed = 'neural-local-sharp';

  const removeBgKey = getCleanApiKey('REMOVE_BG_API_KEY');
  const clipdropKey = getCleanApiKey('CLIPDROP_API_KEY');

  if (removeBgKey) {
    try {
      rawCutoutBuffer = await runRemoveBgApi(orientedWorkingPng, removeBgKey);
      providerUsed = 'remove-bg';
    } catch (err) {
      console.warn(
        '[bg-removal] Remove.bg fallback triggered:',
        err instanceof Error ? err.message : err
      );
    }
  }

  if (!rawCutoutBuffer && clipdropKey) {
    try {
      rawCutoutBuffer = await runClipdropApi(orientedWorkingPng, clipdropKey);
      providerUsed = 'clipdrop';
    } catch (err) {
      console.warn(
        '[bg-removal] Clipdrop fallback triggered:',
        err instanceof Error ? err.message : err
      );
    }
  }

  if (!rawCutoutBuffer) {
    try {
      rawCutoutBuffer = await runLocalNeuralSegmentation(orientedWorkingPng);
      providerUsed = 'neural-local-sharp';
    } catch (err) {
      console.warn(
        '[bg-removal] Local neural segmentation unavailable, falling back to Sharp studio framing:',
        err instanceof Error ? err.message : err
      );
      rawCutoutBuffer = null;
    }
  }

  // Step 2: Clean Edge Halo & Extract Tight Foreground Cutout (with optional hand-safe outer trim)
  let foregroundCoverage = 1;
  let bgRemoved = false;
  let croppedCutout: Buffer = orientedWorkingPng;

  if (rawCutoutBuffer) {
    const measured = await refineAlphaEdgesAndMeasure(rawCutoutBuffer, input.subjectBounds);
    foregroundCoverage = measured.foregroundCoverage;
    bgRemoved = foregroundCoverage >= 0.015 && measured.bbox !== null;
    if (bgRemoved && measured.bbox) {
      const extractW = Math.max(16, measured.bbox.maxX - measured.bbox.minX + 1);
      const extractH = Math.max(16, measured.bbox.maxY - measured.bbox.minY + 1);
      croppedCutout = await sharp(measured.refinedPng)
        .extract({
          left: measured.bbox.minX,
          top: measured.bbox.minY,
          width: extractW,
          height: extractH,
        })
        .png()
        .toBuffer();
    }
  }

  // Step 3: Fit foreground cleanly into studio frame (~84% coverage) with Lanczos3 resampling
  const targetFitW = Math.round(canvasW * preset.fillRatio);
  const targetFitH = Math.round(canvasH * preset.fillRatio);

  const fittedCutoutRes = await sharp(croppedCutout)
    .ensureAlpha()
    .resize({
      width: targetFitW,
      height: targetFitH,
      fit: 'inside',
      kernel: sharp.kernel.lanczos3,
      withoutEnlargement: false,
    })
    .png()
    .toBuffer({ resolveWithObject: true });

  const fgW = fittedCutoutRes.info.width;
  const fgH = fittedCutoutRes.info.height;

  // Step 4: Colour-faithful lighting, brightness, contrast & HD sharpening strictly on foreground RGB
  const bAdj = Math.max(-16, Math.min(24, input.brightnessAdjust ?? 5));
  const cAdj = Math.max(-8, Math.min(20, input.contrastAdjust ?? 7));
  const brightnessFactor = Number((1 + bAdj * 0.0045).toFixed(3));
  const contrastSlope = Number((1 + cAdj * 0.0055).toFixed(3));
  const contrastIntercept = Number((-128 * (contrastSlope - 1)).toFixed(2));

  const alphaRaw = await sharp(fittedCutoutRes.data)
    .extractChannel(3)
    .raw()
    .toBuffer();

  const enhancedRgbRaw = await sharp(fittedCutoutRes.data)
    .removeAlpha()
    .modulate({
      brightness: brightnessFactor,
      saturation: preset.saturationBoost,
    })
    .linear(contrastSlope, contrastIntercept)
    .sharpen({
      sigma: preset.sharpenSigma,
      m1: 0.45,
      m2: 1.75,
    })
    .raw()
    .toBuffer();

  const enhancedCutoutPng = await sharp(enhancedRgbRaw, {
    raw: { width: fgW, height: fgH, channels: 3 },
  })
    .joinChannel(alphaRaw, {
      raw: { width: fgW, height: fgH, channels: 1 },
    })
    .png()
    .toBuffer();

  // Step 5: Composite onto Pure White (#FFFFFF) Studio Background + Optional Grounding Shadow -> WebP
  const left = Math.max(0, Math.round((canvasW - fgW) / 2));
  const top = Math.max(0, Math.round((canvasH - fgH) / 2));

  const composites: Parameters<ReturnType<typeof sharp>['composite']>[0] = [];
  if (input.addStudioShadow !== false && bgRemoved) {
    const shadowSvg = buildSoftStudioShadowSvg(
      canvasW,
      canvasH,
      canvasW / 2,
      top + fgH,
      fgW,
      preset.shadowOpacity
    );
    composites.push({ input: shadowSvg, left: 0, top: 0 });
  }
  composites.push({ input: enhancedCutoutPng, left, top });

  const finalWebpBuffer = await sharp({
    create: {
      width: canvasW,
      height: canvasH,
      channels: 3,
      background: { r: 255, g: 255, b: 255 },
    },
  })
    .composite(composites)
    .webp({
      quality: webpQuality,
      effort: 4,
      smartSubsample: true,
    })
    .toBuffer();

  return {
    enhancedBase64: finalWebpBuffer.toString('base64'),
    cutoutPngBase64:
      input.includeCutout && bgRemoved ? enhancedCutoutPng.toString('base64') : undefined,
    mimeType: 'image/webp',
    width: canvasW,
    height: canvasH,
    originalBytes,
    enhancedBytes: finalWebpBuffer.length,
    providerUsed,
    bgRemoved,
    foregroundCoverage: Number(foregroundCoverage.toFixed(4)),
    processingMs: Date.now() - startedAt,
  };
}
