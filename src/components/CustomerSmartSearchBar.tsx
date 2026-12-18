import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeCheck,
  Barcode,
  ChevronRight,
  Loader2,
  MapPin,
  Mic,
  MicOff,
  Search,
  Store,
  Tag,
  X,
} from 'lucide-react';
import { useLanguage } from '../i18n';
import { auth } from '../lib/firebase';
import {
  hasShopMaterialsSnapshot,
  hydrateShopMaterialsBatch,
  lookupFirebaseBarcodeLinks,
} from '../services/firestoreService';
import { MaterialItem, Shop } from '../types/opm';
import {
  lookupBarcodeCatalog,
  type BarcodeCatalogLookupResult,
} from '../utils/aiProductScan';
import {
  type UniversalBarcodeFormat,
  validateAndClassifyUniversalBarcode,
} from '../utils/barcodeFormats';
import {
  getRetailerShopImage,
  isApprovedActiveRetailer,
} from '../utils/businessRoleGuards';
import { buildCustomerSmartSuggestions } from '../utils/productSearch';
import { ShopCategoryDefinition } from '../utils/shopCategories';
import { CachedImage } from './CachedImage';
import { MaterialArtwork, ShopFrontArtwork } from './Illustrations';
import { LiveBarcodeScanner } from './LiveBarcodeScanner';

interface CustomerSmartSearchBarProps {
  shops: Shop[];
  nearbyShops: Shop[];
  strictNearbyOnly?: boolean;
  liveMaterialShopIds?: Set<string>;
  onSelectProduct: (product: MaterialItem, shop: Shop) => void;
  onSelectShop: (shop: Shop) => void;
  onSelectCategory: (category: ShopCategoryDefinition) => void;
  onBrowseAllShops: () => void;
  onFocusSearch?: () => void;
}

