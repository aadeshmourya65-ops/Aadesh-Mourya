import React, { useMemo, useState } from 'react';
import { Check, Plus, Search, Store, X } from 'lucide-react';
import {
  SHOP_CATEGORIES,
  findCategoryDefinition,
  searchShopCategories,
} from '../utils/shopCategories';
import { getLocalizedCategoryLabel, useLanguage } from '../i18n';

interface ShopCategorySelectorProps {
  selectedCategory: string;
  onSelectCategory: (category: string) => Promise<void> | void;
  saving?: boolean;
  compact?: boolean;
  title?: string;
}

export const ShopCategorySelector: React.FC<ShopCategorySelectorProps> = ({
  selectedCategory,
  onSelectCategory,
  saving = false,
  compact = false,
  title,
}) => {
  const { language, t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const [customMode, setCustomMode] = useState(false);
  const [customDraft, setCustomDraft] = useState('');
  const [customError, setCustomError] = useState('');

  const { matches, hasExactMatch } = useMemo(
    () => searchShopCategories(searchQuery),
    [searchQuery]
  );

  const selectedDef = useMemo(
    () => findCategoryDefinition(selectedCategory),
    [selectedCategory]
  );

  const selectedLabel = selectedDef
    ? getLocalizedCategoryLabel(selectedDef, language).primary
    : selectedCategory;

  const handleChoose = async (value: string) => {
    setCustomError('');
    await onSelectCategory(value);
  };

  const handleAddCustom = async () => {
    const clean = (customDraft.trim() || searchQuery.trim()).slice(0, 90);
    if (clean.length < 2) {
      setCustomError(t('cat.customError'));
      return;
    }
    setCustomError('');
    setCustomMode(false);
    setCustomDraft('');
    setSearchQuery('');
    await handleChoose(clean);
  };

  return (
    <div className="space-y-3">
      {/* Main Question Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-display font-extrabold text-base sm:text-lg text-slate-900 leading-snug">
            {title ?? t('cat.question')}
          </h3>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
            {t('cat.subQuestion')}
          </p>
        </div>
        {selectedCategory && (
          <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#EAF3FF] border border-[#CFE2FF] text-[#1565C0] text-[11px] font-bold max-w-[170px] truncate">
            <span>{selectedDef?.emoji || '🏪'}</span>
            <span className="truncate">{selectedLabel}</span>
          </span>
        )}
      </div>

      {/* Large Smart Search Box */}
      <div className="relative">
        <Search className="w-5 h-5 text-[#1565C0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setCustomError('');
          }}
          placeholder={t('cat.searchPlaceholder')}
          className="w-full pl-11 pr-10 py-3.5 rounded-2xl border-2 border-[#CFE2FF] focus:border-[#1565C0] bg-white text-sm font-semibold text-slate-900 placeholder:text-slate-400 outline-none shadow-xs"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label={t('common.search')}
            className="w-8 h-8 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Matching Categories Grid */}
      {matches.length > 0 ? (
        <div
          className={`grid gap-2 ${
            compact ? 'grid-cols-2 sm:grid-cols-3 max-h-64 overflow-y-auto pr-1' : 'grid-cols-2 sm:grid-cols-3'
          }`}
        >
          {matches.map((cat) => {
            const isSelected =
              selectedCategory.trim().toLowerCase() === cat.displayValue.toLowerCase() ||
              selectedCategory.trim().toLowerCase() === cat.nameEn.toLowerCase();
            const labels = getLocalizedCategoryLabel(cat, language);

            return (
              <button
                key={cat.id}
                type="button"
                disabled={saving}
                onClick={() => void handleChoose(cat.displayValue)}
                className={`text-left p-2.5 sm:p-3 rounded-2xl border transition-all flex items-start gap-2.5 cursor-pointer disabled:opacity-60 ${
                  isSelected
                    ? 'bg-[#1565C0] border-[#1565C0] text-white shadow-sm'
                    : 'bg-slate-50/80 hover:bg-[#EAF3FF] border-slate-200 hover:border-[#CFE2FF] text-slate-900'
                }`}
              >
                <span
                  className={`w-9 h-9 rounded-xl flex items-center justify-center text-lg shrink-0 ${
                    isSelected ? 'bg-white/15' : 'bg-white border border-slate-200'
                  }`}
                >
                  {cat.emoji}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-xs leading-tight truncate flex items-center justify-between gap-1">
                    <span className="truncate">{labels.primary}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </div>
                  {labels.secondary && (
                    <div
                      className={`text-[10px] mt-0.5 truncate ${
                        isSelected ? 'text-blue-100' : 'text-slate-500'
                      }`}
                    >
                      {labels.secondary}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-center space-y-2">
          <Store className="w-6 h-6 text-amber-700 mx-auto" />
          <p className="text-xs font-bold text-amber-950">
            {t('cat.noMatch', { query: searchQuery })}
          </p>
          <p className="text-[11px] text-amber-800">
            {t('cat.noMatchSub')}
          </p>
        </div>
      )}

      {/* Custom Category Creation Prompt */}
      <div className="pt-1 space-y-2">
        {!customMode ? (
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              if (searchQuery.trim() && !hasExactMatch) {
                setCustomDraft(searchQuery.trim());
              }
              setCustomMode(true);
            }}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl border-2 border-dashed border-[#CFE2FF] bg-[#EAF3FF]/60 hover:bg-[#EAF3FF] text-[#1565C0] font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>
              {searchQuery.trim() && !hasExactMatch
                ? t('cat.addCustomNamed', { name: searchQuery.trim() })
                : t('cat.addCustomBtn')}
            </span>
          </button>
        ) : (
          <div className="rounded-2xl border border-[#CFE2FF] bg-[#EAF3FF]/60 p-3.5 space-y-2.5">
            <label className="block">
              <span className="text-xs font-bold text-slate-800">
                {t('cat.customLabel')}
              </span>
              <input
                type="text"
                value={customDraft}
                onChange={(e) => {
                  setCustomDraft(e.target.value);
                  setCustomError('');
                }}
                placeholder={t('cat.customPlaceholder')}
                className="mt-1.5 w-full px-3 py-2.5 rounded-xl border border-[#CFE2FF] bg-white text-sm font-semibold text-slate-900 outline-none focus:border-[#1565C0]"
              />
            </label>
            {customError && (
              <p className="text-[11px] font-bold text-rose-700">{customError}</p>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleAddCustom()}
                className="flex-1 min-h-[40px] rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {saving ? t('cat.saving') : t('cat.saveCustomBtn')}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setCustomMode(false);
                  setCustomError('');
                }}
                className="px-4 min-h-[40px] rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                {t('common.cancel')}
              </button>
            </div>
          </div>
        )}

        {searchQuery && matches.length > 0 && matches.length < SHOP_CATEGORIES.length && (
          <p className="text-[11px] text-slate-500 text-center">
            {t('cat.matchesCount', { count: matches.length })}
          </p>
        )}
      </div>
    </div>
  );
};
