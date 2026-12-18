import {
  type PhotoshootShotRecipe,
  type VisionLightingAnalysis,
  resolveUniversalCategoryProfile,
} from './universalProductCategory';
import type { EnhancedBgPhotoResult } from './aiProductScan';

export interface GeneratedStudioShot {
  id: string;
  angleKey: string;
  label: string;
  labelHi: string;
  subtitle: string;
  file: File;
  previewUrl: string;
  cutoutFile?: File;
  cutoutPreviewUrl?: string;
  originalFile?: File;
  originalPreviewUrl?: string;
  useOriginalInstead?: boolean;
  bgChoice?: 'white' | 'transparent' | 'original';
  approved: boolean;
  requiresExtraPhoto?: boolean;
  usesExtraSourcePhoto: boolean;
  sourceType: 'studio-enhanced' | 'original-upload';
  bgRemoved?: boolean;
  enhancedBytes?: number;
  originalBytes?: number;
  providerUsed?: string;
  batchIndex?: number;
}

function loadFileToImage(file: File): Promise<{ img: HTMLImageElement; revoke: () => void }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, revoke: () => URL.revokeObjectURL(objectUrl) });
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode image for studio processing.'));
    };
    img.src = objectUrl;
  });
}

function clampRect(
  bounds: [number, number, number, number] | undefined,
  imgW: number,
  imgH: number,
  padRatio = 0.08
): { sx: number; sy: number; sw: number; sh: number } {
  if (!bounds) {
    return { sx: 0, sy: 0, sw: imgW, sh: imgH };
  }
  const [ymin, xmin, ymax, xmax] = bounds;
  const rawX = (xmin / 1000) * imgW;
  const rawY = (ymin / 1000) * imgH;
  const rawW = Math.max(24, ((xmax - xmin) / 1000) * imgW);
  const rawH = Math.max(24, ((ymax - ymin) / 1000) * imgH);
  const padX = rawW * padRatio;
  const padY = rawH * padRatio;
  const sx = Math.max(0, Math.round(rawX - padX));
  const sy = Math.max(0, Math.round(rawY - padY));
  const ex = Math.min(imgW, Math.round(rawX + rawW + padX));
  const ey = Math.min(imgH, Math.round(rawY + rawH + padY));
  return {
    sx,
    sy,
    sw: Math.max(24, ex - sx),
    sh: Math.max(24, ey - sy),
  };
}

function buildFilterString(
  recipe: PhotoshootShotRecipe,
  lighting?: VisionLightingAnalysis,
  alreadyEnhancedCutout = false
): string {
  // When using an already server-enhanced cutout, keep colour adjustments super gentle so true tones stay untouched
  const scaleFactor = alreadyEnhancedCutout ? 0.25 : 0.6;
  const bAdj = lighting?.brightnessAdjust ?? 6;
  const cAdj = lighting?.contrastAdjust ?? 8;
  let brightness = 100 + Math.round(bAdj * scaleFactor);
  let contrast = 100 + Math.round(cAdj * scaleFactor);
  let saturate = alreadyEnhancedCutout ? 101 : 103;

  if (recipe.cropMode === 'daylight-boost') {
    brightness = Math.min(115, brightness + (alreadyEnhancedCutout ? 3 : 6));
    contrast = Math.min(115, contrast + (alreadyEnhancedCutout ? 3 : 6));
    saturate = alreadyEnhancedCutout ? 102 : 105;
  } else if (recipe.cropMode === 'detail-macro') {
    contrast = Math.min(118, contrast + (alreadyEnhancedCutout ? 4 : 7));
    saturate = alreadyEnhancedCutout ? 102 : 104;
  } else if (recipe.cropMode === 'white-studio') {
    brightness = Math.min(112, brightness + (alreadyEnhancedCutout ? 1 : 4));
    contrast = Math.min(114, contrast + (alreadyEnhancedCutout ? 2 : 5));
  }

  return `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturate}%)`;
}

