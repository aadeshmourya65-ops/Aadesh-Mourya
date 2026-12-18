import React, { useMemo, useState } from 'react';
import { Check, Globe, Search, X } from 'lucide-react';
import {
  ensureLocaleLoaded,
  LanguageCode,
  SUPPORTED_LANGUAGES,
  useLanguage,
} from '../i18n';

interface LanguageSelectorViewProps {
  mode?: 'modal' | 'onboarding';
  onClose?: () => void;
  onLanguageApplied?: (code: LanguageCode) => void;
}

export const LanguageQuickToggle: React.FC<{
  variant?: 'light' | 'dark';
  onAfterChange?: (code: LanguageCode) => void;
  onOpenModal?: () => void;
}> = ({ variant = 'light', onAfterChange, onOpenModal }) => {
  const { language, languageInfo, setLanguage, t } = useLanguage();

  const toggleNext = () => {
    if (onOpenModal) {
      onOpenModal();
      return;
    }
    const next: LanguageCode = language === 'en' ? 'hi' : 'en';
    setLanguage(next);
    onAfterChange?.(next);
  };

  return (
    <button
      type="button"
      onClick={toggleNext}
      aria-label={t('lang.selectOptionLabel')}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 ${
        variant === 'dark'
          ? 'bg-white/15 hover:bg-white/25 text-white border border-white/25'
          : 'bg-[#EAF3FF] hover:bg-[#DBEAFE] text-[#1565C0] border border-[#CFE2FF]'
      }`}
    >
      <Globe className="w-3.5 h-3.5 shrink-0" />
      <span data-no-translate="true" className="max-w-[110px] truncate">
        {languageInfo.nativeName}
      </span>
    </button>
  );
};

export const LanguageSelectorView: React.FC<LanguageSelectorViewProps> = ({
  mode = 'modal',
  onClose,
  onLanguageApplied,
}) => {
  const { language, languageInfo, setLanguage, t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');

  const filteredLanguages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter(
      (opt) =>
        opt.nativeName.toLowerCase().includes(q) ||
        opt.englishName.toLowerCase().includes(q) ||
        opt.hindiName.toLowerCase().includes(q) ||
        opt.scriptName.toLowerCase().includes(q) ||
        opt.regionHint.toLowerCase().includes(q) ||
        opt.code.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const handleSelect = (code: LanguageCode) => {
    void ensureLocaleLoaded(code);
    setLanguage(code);
    onLanguageApplied?.(code);
    onClose?.();
  };

  const card = (
    <div className="bg-white rounded-3xl border border-[#CFE2FF] shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
      {/* Header */}
      <div className="bg-gradient-to-r from-[#0D47A1] via-[#1565C0] to-[#1E88E5] text-white px-5 py-4 flex items-start justify-between gap-3 shrink-0">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
            <Globe className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display font-extrabold text-base sm:text-lg leading-snug">
                {t('lang.modalTitle')}
              </h2>
              <span
                data-no-translate="true"
                className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-white/20 text-white border border-white/25"
              >
                {languageInfo.nativeName}
              </span>
            </div>
            <p className="text-xs text-blue-100 mt-0.5 leading-relaxed">
              {t('lang.modalSubtitle')}
            </p>
          </div>
        </div>
        {mode === 'modal' && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Search Bar */}
      <div className="px-4 sm:px-5 pt-3.5 pb-3 bg-[#F7FAFF] border-b border-[#DCEAFE] shrink-0">
        <div className="relative flex items-center">
          <Search className="w-4 h-4 text-[#1565C0] absolute left-3.5 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('lang.selectOptionLabel')}
            aria-label={t('lang.selectOptionLabel')}
            className="w-full pl-10 pr-9 py-2.5 rounded-2xl bg-white border border-[#CFE2FF] focus:border-[#1565C0] focus:outline-none focus:ring-2 focus:ring-[#1565C0]/15 text-sm text-[#172B4D] placeholder:text-slate-400"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label={t('common.clear')}
              className="absolute right-2.5 w-6 h-6 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Language Grid (23 Official Languages) */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-[#F7FAFF]">
        {filteredLanguages.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#CFE2FF] p-6 text-center space-y-3">
            <p className="text-sm font-semibold text-[#172B4D]">{t('common.noData')}</p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="px-4 py-2 rounded-xl bg-[#EAF3FF] hover:bg-[#DBEAFE] text-[#1565C0] text-xs font-bold cursor-pointer"
            >
              {t('common.clear')}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {filteredLanguages.map((opt) => {
              const isSelected = language === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => handleSelect(opt.code)}
                  className={`w-full text-left rounded-2xl px-3.5 py-3 border-2 transition-all flex items-center justify-between gap-2.5 cursor-pointer ${
                    isSelected
                      ? 'bg-white border-[#1565C0] shadow-md shadow-blue-900/10 ring-1 ring-[#1565C0]/20'
                      : 'bg-white border-[#CFE2FF] hover:border-[#60A5FA] hover:bg-[#FBFDFF]'
                  }`}
                >
                  <div className="min-w-0 flex-1" data-no-translate="true">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        dir={opt.rtl ? 'rtl' : 'ltr'}
                        className="font-display font-extrabold text-base text-[#172B4D] truncate"
                      >
                        {opt.nativeName}
                      </span>
                      {opt.code === 'en' && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-[#EAF3FF] text-[#1565C0] shrink-0">
                          {opt.scriptName}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5 truncate">
                      {opt.englishName} · {opt.regionHint}
                    </p>
                  </div>
                  <div
                    className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                      isSelected
                        ? 'bg-[#1565C0] border-[#1565C0] text-white'
                        : 'bg-[#F7FAFF] border-[#CFE2FF] text-transparent'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="px-4 sm:px-5 py-3.5 bg-white border-t border-[#DCEAFE] space-y-2.5 shrink-0">
        <p className="text-[11px] text-slate-500 text-center">
          {t('lang.savedProfileNote')}
        </p>
        {mode === 'modal' && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-sm transition-colors cursor-pointer"
          >
            {t('common.close')}
          </button>
        )}
      </div>
    </div>
  );

  if (mode === 'onboarding') {
    return (
      <div className="min-h-screen bg-[#F7FAFF] flex items-center justify-center p-3 sm:p-4">
        {card}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('lang.modalTitle')}
    >
      {card}
    </div>
  );
};
