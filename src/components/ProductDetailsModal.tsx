import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  MapPin,
  Maximize2,
  Minus,
  Pencil,
  Phone,
  Plus,
  Share2,
  ShoppingCart,
  Trash2,
  Truck,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useLanguage } from '../i18n';
import { MaterialItem, ProductVariant, Shop } from '../types/opm';
import { buildShopSharePayload, shareLinkWithFallback } from '../utils/shareLinks';
import { isMaterialAvailable } from '../utils/productSearch';
import {
  VARIANT_DIMENSION_METADATA,
  findBestMatchingVariant,
  getActiveVariantDimensionOptions,
  getProductVariantsList,
  resolveEffectiveProductGallery,
  resolveEffectiveVariantPricing,
  resolveEffectiveVariantStock,
} from '../utils/productVariants';
import { preloadImageUrls } from '../utils/imageCache';
import { CachedImage } from './CachedImage';
import { MaterialArtwork } from './Illustrations';

interface ProductDetailsModalProps {
  product: MaterialItem | null;
  shop: Shop;
  isOwnShop?: boolean;
  isDirectoryOutside15Km?: boolean;
  initialQty?: number;
  onClose: () => void;
  onAddToCart: (
    product: MaterialItem,
    quantity: number,
    shop: Shop,
    variant?: ProductVariant
  ) => void;
  onBuyNow: (
    product: MaterialItem,
    quantity: number,
    shop: Shop,
    variant?: ProductVariant
  ) => void;
  onEditMaterial?: (product: MaterialItem) => void;
  onDeleteMaterial?: (product: MaterialItem) => Promise<void> | void;
}