async function renderStudioShotBlob(params: {
  img: HTMLImageElement;
  recipe: PhotoshootShotRecipe;
  subjectBounds?: [number, number, number, number];
  detailFocusBounds?: [number, number, number, number];
  lighting?: VisionLightingAnalysis;
  isPreRemovedCutout?: boolean;
}): Promise<Blob> {
  const { img, recipe, subjectBounds, detailFocusBounds, lighting, isPreRemovedCutout } = params;
  const imgW = img.naturalWidth || img.width;
  const imgH = img.naturalHeight || img.height;

  const targetW = 1080;
  const targetH = recipe.aspectRatio === '4:5' ? 1350 : 1080;

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D unavailable for studio rendering.');
  }

  const backdrop = lighting?.backdropHex || '#FFFFFF';
  if (recipe.cropMode === 'catalog-portrait') {
    const grad = ctx.createLinearGradient(0, 0, 0, targetH);
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.76, '#FFFFFF');
    grad.addColorStop(1, backdrop === '#FFFFFF' ? '#F3F6FA' : backdrop);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = '#FFFFFF';
  }
  ctx.fillRect(0, 0, targetW, targetH);

  // If image is already a tightly cropped cutout PNG, full image IS the subject
  let sourceRect = isPreRemovedCutout
    ? { sx: 0, sy: 0, sw: imgW, sh: imgH }
    : clampRect(subjectBounds, imgW, imgH, 0.09);

  if (recipe.cropMode === 'detail-macro') {
    if (!isPreRemovedCutout && detailFocusBounds) {
      sourceRect = clampRect(detailFocusBounds, imgW, imgH, 0.14);
    } else {
      const cx = sourceRect.sx + sourceRect.sw * 0.5;
      const cy = sourceRect.sy + sourceRect.sh * 0.44;
      const mw = Math.max(48, sourceRect.sw * 0.56);
      const mh = Math.max(48, sourceRect.sh * 0.56);
      sourceRect = {
        sx: Math.max(0, Math.round(cx - mw * 0.5)),
        sy: Math.max(0, Math.round(cy - mh * 0.5)),
        sw: Math.min(imgW, Math.round(mw)),
        sh: Math.min(imgH, Math.round(mh)),
      };
    }
  }

  const marginRatio =
    recipe.cropMode === 'detail-macro'
      ? 0.03
      : recipe.cropMode === 'white-studio' || recipe.cropMode === 'catalog-portrait'
        ? 0.075
        : 0.05;

  const usableW = targetW * (1 - marginRatio * 2);
  const usableH = targetH * (1 - marginRatio * 2);
  const scale =
    recipe.cropMode === 'detail-macro' || (recipe.cropMode === 'subject-square' && !isPreRemovedCutout)
      ? Math.max(usableW / sourceRect.sw, usableH / sourceRect.sh)
      : Math.min(usableW / sourceRect.sw, usableH / sourceRect.sh);

  const drawW = Math.round(sourceRect.sw * scale);
  const drawH = Math.round(sourceRect.sh * scale);
  const drawX = Math.round((targetW - drawW) * 0.5);
  const drawY = Math.round((targetH - drawH) * 0.5);

  ctx.save();
  if (
    isPreRemovedCutout &&
    (recipe.cropMode === 'white-studio' ||
      recipe.cropMode === 'catalog-portrait' ||
      recipe.cropMode === 'daylight-boost' ||
      recipe.cropMode === 'subject-square')
  ) {
    ctx.shadowColor = 'rgba(15, 23, 42, 0.11)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 12;
  }

  if (recipe.cropMode === 'detail-macro') {
    ctx.beginPath();
    ctx.roundRect(
      Math.round(targetW * marginRatio),
      Math.round(targetH * marginRatio),
      Math.round(usableW),
      Math.round(usableH),
      28
    );
    ctx.clip();
  }

  if ('filter' in ctx) {
    ctx.filter = buildFilterString(recipe, lighting, isPreRemovedCutout);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    img,
    sourceRect.sx,
    sourceRect.sy,
    sourceRect.sw,
    sourceRect.sh,
    drawX,
    drawY,
    drawW,
    drawH
  );
  ctx.restore();

  const useWebp = (() => {
    try {
      const probe = document.createElement('canvas');
      return probe.toDataURL('image/webp').startsWith('data:image/webp');
    } catch {
      return false;
    }
  })();

  const mime = useWebp ? 'image/webp' : 'image/jpeg';
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Failed to encode studio catalog photo.'));
      },
      mime,
      0.86
    );
  });
}