type SpeechRecognitionCtor = new () => {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results?: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

export const CustomerSmartSearchBar: React.FC<CustomerSmartSearchBarProps> = ({
  shops,
  nearbyShops,
  strictNearbyOnly = false,
  liveMaterialShopIds,
  onSelectProduct,
  onSelectShop,
  onSelectCategory,
  onBrowseAllShops,
  onFocusSearch,
}) => {
  const { language, isHi, t } = useLanguage();
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [open, setOpen] = useState(false);
  const [hydratedByShop, setHydratedByShop] = useState<Record<string, MaterialItem[]>>({});
  const [hydrating, setHydrating] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState('');
  const [showBarcodeModal, setShowBarcodeModal] = useState(false);
  const [scanBarcodeVal, setScanBarcodeVal] = useState('');
  const [scanLookingUp, setScanLookingUp] = useState(false);
  const [scanLookupResult, setScanLookupResult] =
    useState<BarcodeCatalogLookupResult | null>(null);
  const [scanLookupError, setScanLookupError] = useState('');
  const [scanStoreMatches, setScanStoreMatches] = useState<
    Array<{ product: MaterialItem; shop: Shop; finalPrice: number }>
  >([]);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const hydratingRef = useRef(false);
  const recognitionRef = useRef<InstanceType<SpeechRecognitionCtor> | null>(null);

  useEffect(() => {
    const handleExternalFocus = () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      window.setTimeout(() => {
        inputRef.current?.focus();
        setOpen(true);
        onFocusSearch?.();
      }, 120);
    };
    window.addEventListener('opm:focus-customer-search', handleExternalFocus);
    return () => window.removeEventListener('opm:focus-customer-search', handleExternalFocus);
  }, [onFocusSearch]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup stop errors
      }
    };
  }, []);

  // Close suggestions dropdown on outside tap/click or Escape
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        inputRef.current?.blur();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  // Hydrate missing real Firestore shop inventories when search opens or query changes
  useEffect(() => {
    if (!open && !deferredQuery.trim()) return;
    if (hydratingRef.current) return;

    const prioritizedShops = (strictNearbyOnly ? nearbyShops : [...nearbyShops, ...shops]).filter(
      (s) => isApprovedActiveRetailer(s)
    );
    const seen = new Set<string>();
    const uncachedIds: string[] = [];
    for (const s of prioritizedShops) {
      if (seen.has(s.id)) continue;
      seen.add(s.id);
      if (
        !liveMaterialShopIds?.has(s.id) &&
        !hasShopMaterialsSnapshot(s.id) &&
        !(s.id in hydratedByShop) &&
        (!Array.isArray(s.materials) || s.materials.length === 0)
      ) {
        uncachedIds.push(s.id);
      }
      if (uncachedIds.length >= 16) break;
    }

    if (uncachedIds.length === 0) return;

    let cancelled = false;
    hydratingRef.current = true;
    setHydrating(true);
    void hydrateShopMaterialsBatch(uncachedIds)
      .then((fetched) => {
        if (cancelled || fetched.size === 0) return;
        setHydratedByShop((prev) => {
          const next = { ...prev };
          fetched.forEach((items, id) => {
            next[id] = items;
          });
          return next;
        });
      })
      .catch(() => undefined)
      .finally(() => {
        hydratingRef.current = false;
        if (!cancelled) setHydrating(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, deferredQuery, nearbyShops, shops, liveMaterialShopIds, hydratedByShop]);

  const suggestions = useMemo(
    () =>
      buildCustomerSmartSuggestions({
        shops,
        nearbyShops,
        materialsByShopId: hydratedByShop,
        query: deferredQuery,
        maxProducts: 7,
        maxShops: 4,
        maxCategories: 4,
        strictNearbyOnly,
      }),
    [shops, nearbyShops, hydratedByShop, deferredQuery, strictNearbyOnly]
  );

  const hasQuery = deferredQuery.trim().length > 0;
  const hasAnyResults =
    suggestions.products.length > 0 ||
    suggestions.shops.length > 0 ||
    suggestions.categories.length > 0;

  const handleClear = () => {
    setQuery('');
    setVoiceNotice('');
    inputRef.current?.focus();
  };

  const handleVoiceSearch = () => {
    setVoiceNotice('');
    if (listening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop failure
      }
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setOpen(true);
      inputRef.current?.focus();
      setVoiceNotice(
        isHi
          ? 'वॉइस खोज इस ब्राउज़र में उपलब्ध नहीं है — कृपया नाम टाइप करें।'
          : 'Voice search is not supported in this browser — type to search.'
      );
      return;
    }

    try {
      const rec = new SpeechRec();
      recognitionRef.current = rec;
      rec.lang = isHi ? 'hi-IN' : 'en-IN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      setListening(true);
      setOpen(true);

      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim() || '';
        if (transcript) {
          setQuery(transcript);
          setOpen(true);
        }
        setListening(false);
      };
      rec.onerror = () => {
        setListening(false);
        setVoiceNotice(
          isHi
            ? 'आवाज़ साफ़ नहीं मिली — कृपया फिर से बोलें या टाइप करें।'
            : 'Could not hear clearly — please try again or type.'
        );
      };
      rec.onend = () => {
        setListening(false);
      };
      rec.start();
    } catch {
      setListening(false);
      setVoiceNotice(
        isHi ? 'माइक अनुमति नहीं मिली।' : 'Microphone permission unavailable.'
      );
    }
  };

  const handleCustomerBarcodeLookup = async (
    rawCode: string,
    detectedFormat?: UniversalBarcodeFormat
  ) => {
    const validation = validateAndClassifyUniversalBarcode(rawCode, {
      declaredSymbology: detectedFormat,
    });
    if (!validation.supported) {
      setScanLookupError(
        isHi
          ? validation.errorHi || 'यह बारकोड फ़ॉर्मेट समर्थित नहीं है।'
          : validation.errorEn || 'Unsupported barcode format rejected.'
      );
      setScanLookupResult(null);
      setScanStoreMatches([]);
      return;
    }

    const cleanCode = validation.code || rawCode.trim();
    if (cleanCode.length < 3) return;
    const fmtLabel = detectedFormat || validation.format || 'Barcode';
    setScanBarcodeVal(cleanCode);
    setScanLookingUp(true);
    setScanLookupError('');
    setScanLookupResult(null);
    setScanStoreMatches([]);

    try {
      const localSuggestions = buildCustomerSmartSuggestions({
        shops,
        nearbyShops,
        materialsByShopId: hydratedByShop,
        query: cleanCode,
        maxProducts: 8,
        maxShops: 4,
        maxCategories: 2,
        strictNearbyOnly,
      });

      if (localSuggestions.products.length > 0) {
        setScanStoreMatches(
          localSuggestions.products.map((m) => ({
            product: m.product,
            shop: m.shop,
            finalPrice: m.finalPrice,
          }))
        );
        const top = localSuggestions.products[0];
        setScanLookupResult({
          found: true,
          barcode: cleanCode,
          format: fmtLabel,
          source: 'opm-store-catalog',
          message: isHi
            ? `OPM MART की दुकानों में ${localSuggestions.products.length} मिलान वाले उत्पाद मिले।`
            : `Found ${localSuggestions.products.length} matching item(s) in nearby OPM MART stores.`,
          product: {
            barcode: cleanCode,
            format: fmtLabel,
            productName: top.product.name,
            brand: top.brandLabel,
            category: top.product.type,
            subcategory: top.product.subcategory || '',
            model: top.product.model || '',
            colour: top.product.color || '',
            material: top.product.material || '',
            sizeOrVariant: top.product.variant || top.product.size || '',
            weight: top.product.weight || top.product.quantityLabel || '',
            quantity: top.product.quantityLabel || '',
            unit: top.product.unit || '',
            packagingDetails: top.product.packagingDetails || '',
            additionalInfo: top.product.additionalInfo || '',
            description: top.product.description || '',
            features: Array.isArray(top.product.features) ? top.product.features : [],
            imageUrl: top.thumbnailUrl || undefined,
          },
        });
        return;
      }

      if (auth.currentUser) {
        const fbLinks = await lookupFirebaseBarcodeLinks(cleanCode).catch(() => []);
        if (fbLinks.length > 0) {
          const matchedFromLinks: Array<{ product: MaterialItem; shop: Shop; finalPrice: number }> = [];
          for (const link of fbLinks) {
            const candidateShop = strictNearbyOnly
              ? nearbyShops.find((s) => s.id === link.shopId)
              : nearbyShops.find((s) => s.id === link.shopId) ||
                shops.find((s) => s.id === link.shopId);
            const matchedShop =
              candidateShop && isApprovedActiveRetailer(candidateShop) ? candidateShop : undefined;
            if (matchedShop && link.listed) {
              const syntheticItem: MaterialItem = {
                id: link.productId,
                shopId: link.shopId,
                ownerUid: link.ownerUid,
                type: link.category || 'General',
                name: link.productName,
                company: link.brand || '',
                brand: link.brand,
                barcode: link.barcode,
                sku: link.sku,
                barcodeFormat: link.barcodeFormat,
                unit: link.unit || 'Piece',
                purchaseRate: 0,
                saleRate: Number(link.saleRate || 0),
                finalPrice: Number(link.saleRate || 0),
                mrp: link.mrp,
                stock: 1,
                gstPercent: 0,
                listed: true,
                photoUrl: link.photoUrl,
              };
              matchedFromLinks.push({
                product: syntheticItem,
                shop: matchedShop,
                finalPrice: Number(link.saleRate || 0),
              });
            }
          }

          if (matchedFromLinks.length > 0) {
            setScanStoreMatches(matchedFromLinks);
            const first = fbLinks[0];
            setScanLookupResult({
              found: true,
              barcode: cleanCode,
              format: first.barcodeFormat || fmtLabel,
              source: 'firebase-barcode-links',
              message: isHi
                ? `Firebase बारकोड इंडेक्स से ${matchedFromLinks.length} स्टोर उत्पाद मिले।`
                : `Matched ${matchedFromLinks.length} linked store product(s) from Firebase.`,
              product: {
                barcode: cleanCode,
                format: first.barcodeFormat || fmtLabel,
                productName: first.productName,
                brand: first.brand || '',
                category: first.category || 'General',
                subcategory: '',
                model: '',
                colour: '',
                material: '',
                sizeOrVariant: '',
                weight: '',
                quantity: '',
                unit: first.unit || 'Piece',
                packagingDetails: '',
                additionalInfo: '',
                description: '',
                features: [],
                imageUrl: first.photoUrl,
              },
            });
            return;
          }
        }

        const res = await lookupBarcodeCatalog(cleanCode, undefined, fmtLabel);
        setScanLookupResult(res);
        if (res.found && res.product?.productName) {
          const catalogQuery = [res.product.brand, res.product.productName]
            .filter(Boolean)
            .join(' ');
          const nameMatches = buildCustomerSmartSuggestions({
            shops,
            nearbyShops,
            materialsByShopId: hydratedByShop,
            query: catalogQuery,
            maxProducts: 6,
            maxShops: 3,
            maxCategories: 2,
            strictNearbyOnly,
          });
          setScanStoreMatches(
            nameMatches.products.map((m) => ({
              product: m.product,
              shop: m.shop,
              finalPrice: m.finalPrice,
            }))
          );
        }
      } else {
        setScanLookupResult({
          found: false,
          barcode: cleanCode,
          format: fmtLabel,
          source: 'local-catalog',
          message: isHi
            ? 'नज़दीकी दुकानों में इस बारकोड / SKU से कोई प्रोडक्ट नहीं मिला।'
            : 'No store product matched this barcode or SKU yet.',
        });
      }
    } catch (err) {
      setScanLookupError(
        err instanceof Error
          ? err.message
          : isHi
            ? 'बारकोड खोज पूरी नहीं हो सकी। नाम लिखकर खोजें।'
            : 'Barcode lookup could not complete. Try searching by name.'
      );
    } finally {
      setScanLookingUp(false);
    }
  };

  const placeholderText = isHi
    ? 'प्रोडक्ट, दुकान या कैटेगरी खोजें...'
    : 'Search for products, shops or categories...';

  return (
    <div
      ref={containerRef}
      className="sticky top-14 z-20 bg-gradient-to-r from-[#0B47B8] via-[#125AD4] to-[#1A6BE6] lg:bg-none lg:bg-indigo-50/95 lg:backdrop-blur-xs lg:border-b lg:border-indigo-100 px-3 sm:px-4 pt-1 pb-3 shadow-xs"
    >
      <div className="max-w-6xl mx-auto relative">
        <div
          role="search"
          className="w-full bg-white rounded-full shadow-md border border-blue-200/70 focus-within:ring-2 focus-within:ring-amber-300 flex items-center min-h-[46px] pl-4 pr-2 transition-shadow"
        >
          <Search
            className="w-5 h-5 text-slate-700 shrink-0 mr-2.5 pointer-events-none"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onFocus={() => {
              setOpen(true);
              onFocusSearch?.();
            }}
            onChange={(e) => {
              setQuery(e.target.value);
              setVoiceNotice('');
              if (!open) setOpen(true);
            }}
            placeholder={placeholderText}
            aria-label={placeholderText}
            autoComplete="off"
            spellCheck={false}
            className="flex-1 bg-transparent text-slate-900 placeholder:text-slate-500 text-sm sm:text-[15px] font-medium outline-none min-w-0 py-2.5 [&::-webkit-search-cancel-button]:appearance-none"
          />
          {query.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              aria-label={isHi ? 'खोज साफ़ करें' : 'Clear search'}
              className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer shrink-0 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={handleVoiceSearch}
            aria-label={isHi ? 'बोलकर खोजें' : 'Voice search'}
            className={`min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
              listening
                ? 'bg-rose-50 text-rose-600'
                : 'text-slate-700 hover:text-[#0B47B8] hover:bg-slate-100'
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setShowBarcodeModal(true);
            }}
            aria-label={isHi ? 'बारकोड स्कैन करें' : 'Scan product barcode'}
            title={isHi ? 'बारकोड स्कैन करें' : 'Scan product barcode'}
            className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center cursor-pointer shrink-0 transition-colors text-slate-700 hover:text-[#0B47B8] hover:bg-slate-100"
          >
            <Barcode className="w-4 h-4" />
          </button>
        </div>

        {open && (
          <div
            role="listbox"
            aria-label={isHi ? 'खोज सुझाव' : 'Search suggestions'}
            className="absolute left-0 right-0 top-[calc(100%+6px)] bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden z-40 max-h-[72vh] overflow-y-auto divide-y divide-slate-100"
          >
            {voiceNotice && (
              <div className="px-4 py-2.5 bg-amber-50 text-amber-900 text-xs font-semibold">
                {voiceNotice}
              </div>
            )}
            {listening && (
              <div className="px-4 py-3 bg-indigo-50 text-[#0B47B8] text-xs font-bold flex items-center gap-2">
                <Mic className="w-4 h-4 shrink-0" />
                <span>{isHi ? 'सुन रहे हैं... प्रोडक्ट या दुकान का नाम बोलें' : 'Listening... speak product or shop name'}</span>
              </div>
            )}
            {hydrating && !hasAnyResults && (
              <div className="px-4 py-4 flex items-center justify-center gap-2 text-xs font-semibold text-slate-600">
                <Loader2 className="w-4 h-4 animate-spin text-[#2800B8]" />
                <span>
                  {isHi
                    ? 'नज़दीकी दुकानों के प्रोडक्ट खोजे जा रहे हैं...'
                    : 'Searching live shop inventory...'}
                </span>
              </div>
            )}

            {hasQuery && !hydrating && !hasAnyResults && (
              <div className="px-4 py-6 text-center space-y-2.5">
                <p className="text-sm font-bold text-slate-800">
                  {isHi
                    ? `"${deferredQuery.trim()}" के लिए कोई प्रोडक्ट या दुकान नहीं मिली`
                    : `No products, shops, or categories matched "${deferredQuery.trim()}"`}
                </p>
                <p className="text-xs text-slate-500">
                  {isHi
                    ? 'हिंदी या अंग्रेज़ी में दूसरा शब्द लिखकर देखें (जैसे सीमेंट, आटा, सरिया, पेंट या दुकान का नाम)।'
                    : 'Try another Hindi or English keyword (e.g. Cement, Flour, Paint, Mobile, or shop name).'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onBrowseAllShops();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2800B8] hover:bg-[#1E008C] text-white text-xs font-bold cursor-pointer"
                >
                  <Store className="w-3.5 h-3.5" />
                  <span>{isHi ? 'सभी दुकानें देखें' : 'Browse All Shops'}</span>
                </button>
              </div>
            )}

            {suggestions.products.length > 0 && (
              <div className="py-1.5">
                <div className="px-4 py-1.5 flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wide text-slate-500">
                  <span>{isHi ? 'प्रोडक्ट' : 'Products'}</span>
                  {hydrating && <Loader2 className="w-3 h-3 animate-spin text-[#2800B8]" />}
                </div>
                {suggestions.products.map(({ product, shop, finalPrice, thumbnailUrl, brandLabel, isNearby, distanceKm }) => {
                  const subParts = [brandLabel, product.variant || product.quantityLabel].filter(Boolean);
                  return (
                    <button
                      key={`${shop.id}-${product.id}`}
                      type="button"
                      role="option"
                      onClick={() => {
                        setOpen(false);
                        onSelectProduct(product, shop);
                      }}
                      className="w-full px-3.5 py-2.5 min-h-[58px] flex items-center gap-3 hover:bg-indigo-50/70 active:bg-indigo-100/70 text-left transition-colors cursor-pointer"
                    >
                      <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-50 border border-slate-200/80 shrink-0">
                        {thumbnailUrl ? (
                          <CachedImage
                            src={thumbnailUrl}
                            alt={product.name}
                            priority
                            className="w-full h-full object-cover"
                            fallback={<MaterialArtwork type={product.type} className="w-full h-full object-cover" />}
                          />
                        ) : (
                          <MaterialArtwork type={product.type} className="w-full h-full object-cover" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-bold text-sm text-slate-900 truncate">
                          {product.name}
                        </div>
                        {subParts.length > 0 && (
                          <div className="text-[11px] text-slate-600 truncate">
                            {subParts.join(' · ')}
                          </div>
                        )}
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 truncate mt-0.5">
                          <Store className="w-3 h-3 text-[#2800B8] shrink-0" />
                          <span className="truncate font-medium text-slate-700">{shop.name}</span>
                          {isNearby && typeof distanceKm === 'number' ? (
                            <span className="text-emerald-700 font-bold shrink-0">
                              · {distanceKm} {t('common.km')}
                            </span>
                          ) : shop.city ? (
                            <span className="shrink-0">· {shop.city}</span>
                          ) : null}
                        </div>
                      </div>
                      <div className="text-right shrink-0 pl-1">
                        <div className="font-display font-extrabold text-sm text-[#2800B8] tabular-nums">
                          ₹{finalPrice.toLocaleString('en-IN')}
                        </div>
                        <div className="text-[10px] text-slate-500">/{product.unit}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {suggestions.shops.length > 0 && (
              <div className="py-1.5">
                <div className="px-4 py-1.5 text-[11px] font-extrabold uppercase tracking-wide text-slate-500">
                  {isHi ? 'दुकानें' : 'Shops'}
                </div>
                {suggestions.shops.map(({ shop, categoryLabelEn, categoryLabelHi, isNearby, distanceKm, matchedProductCount }) => {
                  const shopImg = getRetailerShopImage(shop);
                  const place = shop.town || shop.city || shop.district || '';
                  return (
                    <button
                      key={shop.id}
                      type="button"
                      role="option"
                      onClick={() => {
                        setOpen(false);
                        onSelectShop(shop);
                      }}
                      className="w-full px-3.5 py-2.5 min-h-[54px] flex items-center gap-3 hover:bg-indigo-50/70 active:bg-indigo-100/70 text-left transition-colors cursor-pointer"
                    >
                      <div className="w-11 h-11 rounded-full overflow-hidden border border-indigo-200 bg-indigo-50 shrink-0">
                        {shopImg ? (
                          <CachedImage
                            src={shopImg}
                            alt={shop.name}
                            priority
                            className="w-full h-full object-cover"
                            fallback={<ShopFrontArtwork shopName={shop.name} className="w-full h-full object-cover" />}
                          />
                        ) : (
                          <ShopFrontArtwork shopName={shop.name} className="w-full h-full object-cover" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="font-bold text-sm text-slate-900 truncate">
                            {shop.name}
                          </span>
                          {shop.verified && (
                            <BadgeCheck className="w-4 h-4 text-blue-600 shrink-0" />
                          )}
                        </div>
                        <div className="text-[11px] font-semibold text-[#2800B8] truncate">
                          {language === 'hi' ? categoryLabelHi : categoryLabelEn}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 truncate">
                          <MapPin className="w-3 h-3 shrink-0" />
                          {isNearby && typeof distanceKm === 'number' ? (
                            <span className="text-emerald-700 font-bold">
                              {distanceKm} {t('common.km')}
                            </span>
                          ) : (
                            <span className="truncate">{place}</span>
                          )}
                          {matchedProductCount > 0 && (
                            <span className="text-slate-600">
                              · {matchedProductCount}{' '}
                              {isHi ? 'मिलते-जुलते प्रोडक्ट' : 'matching items'}
                            </span>
                          )}
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}

            {suggestions.categories.length > 0 && (
              <div className="py-1.5">
                <div className="px-4 py-1.5 text-[11px] font-extrabold uppercase tracking-wide text-slate-500">
                  {isHi ? 'कैटेगरी' : 'Categories'}
                </div>
                {suggestions.categories.map(({ category, shopCount, productCount }) => (
                  <button
                    key={category.id}
                    type="button"
                    role="option"
                    onClick={() => {
                      setOpen(false);
                      onSelectCategory(category);
                    }}
                    className="w-full px-3.5 py-2.5 min-h-[48px] flex items-center gap-3 hover:bg-indigo-50/70 active:bg-indigo-100/70 text-left transition-colors cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-lg shrink-0">
                      <span aria-hidden="true">{category.emoji}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-bold text-sm text-slate-900 truncate">
                        {isHi ? category.nameHi : category.nameEn}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {isHi ? category.nameEn : category.nameHi}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 text-[11px] font-semibold text-slate-600">
                      {(productCount > 0 || shopCount > 0) && (
                        <span>
                          {productCount > 0
                            ? `${productCount} ${isHi ? 'प्रोडक्ट' : 'items'}`
                            : `${shopCount} ${isHi ? 'दुकान' : 'shops'}`}
                        </span>
                      )}
                      <Tag className="w-3.5 h-3.5 text-[#2800B8]" />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {showBarcodeModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full max-h-[92vh] overflow-y-auto p-4 sm:p-5 space-y-3 shadow-2xl border border-[#CFE2FF]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-[#EAF3FF] text-[#1565C0] flex items-center justify-center">
                  <Barcode className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display font-bold text-sm sm:text-base text-slate-900">
                    {isHi ? 'बारकोड स्कैन करके प्रोडक्ट खोजें' : 'Scan Barcode to Find Products'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {isHi
                      ? 'कैमरा, गैलरी फ़ोटो या बारकोड नंबर से OPM MART में उपलब्ध सामान खोजें'
                      : 'Scan via live camera, gallery photo, or enter digits to match OPM MART stores'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowBarcodeModal(false)}
                aria-label={t('common.close')}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4 text-slate-700" />
              </button>
            </div>

            <LiveBarcodeScanner
              barcodeValue={scanBarcodeVal}
              onBarcodeChange={setScanBarcodeVal}
              onLookupBarcode={handleCustomerBarcodeLookup}
              lookingUp={scanLookingUp}
              lookupResult={scanLookupResult}
              lookupError={scanLookupError}
              titleHi="ग्राहक बारकोड स्कैनर"
              titleEn="Customer Barcode Scanner"
              subtitleHi="किसी भी प्रोडक्ट का बारकोड स्कैन करें और नज़दीकी दुकानों में उपलब्धता देखें।"
              subtitleEn="Scan any item barcode to find matching stores and prices near you."
            />

            {scanStoreMatches.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-extrabold text-slate-800">
                  {isHi
                    ? `OPM MART दुकानों में मिले उत्पाद (${scanStoreMatches.length})`
                    : `Matching Products in OPM MART (${scanStoreMatches.length})`}
                </div>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                  {scanStoreMatches.map(({ product, shop, finalPrice }) => (
                    <button
                      key={`${shop.id}-${product.id}`}
                      type="button"
                      onClick={() => {
                        setShowBarcodeModal(false);
                        onSelectProduct(product, shop);
                      }}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-indigo-50/70 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-xs text-slate-900 truncate">
                          {product.name}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {shop.name} · {product.quantityLabel}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-extrabold text-xs text-[#1565C0] tabular-nums">
                          ₹{finalPrice.toLocaleString('en-IN')}
                        </span>
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(scanLookupResult?.product?.productName || scanBarcodeVal.trim().length >= 4) && (
              <button
                type="button"
                onClick={() => {
                  const searchTerm =
                    scanLookupResult?.product?.productName || scanBarcodeVal.trim();
                  setQuery(searchTerm);
                  setShowBarcodeModal(false);
                  setOpen(true);
                }}
                className="w-full min-h-[42px] rounded-xl bg-[#0B47B8] hover:bg-[#093A99] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Search className="w-4 h-4" />
                <span>
                  {isHi ? 'खोज सूची में परिणाम दिखाएँ' : 'Show Matching Results in Search'}
                </span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
