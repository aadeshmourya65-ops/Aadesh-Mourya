import React, { useMemo } from 'react';
import { Calculator, CheckCircle2, Info, Sparkles } from 'lucide-react';
import {
  GST_PRODUCT_CLASSIFICATIONS,
  GST_SLABS,
  calculateProductGstPricing,
  inferGstTaxStatus,
  suggestGstClassification,
} from '../utils/gstCalculator';
import { useLanguage } from '../i18n';

interface ProductGstCalculatorCardProps {
  enteredPrice: string;
  onEnteredPriceChange: (value: string) => void;
  gstPercent: string;
  onGstPercentChange: (value: string) => void;
  gstInclusive: boolean;
  onGstInclusiveChange: (inclusive: boolean) => void;
  gstClassification: string;
  onGstClassificationChange: (value: string) => void;
  hsnCode: string;
  onHsnCodeChange: (value: string) => void;
  onGstManualSelect?: () => void;
  productName?: string;
  category?: string;
  brand?: string;
  priceInputRef?: React.RefObject<HTMLInputElement | null>;
  priceLabel?: string;
  priceBadge?: string;
  pricePlaceholder?: string;
  extraFieldsSlot?: React.ReactNode;
}

export const ProductGstCalculatorCard: React.FC<ProductGstCalculatorCardProps> = ({
  enteredPrice,
  onEnteredPriceChange,
  gstPercent,
  onGstPercentChange,
  gstInclusive,
  onGstInclusiveChange,
  gstClassification,
  onGstClassificationChange,
  hsnCode,
  onHsnCodeChange,
  onGstManualSelect,
  productName,
  category,
  brand,
  priceInputRef,
  priceLabel,
  priceBadge,
  pricePlaceholder,
  extraFieldsSlot,
}) => {
  const { language } = useLanguage();
  const isHi = language === 'hi';

  const parsedPrice = Number(enteredPrice);
  const validEntered = Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : 0;
  const parsedGst = Number(gstPercent);
  const safeGst = Number.isFinite(parsedGst) ? Math.min(28, Math.max(0, parsedGst)) : 0;

  const taxStatus = useMemo(
    () => inferGstTaxStatus(safeGst, gstClassification),
    [safeGst, gstClassification]
  );

  const livePricing = useMemo(
    () =>
      calculateProductGstPricing({
        enteredPrice: validEntered,
        gstPercent: safeGst,
        gstInclusive,
        taxStatus,
      }),
    [validEntered, safeGst, gstInclusive, taxStatus]
  );

  const suggestedClass = useMemo(
    () =>
      suggestGstClassification({
        name: productName,
        category,
        brand,
        price: validEntered,
      }),
    [productName, category, brand, validEntered]
  );

  const applyClassification = (cls: (typeof GST_PRODUCT_CLASSIFICATIONS)[number]) => {
    onGstPercentChange(String(cls.gstPercent));
    onGstClassificationChange(cls.label.slice(0, 100));
    onHsnCodeChange(cls.hsnCode.slice(0, 16));
    onGstManualSelect?.();
  };

  const handleModeToggle = (nextInclusive: boolean) => {
    if (nextInclusive === gstInclusive) return;
    // Keep the underlying entered figure sensible without double-adding GST:
    // If switching Exclusive -> Inclusive and a price is already entered, convert entered base price to final GST-inclusive price OR keep exact numeric if user intends to reclassify.
    //Wait: Converting basePrice <-> finalPrice automatically preserves the exact same product pricing and prevents accidental double GST!
    if (validEntered > 0) {
      if (nextInclusive) {
        onEnteredPriceChange(String(livePricing.finalPrice));
      } else {
        onEnteredPriceChange(String(livePricing.basePrice));
      }
    }
    onGstInclusiveChange(nextInclusive);
  };

  return (
    <div className="rounded-2xl border-2 border-[#1565C0]/30 bg-[#EAF3FF]/55 p-3.5 space-y-3">
      {/* Header + Tax Mode Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Calculator className="w-4 h-4 text-[#1565C0] shrink-0" />
          <span className="text-xs font-extrabold text-[#1565C0]">
            {priceLabel ||
              (gstInclusive
                ? isHi
                  ? 'अंतिम विक्रय मूल्य (GST सहित) *'
                  : 'Selling Price (GST-Inclusive) *'
                : isHi
                  ? 'मूल कीमत (GST से पहले / Base Price) *'
                  : 'Base Price (Excluding GST) *')}
          </span>
        </div>
        {priceBadge && (
          <span className="text-[10px] font-bold text-[#0D47A1] bg-white border border-[#CFE2FF] px-2 py-0.5 rounded-md">
            {priceBadge}
          </span>
        )}
      </div>

      {/* Pricing Mode Toggle: Tax-Exclusive vs Tax-Inclusive */}
      <div className="grid grid-cols-2 gap-2 bg-white/80 p-1 rounded-xl border border-[#CFE2FF]">
        <button
          type="button"
          onClick={() => handleModeToggle(false)}
          className={`px-2.5 py-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer text-center ${
            !gstInclusive
              ? 'bg-[#1565C0] text-white shadow-xs'
              : 'text-slate-700 hover:bg-[#EAF3FF]'
          }`}
        >
          {isHi ? 'मूल कीमत + GST जोड़ें (Exclusive)' : 'Base Price + Add GST (Exclusive)'}
        </button>
        <button
          type="button"
          onClick={() => handleModeToggle(true)}
          className={`px-2.5 py-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer text-center ${
            gstInclusive
              ? 'bg-[#1565C0] text-white shadow-xs'
              : 'text-slate-700 hover:bg-[#EAF3FF]'
          }`}
        >
          {isHi ? 'GST पहले से शामिल (Inclusive)' : 'Price Already Includes GST (Inclusive)'}
        </button>
      </div>

      {/* Price Input + Extra Slot (Unit / Stock) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        <div className={extraFieldsSlot ? 'col-span-2 sm:col-span-1' : 'col-span-2 sm:col-span-3'}>
          <div className="flex items-center rounded-xl border-2 border-[#1565C0]/55 bg-white px-3 focus-within:border-[#1565C0]">
            <span className="text-sm font-extrabold text-[#1565C0] mr-1.5">₹</span>
            <input
              ref={priceInputRef}
              type="number"
              min={0.01}
              step="any"
              required
              value={enteredPrice}
              onChange={(e) => onEnteredPriceChange(e.target.value)}
              placeholder={
                pricePlaceholder ||
                (gstInclusive
                  ? isHi
                    ? 'GST सहित मूल्य (जैसे 354)'
                    : 'GST-incl. price (e.g. 354)'
                  : isHi
                    ? 'मूल कीमत ₹ (जैसे 300)'
                    : 'Base price ₹ (e.g. 300)')
              }
              className="w-full py-2.5 bg-transparent text-sm font-extrabold text-slate-900 outline-none tabular-nums"
            />
          </div>
        </div>
        {extraFieldsSlot}
      </div>

      {/* GST Slab Buttons: 0%, 5%, 12%, 18%, 28% */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="text-xs font-bold text-slate-800">
            {isHi ? 'लागू GST दर चुनें (Slabs):' : 'Select Applicable GST Rate:'}
          </span>
          {suggestedClass && (
            <button
              type="button"
              onClick={() => applyClassification(suggestedClass)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-blue-50 border border-[#CFE2FF] text-[#1565C0] text-[10px] font-bold cursor-pointer"
            >
              <Sparkles className="w-3 h-3 shrink-0" />
              <span>
                {isHi
                  ? `सुझाव: ${suggestedClass.gstPercent}% (HSN ${suggestedClass.hsnCode})`
                  : `Suggested: ${suggestedClass.gstPercent}% (HSN ${suggestedClass.hsnCode})`}
              </span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-5 gap-1.5">
          {GST_SLABS.map((slab) => {
            const active = safeGst === slab;
            return (
              <button
                key={slab}
                type="button"
                onClick={() => {
                  onGstPercentChange(String(slab));
                  onGstManualSelect?.();
                }}
                className={`py-2 rounded-xl text-xs font-extrabold tabular-nums border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1565C0] border-[#1565C0] text-white shadow-xs'
                    : 'bg-white border-[#CFE2FF] text-[#172B4D] hover:bg-blue-50'
                }`}
              >
                {slab}%
              </button>
            );
          })}
        </div>

        {safeGst === 0 && (
          <div className="pt-1 flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold text-slate-600">
              {isHi ? '0% श्रेणी:' : '0% Supply Type:'}
            </span>
            {(
              [
                { id: 'exempt', en: 'Exempt', hi: 'कर-मुक्त (Exempt)', cls: 'Exempt · Agricultural / Educational / Fresh Produce' },
                { id: 'nil-rated', en: 'Nil-Rated', hi: 'शून्य-दर (Nil-Rated)', cls: 'Nil-Rated · Unbranded Staples & Loose Grains' },
                { id: 'zero-rated', en: 'Zero-Rated', hi: 'जीरो-रेटेड (Zero-Rated)', cls: 'Zero-Rated · SEZ / Export Supply' },
                { id: 'non-gst', en: 'Non-GST', hi: 'गैर-GST (Non-GST)', cls: 'Non-GST · Outside GST Act Levy' },
              ] as const
            ).map((opt) => {
              const isSelected = taxStatus === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onGstPercentChange('0');
                    onGstClassificationChange(opt.cls);
                    onGstManualSelect?.();
                  }}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[#0D47A1] border-[#0D47A1] text-white'
                      : 'bg-white border-[#CFE2FF] text-[#0D47A1] hover:bg-blue-50'
                  }`}
                >
                  {isHi ? opt.hi : opt.en}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Product GST Classification & HSN Code */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <label className="block sm:col-span-2">
          <span className="text-[11px] font-bold text-slate-700">
            {isHi ? 'GST श्रेणी / वर्गीकरण' : 'GST Product Classification'}
          </span>
          <input
            type="text"
            list="opm-gst-classifications"
            maxLength={100}
            value={gstClassification}
            onChange={(e) => {
              const val = e.target.value;
              onGstClassificationChange(val);
              const matched = GST_PRODUCT_CLASSIFICATIONS.find(
                (c) => c.label.toLowerCase() === val.trim().toLowerCase()
              );
              if (matched) {
                applyClassification(matched);
              }
            }}
            placeholder={
              isHi
                ? 'उत्पाद श्रेणी चुनें या लिखें (वैकल्पिक)'
                : 'Select or enter GST category (optional)'
            }
            className="mt-1 w-full px-3 py-2 rounded-xl border border-[#CFE2FF] bg-white text-xs font-semibold text-slate-900 outline-none focus:border-[#1565C0]"
          />
          <datalist id="opm-gst-classifications">
            {GST_PRODUCT_CLASSIFICATIONS.map((cls) => (
              <option key={cls.id} value={cls.label}>
                {`${cls.gstPercent}% GST · HSN ${cls.hsnCode}`}
              </option>
            ))}
          </datalist>
        </label>

        <label className="block">
          <span className="text-[11px] font-bold text-slate-700">
            {isHi ? 'HSN कोड' : 'HSN Code'}
          </span>
          <input
            type="text"
            maxLength={16}
            value={hsnCode}
            onChange={(e) => onHsnCodeChange(e.target.value.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 16))}
            placeholder="e.g. 2523"
            className="mt-1 w-full px-3 py-2 rounded-xl border border-[#CFE2FF] bg-white text-xs font-mono-num font-bold text-slate-900 outline-none focus:border-[#1565C0]"
          />
        </label>
      </div>

      {/* Live Automatic GST Breakdown Display */}
      {validEntered > 0 ? (
        <div className="rounded-2xl bg-white border border-[#CFE2FF] p-3 space-y-2 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
            <span className="font-extrabold text-[#1565C0] flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>
                {isHi ? 'स्वचालित GST मूल्य विवरण' : 'Automatic GST Price Breakdown'}
              </span>
            </span>
            <span className="font-bold text-slate-500">
              {gstInclusive
                ? isHi
                  ? 'GST सहित मोड (दुबारा नहीं जुड़ेगा)'
                  : 'GST-Inclusive (no double GST)'
                : isHi
                  ? 'मूल कीमत + स्वचालित GST'
                  : 'Base Price + Auto GST'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="rounded-xl bg-slate-50 border border-slate-100 px-2.5 py-2">
              <div className="text-[10px] font-semibold text-slate-500">
                {isHi ? 'मूल कीमत (Base)' : 'Original Base Price'}
              </div>
              <div className="font-bold text-slate-900 tabular-nums mt-0.5">
                ₹{livePricing.basePrice.toLocaleString('en-IN')}
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-100 px-2.5 py-2">
              <div className="text-[10px] font-semibold text-slate-500">
                {isHi ? 'GST दर (%)' : 'GST Rate'}
              </div>
              <div className="font-bold text-slate-900 tabular-nums mt-0.5 flex flex-wrap items-center gap-1">
                <span>{livePricing.gstPercent}%</span>
                {livePricing.gstPercent === 0 && (
                  <span className="text-[9px] uppercase font-extrabold text-[#1565C0] bg-[#EAF3FF] px-1.5 py-0.5 rounded">
                    {livePricing.taxStatus}
                  </span>
                )}
                {hsnCode.trim() && (
                  <span className="text-[9px] font-mono-num text-slate-600">
                    HSN {hsnCode.trim()}
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-100 px-2.5 py-2">
              <div className="text-[10px] font-semibold text-slate-500">
                {isHi ? 'GST राशि' : 'GST Amount'}
              </div>
              <div className="font-bold text-slate-900 tabular-nums mt-0.5">
                ₹{livePricing.gstAmount.toLocaleString('en-IN')}
              </div>
            </div>

            <div className="rounded-xl bg-[#EAF3FF] border border-[#BFDBFE] px-2.5 py-2">
              <div className="text-[10px] font-bold text-[#0D47A1]">
                {isHi ? 'अंतिम मूल्य (GST सहित)' : 'Final Price (Incl. GST)'}
              </div>
              <div className="font-display font-extrabold text-sm text-[#1565C0] tabular-nums mt-0.5">
                ₹{livePricing.finalPrice.toLocaleString('en-IN')}
              </div>
            </div>
          </div>

          {livePricing.gstPercent > 0 && (
            <div className="text-[10px] text-slate-600 bg-slate-50 rounded-xl px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-1 tabular-nums">
              <span>
                <strong>{isHi ? 'अंतर-राज्यीय नहीं (Intra-State):' : 'Intra-State:'}</strong>{' '}
                CGST ({livePricing.cgstPercent}%) ₹{livePricing.cgstAmount.toLocaleString('en-IN')} +
                SGST ({livePricing.sgstPercent}%) ₹{livePricing.sgstAmount.toLocaleString('en-IN')}
              </span>
              <span>
                <strong>{isHi ? 'अंतर-राज्यीय (Inter-State):' : 'Inter-State:'}</strong>{' '}
                IGST ({livePricing.igstPercent}%) ₹{livePricing.igstAmount.toLocaleString('en-IN')}
              </span>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl bg-white/80 border border-[#CFE2FF] px-3 py-2 text-[11px] text-slate-600 flex items-start gap-1.5">
          <Info className="w-3.5 h-3.5 text-[#1565C0] shrink-0 mt-0.5" />
          <span>
            {isHi
              ? 'उदाहरण: यदि आप ₹100 (या ₹300) दर्ज करके 18% GST चुनते हैं, तो सिस्टम स्वतः GST जोड़कर ₹118 (या ₹354) अंतिम मूल्य दिखाएगा।'
              : 'Example: Enter ₹100 and select 18% GST → Base ₹100 + GST ₹18 = Final ₹118 (or ₹300 + 18% = ₹354).'}
          </span>
        </div>
      )}
    </div>
  );
};