export function buildSingleBatchStudioShot(params: {
  index: number;
  originalFile: File;
  originalPreviewUrl: string;
  enhanced: EnhancedBgPhotoResult;
}): GeneratedStudioShot {
  const idx = params.index;
  return {
    id: `bg-${idx}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    angleKey: idx === 0 ? 'studio-front' : `angle-${idx + 1}`,
    label: idx === 0 ? 'Pure White Studio Cover' : `Enhanced Studio Photo ${idx + 1}`,
    labelHi: idx === 0 ? 'सफ़ेद स्टूडियो कवर फ़ोटो' : `स्टूडियो फ़ोटो ${idx + 1}`,
    subtitle: params.enhanced.bgRemoved
      ? `Background removed · #FFFFFF · HD WebP (${Math.max(1, Math.round(params.enhanced.enhancedBytes / 1024))} KB)`
      : `HD studio balanced WebP (${Math.max(1, Math.round(params.enhanced.enhancedBytes / 1024))} KB)`,
    file: params.enhanced.file,
    previewUrl: params.enhanced.previewUrl,
    cutoutFile: params.enhanced.cutoutFile,
    cutoutPreviewUrl: params.enhanced.cutoutPreviewUrl,
    originalFile: params.originalFile,
    originalPreviewUrl: params.originalPreviewUrl,
    bgChoice: params.enhanced.bgRemoved ? 'white' : 'original',
    useOriginalInstead: !params.enhanced.bgRemoved,
    approved: true,
    usesExtraSourcePhoto: idx > 0,
    sourceType: 'studio-enhanced',
    bgRemoved: params.enhanced.bgRemoved,
    enhancedBytes: params.enhanced.enhancedBytes,
    originalBytes: params.enhanced.originalBytes,
    providerUsed: params.enhanced.providerUsed,
    batchIndex: idx,
  };
}