export const ProductDetailsModal: React.FC<ProductDetailsModalProps> = ({
  product,
  shop,
  isOwnShop = false,
  isDirectoryOutside15Km = false,
  initialQty = 1,
  onClose,
  onAddToCart,
  onBuyNow,
  onEditMaterial,
  onDeleteMaterial,
}) => {
  const { language, t } = useLanguage();
  const isHi = language === 'hi';

  const variants = useMemo(() => getProductVariantsList(product), [product]);
  const dimensionOptions = useMemo(() => getActiveVariantDimensionOptions(variants), [variants]);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(() => {
    const firstAvail = variants.find((v) => v.stock > 0) || variants[0];
    return firstAvail?.id ?? null;
  });

  const selectedVariant = useMemo(() => {
    if (variants.length === 0) return null;
    return (
      variants.find((v) => v.id === selectedVariantId) ||
      variants.find((v) => v.stock > 0) ||
      variants[0] ||
      null
    );
  }, [variants, selectedVariantId]);

  const galleryItems = useMemo(
    () => resolveEffectiveProductGallery(product, selectedVariant),
    [product, selectedVariant]
  );
  const gallery = useMemo(() => galleryItems.map((g) => g.url), [galleryItems]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [zoomScale, setZoomScale] = useState(1);
  const [draftQty, setDraftQty] = useState(String(Math.max(1, initialQty)));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [sharedProductNotice, setSharedProductNotice] = useState(false);
  const touchStartXRef = useRef<number | null>(null);
  const pointerStartXRef = useRef<number | null>(null);
  const didSwipeRef = useRef(false);

  useEffect(() => {
    const defaultVar = variants.find((v) => v.stock > 0) || variants[0];
    setSelectedVariantId(defaultVar?.id ?? null);
    setActiveIndex(0);
    setLightboxOpen(false);
    setZoomScale(1);
    setDraftQty(String(Math.max(1, initialQty)));
    setConfirmDelete(false);
  }, [product?.id, initialQty, variants]);

  const safeActiveIndex = gallery.length > 0 ? Math.min(activeIndex, gallery.length - 1) : 0;

  useEffect(() => {
    if (!product || gallery.length === 0) return;
    const toPreload: string[] = [];
    if (gallery[safeActiveIndex]) toPreload.push(gallery[safeActiveIndex]);
    if (gallery.length > 1) {
      toPreload.push(gallery[(safeActiveIndex + 1) % gallery.length]);
      toPreload.push(gallery[(safeActiveIndex - 1 + gallery.length) % gallery.length]);
    }
    for (const u of gallery.slice(0, 6)) {
      if (!toPreload.includes(u)) toPreload.push(u);
    }
    void preloadImageUrls(toPreload, 3);
  }, [product, gallery, safeActiveIndex]);

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightboxOpen) {
          setLightboxOpen(false);
          setZoomScale(1);
        } else {
          onClose();
        }
      } else if (e.key === 'ArrowRight' && gallery.length > 1) {
        setZoomScale(1);
        setActiveIndex((prev) => (prev + 1) % gallery.length);
      } else if (e.key === 'ArrowLeft' && gallery.length > 1) {
        setZoomScale(1);
        setActiveIndex((prev) => (prev - 1 + gallery.length) % gallery.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, lightboxOpen, gallery.length, onClose]);

  if (!product) return null;

  const pricing = resolveEffectiveVariantPricing(product, selectedVariant);
  const availableStock = resolveEffectiveVariantStock(product, selectedVariant);
  const inStock = selectedVariant
    ? availableStock > 0
    : variants.length > 0
      ? availableStock > 0
      : isMaterialAvailable(product);
  const parsedQty = Math.max(
    1,
    Math.min(Math.max(1, Math.floor(availableStock || 1)), Math.floor(Number(draftQty) || 1))
  );
  const subtotalIncl = Math.round(parsedQty * pricing.finalPrice * 100) / 100;
  const activeImgMeta = galleryItems[safeActiveIndex] || galleryItems[0];
  const activeImgUrl = activeImgMeta?.url || '';
  const shownBrand = (product.brand || product.company || '').trim();
  const shownModel = (product.model || '').trim();
  const shownKm =
    typeof shop.roadDistanceKm === 'number'
      ? shop.roadDistanceKm
      : typeof shop.straightLineKm === 'number'
        ? shop.straightLineKm
        : shop.distanceKm;

  const applySwipeDelta = (deltaX: number) => {
    if (gallery.length <= 1 || Math.abs(deltaX) < 35) return false;
    didSwipeRef.current = true;
    setZoomScale(1);
    if (deltaX < 0) {
      setActiveIndex((prev) => (prev + 1) % gallery.length);
    } else {
      setActiveIndex((prev) => (prev - 1 + gallery.length) % gallery.length);
    }
    return true;
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    didSwipeRef.current = false;
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const startX = touchStartXRef.current;
    const endX = e.changedTouches[0]?.clientX ?? null;
    touchStartXRef.current = null;
    if (startX === null || endX === null) return;
    applySwipeDelta(endX - startX);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') return;
    didSwipeRef.current = false;
    pointerStartXRef.current = e.clientX;
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const startX = pointerStartXRef.current;
    pointerStartXRef.current = null;
    if (startX === null) return;
    applySwipeDelta(e.clientX - startX);
  };

  const handleOpenFullscreen = () => {
    if (didSwipeRef.current) {
      didSwipeRef.current = false;
      return;
    }
    if (!activeImgUrl) return;
    setZoomScale(1);
    setLightboxOpen(true);
  };

  const rawSpecRows = Array.isArray(product.specifications)
    ? product.specifications.filter((s) => s.label && s.value)
    : [];
  const specRows = [...rawSpecRows];
  const hasSpecLabel = (target: string) =>
    specRows.some((s) => s.label.trim().toLowerCase() === target.toLowerCase());
  if (product.weight?.trim() && !hasSpecLabel('Weight')) {
    specRows.push({ label: isHi ? 'वज़न' : 'Weight', value: product.weight.trim() });
  }
  if (product.packagingDetails?.trim() && !hasSpecLabel('Packaging')) {
    specRows.push({
      label: isHi ? 'पैकेजिंग' : 'Packaging',
      value: product.packagingDetails.trim(),
    });
  }
  if (product.barcode?.trim() && !hasSpecLabel('Barcode')) {
    specRows.push({
      label: isHi ? 'बारकोड' : 'Barcode',
      value: product.barcode.trim(),
    });
  }
  const featureList = Array.isArray(product.features)
    ? product.features.filter((f) => f && f.trim())
    : [];
  const safeSourceUrl = useMemo(() => {
    const raw = (product.productSourceUrl || '').trim();
    if (!raw) return '';
    try {
      const parsed = new URL(raw);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : '';
    } catch {
      return '';
    }
  }, [product.productSourceUrl]);

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={product.name}
        className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[1px] flex items-end sm:items-center justify-center sm:p-4"
        onClick={onClose}
      >
        <div
          className="bg-white w-full sm:max-w-3xl rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-4 sm:px-5 py-3 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-white">
            <div className="min-w-0 flex items-center gap-2">
              <span className="font-display font-bold text-sm text-slate-900 truncate">
                {shop.name}
              </span>
              {shop.verified && <BadgeCheck className="w-4 h-4 text-blue-600 shrink-0" />}
              {Number.isFinite(shownKm) && shownKm > 0 && (
                <span className="text-[11px] font-semibold text-emerald-700 flex items-center gap-0.5 tabular-nums shrink-0">
                  <MapPin className="w-3 h-3" />
                  {shownKm} km
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  const payload = buildShopSharePayload({ shop, product });
                  const result = await shareLinkWithFallback(payload);
                  if (result === 'shared' || result === 'copied') {
                    setSharedProductNotice(true);
                    window.setTimeout(() => setSharedProductNotice(false), 2200);
                  }
                }}
                aria-label={isHi ? 'प्रोडक्ट लिंक साझा करें' : 'Share product link'}
                className="h-9 px-3 rounded-full bg-indigo-50 hover:bg-indigo-100 text-[#2800B8] text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>
                  {sharedProductNotice
                    ? isHi
                      ? 'कॉपी हुआ!'
                      : 'Copied!'
                    : isHi
                      ? 'शेयर'
                      : 'Share'}
                </span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('common.close')}
                className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="overflow-y-auto p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Left Column: Multi-Photo Swipeable Gallery */}
            <div className="space-y-2.5">
              <div
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
                onPointerDown={handlePointerDown}
                onPointerUp={handlePointerUp}
                className="relative aspect-square rounded-2xl overflow-hidden border border-slate-200 bg-slate-50 select-none touch-pan-y"
              >
                {activeImgUrl ? (
                  <CachedImage
                    src={activeImgUrl}
                    alt={`${product.name} photo ${safeActiveIndex + 1}`}
                    priority
                    draggable={false}
                    onClick={handleOpenFullscreen}
                    className="w-full h-full object-contain bg-white cursor-zoom-in select-none"
                    fallback={<MaterialArtwork type={product.type} className="w-full h-full object-cover" />}
                  />
                ) : (
                  <MaterialArtwork type={product.type} className="w-full h-full object-cover" />
                )}

                {gallery.length > 0 && (
                  <>
                    <span className="absolute top-2.5 left-2.5 bg-slate-900/75 text-white text-[11px] font-bold px-2.5 py-0.5 rounded-md tabular-nums">
                      {safeActiveIndex + 1}/{gallery.length}
                      {activeImgMeta?.label ? ` · ${activeImgMeta.label}` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setZoomScale(1);
                        setLightboxOpen(true);
                      }}
                      aria-label="Zoom full screen"
                      className="absolute bottom-2.5 right-2.5 px-2.5 py-1.5 rounded-xl bg-slate-900/75 hover:bg-slate-900 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>{isHi ? 'ज़ूम' : 'Zoom'}</span>
                    </button>
                  </>
                )}

                {gallery.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setActiveIndex((prev) => (prev - 1 + gallery.length) % gallery.length)
                      }
                      aria-label="Previous photo"
                      className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 hover:bg-white border border-slate-200 text-slate-800 flex items-center justify-center shadow cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveIndex((prev) => (prev + 1) % gallery.length)}
                      aria-label="Next photo"
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 hover:bg-white border border-slate-200 text-slate-800 flex items-center justify-center shadow cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>

              {/* Thumbnails Strip */}
              {gallery.length > 0 && (
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {gallery.map((url, idx) => (
                    <button
                      key={`${url}-${idx}`}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      aria-label={`View photo ${idx + 1} of ${gallery.length}`}
                      className={`shrink-0 w-14 h-14 rounded-xl overflow-hidden border-2 bg-white cursor-pointer ${
                        idx === safeActiveIndex
                          ? 'border-[#2800B8] ring-2 ring-[#2800B8]/20'
                          : 'border-slate-200 opacity-75 hover:opacity-100'
                      }`}
                    >
                      <CachedImage
                        src={url}
                        alt={`Thumbnail ${idx + 1}`}
                        draggable={false}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Right Column: Product Info, Specs, GST Breakdown & Actions */}
            <div className="space-y-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#2800B8]">
                  {[product.type, product.subcategory, shownBrand, shownModel].filter(Boolean).join(' · ')}
                </div>
                <h2 className="font-display font-extrabold text-xl text-slate-900 leading-snug mt-0.5">
                  {product.name}
                </h2>
                {(selectedVariant?.label ||
                  product.color ||
                  product.material ||
                  product.size ||
                  product.weight ||
                  product.variant ||
                  product.quantityLabel) && (
                  <p className="text-xs font-semibold text-slate-600 mt-1">
                    {selectedVariant
                      ? selectedVariant.label
                      : [
                          product.color,
                          product.material,
                          product.size,
                          product.weight,
                          product.variant,
                          product.quantityLabel,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                  </p>
                )}

                {/* Dynamic Amazon/Flipkart-Style Variant Selectors */}
                {dimensionOptions.length > 0 && (
                  <div className="mt-3 space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
                    {dimensionOptions.map((dim) => {
                      const meta = VARIANT_DIMENSION_METADATA[dim.key];
                      const activeVal = selectedVariant?.[dim.key] || '';
                      return (
                        <div key={dim.key} className="space-y-1.5">
                          <div className="text-[11px] font-bold text-slate-700">
                            {isHi ? meta.labelHi : meta.label}:{' '}
                            <span className="text-[#2800B8]">{activeVal}</span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {dim.values.map((val) => {
                              const isSelected = activeVal.toLowerCase() === val.toLowerCase();
                              const matchingCandidate = findBestMatchingVariant(
                                variants,
                                {
                                  color: selectedVariant?.color,
                                  size: selectedVariant?.size,
                                  ram: selectedVariant?.ram,
                                  storage: selectedVariant?.storage,
                                  material: selectedVariant?.material,
                                  weight: selectedVariant?.weight,
                                  [dim.key]: val,
                                },
                                dim.key
                              );
                              const optionAvailable = matchingCandidate
                                ? matchingCandidate.stock > 0
                                : false;
                              return (
                                <button
                                  key={val}
                                  type="button"
                                  onClick={() => {
                                    if (!matchingCandidate) return;
                                    setSelectedVariantId(matchingCandidate.id);
                                    if (matchingCandidate.photoUrl) {
                                      setActiveIndex(0);
                                    }
                                  }}
                                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                                    isSelected
                                      ? 'border-[#2800B8] bg-[#2800B8] text-white shadow-xs'
                                      : optionAvailable
                                        ? 'border-slate-200 bg-white text-slate-800 hover:border-[#2800B8]/50'
                                        : 'border-slate-200 bg-slate-100 text-slate-400 line-through'
                                  }`}
                                >
                                  {val}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="mt-3 flex items-baseline justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-baseline gap-1.5 tabular-nums">
                      <span className="font-display font-extrabold text-2xl text-[#2800B8]">
                        ₹{pricing.finalPrice.toLocaleString('en-IN')}
                      </span>
                      <span className="text-xs font-semibold text-slate-500">/{product.unit}</span>
                      {typeof product.mrp === 'number' && product.mrp > pricing.finalPrice && (
                        <>
                          <span className="text-xs font-semibold text-slate-400 line-through">
                            ₹{product.mrp.toLocaleString('en-IN')}
                          </span>
                          <span className="text-[11px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-md">
                            {Math.round(((product.mrp - pricing.finalPrice) / product.mrp) * 100)}% OFF
                          </span>
                        </>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      {pricing.gstPercent > 0
                        ? `Incl. ${pricing.gstPercent}% GST (₹${pricing.gstAmount.toLocaleString('en-IN')})`
                        : '0% GST · Tax-Free / Nil Supply'}
                    </div>
                  </div>
                  <div className="text-right">
                    <span
                      className={`text-xs font-bold ${
                        inStock ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {inStock
                        ? t('shopDetails.stockCount', {
                            count: availableStock.toLocaleString('en-IN'),
                            unit: product.unit,
                          })
                        : t('shopDetails.outOfStockBadge')}
                    </span>
                    <div className="text-[11px] text-slate-500 flex items-center justify-end gap-1 mt-0.5">
                      <Truck className="w-3 h-3 text-[#2800B8]" />
                      <span>
                        {product.deliveryAvailable === false
                          ? isHi
                            ? 'केवल दुकान पिकअप'
                            : 'Self-Pickup Only'
                          : isHi
                            ? 'डिलीवरी उपलब्ध'
                            : 'Delivery Available'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Transparent Tax & HSN Summary */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1 tabular-nums">
                <div className="flex items-center justify-between text-slate-600">
                  <span>{isHi ? 'मूल मूल्य (GST पूर्व)' : 'Base Price (Excl. GST)'}</span>
                  <span className="font-semibold text-slate-900">
                    ₹{pricing.basePrice.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>
                    GST ({pricing.gstPercent}%)
                    {product.hsnCode ? ` · HSN ${product.hsnCode}` : ''}
                  </span>
                  <span className="font-semibold text-slate-900">
                    ₹{pricing.gstAmount.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1 border-t border-slate-200 font-extrabold text-slate-900">
                  <span>{isHi ? 'अंतिम ग्राहक मूल्य' : 'Final Customer Price'}</span>
                  <span className="text-[#2800B8]">
                    ₹{pricing.finalPrice.toLocaleString('en-IN')}/{product.unit}
                  </span>
                </div>
              </div>

              {/* Key Highlights */}
              {featureList.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wide">
                    {isHi ? 'मुख्य विशेषताएँ' : 'Highlights'}
                  </h3>
                  <ul className="space-y-1">
                    {featureList.map((feat, idx) => (
                      <li
                        key={`${feat}-${idx}`}
                        className="flex items-start gap-1.5 text-xs text-slate-700"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Category-Specific Specifications */}
              {specRows.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wide">
                    {isHi ? 'उत्पाद विवरण' : 'Specifications'}
                  </h3>
                  <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden text-xs">
                    {specRows.map((spec, idx) => (
                      <div
                        key={`${spec.label}-${idx}`}
                        className="grid grid-cols-2 gap-2 px-3 py-2 bg-white even:bg-slate-50/70"
                      >
                        <span className="text-slate-500 font-medium">{spec.label}</span>
                        <span className="text-slate-900 font-bold text-right">{spec.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Full Description */}
              {product.description && (
                <div className="space-y-1">
                  <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wide">
                    {isHi ? 'विवरण' : 'Description'}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                    {product.description}
                  </p>
                </div>
              )}

              {/* Additional Available Product Information */}
              {product.additionalInfo && (
                <div className="space-y-1">
                  <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wide">
                    {isHi ? 'अतिरिक्त उत्पाद जानकारी' : 'Additional Product Info'}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                    {product.additionalInfo}
                  </p>
                </div>
              )}

              {/* Official Company Website / Product Reference Link (HTTPS/HTTP only) */}
              {safeSourceUrl && (
                <div>
                  <a
                    href={safeSourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2800B8] hover:underline bg-indigo-50/70 border border-indigo-200 px-3 py-2 rounded-xl"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    <span>{isHi ? 'आधिकारिक प्रोडक्ट लिंक देखें' : 'Official Product Link'}</span>
                  </a>
                </div>
              )}

              {/* Owner Controls vs Customer Cart & Buy Now */}
              {isOwnShop && (onEditMaterial || onDeleteMaterial) ? (
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  {confirmDelete ? (
                    <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3 space-y-2">
                      <p className="text-xs font-bold text-rose-800">
                        {t('shopDetails.deleteConfirm', { name: product.name })}
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                          className="min-h-[40px] rounded-xl bg-white border border-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                        >
                          {t('common.cancel')}
                        </button>
                        <button
                          type="button"
                          disabled={deleting}
                          onClick={async () => {
                            if (!onDeleteMaterial) return;
                            setDeleting(true);
                            try {
                              await onDeleteMaterial(product);
                              onClose();
                            } finally {
                              setDeleting(false);
                            }
                          }}
                          className="min-h-[40px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs cursor-pointer disabled:opacity-60"
                        >
                          {deleting ? t('common.loading') : t('common.yesDelete')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5">
                      {onEditMaterial && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onEditMaterial(product);
                          }}
                          className="min-h-[44px] rounded-2xl bg-[#2800B8] hover:bg-[#1E008C] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                          <span>{t('shopDetails.editProduct')}</span>
                        </button>
                      )}
                      {onDeleteMaterial && (
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(true)}
                          className="min-h-[44px] rounded-2xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>{t('shopDetails.deleteProduct')}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : !inStock ? (
                <div className="pt-2">
                  <div className="w-full min-h-[44px] rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 font-bold text-xs sm:text-sm flex items-center justify-center">
                    {t('shopDetails.outOfStockBadge')}
                  </div>
                </div>
              ) : isDirectoryOutside15Km ? (
                <div className="pt-2">
                  <a
                    href={`tel:${shop.contact}`}
                    className="w-full min-h-[44px] rounded-2xl bg-[#2800B8] hover:bg-[#1E008C] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2"
                  >
                    <Phone className="w-4 h-4" />
                    <span>Call Shop ({shop.contact})</span>
                  </a>
                </div>
              ) : (
                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-bold text-slate-700">
                      {t('shopDetails.qtyPrompt', { unit: product.unit })}
                    </span>
                    <div className="flex items-center gap-1.5 bg-slate-100 rounded-xl p-1">
                      <button
                        type="button"
                        onClick={() => setDraftQty(String(Math.max(1, parsedQty - 1)))}
                        className="w-9 h-9 rounded-lg bg-white flex items-center justify-center cursor-pointer"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={Math.max(1, Math.floor(availableStock || 999))}
                        value={draftQty}
                        onChange={(e) => setDraftQty(e.target.value)}
                        className="w-16 text-center font-bold text-sm bg-white rounded-lg py-1.5 outline-none tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraftQty(
                            String(Math.min(Math.max(1, Math.floor(availableStock || 999)), parsedQty + 1))
                          )
                        }
                        className="w-9 h-9 rounded-lg bg-[#2800B8] text-white flex items-center justify-center cursor-pointer"
                        aria-label="Increase quantity"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-600 bg-indigo-50/70 px-3 py-2 rounded-xl tabular-nums">
                    <span>
                      {t('shopDetails.itemSubtotal', {
                        qty: parsedQty,
                        unit: product.unit,
                      })}{' '}
                      (Incl. GST)
                    </span>
                    <strong className="text-[#2800B8] text-sm">
                      ₹{subtotalIncl.toLocaleString('en-IN')}
                    </strong>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        onAddToCart(product, parsedQty, shop, selectedVariant ?? undefined);
                        onClose();
                      }}
                      className="min-h-[46px] rounded-2xl border border-[#2800B8] text-[#2800B8] hover:bg-indigo-50 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ShoppingCart className="w-4 h-4" />
                      <span>{t('shopDetails.addToCart')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onBuyNow(product, parsedQty, shop, selectedVariant ?? undefined);
                      }}
                      className="min-h-[46px] rounded-2xl bg-[#2800B8] hover:bg-[#1E008C] text-white font-bold text-xs sm:text-sm cursor-pointer shadow-sm"
                    >
                      {t('shopDetails.orderNow')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Full-Screen Zoomable Lightbox Viewer */}
      {lightboxOpen && activeImgUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Full screen product image viewer"
          className="fixed inset-0 z-[70] bg-black/95 flex flex-col justify-between p-4 select-none"
          onTouchStart={(e) => {
            if (zoomScale <= 1) handleTouchStart(e);
          }}
          onTouchEnd={(e) => {
            if (zoomScale <= 1) handleTouchEnd(e);
          }}
          onPointerDown={(e) => {
            if (zoomScale <= 1) handlePointerDown(e);
          }}
          onPointerUp={(e) => {
            if (zoomScale <= 1) handlePointerUp(e);
          }}
        >
          <div className="flex items-center justify-between text-white">
            <span className="text-xs font-bold tabular-nums">
              {product.name} · {safeActiveIndex + 1}/{gallery.length}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setZoomScale((s) => Math.max(1, Number((s - 0.5).toFixed(2))))}
                aria-label="Zoom out"
                className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs font-bold tabular-nums w-10 text-center">
                {zoomScale}x
              </span>
              <button
                type="button"
                onClick={() => setZoomScale((s) => Math.min(3, Number((s + 0.5).toFixed(2))))}
                aria-label="Zoom in"
                className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setLightboxOpen(false);
                  setZoomScale(1);
                }}
                aria-label="Close full screen viewer"
                className="w-9 h-9 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center cursor-pointer ml-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto flex relative my-2">
            <img
              src={activeImgUrl}
              alt={`${product.name} zoom view`}
              referrerPolicy="no-referrer"
              draggable={false}
              onClick={() => {
                if (didSwipeRef.current) {
                  didSwipeRef.current = false;
                  return;
                }
                setZoomScale((s) => (s > 1 ? 1 : 2));
              }}
              style={
                zoomScale > 1
                  ? {
                      width: `${Math.round(zoomScale * 100)}%`,
                      maxWidth: 'none',
                      maxHeight: 'none',
                    }
                  : undefined
              }
              className={`m-auto object-contain select-none ${
                zoomScale > 1
                  ? 'cursor-zoom-out'
                  : 'max-h-full max-w-full cursor-zoom-in'
              }`}
            />

            {gallery.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setZoomScale(1);
                    setActiveIndex((prev) => (prev - 1 + gallery.length) % gallery.length);
                  }}
                  aria-label="Previous image"
                  className="fixed left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/20 hover:bg-white/35 text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoomScale(1);
                    setActiveIndex((prev) => (prev + 1) % gallery.length);
                  }}
                  aria-label="Next image"
                  className="fixed right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/20 hover:bg-white/35 text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}
          </div>

          {gallery.length > 0 && (
            <div className="flex items-center justify-center gap-2 overflow-x-auto pb-1">
              {gallery.map((url, idx) => (
                <button
                  key={`lb-${idx}`}
                  type="button"
                  onClick={() => {
                    setZoomScale(1);
                    setActiveIndex(idx);
                  }}
                  aria-label={`View photo ${idx + 1} in full screen`}
                  className={`w-12 h-12 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer ${
                    idx === safeActiveIndex ? 'border-white' : 'border-white/30 opacity-60'
                  }`}
                >
                  <img
                    src={url}
                    alt={`Thumbnail ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    draggable={false}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
};
