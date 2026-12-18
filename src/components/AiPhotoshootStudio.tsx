import React, { useMemo } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Download,
  Eye,
  Image as ImageIcon,
  Layers,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { useLanguage } from '../i18n';
import type { AiScannedProductResult } from '../utils/aiProductScan';
import {
  type GeneratedStudioShot,
  downloadCatalogPhotoToDevice,
} from '../utils/studioPhotoshootProcessor';
import { BeforeAfterCompare } from './BeforeAfterCompare';

interface AiPhotoshootStudioProps {
  productName?: string;
  sourcePhotoCount?: number;
  hasSourcePhoto: boolean;
  scanning: boolean;
  studioRunning: boolean;
  studioProgress: { done: number; total: number; label: string } | null;
  aiScanResult: AiScannedProductResult | null;
  studioShots: GeneratedStudioShot[];
  coverShotId: string | null;
  selectedCompareShotId?: string | null;
  hasExtraAnglePhoto: boolean;
  reEnhancingShotId?: string | null;
  onGenerateStudio: () => void;
  onGenerateCatalogAnglesFromCover?: () => void;
  onUploadExtraAngle: (file: File) => void;
  onToggleApproveShot: (shotId: string) => void;
  onToggleUseOriginal?: (shotId: string) => void;
  onSetBgChoice?: (shotId: string, choice: 'white' | 'transparent' | 'original') => void;
  onApplyBgChoiceAll?: (choice: 'white' | 'transparent' | 'original') => void;
  onReEnhanceShot?: (shotId: string) => void;
  onSelectCompareShot?: (shotId: string) => void;
  onSetCoverShot: (shotId: string) => void;
}