export async function generateStudioCatalogShoot(params: {
  primaryFile: File;
  primaryOriginalPreviewUrl?: string;
  primaryEnhanced?: EnhancedBgPhotoResult | null;
  extraFiles?: Array<{
    file: File;
    originalFile?: File;
    originalPreviewUrl?: string;
    enhanced?: EnhancedBgPhotoResult | null;
  }>;
  category?: string;
  shotPlan?: PhotoshootShotRecipe[];
  subjectBounds?: [number, number, number, number];
  detailFocusBounds?: [number, number, number, number];
  lighting?: VisionLightingAnalysis;
  onStepProgress?: (done: number, total: number, currentLabel: string) => void;
}): Promise<GeneratedStudioShot[]> {
  const profile = resolveUniversalCategoryProfile(params.category);
  const recipes = (params.shotPlan && params.shotPlan.length > 0
    ? params.shotPlan
    : profile.shotPlans
  ).slice(0, 6);

  const masterCutoutFile =
    params.primaryEnhanced?.cutoutFile || params.primaryEnhanced?.file || params.primaryFile;
  const hasRealCutout = Boolean(params.primaryEnhanced?.bgRemoved);

  const loadedMaster = await loadFileToImage(masterCutoutFile);
  const extraEntries = (params.extraFiles || []).filter((e) => Boolean(e.file));
  let loadedExtra: {
    img: HTMLImageElement;
    revoke: () => void;
    entry: NonNullable<typeof params.extraFiles>[number];
  } | null = null;
  if (extraEntries.length > 0) {
    const firstExtra = extraEntries[0];
    const targetExtraFile = firstExtra.enhanced?.file || firstExtra.file;
    const loaded = await loadFileToImage(targetExtraFile).catch(() => null);
    if (loaded) {
      loadedExtra = { ...loaded, entry: firstExtra };
    }
  }

  const results: GeneratedStudioShot[] = [];
  try {
    for (let i = 0; i < recipes.length; i++) {
      const recipe = recipes[i];
      params.onStepProgress?.(i, recipes.length, recipe.label);

      const useExtra = Boolean(recipe.requiresExtraPhoto && loadedExtra);
      // Use server's Sharp HD 1200x1200 WebP directly for Shot #1 when available
      if (i === 0 && !useExtra && params.primaryEnhanced?.file) {
        const enh = params.primaryEnhanced;
        results.push({
          id: `studio-${recipe.angleKey}-${Date.now()}-${i}`,
          angleKey: recipe.angleKey,
          label: recipe.label,
          labelHi: recipe.labelHi,
          subtitle: enh.bgRemoved
            ? `Pure #FFFFFF cutout · HD WebP (${Math.max(1, Math.round(enh.enhancedBytes / 1024))} KB)`
            : recipe.subtitle,
          file: enh.file,
          previewUrl: enh.previewUrl,
          cutoutFile: enh.cutoutFile,
          cutoutPreviewUrl: enh.cutoutPreviewUrl,
          originalFile: params.primaryFile,
          originalPreviewUrl: params.primaryOriginalPreviewUrl,
          bgChoice: enh.bgRemoved ? 'white' : 'original',
          approved: true,
          requiresExtraPhoto: recipe.requiresExtraPhoto,
          usesExtraSourcePhoto: false,
          sourceType: 'studio-enhanced',
          bgRemoved: enh.bgRemoved,
          enhancedBytes: enh.enhancedBytes,
          originalBytes: enh.originalBytes,
          providerUsed: enh.providerUsed,
        });
        params.onStepProgress?.(i + 1, recipes.length, recipe.label);
        continue;
      }

      if (useExtra && loadedExtra?.entry.enhanced?.file) {
        const enh = loadedExtra.entry.enhanced;
        results.push({
          id: `studio-${recipe.angleKey}-${Date.now()}-${i}`,
          angleKey: recipe.angleKey,
          label: recipe.label,
          labelHi: recipe.labelHi,
          subtitle: enh.bgRemoved
            ? `Background removed extra angle · HD WebP (${Math.max(1, Math.round(enh.enhancedBytes / 1024))} KB)`
            : 'Rendered cleanly from your uploaded extra angle photo',
          file: enh.file,
          previewUrl: enh.previewUrl,
          cutoutFile: enh.cutoutFile,
          cutoutPreviewUrl: enh.cutoutPreviewUrl,
          originalFile: loadedExtra.entry.originalFile || loadedExtra.entry.file,
          originalPreviewUrl: loadedExtra.entry.originalPreviewUrl,
          bgChoice: enh.bgRemoved ? 'white' : 'original',
          approved: true,
          requiresExtraPhoto: recipe.requiresExtraPhoto,
          usesExtraSourcePhoto: true,
          sourceType: 'studio-enhanced',
          bgRemoved: enh.bgRemoved,
          enhancedBytes: enh.enhancedBytes,
          originalBytes: enh.originalBytes,
          providerUsed: enh.providerUsed,
        });
        params.onStepProgress?.(i + 1, recipes.length, recipe.label);
        continue;
      }

      const sourceImg = useExtra && loadedExtra ? loadedExtra.img : loadedMaster.img;
      const isCutout = useExtra
        ? Boolean(loadedExtra?.entry.enhanced?.bgRemoved)
        : hasRealCutout;

      const blob = await renderStudioShotBlob({
        img: sourceImg,
        recipe,
        subjectBounds: useExtra ? undefined : params.subjectBounds,
        detailFocusBounds: useExtra ? undefined : params.detailFocusBounds,
        lighting: params.lighting,
        isPreRemovedCutout: isCutout,
      });

      const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
      const outFile = new File(
        [blob],
        `${recipe.angleKey}_${Date.now()}_${i + 1}.${ext}`,
        { type: blob.type || 'image/webp' }
      );
      const previewUrl = URL.createObjectURL(outFile);

      results.push({
        id: `studio-${recipe.angleKey}-${Date.now()}-${i}`,
        angleKey: recipe.angleKey,
        label: recipe.label,
        labelHi: recipe.labelHi,
        subtitle: useExtra
          ? 'Rendered cleanly from your uploaded extra angle photo'
          : isCutout
            ? `${recipe.subtitle} · WebP`
            : recipe.subtitle,
        file: outFile,
        previewUrl,
        originalFile: useExtra
          ? loadedExtra?.entry.originalFile || loadedExtra?.entry.file
          : params.primaryFile,
        originalPreviewUrl: useExtra
          ? loadedExtra?.entry.originalPreviewUrl
          : params.primaryOriginalPreviewUrl,
        approved: true,
        requiresExtraPhoto: recipe.requiresExtraPhoto,
        usesExtraSourcePhoto: useExtra,
        sourceType: 'studio-enhanced',
        bgRemoved: isCutout,
        enhancedBytes: outFile.size,
        originalBytes: useExtra ? loadedExtra?.entry.file.size : params.primaryFile.size,
        providerUsed: params.primaryEnhanced?.providerUsed,
      });

      params.onStepProgress?.(i + 1, recipes.length, recipe.label);
    }
  } finally {
    loadedMaster.revoke();
    loadedExtra?.revoke();
  }

  return results;
}

export function downloadCatalogPhotoToDevice(urlOrPreview: string, filename: string) {
  if (!urlOrPreview || typeof document === 'undefined') return;
  const link = document.createElement('a');
  link.href = urlOrPreview;
  link.download = filename.replace(/[^a-zA-Z0-9._\-]/g, '_') || 'opm_catalog_photo.webp';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
