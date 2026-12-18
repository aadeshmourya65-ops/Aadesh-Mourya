import React from 'react';
import {
  Camera,
  Layers,
  Plus,
  Trash2,
} from 'lucide-react';
import { useLanguage } from '../i18n';
import type { ProductVariant } from '../types/opm';
import { calculateProductGstPricing } from '../utils/gstCalculator';
import {
  VARIANT_DIMENSION_METADATA,
  buildVariantLabel,
  getCategoryVariantDimensions,
  recalculateVariantPricing,
} from '../utils/productVariants';
import type { VariantDimensionKey } from '../utils/universalProductCategory';

export interface DraftProductVariant extends ProductVariant {
  enteredPrice: string;
  pendingFile?: File;
  previewUrl?: string;
}

interface GalleryOption {
  id: string;
  url: string;
  label: string;
}

interface ProductVariantsEditorProps {
  category: string;
  defaultPrice: string;
  gstPercent: number;
  gstInclusive: boolean;
  approvedGalleryOptions: GalleryOption[];
  variants: DraftProductVariant[];
  onChange: (next: DraftProductVariant[]) => void;
}

export const ProductVariantsEditor: React.FC<ProductVariantsEditorProps> = ({
  category,
  defaultPrice,
  gstPercent,
  gstInclusive,
  approvedGalleryOptions,
  variants,
  onChange,
}) => {
  const { language } = useLanguage();
  const isHi = language === 'hi';
  const recommendedDims = getCategoryVariantDimensions(category);

  const createBlankVariant = (patch?: Partial<DraftProductVariant>): DraftProductVariant => {
    const seedEntered = patch?.enteredPrice ?? (Number(defaultPrice) > 0 ? defaultPrice : '');
    const calc = recalculateVariantPricing({
      variant: {
        id: `var-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
        label: 'Standard',
        saleRate: Math.max(0, Number(seedEntered) || 0),
        stock: patch?.stock ?? 10,
        ...patch,
      },
      gstPercent,
      gstInclusive,
    });
    return {
      ...calc,
      enteredPrice: seedEntered,
      pendingFile: patch?.pendingFile,
      previewUrl: patch?.previewUrl || patch?.photoUrl,
    };
  };

  const handleAddVariant = () => {
    if (variants.length >= 24) return;
    onChange([...variants, createBlankVariant()]);
  };

  const handleQuickMatrixPresets = () => {
    const dims = recommendedDims;
    const seedPrice = Number(defaultPrice) > 0 ? defaultPrice : '499';
    let presets: Array<Partial<DraftProductVariant>> = [];

    if (dims.includes('ram') && dims.includes('storage')) {
      presets = [
        { ram: '8 GB', storage: '128 GB', color: 'Black', stock: 10 },
        { ram: '8 GB', storage: '256 GB', color: 'Blue', stock: 8 },
        { ram: '12 GB', storage: '256 GB', color: 'Silver', stock: 5 },
      ];
    } else if (dims.includes('size') && category.toLowerCase().includes('footwear')) {
      presets = [
        { size: 'UK 7', color: 'Black', stock: 8 },
        { size: 'UK 8', color: 'Black', stock: 12 },
        { size: 'UK 9', color: 'Black', stock: 10 },
        { size: 'UK 10', color: 'Black', stock: 6 },
      ];
    } else if (dims.includes('size')) {
      presets = [
        { size: 'S', stock: 10 },
        { size: 'M', stock: 15 },
        { size: 'L', stock: 15 },
        { size: 'XL', stock: 10 },
      ];
    } else if (dims.includes('weight')) {
      presets = [
        { weight: '500 g', stock: 25 },
        { weight: '1 Kg', stock: 30 },
        { weight: '5 Kg', stock: 15 },
      ];
    } else {
      presets = [
        { color: 'Standard', stock: 15 },
        { color: 'Premium', stock: 10 },
      ];
    }

    const existingLabels = new Set(variants.map((v) => v.label.toLowerCase()));
    const additions = presets
      .map((p) => createBlankVariant({ ...p, enteredPrice: seedPrice }))
      .filter((v) => !existingLabels.has(v.label.toLowerCase()));

    onChange([...variants, ...additions].slice(0, 24));
  };

  const updateVariantAt = (idx: number, patch: Partial<DraftProductVariant>) => {
    onChange(
      variants.map((v, i) => {
        if (i !== idx) return v;
        const merged: DraftProductVariant = { ...v, ...patch };
        const enteredNum = Math.max(0, Number(merged.enteredPrice) || 0);
        const calc = recalculateVariantPricing({
          variant: {
            ...merged,
            saleRate: enteredNum,
          },
          gstPercent,
          gstInclusive,
        });
        return {
          ...merged,
          ...calc,
          label: buildVariantLabel({
            color: merged.color,
            size: merged.size,
            ram: merged.ram,
            storage: merged.storage,
            material: merged.material,
            weight: merged.weight,
            fallbackLabel: merged.label,
          }),
        };
      })
    );
  };

  const handleRemoveVariant = (idx: number) => {
    const target = variants[idx];
    if (target?.previewUrl?.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(target.previewUrl);
      } catch {
        // ignore
      }
    }
    onChange(variants.filter((_, i) => i !== idx));
  };

  const renderDimensionFields = (v: DraftProductVariant, idx: number) => {
    const activeKeys: VariantDimensionKey[] = Array.from(
      new Set<VariantDimensionKey>([
        ...recommendedDims,
        ...(v.color ? (['color'] as const) : []),
        ...(v.size ? (['size'] as const) : []),
        ...(v.ram ? (['ram'] as const) : []),
        ...(v.storage ? (['storage'] as const) : []),
        ...(v.material ? (['material'] as const) : []),
        ...(v.weight ? (['weight'] as const) : []),
      ])
    ).slice(0, 4);

    return (
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {activeKeys.map((dimKey) => {
          const meta = VARIANT_DIMENSION_METADATA[dimKey];
          return (
            <label key={dimKey} className="block">
              <span className="text-[10px] font-bold text-slate-600">
                {isHi ? meta.labelHi : meta.label}
              </span>
              <input
                type="text"
                value={v[dimKey] || ''}
                onChange={(e) => updateVariantAt(idx, { [dimKey]: e.target.value })}
                placeholder={meta.placeholder}
                className="mt-0.5 w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900 outline-none focus:border-[#1565C0]"
              />
            </label>
          );
        })}
      </div>
    );
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/75 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-start gap-2">
          <div className="w-8 h-8 rounded-xl bg-[#EAF3FF] text-[#1565C0] flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-extrabold text-slate-900">
              {isHi
                ? `प्रोडक्ट वैरिएंट्स (रंग, साइज, RAM/स्टोरेज, वज़न)`
                : `Product Variants (${recommendedDims.map((d) => VARIANT_DIMENSION_METADATA[d].label).join(', ')})`}
            </h3>
            <p className="text-[11px] text-slate-500">
              {isHi
                ? 'हर वैरिएंट के लिए अलग कीमत, स्टॉक और अलग फ़ोटो सेट करें (वैकल्पिक — सिंगल प्रोडक्ट के लिए खाली छोड़ें)।'
                : 'Set different price, stock & photo per variant (optional — leave empty for single-price products).'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleQuickMatrixPresets}
            disabled={variants.length >= 24}
            className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-[#EAF3FF] border border-[#CFE2FF] text-[#1565C0] text-[11px] font-bold cursor-pointer disabled:opacity-50"
          >
            {isHi ? '+ त्वरित प्रीसेट' : '+ Quick Presets'}
          </button>
          <button
            type="button"
            onClick={handleAddVariant}
            disabled={variants.length >= 24}
            className="px-2.5 py-1.5 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isHi ? 'वैरिएंट जोड़ें' : 'Add Variant'}</span>
          </button>
        </div>
      </div>

      {variants.length > 0 && (
        <div className="space-y-2.5">
          {variants.map((v, idx) => {
            const livePricing = calculateProductGstPricing({
              enteredPrice: Math.max(0, Number(v.enteredPrice) || 0),
              gstPercent,
              gstInclusive,
            });
            const thumbPreview = v.previewUrl || v.photoUrl;
            return (
              <div
                key={v.id}
                className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2.5 shadow-2xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-md bg-[#EAF3FF] text-[#1565C0] shrink-0">
                      #{idx + 1}
                    </span>
                    <span className="text-xs font-bold text-slate-900 truncate">
                      {v.label || `Variant #${idx + 1}`}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveVariant(idx)}
                    aria-label={`Remove variant ${idx + 1}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {renderDimensionFields(v, idx)}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
                  <label className="block">
                    <span className="text-[10px] font-bold text-slate-600">
                      {isHi
                        ? `कीमत (₹ ${gstInclusive ? 'GST सहित' : '+ GST'})`
                        : `Price (₹ ${gstInclusive ? 'Incl. GST' : 'Excl. GST'})`}
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={v.enteredPrice}
                      onChange={(e) => updateVariantAt(idx, { enteredPrice: e.target.value })}
                      placeholder={defaultPrice || '499'}
                      className="mt-0.5 w-full px-2.5 py-1.5 rounded-xl border border-[#CFE2FF] bg-[#EAF3FF]/35 text-xs font-bold text-slate-900 outline-none tabular-nums focus:border-[#1565C0] focus:bg-white"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[10px] font-bold text-slate-600">
                      {isHi ? 'स्टॉक (मात्रा)' : 'Stock Qty'}
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={v.stock}
                      onChange={(e) =>
                        updateVariantAt(idx, {
                          stock: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                        })
                      }
                      className="mt-0.5 w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-900 outline-none tabular-nums focus:border-[#1565C0]"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[10px] font-bold text-slate-600">SKU ({isHi ? 'वैकल्पिक' : 'Opt'})</span>
                    <input
                      type="text"
                      value={v.sku || ''}
                      onChange={(e) => updateVariantAt(idx, { sku: e.target.value })}
                      placeholder="SKU-01"
                      className="mt-0.5 w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900 outline-none focus:border-[#1565C0]"
                    />
                  </label>

                  <div className="flex items-center gap-1.5">
                    {thumbPreview && (
                      <img
                        src={thumbPreview}
                        alt={v.label}
                        className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0"
                      />
                    )}
                    {approvedGalleryOptions.length > 0 && (
                      <select
                        value={v.pendingFile ? '__custom__' : v.photoUrl || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (!val || val === '__custom__') {
                            updateVariantAt(idx, {
                              photoUrl: undefined,
                              previewUrl: undefined,
                              pendingFile: undefined,
                            });
                          } else {
                            updateVariantAt(idx, {
                              photoUrl: val,
                              previewUrl: val,
                              pendingFile: undefined,
                            });
                          }
                        }}
                        className="flex-1 min-w-0 px-2 py-1.5 rounded-xl border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 outline-none"
                      >
                        <option value="">{isHi ? 'मुख्य फ़ोटो' : 'Default Photo'}</option>
                        {approvedGalleryOptions.map((opt, oIdx) => (
                          <option key={opt.id} value={opt.url}>
                            #{oIdx + 1} · {opt.label.slice(0, 18)}
                          </option>
                        ))}
                        {v.pendingFile && (
                          <option value="__custom__">{isHi ? 'अपनी अपलोड फ़ोटो' : 'Uploaded Photo'}</option>
                        )}
                      </select>
                    )}
                    <label
                      title={isHi ? 'इस वैरिएंट के लिए अलग फ़ोटो चुनें' : 'Upload variant photo'}
                      className="p-1.5 rounded-xl bg-slate-100 hover:bg-[#EAF3FF] text-[#1565C0] cursor-pointer shrink-0"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const objUrl = URL.createObjectURL(f);
                          updateVariantAt(idx, {
                            pendingFile: f,
                            previewUrl: objUrl,
                            photoUrl: undefined,
                          });
                          e.currentTarget.value = '';
                        }}
                      />
                    </label>
                  </div>
                </div>

                <div className="text-[10px] font-semibold text-slate-500 flex items-center justify-between pt-1 border-t border-slate-100 tabular-nums">
                  <span>
                    {isHi ? 'अंतिम ग्राहक मूल्य:' : 'Final Customer Price:'}{' '}
                    <strong className="text-[#1565C0]">
                      ₹{livePricing.finalPrice.toLocaleString('en-IN')}
                    </strong>
                    {gstPercent > 0 ? ` (Incl. ${gstPercent}% GST)` : ''}
                  </span>
                  <span>
                    {isHi ? 'स्टॉक:' : 'Stock:'} {v.stock}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
