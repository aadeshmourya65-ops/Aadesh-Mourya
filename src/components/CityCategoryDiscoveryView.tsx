import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  ChevronRight,
  Compass,
  Loader2,
  MapPin,
  Search,
  Store,
  X,
} from 'lucide-react';
import { useLanguage, getLocalizedCategoryLabel } from '../i18n';
import { CustomerProfile, Distributor, Shop } from '../types/opm';
import { SHOP_CATEGORIES } from '../utils/shopCategories';
import {
  buildCityCategoryDiscoveryResults,
  DiscoveryBusinessItem,
} from '../utils/cityCategoryDiscovery';
import {
  formatAuthenticLocationLabel,
  getRetailerShopImage,
} from '../utils/businessRoleGuards';
import { ShopFrontArtwork } from './Illustrations';

interface CityCategoryDiscoveryViewProps {
  shops: Shop[];
  distributors?: Distributor[];
  customerProfile: CustomerProfile;
  shopsLoading?: boolean;
  initialCategoryId?: string;
  onOpenRetailerShop: (shop: Shop) => void;
  onOpenNearby15Km: () => void;
}

export const CityCategoryDiscoveryView: React.FC<CityCategoryDiscoveryViewProps> = ({
  shops,
  customerProfile,
  shopsLoading = false,
  initialCategoryId,
  onOpenRetailerShop,
  onOpenNearby15Km,
}) => {
  const { language, t } = useLanguage();
  const isHi = language === 'hi';
  const savedCustomerPlace = (
    customerProfile.town ||
    customerProfile.city ||
    customerProfile.district ||
    ''
  ).trim();

  const [selectedLocation, setSelectedLocation] = useState<string>(savedCustomerPlace);
  const [locationInput, setLocationInput] = useState<string>(savedCustomerPlace);
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategoryId || 'all');
  const [searchText, setSearchText] = useState<string>('');
  const deferredSearch = useDeferredValue(searchText);
  const [visibleCount, setVisibleCount] = useState<number>(24);

  useEffect(() => {
    if (initialCategoryId) {
      setSelectedCategory(initialCategoryId);
    }
  }, [initialCategoryId]);

  const [userEditedLocation, setUserEditedLocation] = useState(false);
  useEffect(() => {
    if (!userEditedLocation && !selectedLocation && savedCustomerPlace) {
      setSelectedLocation(savedCustomerPlace);
      setLocationInput(savedCustomerPlace);
    }
  }, [savedCustomerPlace, userEditedLocation, selectedLocation]);

  useEffect(() => {
    setVisibleCount(24);
  }, [selectedLocation, selectedCategory, deferredSearch]);

  // Customer Portal strict rule: ONLY Approved & Active Retailer storefronts — zero distributors
  const discovery = useMemo(
    () =>
      buildCityCategoryDiscoveryResults({
        shops,
        distributors: [],
        viewerRole: 'customer',
        allowDistributors: false,
        businessTypeFilter: 'retailer',
        selectedLocation,
        selectedCategory,
        searchQuery: deferredSearch,
      }),
    [shops, selectedLocation, selectedCategory, deferredSearch]
  );

  const handleApplyLocationText = (raw: string) => {
    setUserEditedLocation(true);
    setLocationInput(raw);
    setSelectedLocation(raw.trim());
  };

  const handlePickLocationChip = (displayName: string) => {
    setUserEditedLocation(true);
    setLocationInput(displayName);
    setSelectedLocation(displayName);
  };

  const handleClearLocation = () => {
    setUserEditedLocation(true);
    setLocationInput('');
    setSelectedLocation('');
  };

  const visibleItems = discovery.items.slice(0, visibleCount);
  const selectedCategoryDef = SHOP_CATEGORIES.find((c) => c.id === selectedCategory);
  const selectedCategoryLabel = selectedCategoryDef
    ? getLocalizedCategoryLabel(selectedCategoryDef, language).primary
    : '';

  const handleInspectRetailer = (item: DiscoveryBusinessItem) => {
    if (item.businessType === 'retailer' && item.shop) {
      onOpenRetailerShop(item.shop);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Banner */}
      <section className="rounded-3xl bg-gradient-to-r from-[#0D47A1] via-[#1565C0] to-[#1E88E5] text-white p-5 sm:p-6 shadow-md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-100">
              <Compass className="w-4 h-4 shrink-0" />
              <span>
                {isHi ? 'ओपीएम मार्ट सत्यापित ख़ुदरा बाज़ार' : 'OPM MART Verified Retail Marketplace'}
              </span>
            </div>
            <h2 className="font-display font-extrabold text-xl sm:text-2xl leading-tight text-balance">
              {t('cityDisc.title')}
            </h2>
            <p className="text-xs sm:text-sm text-blue-100/95">
              {t('cityDisc.subtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNearby15Km}
            className="px-4 py-2.5 rounded-xl bg-white text-[#1565C0] hover:bg-[#EAF3FF] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer shadow-xs self-start sm:self-center"
          >
            {isHi ? '१५ किमी नज़दीकी डिलीवरी' : '15 KM Nearby Delivery'}
          </button>
        </div>
      </section>

      {/* Location + Category Filter Console */}
      <section className="bg-white rounded-3xl border border-[#CFE2FF] p-4 sm:p-5 shadow-xs space-y-4">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="city-discovery-input" className="text-xs font-bold text-[#172B4D]">
              {isHi ? '१. गाँव, कस्बा, शहर या जिला चुनें' : '1. Select Village, Town, City or District'}
            </label>
            <div className="flex items-center gap-2">
              {savedCustomerPlace && (
                <button
                  type="button"
                  onClick={() => handlePickLocationChip(savedCustomerPlace)}
                  className="text-xs font-bold text-[#1565C0] hover:underline whitespace-nowrap cursor-pointer"
                >
                  {isHi ? `मेरा क्षेत्र: ${savedCustomerPlace}` : `My Area: ${savedCustomerPlace}`}
                </button>
              )}
              {selectedLocation && (
                <button
                  type="button"
                  onClick={handleClearLocation}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 whitespace-nowrap cursor-pointer"
                >
                  {isHi ? 'सभी क्षेत्र दिखाएँ' : 'Show All Areas'}
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <MapPin className="w-4 h-4 text-[#1565C0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="city-discovery-input"
                type="text"
                list="opm-dynamic-cities-list"
                value={locationInput}
                onChange={(e) => handleApplyLocationText(e.target.value)}
                placeholder={
                  isHi
                    ? 'अपना गाँव, कस्बा, शहर या जिला लिखें (जैसे बरेली, पीलीभीत...)'
                    : 'Enter your village, town, city, or district (e.g. Bareilly, Pilibhit...)'
                }
                className="w-full min-h-[44px] pl-10 pr-10 rounded-xl border border-slate-300 focus:border-[#1565C0] bg-slate-50 focus:bg-white text-sm font-semibold text-slate-900 outline-none transition-colors"
              />
              <datalist id="opm-dynamic-cities-list">
                {discovery.availableLocations.map((loc) => (
                  <option
                    key={loc.key}
                    value={loc.displayName}
                    label={loc.stateDisplay ? `${loc.displayName}, ${loc.stateDisplay}` : loc.displayName}
                  />
                ))}
              </datalist>
              {locationInput && (
                <button
                  type="button"
                  onClick={handleClearLocation}
                  aria-label={t('common.clear')}
                  className="w-8 h-8 rounded-lg hover:bg-slate-200/70 text-slate-500 flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder={t('cityDisc.searchPlaceholder')}
                className="w-full min-h-[44px] pl-10 pr-9 rounded-xl border border-slate-200 focus:border-[#1565C0] bg-slate-50 focus:bg-white text-sm font-medium text-slate-900 outline-none transition-colors"
              />
              {searchText && (
                <button
                  type="button"
                  onClick={() => setSearchText('')}
                  aria-label={t('common.clear')}
                  className="w-8 h-8 rounded-lg hover:bg-slate-200/70 text-slate-500 flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {discovery.availableLocations.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] font-medium text-slate-500">
                {isHi
                  ? `सक्रिय कस्बे, शहर व क्षेत्र (${discovery.availableLocations.length})`
                  : `Active Towns, Cities & Areas (${discovery.availableLocations.length})`}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={handleClearLocation}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    !selectedLocation
                      ? 'bg-[#1565C0] border-[#1565C0] text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {isHi
                    ? `सभी क्षेत्र (${discovery.allEligibleItems.length})`
                    : `All Areas (${discovery.allEligibleItems.length})`}
                </button>
                {discovery.availableLocations.map((loc) => {
                  const isActive =
                    selectedLocation.trim().toLowerCase() === loc.displayName.toLowerCase() ||
                    selectedLocation.trim().toLowerCase() === loc.key;
                  return (
                    <button
                      key={loc.key}
                      type="button"
                      onClick={() => handlePickLocationChip(loc.displayName)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                        isActive
                          ? 'bg-[#1565C0] border-[#1565C0] text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-[#EAF3FF] hover:border-[#CFE2FF]'
                      }`}
                    >
                      {loc.displayName} ({loc.retailerCount})
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-slate-100" />

        {/* Step 2: Category Selection */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#172B4D]">
              {isHi ? '२. दुकान की श्रेणी चुनें' : '2. Select Retail Shop Category'}
            </span>
            <span className="text-[11px] font-semibold text-[#1565C0]">
              {t('cityDisc.activeRetailers', { count: discovery.retailerCount })}
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                selectedCategory === 'all'
                  ? 'bg-[#1565C0] border-[#1565C0] text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {t('cityDisc.allCategories')} ({discovery.categoryCounts.all ?? 0})
            </button>
            {SHOP_CATEGORIES.map((cat) => {
              const count = discovery.categoryCounts[cat.id] ?? 0;
              const isSelected = selectedCategory === cat.id;
              const labels = getLocalizedCategoryLabel(cat, language);
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums inline-flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-[#1565C0] border-[#1565C0] text-white'
                      : count > 0
                        ? 'bg-white border-slate-300 text-slate-800 hover:border-[#1565C0]/60 hover:bg-[#EAF3FF]/60'
                        : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  <span>{cat.emoji}</span>
                  <span>{labels.primary}</span>
                  <span className={isSelected ? 'text-blue-200' : 'text-slate-400'}>
                    ({count})
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Results Header Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="space-y-0.5">
          <h3 className="font-display font-bold text-base sm:text-lg text-[#172B4D]">
            {selectedLocation
              ? t('cityDisc.showingInArea', { area: selectedLocation })
              : isHi
                ? 'सभी स्वीकृत ख़ुदरा दुकानें'
                : 'All Approved Retail Shops'}
          </h3>
          <p className="text-xs text-slate-600 tabular-nums">
            {isHi
              ? `${discovery.retailerCount} स्वीकृत व सक्रिय ख़ुदरा दुकानें दिखाई जा रही हैं`
              : `Showing ${discovery.retailerCount} approved & active retail shops`}
            {selectedCategoryLabel ? (
              <>
                <span aria-hidden="true"> · </span>
                <span>{selectedCategoryLabel}</span>
              </>
            ) : null}
          </p>
        </div>

        {(selectedLocation || selectedCategory !== 'all' || searchText) && (
          <button
            type="button"
            onClick={() => {
              handleClearLocation();
              setSelectedCategory('all');
              setSearchText('');
            }}
            className="text-xs font-bold text-[#1565C0] hover:underline cursor-pointer whitespace-nowrap"
          >
            {t('cityDisc.resetFilters')}
          </button>
        )}
      </div>

      {/* Results Area */}
      {shopsLoading && discovery.allEligibleItems.length === 0 ? (
        <div className="bg-white rounded-3xl border border-[#CFE2FF] p-10 flex flex-col items-center justify-center gap-2 text-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#1565C0]" />
          <p className="text-sm font-semibold text-slate-700">
            {t('home.findingNearby')}
          </p>
        </div>
      ) : discovery.items.length === 0 ? (
        <div
          data-testid="city-discovery-empty"
          className="bg-white rounded-3xl border border-[#CFE2FF] p-8 sm:p-10 text-center space-y-3"
        >
          <div className="w-12 h-12 rounded-2xl bg-[#EAF3FF] text-[#1565C0] flex items-center justify-center mx-auto">
            <Store className="w-6 h-6" />
          </div>
          <h4 className="font-display font-extrabold text-base sm:text-lg text-[#172B4D]">
            {t('cityDisc.noShopsTitle')}
          </h4>
          <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
            {selectedLocation
              ? isHi
                ? `वर्तमान में ${selectedLocation}${selectedCategoryLabel ? ` (${selectedCategoryLabel})` : ''} में कोई स्वीकृत व सक्रिय ख़ुदरा दुकान उपलब्ध नहीं है।`
                : `No approved & active retailer shop is currently registered in ${selectedLocation}${selectedCategoryLabel ? ` (${selectedCategoryLabel})` : ''}.`
              : t('cityDisc.noShopsDesc')}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {selectedCategory !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className="px-4 py-2 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold cursor-pointer"
              >
                {isHi ? 'क्षेत्र की सभी श्रेणियाँ देखें' : 'View All Categories in Area'}
              </button>
            )}
            {selectedLocation && (
              <button
                type="button"
                onClick={handleClearLocation}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer"
              >
                {isHi ? 'सभी क्षेत्र देखें' : 'View All Areas'}
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleItems.map((item) => {
              const shop = item.shop;
              const shopPhoto = getRetailerShopImage(shop);
              const authenticLocationLine =
                formatAuthenticLocationLabel(
                  {
                    villageLocality: item.location.villageLocality,
                    town: item.location.town,
                    city: item.location.cityDisplay,
                    tehsil: item.location.tehsil,
                    district: item.location.districtDisplay,
                    state: item.location.stateDisplay,
                    pincode: item.location.pincode,
                  },
                  { includePincode: true }
                ) || item.location.cityDisplay;

              const catDef = SHOP_CATEGORIES.find((c) => c.id === item.categoryIds[0]);
              const localizedCatLabel = catDef
                ? getLocalizedCategoryLabel(catDef, language).primary
                : item.primaryCategoryLabel;

              return (
                <article
                  key={item.key}
                  onClick={() => handleInspectRetailer(item)}
                  className="bg-white rounded-2xl border border-[#CFE2FF] p-4 shadow-xs hover:border-[#1565C0] transition-colors cursor-pointer flex flex-col justify-between gap-3.5"
                >
                  <div className="flex items-start gap-3.5">
                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden border border-[#CFE2FF] bg-[#EAF3FF]/60 shrink-0 flex items-center justify-center">
                      {shopPhoto ? (
                        <img
                          src={shopPhoto}
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ShopFrontArtwork
                          shopName={item.name}
                          className="w-full h-full object-cover"
                        />
                      )}
                    </div>

                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="text-xs font-semibold text-slate-500 truncate">
                        <span>{isHi ? 'सत्यापित ख़ुदरा दुकान' : 'Verified Retailer Shop'}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="text-[#1565C0]">
                          {isHi ? 'प्रशासक स्वीकृत' : 'Admin Approved'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 min-w-0">
                        <h4 className="font-display font-extrabold text-base text-[#172B4D] truncate">
                          {item.name}
                        </h4>
                        {item.verified && (
                          <BadgeCheck className="w-4 h-4 text-[#1565C0] shrink-0" />
                        )}
                      </div>

                      <p className="text-xs font-medium text-slate-700 line-clamp-2">
                        {localizedCatLabel}
                      </p>

                      <p className="text-xs text-slate-500 flex items-start gap-1.5 leading-snug">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span className="line-clamp-2">
                          {item.address || authenticLocationLine}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 text-slate-600 truncate tabular-nums">
                      <span>{authenticLocationLine}</span>
                      {item.contact && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="font-semibold text-slate-800">{item.contact}</span>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleInspectRetailer(item);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>{t('cityDisc.viewProducts')}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {visibleCount < discovery.items.length && (
            <button
              type="button"
              onClick={() => setVisibleCount((n) => n + 24)}
              className="w-full py-3 rounded-2xl bg-[#EAF3FF] hover:bg-blue-100 border border-[#CFE2FF] text-[#1565C0] font-bold text-xs sm:text-sm cursor-pointer"
            >
              {isHi
                ? `और दुकानें देखें (${discovery.items.length - visibleCount} शेष)`
                : `Show More Shops (${discovery.items.length - visibleCount} remaining)`}
            </button>
          )}
        </>
      )}
    </div>
  );
};
