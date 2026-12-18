import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Loader2, RotateCw, RotateCcw, ZoomIn, ZoomOut, X } from 'lucide-react';
import { useLanguage } from '../i18n';

export interface CroppedPhotoResult {
  blob: Blob;
  dataUrl: string;
}

interface ProfilePhotoCropModalProps {
  imageFile: File;
  onCancel: () => void;
  onConfirmCrop: (result: CroppedPhotoResult) => Promise<void> | void;
}

const CROP_BOX_SIZE = 240;
const EXPORT_SIZE = 400;

export const ProfilePhotoCropModal: React.FC<ProfilePhotoCropModalProps> = ({
  imageFile,
  onCancel,
  onConfirmCrop,
}) => {
  const { t } = useLanguage();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragStartRef = useRef<{ pointerX: number; pointerY: number; startX: number; startY: number } | null>(null);

  const [imgReady, setImgReady] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const clampOffset = useCallback(
    (nextX: number, nextY: number, targetZoom: number, targetRotation: number) => {
      const img = imgRef.current;
      if (!img) return { x: 0, y: 0 };
      const isQuarterTurn = targetRotation % 180 !== 0;
      const rotW = isQuarterTurn ? img.naturalHeight : img.naturalWidth;
      const rotH = isQuarterTurn ? img.naturalWidth : img.naturalHeight;
      if (!rotW || !rotH) return { x: 0, y: 0 };

      const baseScale = Math.max(CROP_BOX_SIZE / rotW, CROP_BOX_SIZE / rotH);
      const maxX = Math.max(0, (rotW * baseScale * targetZoom - CROP_BOX_SIZE) / 2);
      const maxY = Math.max(0, (rotH * baseScale * targetZoom - CROP_BOX_SIZE) / 2);

      return {
        x: Math.min(maxX, Math.max(-maxX, nextX)),
        y: Math.min(maxY, Math.max(-maxY, nextY)),
      };
    },
    []
  );

  // Load selected File into an Image element
  useEffect(() => {
    let active = true;
    const objectUrl = URL.createObjectURL(imageFile);
    setImgReady(false);
    setLoadError('');
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });

    const img = new Image();
    img.onload = () => {
      if (!active) return;
      imgRef.current = img;
      setImgReady(true);
    };
    img.onerror = () => {
      if (!active) return;
      setLoadError(t('crop.loadError'));
    };
    img.src = objectUrl;

    return () => {
      active = false;
      URL.revokeObjectURL(objectUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageFile]);

  const drawCroppedToCanvas = useCallback(
    (canvas: HTMLCanvasElement, targetSize: number, pixelRatio = 1) => {
      const img = imgRef.current;
      if (!img || !img.naturalWidth || !img.naturalHeight) return;

      canvas.width = Math.round(targetSize * pixelRatio);
      canvas.height = Math.round(targetSize * pixelRatio);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(pixelRatio, pixelRatio);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, targetSize, targetSize);

      const isQuarterTurn = rotation % 180 !== 0;
      const rotW = isQuarterTurn ? img.naturalHeight : img.naturalWidth;
      const rotH = isQuarterTurn ? img.naturalWidth : img.naturalHeight;
      const baseScale = Math.max(CROP_BOX_SIZE / rotW, CROP_BOX_SIZE / rotH);
      const ratio = targetSize / CROP_BOX_SIZE;

      ctx.translate(targetSize / 2 + offset.x * ratio, targetSize / 2 + offset.y * ratio);
      ctx.rotate((rotation * Math.PI) / 180);

      const drawScale = baseScale * zoom * ratio;
      const drawW = img.naturalWidth * drawScale;
      const drawH = img.naturalHeight * drawScale;
      ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
    },
    [offset.x, offset.y, rotation, zoom]
  );

  useEffect(() => {
    if (!imgReady || !canvasRef.current) return;
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    drawCroppedToCanvas(canvasRef.current, CROP_BOX_SIZE, dpr);
  }, [imgReady, drawCroppedToCanvas]);

  const handleZoomChange = (nextZoom: number) => {
    const clampedZoom = Math.min(3, Math.max(1, Number(nextZoom.toFixed(2))));
    setZoom(clampedZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, clampedZoom, rotation));
  };

  const handleRotate = () => {
    const nextRot = (rotation + 90) % 360;
    setRotation(nextRot);
    setOffset((prev) => clampOffset(prev.x, prev.y, zoom, nextRot));
  };

  const handleReset = () => {
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!imgReady || saving) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      startX: offset.x,
      startY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragStartRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.pointerX;
    const dy = e.clientY - drag.pointerY;
    setOffset(clampOffset(drag.startX + dx, drag.startY + dy, zoom, rotation));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragStartRef.current) {
      dragStartRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture already released
      }
    }
  };

  const handleConfirm = async () => {
    if (!imgReady || !imgRef.current || saving) return;
    setSaving(true);
    setSaveError('');
    try {
      const exportCanvas = document.createElement('canvas');
      drawCroppedToCanvas(exportCanvas, EXPORT_SIZE, 1);

      const blob = await new Promise<Blob>((resolve, reject) => {
        exportCanvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error(t('crop.processError')))),
          'image/jpeg',
          0.88
        );
      });

      let fallbackDataUrl = '';
      for (const q of [0.72, 0.55, 0.4, 0.28]) {
        const candidate = exportCanvas.toDataURL('image/jpeg', q);
        if (candidate.length <= 55000) {
          fallbackDataUrl = candidate;
          break;
        }
      }
      if (!fallbackDataUrl) {
        const smallCanvas = document.createElement('canvas');
        drawCroppedToCanvas(smallCanvas, 220, 1);
        fallbackDataUrl = smallCanvas.toDataURL('image/jpeg', 0.45);
      }

      await onConfirmCrop({ blob, dataUrl: fallbackDataUrl });
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : t('crop.saveError'));
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('crop.title')}
    >
      <div className="bg-white rounded-3xl max-w-sm w-full p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display font-bold text-lg text-slate-900">{t('crop.title')}</h3>
            <p className="text-[11px] font-medium text-slate-500">
              {t('crop.subtitle')}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-50"
            aria-label={t('common.close')}
          >
            <X className="w-4 h-4 text-slate-700" />
          </button>
        </div>

        {loadError ? (
          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-center space-y-2">
            <p className="text-xs font-semibold text-rose-700">{loadError}</p>
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
            >
              {t('crop.goBack')}
            </button>
          </div>
        ) : (
          <>
            {/* Interactive Crop Box */}
            <div className="flex flex-col items-center">
              <div
                className="relative rounded-2xl overflow-hidden bg-slate-900 shadow-inner select-none"
                style={{ width: CROP_BOX_SIZE, height: CROP_BOX_SIZE }}
              >
                {!imgReady && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/80">
                    <Loader2 className="w-6 h-6 animate-spin" />
                    <span className="text-xs font-medium">{t('crop.loadingPhoto')}</span>
                  </div>
                )}

                <canvas
                  ref={canvasRef}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  style={{ width: CROP_BOX_SIZE, height: CROP_BOX_SIZE }}
                  className="block touch-none cursor-grab active:cursor-grabbing"
                />

                {/* Circular Avatar Mask Guide */}
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      'radial-gradient(circle at center, transparent 118px, rgba(15, 23, 42, 0.54) 119px)',
                  }}
                />
                <div className="pointer-events-none absolute inset-[2px] rounded-full border-2 border-white/90 shadow-sm" />
              </div>
            </div>

            {/* Zoom & Rotate Controls */}
            <div className="space-y-3 bg-slate-50 rounded-2xl p-3 border border-slate-100">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={!imgReady || saving || zoom <= 1}
                  onClick={() => handleZoomChange(zoom - 0.2)}
                  className="w-8 h-8 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-700 disabled:opacity-40 cursor-pointer"
                  aria-label={t('crop.zoomOutAria')}
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.05}
                  value={zoom}
                  disabled={!imgReady || saving}
                  onChange={(e) => handleZoomChange(Number(e.target.value))}
                  className="flex-1 accent-[#1565C0] cursor-pointer"
                  aria-label={t('crop.zoomLevelAria')}
                />
                <button
                  type="button"
                  disabled={!imgReady || saving || zoom >= 3}
                  onClick={() => handleZoomChange(zoom + 0.2)}
                  className="w-8 h-8 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-700 disabled:opacity-40 cursor-pointer"
                  aria-label={t('crop.zoomInAria')}
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={!imgReady || saving}
                  onClick={handleRotate}
                  className="flex-1 py-2 px-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RotateCw className="w-3.5 h-3.5 text-[#1565C0]" />
                  <span>{t('crop.rotate90')}</span>
                </button>
                <button
                  type="button"
                  disabled={!imgReady || saving}
                  onClick={handleReset}
                  className="py-2 px-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-600 flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('crop.reset')}</span>
                </button>
              </div>
            </div>

            {saveError && (
              <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
                {saveError}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={saving}
                onClick={onCancel}
                className="min-h-[44px] rounded-2xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-sm cursor-pointer disabled:opacity-50"
              >
                {t('crop.cancel')}
              </button>
              <button
                type="button"
                disabled={!imgReady || saving}
                onClick={() => void handleConfirm()}
                className="min-h-[44px] rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{t('crop.saving')}</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>{t('crop.confirmBtn')}</span>
                  </>
                )}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
