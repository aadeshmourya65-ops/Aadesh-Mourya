import React, { Suspense, lazy, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  BellRing,
  Building2,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  Compass,
  FileText,
  FolderKanban,
  Grid3X3,
  Headphones,
  Image as ImageIcon,
  Info,
  Loader2,
  MapPin,
  MessageCircle,
  Minus,
  Navigation,
  Package,
  Pencil,
  Phone,
  Plus,
  PlusSquare,
  Receipt,
  Search,
  Settings2,
  Share2,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Star,
  Store,
  Trash2,
  Truck,
  User,
  UserCheck,
  UserPlus,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { useLanguage } from '../i18n';
import {
  AddressSuggestion,
  calculateDistanceKm,
  composeIndianAddressLine,
  formatFullCustomerAddress,
  geocodeAddressViaServer,
  getCachedIndianPincode,
  getCachedReverseGeocode,
  getCurrentBrowserGps,
  IndianPincodeInfo,
  isValidLatLng,
  lookupIndianPincodeViaServer,
  parseFreeformIndianAddress,
  reverseGeocodeViaServer,
  RoadDistanceResult,
  validateCustomerAddressFields,
} from '../utils/geoAndPricing';
import { buildShopSharePayload, shareLinkWithFallback } from '../utils/shareLinks';
import { parseStructuredIndianAddress } from '../utils/indianAddress';
import {
  AppScreen,
  CartItem,
  CustomerProfile,
  MaterialCategory,
  MaterialItem,
  Order,
  ProductVariant,
  Shop,
  UserRole,
} from '../types/opm';
import {
  ConstructionSkylineHero,
  HomeCategoryIllustration,
  HomeCategoryVisualKey,
  HomeHeroConstructionArt,
  MaterialArtwork,
  Nearby15KmPinArt,
  Nearby15KmStorefrontArt,
  ProjectArtwork,
  ShopFrontArtwork,
  UserPortrait,
} from './Illustrations';
const NearbyShopsMap = lazy(() =>
  import('./MapsView').then((m) => ({ default: m.NearbyShopsMap }))
);
import { PanIndiaAddressSearch } from './PanIndiaAddressSearch';
import { hasShopMaterialsSnapshot, hydrateShopMaterialsBatch } from '../services/firestoreService';
import {
  filterShopsByProductQuery,
  isMaterialAvailable,
  normalizeProductQuery,
  searchShopCatalog,
} from '../utils/productSearch';
import customerShoppingHeroWebp from '../assets/images/customer_shopping_hero.webp';
import customerShoppingHeroJpg from '../assets/images/customer_shopping_hero_opt.jpg';
import marketplaceHeroWebp from '../assets/images/marketplace_hero_banner.webp';
import marketplaceHeroJpg from '../assets/images/marketplace_hero_banner_opt.jpg';
import { LocationPinPickerMap, LocationPinSource } from './LocationPinPickerMap';
import {
  formatAuthenticLocationLabel,
  getRetailerOwnerImage,
  getRetailerShopImage,
  isApprovedActiveRetailer,
} from '../utils/businessRoleGuards';
import { resolveStoredProductGstPricing } from '../utils/gstCalculator';
import {
  getCartLineKey,
  getProductVariantsList,
  resolveEffectiveVariantPricing,
  resolveEffectiveVariantStock,
} from '../utils/productVariants';
import { getProductGalleryUrls, getProductListingThumbnailUrl } from '../utils/universalProductCategory';
import { preloadImageUrls } from '../utils/imageCache';
import { CachedImage } from './CachedImage';
import { ProductDetailsModal } from './ProductDetailsModal';

interface HomeDashboardProps {
  role: UserRole;
  userName: string;
  myShop?: Shop;
  customerProfile: CustomerProfile;
  gpsDenied?: boolean;
  gpsNotice?: string;
  onUpdateCustomerLocation: (patch: Partial<CustomerProfile>) => void;
  onUpdateShopLocation?: (patch: {
    lat: number;
    lng: number;
    address?: string;
    villageLocality?: string;
    town?: string;
    city?: string;
    tehsil?: string;
    district?: string;
    state?: string;
    pincode?: string;
    country?: string;
    locationSource?: LocationPinSource;
  }) => Promise<void> | void;
  projectsCount: number;
  ordersCount: number;
  walletBalance: number;
  pendingOrder?: Order;
  nearbyShops: Shop[];
  liveMaterialShopIds?: Set<string>;
  cart?: CartItem[];
  shopsLoading?: boolean;
  shopsError?: string | null;
  roadDistanceLoading?: boolean;
  roadDistanceError?: string | null;
  isAuthorizedAdmin?: boolean;
  onNavigate: (screen: AppScreen) => void;
  onSelectShop: (shop: Shop) => void;
  onAddProductToCart?: (
    product: MaterialItem,
    quantity: number,
    shop: Shop,
    variant?: ProductVariant
  ) => void;
  onQuickBuyProduct?: (
    product: MaterialItem,
    quantity: number,
    shop: Shop,
    variant?: ProductVariant
  ) => void;
  onOpenNewOrderModal: () => void;
  onShowSupport: () => void;
  onSelectDiscoveryCategory?: (categoryId: string) => void;
  onEditMaterial?: (mat: MaterialItem) => void;
  onDeleteMaterial?: (mat: MaterialItem) => Promise<void> | void;
}

const CUSTOMER_HOME_CATEGORY_TILES: Array<{
  id: string;
  categoryId: string;
  visualKey: HomeCategoryVisualKey;
  labelHi: string;
  labelEn: string;
}> = [
  {
    id: 'cat-building',
    categoryId: 'building_material',
    visualKey: 'building_material',
    labelHi: 'निर्माण सामग्री',
    labelEn: 'Building',
  },
  {
    id: 'cat-produce',
    categoryId: 'vegetable',
    visualKey: 'produce',
    labelHi: 'सब्जी और फल',
    labelEn: 'Veg & Fruit',
  },
  {
    id: 'cat-food',
    categoryId: 'restaurant',
    visualKey: 'restaurant',
    labelHi: 'रेस्टोरेंट / खाना',
    labelEn: 'Food & Meals',
  },
  {
    id: 'cat-kirana',
    categoryId: 'kirana',
    visualKey: 'kirana',
    labelHi: 'किराना',
    labelEn: 'Kirana',
  },
  {
    id: 'cat-clothing',
    categoryId: 'clothing',
    visualKey: 'clothing',
    labelHi: 'कपड़े',
    labelEn: 'Clothing',
  },
  {
    id: 'cat-electronics',
    categoryId: 'electronics',
    visualKey: 'electronics',
    labelHi: 'इलेक्ट्रॉनिक्स',
    labelEn: 'Electronics',
  },
  {
    id: 'cat-hardware',
    categoryId: 'hardware',
    visualKey: 'hardware',
    labelHi: 'हार्डवेयर',
    labelEn: 'Hardware',
  },
  {
    id: 'cat-furniture',
    categoryId: 'furniture',
    visualKey: 'furniture',
    labelHi: 'फ़र्नीचर',
    labelEn: 'Furniture',
  },
  {
    id: 'cat-steel',
    categoryId: 'building_material',
    visualKey: 'steel',
    labelHi: 'स्टील / आयरन',
    labelEn: 'Steel & Iron',
  },
  {
    id: 'cat-more',
    categoryId: 'all',
    visualKey: 'more',
    labelHi: 'और भी कैटेगरी',
    labelEn: 'More',
  },
];

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  role,
  userName,
  myShop,
  customerProfile,
  onUpdateShopLocation,
  projectsCount,
  ordersCount,
  walletBalance,
  pendingOrder,
  nearbyShops,
  liveMaterialShopIds,
  cart = [],
  shopsLoading = false,
  shopsError = null,
  roadDistanceLoading = false,
  roadDistanceError = null,
  onNavigate,
  onSelectShop,
  onAddProductToCart,
  onQuickBuyProduct,
  onOpenNewOrderModal,
  onShowSupport,
  onSelectDiscoveryCategory,
  onEditMaterial,
  onDeleteMaterial,
}) => {
  const { isHi, t } = useLanguage();
  const isRetailer = role === 'retailer';
  const [heroSlide, setHeroSlide] = useState(0);
  const heroTouchStartX = useRef<number | null>(null);
  const [shopLocBusy, setShopLocBusy] = useState(false);
  const [shopLocMsg, setShopLocMsg] = useState('');
  const [confirmDeleteMatId, setConfirmDeleteMatId] = useState<string | null>(null);
  const [deletingMatId, setDeletingMatId] = useState<string | null>(null);
  const [retailerSearch, setRetailerSearch] = useState('');
  const deferredRetailerSearch = useDeferredValue(retailerSearch);
  const [retailerMatLimit, setRetailerMatLimit] = useState(12);
  const [inspectedHomeProduct, setInspectedHomeProduct] = useState<{
    product: MaterialItem;
    shop: Shop;
  } | null>(null);
  const [homeHydratedByShop, setHomeHydratedByShop] = useState<Record<string, MaterialItem[]>>({});
  const [homeProductQuery, setHomeProductQuery] = useState('');
  const deferredHomeProductQuery = useDeferredValue(homeProductQuery);
  const [homeCategoryFilter, setHomeCategoryFilter] = useState<string>('All');
  const [homeProductLimit, setHomeProductLimit] = useState(12);
  const [showEditLocModal, setShowEditLocModal] = useState(false);
  const [locVillage, setLocVillage] = useState('');
  const [locTown, setLocTown] = useState('');
  const [locTehsil, setLocTehsil] = useState('');
  const [locDistrict, setLocDistrict] = useState('');
  const [locState, setLocState] = useState('');
  const [locPin, setLocPin] = useState('');
  const [locCountry, setLocCountry] = useState('India');
  const [locAddress, setLocAddress] = useState('');
  const [locLat, setLocLat] = useState(0);
  const [locLng, setLocLng] = useState(0);
  const [locSource, setLocSource] = useState<LocationPinSource>('geocoded-address');
  const [locNeedsPinConfirm, setLocNeedsPinConfirm] = useState(false);
  const [locGeoCandidates, setLocGeoCandidates] = useState<AddressSuggestion[]>([]);
  const [locErr, setLocErr] = useState('');
  const [locSaving, setLocSaving] = useState(false);
  const [locGpsBusy, setLocGpsBusy] = useState(false);

  useEffect(() => {
    setRetailerMatLimit(12);
  }, [myShop?.id, deferredRetailerSearch]);

  useEffect(() => {
    setHomeProductLimit(12);
  }, [deferredHomeProductQuery, homeCategoryFilter]);

  useEffect(() => {
    if (isRetailer || !customerProfile.locationConfirmed || nearbyShops.length === 0) return;
    const uncachedIds = nearbyShops
      .filter(
        (s) =>
          isApprovedActiveRetailer(s) &&
          !liveMaterialShopIds?.has(s.id) &&
          !hasShopMaterialsSnapshot(s.id) &&
          !(s.id in homeHydratedByShop) &&
          (!Array.isArray(s.materials) || s.materials.length === 0)
      )
      .slice(0, 12)
      .map((s) => s.id);
    if (uncachedIds.length === 0) return;
    let cancelled = false;
    void hydrateShopMaterialsBatch(uncachedIds)
      .then((fetchedMap) => {
        if (cancelled || fetchedMap.size === 0) return;
        setHomeHydratedByShop((prev) => {
          const next = { ...prev };
          fetchedMap.forEach((items, id) => {
            next[id] = items;
          });
          return next;
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [
    isRetailer,
    customerProfile.locationConfirmed,
    nearbyShops,
    liveMaterialShopIds,
    homeHydratedByShop,
  ]);

  useEffect(() => {
    if (isRetailer || nearbyShops.length === 0) return;
    const urls: string[] = [];
    for (const shop of nearbyShops.slice(0, 6)) {
      const shopImg = getRetailerShopImage(shop);
      if (shopImg) urls.push(shopImg);
      const mats =
        Array.isArray(shop.materials) && shop.materials.length > 0
          ? shop.materials
          : (homeHydratedByShop[shop.id] ?? []);
      for (const item of mats) {
        if (urls.length >= 12) break;
        const thumb = getProductListingThumbnailUrl(item);
        if (thumb) urls.push(thumb);
      }
      if (urls.length >= 12) break;
    }
    if (urls.length > 0) {
      preloadImageUrls(urls);
    }
  }, [isRetailer, nearbyShops, homeHydratedByShop]);

  const openEditShopLocationModal = () => {
    if (!myShop) return;
    setLocVillage(myShop.villageLocality || '');
    setLocTown(myShop.town || myShop.city || '');
    setLocTehsil(myShop.tehsil || '');
    setLocDistrict(myShop.district || '');
    setLocState(myShop.state || '');
    setLocPin(myShop.pincode || '');
    setLocCountry(myShop.country || 'India');
    setLocAddress(myShop.address || '');
    setLocLat(isValidLatLng(myShop.lat, myShop.lng) ? myShop.lat : 0);
    setLocLng(isValidLatLng(myShop.lat, myShop.lng) ? myShop.lng : 0);
    setLocSource(
      myShop.locationSource && myShop.locationSource !== 'pincode-centroid'
        ? myShop.locationSource
        : isValidLatLng(myShop.lat, myShop.lng)
          ? 'geocoded-address'
          : 'map-pin'
    );
    setLocNeedsPinConfirm(false);
    setLocGeoCandidates([]);
    setLocErr('');
    setShowEditLocModal(true);
  };

  const handleModalLiveGps = async () => {
    setLocErr('');
    setLocGpsBusy(true);
    try {
      const gps = await getCurrentBrowserGps();
      setLocLat(gps.lat);
      setLocLng(gps.lng);
      setLocSource('gps');
      setLocNeedsPinConfirm(false);
      setLocGeoCandidates([]);
      const rev = await reverseGeocodeViaServer(gps.lat, gps.lng).catch(() => null);
      if (rev) {
        if (rev.villageLocality) setLocVillage(rev.villageLocality);
        if (rev.town || rev.city) setLocTown(rev.town || rev.city);
        if (rev.tehsil) setLocTehsil(rev.tehsil);
        if (rev.district) setLocDistrict(rev.district);
        if (rev.state) setLocState(rev.state);
        if (rev.pincode) setLocPin(rev.pincode);
        if (rev.addressLine1 || rev.formattedAddress) {
          setLocAddress(rev.addressLine1 || rev.formattedAddress);
        }
      }
    } catch (err) {
      setLocErr(err instanceof Error ? err.message : t('auth.errNetwork'));
    } finally {
      setLocGpsBusy(false);
    }
  };

  const handleModalSelectSuggestion = (item: AddressSuggestion) => {
    setLocErr('');
    setLocGeoCandidates([]);
    const requiresConfirm = Boolean(item.requiresPinConfirmation || item.matchPrecision === 'coarse');
    setLocNeedsPinConfirm(requiresConfirm);
    if (item.addressLine1 || item.formatted) {
      setLocAddress(item.addressLine1 || item.formatted);
    }
    if (item.villageLocality) {
      setLocVillage(item.villageLocality);
    } else if (item.city) {
      setLocVillage((prev) => prev || item.city);
    }
    if (item.town || item.city) {
      setLocTown(item.town || item.city);
    }
    if (item.tehsil) setLocTehsil(item.tehsil);
    if (item.district) setLocDistrict(item.district);
    if (item.state) setLocState(item.state);
    if (item.pincode) setLocPin(item.pincode);
    setLocLat(item.lat);
    setLocLng(item.lng);
    setLocSource('geocoded-address');
  };

  const handleModalSearchCompleteAddress = async (rawQuery: string) => {
    const parsed = parseStructuredIndianAddress(rawQuery);
    if (parsed.isPinOnly) {
      setLocErr('Please enter your complete shop address (village/market, town, district) rather than PIN code alone.');
      return;
    }
    const villageVal = parsed.villageOrMohalla || locVillage.trim();
    const townVal = parsed.nearbyTown || locTown.trim();
    const tehsilVal = parsed.tehsil || locTehsil.trim();
    const districtVal = parsed.district || locDistrict.trim();
    const stateVal = parsed.state || locState.trim();
    const pinVal = parsed.pincode || locPin.trim();
    const addrText = parsed.cleanedPlaceQuery || rawQuery.trim();

    if (parsed.villageOrMohalla) setLocVillage(parsed.villageOrMohalla);
    if (parsed.nearbyTown) setLocTown(parsed.nearbyTown);
    if (parsed.tehsil) setLocTehsil(parsed.tehsil);
    if (parsed.district) setLocDistrict(parsed.district);
    if (parsed.state) setLocState(parsed.state);
    if (parsed.pincode) setLocPin(parsed.pincode);
    setLocAddress(rawQuery.trim());

    setLocErr('');
    setLocGpsBusy(true);
    try {
      const geo = await geocodeAddressViaServer({
        address: addrText,
        city: villageVal || townVal || tehsilVal || districtVal,
        tehsil: tehsilVal,
        district: districtVal,
        state: stateVal,
        pincode: pinVal,
      });
      setLocLat(geo.lat);
      setLocLng(geo.lng);
      setLocSource('geocoded-address');
      if (geo.villageLocality && !villageVal) setLocVillage(geo.villageLocality);
      if ((geo.town || geo.city) && !townVal) setLocTown(geo.town || geo.city || '');
      if (geo.tehsil && !tehsilVal) setLocTehsil(geo.tehsil);
      if (geo.district && !districtVal) setLocDistrict(geo.district);
      if (geo.state && !stateVal) setLocState(geo.state);
      if (geo.pincode && !pinVal) setLocPin(geo.pincode);
      const list = Array.isArray(geo.candidates) ? geo.candidates : [];
      setLocGeoCandidates(list.length > 1 ? list : []);
      const requiresConfirm = Boolean(geo.requiresPinConfirmation || geo.precision === 'coarse');
      setLocNeedsPinConfirm(requiresConfirm);
      if (requiresConfirm || list.length > 1) {
        setLocErr(
          geo.warning ||
            'Confirm the matching shop location below or drag & confirm your exact shop pin on the map.'
        );
      }
    } catch (err) {
      setLocErr(err instanceof Error ? err.message : 'Unable to locate address.');
    } finally {
      setLocGpsBusy(false);
    }
  };

  const handleModalFindOnMap = async () => {
    const primaryCity = locTown.trim() || locVillage.trim();
    if (!primaryCity && !locDistrict.trim() && !locAddress.trim()) {
      setLocErr('Please enter Village / Town / Locality or District name to search on map.');
      return;
    }
    setLocErr('');
    setLocGpsBusy(true);
    try {
      const geo = await geocodeAddressViaServer({
        address: [locAddress.trim(), locVillage.trim(), locTown.trim()].filter(Boolean).join(', '),
        city: primaryCity || locDistrict.trim(),
        tehsil: locTehsil.trim(),
        district: locDistrict.trim(),
        state: locState.trim(),
        pincode: locPin.trim(),
      });
      setLocLat(geo.lat);
      setLocLng(geo.lng);
      setLocSource('geocoded-address');
      if (geo.city && !locTown.trim()) setLocTown(geo.city);
      if (geo.tehsil && !locTehsil.trim()) setLocTehsil(geo.tehsil);
      if (geo.district && !locDistrict.trim()) setLocDistrict(geo.district);
      if (geo.state && !locState.trim()) setLocState(geo.state);
      if (geo.pincode && !locPin.trim()) setLocPin(geo.pincode);
      const list = Array.isArray(geo.candidates) ? geo.candidates : [];
      setLocGeoCandidates(list.length > 1 ? list : []);
      const requiresConfirm = Boolean(geo.requiresPinConfirmation || geo.precision === 'coarse');
      setLocNeedsPinConfirm(requiresConfirm);
      if (requiresConfirm) {
        setLocErr('Approximate match found. Pick the closest result or drag & confirm your shop pin on the map.');
      }
    } catch (err) {
      setLocErr(err instanceof Error ? err.message : 'Unable to locate address.');
    } finally {
      setLocGpsBusy(false);
    }
  };

  const handleSaveShopLocationModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myShop || !onUpdateShopLocation) return;
    const primaryCity = locTown.trim() || locVillage.trim();
    if (!primaryCity || !locDistrict.trim() || !locState.trim()) {
      setLocErr('Please enter Village/Town/City, District, and State.');
      return;
    }
    if (locPin.trim() && !/^[1-9]\d{5}$/.test(locPin.trim())) {
      setLocErr('Optional PIN code must be 6 digits (e.g. 243501).');
      return;
    }
    setLocErr('');
    setLocSaving(true);
    try {
      let finalLat = locLat;
      let finalLng = locLng;
      let finalSource: LocationPinSource =
        locSource === 'pincode-centroid' ? 'geocoded-address' : locSource;
      if (!isValidLatLng(finalLat, finalLng)) {
        const geo = await geocodeAddressViaServer({
          address: [locAddress.trim(), locVillage.trim(), locTown.trim()].filter(Boolean).join(', '),
          city: primaryCity,
          tehsil: locTehsil.trim(),
          district: locDistrict.trim(),
          state: locState.trim(),
          pincode: locPin.trim(),
        });
        finalLat = geo.lat;
        finalLng = geo.lng;
        finalSource = 'geocoded-address';
        if (geo.requiresPinConfirmation || geo.precision === 'coarse') {
          setLocLat(finalLat);
          setLocLng(finalLng);
          setLocSource('geocoded-address');
          setLocGeoCandidates(Array.isArray(geo.candidates) ? geo.candidates : []);
          setLocNeedsPinConfirm(true);
          setLocErr('Approximate location found. Please drag & confirm the exact shop pin on the map before saving.');
          setLocSaving(false);
          return;
        }
      }
      if (locNeedsPinConfirm && finalSource !== 'gps' && finalSource !== 'map-pin') {
        setLocErr('Please drag the pin to your exact shop spot or tap Confirm Pin before saving.');
        setLocSaving(false);
        return;
      }
      await onUpdateShopLocation({
        lat: finalLat,
        lng: finalLng,
        address:
          locAddress.trim() ||
          [locVillage.trim(), locTown.trim(), locDistrict.trim()].filter(Boolean).join(', '),
        villageLocality: locVillage.trim() || undefined,
        town: locTown.trim() || undefined,
        city: primaryCity,
        tehsil: locTehsil.trim() || undefined,
        district: locDistrict.trim(),
        state: locState.trim(),
        pincode: locPin.trim(),
        country: locCountry.trim() || 'India',
        locationSource: finalSource,
      });
      setShopLocMsg(t('home.shopGpsUpdatedToast'));
      setShowEditLocModal(false);
    } catch (err) {
      setLocErr(err instanceof Error ? err.message : t('auth.errNetwork'));
    } finally {
      setLocSaving(false);
    }
  };

  const handleUpdateMyShopGps = async () => {
    if (!myShop || !onUpdateShopLocation) return;
    setShopLocMsg('');
    setShopLocBusy(true);
    try {
      const gps = await getCurrentBrowserGps();
      const cachedRev = getCachedReverseGeocode(gps.lat, gps.lng);
      await onUpdateShopLocation({
        lat: gps.lat,
        lng: gps.lng,
        villageLocality: myShop.villageLocality,
        town: myShop.town || cachedRev?.city || myShop.city,
        city: myShop.villageLocality || myShop.town || cachedRev?.city || myShop.city,
        tehsil: myShop.tehsil,
        district: cachedRev?.district || myShop.district,
        state: cachedRev?.state || myShop.state,
        pincode: cachedRev?.pincode || myShop.pincode,
        country: myShop.country || 'India',
        locationSource: 'gps',
      });
      setShopLocMsg(t('home.shopGpsUpdatedToast'));
      setShopLocBusy(false);

      if (!cachedRev) {
        void reverseGeocodeViaServer(gps.lat, gps.lng)
          .then((rev) => {
            if (!rev.city && !rev.state && !rev.pincode && !rev.district) return;
            return onUpdateShopLocation({
              lat: gps.lat,
              lng: gps.lng,
              villageLocality: myShop.villageLocality,
              town: myShop.town || rev.city || myShop.city,
              city: myShop.villageLocality || myShop.town || rev.city || myShop.city,
              tehsil: myShop.tehsil,
              district: rev.district || myShop.district,
              state: rev.state || myShop.state,
              pincode: rev.pincode || myShop.pincode,
              country: myShop.country || 'India',
              locationSource: 'gps',
            });
          })
          .catch(() => undefined);
      }
    } catch (err) {
      setShopLocMsg(err instanceof Error ? err.message : t('auth.errNetwork'));
      setShopLocBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Pending Order Alert for Retailer */}
      {isRetailer && pendingOrder && (
        <button
          type="button"
          onClick={onOpenNewOrderModal}
          className="w-full text-left bg-gradient-to-r from-emerald-600 to-teal-600 text-white rounded-2xl p-4 shadow-md flex items-center justify-between gap-4 hover:brightness-105 transition cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="font-display font-bold text-sm truncate">
                {t('home.orderNotifTitle', {
                  id: pendingOrder.id,
                  amount: pendingOrder.totalAmount.toLocaleString('en-IN'),
                })}
              </p>
              <p className="text-xs text-emerald-50 truncate">
                {pendingOrder.customerName} · {pendingOrder.items.map((i) => `${i.name} ${i.quantityLabel}`).join(', ')}
              </p>
              <p className="text-[11px] text-emerald-100 truncate">
                {pendingOrder.deliveryAddress}
              </p>
            </div>
          </div>
          <span className="shrink-0 bg-white text-emerald-700 text-xs font-bold px-3 py-1.5 rounded-xl">
            {t('home.applyAndBill')}
          </span>
        </button>
      )}

      {/* Hero Banner */}
      {isRetailer ? (
        <>
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#0C4DA2] via-[#135DC2] to-[#0077E6] text-white shadow-md">
            <div className="grid grid-cols-12 items-center">
              <div className="col-span-7 p-5 sm:p-7 space-y-2">
                <p className="text-[11px] font-semibold text-sky-200">
                  {t('home.shopOwnerPrefix', { name: userName })}
                </p>
                <h2 className="font-display font-extrabold text-xl sm:text-2xl lg:text-3xl leading-tight text-balance">
                  {myShop?.name ?? t('home.yourShop')}{' '}
                  <span className="text-[#FACC15]">{t('home.storefront')}</span>
                </h2>
                <p className="hidden sm:block text-xs sm:text-sm text-sky-100 max-w-md">
                  {t('home.retailerHeroSub', {
                    range: myShop?.coverageAreaKm ?? 15,
                    f5: myShop?.fare5Km ?? 50,
                    f10: myShop?.fare10Km ?? 100,
                    f15: myShop?.fare15Km ?? 150,
                  })}
                </p>
                <div className="pt-1 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('add-material')}
                    className="inline-flex items-center gap-2 bg-[#FACC15] hover:bg-amber-300 text-slate-900 font-bold text-xs sm:text-sm px-4 py-2 rounded-xl shadow-sm cursor-pointer"
                  >
                    <span>{t('home.addProductBtn')}</span>
                  </button>
                  {myShop && (
                    <button
                      type="button"
                      onClick={() => onSelectShop(myShop)}
                      className="inline-flex items-center gap-1.5 bg-white/15 hover:bg-white/25 text-white font-bold text-xs sm:text-sm px-3.5 py-2 rounded-xl cursor-pointer"
                    >
                      <span>{t('home.myIgShopBtn')}</span>
                    </button>
                  )}
                </div>
              </div>
              <div className="col-span-5 h-36 sm:h-48 relative overflow-hidden">
                {myShop?.shopPhoto ? (
                  <CachedImage src={myShop.shopPhoto} alt={myShop.name} priority className="w-full h-full object-cover" />
                ) : (
                  <ProjectArtwork type="dream-home" className="w-full h-full object-cover" />
                )}
              </div>
            </div>
          </div>

          {/* 3 Summary Stat Tiles */}
          <div className="grid grid-cols-3 gap-3 sm:gap-4">
            <button
              type="button"
              onClick={() => onNavigate('add-material')}
              className="bg-sky-50 hover:bg-sky-100/80 border border-sky-200/80 rounded-2xl p-3.5 sm:p-4 text-center transition-colors cursor-pointer"
            >
              <div className="w-9 h-9 mx-auto rounded-xl bg-blue-600 text-white flex items-center justify-center mb-2 shadow-sm">
                <Package className="w-4 h-4" />
              </div>
              <div className="text-[11px] sm:text-xs font-semibold text-slate-600">{t('home.myProducts')}</div>
              <div className="font-display font-extrabold text-lg sm:text-2xl text-slate-900 tabular-nums mt-0.5">
                {myShop?.materials.length ?? 0}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('orders-list')}
              className="bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-200/80 rounded-2xl p-3.5 sm:p-4 text-center transition-colors cursor-pointer"
            >
              <div className="w-9 h-9 mx-auto rounded-xl bg-emerald-600 text-white flex items-center justify-center mb-2 shadow-sm">
                <ShoppingBag className="w-4 h-4" />
              </div>
              <div className="text-[11px] sm:text-xs font-semibold text-slate-600">{t('home.myOrders')}</div>
              <div className="font-display font-extrabold text-lg sm:text-2xl text-slate-900 tabular-nums mt-0.5">
                {ordersCount}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('wallet')}
              className="bg-amber-50 hover:bg-amber-100/80 border border-amber-200/80 rounded-2xl p-3.5 sm:p-4 text-center transition-colors cursor-pointer"
            >
              <div className="w-9 h-9 mx-auto rounded-xl bg-orange-500 text-white flex items-center justify-center mb-2 shadow-sm">
                <Wallet className="w-4 h-4" />
              </div>
              <div className="text-[11px] sm:text-xs font-semibold text-slate-600">{t('home.myWallet')}</div>
              <div className="font-display font-extrabold text-base sm:text-2xl text-slate-900 tabular-nums mt-0.5">
                ₹{walletBalance.toLocaleString('en-IN')}
              </div>
            </button>
          </div>

          {/* Quick Services */}
          <section className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 shadow-sm">
            <h3 className="font-display font-bold text-slate-900 text-base mb-3.5">{t('home.quickServices')}</h3>
            <div className="grid gap-2.5 sm:gap-4 grid-cols-3 sm:grid-cols-6">
              <button
                type="button"
                onClick={() => onNavigate('add-material')}
                className="flex flex-col items-center gap-2 p-2.5 rounded-2xl bg-indigo-50/70 hover:bg-indigo-100/80 transition-colors cursor-pointer"
              >
                <span className="w-11 h-11 rounded-2xl bg-[#2800B8] text-white flex items-center justify-center shadow-sm">
                  <PlusSquare className="w-5 h-5" />
                </span>
                <span className="text-[11px] sm:text-xs font-bold text-slate-800 text-center leading-tight">
                  {t('home.quickAddProduct')}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('retailer-distributors')}
                className="flex flex-col items-center gap-2 p-2.5 rounded-2xl bg-emerald-50/80 hover:bg-emerald-100/90 border border-emerald-200/70 transition-colors cursor-pointer"
              >
                <span className="w-11 h-11 rounded-2xl bg-emerald-700 text-white flex items-center justify-center shadow-sm">
                  <Building2 className="w-5 h-5" />
                </span>
                <span className="text-[11px] sm:text-xs font-bold text-emerald-950 text-center leading-tight">
                  Browse Distributors & Order
                </span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('projects')}
                className="flex flex-col items-center gap-2 p-2.5 rounded-2xl bg-sky-50/70 hover:bg-sky-100/80 transition-colors cursor-pointer"
              >
                <span className="w-11 h-11 rounded-2xl bg-[#0066FF] text-white flex items-center justify-center shadow-sm">
                  <FolderKanban className="w-5 h-5" />
                </span>
                <span className="text-[11px] sm:text-xs font-bold text-slate-800 text-center leading-tight">
                  {t('home.quickMyProjects')}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('rental-service')}
                className="flex flex-col items-center gap-2 p-2.5 rounded-2xl bg-blue-50/70 hover:bg-blue-100/80 transition-colors cursor-pointer"
              >
                <span className="w-11 h-11 rounded-2xl bg-[#0066FF] text-white flex items-center justify-center shadow-sm">
                  <Truck className="w-5 h-5" />
                </span>
                <span className="text-[11px] sm:text-xs font-bold text-slate-800 text-center leading-tight">
                  {t('home.quickFareRange')}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('track-order')}
                className="flex flex-col items-center gap-2 p-2.5 rounded-2xl bg-violet-50/70 hover:bg-violet-100/80 transition-colors cursor-pointer"
              >
                <span className="w-11 h-11 rounded-2xl bg-indigo-700 text-white flex items-center justify-center shadow-sm">
                  <Navigation className="w-5 h-5" />
                </span>
                <span className="text-[11px] sm:text-xs font-bold text-slate-800 text-center leading-tight">
                  {t('home.quickTrackOrder')}
                </span>
              </button>
              <button
                type="button"
                onClick={onShowSupport}
                className="flex flex-col items-center gap-2 p-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200/80 transition-colors cursor-pointer"
              >
                <span className="w-11 h-11 rounded-2xl bg-slate-800 text-white flex items-center justify-center shadow-sm">
                  <Headphones className="w-5 h-5" />
                </span>
                <span className="text-[11px] sm:text-xs font-bold text-slate-800 text-center leading-tight">
                  {t('home.quickSupport')}
                </span>
              </button>
            </div>
          </section>
        </>
      ) : (
        <>
          {/* CUSTOMER HOME HERO CAROUSEL */}
          {(() => {
            const slides = [
              {
                key: 'main',
                titlePrefix: 'OPM',
                titleAccent: 'MART',
                subtitle: isHi ? 'आपका स्थानीय मार्केटप्लेस' : 'Your Local Marketplace',
                pillText: 'Build • Buy • Grow',
                bandText: isHi
                  ? 'Building Materials से लेकर रोज़मर्रा के सामान तक'
                  : 'From Building Materials to Daily Essentials',
                ctaLabel: isHi ? 'Shop Now' : 'Shop Now',
                onCta: () => onNavigate('nearby-shops'),
                bgClass: 'from-[#CBE5FF] via-[#DFEEFF] to-[#B7DAFF]',
                visual: 'construction' as const,
              },
              {
                key: 'grocery',
                titlePrefix: 'OPM',
                titleAccent: 'FRESH',
                subtitle: isHi ? 'ताज़ा किराना, फल व सब्ज़ी' : 'Grocery, Produce & Daily Needs',
                pillText: isHi ? 'सीधे स्थानीय दुकानों से' : 'Direct from Local Shops',
                bandText: isHi
                  ? 'दाल, आटा, सब्ज़ी और किराना अब मिनटों में ऑर्डर करें'
                  : 'Order groceries, fresh produce, and staples within 15 km',
                ctaLabel: isHi ? 'किराना देखें' : 'Browse Grocery',
                onCta: () =>
                  onSelectDiscoveryCategory
                    ? onSelectDiscoveryCategory('kirana')
                    : onNavigate('city-discovery'),
                bgClass: 'from-[#DBEAFE] via-[#E8F4FF] to-[#BAE6FD]',
                visual: 'marketplace' as const,
              },
              {
                key: 'shops15km',
                titlePrefix: '15 KM',
                titleAccent: 'EXPRESS',
                subtitle: isHi ? 'नज़दीकी सत्यापित दुकानें' : 'Verified Neighborhood Stores',
                pillText: isHi ? `${nearbyShops.length} नज़दीकी दुकानें सक्रिय` : `${nearbyShops.length} Nearby Shops Ready`,
                bandText: isHi
                  ? 'अपने शहर और मोहल्ले की असली दुकानों से पक्के बिल के साथ खरीदें'
                  : 'Shop from verified stores near your live GPS & delivery pin',
                ctaLabel: isHi ? 'दुकानें खोलें' : 'Explore Shops',
                onCta: () => onNavigate('nearby-shops'),
                bgClass: 'from-[#EFF6FF] via-[#DCEBFF] to-[#C7DFFE]',
                visual: 'shopping' as const,
              },
              {
                key: 'projects',
                titlePrefix: 'MY',
                titleAccent: 'PROJECTS',
                subtitle: isHi ? 'घर व दुकान निर्माण प्लानर' : 'Home & Site Supply Lists',
                pillText: isHi ? 'सीमेंट • ईंट • सरिया' : 'Cement • Bricks • Steel',
                bandText: isHi
                  ? 'अपने निर्माण प्रोजेक्ट की पूरी सामग्री एक साथ कंपेयर और ऑर्डर करें'
                  : 'Organize construction & renovation materials in one place',
                ctaLabel: isHi ? 'प्रोजेक्ट्स खोलें' : 'Open Projects',
                onCta: () => onNavigate('projects'),
                bgClass: 'from-[#E0F2FE] via-[#DBEAFE] to-[#BFDBFE]',
                visual: 'construction' as const,
              },
              {
                key: 'orders',
                titlePrefix: 'GST',
                titleAccent: 'VERIFIED',
                subtitle: isHi ? 'पक्का बिल व लाइव ट्रैकिंग' : 'GST Invoice & Live Tracking',
                pillText: isHi ? 'सुरक्षित वॉलेट व कैश पेमेंट' : 'Safe Wallet & COD',
                bandText: isHi
                  ? 'हर ऑर्डर का डिजिटल जीएसटी बिल और लाइव डिलीवरी अपडेट पाएँ'
                  : 'Download GST invoices and track every order in real time',
                ctaLabel: isHi ? 'मेरे ऑर्डर' : 'Track Orders',
                onCta: () => onNavigate('orders-list'),
                bgClass: 'from-[#EAF3FF] via-[#DBEAFE] to-[#CFE2FF]',
                visual: 'marketplace' as const,
              },
            ];
            const active = slides[heroSlide] ?? slides[0];
            return (
              <div className="space-y-2">
                <div
                  onTouchStart={(e) => {
                    heroTouchStartX.current = e.touches[0]?.clientX ?? null;
                  }}
                  onTouchEnd={(e) => {
                    if (heroTouchStartX.current === null) return;
                    const delta = (e.changedTouches[0]?.clientX ?? 0) - heroTouchStartX.current;
                    heroTouchStartX.current = null;
                    if (Math.abs(delta) > 38) {
                      setHeroSlide((prev) =>
                        delta < 0
                          ? (prev + 1) % slides.length
                          : (prev - 1 + slides.length) % slides.length
                      );
                    }
                  }}
                  className={`relative overflow-hidden rounded-2xl sm:rounded-3xl bg-gradient-to-r ${active.bgClass} border border-blue-200/80 shadow-sm`}
                >
                  <div className="grid grid-cols-12 items-stretch min-h-[156px] sm:min-h-[192px]">
                    <div className="col-span-7 sm:col-span-7 px-3.5 py-3.5 sm:px-6 sm:py-5 flex flex-col justify-center items-start gap-1.5 z-10">
                      <div className="leading-tight">
                        <h2 className="font-display font-black tracking-tight text-2xl sm:text-3xl text-[#0D3C9B]">
                          {active.titlePrefix}{' '}
                          <span className="text-[#0B47B8]">{active.titleAccent}</span>
                        </h2>
                        <p className="font-display font-extrabold text-xs sm:text-sm text-[#0F2C6B]">
                          {active.subtitle}
                        </p>
                      </div>

                      <div className="inline-block bg-[#FDE047] text-slate-900 font-display font-extrabold text-[11px] sm:text-xs px-2.5 py-0.5 rounded-lg shadow-2xs">
                        {active.pillText}
                      </div>

                      <div className="bg-[#0B47B8] text-white font-semibold text-[10px] sm:text-xs px-2.5 py-1.5 rounded-lg leading-snug max-w-[210px] sm:max-w-xs shadow-2xs">
                        {active.bandText}
                      </div>

                      <button
                        type="button"
                        onClick={active.onCta}
                        className="mt-0.5 inline-flex items-center gap-1.5 bg-[#0A369D] hover:bg-[#082A7C] text-white font-display font-bold text-xs sm:text-sm px-3.5 py-1.5 sm:px-4 sm:py-2 rounded-full shadow-sm transition-transform active:scale-[0.98] cursor-pointer"
                      >
                        <span>{active.ctaLabel}</span>
                        <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                      </button>
                    </div>

                    <div className="col-span-5 relative overflow-hidden flex items-end justify-end">
                      {active.visual === 'construction' ? (
                        <HomeHeroConstructionArt className="w-full h-full object-cover object-right" />
                      ) : active.visual === 'marketplace' ? (
                        <>
                          <picture className="block w-full h-full">
                            <source srcSet={marketplaceHeroWebp} type="image/webp" />
                            <img
                              src={marketplaceHeroJpg}
                              alt="OPM MART All India Marketplace"
                              loading="eager"
                              decoding="async"
                              className="w-full h-full object-cover object-center"
                            />
                          </picture>
                          <div className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-[#DBEAFE] to-transparent" />
                        </>
                      ) : (
                        <>
                          <picture className="block w-full h-full">
                            <source srcSet={customerShoppingHeroWebp} type="image/webp" />
                            <img
                              src={customerShoppingHeroJpg}
                              alt="Happy customer shopping on OPM MART"
                              loading="eager"
                              decoding="async"
                              className="w-full h-full object-cover object-[72%_18%]"
                            />
                          </picture>
                          <div className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-[#EFF6FF] to-transparent" />
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Carousel Dots */}
                <div className="flex items-center justify-center gap-1.5" role="tablist" aria-label="Promotional slides">
                  {slides.map((s, idx) => (
                    <button
                      key={s.key}
                      type="button"
                      role="tab"
                      aria-selected={heroSlide === idx}
                      aria-label={`Slide ${idx + 1}`}
                      onClick={() => setHeroSlide(idx)}
                      className={`h-1.5 rounded-full transition-all cursor-pointer ${
                        heroSlide === idx
                          ? 'w-4 bg-[#0B47B8]'
                          : 'w-1.5 bg-slate-300 hover:bg-slate-400'
                      }`}
                    />
                  ))}
                </div>
              </div>
            );
          })()}

          {/* CUSTOMER HOME: CATEGORIES GRID ("श्रेणियाँ चुनें" + "सभी देखें ->") */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-extrabold text-slate-900 text-base sm:text-lg">
                {isHi ? 'श्रेणियाँ चुनें' : 'Browse Categories'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  if (onSelectDiscoveryCategory) {
                    onSelectDiscoveryCategory('all');
                  } else {
                    onNavigate('city-discovery');
                  }
                }}
                className="inline-flex items-center gap-1 text-xs sm:text-sm font-bold text-[#0B47B8] hover:text-[#083896] cursor-pointer whitespace-nowrap"
              >
                <span>{isHi ? 'सभी देखें' : 'View All'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-5 gap-1.5 sm:gap-3">
              {CUSTOMER_HOME_CATEGORY_TILES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    if (onSelectDiscoveryCategory) {
                      onSelectDiscoveryCategory(cat.categoryId);
                    } else {
                      onNavigate('city-discovery');
                    }
                  }}
                  className="group flex flex-col items-center text-center bg-white hover:bg-blue-50/60 border border-slate-200/90 hover:border-blue-300 rounded-2xl px-1 py-2 sm:px-2 sm:py-3 shadow-2xs transition-all active:scale-[0.97] cursor-pointer"
                >
                  <div
                    className={`w-11 h-11 sm:w-14 sm:h-14 rounded-xl flex items-center justify-center mb-1 ${
                      cat.visualKey === 'more' ? 'bg-[#EAF2FF]' : 'bg-slate-50/70'
                    }`}
                  >
                    <HomeCategoryIllustration
                      visualKey={cat.visualKey}
                      className="w-10 h-10 sm:w-12 sm:h-12 group-hover:scale-105 transition-transform"
                    />
                  </div>
                  <span className="font-display font-bold text-[10px] sm:text-xs text-slate-800 leading-tight line-clamp-2 min-h-[26px] sm:min-h-[30px] flex items-center justify-center">
                    {isHi ? cat.labelHi : cat.labelEn}
                  </span>
                </button>
              ))}
            </div>
          </section>

          {/* CUSTOMER HOME: NEARBY 15 KM SHOPS BANNER CARD */}
          <section
            onClick={() => onNavigate('nearby-shops')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onNavigate('nearby-shops');
              }
            }}
            className="rounded-2xl bg-gradient-to-r from-[#EAF3FF] via-[#F5F9FF] to-[#E2EEFF] border border-blue-200/90 px-3 py-2.5 sm:px-5 sm:py-3.5 flex items-center justify-between gap-2 sm:gap-4 shadow-xs hover:border-blue-300 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
              <Nearby15KmStorefrontArt className="w-12 h-11 sm:w-14 sm:h-12 shrink-0" />
              <div className="min-w-0">
                <h4 className="font-display font-extrabold text-xs sm:text-base text-slate-900 truncate">
                  {isHi ? 'अपने नज़दीकी दुकानों से खरीदें' : 'Buy from Your Nearby Shops'}
                </h4>
                <p className="text-[11px] sm:text-xs font-bold text-[#0B47B8] truncate">
                  {isHi
                    ? `15 km के अंदर की दुकानें (${nearbyShops.length})`
                    : `Verified Shops Within 15 km (${nearbyShops.length})`}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onNavigate('nearby-shops');
                }}
                className="inline-flex items-center gap-1 bg-[#0A369D] hover:bg-[#082A7C] text-white font-display font-bold text-[11px] sm:text-xs px-3 py-1.5 sm:px-4 sm:py-2 rounded-full shadow-xs whitespace-nowrap cursor-pointer"
              >
                <span>{isHi ? 'देखें दुकानें' : 'View Shops'}</span>
                <ArrowRight className="w-3 h-3" />
              </button>
              <Nearby15KmPinArt className="hidden xs:block sm:block w-10 h-9 sm:w-12 sm:h-11 shrink-0" />
            </div>
          </section>

          {/* CUSTOMER HOME: COMPACT ACCOUNT SHORTCUTS (Projects · Orders · Wallet) */}
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className="bg-white hover:bg-sky-50/70 border border-slate-200 rounded-2xl px-3 py-2.5 flex items-center gap-2.5 shadow-2xs transition-colors cursor-pointer min-w-0"
            >
              <span className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                <FolderKanban className="w-4 h-4" />
              </span>
              <div className="text-left min-w-0">
                <div className="text-[10px] sm:text-xs font-semibold text-slate-500 truncate">
                  {t('home.myProjects')}
                </div>
                <div className="font-display font-extrabold text-sm sm:text-base text-slate-900 tabular-nums">
                  {projectsCount}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('orders-list')}
              className="bg-white hover:bg-emerald-50/70 border border-slate-200 rounded-2xl px-3 py-2.5 flex items-center gap-2.5 shadow-2xs transition-colors cursor-pointer min-w-0"
            >
              <span className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <ShoppingBag className="w-4 h-4" />
              </span>
              <div className="text-left min-w-0">
                <div className="text-[10px] sm:text-xs font-semibold text-slate-500 truncate">
                  {t('home.myOrders')}
                </div>
                <div className="font-display font-extrabold text-sm sm:text-base text-slate-900 tabular-nums">
                  {ordersCount}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('wallet')}
              className="bg-white hover:bg-amber-50/70 border border-slate-200 rounded-2xl px-3 py-2.5 flex items-center gap-2.5 shadow-2xs transition-colors cursor-pointer min-w-0"
            >
              <span className="w-8 h-8 rounded-xl bg-orange-500 text-white flex items-center justify-center shrink-0">
                <Wallet className="w-4 h-4" />
              </span>
              <div className="text-left min-w-0">
                <div className="text-[10px] sm:text-xs font-semibold text-slate-500 truncate">
                  {t('home.myWallet')}
                </div>
                <div className="font-display font-extrabold text-sm sm:text-base text-slate-900 tabular-nums truncate">
                  ₹{walletBalance.toLocaleString('en-IN')}
                </div>
              </div>
            </button>
          </div>
        </>
      )}

      {/* RETAILER ONLY: Prompt Shop Setup ONLY if shop not created yet */}
      {isRetailer && !myShop && !shopsLoading && (
        <section className="bg-amber-50 rounded-3xl border border-amber-200 p-6 text-center space-y-3">
          <h3 className="font-display font-extrabold text-base text-amber-950">
            {t('home.setupPendingTitle')}
          </h3>
          <p className="text-xs text-amber-900 max-w-md mx-auto">
            {t('home.setupPendingDesc')}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('retailer-register')}
            className="px-5 py-2.5 rounded-2xl bg-[#2800B8] hover:bg-[#1E008C] text-white font-bold text-xs cursor-pointer"
          >
            {t('home.openSetupBtn')}
          </button>
        </section>
      )}

      {isRetailer && myShop && (
        <section className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4">
          {!myShop.verified && (
            <div
              className={`rounded-2xl border px-4 py-3 text-xs ${
                myShop.kycStatus === 'rejected'
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : 'bg-amber-50 border-amber-200 text-amber-950'
              }`}
            >
              {myShop.kycStatus === 'rejected'
                ? t('home.shopRejectedBanner')
                : t('home.shopLiveBanner')}
            </div>
          )}
          <div className="rounded-2xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="min-w-0 flex-1">
              <div className="font-bold text-slate-800 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#2800B8] shrink-0" />
                <span className="truncate">
                  {formatAuthenticLocationLabel(myShop, { includePincode: true, includeCountry: true }) ||
                    myShop.address}
                </span>
              </div>
              {myShop.address && (
                <div className="text-[11px] text-slate-600 truncate mt-0.5">{myShop.address}</div>
              )}
              <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                {isValidLatLng(myShop.lat, myShop.lng)
                  ? t('home.savedShopGps', { lat: myShop.lat.toFixed(5), lng: myShop.lng.toFixed(5) })
                  : t('home.missingShopGps')}
              </div>
            </div>
            {onUpdateShopLocation && (
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={openEditShopLocationModal}
                  className="px-3 py-1.5 rounded-xl border border-indigo-200 bg-white hover:bg-indigo-50 text-[#2800B8] text-[11px] font-bold cursor-pointer"
                >
                  Edit Location & Pin
                </button>
                <button
                  type="button"
                  disabled={shopLocBusy}
                  onClick={() => void handleUpdateMyShopGps()}
                  className="px-3 py-1.5 rounded-xl bg-[#0066FF] hover:bg-[#0052CC] text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
                >
                  {shopLocBusy ? t('home.updatingGps') : t('home.updateShopGps')}
                </button>
              </div>
            )}
          </div>
          {shopLocMsg && (
            <p className="text-[11px] font-semibold text-[#2800B8] bg-indigo-50 border border-indigo-200 px-3 py-1.5 rounded-xl">
              {shopLocMsg}
            </p>
          )}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-full overflow-hidden border-2 border-[#2800B8] shrink-0">
                {myShop.ownerPhoto ? (
                  <img src={myShop.ownerPhoto} alt={myShop.ownerName} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                ) : (
                  <UserPortrait name={myShop.ownerName} />
                )}
              </div>
              <div>
                <h3 className="font-display font-extrabold text-base text-slate-900 flex items-center gap-1">
                  <span>{myShop.name}</span>
                  {myShop.verified && <BadgeCheck className="w-4 h-4 text-blue-600" />}
                </h3>
                <p className="text-xs text-slate-500">
                  {t('home.productsCountMeta', {
                    count: myShop.materials.length,
                    range: myShop.coverageAreaKm,
                  })}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('add-material')}
              className="px-3.5 py-2 rounded-xl bg-[#2800B8] text-white text-xs font-bold shrink-0 cursor-pointer"
            >
              + {t('home.quickAddProduct')}
            </button>
          </div>

          {myShop.materials.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 p-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-[#2800B8] flex items-center justify-center mx-auto">
                <Package className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-display font-bold text-sm text-slate-900">
                  {t('home.emptyShopTitle')}
                </h4>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                  {t('home.emptyShopDesc', { range: myShop.coverageAreaKm })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('add-material')}
                className="px-5 py-2.5 rounded-xl bg-[#2800B8] text-white font-bold text-xs cursor-pointer"
              >
                {t('home.addFirstProduct')}
              </button>
            </div>
          ) : (() => {
            const q = deferredRetailerSearch.trim().toLowerCase();
            const filteredMaterials = q
              ? myShop.materials.filter(
                  (m) =>
                    m.name.toLowerCase().includes(q) ||
                    (m.company || '').toLowerCase().includes(q) ||
                    m.type.toLowerCase().includes(q) ||
                    (m.quantityLabel || '').toLowerCase().includes(q)
                )
              : myShop.materials;
            const visibleRetailerMats = filteredMaterials.slice(0, retailerMatLimit);
            return (
              <div className="space-y-3">
                {myShop.materials.length > 8 && (
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={retailerSearch}
                      onChange={(e) => setRetailerSearch(e.target.value)}
                      placeholder="Search products (name, brand, category)..."
                      className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 outline-none focus:border-[#2800B8]"
                    />
                    {retailerSearch && (
                      <button
                        type="button"
                        onClick={() => setRetailerSearch('')}
                        aria-label="Clear search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
                {filteredMaterials.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-6">
                    No matching products found.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {visibleRetailerMats.map((mat, matIdx) => {
                      const pricing = resolveStoredProductGstPricing(mat);
                      const gallery = getProductGalleryUrls(mat);
                      const coverUrl = getProductListingThumbnailUrl(mat);
                      const subtitle = [
                        mat.brand || mat.company,
                        mat.model,
                        mat.quantityLabel,
                      ]
                        .filter(Boolean)
                        .join(' · ');
                      return (
                      <div
                        key={mat.id}
                        className="perf-card rounded-2xl border border-slate-200 overflow-hidden bg-slate-50 flex flex-col justify-between hover:border-indigo-300 transition-colors"
                      >
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => myShop && setInspectedHomeProduct({ product: mat, shop: myShop })}
                          onKeyDown={(e) => {
                            if ((e.key === 'Enter' || e.key === ' ') && myShop) {
                              e.preventDefault();
                              setInspectedHomeProduct({ product: mat, shop: myShop });
                            }
                          }}
                          className="cursor-pointer focus:outline-none"
                        >
                          <div className="relative aspect-square bg-white overflow-hidden">
                            {coverUrl ? (
                              <CachedImage
                                src={coverUrl}
                                alt={mat.name}
                                priority={matIdx < 4}
                                className="w-full h-full object-cover"
                                fallback={<MaterialArtwork type={mat.type} className="w-full h-full object-cover" />}
                              />
                            ) : (
                              <MaterialArtwork type={mat.type} className="w-full h-full object-cover" />
                            )}
                            {gallery.length > 1 && (
                              <span className="absolute top-1.5 left-1.5 bg-slate-900/75 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums">
                                1/{gallery.length}
                              </span>
                            )}
                          </div>
                          <div className="p-2.5">
                            <div className="font-bold text-xs text-slate-900 truncate">{mat.name}</div>
                            {subtitle && (
                              <div className="text-[10px] text-slate-500 truncate">
                                {subtitle}
                              </div>
                            )}
                            <div className="text-[11px] font-bold text-[#2800B8] tabular-nums mt-0.5 flex flex-wrap items-baseline gap-1">
                              <span>
                                ₹{pricing.finalPrice.toLocaleString('en-IN')}/{mat.unit}
                              </span>
                              {typeof mat.mrp === 'number' && mat.mrp > pricing.finalPrice && (
                                <span className="text-[10px] font-semibold text-slate-400 line-through">
                                  ₹{mat.mrp.toLocaleString('en-IN')}
                                </span>
                              )}
                              <span className="text-slate-600">
                                · {mat.stock} {t('common.left')}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-500 tabular-nums">
                              Base ₹{pricing.basePrice.toLocaleString('en-IN')} + {pricing.gstPercent}% GST
                            </div>
                          </div>
                        </div>

                        {(onEditMaterial || onDeleteMaterial) && (
                          <div className="px-2.5 pb-2.5 pt-1 border-t border-slate-100">
                            {confirmDeleteMatId === mat.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={deletingMatId === mat.id}
                                  onClick={async () => {
                                    if (!onDeleteMaterial) return;
                                    setDeletingMatId(mat.id);
                                    try {
                                      await onDeleteMaterial(mat);
                                      setConfirmDeleteMatId(null);
                                    } finally {
                                      setDeletingMatId(null);
                                    }
                                  }}
                                  className="flex-1 py-1.5 rounded-lg bg-rose-600 text-white text-[10px] font-bold cursor-pointer disabled:opacity-60"
                                >
                                  {deletingMatId === mat.id ? '...' : t('common.yesDelete')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteMatId(null)}
                                  className="px-2 py-1.5 rounded-lg bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                                >
                                  {t('common.cancel')}
                                </button>
                              </div>
                            ) : (
                              <div className="grid grid-cols-2 gap-1.5">
                                {onEditMaterial && (
                                  <button
                                    type="button"
                                    onClick={() => onEditMaterial(mat)}
                                    className="py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-[#2800B8] text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                                  >
                                    <Pencil className="w-3 h-3" />
                                    <span>{t('common.edit')}</span>
                                  </button>
                                )}
                                {onDeleteMaterial && (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteMatId(mat.id)}
                                    className="py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    <span>{t('common.delete')}</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                      );
                    })}
                  </div>
                )}
                {retailerMatLimit < filteredMaterials.length && (
                  <button
                    type="button"
                    onClick={() => setRetailerMatLimit((n) => n + 12)}
                    className="w-full py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-[#2800B8] font-bold text-xs cursor-pointer"
                  >
                    View more products ({filteredMaterials.length - retailerMatLimit} remaining)
                  </button>
                )}
              </div>
            );
          })()}
        </section>
      )}

      {/* Retailer Location Correction Modal */}
      {isRetailer && showEditLocModal && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={(e) => void handleSaveShopLocationModal(e)}
            className="bg-white rounded-3xl max-w-lg w-full p-5 space-y-3.5 shadow-2xl my-8"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-base text-slate-900">
                  Correct Shop Address & Pin
                </h3>
                <p className="text-[11px] text-slate-500">
                  Keep exact Village / Town, Tehsil, District, State, and map coordinates accurate.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEditLocModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center cursor-pointer"
                aria-label="Close location editor"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <PanIndiaAddressSearch
              initialValue={locAddress}
              placeholder="Enter complete shop address (e.g. Main Market, Fatehganj West, Tehsil Meerganj, Bareilly, UP 243501)"
              searchBusy={locGpsBusy}
              onQueryChange={(val) => setLocAddress(val)}
              onSearchSubmit={(q) => void handleModalSearchCompleteAddress(q)}
              onSelectSuggestion={handleModalSelectSuggestion}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Village / Locality
                </label>
                <input
                  type="text"
                  value={locVillage}
                  onChange={(e) => setLocVillage(e.target.value)}
                  placeholder="e.g. Bhitora / Civil Lines"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 outline-none focus:border-[#2800B8]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Town / City *
                </label>
                <input
                  type="text"
                  required
                  value={locTown}
                  onChange={(e) => setLocTown(e.target.value)}
                  placeholder="e.g. Fatehganj West"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 outline-none focus:border-[#2800B8]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Tehsil / Block
                </label>
                <input
                  type="text"
                  value={locTehsil}
                  onChange={(e) => setLocTehsil(e.target.value)}
                  placeholder="e.g. Mirganj"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 outline-none focus:border-[#2800B8]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  District *
                </label>
                <input
                  type="text"
                  required
                  value={locDistrict}
                  onChange={(e) => setLocDistrict(e.target.value)}
                  placeholder="e.g. Bareilly"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 outline-none focus:border-[#2800B8]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  State *
                </label>
                <input
                  type="text"
                  required
                  value={locState}
                  onChange={(e) => setLocState(e.target.value)}
                  placeholder="e.g. Uttar Pradesh"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 outline-none focus:border-[#2800B8]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Postal PIN (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={locPin}
                    onChange={(e) => setLocPin(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                    placeholder="Optional"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 tabular-nums outline-none focus:border-[#2800B8]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Country
                  </label>
                  <input
                    type="text"
                    value={locCountry}
                    onChange={(e) => setLocCountry(e.target.value)}
                    placeholder="India"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 outline-none focus:border-[#2800B8]"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Street / Landmark Address
                </label>
                <input
                  type="text"
                  value={locAddress}
                  onChange={(e) => setLocAddress(e.target.value)}
                  placeholder="Shop No., Road, Near Landmark..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 outline-none focus:border-[#2800B8]"
                />
              </div>
              <button
                type="button"
                disabled={locGpsBusy}
                onClick={() => void handleModalFindOnMap()}
                className="px-3 py-2 rounded-xl border border-[#2800B8] text-[#2800B8] hover:bg-indigo-50 text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                {locGpsBusy ? 'Finding...' : 'Find on Map'}
              </button>
            </div>

            {locGeoCandidates.length > 1 && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-2 space-y-1 max-h-36 overflow-y-auto">
                <div className="text-[11px] font-bold text-[#2800B8]">
                  Select matching shop address:
                </div>
                {locGeoCandidates.map((cand) => (
                  <button
                    key={cand.id}
                    type="button"
                    onClick={() => handleModalSelectSuggestion(cand)}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-[#2800B8] text-[11px] cursor-pointer"
                  >
                    <div className="font-bold text-slate-900">{cand.formatted}</div>
                  </button>
                ))}
              </div>
            )}

            <LocationPinPickerMap
              lat={locLat}
              lng={locLng}
              locationSource={locSource}
              requiresPinConfirmation={locNeedsPinConfirm}
              addressLabel={formatAuthenticLocationLabel(
                {
                  villageLocality: locVillage,
                  town: locTown,
                  tehsil: locTehsil,
                  district: locDistrict,
                  state: locState,
                  pincode: locPin,
                  country: locCountry,
                },
                { includePincode: true, includeCountry: true }
              )}
              busyGps={locGpsBusy}
              onRequestLiveGps={() => void handleModalLiveGps()}
              onConfirmCurrentPin={() => {
                setLocNeedsPinConfirm(false);
                setLocErr('');
              }}
              onChangeCoordinates={(nextLat, nextLng, src) => {
                setLocNeedsPinConfirm(false);
                setLocLat(nextLat);
                setLocLng(nextLng);
                setLocSource(src);
              }}
            />

            {locErr && (
              <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
                {locErr}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowEditLocModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={locSaving}
                className="px-5 py-2 rounded-xl bg-[#2800B8] hover:bg-[#1E008C] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {locSaving ? t('common.loading') : 'Save Verified Location'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CUSTOMER ONLY: Approved Shops Near Address */}
      {!isRetailer && (
        <>
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-slate-900 text-base">
                {t('home.nearbyHeading', { area: customerProfile.city || t('home.yourArea') })}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('nearby-shops')}
                className="text-xs font-bold text-[#2800B8] hover:underline cursor-pointer"
              >
                {t('common.viewAll')} ({nearbyShops.length})
              </button>
            </div>

            {!customerProfile.locationConfirmed ? (
              <div className="bg-amber-50 rounded-2xl border border-amber-200 p-6 text-center space-y-2">
                <p className="font-display font-bold text-sm text-amber-950">
                  {t('home.confirmLocTitle')}
                </p>
                <p className="text-xs text-amber-800">
                  {t('home.confirmLocDesc')}
                </p>
              </div>
            ) : shopsError ? (
              <div className="bg-rose-50 rounded-2xl border border-rose-200 p-5 text-center text-xs font-semibold text-rose-800">
                {shopsError}
              </div>
            ) : shopsLoading && nearbyShops.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-6 flex items-center justify-center gap-2 text-xs font-semibold text-slate-600">
                <Loader2 className="w-4 h-4 animate-spin text-[#2800B8]" />
                <span>{t('home.findingNearby')}</span>
              </div>
            ) : nearbyShops.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-700">
                  {t('home.noNearbyTitle', { area: customerProfile.city || t('home.yourArea') })}
                </p>
                <p className="text-xs text-slate-500">
                  {t('home.noNearbySub')}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {nearbyShops
                  .filter((shop) => isApprovedActiveRetailer(shop))
                  .slice(0, 4)
                  .map((shop) => {
                  const hasVerifiedRoad =
                    shop.routeStatus === 'verified' && typeof shop.roadDistanceKm === 'number';
                  const shownKm =
                    typeof shop.straightLineKm === 'number' ? shop.straightLineKm : shop.distanceKm;
                  const shopImg = getRetailerShopImage(shop);
                  const authenticPlace =
                    formatAuthenticLocationLabel(shop, { includePincode: true }) || shop.address;
                  return (
                  <div
                    key={shop.id}
                    onClick={() => onSelectShop(shop)}
                    className="perf-card bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3 shadow-sm hover:border-indigo-300 transition-colors cursor-pointer min-w-0"
                  >
                    <div className="flex-1 flex items-center gap-3 min-w-0">
                      <div className="w-14 h-14 rounded-full overflow-hidden border-2 border-indigo-200 shrink-0">
                        {shopImg ? (
                          <CachedImage
                            src={shopImg}
                            alt={shop.name}
                            className="w-full h-full object-cover"
                            fallback={<ShopFrontArtwork shopName={shop.name} className="w-full h-full object-cover" />}
                          />
                        ) : (
                          <ShopFrontArtwork shopName={shop.name} className="w-full h-full object-cover" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1">
                          <h4 className="font-display font-bold text-sm text-slate-900 truncate">{shop.name}</h4>
                          {shop.verified && <BadgeCheck className="w-4 h-4 text-blue-600 shrink-0" />}
                        </div>
                        <div className="text-[11px] font-bold text-[#2800B8] truncate">
                          {shop.shopType || 'Retail Store'}
                        </div>
                        <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5 tabular-nums">
                          <span className="text-emerald-700 font-bold">
                            {shownKm} {t('common.km')}
                          </span>
                          {hasVerifiedRoad && (
                            <span className="text-[11px] text-slate-500">
                              ({shop.roadDistanceKm} {t('common.km')} {t('map.roadDistanceLabel')})
                            </span>
                          )}
                          <span>·</span>
                          <span>{shop.contact}</span>
                        </div>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">{authenticPlace}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectShop(shop);
                      }}
                      className="shrink-0 px-3 py-1.5 rounded-xl bg-[#2800B8] hover:bg-[#1E008C] text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                    >
                      {t('home.viewShop')}
                    </button>
                  </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* CUSTOMER ONLY: Nearby Marketplace Products across approved <=15 KM shops */}
          {customerProfile.locationConfirmed && nearbyShops.length > 0 && (() => {
            const approvedShops = nearbyShops.filter((s) => isApprovedActiveRetailer(s));
            const allNearbyItems: Array<{ product: MaterialItem; shop: Shop }> = [];
            for (const shop of approvedShops) {
              const items =
                Array.isArray(shop.materials) && shop.materials.length > 0
                  ? shop.materials
                  : (homeHydratedByShop[shop.id] ?? []);
              for (const item of items) {
                if (isMaterialAvailable(item)) {
                  allNearbyItems.push({ product: item, shop });
                }
              }
            }
            if (allNearbyItems.length === 0) return null;

            const categoriesPresent = [
              'All',
              ...Array.from(
                new Set(allNearbyItems.map(({ product }) => product.type).filter(Boolean))
              ),
            ];
            const queryLower = deferredHomeProductQuery.trim().toLowerCase();
            const filteredEntries = allNearbyItems.filter(({ product, shop }) => {
              if (homeCategoryFilter !== 'All' && product.type !== homeCategoryFilter) {
                return false;
              }
              if (!queryLower) return true;
              const matched = searchShopCatalog([product], queryLower, { includeOutOfStock: false });
              return matched.length > 0 || shop.name.toLowerCase().includes(queryLower);
            });
            const visibleEntries = filteredEntries.slice(0, homeProductLimit);

            return (
              <section className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display font-bold text-slate-900 text-base">
                      Nearby Marketplace Products
                    </h3>
                    <p className="text-xs text-slate-500">
                      Compare GST-inclusive prices and order from approved shops within 15 km
                    </p>
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={homeProductQuery}
                      onChange={(e) => setHomeProductQuery(e.target.value)}
                      placeholder="Search product, brand, category..."
                      className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900 outline-none focus:border-[#2800B8]"
                    />
                    {homeProductQuery && (
                      <button
                        type="button"
                        onClick={() => setHomeProductQuery('')}
                        aria-label="Clear marketplace search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {categoriesPresent.length > 2 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {categoriesPresent.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setHomeCategoryFilter(cat)}
                        className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                          homeCategoryFilter === cat
                            ? 'bg-[#2800B8] text-white'
                            : 'bg-white border border-slate-200 text-slate-700 hover:border-indigo-300'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                )}

                {visibleEntries.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-xs text-slate-500">
                    No matching products found in nearby shops.
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                      {visibleEntries.map(({ product, shop }, entryIdx) => {
                        const pricing = resolveStoredProductGstPricing(product);
                        const gallery = getProductGalleryUrls(product);
                        const coverUrl = getProductListingThumbnailUrl(product);
                        const distKm =
                          typeof shop.straightLineKm === 'number'
                            ? shop.straightLineKm
                            : shop.distanceKm;
                        const subtitle = [
                          product.brand || product.company,
                          product.model,
                          product.quantityLabel,
                        ]
                          .filter(Boolean)
                          .join(' · ');
                        const inCart = cart.find(
                          (c) => c.materialId === product.id && c.shopId === shop.id
                        );
                        return (
                          <div
                            key={`${shop.id}-${product.id}`}
                            className="perf-card bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs hover:border-indigo-300 transition-colors flex flex-col justify-between"
                          >
                            <div
                              role="button"
                              tabIndex={0}
                              onClick={() => setInspectedHomeProduct({ product, shop })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setInspectedHomeProduct({ product, shop });
                                }
                              }}
                              className="cursor-pointer focus:outline-none"
                            >
                              <div className="relative aspect-square bg-slate-50 overflow-hidden border-b border-slate-100">
                                {coverUrl ? (
                                  <CachedImage
                                    src={coverUrl}
                                    alt={product.name}
                                    priority={entryIdx < 4}
                                    className="w-full h-full object-cover"
                                    fallback={<MaterialArtwork type={product.type} className="w-full h-full object-cover" />}
                                  />
                                ) : (
                                  <MaterialArtwork type={product.type} className="w-full h-full object-cover" />
                                )}
                                {gallery.length > 1 && (
                                  <span className="absolute top-1.5 left-1.5 bg-slate-900/75 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums">
                                    1/{gallery.length}
                                  </span>
                                )}
                                {inCart && (
                                  <span className="absolute top-1.5 right-1.5 bg-[#2800B8] text-white text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums">
                                    {inCart.quantity}
                                  </span>
                                )}
                              </div>
                              <div className="p-2.5 space-y-1">
                                <div className="text-[10px] font-bold text-[#2800B8] truncate">
                                  {product.type}
                                </div>
                                <h4 className="font-bold text-xs text-slate-900 line-clamp-2 leading-snug min-h-[32px]">
                                  {product.name}
                                </h4>
                                {subtitle && (
                                  <div className="text-[10px] text-slate-500 truncate">{subtitle}</div>
                                )}
                                <div className="pt-0.5">
                                  <div className="flex flex-wrap items-baseline gap-1 tabular-nums">
                                    <span className="font-display font-extrabold text-sm text-[#2800B8]">
                                      ₹{pricing.finalPrice.toLocaleString('en-IN')}
                                    </span>
                                    <span className="text-[10px] text-slate-500">/{product.unit}</span>
                                    {typeof product.mrp === 'number' &&
                                      product.mrp > pricing.finalPrice && (
                                        <span className="text-[10px] text-slate-400 line-through">
                                          ₹{product.mrp.toLocaleString('en-IN')}
                                        </span>
                                      )}
                                  </div>
                                  <span className="block text-[9px] text-slate-500 tabular-nums">
                                    {pricing.gstPercent > 0
                                      ? `Incl. ${pricing.gstPercent}% GST`
                                      : '0% GST'}
                                  </span>
                                </div>
                                <div className="text-[10px] text-slate-500 truncate pt-0.5">
                                  {shop.name} · {distKm} {t('common.km')}
                                </div>
                              </div>
                            </div>

                            {onAddProductToCart && (
                              <div className="px-2.5 pb-2.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onAddProductToCart(product, (inCart?.quantity ?? 0) + 1, shop)
                                  }
                                  className="w-full min-h-[34px] rounded-full bg-[#2800B8] hover:bg-[#1E008C] text-white font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                                >
                                  <ShoppingCart className="w-3 h-3 shrink-0" />
                                  <span>
                                    {inCart ? `Added (${inCart.quantity})` : t('shopDetails.addToCart')}
                                  </span>
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    {homeProductLimit < filteredEntries.length && (
                      <button
                        type="button"
                        onClick={() => setHomeProductLimit((n) => n + 12)}
                        className="w-full py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-[#2800B8] font-bold text-xs cursor-pointer"
                      >
                        View more products ({filteredEntries.length - homeProductLimit} remaining)
                      </button>
                    )}
                  </>
                )}
              </section>
            );
          })()}
        </>
      )}

      {inspectedHomeProduct && (() => {
        const liveShop =
          [...nearbyShops, ...(myShop ? [myShop] : [])].find(
            (s) => s.id === inspectedHomeProduct.shop.id
          ) ?? inspectedHomeProduct.shop;
        const liveProd =
          liveShop.materials.find((m) => m.id === inspectedHomeProduct.product.id) ??
          inspectedHomeProduct.product;
        return (
        <ProductDetailsModal
          product={liveProd}
          shop={liveShop}
          isOwnShop={isRetailer && liveShop.id === myShop?.id}
          initialQty={
            cart.find(
              (c) =>
                c.materialId === liveProd.id &&
                c.shopId === liveShop.id
            )?.quantity ?? 1
          }
          onClose={() => setInspectedHomeProduct(null)}
          onAddToCart={(prod, qty, targetShop, selectedVar) => {
            if (onAddProductToCart) {
              onAddProductToCart(prod, qty, targetShop, selectedVar);
            } else {
              onSelectShop(targetShop);
            }
            setInspectedHomeProduct(null);
          }}
          onBuyNow={(prod, qty, targetShop, selectedVar) => {
            if (onQuickBuyProduct) {
              onQuickBuyProduct(prod, qty, targetShop, selectedVar);
            } else {
              onSelectShop(targetShop);
            }
            setInspectedHomeProduct(null);
          }}
          onEditMaterial={
            onEditMaterial
              ? (prod) => {
                  setInspectedHomeProduct(null);
                  onEditMaterial(prod);
                }
              : undefined
          }
          onDeleteMaterial={
            onDeleteMaterial
              ? async (prod) => {
                  await onDeleteMaterial(prod);
                  setInspectedHomeProduct(null);
                }
              : undefined
          }
        />
        );
      })()}
    </div>
  );
};

interface NearbyShopsViewProps {
  shops: Shop[];
  liveMaterialShopIds?: Set<string>;
  cart?: CartItem[];
  roadMetricsByShop?: Record<string, RoadDistanceResult>;
  roadDistanceLoading?: boolean;
  roadDistanceError?: string | null;
  shopsLoading?: boolean;
  shopsError?: string | null;
  myShop?: Shop;
  isAuthorizedAdmin?: boolean;
  customerProfile: CustomerProfile;
  geoapifyConfigured?: boolean;
  gpsDenied?: boolean;
  gpsNotice?: string;
  onUpdateCustomerLocation: (patch: Partial<CustomerProfile>) => void;
  onSelectShop: (shop: Shop) => void;
  onAddProductToCart?: (
    product: MaterialItem,
    quantity: number,
    shop: Shop,
    variant?: ProductVariant
  ) => void;
  onQuickBuyProduct?: (
    product: MaterialItem,
    quantity: number,
    shop: Shop,
    variant?: ProductVariant
  ) => void;
  onNavigate?: (screen: AppScreen) => void;
}

export const NearbyShopsView: React.FC<NearbyShopsViewProps> = ({
  shops,
  liveMaterialShopIds,
  cart = [],
  roadMetricsByShop,
  roadDistanceLoading = false,
  roadDistanceError = null,
  shopsLoading = false,
  shopsError = null,
  myShop,
  isAuthorizedAdmin = false,
  customerProfile,
  geoapifyConfigured = true,
  gpsDenied = false,
  gpsNotice = '',
  onUpdateCustomerLocation,
  onSelectShop,
  onAddProductToCart,
  onQuickBuyProduct,
  onNavigate,
}) => {
  const { t } = useLanguage();
  const [radiusKm, setRadiusKm] = useState(15);
  const [productQuery, setProductQuery] = useState('');
  const deferredProductQuery = useDeferredValue(productQuery);
  const productSearchInputRef = useRef<HTMLInputElement | null>(null);
  const productSearchCardRef = useRef<HTMLDivElement | null>(null);
  const [hydratedMaterialsByShop, setHydratedMaterialsByShop] = useState<
    Record<string, MaterialItem[]>
  >({});
  const [inventoryChecking, setInventoryChecking] = useState(false);
  const [inspectedNearbyProduct, setInspectedNearbyProduct] = useState<{
    product: MaterialItem;
    shop: Shop;
  } | null>(null);

  const [houseNoDraft, setHouseNoDraft] = useState(customerProfile.houseNo || '');
  const [addrDraft, setAddrDraft] = useState(customerProfile.address);
  const [landmarkDraft, setLandmarkDraft] = useState(customerProfile.landmark || '');
  const [villageDraft, setVillageDraft] = useState(customerProfile.villageLocality || '');
  const [townDraft, setTownDraft] = useState(customerProfile.town || customerProfile.city || '');
  const [cityDraft, setCityDraft] = useState(customerProfile.city);
  const [tehsilDraft, setTehsilDraft] = useState(customerProfile.tehsil);
  const [districtDraft, setDistrictDraft] = useState(customerProfile.district);
  const [stateDraft, setStateDraft] = useState(customerProfile.state);
  const [pinDraft, setPinDraft] = useState(customerProfile.pincode);
  const [pinInfo, setPinInfo] = useState<IndianPincodeInfo | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinErr, setPinErr] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState('');
  const [geoCandidates, setGeoCandidates] = useState<AddressSuggestion[]>([]);
  const [needsPinConfirm, setNeedsPinConfirm] = useState(false);
  const [showCustomerPinMap, setShowCustomerPinMap] = useState(false);
  const [draftPinCoords, setDraftPinCoords] = useState<{
    lat: number;
    lng: number;
    source: LocationPinSource;
  }>({
    lat: isValidLatLng(customerProfile.lat, customerProfile.lng) ? customerProfile.lat : 0,
    lng: isValidLatLng(customerProfile.lat, customerProfile.lng) ? customerProfile.lng : 0,
    source:
      customerProfile.locationSource && customerProfile.locationSource !== 'pincode-centroid'
        ? customerProfile.locationSource
        : 'geocoded-address',
  });
  const gpsRevSeqRef = useRef(0);

  useEffect(() => {
    setHouseNoDraft(customerProfile.houseNo || '');
    setAddrDraft(customerProfile.address);
    setLandmarkDraft(customerProfile.landmark || '');
    setVillageDraft(customerProfile.villageLocality || '');
    setTownDraft(customerProfile.town || customerProfile.city || '');
    setCityDraft(customerProfile.city);
    setTehsilDraft(customerProfile.tehsil);
    setDistrictDraft(customerProfile.district);
    setStateDraft(customerProfile.state);
    setPinDraft(customerProfile.pincode);
    if (isValidLatLng(customerProfile.lat, customerProfile.lng)) {
      setDraftPinCoords({
        lat: customerProfile.lat,
        lng: customerProfile.lng,
        source:
          customerProfile.locationSource && customerProfile.locationSource !== 'pincode-centroid'
            ? customerProfile.locationSource
            : 'geocoded-address',
      });
    }
  }, [
    customerProfile.houseNo,
    customerProfile.address,
    customerProfile.landmark,
    customerProfile.villageLocality,
    customerProfile.town,
    customerProfile.city,
    customerProfile.tehsil,
    customerProfile.district,
    customerProfile.state,
    customerProfile.pincode,
    customerProfile.lat,
    customerProfile.lng,
    customerProfile.locationSource,
  ]);

  // Optional postal PIN lookup ONLY fills missing postal district/state/tehsil text — NEVER computes or overwrites coordinates
  useEffect(() => {
    const cleanPin = pinDraft.trim();
    if (!/^[1-9]\d{5}$/.test(cleanPin)) {
      if (cleanPin.length < 6) {
        setPinInfo(null);
        setPinErr('');
      }
      return;
    }

    const applyOptionalPostalInfo = (info: IndianPincodeInfo) => {
      setPinInfo(info);
      setTehsilDraft((prev) => prev || info.tehsil || '');
      setDistrictDraft((prev) => prev || info.district || '');
      setStateDraft((prev) => prev || info.state || '');
    };

    const cachedPin = getCachedIndianPincode(cleanPin);
    if (cachedPin) {
      setPinBusy(false);
      setPinErr('');
      applyOptionalPostalInfo(cachedPin);
      return;
    }

    let cancelled = false;
    setPinBusy(true);
    setPinErr('');
    void lookupIndianPincodeViaServer(cleanPin)
      .then((info) => {
        if (cancelled) return;
        applyOptionalPostalInfo(info);
      })
      .catch((err) => {
        if (cancelled) return;
        setPinInfo(null);
        setPinErr(err instanceof Error ? err.message : 'Optional PIN Code lookup failed.');
      })
      .finally(() => {
        if (!cancelled) setPinBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pinDraft]);

  const handlePickSuggestion = (item: AddressSuggestion) => {
    gpsRevSeqRef.current += 1;
    setSearchErr('');
    setPinErr('');
    setGeoCandidates([]);
    const baseAddr = item.addressLine1 || item.formatted || item.villageLocality || item.city || 'Delivery Site';
    const nextAddr = composeIndianAddressLine({
      houseNo: houseNoDraft,
      address: baseAddr,
      landmark: landmarkDraft,
    });
    const nextVillage = item.villageLocality || '';
    const nextTown = item.town || item.city || '';
    const nextCity = item.city || nextVillage || nextTown || '';
    const nextTehsil = item.tehsil || '';
    const nextDistrict = item.district || '';
    const nextState = item.state || '';
    const nextPin = item.pincode || '';
    const requiresConfirm = Boolean(item.requiresPinConfirmation || item.matchPrecision === 'coarse');

    setAddrDraft(nextAddr);
    setVillageDraft(nextVillage);
    setTownDraft(nextTown);
    setCityDraft(nextCity);
    setTehsilDraft(nextTehsil);
    setDistrictDraft(nextDistrict);
    setStateDraft(nextState);
    if (nextPin) setPinDraft(nextPin);
    setDraftPinCoords({ lat: item.lat, lng: item.lng, source: 'geocoded-address' });
    setNeedsPinConfirm(requiresConfirm);
    setShowCustomerPinMap(true);

    if (requiresConfirm) {
      setSearchErr(
        'Approximate area match selected. Please drag the pin on the map below to your exact village/house and tap Confirm Pin.'
      );
    }

    onUpdateCustomerLocation({
      address: nextAddr,
      villageLocality: nextVillage || undefined,
      town: nextTown || undefined,
      city: nextCity,
      tehsil: nextTehsil,
      district: nextDistrict,
      state: nextState,
      pincode: nextPin || pinDraft.trim(),
      houseNo: houseNoDraft.trim(),
      landmark: landmarkDraft.trim(),
      lat: item.lat,
      lng: item.lng,
      locationSource: 'geocoded-address',
      locationConfirmed: !requiresConfirm,
    });
  };

  const handleSearchCompleteAddress = async (rawQuery: string) => {
    gpsRevSeqRef.current += 1;
    setSearchErr('');
    const parsed = parseStructuredIndianAddress(rawQuery);
    if (parsed.isPinOnly) {
      setSearchErr(
        'Please enter your complete address (village, mohalla, nearby town, tehsil, district) — coordinates are never guessed from PIN code alone.'
      );
      return;
    }

    const effHouse = parsed.houseOrPlot || houseNoDraft.trim();
    const effVillage = parsed.villageOrMohalla || villageDraft.trim();
    const effTown = parsed.nearbyTown || townDraft.trim();
    const effTehsil = parsed.tehsil || tehsilDraft.trim();
    const effDistrict = parsed.district || districtDraft.trim();
    const effState = parsed.state || stateDraft.trim();
    const effPin = parsed.pincode || pinDraft.trim();
    const effCity = effVillage || effTown || cityDraft.trim() || effTehsil || effDistrict;

    if (!effCity && !effDistrict && !rawQuery.trim()) {
      setSearchErr('Enter your full village, mohalla, town, tehsil, and district address.');
      return;
    }

    if (parsed.houseOrPlot) setHouseNoDraft(parsed.houseOrPlot);
    if (parsed.villageOrMohalla) setVillageDraft(parsed.villageOrMohalla);
    if (parsed.nearbyTown) setTownDraft(parsed.nearbyTown);
    if (effCity) setCityDraft(effCity);
    if (parsed.tehsil) setTehsilDraft(parsed.tehsil);
    if (parsed.district) setDistrictDraft(parsed.district);
    if (parsed.state) setStateDraft(parsed.state);
    if (parsed.pincode) setPinDraft(parsed.pincode);
    setAddrDraft(rawQuery.trim());

    setSearching(true);
    try {
      const geo = await geocodeAddressViaServer({
        address: parsed.cleanedPlaceQuery || rawQuery.trim(),
        city: effCity,
        tehsil: effTehsil,
        district: effDistrict,
        state: effState,
        pincode: effPin,
      });
      const resolvedAddr = rawQuery.trim() || geo.formattedAddress || effCity || geo.city || 'Delivery Site';
      const resolvedVillage = effVillage || geo.villageLocality || '';
      const resolvedTown = effTown || geo.town || geo.city || '';
      const resolvedCity = effCity || resolvedVillage || resolvedTown || geo.city || '';
      const resolvedTehsil = effTehsil || geo.tehsil || '';
      const resolvedDistrict = effDistrict || geo.district || '';
      const resolvedState = effState || geo.state || '';
      const resolvedPin = effPin || geo.pincode || '';
      const list = Array.isArray(geo.candidates) ? geo.candidates : [];
      const requiresConfirm = Boolean(geo.requiresPinConfirmation || geo.precision === 'coarse');

      setAddrDraft(resolvedAddr);
      if (resolvedVillage) setVillageDraft(resolvedVillage);
      if (resolvedTown) setTownDraft(resolvedTown);
      setCityDraft(resolvedCity);
      setTehsilDraft(resolvedTehsil);
      setDistrictDraft(resolvedDistrict);
      setStateDraft(resolvedState);
      if (resolvedPin) setPinDraft(resolvedPin);
      setGeoCandidates(list.length > 1 ? list : []);
      setDraftPinCoords({ lat: geo.lat, lng: geo.lng, source: 'geocoded-address' });
      setNeedsPinConfirm(requiresConfirm);
      setShowCustomerPinMap(true);

      if (requiresConfirm) {
        setSearchErr(
          geo.warning ||
            'Multiple or approximate matches found. Select your exact village/locality below or drag the map pin and tap Confirm Pin.'
        );
      }

      onUpdateCustomerLocation({
        address: resolvedAddr,
        villageLocality: resolvedVillage || undefined,
        town: resolvedTown || undefined,
        city: resolvedCity,
        tehsil: resolvedTehsil,
        district: resolvedDistrict,
        state: resolvedState,
        pincode: resolvedPin,
        houseNo: effHouse,
        landmark: landmarkDraft.trim(),
        lat: geo.lat,
        lng: geo.lng,
        locationSource: 'geocoded-address',
        locationConfirmed: !requiresConfirm,
      });
    } catch (err) {
      setSearchErr(
        err instanceof Error
          ? err.message
          : 'Unable to verify full address. Please select a suggested place or adjust the map pin.'
      );
    } finally {
      setSearching(false);
    }
  };

  const handleApplyAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    gpsRevSeqRef.current += 1;
    setSearchErr('');
    const composedAddr = composeIndianAddressLine({
      houseNo: houseNoDraft,
      address: addrDraft,
      landmark: landmarkDraft,
    });
    const freeParsed = parseFreeformIndianAddress(composedAddr);
    const effVillage = villageDraft.trim() || freeParsed.villageLocality;
    const effTown = townDraft.trim() || freeParsed.town;
    const effCity = cityDraft.trim() || effVillage || effTown || tehsilDraft.trim() || districtDraft.trim();
    const effTehsil = tehsilDraft.trim() || freeParsed.tehsil;
    const effDistrict = districtDraft.trim() || freeParsed.district;
    const effState = stateDraft.trim() || freeParsed.state;
    const effPin = freeParsed.pincode || pinDraft.trim();

    const validationErr = validateCustomerAddressFields({
      address: composedAddr,
      city: effCity,
      tehsil: effTehsil,
      district: effDistrict,
      state: effState,
      pincode: effPin,
    });
    if (validationErr) {
      setSearchErr(validationErr);
      return;
    }

    setSearching(true);
    try {
      const geo = await geocodeAddressViaServer({
        address: composedAddr,
        city: effCity,
        tehsil: effTehsil,
        district: effDistrict,
        state: effState,
        pincode: effPin,
      });
      const resolvedAddr = composedAddr || geo.formattedAddress || effCity || geo.city || 'Delivery Site';
      const resolvedVillage = effVillage || geo.villageLocality || '';
      const resolvedTown = effTown || geo.town || geo.city || '';
      const resolvedCity = effCity || resolvedVillage || resolvedTown || geo.city || '';
      const resolvedTehsil = effTehsil || geo.tehsil || '';
      const resolvedDistrict = effDistrict || geo.district || '';
      const resolvedState = effState || geo.state || '';
      const resolvedPin = effPin || geo.pincode || '';
      const list = Array.isArray(geo.candidates) ? geo.candidates : [];
      const requiresConfirm = Boolean(geo.requiresPinConfirmation || geo.precision === 'coarse');

      setAddrDraft(resolvedAddr);
      if (resolvedVillage) setVillageDraft(resolvedVillage);
      if (resolvedTown) setTownDraft(resolvedTown);
      setCityDraft(resolvedCity);
      setTehsilDraft(resolvedTehsil);
      setDistrictDraft(resolvedDistrict);
      setStateDraft(resolvedState);
      if (resolvedPin) setPinDraft(resolvedPin);
      setGeoCandidates(list.length > 1 ? list : []);
      setDraftPinCoords({ lat: geo.lat, lng: geo.lng, source: 'geocoded-address' });
      setNeedsPinConfirm(requiresConfirm);
      setShowCustomerPinMap(true);

      if (requiresConfirm) {
        setSearchErr(
          geo.warning ||
            'Multiple or approximate matches found. Select the right location or drag the map pin below and tap Confirm Pin.'
        );
      }

      onUpdateCustomerLocation({
        address: resolvedAddr,
        villageLocality: resolvedVillage || undefined,
        town: resolvedTown || undefined,
        city: resolvedCity,
        tehsil: resolvedTehsil,
        district: resolvedDistrict,
        state: resolvedState,
        pincode: resolvedPin,
        houseNo: houseNoDraft.trim(),
        landmark: landmarkDraft.trim(),
        lat: geo.lat,
        lng: geo.lng,
        locationSource: 'geocoded-address',
        locationConfirmed: !requiresConfirm,
      });
    } catch (err) {
      setSearchErr(
        err instanceof Error
          ? err.message
          : 'Unable to verify address. Please enter your village, locality, landmark, tehsil, or district.'
      );
    } finally {
      setSearching(false);
    }
  };

  const handleDetectGps = async () => {
    setSearchErr('');
    setSearching(true);
    const myGpsSeq = ++gpsRevSeqRef.current;
    try {
      const gps = await getCurrentBrowserGps();
      const cachedRev = getCachedReverseGeocode(gps.lat, gps.lng);

      const initialAddr = cachedRev?.addressLine1 || cachedRev?.formattedAddress || '';
      const initialVillage = cachedRev?.villageLocality || '';
      const initialTown = cachedRev?.town || cachedRev?.city || '';
      const initialCity = cachedRev?.city || initialVillage || initialTown || '';
      const initialTehsil = cachedRev?.tehsil || '';
      const initialDistrict = cachedRev?.district || '';
      const initialState = cachedRev?.state || '';
      const initialPin = cachedRev?.pincode || '';

      const preservedHouseNo = (houseNoDraft || customerProfile.houseNo || '').trim();
      const preservedLandmark = (landmarkDraft || customerProfile.landmark || '').trim();
      if (cachedRev) {
        setAddrDraft(initialAddr);
        setVillageDraft(initialVillage);
        setTownDraft(initialTown);
        setCityDraft(initialCity);
        setTehsilDraft(initialTehsil);
        setDistrictDraft(initialDistrict);
        setStateDraft(initialState);
        setPinDraft(initialPin);
      }

      // Immediately lock GPS & start <=15 KM shop discovery without waiting for reverse geocoder
      onUpdateCustomerLocation({
        address: initialAddr || 'Live GPS Location',
        villageLocality: initialVillage || undefined,
        town: initialTown || undefined,
        city: initialCity || initialDistrict || 'GPS Area',
        tehsil: initialTehsil,
        district: initialDistrict,
        state: initialState,
        pincode: initialPin,
        houseNo: preservedHouseNo,
        landmark: preservedLandmark,
        lat: gps.lat,
        lng: gps.lng,
        locationSource: 'gps',
        locationConfirmed: true,
      });
      setSearching(false);

      if (!cachedRev) {
        void reverseGeocodeViaServer(gps.lat, gps.lng)
          .then((rev) => {
            if (gpsRevSeqRef.current !== myGpsSeq) return;
            const resolvedAddr = rev.addressLine1 || rev.formattedAddress || '';
            const resolvedVillage = rev.villageLocality || '';
            const resolvedTown = rev.town || rev.city || '';
            const resolvedCity = rev.city || resolvedVillage || resolvedTown || '';
            const resolvedTehsil = rev.tehsil || '';
            const resolvedDistrict = rev.district || '';
            const resolvedState = rev.state || '';
            const resolvedPin = rev.pincode || '';
            if (!resolvedAddr && !resolvedCity && !resolvedPin) return;

            setAddrDraft(resolvedAddr);
            setVillageDraft(resolvedVillage);
            setTownDraft(resolvedTown);
            setCityDraft(resolvedCity);
            setTehsilDraft(resolvedTehsil);
            setDistrictDraft(resolvedDistrict);
            setStateDraft(resolvedState);
            setPinDraft(resolvedPin);

            onUpdateCustomerLocation({
              address: resolvedAddr || 'Live GPS Location',
              villageLocality: resolvedVillage || undefined,
              town: resolvedTown || undefined,
              city: resolvedCity || resolvedDistrict || 'GPS Area',
              tehsil: resolvedTehsil,
              district: resolvedDistrict,
              state: resolvedState,
              pincode: resolvedPin,
              houseNo: preservedHouseNo,
              landmark: preservedLandmark,
              lat: gps.lat,
              lng: gps.lng,
              locationSource: 'gps',
              locationConfirmed: true,
            });
          })
          .catch(() => {
            // Keep GPS coordinates even if reverse lookup is unavailable
          });
      }
    } catch (err) {
      setSearchErr(
        err instanceof Error
          ? err.message
          : 'GPS access denied. Please enter your full village, mohalla, town, tehsil, and district address below.'
      );
      setSearching(false);
    }
  };

  // Strict 15 KM HAVERSINE STRAIGHT-LINE RADIUS + verified shop GPS coordinates (never PIN centroids)
  const hasCustomerCoords =
    customerProfile.locationConfirmed &&
    customerProfile.locationSource !== 'pincode-centroid' &&
    isValidLatLng(customerProfile.lat, customerProfile.lng);
  const fullSavedAddress = formatFullCustomerAddress(customerProfile);
  const liveDraftPreview = formatFullCustomerAddress({
    houseNo: houseNoDraft,
    address: addrDraft,
    landmark: landmarkDraft,
    villageLocality: villageDraft,
    town: townDraft,
    city: cityDraft,
    tehsil: tehsilDraft,
    district: districtDraft,
    state: stateDraft,
    pincode: pinDraft,
  });

  const effectiveLimitKm = Math.min(15, radiusKm);
  const shopsWithLiveDistance = useMemo<Shop[]>(() => {
    if (!hasCustomerCoords) return [];
    const list: Shop[] = [];
    for (const s of shops) {
      if (
        !isApprovedActiveRetailer(s) ||
        !isValidLatLng(s.lat, s.lng) ||
        s.locationSource === 'pincode-centroid'
      ) {
        continue;
      }
      const straightKm =
        Math.round(calculateDistanceKm(customerProfile.lat, customerProfile.lng, s.lat, s.lng) * 100) /
        100;
      if (straightKm > effectiveLimitKm) continue;

      const hasLiveSnapshot = Boolean(liveMaterialShopIds?.has(s.id)) || hasShopMaterialsSnapshot(s.id);
      const resolvedMaterials = hasLiveSnapshot
        ? (Array.isArray(s.materials) ? s.materials : [])
        : (Array.isArray(s.materials) && s.materials.length > 0
            ? s.materials
            : (hydratedMaterialsByShop[s.id] ?? []));

      const metric = roadMetricsByShop?.[s.id];
      const hasRoad = Boolean(metric?.routeAvailable && metric.roadDistanceKm !== null);
      list.push({
        ...s,
        materials: resolvedMaterials,
        distanceKm: straightKm,
        straightLineKm: straightKm,
        roadDistanceKm: hasRoad ? metric!.roadDistanceKm : undefined,
        durationMinutes: hasRoad ? metric!.durationMinutes ?? undefined : undefined,
        routeStatus: hasRoad ? 'verified' : 'unavailable',
        distanceSource: 'straight-line-gps',
        isEstimated: false,
      });
    }
    return list.sort((a, b) => a.distanceKm - b.distanceKm);
  }, [
    hasCustomerCoords,
    customerProfile.lat,
    customerProfile.lng,
    shops,
    liveMaterialShopIds,
    hydratedMaterialsByShop,
    roadMetricsByShop,
    effectiveLimitKm,
  ]);

  // Ensure every shop in the selected radius has real Firestore materials hydrated for instant product search
  useEffect(() => {
    if (!hasCustomerCoords || shopsWithLiveDistance.length === 0) {
      setInventoryChecking(false);
      return;
    }
    const uncachedIds = shopsWithLiveDistance
      .filter(
        (s) =>
          !liveMaterialShopIds?.has(s.id) &&
          !hasShopMaterialsSnapshot(s.id) &&
          !(s.id in hydratedMaterialsByShop)
      )
      .map((s) => s.id);
    if (uncachedIds.length === 0) {
      setInventoryChecking(false);
      return;
    }

    let cancelled = false;
    setInventoryChecking(true);
    void hydrateShopMaterialsBatch(uncachedIds)
      .then((fetchedMap) => {
        if (cancelled || fetchedMap.size === 0) return;
        setHydratedMaterialsByShop((prev) => {
          const next = { ...prev };
          fetchedMap.forEach((items, id) => {
            next[id] = items;
          });
          return next;
        });
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setInventoryChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [hasCustomerCoords, shopsWithLiveDistance, liveMaterialShopIds, hydratedMaterialsByShop]);

  const hasActiveProductSearch = normalizeProductQuery(deferredProductQuery).length > 0;
  const { filteredShops: displayedShops, matchedProductsByShopId } = useMemo(
    () => filterShopsByProductQuery(shopsWithLiveDistance, deferredProductQuery),
    [shopsWithLiveDistance, deferredProductQuery]
  );

  const [highlightedId, setHighlightedId] = useState(displayedShops[0]?.id ?? '');
  const activeHighlightedId = displayedShops.some((s) => s.id === highlightedId)
    ? highlightedId
    : (displayedShops[0]?.id ?? '');
  const [visibleShopCount, setVisibleShopCount] = useState(10);

  useEffect(() => {
    setVisibleShopCount(10);
  }, [radiusKm, deferredProductQuery, customerProfile.lat, customerProfile.lng]);

  return (
    <div className="space-y-4">
      {/* Real GPS & Pan-India Full Address Search */}
      <form
        onSubmit={(e) => void handleApplyAddress(e)}
        className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 space-y-3 shadow-sm relative"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <div className="w-8 h-8 rounded-full bg-indigo-50 text-[#2800B8] flex items-center justify-center shrink-0 mt-0.5">
              <MapPin className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-[11px] font-bold text-slate-500">
                {t('home.savedDeliveryAddr')}
              </div>
              <p className="text-xs sm:text-sm font-bold text-slate-900 whitespace-normal break-words leading-snug">
                {hasCustomerCoords
                  ? fullSavedAddress || t('home.gpsLocked')
                  : t('home.confirmLocTitle')}
              </p>
              {hasCustomerCoords ? (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {customerProfile.city && (
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold">
                      {customerProfile.city}
                    </span>
                  )}
                  {customerProfile.district && (
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold">
                      {t('home.districtTag', { val: customerProfile.district })}
                    </span>
                  )}
                  {customerProfile.state && (
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold">
                      {customerProfile.state}
                    </span>
                  )}
                  {customerProfile.pincode && (
                    <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-[#2800B8] font-bold tabular-nums">
                      {t('home.pinTag', { val: customerProfile.pincode })}
                    </span>
                  )}
                  <span className="text-slate-400 font-mono-num">
                    ({customerProfile.lat.toFixed(4)}, {customerProfile.lng.toFixed(4)})
                  </span>
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">
                  {t('home.allowGpsHint')}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('city-discovery')}
                className="px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-[#2800B8] text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5" />
                <span>City & Category</span>
              </button>
            )}
            <button
              type="button"
              disabled={searching}
              onClick={() => void handleDetectGps()}
              className="px-3 py-2 rounded-xl bg-[#0066FF] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {searching ? t('home.detecting') : t('home.useGps')}
            </button>
            <button
              type="button"
              onClick={() => {
                productSearchCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                productSearchInputRef.current?.focus();
              }}
              className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer"
              aria-label="Adjust search radius"
            >
              <Settings2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="space-y-2.5 pt-1 border-t border-slate-100">
          <PanIndiaAddressSearch
            initialValue={addrDraft}
            placeholder="Enter complete address (e.g. Parwariya Village, Fatehganj West, Tehsil Meerganj, District Bareilly, UP 243501)"
            searchBusy={searching}
            onQueryChange={(val) => {
              setAddrDraft(val);
            }}
            onSearchSubmit={(q) => void handleSearchCompleteAddress(q)}
            onSelectSuggestion={handlePickSuggestion}
          />
          <div className="grid grid-cols-2 sm:grid-cols-12 gap-2">
            <input
              type="text"
              value={houseNoDraft}
              onChange={(e) => setHouseNoDraft(e.target.value)}
              placeholder="House / Shop No."
              className="col-span-1 sm:col-span-3 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 outline-none focus:border-[#2800B8]"
            />
            <input
              type="text"
              value={landmarkDraft}
              onChange={(e) => setLandmarkDraft(e.target.value)}
              placeholder="Gali / Mohalla / Landmark"
              className="col-span-1 sm:col-span-3 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 outline-none focus:border-[#2800B8]"
            />
            <input
              type="text"
              value={cityDraft}
              onChange={(e) => setCityDraft(e.target.value)}
              placeholder="Village / City *"
              className="col-span-1 sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 outline-none focus:border-[#2800B8]"
            />
            <input
              type="text"
              value={tehsilDraft}
              onChange={(e) => setTehsilDraft(e.target.value)}
              placeholder="Tehsil / Block"
              className="col-span-1 sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 outline-none focus:border-[#2800B8]"
            />
            <input
              type="text"
              value={districtDraft}
              onChange={(e) => setDistrictDraft(e.target.value)}
              placeholder="District *"
              className="col-span-1 sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 outline-none focus:border-[#2800B8]"
            />
            <input
              type="text"
              value={stateDraft}
              onChange={(e) => setStateDraft(e.target.value)}
              placeholder="State (e.g. Uttar Pradesh)"
              className="col-span-1 sm:col-span-4 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 outline-none focus:border-[#2800B8]"
            />
            <input
              type="text"
              maxLength={6}
              value={pinDraft}
              onChange={(e) => {
                setPinDraft(e.target.value.replace(/[^\d]/g, '').slice(0, 6));
              }}
              placeholder="Postal PIN (Optional)"
              className="col-span-1 sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 outline-none tabular-nums focus:border-[#2800B8]"
            />
            <button
              type="button"
              onClick={() => setShowCustomerPinMap((v) => !v)}
              className="col-span-1 sm:col-span-3 px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-50/80 hover:bg-indigo-100 text-[#2800B8] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>{showCustomerPinMap ? 'Hide Map Pin' : 'Adjust Map Pin'}</span>
            </button>
            <button
              type="submit"
              disabled={searching}
              className="col-span-1 sm:col-span-3 px-3 py-2 rounded-xl bg-[#2800B8] hover:bg-[#1E008C] text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
            >
              <Search className="w-3.5 h-3.5" />
              <span>{searching ? t('common.loading') : t('shops.find15KmBtn')}</span>
            </button>
          </div>

          {geoCandidates.length > 1 && (
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-2.5 space-y-1.5">
              <div className="text-[11px] font-bold text-[#2800B8]">
                Multiple matching places found — select your exact village/locality:
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto">
                {geoCandidates.map((cand) => (
                  <button
                    key={cand.id}
                    type="button"
                    onClick={() => handlePickSuggestion(cand)}
                    className="text-left px-2.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#2800B8] text-xs cursor-pointer"
                  >
                    <div className="font-bold text-slate-900 line-clamp-1">{cand.formatted}</div>
                    <div className="text-[10px] text-slate-600 line-clamp-1">
                      {[cand.city, cand.tehsil, cand.district, cand.state].filter(Boolean).join(' · ')}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {(showCustomerPinMap || needsPinConfirm) && (
            <LocationPinPickerMap
              lat={draftPinCoords.lat}
              lng={draftPinCoords.lng}
              locationSource={draftPinCoords.source}
              requiresPinConfirmation={needsPinConfirm}
              heightClassName="h-48"
              title="Pin Exact Village / Delivery Spot on Map"
              addressLabel={liveDraftPreview || fullSavedAddress}
              busyGps={searching}
              onRequestLiveGps={() => {
                setNeedsPinConfirm(false);
                void handleDetectGps();
              }}
              onConfirmCurrentPin={() => {
                setNeedsPinConfirm(false);
                setSearchErr('');
                onUpdateCustomerLocation({
                  address: addrDraft.trim() || liveDraftPreview || 'Delivery Site',
                  villageLocality: villageDraft.trim() || undefined,
                  town: townDraft.trim() || undefined,
                  city: cityDraft.trim(),
                  tehsil: tehsilDraft.trim(),
                  district: districtDraft.trim(),
                  state: stateDraft.trim(),
                  pincode: pinDraft.trim(),
                  houseNo: houseNoDraft.trim(),
                  landmark: landmarkDraft.trim(),
                  lat: draftPinCoords.lat,
                  lng: draftPinCoords.lng,
                  locationSource: 'map-pin',
                  locationConfirmed: true,
                });
              }}
              onChangeCoordinates={(nextLat, nextLng, src) => {
                setNeedsPinConfirm(false);
                setSearchErr('');
                setDraftPinCoords({ lat: nextLat, lng: nextLng, source: src });
                onUpdateCustomerLocation({
                  address: addrDraft.trim() || liveDraftPreview || 'Delivery Site',
                  villageLocality: villageDraft.trim() || undefined,
                  town: townDraft.trim() || undefined,
                  city: cityDraft.trim(),
                  tehsil: tehsilDraft.trim(),
                  district: districtDraft.trim(),
                  state: stateDraft.trim(),
                  pincode: pinDraft.trim(),
                  houseNo: houseNoDraft.trim(),
                  landmark: landmarkDraft.trim(),
                  lat: nextLat,
                  lng: nextLng,
                  locationSource: src,
                  locationConfirmed: true,
                });
              }}
            />
          )}

          {(pinBusy || pinInfo || pinErr) && (
            <div className="rounded-xl bg-indigo-50/70 border border-indigo-200 px-3 py-2 text-[11px] space-y-1.5">
              {pinBusy && <span className="font-semibold text-[#2800B8]">{t('addr.pinLookingUp')}</span>}
              {pinErr && <span className="font-semibold text-amber-800">{pinErr}</span>}
              {pinInfo && !pinBusy && (
                <>
                  <div className="font-bold text-slate-900">
                    Postal PIN {pinInfo.pincode} (text only): {pinInfo.district} · {pinInfo.state}
                  </div>
                  {pinInfo.localities.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-slate-600 font-semibold">{t('addr.areaPo')}</span>
                      {pinInfo.localities.slice(0, 6).map((loc) => (
                        <button
                          key={loc}
                          type="button"
                          onClick={() => {
                            setAddrDraft((prev) => prev || loc);
                            if (!cityDraft) setCityDraft(loc);
                          }}
                          className="px-2 py-0.5 rounded-lg bg-white border border-indigo-200 text-[#2800B8] font-bold hover:bg-indigo-100 cursor-pointer"
                        >
                          {loc}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {liveDraftPreview && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700 whitespace-normal break-words">
              <span>{liveDraftPreview}</span>
            </div>
          )}
        </div>
        {(searchErr || (gpsDenied && gpsNotice)) && (
          <p className="text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl whitespace-normal break-words">
            {searchErr || gpsNotice}
          </p>
        )}
      </form>

      {shopsError && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 text-xs font-semibold text-rose-800">
          {shopsError}
        </div>
      )}

      {/* Map + Shop List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 lg:sticky lg:top-20">
          <Suspense fallback={<div className="h-[340px] rounded-3xl bg-slate-100 animate-pulse border border-slate-200" />}>
            <NearbyShopsMap
              shops={displayedShops}
              selectedShopId={activeHighlightedId}
              radiusKm={radiusKm}
              centerLabel={hasCustomerCoords ? fullSavedAddress || t('home.yourArea') : t('home.confirmLocTitle')}
              customerLat={customerProfile.lat}
              customerLng={customerProfile.lng}
              geoapifyConfigured={geoapifyConfigured}
              onSelectShop={(s) => setHighlightedId(s.id)}
            />
          </Suspense>
        </div>

        <div className="lg:col-span-7 space-y-3.5">
          {/* Large Product Search Box + Search Radius (3 KM, 5 KM, 10 KM, 15 KM) at top of Shop List */}
          <div
            id="nearby-product-search-card"
            ref={productSearchCardRef}
            className="bg-white rounded-3xl border border-indigo-200/90 p-3.5 sm:p-4 shadow-sm space-y-3"
          >
            <div className="relative flex items-center">
              <Search className="w-5 h-5 text-[#2800B8] absolute left-4 pointer-events-none" />
              <input
                ref={productSearchInputRef}
                type="search"
                value={productQuery}
                onChange={(e) => setProductQuery(e.target.value)}
                placeholder={t('shops.productSearchPlaceholder')}
                aria-label={t('shops.productSearchPlaceholder')}
                className="w-full min-h-[50px] pl-12 pr-11 py-2.5 rounded-2xl border-2 border-indigo-100 bg-slate-50/80 focus:bg-white focus:border-[#2800B8] text-sm sm:text-base font-semibold text-slate-900 placeholder:text-slate-400 outline-none transition-colors"
              />
              {productQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setProductQuery('');
                    productSearchInputRef.current?.focus();
                  }}
                  aria-label={t('shops.clearProductSearch')}
                  className="absolute right-2.5 w-8 h-8 rounded-full bg-slate-200/80 hover:bg-slate-300 text-slate-700 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <span className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#2800B8]" />
                <span>{t('shops.searchRadiusTitle')}:</span>
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {[3, 5, 10, 15].map((km) => (
                  <button
                    key={km}
                    type="button"
                    onClick={() => setRadiusKm(km)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold tabular-nums cursor-pointer transition-colors ${
                      radiusKm === km
                        ? 'bg-[#2800B8] text-white shadow-xs'
                        : 'bg-[#F0ECFF] text-[#2800B8] hover:bg-indigo-100'
                    }`}
                  >
                    {km} KM
                  </button>
                ))}
              </div>
            </div>

            <p className="text-[11px] text-slate-500 font-medium leading-snug">
              {t('shops.productSearchHint')}
            </p>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-bold text-slate-900 text-base tabular-nums flex items-center gap-2">
                <span>
                  {hasActiveProductSearch
                    ? t('shops.productFoundWithin', {
                        count: displayedShops.length,
                        query: deferredProductQuery.trim(),
                        km: radiusKm,
                      })
                    : t('shops.foundWithin', { count: displayedShops.length, km: radiusKm })}
                </span>
                {inventoryChecking && hasActiveProductSearch && (
                  <Loader2 className="w-4 h-4 animate-spin text-[#2800B8] shrink-0" />
                )}
              </h2>
              <p className="text-[11px] text-slate-500">
                {inventoryChecking && hasActiveProductSearch
                  ? t('shops.checkingInventory')
                  : t('map.roadRadiusNote')}
              </p>
            </div>
          </div>

          {!hasCustomerCoords ? (
            <div className="bg-amber-50 rounded-3xl border border-amber-200 p-8 text-center space-y-2">
              <p className="font-display font-bold text-amber-950">
                {t('home.confirmLocTitle')}
              </p>
              <p className="text-xs text-amber-800">
                {t('home.confirmLocDesc')}
              </p>
            </div>
          ) : shopsLoading && shopsWithLiveDistance.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-8 flex flex-col items-center justify-center gap-2 text-center">
              <Loader2 className="w-6 h-6 animate-spin text-[#2800B8]" />
              <p className="font-display font-bold text-sm text-slate-900">
                {t('home.findingNearby')}
              </p>
            </div>
          ) : hasActiveProductSearch && inventoryChecking && displayedShops.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-8 flex flex-col items-center justify-center gap-2 text-center">
              <Loader2 className="w-6 h-6 animate-spin text-[#2800B8]" />
              <p className="font-display font-bold text-sm text-slate-900">
                {t('shops.checkingInventory')}
              </p>
            </div>
          ) : displayedShops.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-7 text-center space-y-3">
              <p className="font-display font-bold text-slate-900">
                {hasActiveProductSearch
                  ? t('shops.noProductMatchTitle', {
                      km: radiusKm,
                      query: deferredProductQuery.trim(),
                    })
                  : t('shops.emptyTitle', { km: radiusKm })}
              </p>
              <p className="text-xs text-slate-500">
                {hasActiveProductSearch ? t('shops.noProductMatchSub') : t('shops.emptySub')}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {radiusKm < 15 && (
                  <button
                    type="button"
                    onClick={() => setRadiusKm(15)}
                    className="px-4 py-2 rounded-full bg-[#2800B8] hover:bg-[#1E008C] text-white text-xs font-bold cursor-pointer"
                  >
                    {hasActiveProductSearch ? t('shops.expandTo15Km') : `15 ${t('common.km')}`}
                  </button>
                )}
                {hasActiveProductSearch && (
                  <button
                    type="button"
                    onClick={() => setProductQuery('')}
                    className="px-4 py-2 rounded-full bg-[#F0ECFF] hover:bg-indigo-100 text-[#2800B8] text-xs font-bold cursor-pointer"
                  >
                    {t('shops.clearProductSearch')}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {displayedShops.slice(0, visibleShopCount).map((shop) => {
                const isHighlighted = shop.id === activeHighlightedId;
                const matchedItems = hasActiveProductSearch
                  ? (matchedProductsByShopId[shop.id] ?? []).slice(0, 3)
                  : [];
                const hasVerifiedRoad =
                  shop.routeStatus === 'verified' && typeof shop.roadDistanceKm === 'number';
                const shownKm =
                  typeof shop.straightLineKm === 'number' ? shop.straightLineKm : shop.distanceKm;
                const shopImg = getRetailerShopImage(shop);
                const authenticPlace =
                  formatAuthenticLocationLabel(shop, { includePincode: true }) || shop.address;

                return (
                  <div
                    key={shop.id}
                    onClick={() => {
                      setHighlightedId(shop.id);
                      onSelectShop(shop);
                    }}
                    className={`perf-card bg-white rounded-3xl border p-3.5 sm:p-4 shadow-sm transition-all cursor-pointer hover:border-[#2800B8] ${
                      isHighlighted ? 'border-[#2800B8] ring-2 ring-indigo-500/15' : 'border-slate-200/90'
                    }`}
                  >
                    <div className="flex items-start sm:items-center gap-3 sm:gap-3.5 min-w-0">
                      <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border border-slate-200 shrink-0 relative bg-slate-100">
                        {shopImg ? (
                          <CachedImage
                            src={shopImg}
                            alt={shop.name}
                            className="w-full h-full object-cover"
                            fallback={<ShopFrontArtwork shopName={shop.name} className="w-full h-full object-cover" />}
                          />
                        ) : (
                          <ShopFrontArtwork shopName={shop.name} className="w-full h-full object-cover" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <h3 className="font-display font-extrabold text-[15px] sm:text-base text-slate-900 truncate">
                            {shop.name}
                          </h3>
                          {shop.verified && <BadgeCheck className="w-4 h-4 text-blue-600 shrink-0" />}
                        </div>

                        <p className="flex items-start gap-1.5 text-xs text-slate-600 font-medium leading-snug">
                          <MapPin className="w-3.5 h-3.5 text-[#2800B8] shrink-0 mt-0.5" />
                          <span className="line-clamp-2 break-words">{authenticPlace}</span>
                        </p>

                        <div className="pt-1 flex flex-wrap items-center justify-between gap-2 min-w-0">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[#F0ECFF] text-[#2800B8] text-xs font-extrabold tabular-nums whitespace-nowrap max-w-full">
                            <MapPin className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {shownKm} KM{hasVerifiedRoad ? ` · ${shop.roadDistanceKm} KM road` : ''}
                            </span>
                          </span>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectShop(shop);
                            }}
                            className="shrink-0 ml-auto inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-xl bg-[#2800B8] hover:bg-[#1E008C] active:scale-[0.98] text-white text-xs font-bold whitespace-nowrap cursor-pointer shadow-xs transition-colors"
                          >
                            <span>{t('home.viewShop')}</span>
                            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {matchedItems.length > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-indigo-100 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#2800B8]">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>{t('shops.inStockMatch')}</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          {matchedItems.map((item) => {
                            const itemPricing = resolveStoredProductGstPricing(item);
                            const itemGallery = getProductGalleryUrls(item);
                            const itemCover = getProductListingThumbnailUrl(item);
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setInspectedNearbyProduct({ product: item, shop });
                                }}
                                className="flex items-center gap-2 bg-[#F7F5FF] hover:bg-indigo-50 border border-indigo-100 rounded-xl p-2 min-w-0 text-left cursor-pointer transition-colors"
                              >
                                <div className="relative w-9 h-9 rounded-lg overflow-hidden shrink-0 border border-indigo-100 bg-white">
                                  {itemCover ? (
                                    <CachedImage
                                      src={itemCover}
                                      alt={item.name}
                                      className="w-full h-full object-cover"
                                      fallback={<MaterialArtwork type={item.type} className="w-full h-full object-cover" />}
                                    />
                                  ) : (
                                    <MaterialArtwork type={item.type} className="w-full h-full object-cover" />
                                  )}
                                  {itemGallery.length > 1 && (
                                    <span className="absolute bottom-0 right-0 bg-slate-900/80 text-white text-[8px] font-bold px-1 rounded-tl tabular-nums">
                                      {itemGallery.length}
                                    </span>
                                  )}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-bold text-slate-900 truncate">
                                    {item.name}
                                  </div>
                                  <div className="text-[11px] font-extrabold text-[#2800B8] tabular-nums truncate">
                                    ₹{itemPricing.finalPrice.toLocaleString('en-IN')}/{item.unit}
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              {visibleShopCount < displayedShops.length && (
                <button
                  type="button"
                  onClick={() => setVisibleShopCount((c) => c + 10)}
                  className="w-full py-3 rounded-2xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-[#2800B8] font-bold text-xs sm:text-sm cursor-pointer"
                >
                  View more shops ({displayedShops.length - visibleShopCount} remaining)
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {inspectedNearbyProduct && (() => {
        const liveShop =
          shops.find((s) => s.id === inspectedNearbyProduct.shop.id) ??
          inspectedNearbyProduct.shop;
        const hydratedList = hydratedMaterialsByShop[liveShop.id];
        const liveProd =
          hydratedList?.find((m) => m.id === inspectedNearbyProduct.product.id) ??
          liveShop.materials.find((m) => m.id === inspectedNearbyProduct.product.id) ??
          inspectedNearbyProduct.product;
        return (
        <ProductDetailsModal
          product={liveProd}
          shop={liveShop}
          initialQty={
            cart.find(
              (c) =>
                c.materialId === liveProd.id &&
                c.shopId === liveShop.id
            )?.quantity ?? 1
          }
          onClose={() => setInspectedNearbyProduct(null)}
          onAddToCart={(prod, qty, targetShop, selectedVar) => {
            if (onAddProductToCart) {
              onAddProductToCart(prod, qty, targetShop, selectedVar);
            } else {
              onSelectShop(targetShop);
            }
            setInspectedNearbyProduct(null);
          }}
          onBuyNow={(prod, qty, targetShop, selectedVar) => {
            if (onQuickBuyProduct) {
              onQuickBuyProduct(prod, qty, targetShop, selectedVar);
            } else {
              onSelectShop(targetShop);
            }
            setInspectedNearbyProduct(null);
          }}
        />
        );
      })()}
    </div>
  );
};

interface ShopDetailsViewProps {
  shop: Shop;
  cart: CartItem[];
  isOwnShop?: boolean;
  isRangeLocked?: boolean;
  allowDirectoryView?: boolean;
  initialProduct?: MaterialItem | null;
  onInitialProductConsumed?: () => void;
  onNotify?: (msg: string) => void;
  hasMoreMaterials?: boolean;
  loadingMoreMaterials?: boolean;
  onLoadMoreMaterials?: () => Promise<void> | void;
  onSetCartQty: (
    material: MaterialItem,
    quantity: number,
    variant?: ProductVariant
  ) => void;
  onProceedToOrder: () => void;
  onGoAddMaterial?: () => void;
  onEditMaterial?: (material: MaterialItem) => void;
  onDeleteMaterial?: (material: MaterialItem) => Promise<void> | void;
  onBackToShops?: () => void;
}

export const ShopDetailsView: React.FC<ShopDetailsViewProps> = ({
  shop,
  cart,
  isOwnShop = false,
  isRangeLocked = false,
  allowDirectoryView = false,
  initialProduct = null,
  onInitialProductConsumed,
  onNotify,
  hasMoreMaterials = false,
  loadingMoreMaterials = false,
  onLoadMoreMaterials,
  onSetCartQty,
  onProceedToOrder,
  onGoAddMaterial,
  onEditMaterial,
  onDeleteMaterial,
  onBackToShops,
}) => {
  const { language, t } = useLanguage();
  const isHi = language === 'hi';
  const [activeTab, setActiveTab] = useState<'products' | 'reviews' | 'about' | 'orders'>('products');
  const [categoryFilter, setCategoryFilter] = useState<'All' | MaterialCategory>('All');
  const [selectedPost, setSelectedPost] = useState<MaterialItem | null>(null);
  const [sharedNotice, setSharedNotice] = useState(false);
  const [productSearch, setProductSearch] = useState('');
  const deferredProductSearch = useDeferredValue(productSearch);
  const [showAllProducts, setShowAllProducts] = useState(false);
  const [visibleGridCount, setVisibleGridCount] = useState(24);
  const [showMessageModal, setShowMessageModal] = useState(false);
  const [inquiryNote, setInquiryNote] = useState('');
  const [inquirySent, setInquirySent] = useState(false);
  const [isFollowing, setIsFollowing] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem('opm_followed_shops');
      if (!raw) return false;
      const list = JSON.parse(raw) as string[];
      return Array.isArray(list) && list.includes(shop.id);
    } catch {
      return false;
    }
  });

  useEffect(() => {
    setVisibleGridCount(24);
  }, [shop.id, categoryFilter, deferredProductSearch]);

  useEffect(() => {
    setProductSearch('');
    setCategoryFilter('All');
    setShowAllProducts(false);
  }, [shop.id]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('opm_followed_shops');
      const list = raw ? (JSON.parse(raw) as string[]) : [];
      setIsFollowing(Array.isArray(list) && list.includes(shop.id));
    } catch {
      setIsFollowing(false);
    }
  }, [shop.id]);

  useEffect(() => {
    if (!initialProduct) return;
    setSelectedPost(initialProduct);
    onInitialProductConsumed?.();
  }, [initialProduct, onInitialProductConsumed]);

  const toggleFollow = () => {
    setIsFollowing((prev) => {
      const next = !prev;
      try {
        const raw = localStorage.getItem('opm_followed_shops');
        const list = raw ? (JSON.parse(raw) as string[]) : [];
        const updated = next
          ? Array.from(new Set([...(Array.isArray(list) ? list : []), shop.id]))
          : (Array.isArray(list) ? list : []).filter((id) => id !== shop.id);
        localStorage.setItem('opm_followed_shops', JSON.stringify(updated));
      } catch {
        // Ignore storage restrictions
      }
      return next;
    });
  };

  const handleShareShop = async () => {
    const payload = buildShopSharePayload({ shop });
    const result = await shareLinkWithFallback(payload);
    if (result === 'shared' || result === 'copied') {
      setSharedNotice(true);
      setTimeout(() => setSharedNotice(false), 2400);
      if (result === 'copied') {
        onNotify?.(
          isHi
            ? 'दुकान का लिंक कॉपी हो गया! अब दोस्तों को भेज सकते हैं।'
            : 'Shop link copied! You can send it to friends now.'
        );
      }
    } else if (result === 'failed') {
      onNotify?.(
        isHi
          ? 'लिंक कॉपी नहीं हो सका, कृपया ब्राउज़र से शेयर करें।'
          : 'Could not copy link automatically.'
      );
    }
  };

  const isDirectoryOutside15Km = isRangeLocked && !isOwnShop && allowDirectoryView;

  const safeMaterials = Array.isArray(shop.materials) ? shop.materials : [];
  const liveSelectedPost = useMemo(
    () =>
      selectedPost
        ? safeMaterials.find((m) => m.id === selectedPost.id) ??
          (initialProduct && initialProduct.id === selectedPost.id ? initialProduct : null)
        : null,
    [selectedPost, safeMaterials, initialProduct]
  );

  useEffect(() => {
    if (selectedPost && !liveSelectedPost) {
      setSelectedPost(null);
    }
  }, [selectedPost, liveSelectedPost]);

  const shopCartItems = cart.filter((c) => c.shopId === shop.id);
  const totalCartValue =
    Math.round(
      shopCartItems.reduce((sum, i) => {
        const unitIncl =
          i.finalPrice !== undefined && Number.isFinite(i.finalPrice)
            ? i.finalPrice
            : Math.round(i.pricePerUnit * (1 + (i.gstPercent ?? 0) / 100) * 100) / 100;
        return sum + unitIncl * i.quantity;
      }, 0) * 100
    ) / 100;

  const activeSearchQuery = productSearch.trim();
  const hasActiveSearch = activeSearchQuery.length > 0;
  const effectiveSearchQuery = deferredProductSearch.trim() || activeSearchQuery;

  const visibleMaterials = useMemo(() => {
    const searched = effectiveSearchQuery
      ? searchShopCatalog(safeMaterials, effectiveSearchQuery, { includeOutOfStock: true })
      : safeMaterials;
    return categoryFilter === 'All'
      ? searched
      : searched.filter((m) => m.type === categoryFilter);
  }, [safeMaterials, categoryFilter, effectiveSearchQuery]);

  useEffect(() => {
    if (visibleMaterials.length === 0) return;
    const thumbs = visibleMaterials
      .slice(0, 8)
      .map((m) => getProductListingThumbnailUrl(m))
      .filter((u): u is string => Boolean(u));
    if (thumbs.length > 0) {
      preloadImageUrls(thumbs);
    }
  }, [shop.id, visibleMaterials]);

  const dynamicProductTypes = Array.from(
    new Set(safeMaterials.map((m) => m.type).filter(Boolean))
  );
  const categories: string[] = [
    'All',
    ...(dynamicProductTypes.length > 0
      ? dynamicProductTypes
      : ['Cement', 'Bricks', 'Steel', 'Sand']),
  ];

  const openPostModal = (mat: MaterialItem) => {
    setSelectedPost(mat);
  };

  const hasVerifiedRoad =
    shop.routeStatus === 'verified' && typeof shop.roadDistanceKm === 'number';
  const roadKmValue =
    typeof shop.straightLineKm === 'number' ? shop.straightLineKm : shop.distanceKm ?? 0;
  const retailerCoverPhoto = getRetailerShopImage(shop, { allowUnapprovedOwnerView: isOwnShop });
  const retailerAvatarPhoto = getRetailerOwnerImage(shop, { allowUnapprovedOwnerView: isOwnShop });
  const nameWords = (shop.name || 'Shop').trim().split(/\s+/);
  const firstWord = nameWords[0] || shop.name || 'Shop';
  const remainingWords = nameWords.slice(1).join(' ');
  const fullFormattedAddress = useMemo(() => {
    const authentic = formatAuthenticLocationLabel(shop, {
      includePincode: true,
      includeCountry: true,
    });
    const base = (shop.address || '').trim();
    if (!authentic) return base;
    if (!base || authentic.toLowerCase().includes(base.toLowerCase())) {
      return authentic;
    }
    return `${base}, ${authentic}`;
  }, [shop]);

  const bannerTagline =
    (shop.bio && shop.bio.split(/[.\n]/)[0]?.trim().slice(0, 42)) ||
    'Build Stronger... Live Better...';

  if (isRangeLocked && !isOwnShop && !allowDirectoryView) {
    return (
      <div className="max-w-lg mx-auto bg-white rounded-3xl border border-rose-200 p-7 text-center space-y-4 shadow-sm">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
          <MapPin className="w-7 h-7" />
        </div>
        <h2 className="font-display font-extrabold text-lg text-slate-900">
          {t('shopDetails.rangeLockedBanner')}
        </h2>
        <p className="text-xs sm:text-sm text-slate-600">
          {typeof (shop.straightLineKm ?? shop.distanceKm) === 'number'
            ? `${shop.straightLineKm ?? shop.distanceKm} ${t('common.km')}`
            : t('shops.routeUnavailable')}
        </p>
        {onBackToShops && (
          <button
            type="button"
            onClick={onBackToShops}
            className="px-6 min-h-[44px] rounded-2xl bg-[#4A14D4] text-white font-bold text-sm cursor-pointer"
          >
            {t('shopDetails.changeLocationBtn')}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-3.5 pb-24 md:pb-8">
      {isDirectoryOutside15Km && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
          <span className="font-medium">
            City Directory View · This shop is outside the 15 KM home delivery radius from your current GPS location. You can browse all products and rates and call or message the shop directly.
          </span>
          {onBackToShops && (
            <button
              type="button"
              onClick={onBackToShops}
              className="font-bold text-[#2800B8] hover:underline whitespace-nowrap cursor-pointer"
            >
              Go Back
            </button>
          )}
        </div>
      )}
      {/* Main Top Profile Card */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
        {/* Top Hero Cover Banner */}
        <div className="relative h-36 sm:h-48 w-full overflow-hidden bg-slate-100">
          {retailerCoverPhoto ? (
            <CachedImage
              src={retailerCoverPhoto}
              alt={shop.name}
              priority
              className="w-full h-full object-cover"
              fallback={<ConstructionSkylineHero />}
            />
          ) : (
            <ConstructionSkylineHero />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-black/10 via-transparent to-white/45 pointer-events-none" />

          {/* Right Brand Callout & Purple Ribbon (Matches Reference Banner) */}
          <div className="absolute right-0 top-3 sm:top-5 flex flex-col items-end max-w-[64%] pointer-events-none">
            <div className="bg-white/92 backdrop-blur-xs pl-4 pr-3 sm:pl-6 sm:pr-5 py-1.5 sm:py-2 rounded-l-2xl shadow-sm text-right">
              <div className="font-display font-extrabold text-base sm:text-2xl text-[#4A14D4] leading-tight truncate">
                {firstWord}
              </div>
              {remainingWords && (
                <div className="font-display font-extrabold text-xs sm:text-base text-slate-900 leading-tight truncate">
                  {remainingWords}
                </div>
              )}
            </div>
            <div className="-mt-0.5 bg-gradient-to-r from-[#2D049E] via-[#4A14D4] to-[#5E24EB] text-white text-[10px] sm:text-xs font-bold italic px-4 sm:px-5 py-1 sm:py-1.5 rounded-l-xl shadow-md">
              {bannerTagline}
            </div>
          </div>
        </div>

        {/* Profile Identity + Metrics + Actions */}
        <div className="px-4 sm:px-6 pb-5">
          {/* Overlapping Logo Circle + Shop Name & Subtitle */}
          <div className="flex items-start gap-3.5 sm:gap-5">
            <div className="relative -mt-11 sm:-mt-14 shrink-0 z-10">
              <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-white p-1 border-[3px] border-[#5B21E6] shadow-md flex items-center justify-center overflow-hidden">
                {retailerAvatarPhoto ? (
                  <CachedImage
                    src={retailerAvatarPhoto}
                    alt={shop.name}
                    priority
                    className="w-full h-full object-cover rounded-full"
                  />
                ) : (
                  <svg
                    viewBox="0 0 120 120"
                    className="w-full h-full"
                    aria-label={`${shop.name} logo`}
                  >
                    <circle cx="60" cy="60" r="58" fill="#FFFFFF" />
                    <path
                      d="M28 50 L60 25 L92 50"
                      fill="none"
                      stroke="#3B10B8"
                      strokeWidth="5.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <rect x="52" y="42" width="7" height="7" rx="1" fill="#F97316" />
                    <rect x="61" y="42" width="7" height="7" rx="1" fill="#F97316" />
                    <rect x="52" y="51" width="7" height="7" rx="1" fill="#FB923C" />
                    <rect x="61" y="51" width="7" height="7" rx="1" fill="#FB923C" />
                    <text
                      x="60"
                      y="76"
                      textAnchor="middle"
                      fontSize="13.5"
                      fontWeight="900"
                      fill="#0F172A"
                      fontFamily="Plus Jakarta Sans, sans-serif"
                    >
                      {firstWord.slice(0, 10).toUpperCase()}
                    </text>
                    <text
                      x="60"
                      y="89"
                      textAnchor="middle"
                      fontSize="7.2"
                      fontWeight="800"
                      fill="#4A14D4"
                      fontFamily="Plus Jakarta Sans, sans-serif"
                    >
                      {(remainingWords || shop.shopType || 'LOCAL STORE').slice(0, 18).toUpperCase()}
                    </text>
                  </svg>
                )}
              </div>
              {shop.verified && (
                <span
                  className="absolute bottom-1 right-0.5 w-6 h-6 rounded-full bg-white flex items-center justify-center shadow-xs"
                  title={t('common.verified')}
                >
                  <BadgeCheck className="w-5 h-5 text-[#1D9BF0]" />
                </span>
              )}
            </div>

            <div className="pt-2.5 flex-1 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <h2 className="font-display font-extrabold text-base sm:text-xl text-slate-900 leading-snug truncate">
                    {shop.name}
                  </h2>
                  {shop.verified && <BadgeCheck className="w-4 h-4 sm:w-5 sm:h-5 text-[#1D9BF0] shrink-0" />}
                </div>
                <button
                  type="button"
                  onClick={() => void handleShareShop()}
                  aria-label={isHi ? 'दुकान का लिंक शेयर करें' : 'Share shop link'}
                  className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-[#4A14D4] text-[11px] font-bold cursor-pointer transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{sharedNotice ? (isHi ? 'कॉपी हुआ!' : 'Copied!') : isHi ? 'शेयर' : 'Share'}</span>
                </button>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5 truncate">
                {shop.shopType ? `Your Trusted ${shop.shopType} Partner` : 'Your Trusted Local Store'}
              </p>
            </div>
          </div>

          {/* 3-Column Metrics Row with Hairline Vertical Dividers */}
          <div className="mt-4 grid grid-cols-3 divide-x divide-slate-200 text-center py-1">
            <div className="px-1.5">
              <div className="flex items-center justify-center gap-1 font-display font-extrabold text-sm sm:text-base text-slate-900 tabular-nums">
                <Star className="w-4 h-4 text-amber-400 fill-amber-400 shrink-0" />
                <span>{Number(shop.rating || 5).toFixed(1)}</span>
              </div>
              <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 tabular-nums">
                ({shop.reviewCount ?? 0} Reviews)
              </div>
            </div>

            <div className="px-1.5">
              <div className="flex items-center justify-center gap-1.5 font-display font-extrabold text-sm sm:text-base text-slate-900 tabular-nums">
                <ShoppingBag className="w-4 h-4 text-[#4A14D4] shrink-0" />
                <span>{safeMaterials.length}{hasMoreMaterials ? '+' : ''}</span>
              </div>
              <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
                {t('shopDetails.productsStat')}
              </div>
            </div>

            <div className="px-1.5">
              <div className="flex items-center justify-center gap-1.5 font-display font-extrabold text-sm sm:text-base text-slate-900 tabular-nums">
                <Truck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{roadKmValue} {t('common.km')}</span>
              </div>
              <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
                {hasVerifiedRoad ? `${shop.roadDistanceKm} ${t('common.km')} ${t('map.roadDistanceLabel')}` : t('common.straightLine')}
              </div>
            </div>
          </div>

          {/* 3 Action Buttons: Follow | Message | Call */}
          <div className="mt-3.5 grid grid-cols-3 gap-2 sm:gap-3">
            {isOwnShop && onGoAddMaterial ? (
              <button
                type="button"
                onClick={onGoAddMaterial}
                className="min-h-[42px] px-3 rounded-full bg-gradient-to-r from-[#4A14D4] to-[#6326EB] hover:from-[#3B0DB3] hover:to-[#4A14D4] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span className="truncate">{t('nav.addProduct')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={toggleFollow}
                className={`min-h-[42px] px-3 rounded-full font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap transition-colors ${
                  isFollowing
                    ? 'bg-indigo-50 text-[#4A14D4] border border-[#4A14D4]'
                    : 'bg-gradient-to-r from-[#4A14D4] to-[#6326EB] hover:from-[#3B0DB3] hover:to-[#4A14D4] text-white'
                }`}
              >
                {isFollowing ? (
                  <UserCheck className="w-4 h-4 shrink-0" />
                ) : (
                  <UserPlus className="w-4 h-4 shrink-0" />
                )}
                <span>{isFollowing ? 'Following' : 'Follow'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setInquirySent(false);
                setShowMessageModal(true);
              }}
              className="min-h-[42px] px-3 rounded-full bg-white hover:bg-indigo-50/70 border border-[#5B21E6]/60 text-[#4A14D4] font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>Message</span>
            </button>

            <a
              href={`tel:${shop.contact}`}
              className="min-h-[42px] px-3 rounded-full bg-white hover:bg-indigo-50/70 border border-[#5B21E6]/60 text-[#4A14D4] font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Phone className="w-4 h-4 shrink-0" />
              <span>Call</span>
            </a>
          </div>
        </div>
      </div>

      {/* Prominent Top Live Product Search Box (Instant single-shop catalog search) */}
      <div className="bg-white rounded-2xl border border-[#4A14D4]/25 shadow-xs p-2.5 sm:p-3">
        <div className="relative flex items-center">
          <Search className="w-4 h-4 sm:w-5 sm:h-5 text-[#4A14D4] absolute left-3.5 pointer-events-none" />
          <input
            type="text"
            inputMode="search"
            value={productSearch}
            onChange={(e) => setProductSearch(e.target.value)}
            placeholder={t('shopDetails.searchPlaceholder', { shop: shop.name })}
            aria-label={t('shopDetails.searchPlaceholder', { shop: shop.name })}
            className="w-full min-h-[44px] pl-10 sm:pl-11 pr-10 rounded-xl bg-slate-50/90 border border-slate-200 focus:border-[#4A14D4] focus:bg-white text-xs sm:text-sm font-semibold text-slate-900 placeholder:text-slate-400 outline-none transition-colors"
          />
          {productSearch && (
            <button
              type="button"
              onClick={() => {
                setProductSearch('');
                setCategoryFilter('All');
              }}
              aria-label={t('shopDetails.clearSearch')}
              className="absolute right-2.5 w-7 h-7 rounded-full bg-slate-200/80 hover:bg-slate-300 text-slate-700 flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Live Search Results Section (Immediate view without scrolling for up to 1,000 products) */}
      {hasActiveSearch && (
        <section className="space-y-3" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
            <h3 className="font-display font-extrabold text-sm sm:text-base text-slate-900">
              {t('shopDetails.searchResultsTitle', {
                count: visibleMaterials.length,
                query: activeSearchQuery,
              })}
            </h3>
            <button
              type="button"
              onClick={() => {
                setProductSearch('');
                setCategoryFilter('All');
              }}
              className="text-xs font-bold text-[#4A14D4] hover:text-[#3B0DB3] flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              <span>{t('shopDetails.clearSearch')}</span>
            </button>
          </div>

          {categories.length > 2 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {categories.map((cat) => (
                <button
                  key={`search-cat-${cat}`}
                  type="button"
                  onClick={() => setCategoryFilter(cat as 'All' | MaterialCategory)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-bold shrink-0 cursor-pointer whitespace-nowrap ${
                    categoryFilter === cat
                      ? 'bg-[#4A14D4] text-white'
                      : 'bg-white border border-slate-200 text-slate-600'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {visibleMaterials.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 py-10 px-4 text-center space-y-2.5">
              <Package className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="font-display font-extrabold text-sm sm:text-base text-slate-900">
                {t('shopDetails.noProductsFoundTitle')}
              </p>
              <p className="text-xs text-slate-500">
                {t('shopDetails.noProductsFoundDesc', { query: activeSearchQuery })}
              </p>
              <button
                type="button"
                onClick={() => {
                  setProductSearch('');
                  setCategoryFilter('All');
                }}
                className="px-4 min-h-[38px] rounded-full bg-[#4A14D4] hover:bg-[#3B0DB3] text-white font-bold text-xs cursor-pointer inline-flex items-center gap-1.5"
              >
                <X className="w-3.5 h-3.5" />
                <span>{t('shopDetails.clearSearch')}</span>
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 sm:gap-3">
                {visibleMaterials.slice(0, visibleGridCount).map((mat, matIdx) => {
                  const variants = getProductVariantsList(mat);
                  const defaultVariant =
                    variants.find((v) => v.stock > 0) || variants[0] || undefined;
                  const matchingCartLines = cart.filter((c) => c.materialId === mat.id);
                  const totalCartQty = matchingCartLines.reduce((sum, c) => sum + c.quantity, 0);
                  const defaultLineKey = getCartLineKey({
                    materialId: mat.id,
                    variantId: defaultVariant?.id,
                  });
                  const defaultInCart = matchingCartLines.find(
                    (c) => getCartLineKey(c) === defaultLineKey
                  );
                  const availableStock = resolveEffectiveVariantStock(mat, null);
                  const inStock = variants.length > 0 ? availableStock > 0 : isMaterialAvailable(mat);
                  const gallery = getProductGalleryUrls(mat);
                  const coverUrl = getProductListingThumbnailUrl(mat);
                  const subtitle = [mat.company, mat.type].filter(Boolean).join(' · ');
                  return (
                    <div
                      key={`search-res-${mat.id}`}
                      onClick={() => openPostModal(mat)}
                      className="perf-card bg-white rounded-2xl border border-slate-200/90 shadow-xs p-2.5 flex flex-col justify-between cursor-pointer hover:border-[#4A14D4]/45 transition-colors"
                    >
                      <div>
                        <div className="relative aspect-square rounded-xl overflow-hidden bg-slate-50 border border-slate-100">
                          {coverUrl ? (
                            <CachedImage
                              src={coverUrl}
                              alt={mat.name}
                              priority={matIdx < 4}
                              className="w-full h-full object-cover"
                              fallback={<MaterialArtwork type={mat.type} className="w-full h-full object-cover" />}
                            />
                          ) : (
                            <MaterialArtwork
                              type={mat.type}
                              className="w-full h-full object-cover"
                            />
                          )}
                          {gallery.length > 1 && (
                            <span className="absolute top-1.5 left-1.5 bg-slate-900/75 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-md shadow tabular-nums">
                              1/{gallery.length}
                            </span>
                          )}
                          {totalCartQty > 0 && (
                            <span className="absolute top-1.5 right-1.5 bg-[#4A14D4] text-white text-[10px] font-bold px-1.5 py-0.5 rounded-md shadow tabular-nums">
                              {totalCartQty}
                            </span>
                          )}
                        </div>

                        <div className="mt-2 flex items-center justify-between gap-1">
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md truncate ${
                              inStock
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                                : 'bg-rose-50 text-rose-700 border border-rose-200/80'
                            }`}
                          >
                            {inStock
                              ? t('shopDetails.inStockBadge', {
                                  count: availableStock.toLocaleString('en-IN'),
                                })
                              : t('shopDetails.outOfStockBadge')}
                          </span>
                          {variants.length > 1 && (
                            <span className="text-[10px] font-bold text-[#4A14D4] shrink-0">
                              {variants.length} opts
                            </span>
                          )}
                        </div>

                        <h4 className="mt-1.5 text-xs font-bold text-slate-900 line-clamp-2 leading-tight min-h-[32px]">
                          {mat.name}
                          {mat.quantityLabel ? ` (${mat.quantityLabel})` : ''}
                        </h4>

                        {subtitle && (
                          <p className="mt-0.5 text-[10px] text-slate-500 truncate">{subtitle}</p>
                        )}

                        {(() => {
                          const pricing = resolveEffectiveVariantPricing(mat, defaultVariant);
                          return (
                            <div className="mt-1">
                              <div className="flex flex-wrap items-baseline gap-1 tabular-nums">
                                <span className="font-display font-extrabold text-sm sm:text-base text-[#4A14D4]">
                                  ₹{pricing.finalPrice.toLocaleString('en-IN')}
                                </span>
                                <span className="text-[10px] sm:text-[11px] text-slate-500">
                                  /{mat.unit}
                                </span>
                                {typeof mat.mrp === 'number' && mat.mrp > pricing.finalPrice && (
                                  <span className="text-[10px] text-slate-400 line-through">
                                    ₹{mat.mrp.toLocaleString('en-IN')}
                                  </span>
                                )}
                              </div>
                              <div className="text-[9px] text-slate-500 tabular-nums truncate">
                                {pricing.gstPercent > 0
                                  ? `Incl. ${pricing.gstPercent}% GST · Base ₹${pricing.basePrice.toLocaleString('en-IN')}`
                                  : '0% GST (Exempt)'}
                              </div>
                            </div>
                          );
                        })()}
                      </div>

                      {isOwnShop ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openPostModal(mat);
                          }}
                          className="mt-2 w-full min-h-[34px] rounded-full bg-indigo-50 hover:bg-indigo-100 text-[#4A14D4] font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap px-2"
                        >
                          <Pencil className="w-3 h-3 shrink-0" />
                          <span>{t('common.edit')}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!inStock}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!inStock) return;
                            onSetCartQty(mat, (defaultInCart?.quantity ?? 0) + 1, defaultVariant);
                          }}
                          className={`mt-2 w-full min-h-[34px] rounded-full font-bold text-[11px] flex items-center justify-center gap-1 whitespace-nowrap px-2 shadow-xs ${
                            inStock
                              ? 'bg-gradient-to-r from-[#4A14D4] to-[#5D22EB] hover:from-[#3B0DB3] hover:to-[#4A14D4] text-white cursor-pointer'
                              : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                          }`}
                        >
                          <ShoppingCart className="w-3 h-3 shrink-0" />
                          <span>
                            {!inStock
                              ? t('shopDetails.outOfStockBadge')
                              : totalCartQty > 0
                              ? `Added (${totalCartQty})`
                              : t('shopDetails.addToCart')}
                          </span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {(visibleGridCount < visibleMaterials.length ||
                (hasMoreMaterials && onLoadMoreMaterials)) && (
                <button
                  type="button"
                  disabled={loadingMoreMaterials}
                  onClick={() => {
                    const nextVisible = visibleGridCount + 24;
                    setVisibleGridCount(nextVisible);
                    if (
                      nextVisible >= visibleMaterials.length &&
                      hasMoreMaterials &&
                      onLoadMoreMaterials &&
                      !loadingMoreMaterials
                    ) {
                      void onLoadMoreMaterials();
                    }
                  }}
                  className="w-full py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-[#4A14D4] font-bold text-xs cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {loadingMoreMaterials && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {loadingMoreMaterials
                      ? t('common.loading') || 'Loading...'
                      : visibleGridCount < visibleMaterials.length
                        ? t('shopDetails.loadMoreProducts', {
                            remaining: `${visibleMaterials.length - visibleGridCount}${hasMoreMaterials ? '+' : ''}`,
                          })
                        : t('shopDetails.loadMoreProducts', { remaining: '120+' })}
                  </span>
                </button>
              )}
            </>
          )}
        </section>
      )}

      {!hasActiveSearch && (
        <>
      {/* 3-Column Trust Badges Strip */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs px-2 sm:px-4 py-3 grid grid-cols-3 divide-x divide-slate-200">
        <div className="flex items-center justify-center gap-1.5 sm:gap-2 px-1.5">
          <ShieldCheck
            className={`w-5 h-5 shrink-0 ${
              shop.verified ? 'text-emerald-600' : 'text-amber-500'
            }`}
          />
          <div className="min-w-0 leading-tight">
            <div className="text-[11px] sm:text-xs font-bold text-slate-900 truncate">
              {shop.verified ? 'Verified Business' : 'KYC Pending'}
            </div>
            <div className="text-[10px] text-slate-500 truncate">
              {shop.verified ? 'Trusted & Secure' : 'Under Review'}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-center gap-1.5 sm:gap-2 px-1.5">
          <Zap className="w-5 h-5 text-[#4A14D4] shrink-0" />
          <div className="min-w-0 leading-tight">
            <div className="text-[11px] sm:text-xs font-bold text-slate-900 truncate">
              Fast Delivery
            </div>
            <div className="text-[10px] text-slate-500 truncate">
              {typeof shop.durationMinutes === 'number' && shop.durationMinutes > 0
                ? `~${shop.durationMinutes} min · On Time`
                : 'On Time'}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-center gap-1.5 sm:gap-2 px-1.5">
          <ShieldCheck className="w-5 h-5 text-[#4A14D4] shrink-0" />
          <div className="min-w-0 leading-tight">
            <div className="text-[11px] sm:text-xs font-bold text-slate-900 truncate">
              Safe Payments
            </div>
            <div className="text-[10px] text-slate-500 truncate">100% Secure</div>
          </div>
        </div>
      </div>

      {/* About Shop Card */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-[#4A14D4] text-white flex items-center justify-center shrink-0">
              <Info className="w-3.5 h-3.5" />
            </span>
            <h3 className="font-display font-bold text-sm sm:text-base text-slate-900">
              About Shop
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('about')}
            className="text-xs font-bold text-[#4A14D4] hover:text-[#3B0DB3] flex items-center gap-0.5 cursor-pointer whitespace-nowrap"
          >
            <span>See More</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
          {shop.bio ||
            `High quality ${(shop.shopType || 'building materials').toLowerCase()} at the best price. Reliable local dispatch within ${shop.coverageAreaKm} km by road.`}
        </p>

        <div className="border-t border-slate-100 pt-2.5 space-y-2">
          <div className="flex items-start gap-2 text-xs sm:text-sm text-slate-700">
            <MapPin className="w-4 h-4 text-[#4A14D4] shrink-0 mt-0.5" />
            <span className="leading-snug">{fullFormattedAddress}</span>
          </div>
          <div className="flex items-center gap-2 text-xs sm:text-sm">
            <FileText className="w-4 h-4 text-[#4A14D4] shrink-0" />
            <span>
              <strong className="text-[#4A14D4] font-bold">GSTIN :</strong>{' '}
              <span className="font-mono-num text-slate-800">{shop.gstNumber || 'UNREG'}</span>
            </span>
          </div>
        </div>
      </div>

      {/* Horizontal 5-Tab Bar: Products | Reviews | About | Orders | Share */}
      <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
        <button
          type="button"
          onClick={() => setActiveTab('products')}
          className={`min-h-[40px] px-3.5 rounded-full text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors whitespace-nowrap ${
            activeTab === 'products'
              ? 'bg-[#4A14D4] text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-700 hover:border-[#4A14D4]/40'
          }`}
        >
          <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
          <span>Products</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('reviews')}
          className={`min-h-[40px] px-3.5 rounded-full text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors whitespace-nowrap ${
            activeTab === 'reviews'
              ? 'bg-[#4A14D4] text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-700 hover:border-[#4A14D4]/40'
          }`}
        >
          <Star className="w-3.5 h-3.5 shrink-0" />
          <span>Reviews</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('about')}
          className={`min-h-[40px] px-3.5 rounded-full text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors whitespace-nowrap ${
            activeTab === 'about'
              ? 'bg-[#4A14D4] text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-700 hover:border-[#4A14D4]/40'
          }`}
        >
          <Info className="w-3.5 h-3.5 shrink-0" />
          <span>About</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('orders')}
          className={`min-h-[40px] px-3.5 rounded-full text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors whitespace-nowrap ${
            activeTab === 'orders'
              ? 'bg-[#4A14D4] text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-700 hover:border-[#4A14D4]/40'
          }`}
        >
          <ClipboardList className="w-3.5 h-3.5 shrink-0" />
          <span>
            Orders{shopCartItems.length > 0 ? ` (${shopCartItems.length})` : ''}
          </span>
        </button>

        <button
          type="button"
          onClick={() => void handleShareShop()}
          className="min-h-[40px] px-3.5 rounded-full text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer bg-white border border-slate-200 text-slate-700 hover:border-[#4A14D4]/40 whitespace-nowrap"
        >
          <Share2 className="w-3.5 h-3.5 shrink-0" />
          <span>{sharedNotice ? 'Copied!' : 'Share'}</span>
        </button>
      </div>

      {/* Tab Content: Our Products */}
      {activeTab === 'products' && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <h3 className="font-display font-extrabold text-base sm:text-lg text-slate-900">
              Our Products
            </h3>
            <div className="flex items-center gap-3">
              {isOwnShop && onGoAddMaterial && (
                <button
                  type="button"
                  onClick={onGoAddMaterial}
                  className="text-xs font-bold text-emerald-700 hover:text-emerald-800 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('nav.addProduct')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAllProducts((v) => !v)}
                className="text-xs font-bold text-[#4A14D4] hover:text-[#3B0DB3] flex items-center gap-0.5 cursor-pointer whitespace-nowrap"
              >
                <span>{showAllProducts ? 'Compact View' : 'See All'}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {showAllProducts && categories.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat as 'All' | MaterialCategory)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-bold shrink-0 cursor-pointer whitespace-nowrap ${
                    categoryFilter === cat
                      ? 'bg-[#4A14D4] text-white'
                      : 'bg-white border border-slate-200 text-slate-600'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {visibleMaterials.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 py-12 px-4 text-center space-y-2">
              <Package className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="font-display font-bold text-sm text-slate-800">
                {t('shopDetails.noProductsTitle')}
              </p>
              <p className="text-xs text-slate-500">
                {isOwnShop ? t('shopDetails.noProductsDesc') : t('shops.noProductsYet')}
              </p>
            </div>
          ) : (
            <>
              <div
                className={
                  showAllProducts
                    ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 sm:gap-3'
                    : 'flex gap-2.5 overflow-x-auto pb-1.5 snap-x sm:grid sm:grid-cols-4 sm:gap-3 sm:overflow-visible'
                }
              >
                {visibleMaterials.slice(0, visibleGridCount).map((mat, matIdx) => {
                  const variants = getProductVariantsList(mat);
                  const defaultVariant =
                    variants.find((v) => v.stock > 0) || variants[0] || undefined;
                  const matchingCartLines = cart.filter((c) => c.materialId === mat.id);
                  const totalCartQty = matchingCartLines.reduce((sum, c) => sum + c.quantity, 0);
                  const defaultLineKey = getCartLineKey({
                    materialId: mat.id,
                    variantId: defaultVariant?.id,
                  });
                  const defaultInCart = matchingCartLines.find(
                    (c) => getCartLineKey(c) === defaultLineKey
                  );
                  const availableStock = resolveEffectiveVariantStock(mat, null);
                  const inStock = variants.length > 0 ? availableStock > 0 : isMaterialAvailable(mat);
                  const gallery = getProductGalleryUrls(mat);
                  const coverUrl = getProductListingThumbnailUrl(mat);
                  const subline = [mat.brand || mat.company, mat.model, mat.quantityLabel]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <div
                      key={mat.id}
                      onClick={() => openPostModal(mat)}
                      className={`perf-card bg-white rounded-2xl border border-slate-200/90 shadow-xs p-2 flex flex-col justify-between cursor-pointer hover:border-[#4A14D4]/45 transition-colors ${
                        showAllProducts
                          ? ''
                          : 'min-w-[120px] w-[30%] shrink-0 snap-start sm:w-auto sm:min-w-0'
                      }`}
                    >
                      <div>
                        <div className="relative aspect-square rounded-xl overflow-hidden bg-slate-50 border border-slate-100">
                          {coverUrl ? (
                            <CachedImage
                              src={coverUrl}
                              alt={mat.name}
                              priority={matIdx < 4}
                              className="w-full h-full object-cover"
                              fallback={<MaterialArtwork type={mat.type} className="w-full h-full object-cover" />}
                            />
                          ) : (
                            <MaterialArtwork
                              type={mat.type}
                              className="w-full h-full object-cover"
                            />
                          )}
                          {gallery.length > 1 && (
                            <span className="absolute top-1.5 left-1.5 bg-slate-900/75 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-md shadow tabular-nums">
                              1/{gallery.length}
                            </span>
                          )}
                          {totalCartQty > 0 && (
                            <span className="absolute top-1.5 right-1.5 bg-[#4A14D4] text-white text-[10px] font-bold px-1.5 py-0.5 rounded-md shadow tabular-nums">
                              {totalCartQty}
                            </span>
                          )}
                        </div>

                        <h4 className="mt-2 text-xs font-semibold text-slate-900 line-clamp-2 leading-tight min-h-[32px]">
                          {mat.name}
                          {mat.quantityLabel ? ` (${mat.quantityLabel})` : ''}
                        </h4>
                        {subline && (
                          <p className="text-[10px] text-slate-500 truncate mt-0.5">{subline}</p>
                        )}
                        {variants.length > 1 && (
                          <p className="text-[10px] font-bold text-[#4A14D4] truncate">
                            {variants.length} variants
                          </p>
                        )}

                        <div className="mt-1 flex items-center justify-between gap-1">
                          {(() => {
                            const pricing = resolveEffectiveVariantPricing(mat, defaultVariant);
                            return (
                              <div>
                                <div className="flex flex-wrap items-baseline gap-1 tabular-nums">
                                  <span className="font-display font-extrabold text-sm sm:text-base text-[#4A14D4]">
                                    ₹{pricing.finalPrice.toLocaleString('en-IN')}
                                  </span>
                                  <span className="text-[10px] sm:text-[11px] text-slate-500">
                                    /{mat.unit}
                                  </span>
                                  {typeof mat.mrp === 'number' && mat.mrp > pricing.finalPrice && (
                                    <span className="text-[10px] text-slate-400 line-through">
                                      ₹{mat.mrp.toLocaleString('en-IN')}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[9px] text-slate-500 tabular-nums">
                                  {pricing.gstPercent > 0 ? `Incl. ${pricing.gstPercent}% GST` : '0% GST'}
                                </div>
                              </div>
                            );
                          })()}
                          {!inStock && (
                            <span className="text-[9px] font-bold text-rose-600 bg-rose-50 px-1 py-0.5 rounded">
                              {t('shopDetails.outOfStockBadge')}
                            </span>
                          )}
                        </div>
                      </div>

                      {isOwnShop ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openPostModal(mat);
                          }}
                          className="mt-2 w-full min-h-[34px] rounded-full bg-indigo-50 hover:bg-indigo-100 text-[#4A14D4] font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap px-2"
                        >
                          <Pencil className="w-3 h-3 shrink-0" />
                          <span>{t('common.edit')}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!inStock}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!inStock) return;
                            onSetCartQty(mat, (defaultInCart?.quantity ?? 0) + 1, defaultVariant);
                          }}
                          className={`mt-2 w-full min-h-[34px] rounded-full font-bold text-[11px] flex items-center justify-center gap-1 whitespace-nowrap px-2 shadow-xs ${
                            inStock
                              ? 'bg-gradient-to-r from-[#4A14D4] to-[#5D22EB] hover:from-[#3B0DB3] hover:to-[#4A14D4] text-white cursor-pointer'
                              : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                          }`}
                        >
                          <ShoppingCart className="w-3 h-3 shrink-0" />
                          <span>
                            {!inStock
                              ? t('shopDetails.outOfStockBadge')
                              : totalCartQty > 0
                              ? `Added (${totalCartQty})`
                              : t('shopDetails.addToCart')}
                          </span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {(visibleGridCount < visibleMaterials.length ||
                (hasMoreMaterials && onLoadMoreMaterials)) && (
                <button
                  type="button"
                  disabled={loadingMoreMaterials}
                  onClick={() => {
                    const nextVisible = visibleGridCount + 24;
                    setVisibleGridCount(nextVisible);
                    if (
                      nextVisible >= visibleMaterials.length &&
                      hasMoreMaterials &&
                      onLoadMoreMaterials &&
                      !loadingMoreMaterials
                    ) {
                      void onLoadMoreMaterials();
                    }
                  }}
                  className="w-full py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-[#4A14D4] font-bold text-xs cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {loadingMoreMaterials && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {loadingMoreMaterials
                      ? t('common.loading') || 'Loading...'
                      : visibleGridCount < visibleMaterials.length
                        ? t('shopDetails.loadMoreProducts', {
                            remaining: `${visibleMaterials.length - visibleGridCount}${hasMoreMaterials ? '+' : ''}`,
                          })
                        : t('shopDetails.loadMoreProducts', { remaining: '120+' })}
                  </span>
                </button>
              )}
            </>
          )}
        </section>
      )}

      {/* Tab Content: Reviews & Verification */}
      {activeTab === 'reviews' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center">
                <Star className="w-6 h-6 text-amber-500 fill-amber-400" />
              </div>
              <div>
                <div className="font-display font-extrabold text-xl text-slate-900 tabular-nums">
                  {Number(shop.rating || 5).toFixed(1)} / 5.0
                </div>
                <div className="text-xs text-slate-500 tabular-nums">
                  Based on {shop.reviewCount ?? 0} verified ratings
                </div>
              </div>
            </div>
            {shop.verified && (
              <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
                Verified Seller
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100 text-xs">
            <div className="bg-slate-50 rounded-xl p-3">
              <div className="text-slate-500">Products Listed</div>
              <div className="font-bold text-slate-900 text-sm mt-0.5 tabular-nums">
                {safeMaterials.length} items
              </div>
            </div>
            <div className="bg-slate-50 rounded-xl p-3">
              <div className="text-slate-500">{hasVerifiedRoad ? 'Road Distance' : 'GPS Distance'}</div>
              <div className={`font-bold text-sm mt-0.5 tabular-nums ${hasVerifiedRoad ? 'text-emerald-700' : 'text-amber-700'}`}>
                {roadKmValue} {t('common.km')} · {hasVerifiedRoad ? t('map.roadDistanceLabel') : 'GPS straight-line'}
              </div>
            </div>
            <div className="bg-slate-50 rounded-xl p-3 col-span-2 sm:col-span-1">
              <div className="text-slate-500">Delivery Coverage</div>
              <div className="font-bold text-slate-900 text-sm mt-0.5 tabular-nums">
                Up to {shop.coverageAreaKm} {t('common.km')}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab Content: Full About & Storefront Photos */}
      {activeTab === 'about' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-slate-200 overflow-hidden bg-slate-50">
              <div className="h-44">
                {retailerCoverPhoto ? (
                  <img
                    src={retailerCoverPhoto}
                    alt={shop.name}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <ShopFrontArtwork shopName={shop.name} className="w-full h-full object-cover" />
                )}
              </div>
              <div className="p-3">
                <div className="font-bold text-xs text-slate-900">
                  {t('shopDetails.shopFrontPhoto')}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">{fullFormattedAddress}</div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 overflow-hidden bg-slate-50">
              <div className="h-44 flex items-center justify-center bg-indigo-50/40">
                {retailerAvatarPhoto ? (
                  <img
                    src={retailerAvatarPhoto}
                    alt={shop.ownerName}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-28 h-28 rounded-full overflow-hidden border-2 border-white shadow">
                    <UserPortrait name={shop.ownerName} />
                  </div>
                )}
              </div>
              <div className="p-3 space-y-0.5">
                <div className="font-bold text-xs text-slate-900 flex items-center gap-1">
                  <User className="w-3.5 h-3.5 text-[#4A14D4]" />
                  <span>{t('shopDetails.ownerLabel', { name: shop.ownerName })}</span>
                </div>
                <div className="text-[11px] text-slate-500 font-mono-num">
                  {t('shopDetails.gstinLabel', { gst: shop.gstNumber || 'UNREG' })}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-indigo-50/60 border border-indigo-100 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
            <span className="font-bold text-[#4A14D4]">Delivery Kiraya Slabs:</span>
            <span className="font-mono-num">
              5km ₹{shop.fare5Km} | 10km ₹{shop.fare10Km} | 15km ₹{shop.fare15Km}
            </span>
          </div>
        </div>
      )}

      {/* Tab Content: Orders / Current Shop Cart */}
      {activeTab === 'orders' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-3">
          <h3 className="font-display font-bold text-sm sm:text-base text-slate-900">
            Your Order from {shop.name}
          </h3>
          {shopCartItems.length === 0 ? (
            <div className="py-6 text-center space-y-2.5">
              <ShoppingCart className="w-9 h-9 text-slate-300 mx-auto" />
              <p className="text-xs text-slate-600">
                Add products from this shop to review and confirm your order.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('products')}
                className="px-4 min-h-[40px] rounded-full bg-[#4A14D4] text-white text-xs font-bold cursor-pointer"
              >
                Browse Products
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {shopCartItems.map((item) => {
                const mat = safeMaterials.find((m) => m.id === item.materialId);
                const matchedVar =
                  mat && item.variantId
                    ? getProductVariantsList(mat).find((v) => v.id === item.variantId)
                    : undefined;
                const unitIncl =
                  item.finalPrice !== undefined && Number.isFinite(item.finalPrice)
                    ? item.finalPrice
                    : Math.round(item.pricePerUnit * (1 + (item.gstPercent ?? 0) / 100) * 100) / 100;
                const lineInclTotal = Math.round(unitIncl * item.quantity * 100) / 100;
                return (
                  <div
                    key={getCartLineKey(item)}
                    className="flex items-center justify-between gap-3 py-2 border-b border-slate-100 last:border-b-0"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">{item.name}</div>
                      {item.variantLabel && (
                        <div className="text-[10px] font-semibold text-[#4A14D4] truncate">
                          {item.variantLabel}
                        </div>
                      )}
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        ₹{unitIncl.toLocaleString('en-IN')}/{item.unit} (Incl. {item.gstPercent ?? 0}% GST) × {item.quantity}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {mat && (
                        <div className="flex items-center gap-1 bg-slate-100 rounded-full p-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              onSetCartQty(mat, Math.max(0, item.quantity - 1), matchedVar)
                            }
                            className="w-7 h-7 rounded-full bg-white flex items-center justify-center cursor-pointer"
                            aria-label="Decrease quantity"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="text-xs font-bold px-1.5 tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => onSetCartQty(mat, item.quantity + 1, matchedVar)}
                            className="w-7 h-7 rounded-full bg-[#4A14D4] text-white flex items-center justify-center cursor-pointer"
                            aria-label="Increase quantity"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                      <span className="font-bold text-xs text-slate-900 tabular-nums min-w-[54px] text-right">
                        ₹{lineInclTotal.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>
                );
              })}
              <div className="pt-2 flex items-center justify-between">
                <div className="text-xs text-slate-600">
                  Items Total (Incl. GST):{' '}
                  <strong className="text-sm text-[#4A14D4] tabular-nums">
                    ₹{totalCartValue.toLocaleString('en-IN')}
                  </strong>
                </div>
                <button
                  type="button"
                  onClick={onProceedToOrder}
                  className="px-5 min-h-[42px] rounded-full bg-[#4A14D4] hover:bg-[#3B0DB3] text-white text-xs font-bold cursor-pointer"
                >
                  {t('shopDetails.confirmOrder')}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
        </>
      )}

      {/* Bottom Checkout Bar when items are in cart */}
      {!isOwnShop && !isDirectoryOutside15Km && shopCartItems.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#4A14D4]/25 p-3.5 shadow-md flex items-center justify-between gap-3">
          <div>
            <div className="text-xs text-slate-500">
              {t('shopDetails.selectedItems', { count: shopCartItems.length })}
            </div>
            <div className="font-display font-extrabold text-lg text-slate-900 tabular-nums">
              ₹{totalCartValue.toLocaleString('en-IN')}
            </div>
          </div>
          <button
            type="button"
            onClick={onProceedToOrder}
            className="px-5 min-h-[44px] rounded-full bg-gradient-to-r from-[#4A14D4] to-[#6326EB] hover:from-[#3B0DB3] hover:to-[#4A14D4] text-white font-bold text-xs sm:text-sm flex items-center gap-2 cursor-pointer shadow-sm"
          >
            <ShoppingCart className="w-4 h-4" />
            <span>{t('shopDetails.confirmOrder')}</span>
          </button>
        </div>
      )}

      {/* Message / Inquiry Modal */}
      {showMessageModal && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-5 space-y-3.5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-slate-900">
                Message {shop.name}
              </h3>
              <button
                type="button"
                onClick={() => setShowMessageModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center cursor-pointer"
                aria-label="Close message dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Send an inquiry directly to {shop.ownerName} ({shop.contact}).
            </p>
            <textarea
              rows={3}
              value={inquiryNote}
              onChange={(e) => setInquiryNote(e.target.value)}
              placeholder={`Hi ${shop.name}, please share availability and best price...`}
              className="w-full rounded-xl border border-slate-200 p-3 text-xs text-slate-900 outline-none focus:border-[#4A14D4]"
            />
            {inquirySent && (
              <div className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                Message ready! Opening your messaging app or call {shop.contact}.
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <a
                href={`tel:${shop.contact}`}
                className="min-h-[42px] rounded-full border border-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <Phone className="w-3.5 h-3.5 text-[#4A14D4]" />
                <span>Call Shop</span>
              </a>
              <a
                href={`sms:${shop.contact}?body=${encodeURIComponent(
                  inquiryNote.trim() ||
                    `Hi ${shop.name}, I saw your shop on OPG Mart and would like to inquire about materials.`
                )}`}
                onClick={() => setInquirySent(true)}
                className="min-h-[42px] rounded-full bg-[#4A14D4] text-white font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Send SMS</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Universal Product Details Gallery, Specs, GST Breakdown & Quick Checkout Modal */}
      {liveSelectedPost && (
        <ProductDetailsModal
          product={liveSelectedPost}
          shop={shop}
          isOwnShop={isOwnShop}
          isDirectoryOutside15Km={isDirectoryOutside15Km}
          initialQty={cart.find((c) => c.materialId === liveSelectedPost.id)?.quantity ?? 1}
          onClose={() => setSelectedPost(null)}
          onAddToCart={(prod, qty, _shop, selectedVar) => {
            onSetCartQty(prod, qty, selectedVar);
            setSelectedPost(null);
          }}
          onBuyNow={(prod, qty, _shop, selectedVar) => {
            onSetCartQty(prod, qty, selectedVar);
            setSelectedPost(null);
            onProceedToOrder();
          }}
          onEditMaterial={
            onEditMaterial
              ? (prod) => {
                  setSelectedPost(null);
                  onEditMaterial(prod);
                }
              : undefined
          }
          onDeleteMaterial={
            onDeleteMaterial
              ? async (prod) => {
                  await onDeleteMaterial(prod);
                  setSelectedPost(null);
                }
              : undefined
          }
        />
      )}
    </div>
  );
};
