import React, { useRef, useState } from 'react';
import { Eye, MoveHorizontal, Sparkles } from 'lucide-react';
import { useLanguage } from '../i18n';

interface BeforeAfterCompareProps {
  originalUrl: string;
  enhancedUrl: string;
  cutoutUrl?: string;
  bgMode?: 'white' | 'transparent' | 'original';
  label?: string;
  originalBytes?: number;
  enhancedBytes?: number;
  bgRemoved?: boolean;
  providerUsed?: string;
}

function formatKb(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const BeforeAfterCompare: React.FC<BeforeAfterCompareProps> = ({
  originalUrl,
  enhancedUrl,
  cutoutUrl,
  bgMode = 'white',
  label,
  originalBytes,
  enhancedBytes,
  bgRemoved,
}) => {
  const { language } = useLanguage();
  const isHi = language === 'hi';
  const [viewMode, setViewMode] = useState<'split' | 'original' | 'enhanced'>('split');
  const [splitPercent, setSplitPercent] = useState(50);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const updatePositionFromPointer = (clientX: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.max(4, Math.min(96, ((clientX - rect.left) / rect.width) * 100));
    setSplitPercent(Math.round(pct));
  };

  const origSizeLabel = formatKb(originalBytes);
  const enhSizeLabel = formatKb(enhancedBytes);

  const isTransparentPreview = bgMode === 'transparent' && Boolean(cutoutUrl);
  const afterImageSrc =
    bgMode === 'original'
      ? originalUrl
      : isTransparentPreview && cutoutUrl
        ? cutoutUrl
        : enhancedUrl;
  const checkerboardBgClass =
    'bg-[linear-gradient(45deg,#e2e8f0_25%,transparent_25%,transparent_75%,#e2e8f0_75%,#e2e8f0),linear-gradient(45deg,#e2e8f0_25%,transparent_25%,transparent_75%,#e2e8f0_75%,#e2e8f0)] bg-[length:16px_16px] bg-[position:0_0,8px_8px] bg-white';

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2.5 shadow-xs">
      {/* Header & Mode Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5 truncate">
            <Eye className="w-3.5 h-3.5 text-[#1565C0] shrink-0" />
            <span className="truncate">
              {isHi
                ? `असली बनाम स्टूडियो तुलना${label ? ` · ${label}` : ''}`
                : `Before vs After Comparison${label ? ` · ${label}` : ''}`}
            </span>
          </div>
          {origSizeLabel && enhSizeLabel && (
            <p className="text-[10px] font-semibold text-slate-500 mt-0.5">
              {isHi
                ? `असली फ़ोटो: ${origSizeLabel} → साफ़ WebP: ${enhSizeLabel}`
                : `Original: ${origSizeLabel} → Optimized WebP: ${enhSizeLabel}`}
            </p>
          )}
        </div>

        <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setViewMode('original')}
            className={`px-2.5 py-1 rounded-lg cursor-pointer transition-colors ${
              viewMode === 'original'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {isHi ? 'असली' : 'Original'}
          </button>
          <button
            type="button"
            onClick={() => setViewMode('split')}
            className={`px-2.5 py-1 rounded-lg cursor-pointer transition-colors ${
              viewMode === 'split'
                ? 'bg-[#1565C0] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {isHi ? 'स्प्लिट तुलना' : 'Split'}
          </button>
          <button
            type="button"
            onClick={() => setViewMode('enhanced')}
            className={`px-2.5 py-1 rounded-lg cursor-pointer transition-colors ${
              viewMode === 'enhanced'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {isTransparentPreview
              ? isHi
                ? 'ट्रांसपेरेंट PNG'
                : 'Transparent'
              : isHi
                ? 'स्टूडियो HD'
                : 'Enhanced'}
          </button>
        </div>
      </div>

      {/* Visual Comparison Stage */}
      <div
        ref={stageRef}
        onPointerDown={(e) => {
          if (viewMode !== 'split') return;
          draggingRef.current = true;
          (e.currentTarget as HTMLDivElement).setPointerCapture?.(e.pointerId);
          updatePositionFromPointer(e.clientX);
        }}
        onPointerMove={(e) => {
          if (viewMode !== 'split' || !draggingRef.current) return;
          updatePositionFromPointer(e.clientX);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
        className={`relative w-full aspect-square max-h-[320px] mx-auto rounded-2xl overflow-hidden border border-slate-200 bg-white select-none ${
          viewMode === 'split' ? 'cursor-ew-resize touch-none' : ''
        }`}
      >
        {viewMode === 'original' ? (
          <img
            src={originalUrl}
            alt={isHi ? 'असली फ़ोटो' : 'Original uploaded product'}
            className="w-full h-full object-contain bg-slate-100"
            draggable={false}
          />
        ) : viewMode === 'enhanced' ? (
          <img
            src={afterImageSrc}
            alt={
              isTransparentPreview
                ? isHi
                  ? 'पारदर्शी बैकग्राउंड PNG'
                  : 'Transparent background product cutout'
                : isHi
                  ? 'स्टूडियो शुद्ध सफ़ेद फ़ोटो'
                  : 'Enhanced pure white studio product'
            }
            className={`w-full h-full object-contain ${isTransparentPreview ? checkerboardBgClass : 'bg-white'}`}
            draggable={false}
          />
        ) : (
          <>
            {/* Right / Background layer: Pure White WebP or Transparent Cutout PNG */}
            <img
              src={afterImageSrc}
              alt={
                isTransparentPreview
                  ? isHi
                    ? 'पारदर्शी बैकग्राउंड PNG'
                    : 'Transparent background product cutout'
                  : isHi
                    ? 'स्टूडियो शुद्ध सफ़ेद फ़ोटो'
                    : 'Enhanced pure white studio product'
              }
              className={`absolute inset-0 w-full h-full object-contain ${
                isTransparentPreview ? checkerboardBgClass : 'bg-white'
              }`}
              draggable={false}
            />

            {/* Left clipped layer: Original Photo */}
            <div
              className="absolute inset-0 overflow-hidden"
              style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
            >
              <img
                src={originalUrl}
                alt={isHi ? 'असली फ़ोटो' : 'Original uploaded product'}
                className="w-full h-full object-contain bg-slate-100"
                draggable={false}
              />
            </div>

            {/* Vertical Divider & Drag Handle */}
            <div
              className="absolute inset-y-0 w-0.5 bg-[#1565C0] shadow-[0_0_8px_rgba(21,101,192,0.5)] pointer-events-none"
              style={{ left: `${splitPercent}%` }}
            >
              <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-9 h-9 rounded-full bg-[#1565C0] text-white border-2 border-white shadow-lg flex items-center justify-center">
                <MoveHorizontal className="w-4 h-4" />
              </div>
            </div>
          </>
        )}

        {/* Corner Labels */}
        {(viewMode === 'split' || viewMode === 'original') && (
          <span className="absolute top-2 left-2 bg-slate-900/80 text-white text-[10px] font-bold px-2 py-0.5 rounded-md pointer-events-none">
            {isHi ? 'असली फ़ोटो' : 'Original'}
          </span>
        )}
        {(viewMode === 'split' || viewMode === 'enhanced') && (
          <span
            className={`absolute top-2 right-2 text-white text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1 pointer-events-none ${
              isTransparentPreview ? 'bg-indigo-700' : 'bg-emerald-700'
            }`}
          >
            <Sparkles className="w-2.5 h-2.5" />
            <span>
              {bgMode === 'original'
                ? isHi
                  ? 'मूल फ़ोटो'
                  : 'Original Selected'
                : isTransparentPreview
                  ? isHi
                    ? 'पारदर्शी PNG'
                    : 'Transparent PNG'
                  : bgRemoved
                    ? isHi
                      ? 'सफ़ेद स्टूडियो WebP'
                      : 'Pure #FFFFFF · WebP'
                    : isHi
                      ? 'HD स्टूडियो WebP'
                      : 'Studio HD · WebP'}
            </span>
          </span>
        )}
      </div>

      {/* Accessible Slider Bar for Fine Mobile Control */}
      {viewMode === 'split' && (
        <div className="flex items-center gap-2.5 pt-0.5">
          <span className="text-[10px] font-bold text-slate-600 shrink-0">
            {isHi ? 'असली' : 'Before'}
          </span>
          <input
            type="range"
            min={4}
            max={96}
            value={splitPercent}
            aria-label={isHi ? 'असली और स्टूडियो फ़ोटो स्लाइडर' : 'Compare before and after photo slider'}
            onChange={(e) => setSplitPercent(Number(e.target.value))}
            className="w-full h-2 accent-[#1565C0] cursor-pointer"
          />
          <span className="text-[10px] font-bold text-emerald-700 shrink-0">
            {isHi ? 'स्टूडियो' : 'After'}
          </span>
        </div>
      )}
    </div>
  );
};