export const AiPhotoshootStudio: React.FC<AiPhotoshootStudioProps> = ({
  productName,
  sourcePhotoCount = 0,
  hasSourcePhoto,
  scanning,
  studioRunning,
  studioProgress,
  aiScanResult,
  studioShots,
  coverShotId,
  selectedCompareShotId,
  hasExtraAnglePhoto,
  reEnhancingShotId,
  onGenerateStudio,
  onGenerateCatalogAnglesFromCover,
  onUploadExtraAngle,
  onToggleApproveShot,
  onToggleUseOriginal,
  onSetBgChoice,
  onApplyBgChoiceAll,
  onReEnhanceShot,
  onSelectCompareShot,
  onSetCoverShot,
}) => {
  const { language } = useLanguage();
  const isHi = language === 'hi';

  const getEffectiveChoice = (shot: GeneratedStudioShot): 'white' | 'transparent' | 'original' => {
    if (shot.bgChoice) return shot.bgChoice;
    return shot.useOriginalInstead ? 'original' : 'white';
  };

  const getEffectivePreviewUrl = (shot: GeneratedStudioShot): string => {
    const choice = getEffectiveChoice(shot);
    if (choice === 'original' && shot.originalPreviewUrl) return shot.originalPreviewUrl;
    if (choice === 'transparent' && shot.cutoutPreviewUrl) return shot.cutoutPreviewUrl;
    return shot.previewUrl;
  };

  const getDownloadExt = (shot: GeneratedStudioShot): string => {
    const choice = getEffectiveChoice(shot);
    if (choice === 'original') return 'jpg';
    if (choice === 'transparent' && shot.cutoutPreviewUrl) return 'png';
    return 'webp';
  };

  const comparableShots = useMemo(
    () => studioShots.filter((s) => Boolean(s.originalPreviewUrl && s.previewUrl)),
    [studioShots]
  );

  const activeCompareShot = useMemo(() => {
    if (comparableShots.length === 0) return null;
    if (selectedCompareShotId) {
      const matched = comparableShots.find((s) => s.id === selectedCompareShotId);
      if (matched) return matched;
    }
    return comparableShots[0];
  }, [comparableShots, selectedCompareShotId]);

  if (!hasSourcePhoto && studioShots.length === 0) {
    return null;
  }

  const approvedShots = studioShots.filter((s) => s.approved);
  const bgRemovedCount = studioShots.filter(
    (s) => s.bgRemoved && getEffectiveChoice(s) !== 'original'
  ).length;
  const hasAnyCutout = studioShots.some((s) => Boolean(s.cutoutPreviewUrl));
  const missingAngleNeeded =
    sourcePhotoCount <= 1 &&
    (Boolean(aiScanResult?.missingAnglePrompt) ||
      (!hasExtraAnglePhoto &&
        studioShots.some((s) => s.requiresExtraPhoto && !s.usesExtraSourcePhoto)));

  const safeSlug =
    (productName || 'opm_product')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || 'opm_product';

  const handleDownloadAllApproved = () => {
    approvedShots.forEach((shot, idx) => {
      const href = getEffectivePreviewUrl(shot);
      const ext = getDownloadExt(shot);
      window.setTimeout(() => {
        downloadCatalogPhotoToDevice(href, `${safeSlug}_${idx + 1}_${shot.angleKey}.${ext}`);
      }, idx * 140);
    });
  };

  return (
    <div className="rounded-2xl border border-[#CFE2FF] bg-gradient-to-b from-[#EAF3FF]/65 to-white p-3.5 sm:p-4 space-y-3">
      {/* Studio Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5 flex-1 min-w-[200px]">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#1565C0]">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>
              {isHi
                ? 'AI बैकग्राउंड रिमूवल व शुद्ध सफ़ेद स्टूडियो'
                : 'AI Background Removal & Pure White Studio'}
            </span>
          </div>
          <p className="text-[11px] text-slate-600 leading-snug">
            {isHi
              ? 'गंदा बैकग्राउंड, दीवार या दुकान हटाकर शुद्ध सफ़ेद (#FFFFFF) स्टूडियो बैकग्राउंड, HD शार्पनेस व WebP में बदलें — १ से १२ फ़ोटो एक साथ।'
              : 'Automatically removes messy rooms & backgrounds, isolates product onto crisp #FFFFFF studio white, sharpens HD quality, and optimizes in WebP (1–12 photos at once).'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {sourcePhotoCount >= 2 &&
            sourcePhotoCount <= 6 &&
            onGenerateCatalogAnglesFromCover &&
            !studioRunning && (
              <button
                type="button"
                disabled={scanning || studioRunning || !hasSourcePhoto}
                onClick={onGenerateCatalogAnglesFromCover}
                className="px-2.5 py-2 rounded-xl bg-white border border-[#CFE2FF] hover:bg-[#EAF3FF] text-[#1565C0] text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{isHi ? '5–6 एंगल व्यू बनाएँ' : '5–6 Cover Angles'}</span>
              </button>
            )}

          <button
            type="button"
            disabled={scanning || studioRunning || !hasSourcePhoto}
            onClick={onGenerateStudio}
            className="px-3 py-2 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs"
          >
            {studioRunning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>
              {studioShots.length > 0
                ? isHi
                  ? 'सभी को फिर से प्रोसेस करें'
                  : 'Re-Enhance All'
                : sourcePhotoCount > 1
                  ? isHi
                    ? `${sourcePhotoCount} फ़ोटो स्टूडियो बनाएँ`
                    : `Remove BG (${sourcePhotoCount})`
                  : isHi
                    ? 'बैकग्राउंड हटाएँ व स्टूडियो बनाएँ'
                    : 'Remove BG & Build Studio'}
            </span>
          </button>
        </div>
      </div>

      {/* Original Product Protection */}
      <div className="rounded-xl bg-white border border-slate-200 px-3 py-2 flex items-start gap-2 text-[11px] text-slate-600">
        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <div className="font-bold text-slate-800">
            {isHi
              ? 'ओरिजिनल प्रोडक्ट प्रोटेक्शन (रंग, लोगो व डिज़ाइन 100% सुरक्षित)'
              : 'Original Product Protection (True Colour, Logo & Shape Preserved)'}
          </div>
          <p>
            {isHi
              ? 'AI केवल पीछे की अनचाही दीवार/सामान हटाता है और किनारों को साफ़ करता है — आपके उत्पाद का असली रंग, लोगो, लेबल और बनावट कभी नहीं बदली जाती।'
              : 'Pixel segmentation removes only surrounding clutter onto pure #FFFFFF, cleans edge halos, and balances brightness & sharpness without altering product logos, colours, or shape.'}
          </p>
        </div>
      </div>

      {/* Live Step-by-Step Batch Progress */}
      {(scanning || studioRunning) && (
        <div className="rounded-xl bg-[#1565C0] text-white p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs font-bold">
            <span className="flex items-center gap-2 min-w-0">
              <Loader2 className="w-4 h-4 animate-spin text-amber-300 shrink-0" />
              <span className="truncate">
                {scanning
                  ? isHi
                    ? 'स्टेप 1/2: AI उत्पाद, श्रेणी, रंग और लाइटिंग पहचान रहा है...'
                    : 'Step 1/2: Analyzing product, category, colour & lighting...'
                  : isHi
                    ? `स्टेप 2/2: ${studioProgress?.label || 'बैकग्राउंड हटाया जा रहा है'} (${studioProgress?.done ?? 0}/${studioProgress?.total ?? Math.max(1, sourcePhotoCount)})`
                    : `Step 2/2: ${studioProgress?.label || 'Removing background & enhancing WebP'} (${studioProgress?.done ?? 0}/${studioProgress?.total ?? Math.max(1, sourcePhotoCount)})`}
              </span>
            </span>
            {!scanning && studioProgress && studioProgress.total > 0 && (
              <span className="text-[11px] font-extrabold text-amber-200 tabular-nums shrink-0">
                {Math.min(100, Math.round((studioProgress.done / studioProgress.total) * 100))}%
              </span>
            )}
          </div>
          {!scanning && studioProgress && studioProgress.total > 0 && (
            <div className="w-full h-1.5 bg-white/20 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-300 transition-all duration-300"
                style={{
                  width: `${Math.min(100, Math.round((studioProgress.done / studioProgress.total) * 100))}%`,
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* Interactive Before / After Comparison Inspector */}
      {activeCompareShot && activeCompareShot.originalPreviewUrl && (
        <div className="space-y-2">
          {comparableShots.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <span className="text-[11px] font-bold text-slate-600 shrink-0">
                {isHi ? 'तुलना चुनें:' : 'Inspect photo:'}
              </span>
              {comparableShots.map((shot, i) => {
                const isSelected = shot.id === activeCompareShot.id;
                return (
                  <button
                    key={`cmp-${shot.id}`}
                    type="button"
                    onClick={() => onSelectCompareShot?.(shot.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#1565C0] text-white'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    #{i + 1}
                  </button>
                );
              })}
            </div>
          )}

          <BeforeAfterCompare
            originalUrl={activeCompareShot.originalPreviewUrl}
            enhancedUrl={activeCompareShot.previewUrl}
            cutoutUrl={activeCompareShot.cutoutPreviewUrl}
            bgMode={getEffectiveChoice(activeCompareShot)}
            label={isHi ? activeCompareShot.labelHi : activeCompareShot.label}
            originalBytes={activeCompareShot.originalBytes}
            enhancedBytes={activeCompareShot.enhancedBytes}
            bgRemoved={activeCompareShot.bgRemoved}
            providerUsed={activeCompareShot.providerUsed}
          />
        </div>
      )}

      {/* Missing Angle Request (Back / Sole / Spec Sticker) */}
      {missingAngleNeeded && !scanning && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start gap-2 text-xs text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">
                {isHi ? 'बेहतर सटीकता के लिए 1 और एंगल जोड़ें' : 'Optional 2nd Angle Recommended'}
              </div>
              <p className="text-[11px] text-amber-900">
                {aiScanResult?.missingAnglePrompt ||
                  (isHi
                    ? 'बैक व्यू, जूते के सोल या बॉक्स स्टिकर की असली फ़ोटो जोड़ें ताकि ग्राहक दोनों तरफ़ साफ़ देख सकें।'
                    : 'Add a real photo of the back side, shoe sole, or box label so buyers can see complete details.')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer">
              <Camera className="w-3.5 h-3.5" />
              <span>{isHi ? 'कैमरा से जोड़ें' : 'Camera'}</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onUploadExtraAngle(f);
                  e.currentTarget.value = '';
                }}
              />
            </label>
            <label className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white border border-amber-300 hover:bg-amber-100 text-amber-950 text-[11px] font-bold flex items-center gap-1 cursor-pointer">
              <ImageIcon className="w-3.5 h-3.5" />
              <span>{isHi ? 'गैलरी' : 'Gallery'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onUploadExtraAngle(f);
                  e.currentTarget.value = '';
                }}
              />
            </label>
          </div>
        </div>
      )}

      {/* Enhanced WebP Studio Shots Confirmation & Download Grid */}
      {studioShots.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
              <span className="text-xs font-extrabold text-slate-900 block">
                {isHi
                  ? `पब्लिश करने से पहले चुनें (${approvedShots.length}/${studioShots.length} स्वीकृत)`
                  : `Confirm Studio Photos Before Publishing (${approvedShots.length}/${studioShots.length} Approved)`}
              </span>
              {bgRemovedCount > 0 && (
                <span className="text-[10px] font-semibold text-emerald-700">
                  {isHi
                    ? `${bgRemovedCount} फ़ोटो में बैकग्राउंड रिमूवल (सफ़ेद / ट्रांसपेरेंट PNG) लागू है`
                    : `${bgRemovedCount} photo${bgRemovedCount === 1 ? '' : 's'} with BG removal (White #FFFFFF / Transparent PNG)`}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {onApplyBgChoiceAll && studioShots.length > 0 && (
                <div className="inline-flex items-center rounded-xl bg-slate-100 p-0.5 text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => onApplyBgChoiceAll('white')}
                    className="px-2 py-1 rounded-lg bg-white text-slate-800 hover:text-[#1565C0] shadow-2xs cursor-pointer"
                  >
                    {isHi ? 'सभी सफ़ेद' : 'All White'}
                  </button>
                  {hasAnyCutout && (
                    <button
                      type="button"
                      onClick={() => onApplyBgChoiceAll('transparent')}
                      className="px-2 py-1 rounded-lg text-indigo-700 hover:bg-white cursor-pointer"
                    >
                      {isHi ? 'सभी PNG' : 'All PNG'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onApplyBgChoiceAll('original')}
                    className="px-2 py-1 rounded-lg text-slate-600 hover:bg-white cursor-pointer"
                  >
                    {isHi ? 'सभी असली' : 'All Original'}
                  </button>
                </div>
              )}
              {approvedShots.length > 0 && (
                <button
                  type="button"
                  onClick={handleDownloadAllApproved}
                  className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-[#EAF3FF] text-[#1565C0] text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    {isHi
                      ? `सभी ${approvedShots.length} डाउनलोड करें`
                      : `Download All (${approvedShots.length})`}
                  </span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {studioShots.map((shot) => {
              const isCover = coverShotId === shot.id || (!coverShotId && shot === approvedShots[0]);
              const isInspecting = activeCompareShot?.id === shot.id;
              const effectiveChoice = getEffectiveChoice(shot);
              const effectiveUrl = getEffectivePreviewUrl(shot);
              const isTransparentCard =
                effectiveChoice === 'transparent' && Boolean(shot.cutoutPreviewUrl);
              const isReEnhancing = reEnhancingShotId === shot.id;

              return (
                <div
                  key={shot.id}
                  className={`rounded-2xl border bg-white p-2 flex flex-col justify-between gap-2 transition-all ${
                    shot.approved
                      ? isCover
                        ? 'border-[#1565C0] ring-2 ring-[#1565C0]/15'
                        : 'border-emerald-300'
                      : 'border-slate-200 opacity-65'
                  }`}
                >
                  <div
                    className={`relative aspect-square rounded-xl overflow-hidden border border-slate-100 ${
                      isTransparentCard
                        ? 'bg-[linear-gradient(45deg,#e2e8f0_25%,transparent_25%,transparent_75%,#e2e8f0_75%,#e2e8f0),linear-gradient(45deg,#e2e8f0_25%,transparent_25%,transparent_75%,#e2e8f0_75%,#e2e8f0)] bg-[length:14px_14px] bg-[position:0_0,7px_7px] bg-white'
                        : 'bg-white'
                    }`}
                  >
                    <img
                      src={effectiveUrl}
                      alt={isHi ? shot.labelHi : shot.label}
                      className="w-full h-full object-contain"
                    />

                    {isReEnhancing && (
                      <div className="absolute inset-0 bg-white/85 flex flex-col items-center justify-center gap-1 text-[10px] font-bold text-[#1565C0]">
                        <Loader2 className="w-5 h-5 animate-spin" />
                        <span>{isHi ? 'प्रोसेसिंग...' : 'Enhancing...'}</span>
                      </div>
                    )}

                    <span
                      className={`absolute top-1.5 left-1.5 text-[9px] font-extrabold px-1.5 py-0.5 rounded-md flex items-center gap-0.5 ${
                        shot.approved
                          ? shot.useOriginalInstead
                            ? 'bg-amber-600 text-white'
                            : 'bg-emerald-600 text-white'
                          : 'bg-slate-800/80 text-white'
                      }`}
                    >
                      {shot.approved ? (
                        <>
                          <CheckCircle2 className="w-2.5 h-2.5" />
                          <span>
                            {shot.useOriginalInstead
                              ? isHi
                                ? 'असली'
                                : 'Original'
                              : isHi
                                ? 'स्वीकृत'
                                : 'Approved'}
                          </span>
                        </>
                      ) : (
                        <>
                          <X className="w-2.5 h-2.5" />
                          <span>{isHi ? 'हटाया' : 'Skipped'}</span>
                        </>
                      )}
                    </span>

                    {isCover && shot.approved && (
                      <span className="absolute top-1.5 right-1.5 bg-[#1565C0] text-white text-[9px] font-extrabold px-1.5 py-0.5 rounded-md flex items-center gap-0.5">
                        <Star className="w-2.5 h-2.5 fill-amber-300 text-amber-300" />
                        <span>Cover</span>
                      </span>
                    )}
                  </div>

                  <div>
                    <div className="text-[11px] font-bold text-slate-900 leading-tight truncate">
                      {isHi ? shot.labelHi : shot.label}
                    </div>
                    <div className="text-[10px] text-slate-500 leading-tight line-clamp-2 mt-0.5">
                      {shot.useOriginalInstead
                        ? isHi
                          ? 'आपकी मूल अपलोड की गई फ़ोटो चुनी गई है'
                          : 'Using original uploaded photo instead'
                        : shot.subtitle}
                    </div>
                  </div>

                  <div className="space-y-1 pt-0.5">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onToggleApproveShot(shot.id)}
                        className={`flex-1 py-1.5 px-2 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                          shot.approved
                            ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                        }`}
                      >
                        {shot.approved ? (
                          <>
                            <Check className="w-3 h-3" />
                            <span>{isHi ? 'रखें' : 'Keep'}</span>
                          </>
                        ) : (
                          <span>{isHi ? 'जोड़ें' : 'Include'}</span>
                        )}
                      </button>

                      {shot.approved && !isCover && (
                        <button
                          type="button"
                          onClick={() => onSetCoverShot(shot.id)}
                          title={isHi ? 'कवर फ़ोटो बनाएं' : 'Set as Cover'}
                          className="py-1.5 px-2 rounded-lg bg-[#EAF3FF] hover:bg-[#DCEBFF] text-[#1565C0] text-[10px] font-bold cursor-pointer"
                        >
                          Cover
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          downloadCatalogPhotoToDevice(
                            effectiveUrl,
                            `${safeSlug}_${shot.angleKey}.${getDownloadExt(shot)}`
                          )
                        }
                        aria-label={`Download ${shot.label}`}
                        title={isHi ? 'डाउनलोड करें' : 'Download photo'}
                        className="py-1.5 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                      </button>
                    </div>

                    {/* 3-Way Backdrop Chooser: White #FFFFFF / Transparent PNG / Original */}
                    {(onSetBgChoice || onToggleUseOriginal) && (
                      <div className="grid grid-cols-3 gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            onSetBgChoice
                              ? onSetBgChoice(shot.id, 'white')
                              : shot.useOriginalInstead && onToggleUseOriginal?.(shot.id)
                          }
                          className={`py-1 px-1 rounded-md text-[9px] font-extrabold border cursor-pointer truncate ${
                            effectiveChoice === 'white'
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {isHi ? 'सफ़ेद' : 'White'}
                        </button>
                        <button
                          type="button"
                          disabled={!shot.cutoutPreviewUrl}
                          onClick={() => onSetBgChoice?.(shot.id, 'transparent')}
                          className={`py-1 px-1 rounded-md text-[9px] font-extrabold border cursor-pointer truncate disabled:opacity-40 ${
                            effectiveChoice === 'transparent'
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          PNG
                        </button>
                        <button
                          type="button"
                          disabled={!shot.originalPreviewUrl}
                          onClick={() =>
                            onSetBgChoice
                              ? onSetBgChoice(shot.id, 'original')
                              : !shot.useOriginalInstead && onToggleUseOriginal?.(shot.id)
                          }
                          className={`py-1 px-1 rounded-md text-[9px] font-extrabold border cursor-pointer truncate disabled:opacity-40 ${
                            effectiveChoice === 'original'
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {isHi ? 'असली' : 'Original'}
                        </button>
                      </div>
                    )}

                    {shot.originalPreviewUrl && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onSelectCompareShot?.(shot.id)}
                          className={`flex-1 py-1 px-1.5 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                            isInspecting
                              ? 'bg-[#1565C0] text-white'
                              : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200'
                          }`}
                        >
                          <Eye className="w-3 h-3" />
                          <span>{isHi ? 'तुलना' : 'Compare'}</span>
                        </button>

                        {onReEnhanceShot && typeof shot.batchIndex === 'number' && (
                          <button
                            type="button"
                            disabled={Boolean(reEnhancingShotId) || studioRunning}
                            onClick={() => onReEnhanceShot(shot.id)}
                            title={isHi ? 'दोबारा बैकग्राउंड हटाएँ' : 'Re-run BG removal'}
                            aria-label={`Re-enhance ${shot.label}`}
                            className="py-1 px-2 rounded-lg bg-slate-50 hover:bg-[#EAF3FF] text-[#1565C0] border border-slate-200 flex items-center justify-center gap-1 text-[10px] font-bold cursor-pointer disabled:opacity-40"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>{isHi ? 'दोबारा' : 'Retry'}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
