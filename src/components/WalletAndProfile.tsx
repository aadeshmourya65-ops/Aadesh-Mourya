import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Bell,
  Building2,
  Camera,
  CheckCircle2,
  ChevronRight,
  Download,
  FileText,
  Globe,
  Headphones,
  Image as ImageIcon,
  Landmark,
  Loader2,
  LocateFixed,
  LogOut,
  MapPin,
  Minus,
  Store,
  Trash2,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { translateOrderStatus, useLanguage } from '../i18n';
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
  validateCustomerAddressFields,
} from '../utils/geoAndPricing';
import { parseStructuredIndianAddress } from '../utils/indianAddress';
import { downloadOrderBill } from '../utils/invoice';
import {
  AppScreen,
  CustomerComplaint,
  CustomerProfile,
  Order,
  RetailerProfile,
  Shop,
  UserRole,
  WalletTransaction,
} from '../types/opm';
import { formatFirestorePermissionError } from '../lib/firebase';
import { ShopFrontArtwork, UserPortrait } from './Illustrations';
import { LocationPinPickerMap, LocationPinSource } from './LocationPinPickerMap';
import { PanIndiaAddressSearch } from './PanIndiaAddressSearch';
import { CroppedPhotoResult, ProfilePhotoCropModal } from './ProfilePhotoCropModal';

interface MyWalletViewProps {
  role: UserRole;
  balance: number;
  transactions: WalletTransaction[];
  upiId?: string;
  bankLabel?: string;
  onWithdraw: (amount: number, method: string) => void;
}

