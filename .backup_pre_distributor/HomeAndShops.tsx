import React, { Suspense, lazy, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeCheck,
  BellRing,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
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
import {
  AppScreen,
  CartItem,
  CustomerProfile,
  MaterialCategory,
  MaterialItem,
  Order,
  Shop,
  UserRole,
} from '../types/opm';
import {
  ConstructionSkylineHero,
  MaterialArtwork,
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
import customerShoppingHeroImg from '../assets/images/customer_shopping_hero_1795942833942.jpg';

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
    city?: string;
    state?: string;
    pincode?: string;
  }) => Promise<void> | void;
  projectsCount: number;
  ordersCount: number;
  walletBalance: number;
  pendingOrder?: Order;
  nearbyShops: Shop[];
  shopsLoading?: boolean;
  shopsError?: string | null;
  roadDistanceLoading?: boolean;
  roadDistanceError?: string | null;
  isAuthorizedAdmin?: boolean;
  onNavigate: (screen: AppScreen) => void;
  onSelectShop: (shop: Shop) => void;
  onOpenNewOrderModal: () => void;
  onShowSupport: () => void;
  onEditMaterial?: (mat: MaterialItem) => void;
  onDeleteMaterial?: (mat: MaterialItem) => Promise<void> | void;
}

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
  shopsLoading = false,
  shopsError = null,
  roadDistanceLoading = false,
  roadDistanceError = null,
  onNavigate,
  onSelectShop,
  onOpenNewOrderModal,
  onShowSupport,
  onEditMaterial,
  onDeleteMaterial,
}) => {
  const { t } = useLanguage();
  const isRetailer = role === 'retailer';
  const [shopLocBusy, setShopLocBusy] = useState(false);
  const [shopLocMsg, setShopLocMsg] = useState('');
  const [confirmDeleteMatId, setConfirmDeleteMatId] = useState<string | null>(null);
  const [deletingMatId, setDeletingMatId] = useState<string | null>(null);
  const [retailerSearch, setRetailerSearch] = useState('');
  const deferredRetailerSearch = useDeferredValue(retailerSearch);
  const [retailerMatLimit, setRetailerMatLimit] = useState(12);

  useEffect(() => {
    setRetailerMatLimit(12);
  }, [myShop?.id, deferredRetailerSearch]);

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
        city: cachedRev?.city || myShop.city,
        state: cachedRev?.state || myShop.state,
        pincode: cachedRev?.pincode || myShop.pincode,
      });
      setShopLocMsg(t('home.shopGpsUpdatedToast'));
      setShopLocBusy(false);

      if (!cachedRev) {
        void reverseGeocodeViaServer(gps.lat, gps.lng)
          .then((rev) => {
            if (!rev.city && !rev.state && !rev.pincode) return;
            return onUpdateShopLocation({
              lat: gps.lat,
              lng: gps.lng,
              city: rev.city || myShop.city,
              state: rev.state || myShop.state,
              pincode: rev.pincode || myShop.pincode,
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
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#0C4DA2] via-[#135DC2] to-[#0077E6] text-white shadow-md">
        <div className="grid grid-cols-12 items-center">
          <div className="col-span-7 p-5 sm:p-7 space-y-2">
            <p className="text-[11px] font-semibold text-sky-200">
              {isRetailer ? t('home.shopOwnerPrefix', { name: userName }) : t('home.welcomeBack', { name: userName })}
            </p>
            <h2 className="font-display font-extrabold text-xl sm:text-2xl lg:text-3xl leading-tight text-balance">
              {isRetailer ? (
                <>
                  {myShop?.name ?? t('home.yourShop')} <span className="text-[#FACC15]">{t('home.storefront')}</span>
                </>
              ) : (
                <>
                  {t('home.buildDreamWith')} <span className="text-[#FACC15]">{t('brand.fullName')}</span>
                </>
              )}
            </h2>
            <p className="hidden sm:block text-xs sm:text-sm text-sky-100 max-w-md">
              {isRetailer
                ? t('home.retailerHeroSub', {
                    range: myShop?.coverageAreaKm ?? 15,
                    f5: myShop?.fare5Km ?? 50,
                    f10: myShop?.fare10Km ?? 100,
                    f15: myShop?.fare15Km ?? 150,
                  })
                : t('home.customerHeroSub')}
            </p>
            <div className="pt-1 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigate(isRetailer ? 'add-material' : 'nearby-shops')}
                className="inline-flex items-center gap-2 bg-[#FACC15] hover:bg-amber-300 text-slate-900 font-bold text-xs sm:text-sm px-4 py-2 rounded-xl shadow-sm cursor-pointer"
              >
                <span>
                  {isRetailer
                    ? t('home.addProductBtn')
                    : t('home.findShopsBtn', { count: nearbyShops.length })}
                </span>
              </button>
              {isRetailer && myShop && (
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
            {!isRetailer ? (
              <>
                <img
                  src={customerShoppingHeroImg}
                  alt="Happy customer holding colorful shopping bags"
                  loading="eager"
                  decoding="async"
                  className="w-full h-full object-cover object-[72%_18%]"
                />
                <div className="pointer-events-none absolute inset-y-0 left-0 w-10 sm:w-14 bg-gradient-to-r from-[#1159BF] via-[#1159BF]/50 to-transparent" />
              </>
            ) : myShop?.shopPhoto ? (
              <img src={myShop.shopPhoto} alt={myShop.name} loading="lazy" decoding="async" className="w-full h-full object-cover" />
            ) : (
              <ProjectArtwork type="dream-home" className="w-full h-full object-cover" />
            )}
          </div>
        </div>
      </div>

      {/* 3 Summary Stat Tiles */}
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        {isRetailer ? (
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
        ) : (
          <button
            type="button"
            onClick={() => onNavigate('projects')}
            className="bg-sky-50 hover:bg-sky-100/80 border border-sky-200/80 rounded-2xl p-3.5 sm:p-4 text-center transition-colors cursor-pointer"
          >
            <div className="w-9 h-9 mx-auto rounded-xl bg-blue-600 text-white flex items-center justify-center mb-2 shadow-sm">
              <FolderKanban className="w-4 h-4" />
            </div>
            <div className="text-[11px] sm:text-xs font-semibold text-slate-600">{t('home.myProjects')}</div>
            <div className="font-display font-extrabold text-lg sm:text-2xl text-slate-900 tabular-nums mt-0.5">
              {projectsCount}
            </div>
          </button>
        )}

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
        <div className={`grid gap-2.5 sm:gap-4 ${isRetailer ? 'grid-cols-3 sm:grid-cols-5' : 'grid-cols-4'}`}>
          {isRetailer ? (
            <>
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
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onNavigate('nearby-shops')}
                className="flex flex-col items-center gap-2 p-2.5 rounded-2xl bg-indigo-50/70 hover:bg-indigo-100/80 transition-colors cursor-pointer"
              >
                <span className="w-11 h-11 rounded-2xl bg-[#2800B8] text-white flex items-center justify-center shadow-sm">
                  <MapPin className="w-5 h-5" />
                </span>
                <span className="text-[11px] sm:text-xs font-bold text-slate-800 text-center leading-tight">
                  {t('home.quickNearbyShops')}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('projects')}
                className="flex flex-col items-center gap-2 p-2.5 rounded-2xl bg-blue-50/70 hover:bg-blue-100/80 transition-colors cursor-pointer"
              >
                <span className="w-11 h-11 rounded-2xl bg-[#0066FF] text-white flex items-center justify-center shadow-sm">
                  <FolderKanban className="w-5 h-5" />
                </span>
                <span className="text-[11px] sm:text-xs font-bold text-slate-800 text-center leading-tight">
                  {t('home.quickMyProjects')}
                </span>
              </button>
            </>
          )}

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
            <div className="min-w-0">
              <div className="font-bold text-slate-800 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#2800B8] shrink-0" />
                <span className="truncate">{myShop.address}</span>
              </div>
              <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                {isValidLatLng(myShop.lat, myShop.lng)
                  ? t('home.savedShopGps', { lat: myShop.lat.toFixed(5), lng: myShop.lng.toFixed(5) })
                  : t('home.missingShopGps')}
              </div>
            </div>
            {onUpdateShopLocation && (
              <button
                type="button"
                disabled={shopLocBusy}
                onClick={() => void handleUpdateMyShopGps()}
                className="px-3 py-1.5 rounded-xl bg-[#0066FF] hover:bg-[#0052CC] text-white text-[11px] font-bold shrink-0 cursor-pointer disabled:opacity-60"
              >
                {shopLocBusy ? t('home.updatingGps') : t('home.updateShopGps')}
              </button>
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
                      placeholder="प्रोडक्ट खोजें (नाम, ब्रांड, कैटेगरी)..."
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
                    कोई मिलता-जुलता प्रोडक्ट नहीं मिला।
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {visibleRetailerMats.map((mat) => (
                      <div
                        key={mat.id}
                        className="perf-card rounded-2xl border border-slate-200 overflow-hidden bg-slate-50 flex flex-col justify-between"
                      >
                        <div>
                          <div className="aspect-square bg-white overflow-hidden">
                            {mat.photoUrl ? (
                              <img src={mat.photoUrl} alt={mat.name} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                            ) : (
                              <MaterialArtwork type={mat.type} className="w-full h-full object-cover" />
                            )}
                          </div>
                          <div className="p-2.5">
                            <div className="font-bold text-xs text-slate-900 truncate">{mat.name}</div>
                            {(mat.quantityLabel || mat.company) && (
                              <div className="text-[10px] text-slate-500 truncate">
                                {[mat.company, mat.quantityLabel].filter(Boolean).join(' · ')}
                              </div>
                            )}
                            <div className="text-[11px] font-bold text-[#2800B8] tabular-nums mt-0.5">
                              ₹{mat.saleRate}/{mat.unit} · {mat.stock} {t('common.left')}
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
                    ))}
                  </div>
                )}
                {retailerMatLimit < filteredMaterials.length && (
                  <button
                    type="button"
                    onClick={() => setRetailerMatLimit((n) => n + 12)}
                    className="w-full py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-[#2800B8] font-bold text-xs cursor-pointer"
                  >
                    और प्रोडक्ट देखें ({filteredMaterials.length - retailerMatLimit} बाकी)
                  </button>
                )}
              </div>
            );
          })()}
        </section>
      )}

      {/* CUSTOMER ONLY: Special Offer & Shops Near Address */}
      {!isRetailer && (
        <>
          <div className="rounded-3xl bg-gradient-to-r from-[#FACC15] via-[#FDE047] to-[#FBBF24] border border-amber-300 p-4 sm:p-5 flex items-center justify-between gap-4 shadow-sm">
            <div className="space-y-1.5">
              <div className="font-display font-extrabold text-base sm:text-lg text-slate-900">
                {t('home.specialOffer')}
              </div>
              <p className="text-xs sm:text-sm font-bold text-slate-800">
                {t('home.specialOfferDesc')}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('nearby-shops')}
                className="mt-1 inline-flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-3.5 py-2 rounded-xl cursor-pointer"
              >
                <span>{t('home.shopNow')}</span>
              </button>
            </div>
            <div className="w-24 sm:w-32 shrink-0">
              <MaterialArtwork type="Cement" className="w-full h-20 sm:h-24 drop-shadow-sm" />
            </div>
          </div>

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
            ) : roadDistanceError && nearbyShops.length === 0 ? (
              <div className="bg-amber-50 rounded-2xl border border-amber-200 p-5 text-center text-xs font-semibold text-amber-900">
                {roadDistanceError}
              </div>
            ) : (shopsLoading || roadDistanceLoading) && nearbyShops.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-6 flex items-center justify-center gap-2 text-xs font-semibold text-slate-600">
                <Loader2 className="w-4 h-4 animate-spin text-[#2800B8]" />
                <span>{roadDistanceLoading ? t('shops.checkingRoutes') : t('home.findingNearby')}</span>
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
                {nearbyShops.slice(0, 4).map((shop) => {
                  const roadKm =
                    typeof shop.roadDistanceKm === 'number' ? shop.roadDistanceKm : shop.distanceKm;
                  return (
                  <div
                    key={shop.id}
                    onClick={() => onSelectShop(shop)}
                    className="perf-card bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3 shadow-sm hover:border-indigo-300 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-14 h-14 rounded-full overflow-hidden border-2 border-indigo-200 shrink-0">
                        {shop.shopPhoto ? (
                          <img src={shop.shopPhoto} alt={shop.name} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                        ) : (
                          <ShopFrontArtwork shopName={shop.name} className="w-full h-full object-cover" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <h4 className="font-display font-bold text-sm text-slate-900 truncate">{shop.name}</h4>
                          {shop.verified && <BadgeCheck className="w-4 h-4 text-blue-600 shrink-0" />}
                        </div>
                        <div className="text-[11px] font-bold text-[#2800B8] truncate">
                          {shop.shopType || 'Building Material'}
                        </div>
                        <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5 tabular-nums">
                          <span className="text-emerald-700 font-bold">
                            {roadKm} {t('common.km')} · {t('map.roadDistanceLabel')}
                          </span>
                          {typeof shop.durationMinutes === 'number' && shop.durationMinutes > 0 && (
                            <span className="text-[11px] text-slate-500">
                              (~{shop.durationMinutes} min)
                            </span>
                          )}
                          <span>·</span>
                          <span>{shop.contact}</span>
                        </div>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">{shop.address}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectShop(shop);
                      }}
                      className="shrink-0 px-3.5 py-2 rounded-xl bg-[#2800B8] hover:bg-[#1E008C] text-white text-xs font-bold cursor-pointer"
                    >
                      {t('home.viewShop')}
                    </button>
                  </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};

interface NearbyShopsViewProps {
  shops: Shop[];
  liveMaterialShopIds?: Set<string>;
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
  onNavigate?: (screen: AppScreen) => void;
}

export const NearbyShopsView: React.FC<NearbyShopsViewProps> = ({
  shops,
  liveMaterialShopIds,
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

  const [houseNoDraft, setHouseNoDraft] = useState(customerProfile.houseNo || '');
  const [addrDraft, setAddrDraft] = useState(customerProfile.address);
  const [landmarkDraft, setLandmarkDraft] = useState(customerProfile.landmark || '');
  const [cityDraft, setCityDraft] = useState(customerProfile.city);
  const [tehsilDraft, setTehsilDraft] = useState(customerProfile.tehsil);
  const [districtDraft, setDistrictDraft] = useState(customerProfile.district);
  const [stateDraft, setStateDraft] = useState(customerProfile.state);
  const [pinDraft, setPinDraft] = useState(customerProfile.pincode);
  const pinTouchedRef = useRef(false);
  const [pinInfo, setPinInfo] = useState<IndianPincodeInfo | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinErr, setPinErr] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState('');
  const gpsRevSeqRef = useRef(0);

  useEffect(() => {
    pinTouchedRef.current = false;
    setHouseNoDraft(customerProfile.houseNo || '');
    setAddrDraft(customerProfile.address);
    setLandmarkDraft(customerProfile.landmark || '');
    setCityDraft(customerProfile.city);
    setTehsilDraft(customerProfile.tehsil);
    setDistrictDraft(customerProfile.district);
    setStateDraft(customerProfile.state);
    setPinDraft(customerProfile.pincode);
  }, [
    customerProfile.houseNo,
    customerProfile.address,
    customerProfile.landmark,
    customerProfile.city,
    customerProfile.tehsil,
    customerProfile.district,
    customerProfile.state,
    customerProfile.pincode,
    customerProfile.lat,
    customerProfile.lng,
  ]);

  // Auto-resolve 6-digit Indian PIN code to City / Tehsil / District / State + instant 15 KM shop discovery
  useEffect(() => {
    const cleanPin = pinDraft.trim();
    if (!/^[1-9]\d{5}$/.test(cleanPin)) {
      if (cleanPin.length < 6) {
        setPinInfo(null);
        setPinErr('');
      }
      return;
    }

    const applyResolvedPin = (info: IndianPincodeInfo) => {
      setPinInfo(info);
      const userTypedPin = pinTouchedRef.current;

      if (userTypedPin) {
        pinTouchedRef.current = false;
        const resolvedCity = info.city || info.district || '';
        const resolvedDistrict = info.district || '';
        const resolvedState = info.state || '';
        const resolvedAddr =
          !addrDraft.trim() ||
          addrDraft.trim() === customerProfile.address.trim() ||
          addrDraft.trim() === 'Live GPS Location'
            ? info.city || info.localities?.[0] || info.district || `PIN ${info.pincode}`
            : addrDraft.trim();

        setCityDraft(resolvedCity);
        setTehsilDraft(info.tehsil || '');
        setDistrictDraft(resolvedDistrict);
        setStateDraft(resolvedState);
        setAddrDraft(resolvedAddr);

        // If PIN resolves valid coordinates immediately, lock location & trigger <=15 KM discovery right away
        if (isValidLatLng(info.lat, info.lng)) {
          gpsRevSeqRef.current += 1;
          onUpdateCustomerLocation({
            address: resolvedAddr,
            city: resolvedCity,
            tehsil: info.tehsil || '',
            district: resolvedDistrict,
            state: resolvedState,
            pincode: info.pincode,
            houseNo: houseNoDraft.trim(),
            landmark: landmarkDraft.trim(),
            lat: info.lat,
            lng: info.lng,
            locationConfirmed: true,
          });
        }
        return;
      }

      setStateDraft((prevState) => {
        const mismatch =
          Boolean(prevState.trim() && info.state) &&
          prevState.trim().toLowerCase() !== info.state.toLowerCase();
        if (mismatch) {
          setCityDraft(info.city || '');
          setTehsilDraft(info.tehsil || '');
          setDistrictDraft(info.district || '');
          return info.state || '';
        }
        setCityDraft((prev) => prev || info.city || '');
        setTehsilDraft((prev) => prev || info.tehsil || '');
        setDistrictDraft((prev) => prev || info.district || '');
        return prevState || info.state || '';
      });
    };

    // 0ms synchronous cache hit avoids API wait & loading flicker
    const cachedPin = getCachedIndianPincode(cleanPin);
    if (cachedPin) {
      setPinBusy(false);
      setPinErr('');
      applyResolvedPin(cachedPin);
      return;
    }

    let cancelled = false;
    setPinBusy(true);
    setPinErr('');
    void lookupIndianPincodeViaServer(cleanPin)
      .then((info) => {
        if (cancelled) return;
        applyResolvedPin(info);
      })
      .catch((err) => {
        if (cancelled) return;
        setPinInfo(null);
        setPinErr(err instanceof Error ? err.message : 'PIN Code lookup failed.');
      })
      .finally(() => {
        if (!cancelled) setPinBusy(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinDraft]);

  const handlePickSuggestion = (item: AddressSuggestion) => {
    gpsRevSeqRef.current += 1;
    setSearchErr('');
    setPinErr('');
    const baseAddr = item.addressLine1 || item.formatted || item.city || 'Delivery Site';
    const nextAddr = composeIndianAddressLine({
      houseNo: houseNoDraft,
      address: baseAddr,
      landmark: landmarkDraft,
    });
    const nextCity = item.city || '';
    const nextDistrict = item.district || '';
    const nextState = item.state || '';
    const nextPin = item.pincode || '';
    setAddrDraft(nextAddr);
    setCityDraft(nextCity);
    setTehsilDraft('');
    setDistrictDraft(nextDistrict);
    setStateDraft(nextState);
    setPinDraft(nextPin);
    onUpdateCustomerLocation({
      address: nextAddr,
      city: nextCity,
      tehsil: '',
      district: nextDistrict,
      state: nextState,
      pincode: nextPin,
      houseNo: houseNoDraft.trim(),
      landmark: landmarkDraft.trim(),
      lat: item.lat,
      lng: item.lng,
      locationConfirmed: true,
    });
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
    const validationErr = validateCustomerAddressFields({
      address: composedAddr,
      city: cityDraft,
      tehsil: tehsilDraft,
      district: districtDraft,
      state: stateDraft,
      pincode: pinDraft,
    });
    if (validationErr) {
      setSearchErr(validationErr);
      return;
    }

    const freeParsed = parseFreeformIndianAddress(composedAddr);
    const effCity = cityDraft.trim() || freeParsed.city || tehsilDraft.trim() || districtDraft.trim();
    const effState = stateDraft.trim() || freeParsed.state;
    const effPin = freeParsed.pincode || pinDraft.trim();

    // Fast path: reuse verified PIN coordinates directly when no specific finer street is provided
    const matchedPinInfo = pinInfo && pinInfo.pincode === effPin ? pinInfo : getCachedIndianPincode(effPin);
    const normAddr = composedAddr.toLowerCase();
    const isPinLevelText =
      !composedAddr ||
      normAddr === effCity.toLowerCase() ||
      normAddr === (matchedPinInfo?.city || '').toLowerCase() ||
      normAddr === (matchedPinInfo?.district || '').toLowerCase() ||
      normAddr === `pin ${effPin}` ||
      (matchedPinInfo?.localities || []).some((l) => l.toLowerCase() === normAddr);

    if (
      matchedPinInfo &&
      isValidLatLng(matchedPinInfo.lat, matchedPinInfo.lng) &&
      !houseNoDraft.trim() &&
      !landmarkDraft.trim() &&
      isPinLevelText
    ) {
      onUpdateCustomerLocation({
        address: composedAddr || matchedPinInfo.city || matchedPinInfo.district || 'Delivery Site',
        city: effCity || matchedPinInfo.city || '',
        tehsil: tehsilDraft.trim() || matchedPinInfo.tehsil || '',
        district: districtDraft.trim() || matchedPinInfo.district || '',
        state: effState || matchedPinInfo.state || '',
        pincode: effPin,
        houseNo: '',
        landmark: '',
        lat: matchedPinInfo.lat,
        lng: matchedPinInfo.lng,
        locationConfirmed: true,
      });
      return;
    }

    setSearching(true);
    try {
      const geo = await geocodeAddressViaServer({
        address: composedAddr,
        city: effCity,
        tehsil: tehsilDraft.trim(),
        district: districtDraft.trim(),
        state: effState,
        pincode: effPin,
      });
      const resolvedAddr = composedAddr || geo.formattedAddress || effCity || geo.city || 'Delivery Site';
      const resolvedCity = effCity || geo.city || '';
      const resolvedDistrict = districtDraft.trim() || geo.district || '';
      const resolvedState = effState || geo.state || '';
      const resolvedPin = effPin || geo.pincode || '';

      setAddrDraft(resolvedAddr);
      setCityDraft(resolvedCity);
      setDistrictDraft(resolvedDistrict);
      setStateDraft(resolvedState);
      setPinDraft(resolvedPin);

      onUpdateCustomerLocation({
        address: resolvedAddr,
        city: resolvedCity,
        tehsil: tehsilDraft.trim(),
        district: resolvedDistrict,
        state: resolvedState,
        pincode: resolvedPin,
        houseNo: houseNoDraft.trim(),
        landmark: landmarkDraft.trim(),
        lat: geo.lat,
        lng: geo.lng,
        locationConfirmed: true,
      });
    } catch (err) {
      setSearchErr(
        err instanceof Error
          ? err.message
          : 'Unable to geocode address. कृपया गाँव/शहर, राज्य और सही 6 अंकों का PIN Code जांचें।'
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
      const initialCity = cachedRev?.city || '';
      const initialDistrict = cachedRev?.district || '';
      const initialState = cachedRev?.state || '';
      const initialPin = cachedRev?.pincode || '';

      setHouseNoDraft('');
      setLandmarkDraft('');
      if (cachedRev) {
        setAddrDraft(initialAddr);
        setCityDraft(initialCity);
        setDistrictDraft(initialDistrict);
        setStateDraft(initialState);
        setPinDraft(initialPin);
      }

      // Immediately lock GPS & start <=15 KM shop discovery without waiting for reverse geocoder
      onUpdateCustomerLocation({
        address: initialAddr || 'Live GPS Location',
        city: initialCity || initialDistrict || 'GPS Area',
        tehsil: '',
        district: initialDistrict,
        state: initialState,
        pincode: initialPin,
        houseNo: '',
        landmark: '',
        lat: gps.lat,
        lng: gps.lng,
        locationConfirmed: true,
      });
      setSearching(false);

      if (!cachedRev) {
        void reverseGeocodeViaServer(gps.lat, gps.lng)
          .then((rev) => {
            if (gpsRevSeqRef.current !== myGpsSeq) return;
            const resolvedAddr = rev.addressLine1 || rev.formattedAddress || '';
            const resolvedCity = rev.city || '';
            const resolvedDistrict = rev.district || '';
            const resolvedState = rev.state || '';
            const resolvedPin = rev.pincode || '';
            if (!resolvedAddr && !resolvedCity && !resolvedPin) return;

            setAddrDraft(resolvedAddr);
            setCityDraft(resolvedCity);
            setDistrictDraft(resolvedDistrict);
            setStateDraft(resolvedState);
            setPinDraft(resolvedPin);

            onUpdateCustomerLocation({
              address: resolvedAddr || 'Live GPS Location',
              city: resolvedCity || resolvedDistrict || 'GPS Area',
              tehsil: '',
              district: resolvedDistrict,
              state: resolvedState,
              pincode: resolvedPin,
              houseNo: '',
              landmark: '',
              lat: gps.lat,
              lng: gps.lng,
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
          : 'GPS access denied. Please type or search your Indian address, village, locality, or PIN code below.'
      );
      setSearching(false);
    }
  };

  // Strict 15 KM ACTUAL ROAD DISTANCE rule (never show shops beyond 15 KM road distance or invalid coords)
  const hasCustomerCoords =
    customerProfile.locationConfirmed && isValidLatLng(customerProfile.lat, customerProfile.lng);
  const fullSavedAddress = formatFullCustomerAddress(customerProfile);
  const liveDraftPreview = formatFullCustomerAddress({
    houseNo: houseNoDraft,
    address: addrDraft,
    landmark: landmarkDraft,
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
      const isApproved = s.verified === true && s.kycStatus === 'verified';
      if (!isApproved || s.inStock === false || !isValidLatLng(s.lat, s.lng)) continue;
      const hasLiveSnapshot = Boolean(liveMaterialShopIds?.has(s.id)) || hasShopMaterialsSnapshot(s.id);
      const resolvedMaterials = hasLiveSnapshot
        ? (Array.isArray(s.materials) ? s.materials : [])
        : (Array.isArray(s.materials) && s.materials.length > 0
            ? s.materials
            : (hydratedMaterialsByShop[s.id] ?? []));
      if (roadMetricsByShop) {
        const metric = roadMetricsByShop[s.id];
        if (!metric || !metric.routeAvailable || metric.roadDistanceKm === null) continue;
        if (metric.roadDistanceKm > effectiveLimitKm) continue;
        list.push({
          ...s,
          materials: resolvedMaterials,
          distanceKm: metric.roadDistanceKm,
          roadDistanceKm: metric.roadDistanceKm,
          straightLineKm: metric.straightLineKm ?? undefined,
          durationMinutes: metric.durationMinutes ?? undefined,
          routeStatus: 'verified',
        });
      } else if (typeof s.roadDistanceKm === 'number' && s.routeStatus === 'verified') {
        if (s.roadDistanceKm <= effectiveLimitKm) {
          list.push({ ...s, materials: resolvedMaterials, distanceKm: s.roadDistanceKm });
        }
      }
    }
    return list.sort((a, b) => (a.roadDistanceKm ?? a.distanceKm) - (b.roadDistanceKm ?? b.distanceKm));
  }, [hasCustomerCoords, shops, liveMaterialShopIds, hydratedMaterialsByShop, roadMetricsByShop, effectiveLimitKm]);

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
          <div className="flex items-center gap-1.5 shrink-0">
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
            placeholder="Search House/Shop No., Gali, Mohalla, Village, City, District or 6-digit PIN across India..."
            onQueryChange={(val) => {
              setAddrDraft(val);
              const parsed = parseFreeformIndianAddress(val);
              if (parsed.pincode) {
                pinTouchedRef.current = false;
                setPinDraft(parsed.pincode);
              } else if (!pinTouchedRef.current && val.includes(',')) {
                setPinDraft('');
              }
            }}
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
              placeholder="City / Village *"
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
              placeholder="State (e.g. Rajasthan, Bihar) *"
              className="col-span-1 sm:col-span-5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 outline-none focus:border-[#2800B8]"
            />
            <input
              type="text"
              maxLength={6}
              value={pinDraft}
              onChange={(e) => {
                pinTouchedRef.current = true;
                setPinDraft(e.target.value.replace(/[^\d]/g, '').slice(0, 6));
              }}
              placeholder="6-digit PIN *"
              className="col-span-1 sm:col-span-3 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 outline-none tabular-nums focus:border-[#2800B8]"
            />
            <button
              type="submit"
              disabled={searching}
              className="col-span-1 sm:col-span-4 px-3 py-2 rounded-xl bg-[#2800B8] hover:bg-[#1E008C] text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
            >
              <Search className="w-3.5 h-3.5" />
              <span>{searching ? t('common.loading') : t('shops.find15KmBtn')}</span>
            </button>
          </div>

          {(pinBusy || pinInfo || pinErr) && (
            <div className="rounded-xl bg-indigo-50/70 border border-indigo-200 px-3 py-2 text-[11px] space-y-1.5">
              {pinBusy && <span className="font-semibold text-[#2800B8]">{t('addr.pinLookingUp')}</span>}
              {pinErr && <span className="font-semibold text-amber-800">{pinErr}</span>}
              {pinInfo && !pinBusy && (
                <>
                  <div className="font-bold text-slate-900">
                    PIN {pinInfo.pincode}: {pinInfo.city || pinInfo.district} · {pinInfo.district} ·{' '}
                    {pinInfo.state}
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
          ) : roadDistanceError && shopsWithLiveDistance.length === 0 ? (
            <div className="bg-amber-50 rounded-3xl border border-amber-200 p-6 text-center text-xs font-semibold text-amber-900">
              {roadDistanceError}
            </div>
          ) : (shopsLoading || roadDistanceLoading) && shopsWithLiveDistance.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-8 flex flex-col items-center justify-center gap-2 text-center">
              <Loader2 className="w-6 h-6 animate-spin text-[#2800B8]" />
              <p className="font-display font-bold text-sm text-slate-900">
                {roadDistanceLoading ? t('shops.checkingRoutes') : t('home.findingNearby')}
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
                const roadKm =
                  typeof shop.roadDistanceKm === 'number' ? shop.roadDistanceKm : shop.distanceKm;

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
                    <div className="flex items-center gap-3.5">
                      <div className="w-24 h-24 rounded-2xl overflow-hidden border border-slate-200 shrink-0 relative bg-slate-100">
                        {shop.shopPhoto ? (
                          <img
                            src={shop.shopPhoto}
                            alt={shop.name}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover"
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
                          <span className="line-clamp-2 break-words">{shop.address}</span>
                        </p>

                        <div className="pt-1 flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#F0ECFF] text-[#2800B8] text-xs font-extrabold tabular-nums whitespace-nowrap">
                            <MapPin className="w-3.5 h-3.5 shrink-0" />
                            <span>{roadKm} KM</span>
                          </span>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectShop(shop);
                            }}
                            className="inline-flex items-center gap-1 px-4 py-2 rounded-full bg-[#2800B8] hover:bg-[#1E008C] text-white text-xs font-bold whitespace-nowrap cursor-pointer shadow-xs transition-colors"
                          >
                            <span>{t('home.viewShop')}</span>
                            <ChevronRight className="w-3.5 h-3.5" />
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
                          {matchedItems.map((item) => (
                            <div
                              key={item.id}
                              className="flex items-center gap-2 bg-[#F7F5FF] border border-indigo-100 rounded-xl p-2 min-w-0"
                            >
                              {item.photoUrl ? (
                                <img
                                  src={item.photoUrl}
                                  alt={item.name}
                                  loading="lazy"
                                  decoding="async"
                                  className="w-9 h-9 rounded-lg object-cover shrink-0 border border-indigo-100"
                                />
                              ) : (
                                <MaterialArtwork type={item.type} className="w-9 h-9 rounded-lg shrink-0" />
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-bold text-slate-900 truncate">
                                  {item.name}
                                </div>
                                <div className="text-[11px] font-extrabold text-[#2800B8] tabular-nums truncate">
                                  ₹{item.saleRate.toLocaleString('en-IN')}/{item.unit}
                                </div>
                              </div>
                            </div>
                          ))}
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
                  और दुकानें देखें ({displayedShops.length - visibleShopCount} बाकी)
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

interface ShopDetailsViewProps {
  shop: Shop;
  cart: CartItem[];
  isOwnShop?: boolean;
  isRangeLocked?: boolean;
  onSetCartQty: (material: MaterialItem, quantity: number) => void;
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
  onSetCartQty,
  onProceedToOrder,
  onGoAddMaterial,
  onEditMaterial,
  onDeleteMaterial,
  onBackToShops,
}) => {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<'products' | 'reviews' | 'about' | 'orders'>('products');
  const [categoryFilter, setCategoryFilter] = useState<'All' | MaterialCategory>('All');
  const [selectedPost, setSelectedPost] = useState<MaterialItem | null>(null);
  const [draftQty, setDraftQty] = useState<string>('1');
  const [sharedNotice, setSharedNotice] = useState(false);
  const [confirmDeletePost, setConfirmDeletePost] = useState(false);
  const [deletingPost, setDeletingPost] = useState(false);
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
    const shareText = `${shop.name} — ${shop.shopType || 'Shop'} (${shop.address}) · ${shop.contact}`;
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({
          title: shop.name,
          text: shareText,
          url: window.location.href,
        });
      } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareText);
      }
    } catch {
      // User dismissed share sheet or clipboard unavailable
    }
    setSharedNotice(true);
    setTimeout(() => setSharedNotice(false), 2400);
  };

  if (isRangeLocked && !isOwnShop) {
    return (
      <div className="max-w-lg mx-auto bg-white rounded-3xl border border-rose-200 p-7 text-center space-y-4 shadow-sm">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
          <MapPin className="w-7 h-7" />
        </div>
        <h2 className="font-display font-extrabold text-lg text-slate-900">
          {t('shopDetails.rangeLockedBanner')}
        </h2>
        <p className="text-xs sm:text-sm text-slate-600">
          {typeof shop.roadDistanceKm === 'number'
            ? `${shop.roadDistanceKm} ${t('common.km')} · ${t('map.roadDistanceLabel')}`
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

  const safeMaterials = Array.isArray(shop.materials) ? shop.materials : [];
  const liveSelectedPost = useMemo(
    () => (selectedPost ? safeMaterials.find((m) => m.id === selectedPost.id) ?? null : null),
    [selectedPost, safeMaterials]
  );

  useEffect(() => {
    if (selectedPost && !liveSelectedPost) {
      setSelectedPost(null);
      setConfirmDeletePost(false);
    }
  }, [selectedPost, liveSelectedPost]);

  const shopCartItems = cart.filter((c) => c.shopId === shop.id);
  const totalCartValue = shopCartItems.reduce((sum, i) => sum + i.pricePerUnit * i.quantity, 0);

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
    const existing = cart.find((c) => c.materialId === mat.id);
    setDraftQty(String(existing ? existing.quantity : 1));
    setConfirmDeletePost(false);
    setSelectedPost(mat);
  };

  const roadKmValue =
    typeof shop.roadDistanceKm === 'number' ? shop.roadDistanceKm : shop.distanceKm ?? 0;
  const nameWords = (shop.name || 'Shop').trim().split(/\s+/);
  const firstWord = nameWords[0] || shop.name || 'Shop';
  const remainingWords = nameWords.slice(1).join(' ');
  const fullFormattedAddress = useMemo(() => {
    const base = (shop.address || '').trim();
    const parts = [base];
    if (shop.city && !base.toLowerCase().includes(shop.city.toLowerCase())) {
      parts.push(shop.city);
    }
    if (shop.pincode && !base.includes(shop.pincode)) {
      parts.push(shop.pincode);
    }
    if (shop.state && !base.toLowerCase().includes(shop.state.toLowerCase())) {
      parts.push(shop.state);
    }
    return parts.filter(Boolean).join(', ');
  }, [shop.address, shop.city, shop.pincode, shop.state]);

  const bannerTagline =
    (shop.bio && shop.bio.split(/[.\n]/)[0]?.trim().slice(0, 42)) ||
    'Build Stronger... Live Better...';

  return (
    <div className="max-w-3xl mx-auto space-y-3.5 pb-24 md:pb-8">
      {/* Main Top Profile Card */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
        {/* Top Hero Cover Banner */}
        <div className="relative h-36 sm:h-48 w-full overflow-hidden bg-slate-100">
          {shop.shopPhoto ? (
            <img
              src={shop.shopPhoto}
              alt={shop.name}
              referrerPolicy="no-referrer"
              decoding="async"
              className="w-full h-full object-cover"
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
                {shop.ownerPhoto ? (
                  <img
                    src={shop.ownerPhoto}
                    alt={shop.name}
                    referrerPolicy="no-referrer"
                    decoding="async"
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
              <div className="flex items-center gap-1.5">
                <h2 className="font-display font-extrabold text-base sm:text-xl text-slate-900 leading-snug truncate">
                  {shop.name}
                </h2>
                {shop.verified && <BadgeCheck className="w-4 h-4 sm:w-5 sm:h-5 text-[#1D9BF0] shrink-0" />}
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
                <span>{safeMaterials.length}</span>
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
                {t('common.delivery')}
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
                {visibleMaterials.slice(0, visibleGridCount).map((mat) => {
                  const inCart = cart.find((c) => c.materialId === mat.id);
                  const inStock = isMaterialAvailable(mat);
                  const subtitle = [mat.company, mat.type].filter(Boolean).join(' · ');
                  return (
                    <div
                      key={`search-res-${mat.id}`}
                      onClick={() => openPostModal(mat)}
                      className="perf-card bg-white rounded-2xl border border-slate-200/90 shadow-xs p-2.5 flex flex-col justify-between cursor-pointer hover:border-[#4A14D4]/45 transition-colors"
                    >
                      <div>
                        <div className="relative aspect-square rounded-xl overflow-hidden bg-slate-50 border border-slate-100">
                          {mat.photoUrl ? (
                            <img
                              src={mat.photoUrl}
                              alt={mat.name}
                              referrerPolicy="no-referrer"
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <MaterialArtwork
                              type={mat.type}
                              className="w-full h-full object-cover"
                            />
                          )}
                          {inCart && (
                            <span className="absolute top-1.5 right-1.5 bg-[#4A14D4] text-white text-[10px] font-bold px-1.5 py-0.5 rounded-md shadow tabular-nums">
                              {inCart.quantity}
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
                                  count: Number(mat.stock || 0).toLocaleString('en-IN'),
                                })
                              : t('shopDetails.outOfStockBadge')}
                          </span>
                        </div>

                        <h4 className="mt-1.5 text-xs font-bold text-slate-900 line-clamp-2 leading-tight min-h-[32px]">
                          {mat.name}
                          {mat.quantityLabel ? ` (${mat.quantityLabel})` : ''}
                        </h4>

                        {subtitle && (
                          <p className="mt-0.5 text-[10px] text-slate-500 truncate">{subtitle}</p>
                        )}

                        <div className="mt-1 flex items-baseline gap-0.5 tabular-nums">
                          <span className="font-display font-extrabold text-sm sm:text-base text-[#4A14D4]">
                            ₹{mat.saleRate.toLocaleString('en-IN')}
                          </span>
                          <span className="text-[10px] sm:text-[11px] text-slate-500">
                            /{mat.unit}
                          </span>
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
                            onSetCartQty(mat, (inCart?.quantity ?? 0) + 1);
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
                              : inCart
                              ? `Added (${inCart.quantity})`
                              : t('shopDetails.addToCart')}
                          </span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {visibleGridCount < visibleMaterials.length && (
                <button
                  type="button"
                  onClick={() => setVisibleGridCount((c) => c + 24)}
                  className="w-full py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-[#4A14D4] font-bold text-xs cursor-pointer"
                >
                  {t('shopDetails.loadMoreProducts', {
                    remaining: visibleMaterials.length - visibleGridCount,
                  })}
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
                {visibleMaterials.slice(0, visibleGridCount).map((mat) => {
                  const inCart = cart.find((c) => c.materialId === mat.id);
                  const inStock = isMaterialAvailable(mat);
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
                          {mat.photoUrl ? (
                            <img
                              src={mat.photoUrl}
                              alt={mat.name}
                              referrerPolicy="no-referrer"
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <MaterialArtwork
                              type={mat.type}
                              className="w-full h-full object-cover"
                            />
                          )}
                          {inCart && (
                            <span className="absolute top-1.5 right-1.5 bg-[#4A14D4] text-white text-[10px] font-bold px-1.5 py-0.5 rounded-md shadow tabular-nums">
                              {inCart.quantity}
                            </span>
                          )}
                        </div>

                        <h4 className="mt-2 text-xs font-semibold text-slate-900 line-clamp-2 leading-tight min-h-[32px]">
                          {mat.name}
                          {mat.quantityLabel ? ` (${mat.quantityLabel})` : ''}
                        </h4>

                        <div className="mt-1 flex items-center justify-between gap-1">
                          <div className="flex items-baseline gap-0.5 tabular-nums">
                            <span className="font-display font-extrabold text-sm sm:text-base text-[#4A14D4]">
                              ₹{mat.saleRate.toLocaleString('en-IN')}
                            </span>
                            <span className="text-[10px] sm:text-[11px] text-slate-500">
                              /{mat.unit}
                            </span>
                          </div>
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
                            onSetCartQty(mat, (inCart?.quantity ?? 0) + 1);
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
                              : inCart
                              ? `Added (${inCart.quantity})`
                              : t('shopDetails.addToCart')}
                          </span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {visibleGridCount < visibleMaterials.length && (
                <button
                  type="button"
                  onClick={() => setVisibleGridCount((c) => c + 24)}
                  className="w-full py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-[#4A14D4] font-bold text-xs cursor-pointer"
                >
                  {t('shopDetails.loadMoreProducts', {
                    remaining: visibleMaterials.length - visibleGridCount,
                  })}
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
              <div className="text-slate-500">Road Distance</div>
              <div className="font-bold text-emerald-700 text-sm mt-0.5 tabular-nums">
                {roadKmValue} {t('common.km')} · {t('map.roadDistanceLabel')}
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
                {shop.shopPhoto ? (
                  <img
                    src={shop.shopPhoto}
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
                {shop.ownerPhoto ? (
                  <img
                    src={shop.ownerPhoto}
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
                return (
                  <div
                    key={item.materialId}
                    className="flex items-center justify-between gap-3 py-2 border-b border-slate-100 last:border-b-0"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">{item.name}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        ₹{item.pricePerUnit}/{item.unit} × {item.quantity}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {mat && (
                        <div className="flex items-center gap-1 bg-slate-100 rounded-full p-0.5">
                          <button
                            type="button"
                            onClick={() => onSetCartQty(mat, Math.max(0, item.quantity - 1))}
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
                            onClick={() => onSetCartQty(mat, item.quantity + 1)}
                            className="w-7 h-7 rounded-full bg-[#4A14D4] text-white flex items-center justify-center cursor-pointer"
                            aria-label="Increase quantity"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                      <span className="font-bold text-xs text-slate-900 tabular-nums min-w-[54px] text-right">
                        ₹{(item.pricePerUnit * item.quantity).toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>
                );
              })}
              <div className="pt-2 flex items-center justify-between">
                <div className="text-xs text-slate-600">
                  Items Subtotal:{' '}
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
      {!isOwnShop && shopCartItems.length > 0 && (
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

      {/* Instagram Post Modal — Live Real-Time Synced Item */}
      {liveSelectedPost && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="font-display font-bold text-sm text-slate-900">{shop.name}</span>
                {shop.verified && <BadgeCheck className="w-4 h-4 text-blue-600" />}
              </div>
              <button
                type="button"
                onClick={() => setSelectedPost(null)}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="aspect-video bg-slate-50 overflow-hidden">
              {liveSelectedPost.photoUrl ? (
                <img src={liveSelectedPost.photoUrl} alt={liveSelectedPost.name} decoding="async" className="w-full h-full object-cover" />
              ) : (
                <MaterialArtwork type={liveSelectedPost.type} className="w-full h-full object-cover" />
              )}
            </div>

            <div className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display font-extrabold text-lg text-slate-900">{liveSelectedPost.name}</h3>
                  <p className="text-xs text-slate-500">
                    {[liveSelectedPost.company, liveSelectedPost.quantityLabel, `GST ${liveSelectedPost.gstPercent}%`]
                      .filter(Boolean)
                      .join(' · ')}{' '}
                    · {t('shopDetails.stockCount', {
                      count: liveSelectedPost.stock.toLocaleString('en-IN'),
                      unit: liveSelectedPost.unit,
                    })}
                  </p>
                  {liveSelectedPost.variant && (
                    <p className="text-xs font-semibold text-[#2800B8] mt-1">
                      {liveSelectedPost.variant}
                    </p>
                  )}
                  {liveSelectedPost.description && (
                    <p className="text-xs text-slate-600 mt-1 leading-snug">
                      {liveSelectedPost.description}
                    </p>
                  )}
                </div>
                <span className="font-display font-extrabold text-lg text-[#2800B8] tabular-nums">
                  ₹{liveSelectedPost.saleRate}/{liveSelectedPost.unit}
                </span>
              </div>

              {isOwnShop && (onEditMaterial || onDeleteMaterial) && (
                <div className="pt-2 space-y-2 border-t border-slate-100">
                  {confirmDeletePost ? (
                    <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3 space-y-2">
                      <p className="text-xs font-bold text-rose-800">
                        {t('shopDetails.deleteConfirm', { name: liveSelectedPost.name })}
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePost(false)}
                          className="min-h-[40px] rounded-xl bg-white border border-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                        >
                          {t('common.cancel')}
                        </button>
                        <button
                          type="button"
                          disabled={deletingPost}
                          onClick={async () => {
                            if (!onDeleteMaterial) return;
                            setDeletingPost(true);
                            try {
                              await onDeleteMaterial(liveSelectedPost);
                              setSelectedPost(null);
                              setConfirmDeletePost(false);
                            } finally {
                              setDeletingPost(false);
                            }
                          }}
                          className="min-h-[40px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs cursor-pointer disabled:opacity-60"
                        >
                          {deletingPost ? t('common.loading') : t('common.yesDelete')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5">
                      {onEditMaterial && (
                        <button
                          type="button"
                          onClick={() => {
                            const target = liveSelectedPost;
                            setSelectedPost(null);
                            onEditMaterial(target);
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
                          onClick={() => setConfirmDeletePost(true)}
                          className="min-h-[44px] rounded-2xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>{t('shopDetails.deleteProduct')}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {!isOwnShop && !isMaterialAvailable(liveSelectedPost) && (
                <div className="pt-2">
                  <div className="w-full min-h-[44px] rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 font-bold text-xs sm:text-sm flex items-center justify-center">
                    {t('shopDetails.outOfStockBadge')}
                  </div>
                </div>
              )}

              {!isOwnShop && isMaterialAvailable(liveSelectedPost) && (
                <div className="pt-2 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-bold text-slate-700">
                      {t('shopDetails.qtyPrompt', { unit: liveSelectedPost.unit })}
                    </span>
                    <div className="flex items-center gap-1.5 bg-slate-100 rounded-xl p-1">
                      <button
                        type="button"
                        onClick={() => {
                          const next = Math.max(1, (Number(draftQty) || 1) - 1);
                          setDraftQty(String(next));
                        }}
                        className="w-9 h-9 rounded-lg bg-white flex items-center justify-center cursor-pointer"
                        aria-label="Decrease by 1"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        value={draftQty}
                        onChange={(e) => setDraftQty(e.target.value)}
                        className="w-16 text-center font-bold text-sm bg-white rounded-lg py-1.5 outline-none tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = (Number(draftQty) || 0) + 1;
                          setDraftQty(String(next));
                        }}
                        className="w-9 h-9 rounded-lg bg-[#2800B8] text-white flex items-center justify-center cursor-pointer"
                        aria-label="Increase by 1"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-600 bg-indigo-50/70 px-3 py-2 rounded-xl">
                    <span>
                      {t('shopDetails.itemSubtotal', {
                        qty: Math.max(1, Number(draftQty) || 1),
                        unit: liveSelectedPost.unit,
                      })}
                    </span>
                    <strong className="text-[#2800B8] text-sm tabular-nums">
                      ₹{((Math.max(1, Number(draftQty) || 1)) * liveSelectedPost.saleRate).toLocaleString('en-IN')}
                    </strong>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        const qty = Math.max(1, Math.floor(Number(draftQty) || 1));
                        onSetCartQty(liveSelectedPost, qty);
                        setSelectedPost(null);
                      }}
                      className="min-h-[44px] rounded-2xl border border-[#2800B8] text-[#2800B8] hover:bg-indigo-50 font-bold text-xs sm:text-sm cursor-pointer"
                    >
                      {t('shopDetails.addToCart')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const qty = Math.max(1, Math.floor(Number(draftQty) || 1));
                        onSetCartQty(liveSelectedPost, qty);
                        setSelectedPost(null);
                        onProceedToOrder();
                      }}
                      className="min-h-[44px] rounded-2xl bg-[#2800B8] hover:bg-[#1E008C] text-white font-bold text-xs sm:text-sm cursor-pointer"
                    >
                      {t('shopDetails.orderNow')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
