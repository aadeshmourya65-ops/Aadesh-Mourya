import React, { useEffect, useRef, useState } from 'react';
import { Loader2, MapPin, Search, X } from 'lucide-react';
import {
  AddressSuggestion,
  autocompleteAddressViaServer,
  getCachedAutocomplete,
  isValidLatLng,
  resolvePlaceDetailsViaServer,
} from '../utils/geoAndPricing';
import { useLanguage } from '../i18n';

interface PanIndiaAddressSearchProps {
  placeholder?: string;
  initialValue?: string;
  onSelectSuggestion: (suggestion: AddressSuggestion) => void;
  onQueryChange?: (val: string) => void;
  onSearchSubmit?: (rawQuery: string) => void;
  searchBusy?: boolean;
  className?: string;
}

function createPlacesSessionToken(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fallback below
  }
  return `opm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export const PanIndiaAddressSearch: React.FC<PanIndiaAddressSearchProps> = ({
  placeholder,
  initialValue = '',
  onSelectSuggestion,
  onQueryChange,
  onSearchSubmit,
  searchBusy = false,
  className = '',
}) => {
  const { t } = useLanguage();
  const [query, setQuery] = useState(initialValue);
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState('');

  const reqSeqRef = useRef(0);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const sessionTokenRef = useRef<string>('');

  useEffect(() => {
    setQuery(initialValue);
  }, [initialValue]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      abortRef.current?.abort();
    };
  }, []);

  const handleInputChange = (val: string) => {
    setQuery(val);
    setSearchError('');
    onQueryChange?.(val);

    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }
    abortRef.current?.abort();

    const trimmed = val.trim();
    if (trimmed.length < 2) {
      reqSeqRef.current += 1;
      sessionTokenRef.current = '';
      setSuggestions([]);
      setHasSearched(false);
      setLoading(false);
      setOpen(false);
      return;
    }

    if (!sessionTokenRef.current) {
      sessionTokenRef.current = createPlacesSessionToken();
    }

    const cached = getCachedAutocomplete(trimmed);
    if (cached) {
      reqSeqRef.current += 1;
      setSuggestions(cached.suggestions);
      setSearchError(cached.error || '');
      setHasSearched(true);
      setLoading(false);
      setOpen(true);
      return;
    }

    const mySeq = ++reqSeqRef.current;
    const activeToken = sessionTokenRef.current;
    setLoading(true);
    debounceRef.current = setTimeout(() => {
      const controller = new AbortController();
      abortRef.current = controller;
      void autocompleteAddressViaServer(trimmed, controller.signal, activeToken)
        .then((res) => {
          if (reqSeqRef.current !== mySeq) return;
          setSuggestions(res.suggestions);
          setSearchError(res.error || '');
          setHasSearched(true);
          setOpen(true);
        })
        .catch((err) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          if (reqSeqRef.current !== mySeq) return;
          setSuggestions([]);
          setHasSearched(true);
          setSearchError(t('addr.searchFailed'));
          setOpen(true);
        })
        .finally(() => {
          if (reqSeqRef.current === mySeq) {
            setLoading(false);
          }
        });
    }, 180);
  };

  const handlePickItem = async (item: AddressSuggestion) => {
    const needsDetails =
      Boolean(item.needsPlaceDetails) || !isValidLatLng(item.lat, item.lng);
    const placeId = item.placeId || item.id;
    if (needsDetails && placeId) {
      setResolvingId(item.id);
      setSearchError('');
      try {
        const resolved = await resolvePlaceDetailsViaServer(
          placeId,
          sessionTokenRef.current
        );
        sessionTokenRef.current = '';
        setQuery(resolved.formatted || resolved.addressLine1 || item.formatted);
        setSuggestions([]);
        setHasSearched(false);
        setOpen(false);
        onSelectSuggestion(resolved);
      } catch (err) {
        setSearchError(
          err instanceof Error
            ? err.message
            : 'Unable to fetch exact GPS coordinates for this place.'
        );
      } finally {
        setResolvingId(null);
      }
      return;
    }

    sessionTokenRef.current = '';
    setQuery(item.formatted || item.addressLine1);
    setSuggestions([]);
    setHasSearched(false);
    setOpen(false);
    onSelectSuggestion(item);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && onSearchSubmit) {
      e.preventDefault();
      setOpen(false);
      onSearchSubmit(query.trim());
    }
  };

  return (
    <div ref={wrapperRef} className={`relative ${className}`}>
      <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus-within:border-[#1565C0] focus-within:bg-white transition-colors">
        {loading || resolvingId || searchBusy ? (
          <Loader2 className="w-4 h-4 text-[#1565C0] animate-spin shrink-0" />
        ) : (
          <Search className="w-4 h-4 text-[#1565C0] shrink-0" />
        )}
        <input
          type="text"
          value={query}
          onFocus={() => {
            if (suggestions.length > 0 || (hasSearched && query.trim().length >= 2)) {
              setOpen(true);
            }
          }}
          onChange={(e) => handleInputChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder ?? t('addr.searchPlaceholder')}
          className="w-full bg-transparent text-xs sm:text-sm font-semibold text-slate-900 outline-none placeholder:text-slate-400"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              reqSeqRef.current += 1;
              sessionTokenRef.current = '';
              setQuery('');
              setSuggestions([]);
              setHasSearched(false);
              setSearchError('');
              setOpen(false);
              onQueryChange?.('');
            }}
            className="text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
            aria-label={t('common.search')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        {onSearchSubmit && (
          <button
            type="button"
            disabled={searchBusy || query.trim().length < 2}
            onClick={() => {
              setOpen(false);
              onSearchSubmit(query.trim());
            }}
            className="px-2.5 py-1 rounded-lg bg-[#1565C0] hover:bg-[#0D47A1] text-white text-[11px] font-bold shrink-0 cursor-pointer disabled:opacity-50"
          >
            Find
          </button>
        )}
      </div>

      {open && (suggestions.length > 0 || (hasSearched && !loading && query.trim().length >= 2)) && (
        <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-xl z-[500] divide-y divide-slate-100 max-h-72 overflow-y-auto">
          {suggestions.length > 0 ? (
            suggestions.map((item, idx) => {
              const regionLine = [
                item.villageLocality,
                item.town,
                item.city,
                item.tehsil,
                item.district,
                item.state,
              ]
                .filter((val, idx2, arr) => Boolean(val) && arr.indexOf(val) === idx2)
                .join(' · ');
              const precisionBadge =
                item.matchPrecision === 'exact'
                  ? { label: 'Exact Place', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
                  : item.matchPrecision === 'street'
                    ? { label: 'Street / Road', cls: 'bg-blue-50 text-blue-700 border-blue-200' }
                    : item.matchPrecision === 'locality'
                      ? { label: 'Village / Locality', cls: 'bg-sky-50 text-sky-700 border-sky-200' }
                      : item.matchPrecision === 'coarse'
                        ? { label: 'Area Match · Verify Pin', cls: 'bg-amber-50 text-amber-800 border-amber-200' }
                        : null;
              const isItemBusy = resolvingId === item.id;
              return (
                <button
                  key={`${item.id}_${idx}`}
                  type="button"
                  disabled={Boolean(resolvingId)}
                  onClick={() => void handlePickItem(item)}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-[#EAF3FF]/80 transition-colors cursor-pointer flex items-start gap-2.5 disabled:opacity-60"
                >
                  {isItemBusy ? (
                    <Loader2 className="w-4 h-4 text-[#1565C0] animate-spin shrink-0 mt-0.5" />
                  ) : (
                    <MapPin className="w-4 h-4 text-[#1565C0] shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-xs font-bold text-slate-900 whitespace-normal break-words leading-snug">
                      {item.formatted || item.addressLine1 || item.city}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                      {regionLine && <span className="whitespace-normal break-words">{regionLine}</span>}
                      {precisionBadge && (
                        <span
                          className={`inline-flex items-center px-1.5 py-0.5 rounded-md border font-bold text-[10px] ${precisionBadge.cls}`}
                        >
                          {precisionBadge.label}
                        </span>
                      )}
                      {item.pincode && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold tabular-nums text-[10px]">
                          Postal PIN {item.pincode}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          ) : (
            <div className="px-3.5 py-3 text-xs text-amber-900 bg-amber-50/80 space-y-1">
              <p className="font-bold">
                {searchError || t('addr.notFound')}
              </p>
              <p className="text-[11px] text-amber-800">
                {t('addr.tip')}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