export const MyWalletView: React.FC<MyWalletViewProps> = ({
  role,
  balance,
  transactions,
  upiId,
  bankLabel,
  onWithdraw,
}) => {
  const { t } = useLanguage();
  const defaultUpi = upiId ? t('wallet.upiPrefix', { id: upiId }) : t('wallet.defaultUpi');
  const defaultBank = bankLabel ? t('wallet.bankPrefix', { id: bankLabel }) : t('wallet.defaultBank');
  const [showAll, setShowAll] = useState(false);
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('1000');
  const [withdrawMethod, setWithdrawMethod] = useState(defaultUpi);

  const visibleTx = showAll ? transactions : transactions.slice(0, 4);

  const handleWithdrawSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(withdrawAmount);
    if (!amt || amt <= 0 || amt > balance) return;
    onWithdraw(amt, withdrawMethod);
    setShowWithdrawModal(false);
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      {/* Available Balance Card */}
      <div className="rounded-3xl bg-gradient-to-br from-[#0D47A1] via-[#1565C0] to-[#1E88E5] text-white p-6 shadow-lg shadow-blue-900/20 relative overflow-hidden">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-blue-100">{t('wallet.balance')}</p>
            <div className="font-display font-extrabold text-3xl sm:text-4xl mt-1 tabular-nums">
              ₹{balance.toLocaleString('en-IN')}
            </div>
          </div>

          <div className="flex flex-col items-end gap-3">
            <Wallet className="w-7 h-7 text-blue-200/80" />
            <button
              type="button"
              onClick={() => setShowWithdrawModal(true)}
              className="bg-white hover:bg-[#EAF3FF] text-[#1565C0] font-bold text-xs sm:text-sm px-4 py-2 rounded-xl shadow-sm cursor-pointer"
            >
              {t('wallet.withdrawBtn')}
            </button>
          </div>
        </div>
      </div>

      {/* Transaction History */}
      <section className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-bold text-base text-slate-900">{t('wallet.txHistory')}</h2>
          <span className="text-xs font-medium text-slate-500 tabular-nums">
            {transactions.length}
          </span>
        </div>

        {transactions.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">{t('wallet.noTx')}</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {visibleTx.map((tx) => {
              const isCredit = tx.type === 'credit';
              const isPlatform = tx.category === 'platform';
              const isRefund = tx.category === 'refund' || tx.category === 'payout';

              return (
                <div key={tx.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                        isPlatform
                          ? 'bg-orange-100 text-orange-600'
                          : isRefund
                            ? 'bg-blue-100 text-blue-600'
                            : isCredit
                              ? 'bg-emerald-100 text-emerald-600'
                              : 'bg-rose-100 text-rose-600'
                      }`}
                    >
                      {isPlatform ? (
                        <Minus className="w-4 h-4" />
                      ) : isCredit ? (
                        <ArrowUpRight className="w-4 h-4" />
                      ) : (
                        <ArrowDownLeft className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-900 truncate">{tx.title}</div>
                      <div className="text-xs text-slate-500 tabular-nums">{tx.date}</div>
                    </div>
                  </div>

                  <div
                    className={`font-display font-bold text-sm tabular-nums shrink-0 ${
                      isCredit ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {isCredit ? '+' : '-'}₹{tx.amount.toLocaleString('en-IN')}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="pt-2">
          {role === 'retailer' ? (
            <button
              type="button"
              onClick={() => setShowWithdrawModal(true)}
              className="w-full min-h-[46px] rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-sm cursor-pointer"
            >
              {t('wallet.withdrawBtn')}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="w-full min-h-[46px] rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>{showAll ? t('wallet.txHistory') : t('common.viewAll')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </section>

      {/* Withdraw Modal */}
      {showWithdrawModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleWithdrawSubmit}
            className="bg-white rounded-3xl max-w-sm w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg text-slate-900">{t('wallet.withdrawTitle')}</h3>
              <button
                type="button"
                onClick={() => setShowWithdrawModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center cursor-pointer"
                aria-label={t('common.close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-[#EAF3FF] rounded-2xl p-3.5 text-xs">
              <span className="text-slate-600">{t('wallet.balance')}: </span>
              <strong className="text-[#1565C0] font-bold tabular-nums">
                ₹{balance.toLocaleString('en-IN')}
              </strong>
            </div>

            <label className="block">
              <span className="text-xs font-medium text-slate-500">{t('wallet.amountPh')}</span>
              <input
                type="number"
                min={100}
                max={balance}
                required
                value={withdrawAmount}
                onChange={(e) => setWithdrawAmount(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base font-bold text-slate-900 outline-none focus:border-[#1565C0] tabular-nums"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-500">{t('wallet.upiBankLabel')}</span>
              <select
                value={withdrawMethod}
                onChange={(e) => setWithdrawMethod(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900"
              >
                <option value={defaultUpi}>{defaultUpi}</option>
                <option value={defaultBank}>{defaultBank}</option>
              </select>
            </label>

            <button
              type="submit"
              disabled={Number(withdrawAmount) > balance || Number(withdrawAmount) <= 0}
              className="w-full min-h-[46px] rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] disabled:bg-slate-300 text-white font-bold text-sm cursor-pointer"
            >
              {t('wallet.withdrawBtn')}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

interface MyProfileViewProps {
  role: UserRole;
  myShop?: Shop;
  customerProfile: CustomerProfile;
  retailerProfile: RetailerProfile;
  projectsCount: number;
  ordersCount: number;
  orders?: Order[];
  totalSpent?: number;
  onUpdateCustomer: (p: CustomerProfile) => Promise<void> | void;
  onUpdateRetailer: (p: RetailerProfile) => void;
  onSaveCustomerPhoto?: (cropped: CroppedPhotoResult) => Promise<void>;
  onRemoveCustomerPhoto?: () => Promise<void>;
  onNavigate: (screen: AppScreen) => void;
  onPreviewShopProfile?: () => void;
  onViewOrderBill?: (order: Order) => void;
  onDownloadOrderBill?: (order: Order) => void;
  onSubmitComplaint?: (payload: {
    complaintId?: string;
    category: CustomerComplaint['category'];
    subject: string;
    message: string;
    orderId?: string;
  }) => Promise<string | void>;
  onSwitchRole: () => void;
}

export const MyProfileView: React.FC<MyProfileViewProps> = ({
  role,
  myShop,
  customerProfile,
  retailerProfile,
  projectsCount,
  ordersCount,
  orders = [],
  totalSpent = 0,
  onUpdateCustomer,
  onUpdateRetailer,
  onSaveCustomerPhoto,
  onRemoveCustomerPhoto,
  onNavigate,
  onPreviewShopProfile,
  onViewOrderBill,
  onDownloadOrderBill,
  onSubmitComplaint,
  onSwitchRole,
}) => {
  const { language, t, languageInfo, openLanguageSelector } = useLanguage();
  const [infoSheet, setInfoSheet] = useState<'shop' | 'bills' | 'gst' | 'bank' | 'notifications' | 'support' | null>(null);
  const [downloadedBillOrderId, setDownloadedBillOrderId] = useState<string | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingAddress, setEditingAddress] = useState(false);

  const isRetailer = role === 'retailer';
  const displayName = isRetailer ? retailerProfile.fullName : customerProfile.fullName;
  const fullCustomerAddr = formatFullCustomerAddress(customerProfile);
  const displaySub = isRetailer
    ? retailerProfile.shopName
    : fullCustomerAddr ||
      [customerProfile.city, customerProfile.district, customerProfile.state].filter(Boolean).join(', ') ||
      t('home.confirmLocTitle');

  const [editName, setEditName] = useState(displayName);
  const [editPhone, setEditPhone] = useState(isRetailer ? retailerProfile.mobile : customerProfile.mobile);
  const [editEmail, setEditEmail] = useState(isRetailer ? retailerProfile.email : customerProfile.email);

  const [addrHouse, setAddrHouse] = useState(customerProfile.houseNo || '');
  const [addrStreet, setAddrStreet] = useState(customerProfile.address);
  const [addrLandmark, setAddrLandmark] = useState(customerProfile.landmark || '');
  const [addrCity, setAddrCity] = useState(customerProfile.city);
  const [addrTehsil, setAddrTehsil] = useState(customerProfile.tehsil || '');
  const [addrDistrict, setAddrDistrict] = useState(customerProfile.district || '');
  const [addrState, setAddrState] = useState(customerProfile.state || '');
  const [addrPin, setAddrPin] = useState(customerProfile.pincode || '');
  const [addrLat, setAddrLat] = useState<number>(
    isValidLatLng(customerProfile.lat, customerProfile.lng) ? customerProfile.lat : 0
  );
  const [addrLng, setAddrLng] = useState<number>(
    isValidLatLng(customerProfile.lat, customerProfile.lng) ? customerProfile.lng : 0
  );
  const [addrLocSource, setAddrLocSource] = useState<LocationPinSource>(
    customerProfile.locationSource && customerProfile.locationSource !== 'pincode-centroid'
      ? customerProfile.locationSource
      : 'geocoded-address'
  );
  const [addrGeoCandidates, setAddrGeoCandidates] = useState<AddressSuggestion[]>([]);
  const [addrNeedsPinConfirm, setAddrNeedsPinConfirm] = useState(false);
  const [pinInfo, setPinInfo] = useState<IndianPincodeInfo | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [addrSaving, setAddrSaving] = useState(false);
  const [addrMsg, setAddrMsg] = useState('');

  const [notifOrders, setNotifOrders] = useState(true);
  const [notifOffers, setNotifOffers] = useState(true);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const [photoLoadError, setPhotoLoadError] = useState(false);
  const [showPhotoSourceSheet, setShowPhotoSourceSheet] = useState(false);
  const [pendingCropFile, setPendingCropFile] = useState<File | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [confirmRemovePhoto, setConfirmRemovePhoto] = useState(false);

  const [cmpCategory, setCmpCategory] = useState<CustomerComplaint['category']>('order');
  const [cmpOrderId, setCmpOrderId] = useState('');
  const [cmpSubject, setCmpSubject] = useState('');
  const [cmpMessage, setCmpMessage] = useState('');
  const [cmpBusy, setCmpBusy] = useState(false);
  const [cmpNotice, setCmpNotice] = useState('');
  const [cmpError, setCmpError] = useState('');
  const pendingComplaintIdRef = useRef<string>(
    `cmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  );

  useEffect(() => {
    setPhotoLoadError(false);
  }, [customerProfile.photoUrl]);

  const handlePhotoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const looksLikeImage =
      file.type.startsWith('image/') ||
      /\.(jpg|jpeg|png|webp|gif|bmp|heic|heif)$/i.test(file.name);
    if (!looksLikeImage) {
      setPhotoError(t('profile.invalidImageErr'));
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setPhotoError(t('crop.loadError'));
      return;
    }

    setPhotoError('');
    setShowPhotoSourceSheet(false);
    setPendingCropFile(file);
  };

  const handleConfirmCroppedPhoto = async (cropped: CroppedPhotoResult) => {
    if (!onSaveCustomerPhoto) return;
    setPhotoBusy(true);
    setPhotoError('');
    try {
      await onSaveCustomerPhoto(cropped);
      setPendingCropFile(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('crop.saveError');
      setPhotoError(msg);
      throw err;
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleConfirmRemovePhoto = async () => {
    if (!onRemoveCustomerPhoto) return;
    setPhotoBusy(true);
    setPhotoError('');
    try {
      await onRemoveCustomerPhoto();
      setConfirmRemovePhoto(false);
      setShowPhotoSourceSheet(false);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : t('crop.saveError'));
    } finally {
      setPhotoBusy(false);
    }
  };

  const openAddressModal = () => {
    setAddrHouse(customerProfile.houseNo || '');
    setAddrStreet(customerProfile.address);
    setAddrLandmark(customerProfile.landmark || '');
    setAddrCity(customerProfile.city);
    setAddrTehsil(customerProfile.tehsil || '');
    setAddrDistrict(customerProfile.district || '');
    setAddrState(customerProfile.state || '');
    setAddrPin(customerProfile.pincode || '');
    setAddrLat(isValidLatLng(customerProfile.lat, customerProfile.lng) ? customerProfile.lat : 0);
    setAddrLng(isValidLatLng(customerProfile.lat, customerProfile.lng) ? customerProfile.lng : 0);
    setAddrLocSource(
      customerProfile.locationSource && customerProfile.locationSource !== 'pincode-centroid'
        ? customerProfile.locationSource
        : 'geocoded-address'
    );
    setAddrGeoCandidates([]);
    setAddrNeedsPinConfirm(false);
    setAddrMsg('');
    setPinInfo(null);
    setEditingAddress(!customerProfile.locationConfirmed);
    setInfoSheet('shop');
  };

  // Optional postal PIN lookup only fills blank district/state/tehsil postal text — NEVER alters coordinates
  const handlePinLookup = async (pinValue: string) => {
    setAddrPin(pinValue);
    if (!/^[1-9]\d{5}$/.test(pinValue)) {
      setPinInfo(null);
      return;
    }

    const applyOptionalPostalText = (info: IndianPincodeInfo) => {
      setPinInfo(info);
      setAddrTehsil((prev) => prev || info.tehsil || '');
      setAddrDistrict((prev) => prev || info.district || '');
      setAddrState((prev) => prev || info.state || '');
    };

    const cached = getCachedIndianPincode(pinValue);
    if (cached) {
      setPinBusy(false);
      applyOptionalPostalText(cached);
      return;
    }

    setPinBusy(true);
    try {
      const info = await lookupIndianPincodeViaServer(pinValue);
      applyOptionalPostalText(info);
    } catch {
      setPinInfo(null);
    } finally {
      setPinBusy(false);
    }
  };

  const handleProfilePickSuggestion = async (item: AddressSuggestion) => {
    setAddrMsg('');
    setAddrGeoCandidates([]);
    const composed = composeIndianAddressLine({
      houseNo: addrHouse,
      address: item.addressLine1 || item.formatted || item.city,
      landmark: addrLandmark,
    });
    const requiresConfirm = Boolean(item.requiresPinConfirmation || item.matchPrecision === 'coarse');
    setAddrStreet(composed);
    setAddrCity(item.city || addrCity);
    if (item.tehsil) setAddrTehsil(item.tehsil);
    setAddrDistrict(item.district || addrDistrict);
    setAddrState(item.state || addrState);
    if (item.pincode) setAddrPin(item.pincode);
    setAddrLat(item.lat);
    setAddrLng(item.lng);
    setAddrLocSource('geocoded-address');
    setAddrNeedsPinConfirm(requiresConfirm);

    if (requiresConfirm) {
      setAddrMsg(
        'Approximate area match selected. Please drag the map pin below to your exact location and tap Confirm Pin.'
      );
      return;
    }

    const updated: CustomerProfile = {
      ...customerProfile,
      houseNo: addrHouse.trim(),
      landmark: addrLandmark.trim(),
      address: composed,
      villageLocality: item.villageLocality || customerProfile.villageLocality,
      town: item.town || item.city || customerProfile.town,
      city: item.city || item.villageLocality || addrCity,
      tehsil: item.tehsil || addrTehsil.trim(),
      district: item.district || addrDistrict,
      state: item.state || addrState,
      pincode: item.pincode || addrPin,
      lat: item.lat,
      lng: item.lng,
      locationSource: 'geocoded-address',
      locationConfirmed: true,
    };
    setAddrSaving(true);
    try {
      await onUpdateCustomer(updated);
      setEditingAddress(false);
      setAddrMsg(t('profile.addrUpdatedToast', { addr: formatFullCustomerAddress(updated) }));
    } finally {
      setAddrSaving(false);
    }
  };

  const handleProfileSearchCompleteAddress = async (rawQuery: string) => {
    setAddrMsg('');
    const parsed = parseStructuredIndianAddress(rawQuery);
    if (parsed.isPinOnly) {
      setAddrMsg('Please enter your complete village, mohalla, town, and district alongside PIN code.');
      return;
    }
    const effVillage = parsed.villageOrMohalla || '';
    const effTown = parsed.nearbyTown || '';
    const effTehsil = parsed.tehsil || addrTehsil.trim();
    const effDistrict = parsed.district || addrDistrict.trim();
    const effState = parsed.state || addrState.trim();
    const effPin = parsed.pincode || addrPin.trim();
    const effCity = effVillage || effTown || addrCity.trim() || effTehsil || effDistrict;

    if (parsed.houseOrPlot) setAddrHouse(parsed.houseOrPlot);
    setAddrStreet(rawQuery.trim());
    if (effCity) setAddrCity(effCity);
    if (effTehsil) setAddrTehsil(effTehsil);
    if (effDistrict) setAddrDistrict(effDistrict);
    if (effState) setAddrState(effState);
    if (effPin) setAddrPin(effPin);

    setAddrSaving(true);
    try {
      const geo = await geocodeAddressViaServer({
        address: parsed.cleanedPlaceQuery || rawQuery.trim(),
        city: effCity || effDistrict,
        tehsil: effTehsil,
        district: effDistrict,
        state: effState,
        pincode: effPin,
      });
      setAddrLat(geo.lat);
      setAddrLng(geo.lng);
      setAddrLocSource('geocoded-address');
      const list = Array.isArray(geo.candidates) ? geo.candidates : [];
      setAddrGeoCandidates(list.length > 1 ? list : []);
      const requiresConfirm = Boolean(geo.requiresPinConfirmation || geo.precision === 'coarse');
      setAddrNeedsPinConfirm(requiresConfirm);
      if (geo.city && !effCity) setAddrCity(geo.city);
      if (geo.tehsil && !effTehsil) setAddrTehsil(geo.tehsil);
      if (geo.district && !effDistrict) setAddrDistrict(geo.district);
      if (geo.state && !effState) setAddrState(geo.state);
      if (geo.pincode && !effPin) setAddrPin(geo.pincode);
      setAddrMsg(
        geo.warning ||
          (requiresConfirm
            ? 'Approximate match found. Select an exact locality below or drag & confirm the map pin before saving.'
            : 'Location found on map. Confirm pin or tap Save Address.')
      );
    } catch (err) {
      setAddrMsg(err instanceof Error ? err.message : t('profile.addrVerifyErr'));
    } finally {
      setAddrSaving(false);
    }
  };

  const handleProfileUseGps = async () => {
    setAddrMsg('');
    setAddrSaving(true);
    try {
      const gps = await getCurrentBrowserGps();
      const cachedRev = getCachedReverseGeocode(gps.lat, gps.lng);
      const updated: CustomerProfile = {
        ...customerProfile,
        houseNo: '',
        landmark: '',
        address: cachedRev?.addressLine1 || cachedRev?.formattedAddress || t('common.gpsAccurate'),
        villageLocality: cachedRev?.villageLocality || undefined,
        town: cachedRev?.town || cachedRev?.city || undefined,
        city: cachedRev?.city || cachedRev?.villageLocality || cachedRev?.district || '',
        tehsil: cachedRev?.tehsil || '',
        district: cachedRev?.district || '',
        state: cachedRev?.state || '',
        pincode: cachedRev?.pincode || '',
        lat: gps.lat,
        lng: gps.lng,
        locationSource: 'gps',
        locationConfirmed: true,
      };
      setAddrHouse('');
      setAddrLandmark('');
      setAddrStreet(updated.address);
      setAddrCity(updated.city);
      setAddrTehsil(updated.tehsil || '');
      setAddrDistrict(updated.district);
      setAddrState(updated.state);
      setAddrPin(updated.pincode);
      setAddrLat(gps.lat);
      setAddrLng(gps.lng);
      setAddrLocSource('gps');
      await onUpdateCustomer(updated);
      setEditingAddress(false);
      setAddrMsg(t('profile.gpsUpdatedToast', { addr: formatFullCustomerAddress(updated) }));
      setAddrSaving(false);

      if (!cachedRev) {
        void reverseGeocodeViaServer(gps.lat, gps.lng)
          .then(async (rev) => {
            const revAddr = rev.addressLine1 || rev.formattedAddress || '';
            if (!revAddr && !rev.city && !rev.pincode) return;
            const enriched: CustomerProfile = {
              ...updated,
              address: revAddr || t('common.gpsAccurate'),
              villageLocality: rev.villageLocality || undefined,
              town: rev.town || rev.city || undefined,
              city: rev.city || rev.villageLocality || rev.district || '',
              tehsil: rev.tehsil || '',
              district: rev.district || '',
              state: rev.state || '',
              pincode: rev.pincode || '',
              locationSource: 'gps',
            };
            setAddrStreet(enriched.address);
            setAddrCity(enriched.city);
            setAddrTehsil(enriched.tehsil || '');
            setAddrDistrict(enriched.district);
            setAddrState(enriched.state);
            setAddrPin(enriched.pincode);
            await onUpdateCustomer(enriched);
            setAddrMsg(t('profile.gpsUpdatedToast', { addr: formatFullCustomerAddress(enriched) }));
          })
          .catch(() => undefined);
      }
    } catch (err) {
      setAddrMsg(err instanceof Error ? err.message : t('profile.gpsDetectErr'));
      setAddrSaving(false);
    }
  };

  const handleSaveProfileAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddrMsg('');
    const composedAddr = composeIndianAddressLine({
      houseNo: addrHouse,
      address: addrStreet,
      landmark: addrLandmark,
    });
    const validationErr = validateCustomerAddressFields({
      address: composedAddr,
      city: addrCity,
      tehsil: addrTehsil,
      district: addrDistrict,
      state: addrState,
      pincode: addrPin,
    });
    if (validationErr) {
      setAddrMsg(validationErr);
      return;
    }
    setAddrSaving(true);
    try {
      const freeParsed = parseFreeformIndianAddress(composedAddr);
      const effCity = addrCity.trim() || freeParsed.city || addrTehsil.trim() || addrDistrict.trim();
      const effState = addrState.trim() || freeParsed.state;
      const effPin = addrPin.trim() || freeParsed.pincode;

      let lat = addrLat;
      let lng = addrLng;
      let source: LocationPinSource =
        addrLocSource === 'pincode-centroid' ? 'geocoded-address' : addrLocSource;
      let geoCity = '';
      let geoTehsil = '';
      let geoDistrict = '';
      let geoState = '';
      let geoPin = '';
      let geoFormatted = '';

      if (!isValidLatLng(lat, lng) || (source !== 'gps' && source !== 'map-pin')) {
        const geo = await geocodeAddressViaServer({
          address: composedAddr,
          city: effCity,
          tehsil: addrTehsil.trim(),
          district: addrDistrict.trim(),
          state: effState,
          pincode: effPin,
        });
        lat = geo.lat;
        lng = geo.lng;
        source = 'geocoded-address';
        geoCity = geo.city || '';
        geoTehsil = geo.tehsil || '';
        geoDistrict = geo.district || '';
        geoState = geo.state || '';
        geoPin = geo.pincode || '';
        geoFormatted = geo.formattedAddress || '';
        setAddrLat(lat);
        setAddrLng(lng);
        setAddrLocSource(source);
        const list = Array.isArray(geo.candidates) ? geo.candidates : [];
        setAddrGeoCandidates(list.length > 1 ? list : []);

        if (geo.requiresPinConfirmation || geo.precision === 'coarse') {
          setAddrNeedsPinConfirm(true);
          setAddrMsg(
            geo.warning ||
              'Approximate location found. Pick an exact match below or drag & confirm the pin on the map before saving.'
          );
          setAddrSaving(false);
          return;
        }
      }

      if (addrNeedsPinConfirm && source !== 'gps' && source !== 'map-pin') {
        setAddrMsg('Please drag & confirm the map pin or use Live GPS before saving.');
        setAddrSaving(false);
        return;
      }

      const updated: CustomerProfile = {
        ...customerProfile,
        houseNo: addrHouse.trim(),
        landmark: addrLandmark.trim(),
        address: composedAddr || geoFormatted || effCity || geoCity || 'Delivery Site',
        city: effCity || geoCity || '',
        tehsil: addrTehsil.trim() || geoTehsil,
        district: addrDistrict.trim() || geoDistrict || '',
        state: effState || geoState || '',
        pincode: effPin || geoPin || '',
        lat,
        lng,
        locationSource: source,
        locationConfirmed: true,
      };
      await onUpdateCustomer(updated);
      setEditingAddress(false);
      setAddrMsg(t('profile.addrUpdatedToast', { addr: formatFullCustomerAddress(updated) }));
    } catch (err) {
      setAddrMsg(
        err instanceof Error
          ? err.message
          : t('profile.addrVerifyErr')
      );
    } finally {
      setAddrSaving(false);
    }
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isRetailer) {
      onUpdateRetailer({
        ...retailerProfile,
        fullName: editName,
        mobile: editPhone,
        email: editEmail,
      });
    } else {
      onUpdateCustomer({
        ...customerProfile,
        fullName: editName,
        mobile: editPhone,
        email: editEmail,
      });
    }
    setShowEditModal(false);
  };

  return (
    <div className="max-w-xl mx-auto space-y-4">
      <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
        {/* Avatar & Name */}
        <div className="flex flex-col items-center text-center">
          <div className="relative">
            <div
              onClick={() => {
                if (!isRetailer && !photoBusy) {
                  setPhotoError('');
                  setShowPhotoSourceSheet(true);
                }
              }}
              className={`relative w-24 h-24 rounded-full overflow-hidden border-4 border-[#CFE2FF] shadow-sm ${
                !isRetailer ? 'cursor-pointer' : ''
              }`}
            >
              {isRetailer ? (
                retailerProfile.ownerPhoto ? (
                  <img src={retailerProfile.ownerPhoto} alt={displayName} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                ) : (
                  <UserPortrait name={displayName} />
                )
              ) : customerProfile.photoUrl && !photoLoadError ? (
                <img
                  src={customerProfile.photoUrl}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  decoding="async"
                  onError={() => setPhotoLoadError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <UserPortrait name={displayName} />
              )}

              {!isRetailer && photoBusy && (
                <div className="absolute inset-0 bg-slate-900/50 flex items-center justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-white" />
                </div>
              )}
            </div>

            {!isRetailer && (
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => {
                  setPhotoError('');
                  setShowPhotoSourceSheet(true);
                }}
                className="absolute -bottom-0.5 -right-0.5 w-8 h-8 rounded-full bg-[#1565C0] hover:bg-[#0D47A1] text-white border-2 border-white shadow-md flex items-center justify-center cursor-pointer disabled:opacity-60"
                aria-label={customerProfile.photoUrl ? t('profile.changePhoto') : t('profile.addPhoto')}
              >
                <Camera className="w-4 h-4" />
              </button>
            )}
          </div>

          {!isRetailer && (
            <>
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="user"
                onChange={handlePhotoFileChange}
                className="hidden"
              />
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoFileChange}
                className="hidden"
              />
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  disabled={photoBusy}
                  onClick={() => {
                    setPhotoError('');
                    setShowPhotoSourceSheet(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#EAF3FF] hover:bg-[#DCEBFF] border border-[#CFE2FF] text-[#1565C0] text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{customerProfile.photoUrl ? t('profile.changePhoto') : t('profile.addPhoto')}</span>
                </button>

                {customerProfile.photoUrl && (
                  <button
                    type="button"
                    disabled={photoBusy}
                    onClick={() => {
                      setPhotoError('');
                      setConfirmRemovePhoto(true);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('common.delete')}</span>
                  </button>
                )}
              </div>

              {photoError && (
                <p className="mt-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-xl max-w-sm">
                  {photoError}
                </p>
              )}
            </>
          )}

          <span className="mt-2 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[11px] font-bold">
            <CheckCircle2 className="w-3 h-3" />
            {t('common.verified')}
          </span>
          <h2 className="font-display font-extrabold text-xl text-slate-900 mt-2">{displayName}</h2>
          <p className="text-xs sm:text-sm font-semibold text-slate-500 whitespace-normal break-words max-w-md mt-0.5">
            {displaySub}
          </p>
        </div>

        {/* Retailer Shop Front Photo Banner & Preview Button */}
        {isRetailer && myShop && (
          <div className="mt-4 rounded-2xl border border-slate-200 overflow-hidden bg-slate-50">
            <div className="h-32 relative">
              {retailerProfile.shopPhoto ? (
                <img src={retailerProfile.shopPhoto} alt={myShop.name} loading="lazy" decoding="async" className="w-full h-full object-cover" />
              ) : (
                <ShopFrontArtwork shopName={myShop.name} className="w-full h-full object-cover" />
              )}
              <span className="absolute top-2 left-2 bg-slate-900/80 text-white text-[10px] font-bold px-2 py-0.5 rounded-md">
                {t('shopDetails.shopFrontPhoto')}
              </span>
            </div>
            {onPreviewShopProfile && (
              <div className="p-2.5 flex items-center justify-between gap-2 bg-white">
                <span className="text-xs font-semibold text-slate-600">
                  {t('profile.previewShopRow')}
                </span>
                <button
                  type="button"
                  onClick={onPreviewShopProfile}
                  className="px-3 py-1.5 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold cursor-pointer"
                >
                  {t('home.myIgShopBtn')}
                </button>
              </div>
            )}
          </div>
        )}

        {/* 3 Stat Tiles */}
        <div className="grid grid-cols-3 gap-3 mt-5">
          <div className="rounded-2xl bg-[#EAF3FF] border border-[#CFE2FF] p-3 text-center">
            <div className="font-display font-extrabold text-lg text-[#1565C0] tabular-nums">
              {isRetailer ? (myShop?.materials.length ?? 0) : projectsCount}
            </div>
            <div className="text-xs font-medium text-slate-600">
              {isRetailer ? t('home.myProducts') : t('home.myProjects')}
            </div>
          </div>
          <div className="rounded-2xl bg-amber-50 border border-amber-100 p-3 text-center">
            <div className="font-display font-extrabold text-lg text-orange-600 tabular-nums">
              {ordersCount}
            </div>
            <div className="text-xs font-medium text-slate-600">{t('nav.orders')}</div>
          </div>
          <div className="rounded-2xl bg-emerald-50 border border-emerald-100 p-3 text-center">
            <div className="font-display font-extrabold text-lg text-emerald-700 tabular-nums">
              {isRetailer ? `${myShop?.coverageAreaKm ?? 15} ${t('common.km')}` : `₹${totalSpent.toLocaleString('en-IN')}`}
            </div>
            <div className="text-xs font-medium text-slate-600">
              {isRetailer ? t('shopDetails.rangeStat') : t('common.total')}
            </div>
          </div>
        </div>

        {/* Menu List */}
        <div className="mt-5 divide-y divide-slate-100">
          {[
            {
              key: 'language',
              icon: Globe,
              label: t('profile.languageRowTitle'),
              subLabel: t('profile.languageRowSub', { lang: languageInfo.nativeName }),
              badge: languageInfo.nativeName,
              onClick: openLanguageSelector,
            },
            {
              key: 'shop',
              icon: Store,
              label: isRetailer ? t('nav.shopProfile') : t('home.savedDeliveryAddr'),
              subLabel: '',
              badge: '',
              onClick: () => (isRetailer ? setInfoSheet('shop') : openAddressModal()),
            },
            {
              key: 'bills',
              icon: Download,
              label: t('profile.ordersRow'),
              subLabel: '',
              badge: orders.length > 0 ? `${orders.length}` : '',
              onClick: () => {
                setDownloadedBillOrderId(null);
                setInfoSheet('bills');
              },
            },
            {
              key: 'gst',
              icon: FileText,
              label: t('profile.gstPanTitle'),
              subLabel: '',
              badge: '',
              onClick: () => setInfoSheet('gst'),
            },
            {
              key: 'bank',
              icon: Landmark,
              label: t('profile.walletRow'),
              subLabel: '',
              badge: '',
              onClick: () => setInfoSheet('bank'),
            },
            {
              key: 'rental',
              icon: Truck,
              label: t('profile.rentalRow'),
              subLabel: '',
              badge: '',
              onClick: () => onNavigate('rental-service'),
            },
            {
              key: 'notifications',
              icon: Bell,
              label: t('nav.notifications'),
              subLabel: '',
              badge: '',
              onClick: () => setInfoSheet('notifications'),
            },
            {
              key: 'support',
              icon: Headphones,
              label: t('profile.helpdeskBtn'),
              subLabel: '',
              badge: '',
              onClick: () => setInfoSheet('support'),
            },
          ].map((row) => {
            const Icon = row.icon;
            return (
              <button
                key={row.key}
                type="button"
                onClick={row.onClick}
                className="w-full py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 px-2 rounded-xl transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-[#EAF3FF] text-[#1565C0] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-800 truncate">{row.label}</div>
                    {row.subLabel && (
                      <div className="text-[11px] font-medium text-slate-500 truncate">{row.subLabel}</div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {row.badge && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-extrabold tabular-nums">
                      {row.badge}
                    </span>
                  )}
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              setEditName(displayName);
              setEditPhone(isRetailer ? retailerProfile.mobile : customerProfile.mobile);
              setEditEmail(isRetailer ? retailerProfile.email : customerProfile.email);
              setShowEditModal(true);
            }}
            className="w-full min-h-[46px] rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-sm cursor-pointer"
          >
            {t('profile.editBtn')}
          </button>

          <button
            type="button"
            onClick={onSwitchRole}
            className="w-full min-h-[46px] rounded-2xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{t('profile.signOutBtn')}</span>
          </button>
        </div>
      </div>

      {/* Info Modal for Profile Rows */}
      {infoSheet && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-5 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg text-slate-900">
                {infoSheet === 'shop' && (isRetailer ? t('nav.shopProfile') : t('home.savedDeliveryAddr'))}
                {infoSheet === 'bills' && t('profile.ordersRow')}
                {infoSheet === 'gst' && t('profile.gstPanTitle')}
                {infoSheet === 'bank' && t('profile.walletRow')}
                {infoSheet === 'notifications' && t('nav.notifications')}
                {infoSheet === 'support' && t('profile.helpdeskTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setInfoSheet(null)}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center cursor-pointer"
                aria-label={t('common.close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {infoSheet === 'shop' && (
              <div className="space-y-3 text-sm bg-slate-50 p-4 rounded-2xl border border-slate-100">
                {isRetailer ? (
                  <>
                    <p className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Building2 className="w-4 h-4 text-[#1565C0]" />
                      {retailerProfile.shopName} ({retailerProfile.shopType})
                    </p>
                    <p className="text-slate-600 whitespace-normal break-words">
                      {[
                        retailerProfile.houseNo,
                        retailerProfile.landmark,
                        retailerProfile.ward,
                        retailerProfile.city,
                        retailerProfile.state,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                      {retailerProfile.pincode ? ` - ${retailerProfile.pincode}` : ''}
                    </p>
                    <p className="text-slate-600 tabular-nums">{t('profile.phonePrefix')}: +91 {retailerProfile.mobile}</p>
                  </>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0 flex-1">
                        <p className="font-bold text-slate-900">{customerProfile.fullName || t('nav.customer')}</p>
                        <p className="text-xs sm:text-sm font-semibold text-slate-800 whitespace-normal break-words leading-snug">
                          {fullCustomerAddr || t('profile.addrNotSelected')}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] pt-0.5">
                          {customerProfile.city && (
                            <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 font-semibold">
                              {customerProfile.city}
                            </span>
                          )}
                          {customerProfile.district && (
                            <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 font-semibold">
                              {t('profile.distLabel')}: {customerProfile.district}
                            </span>
                          )}
                          {customerProfile.state && (
                            <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 font-semibold">
                              {customerProfile.state}
                            </span>
                          )}
                          {customerProfile.pincode && (
                            <span className="px-2 py-0.5 rounded-md bg-[#EAF3FF] text-[#1565C0] font-bold tabular-nums">
                              {t('home.pinTag', { val: customerProfile.pincode })}
                            </span>
                          )}
                        </div>
                        {isValidLatLng(customerProfile.lat, customerProfile.lng) && (
                          <p className="text-[11px] font-mono-num text-emerald-700">
                            {customerProfile.lat.toFixed(5)}, {customerProfile.lng.toFixed(5)}
                          </p>
                        )}
                        <p className="text-xs text-slate-600 tabular-nums">{t('profile.mobilePrefix')}: {customerProfile.mobile || '—'}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditingAddress((v) => !v)}
                        className="shrink-0 px-3 py-1.5 rounded-xl bg-[#EAF3FF] border border-[#CFE2FF] text-[#1565C0] text-xs font-bold cursor-pointer"
                      >
                        {editingAddress ? t('common.close') : t('common.change')}
                      </button>
                    </div>

                    {editingAddress && (
                      <form onSubmit={(e) => void handleSaveProfileAddress(e)} className="pt-3 border-t border-slate-200 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#1565C0] flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5" />
                            {t('home.changeAddress')}
                          </span>
                          <button
                            type="button"
                            disabled={addrSaving}
                            onClick={() => void handleProfileUseGps()}
                            className="px-2.5 py-1 rounded-lg bg-[#1565C0] hover:bg-[#0D47A1] text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                          >
                            <LocateFixed className="w-3 h-3" />
                            {t('home.useGps')}
                          </button>
                        </div>

                        <PanIndiaAddressSearch
                          initialValue={addrStreet}
                          placeholder="Enter complete address (e.g. Parwariya Village, Fatehganj West, Tehsil Meerganj, Bareilly, UP 243501)"
                          searchBusy={addrSaving}
                          onQueryChange={(val) => setAddrStreet(val)}
                          onSearchSubmit={(q) => void handleProfileSearchCompleteAddress(q)}
                          onSelectSuggestion={(item) => void handleProfilePickSuggestion(item)}
                        />

                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={addrHouse}
                            onChange={(e) => setAddrHouse(e.target.value)}
                            placeholder={t('reg.cust.houseNo')}
                            className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none"
                          />
                          <input
                            type="text"
                            value={addrLandmark}
                            onChange={(e) => setAddrLandmark(e.target.value)}
                            placeholder={t('reg.cust.landmark')}
                            className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none"
                          />
                          <input
                            type="text"
                            value={addrStreet}
                            onChange={(e) => setAddrStreet(e.target.value)}
                            placeholder={t('reg.cust.street')}
                            className="col-span-2 px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none"
                          />
                          <input
                            type="text"
                            value={addrCity}
                            onChange={(e) => setAddrCity(e.target.value)}
                            placeholder={t('reg.cust.city')}
                            className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none"
                          />
                          <input
                            type="text"
                            value={addrTehsil}
                            onChange={(e) => setAddrTehsil(e.target.value)}
                            placeholder={t('reg.cust.tehsil')}
                            className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none"
                          />
                          <input
                            type="text"
                            value={addrDistrict}
                            onChange={(e) => setAddrDistrict(e.target.value)}
                            placeholder={t('reg.cust.district')}
                            className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none"
                          />
                          <input
                            type="text"
                            value={addrState}
                            onChange={(e) => setAddrState(e.target.value)}
                            placeholder={t('reg.cust.state')}
                            className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none"
                          />
                          <input
                            type="text"
                            maxLength={6}
                            value={addrPin}
                            onChange={(e) => void handlePinLookup(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                            placeholder="Postal PIN (Optional)"
                            className="col-span-2 px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold tabular-nums outline-none"
                          />
                        </div>

                        {addrGeoCandidates.length > 1 && (
                          <div className="rounded-xl border border-[#CFE2FF] bg-white p-2 space-y-1 max-h-36 overflow-y-auto">
                            <div className="text-[11px] font-bold text-[#1565C0]">
                              Multiple matching places found — select your exact location:
                            </div>
                            {addrGeoCandidates.map((cand) => (
                              <button
                                key={cand.id}
                                type="button"
                                onClick={() => void handleProfilePickSuggestion(cand)}
                                className="w-full text-left px-2 py-1.5 rounded-lg border border-slate-100 hover:border-[#1565C0] text-[11px] cursor-pointer"
                              >
                                <div className="font-bold text-slate-900">{cand.formatted}</div>
                              </button>
                            ))}
                          </div>
                        )}

                        <LocationPinPickerMap
                          lat={addrLat}
                          lng={addrLng}
                          locationSource={addrLocSource}
                          requiresPinConfirmation={addrNeedsPinConfirm}
                          heightClassName="h-44"
                          title="Verify Delivery Pin on Map"
                          addressLabel={[addrStreet, addrCity, addrDistrict, addrState].filter(Boolean).join(', ')}
                          busyGps={addrSaving}
                          onRequestLiveGps={() => void handleProfileUseGps()}
                          onConfirmCurrentPin={() => {
                            setAddrNeedsPinConfirm(false);
                            setAddrLocSource('map-pin');
                            setAddrMsg('Map pin confirmed. Tap Save Address to store coordinates.');
                          }}
                          onChangeCoordinates={(nextLat, nextLng, src) => {
                            setAddrNeedsPinConfirm(false);
                            setAddrLat(nextLat);
                            setAddrLng(nextLng);
                            setAddrLocSource(src);
                          }}
                        />

                        {(pinBusy || pinInfo) && (
                          <div className="rounded-xl bg-[#EAF3FF] border border-[#CFE2FF] px-2.5 py-1.5 text-[11px]">
                            {pinBusy
                              ? t('addr.pinLookingUp')
                              : pinInfo
                                ? `Postal PIN ${pinInfo.pincode} (text only): ${pinInfo.district}, ${pinInfo.state}`
                                : ''}
                          </div>
                        )}

                        {addrMsg && (
                          <p className="text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-xl whitespace-normal break-words">
                            {addrMsg}
                          </p>
                        )}

                        <button
                          type="submit"
                          disabled={addrSaving}
                          className="w-full py-2 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          {addrSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          <span>{addrSaving ? t('common.saving') : t('home.saveAddress')}</span>
                        </button>
                      </form>
                    )}
                  </>
                )}
              </div>
            )}

            {infoSheet === 'bills' && (
              <div className="space-y-3">
                {orders.length === 0 ? (
                  <div className="rounded-2xl bg-slate-50 border border-slate-200 p-6 text-center text-xs text-slate-600 space-y-2">
                    <FileText className="w-7 h-7 text-slate-400 mx-auto" />
                    <p className="font-semibold text-slate-800">{t('orders.emptyTitle')}</p>
                    <p>{t('orders.emptyDesc')}</p>
                  </div>
                ) : (
                  orders.map((order) => (
                    <div
                      key={order.id}
                      className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-num font-bold text-slate-900">
                          {order.id}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md font-bold text-[10px] ${
                            order.status === 'Rejected'
                              ? 'bg-rose-100 text-rose-700'
                              : order.status === 'Pending Acceptance'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {translateOrderStatus(order.status, language)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm text-slate-900 truncate">
                          {isRetailer ? order.customerName : order.shopName}
                        </span>
                        <span className="font-display font-extrabold text-sm text-[#1565C0] tabular-nums shrink-0">
                          ₹{order.totalAmount.toLocaleString('en-IN')}
                        </span>
                      </div>

                      <div className="text-slate-600 flex items-start gap-1 whitespace-normal break-words">
                        <MapPin className="w-3.5 h-3.5 text-[#1565C0] shrink-0 mt-0.5" />
                        <span>{order.deliveryAddress}</span>
                      </div>

                      <div className="text-slate-700 bg-white rounded-xl border border-slate-200 px-2.5 py-1.5">
                        <strong>{t('bill.qtyCol')}:</strong>{' '}
                        {order.items.map((i) => `${i.name} (${i.quantityLabel})`).join(', ')}
                      </div>

                      {downloadedBillOrderId === order.id && (
                        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>{t('bill.savedToast', { file: `OPM-Bill-${order.id}.html` })}</span>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            if (onViewOrderBill) {
                              setInfoSheet(null);
                              onViewOrderBill(order);
                            }
                          }}
                          className="py-2 px-3 rounded-xl border border-[#CFE2FF] bg-[#EAF3FF] text-[#1565C0] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>{t('orders.viewBillBtn')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (onDownloadOrderBill) {
                              onDownloadOrderBill(order);
                            } else {
                              downloadOrderBill(order, myShop);
                            }
                            setDownloadedBillOrderId(order.id);
                          }}
                          className="py-2 px-3 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{t('orders.downloadBillBtn')}</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {infoSheet === 'gst' && (
              <div className="space-y-2 text-sm bg-slate-50 p-4 rounded-2xl border border-slate-100">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">GSTIN</span>
                  <span className="font-mono-num font-bold text-slate-900 flex items-center gap-1">
                    {retailerProfile.gstNumber}
                    <BadgeCheck className="w-4 h-4 text-emerald-600" />
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">PAN</span>
                  <span className="font-mono-num font-bold text-slate-900">{retailerProfile.panNumber}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">{t('common.status')}</span>
                  <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-lg">
                    {t('common.verified')}
                  </span>
                </div>
              </div>
            )}

            {infoSheet === 'bank' && (
              <div className="space-y-2 text-sm bg-slate-50 p-4 rounded-2xl border border-slate-100">
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('reg.ret.bankAcc')}</span>
                  <span className="font-mono-num font-bold text-slate-900">{retailerProfile.bankAccount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('reg.ret.ifsc')}</span>
                  <span className="font-mono-num font-bold text-slate-900">{retailerProfile.ifscCode}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('reg.ret.upi')}</span>
                  <span className="font-bold text-[#1565C0]">{retailerProfile.upiId}</span>
                </div>
              </div>
            )}

            {infoSheet === 'notifications' && (
              <div className="space-y-3 text-sm">
                <label className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 cursor-pointer">
                  <span className="font-semibold text-slate-800">{t('nav.notifications')}</span>
                  <input
                    type="checkbox"
                    checked={notifOrders}
                    onChange={(e) => setNotifOrders(e.target.checked)}
                    className="w-4 h-4 accent-[#1565C0]"
                  />
                </label>
                <label className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 cursor-pointer">
                  <span className="font-semibold text-slate-800">{t('home.specialOffer')}</span>
                  <input
                    type="checkbox"
                    checked={notifOffers}
                    onChange={(e) => setNotifOffers(e.target.checked)}
                    className="w-4 h-4 accent-[#1565C0]"
                  />
                </label>
              </div>
            )}

            {infoSheet === 'support' && (
              <div className="space-y-3">
                <div className="space-y-1.5 text-sm bg-[#EAF3FF]/80 p-4 rounded-2xl border border-[#CFE2FF]">
                  <p className="font-bold text-slate-900">{t('profile.helpdeskTitle')}</p>
                  <p className="text-slate-600 text-xs">{t('bill.footerNote')}</p>
                  <p className="font-bold text-[#1565C0] tabular-nums pt-1">{t('brand.supportPhone')}</p>
                  <p className="text-xs text-slate-600">{t('brand.supportEmail')}</p>
                </div>

                {onSubmitComplaint && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setCmpError('');
                      setCmpNotice('');
                      if (cmpSubject.trim().length < 2 || cmpMessage.trim().length < 3) {
                        setCmpError(t('profile.complaintError'));
                        return;
                      }
                      setCmpBusy(true);
                      try {
                        const ticketId = await onSubmitComplaint({
                          complaintId: pendingComplaintIdRef.current,
                          category: cmpCategory,
                          subject: cmpSubject.trim(),
                          message: cmpMessage.trim(),
                          orderId: cmpOrderId || undefined,
                        });
                        setCmpNotice(
                          t('profile.complaintSuccess', { id: ticketId ? ` (#${ticketId})` : '' })
                        );
                        pendingComplaintIdRef.current = `cmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                        setCmpSubject('');
                        setCmpMessage('');
                        setCmpOrderId('');
                      } catch (err) {
                        setCmpError(
                          formatFirestorePermissionError(err, { localDataPreserved: false }) ||
                            t('profile.complaintSubmitErr')
                        );
                      } finally {
                        setCmpBusy(false);
                      }
                    }}
                    className="space-y-2.5 bg-slate-50 p-4 rounded-2xl border border-slate-200"
                  >
                    <p className="text-xs font-bold text-slate-900">
                      {t('profile.complaintSectionTitle')}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <select
                        value={cmpCategory}
                        onChange={(e) =>
                          setCmpCategory(e.target.value as CustomerComplaint['category'])
                        }
                        className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                      >
                        <option value="order">{t('orders.title')}</option>
                        <option value="payment">{t('complaintCat.paymentIssue')}</option>
                        <option value="delivery">{t('complaintCat.deliveryDelay')}</option>
                        <option value="quality">{t('complaintCat.productQuality')}</option>
                        <option value="account">{t('complaintCat.kycVerification')}</option>
                        <option value="other">{t('complaintCat.other')}</option>
                      </select>
                      {orders.length > 0 && (
                        <select
                          value={cmpOrderId}
                          onChange={(e) => setCmpOrderId(e.target.value)}
                          className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                        >
                          <option value="">{t('profile.complaintOrderOpt')}</option>
                          {orders.slice(0, 20).map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.id} · {o.shopName} (₹{o.totalAmount})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <input
                      type="text"
                      maxLength={120}
                      placeholder={t('profile.complaintSubjectPh')}
                      value={cmpSubject}
                      onChange={(e) => setCmpSubject(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:border-[#1565C0]"
                    />
                    <textarea
                      rows={3}
                      maxLength={600}
                      placeholder={t('profile.complaintMessagePh')}
                      value={cmpMessage}
                      onChange={(e) => setCmpMessage(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium outline-none focus:border-[#1565C0]"
                    />
                    {cmpError && (
                      <p className="text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1.5 rounded-xl">
                        {cmpError}
                      </p>
                    )}
                    {cmpNotice && (
                      <p className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-xl">
                        {cmpNotice}
                      </p>
                    )}
                    <button
                      type="submit"
                      disabled={cmpBusy}
                      className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                    >
                      {cmpBusy ? t('profile.complaintSubmitting') : t('profile.complaintSubmitBtn')}
                    </button>
                  </form>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setInfoSheet(null)}
              className="w-full min-h-[44px] rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-sm cursor-pointer"
            >
              {t('common.close')}
            </button>
          </div>
        </div>
      )}

      {/* Edit Profile Modal */}
      {showEditModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-3xl max-w-md w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg text-slate-900">{t('profile.editBtn')}</h3>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center cursor-pointer"
                aria-label={t('common.close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <label className="block">
                <span className="text-xs font-medium text-slate-500">{t('auth.fullNameLabel')}</span>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-500">{t('reg.cust.mobile')}</span>
                <input
                  type="text"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold tabular-nums"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-500">{t('auth.emailLabel')}</span>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold"
                />
              </label>
            </div>
            <button
              type="submit"
              className="w-full min-h-[46px] rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-sm cursor-pointer"
            >
              {t('profile.saveBtn')}
            </button>
          </form>
        </div>
      )}

      {/* Customer Profile Photo Source Sheet */}
      {!isRetailer && showPhotoSourceSheet && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-base text-slate-900">{t('profile.photoTitle')}</h3>
                <p className="text-[11px] text-slate-500">{t('profile.takePhoto')} / {t('profile.chooseGallery')}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowPhotoSourceSheet(false)}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center cursor-pointer"
                aria-label={t('common.close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="w-full flex items-center gap-3 p-3.5 rounded-2xl bg-[#EAF3FF] hover:bg-[#DCEBFF] border border-[#CFE2FF] text-left cursor-pointer"
              >
                <span className="w-10 h-10 rounded-xl bg-[#1565C0] text-white flex items-center justify-center shrink-0">
                  <Camera className="w-5 h-5" />
                </span>
                <div>
                  <div className="text-sm font-bold text-slate-900">{t('profile.takePhoto')}</div>
                  <div className="text-[11px] text-slate-600">{t('product.cameraBtn')}</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="w-full flex items-center gap-3 p-3.5 rounded-2xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-left cursor-pointer"
              >
                <span className="w-10 h-10 rounded-xl bg-slate-800 text-white flex items-center justify-center shrink-0">
                  <ImageIcon className="w-5 h-5" />
                </span>
                <div>
                  <div className="text-sm font-bold text-slate-900">{t('profile.chooseGallery')}</div>
                  <div className="text-[11px] text-slate-600">{t('product.galleryBtn')}</div>
                </div>
              </button>

              {customerProfile.photoUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setShowPhotoSourceSheet(false);
                    setConfirmRemovePhoto(true);
                  }}
                  className="w-full flex items-center gap-3 p-3.5 rounded-2xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-left cursor-pointer"
                >
                  <span className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
                    <Trash2 className="w-5 h-5" />
                  </span>
                  <div>
                    <div className="text-sm font-bold text-rose-700">{t('profile.removePhoto')}</div>
                  </div>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowPhotoSourceSheet(false)}
              className="w-full min-h-[42px] rounded-2xl border border-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
            >
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}

      {/* Confirm Remove Photo Modal */}
      {!isRetailer && confirmRemovePhoto && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xs w-full p-5 space-y-4 shadow-2xl text-center">
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-display font-bold text-base text-slate-900">{t('profile.removePhoto')}?</h3>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => setConfirmRemovePhoto(false)}
                className="min-h-[42px] rounded-2xl border border-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => void handleConfirmRemovePhoto()}
                className="min-h-[42px] rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {photoBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{t('common.yesDelete')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Crop & Save Modal */}
      {!isRetailer && pendingCropFile && (
        <ProfilePhotoCropModal
          imageFile={pendingCropFile}
          onCancel={() => {
            if (!photoBusy) setPendingCropFile(null);
          }}
          onConfirmCrop={handleConfirmCroppedPhoto}
        />
      )}
    </div>
  );
};
