import React, { useEffect, useMemo, useRef, useState } from 'react';
import LeafletRaw from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  calculateProductGstPricing,
  resolveStoredProductGstPricing,
  suggestGstClassification,
} from '../utils/gstCalculator';
import { ProductGstCalculatorCard } from './ProductGstCalculatorCard';
import { resolveApiUrl } from '../utils/apiClient';
import { signInWithPopup } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Barcode,
  Bell,
  Building2,
  Camera,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Edit3,
  FileText,
  Globe,
  Headphones,
  Image as ImageIcon,
  Info,
  Landmark,
  LayoutGrid,
  List,
  Loader2,
  LocateFixed,
  LogOut,
  Mail,
  Map as MapIcon,
  MapPin,
  Package,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import {
  CustomerComplaint,
  Distributor,
  DistributorProduct,
  Shop,
  WholesaleOrder,
  WholesaleOrderStatus,
  WholesaleOrderTimelineStep,
} from '../types/opm';
import {
  auth,
  compressImageForFirestore,
  deleteCustomerProfilePhotoFromStorage,
  extractFirestoreErrorCode,
  formatFirestorePermissionError,
  formatStorageUploadError,
  googleProvider,
  uploadDistributorProductPhotosToStorage,
  uploadDistributorProductPhotoToStorage,
  uploadEntityProfilePhotoToStorage,
} from '../lib/firebase';
import {
  clearFormDraft,
  clearStableDraftId,
  getOrCreateStableDraftId,
  hasPersistedFormDraft,
  loadFormDraft,
  saveFormDraft,
} from '../utils/formDraftStorage';
import {
  AddressSuggestion,
  geocodeAddressViaServer,
  getCachedIndianPincode,
  getCurrentBrowserGps,
  isValidLatLng,
  lookupIndianPincodeViaServer,
  reverseGeocodeViaServer,
} from '../utils/geoAndPricing';
import {
  CategorySubcategoryDefinition,
  findCategoryDefinition,
  getCategorySubcategories,
  resolveCategoryIdFromShopType,
  searchShopCategories,
  SHOP_CATEGORIES,
} from '../utils/shopCategories';
import {
  diagnoseDistributorRetailerExclusions,
  inferDistrictAndStateFromPincode,
  inferStateForDistrict,
  MatchedRetailerShop,
  normalizeCategoryIds,
  normalizeDistrictName,
  resolveCategoryLabels,
} from '../utils/districtMatching';
import {
  formatAuthenticLocationLabel,
  getRetailerShopImage,
  isApprovedActiveDistributor,
  isApprovedActiveRetailer,
} from '../utils/businessRoleGuards';
import {
  getDistrictsForState,
  INDIAN_STATES_AND_UTS,
  resolveCanonicalDistrictDisplay,
  resolveCanonicalStateEntry,
} from '../utils/indianStatesAndDistricts';
import { LocationPinPickerMap, LocationPinSource } from './LocationPinPickerMap';
import { PanIndiaAddressSearch } from './PanIndiaAddressSearch';
import { UserPortrait } from './Illustrations';
import { CroppedPhotoResult, ProfilePhotoCropModal } from './ProfilePhotoCropModal';
import { LiveBarcodeScanner } from './LiveBarcodeScanner';
import {
  batchEnhanceProductPhotos,
  lookupBarcodeCatalog,
  removeBackgroundAndEnhanceViaServer,
  type BarcodeCatalogLookupResult,
  type EnhancedBgPhotoResult,
} from '../utils/aiProductScan';
import {
  generateCustomSkuCode,
  normalizeBarcodeOrSku,
  type UniversalBarcodeFormat,
  validateAndClassifyUniversalBarcode,
} from '../utils/barcodeFormats';
import {
  EmailPasswordWidget,
  formatFirebaseAuthError,
  RealPhoneOtpWidget,
} from './WelcomeAndAuth';
import {
  getLocalizedCategoryLabel,
  getLocalizedValueFromBundle,
  translateAccountStatus,
  translateKycStatus,
  translateRoleLabel,
  translateWholesaleOrderStatus,
  useLanguage,
} from '../i18n';

const L =
  (LeafletRaw as unknown as { default?: typeof LeafletRaw }).default ?? LeafletRaw;

const escapeHtml = (val: string): string =>
  String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/* ============================================================================
 * 0. Structured Indian State & District Selectors (with Custom/Hindi Support)
 * ========================================================================== */
const IndianStateDistrictSelectors: React.FC<{
  stateValue: string;
  districtValue: string;
  onChangeState: (nextState: string) => void;
  onChangeDistrict: (nextDistrict: string) => void;
  compact?: boolean;
}> = ({ stateValue, districtValue, onChangeState, onChangeDistrict, compact = false }) => {
  const { isHi, t } = useLanguage();
  const matchedState = useMemo(() => resolveCanonicalStateEntry(stateValue), [stateValue]);
  const selectStateValue = matchedState ? matchedState.name : stateValue.trim();

  const districtsInState = useMemo(
    () => getDistrictsForState(selectStateValue),
    [selectStateValue]
  );

  const canonicalDistrict = useMemo(
    () => resolveCanonicalDistrictDisplay(districtValue, selectStateValue),
    [districtValue, selectStateValue]
  );

  const isKnownDistrictInList = useMemo(
    () =>
      Boolean(canonicalDistrict) &&
      districtsInState.some((d) => d.toLowerCase() === canonicalDistrict.toLowerCase()),
    [canonicalDistrict, districtsInState]
  );

  const [customMode, setCustomMode] = useState(false);

  useEffect(() => {
    if (districtValue.trim() && !isKnownDistrictInList) {
      setCustomMode(true);
    } else if (isKnownDistrictInList) {
      setCustomMode(false);
    }
  }, [districtValue, isKnownDistrictInList]);

  const selectDistrictValue = customMode
    ? '__custom__'
    : isKnownDistrictInList
      ? districtsInState.find((d) => d.toLowerCase() === canonicalDistrict.toLowerCase()) || ''
      : '';

  const labelClass = compact
    ? 'text-[11px] font-bold text-[#0D47A1]'
    : 'text-xs font-bold text-[#0D47A1]';
  const inputClass = compact
    ? 'mt-0.5 w-full px-2.5 py-2 rounded-xl border border-[#93C5FD] bg-white text-xs font-bold text-[#172B4D] outline-none focus:border-[#1565C0]'
    : 'mt-1 w-full px-3 py-2 rounded-xl border border-[#93C5FD] bg-white text-sm font-bold text-[#172B4D] outline-none focus:border-[#1565C0]';

  return (
    <>
      <label className="block">
        <span className={labelClass}>
          {isHi ? 'राज्य चुनें *' : `${t('reg.cust.state')} *`}
        </span>
        <select
          value={selectStateValue}
          onChange={(e) => {
            const nextState = e.target.value;
            onChangeState(nextState);
            if (nextState) {
              const nextList = getDistrictsForState(nextState);
              const resolved = resolveCanonicalDistrictDisplay(districtValue, nextState);
              if (
                districtValue.trim() &&
                !nextList.some((d) => d.toLowerCase() === resolved.toLowerCase())
              ) {
                onChangeDistrict('');
                setCustomMode(false);
              }
            }
          }}
          className={inputClass}
        >
          <option value="">{isHi ? '-- राज्य चुनें --' : '-- Select State --'}</option>
          {stateValue.trim() && !matchedState && (
            <option value={stateValue.trim()}>{stateValue.trim()}</option>
          )}
          {INDIAN_STATES_AND_UTS.map((st) => (
            <option key={st.name} value={st.name}>
              {isHi ? `${st.nameHi} (${st.name})` : st.name}
            </option>
          ))}
        </select>
      </label>

      <label className="block">
        <span className={labelClass}>
          {isHi ? 'जिला चुनें (मिलान के लिए आवश्यक) *' : 'Select District (Required for Matching) *'}
        </span>
        <select
          value={selectDistrictValue}
          onChange={(e) => {
            const val = e.target.value;
            if (val === '__custom__') {
              setCustomMode(true);
              if (isKnownDistrictInList) {
                onChangeDistrict('');
              }
              return;
            }
            setCustomMode(false);
            onChangeDistrict(val);
            if (!selectStateValue && val) {
              const inferred = inferStateForDistrict(val);
              if (inferred) onChangeState(inferred);
            }
          }}
          className={inputClass}
        >
          <option value="">
            {selectStateValue
              ? isHi
                ? '-- जिला चुनें --'
                : '-- Select District --'
              : isHi
                ? '-- पहले राज्य या जिला चुनें --'
                : '-- Select District --'}
          </option>
          {districtsInState.map((dist) => (
            <option key={dist} value={dist}>
              {dist}
            </option>
          ))}
          <option value="__custom__">
            {isHi ? 'अन्य / स्वयं जिला नाम लिखें...' : 'Other / Type Custom District...'}
          </option>
        </select>
        {(customMode || (districtValue.trim() !== '' && !isKnownDistrictInList)) && (
          <input
            type="text"
            value={districtValue}
            onChange={(e) => {
              const nextDist = e.target.value;
              onChangeDistrict(nextDist);
              const inferred = inferStateForDistrict(nextDist);
              if (inferred && !selectStateValue) {
                onChangeState(inferred);
              }
            }}
            placeholder={isHi ? 'उदा., बरेली या पीलीभीत' : 'e.g. Bareilly or Pilibhit'}
            className="mt-1.5 w-full px-3 py-2 rounded-xl border border-[#CFE2FF] bg-white text-xs font-bold text-[#172B4D] outline-none focus:border-[#1565C0]"
          />
        )}
      </label>
    </>
  );
};

/* ============================================================================
 * 1. Multi-Select Category Picker (Reuses SHOP_CATEGORIES directly)
 * ========================================================================== */
interface MultiCategoryPickerProps {
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
}

export const MultiCategoryPicker: React.FC<MultiCategoryPickerProps> = ({
  selectedIds,
  onChange,
}) => {
  const { language } = useLanguage();
  const isHi = language === 'hi';
  const [queryText, setQueryText] = useState('');
  const normalizedSelected = useMemo(
    () => normalizeCategoryIds(selectedIds),
    [selectedIds]
  );

  const filteredCategories = useMemo(
    () => searchShopCategories(queryText).matches,
    [queryText]
  );

  const toggleId = (catId: string) => {
    if (normalizedSelected.includes(catId)) {
      onChange(normalizedSelected.filter((id) => id !== catId));
    } else {
      onChange([...normalizedSelected, catId]);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#172B4D]">
          {isHi
            ? 'आपूर्ति श्रेणियाँ चुनें (एक से अधिक व्यवसाय श्रेणियाँ) *'
            : 'Select Supply Categories (Multi-Select Business Categories) *'}
        </span>
        <span className="text-[11px] font-bold text-[#1565C0] bg-[#EAF3FF] border border-[#CFE2FF] px-2 py-0.5 rounded-lg tabular-nums">
          {isHi ? `${normalizedSelected.length} चयनित` : `${normalizedSelected.length} Selected`}
        </span>
      </div>

      <div className="relative">
        <Search className="w-3.5 h-3.5 text-[#1565C0] absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={queryText}
          onChange={(e) => setQueryText(e.target.value)}
          placeholder={
            isHi
              ? 'श्रेणियाँ खोजें: बिल्डिंग मटेरियल, सीमेंट, पेंट, किराना, हार्डवेयर...'
              : 'Search categories: Building Material, Cement, Paint, Grocery, Hardware...'
          }
          className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#CFE2FF] bg-[#F7FAFF] text-xs font-semibold text-[#172B4D] outline-none focus:border-[#1565C0] focus:bg-white"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-56 overflow-y-auto pr-1">
        {filteredCategories.map((cat) => {
          const active = normalizedSelected.includes(cat.id);
          const lbl = getLocalizedCategoryLabel(cat, language);
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => toggleId(cat.id)}
              className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                active
                  ? 'bg-[#EAF3FF] border-[#1565C0] text-[#172B4D]'
                  : 'bg-white border-[#DCEBFF] hover:bg-[#F7FAFF] text-[#172B4D]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-base shrink-0">{cat.emoji}</span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#172B4D] truncate">{lbl.primary}</div>
                </div>
              </div>
              {active && (
                <CheckCircle2 className="w-4 h-4 text-[#1565C0] shrink-0" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. Distributor Registration View
 * ========================================================================== */
interface DistributorRegistrationViewProps {
  existing?: Distributor | null;
  authUid: string | null;
  authEmail?: string | null;
  authPhone?: string | null;
  onBack: () => void;
  onComplete: (distributor: Distributor, isNew: boolean) => Promise<void>;
}

export const DistributorRegistrationView: React.FC<DistributorRegistrationViewProps> = ({
  existing,
  authUid,
  authEmail,
  authPhone,
  onBack,
  onComplete,
}) => {
  const { language, t } = useLanguage();
  const isHi = language === 'hi';
  const distDraftKey = `dist_reg:${authUid || 'anon'}`;
  const distDraft = !existing
    ? loadFormDraft<{
        fullName?: string;
        companyName?: string;
        mobile?: string;
        email?: string;
        state?: string;
        district?: string;
        tehsil?: string;
        villageLocality?: string;
        town?: string;
        city?: string;
        country?: string;
        officeAddress?: string;
        pincode?: string;
        gstNumber?: string;
        categories?: string[];
        lat?: number;
        lng?: number;
        locationSource?: LocationPinSource;
      }>(distDraftKey)
    : null;
  const distSavingRef = useRef(false);

  const [fullName, setFullName] = useState(existing?.fullName || distDraft?.fullName || '');
  const [companyName, setCompanyName] = useState(
    existing?.companyName || distDraft?.companyName || ''
  );
  const [mobile, setMobile] = useState(authPhone || existing?.mobile || distDraft?.mobile || '');
  const [email, setEmail] = useState(authEmail || existing?.email || distDraft?.email || '');
  const [state, setState] = useState(existing?.state || distDraft?.state || '');
  const [district, setDistrict] = useState(existing?.district || distDraft?.district || '');
  const [tehsil, setTehsil] = useState(existing?.tehsil || distDraft?.tehsil || '');
  const [villageLocality, setVillageLocality] = useState(
    existing?.villageLocality || distDraft?.villageLocality || ''
  );
  const [town, setTown] = useState(existing?.town || existing?.city || distDraft?.town || '');
  const [city, setCity] = useState(existing?.city || existing?.town || distDraft?.city || '');
  const [country, setCountry] = useState(existing?.country || distDraft?.country || 'India');
  const [officeAddress, setOfficeAddress] = useState(
    existing?.officeAddress || distDraft?.officeAddress || ''
  );
  const [pincode, setPincode] = useState(existing?.pincode || distDraft?.pincode || '');
  const [gstNumber, setGstNumber] = useState(existing?.gstNumber || distDraft?.gstNumber || '');
  const [categories, setCategories] = useState<string[]>(
    existing?.categories?.length
      ? existing.categories
      : distDraft?.categories?.length
        ? distDraft.categories
        : ['building_material']
  );
  const [photoUrl, setPhotoUrl] = useState(existing?.photoUrl || '');
  const [lat, setLat] = useState<number>(existing?.lat || distDraft?.lat || 0);
  const [lng, setLng] = useState<number>(existing?.lng || distDraft?.lng || 0);
  const [locationSource, setLocationSource] = useState<LocationPinSource>(
    (existing?.locationSource ?? distDraft?.locationSource) &&
      (existing?.locationSource ?? distDraft?.locationSource) !== 'pincode-centroid'
      ? (existing?.locationSource ?? distDraft?.locationSource)!
      : isValidLatLng(existing?.lat || distDraft?.lat || 0, existing?.lng || distDraft?.lng || 0)
        ? 'geocoded-address'
        : 'map-pin'
  );
  const [needsPinConfirm, setNeedsPinConfirm] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [pinBusy, setPinBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const lastAutoPinRef = useRef<string>('');

  useEffect(() => {
    if (authPhone && !mobile) setMobile(authPhone);
    if (authEmail && !email) setEmail(authEmail);
  }, [authPhone, authEmail, mobile, email]);

  useEffect(() => {
    if (existing) return;
    if (!fullName && !companyName && !officeAddress && !district) return;
    saveFormDraft(distDraftKey, {
      fullName,
      companyName,
      mobile,
      email,
      state,
      district,
      tehsil,
      villageLocality,
      town,
      city,
      country,
      officeAddress,
      pincode,
      gstNumber,
      categories,
      lat,
      lng,
      locationSource,
    });
  }, [
    existing,
    distDraftKey,
    fullName,
    companyName,
    mobile,
    email,
    state,
    district,
    tehsil,
    villageLocality,
    town,
    city,
    country,
    officeAddress,
    pincode,
    gstNumber,
    categories,
    lat,
    lng,
    locationSource,
  ]);

  // Optional postal PIN lookup ONLY prefills blank tehsil/district/state text — NEVER touches lat/lng or locationSource
  useEffect(() => {
    const cleanPin = pincode.trim();
    if (!/^[1-9]\d{5}$/.test(cleanPin)) return;
    if (lastAutoPinRef.current === cleanPin) return;
    lastAutoPinRef.current = cleanPin;

    const cached = getCachedIndianPincode(cleanPin);
    if (cached) {
      if (cached.tehsil) setTehsil((prev) => prev || cached.tehsil || '');
      setDistrict((prev) => prev || cached.district || '');
      setState((prev) => prev || cached.state || '');
      return;
    }
    let cancelled = false;
    setPinBusy(true);
    void lookupIndianPincodeViaServer(cleanPin)
      .then((info) => {
        if (cancelled) return;
        if (info.tehsil) setTehsil((prev) => prev || info.tehsil || '');
        setDistrict((prev) => prev || info.district || '');
        setState((prev) => prev || info.state || '');
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setPinBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pincode]);

  const handlePhotoUpload = async (file: File) => {
    try {
      const compressed = await compressImageForFirestore(file);
      setPhotoUrl(compressed);
    } catch (err) {
      console.error('[OPM Distributor Registration Photo Error]', err);
      setErrMsg(isHi ? 'फ़ोटो अपलोड विफल रहा। कृपया छोटी छवि चुनें।' : 'Photo upload failed. Please choose a smaller image.');
    }
  };

  const handleDetectGps = async () => {
    setGpsBusy(true);
    setErrMsg('');
    try {
      const coords = await getCurrentBrowserGps();
      setLat(coords.lat);
      setLng(coords.lng);
      setLocationSource('gps');
      const rev = await reverseGeocodeViaServer(coords.lat, coords.lng);
      if (rev.state) setState(rev.state);
      if (rev.district) setDistrict(rev.district);
      if (rev.tehsil) setTehsil(rev.tehsil);
      if (rev.villageLocality) setVillageLocality(rev.villageLocality);
      if (rev.city || rev.town) {
        const nextCity = rev.town || rev.city || '';
        setTown(nextCity);
        setCity(nextCity);
      }
      if (rev.pincode) setPincode(rev.pincode);
      const revAddr = rev.formattedAddress || rev.addressLine1;
      if (revAddr && !officeAddress) setOfficeAddress(revAddr);
      setStatusMsg(t('reg.gpsCapturedToast'));
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : t('profile.gpsDetectErr'));
    } finally {
      setGpsBusy(false);
    }
  };

  const handlePickSuggestion = (sug: AddressSuggestion) => {
    const pickedAddr = sug.addressLine1 || sug.formatted;
    if (pickedAddr) setOfficeAddress(pickedAddr);
    if (sug.city) {
      setTown(sug.city);
      setCity(sug.city);
    }
    if (sug.tehsil) setTehsil(sug.tehsil);
    if (sug.district) setDistrict(sug.district);
    if (sug.state) setState(sug.state);
    if (sug.pincode) setPincode(sug.pincode);
    if (isValidLatLng(sug.lat, sug.lng)) {
      setLat(sug.lat);
      setLng(sug.lng);
      setLocationSource('geocoded-address');
      setNeedsPinConfirm(Boolean(sug.requiresPinConfirmation || sug.matchPrecision === 'coarse'));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg('');
    setStatusMsg('');

    const uid = auth.currentUser?.uid || authUid;
    if (!uid) {
      setErrMsg(t('auth.pleaseVerifyFirst'));
      return;
    }
    if (fullName.trim().length < 2) {
      setErrMsg(isHi ? 'कृपया अपना पूरा नाम दर्ज करें।' : 'Please enter your full name.');
      return;
    }
    if (companyName.trim().length < 2) {
      setErrMsg(isHi ? 'कृपया वितरक / कंपनी का नाम दर्ज करें।' : 'Please enter Distributor / Company name.');
      return;
    }
    if (mobile.trim().length < 6) {
      setErrMsg(t('auth.invalidPhone'));
      return;
    }
    if (state.trim().length < 2) {
      setErrMsg(isHi ? 'कृपया राज्य दर्ज करें।' : 'Please enter State.');
      return;
    }
    if (district.trim().length < 2) {
      setErrMsg(
        isHi
          ? 'कृपया जिला दर्ज करें — मिलते-जुलते दुकानदार जिले के अनुसार जुड़ते हैं।'
          : 'Please enter District — matching retailers are linked by district.'
      );
      return;
    }
    if (officeAddress.trim().length < 3) {
      setErrMsg(isHi ? 'कृपया पूरा कार्यालय पता दर्ज करें।' : 'Please enter Full Office Address.');
      return;
    }
    if (pincode.trim() && !/^[1-9]\d{5}$/.test(pincode.trim())) {
      setErrMsg(isHi ? 'यदि पिन कोड दर्ज करें तो 6 अंकों का मान्य पिन कोड दें।' : 'Optional PIN Code must be 6 digits if provided.');
      return;
    }
    if (categories.length === 0) {
      setErrMsg(isHi ? 'कृपया कम से कम १ आपूर्ति श्रेणी चुनें।' : 'Please select at least 1 Supply Category.');
      return;
    }

    if (distSavingRef.current) return;
    distSavingRef.current = true;
    setSaving(true);
    try {
      let resolvedLat = lat;
      let resolvedLng = lng;
      let resolvedSource: LocationPinSource =
        locationSource === 'pincode-centroid' ? 'geocoded-address' : locationSource;
      if (!isValidLatLng(resolvedLat, resolvedLng)) {
        const geo = await geocodeAddressViaServer({
          address: officeAddress,
          city: town || city || district,
          tehsil,
          district,
          state,
          pincode,
        });
        resolvedLat = geo.lat;
        resolvedLng = geo.lng;
        resolvedSource = 'geocoded-address';
        if (geo.requiresPinConfirmation || geo.precision === 'coarse') {
          setLat(resolvedLat);
          setLng(resolvedLng);
          setLocationSource('geocoded-address');
          setNeedsPinConfirm(true);
          setErrMsg(
            isHi
              ? 'अनुमानित स्थान मिला। कृपया मानचित्र पर पिन खींचकर सटीक स्थान कन्फर्म करें।'
              : 'Approximate location match found. Please drag & confirm your pin on the map before submitting.'
          );
          setSaving(false);
          return;
        }
      }

      if (needsPinConfirm && resolvedSource !== 'gps' && resolvedSource !== 'map-pin') {
        setErrMsg(
          isHi
            ? 'कृपया मानचित्र पर पिन कन्फर्म करें या लाइव जीपीएस का उपयोग करें।'
            : 'Please drag & confirm the pin on the map or use Live GPS before submitting.'
        );
        setSaving(false);
        return;
      }

      const pinInferred = pincode.trim() ? inferDistrictAndStateFromPincode(pincode) : null;
      const finalDistrict = district.trim() || pinInferred?.district || city.trim();
      const finalState = state.trim() || pinInferred?.state || '';
      const finalTown = (town || city || finalDistrict).trim();

      const normCats = normalizeCategoryIds(categories);
      const isNew = !existing;
      const distIdScope = `dist:${uid}`;
      const resolvedDistId =
        existing?.id ||
        getOrCreateStableDraftId(
          distIdScope,
          () => `dist-${uid.slice(0, 10)}-${Date.now()}`
        );
      const distRecord: Distributor = {
        id: resolvedDistId,
        ownerUid: uid,
        fullName: fullName.trim(),
        companyName: companyName.trim(),
        mobile: mobile.trim(),
        email: (email || authEmail || '').trim(),
        state: finalState,
        district: finalDistrict,
        tehsil: tehsil.trim() || undefined,
        villageLocality: villageLocality.trim() || undefined,
        town: finalTown || undefined,
        city: finalTown,
        country: country.trim() || 'India',
        officeAddress: officeAddress.trim(),
        pincode: pincode.trim(),
        gstNumber: gstNumber.trim().toUpperCase(),
        categories: normCats,
        categoryLabels: resolveCategoryLabels(normCats),
        photoUrl: photoUrl || undefined,
        lat: resolvedLat,
        lng: resolvedLng,
        locationSource: resolvedSource,
        verified: isNew ? false : existing.verified,
        kycStatus: isNew ? 'pending' : existing.kycStatus,
        active: isNew ? true : existing.active,
      };
      await onComplete(distRecord, isNew);
      clearFormDraft(distDraftKey);
      clearStableDraftId(distIdScope);
    } catch (err) {
      const firestoreCode = extractFirestoreErrorCode(err);
      const isStructuredFirestoreErr =
        Boolean(firestoreCode) ||
        (err instanceof Error && err.message.trim().startsWith('{'));
      const localDataPreserved = !existing && hasPersistedFormDraft(distDraftKey);
      setErrMsg(
        isStructuredFirestoreErr
          ? formatFirestorePermissionError(err, { localDataPreserved })
          : formatFirebaseAuthError(err)
      );
    } finally {
      distSavingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7FAFF] text-[#172B4D] flex flex-col">
      <header className="bg-gradient-to-r from-[#0D47A1] to-[#1565C0] text-white px-4 h-14 flex items-center justify-between gap-3 sticky top-0 z-30 shadow-sm">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-display font-bold text-base sm:text-lg truncate">
            {existing
              ? isHi
                ? 'वितरक प्रोफ़ाइल अपडेट करें'
                : 'Update Distributor Profile'
              : t('nav.distributorRegister')}
          </h1>
        </div>
      </header>

      <main className="max-w-2xl w-full mx-auto px-4 py-5 flex-1">
        <div className="mb-4 rounded-2xl bg-[#EAF3FF] border border-[#BFDBFE] px-4 py-3 text-xs text-[#172B4D]">
          <strong className="text-[#0D47A1]">
            {isHi ? 'जिला + श्रेणी मिलान:' : 'District + Category Matching:'}
          </strong>{' '}
          {isHi
            ? 'आपके चुने गए राज्य, जिले और आपूर्ति श्रेणियों के सत्यापित दुकानदार आपकी थोक सूची स्वतः देखेंगे और सीधे थोक ऑर्डर दे सकेंगे।'
            : 'Verified Retailers across your selected State, District, and Supply Categories will automatically see your catalog and place wholesale orders directly.'}
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="bg-white rounded-3xl border border-[#CFE2FF] shadow-sm p-5 space-y-4"
        >
          {/* Optional Photo */}
          <div className="flex flex-col items-center">
            <label className="cursor-pointer group flex flex-col items-center">
              <div className="relative w-20 h-20 rounded-full bg-[#EAF3FF] border-2 border-dashed border-[#93C5FD] flex items-center justify-center text-[#1565C0] overflow-hidden">
                {photoUrl ? (
                  <img src={photoUrl} alt={companyName} className="w-full h-full object-cover" />
                ) : (
                  <Building2 className="w-8 h-8" />
                )}
                <span className="absolute bottom-0.5 right-0.5 w-6 h-6 rounded-full bg-[#1565C0] text-white flex items-center justify-center border-2 border-white">
                  <Camera className="w-3 h-3" />
                </span>
              </div>
              <span className="text-xs font-bold text-[#0D47A1] mt-1.5">
                {t('dist.photoLabel')}
              </span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handlePhotoUpload(file);
                }}
              />
            </label>
          </div>

          {!authUid && (
            <div className="p-3.5 rounded-2xl bg-[#EAF3FF]/70 border border-[#BFDBFE] space-y-3">
              <div className="text-xs font-bold text-[#0D47A1]">
                {isHi
                  ? 'चरण १: खाता सत्यापित करें (मोबाइल ओटीपी, ईमेल/पासवर्ड या गूगल)'
                  : 'Step 1: Verify Account (Phone OTP, Email/Password or Google)'}
              </div>
              <RealPhoneOtpWidget
                phone={mobile}
                onChangePhone={setMobile}
                accentColor="blue"
                onVerified={(verifiedPhone) => setMobile(verifiedPhone)}
              />
              <EmailPasswordWidget
                defaultEmail={email}
                onSuccess={(em) => setEmail(em)}
              />
              <button
                type="button"
                onClick={async () => {
                  try {
                    const cred = await signInWithPopup(auth, googleProvider);
                    if (cred.user.email) setEmail(cred.user.email);
                    if (cred.user.displayName && !fullName) setFullName(cred.user.displayName);
                  } catch (err) {
                    setErrMsg(formatFirebaseAuthError(err));
                  }
                }}
                className="w-full min-h-[40px] rounded-xl bg-white border border-[#93C5FD] text-[#0D47A1] font-bold text-xs cursor-pointer hover:bg-[#EAF3FF]"
              >
                {t('auth.googleBtn')}
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-bold text-[#172B4D]">{t('dist.fullName')}</span>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={t('auth.fullNamePlaceholder')}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#CFE2FF] bg-[#F7FAFF] focus:bg-white text-sm font-semibold text-[#172B4D] outline-none focus:border-[#1565C0]"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-[#172B4D]">{t('dist.companyName')}</span>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder={t('dist.companyPh')}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#CFE2FF] bg-[#F7FAFF] focus:bg-white text-sm font-semibold text-[#172B4D] outline-none focus:border-[#1565C0]"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-[#172B4D]">{t('dist.mobile')}</span>
              <input
                type="tel"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder={t('auth.mobilePlaceholder')}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#CFE2FF] bg-[#F7FAFF] focus:bg-white text-sm font-semibold text-[#172B4D] outline-none focus:border-[#1565C0]"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-[#172B4D]">{t('dist.email')}</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t('auth.emailPlaceholder')}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#CFE2FF] bg-[#F7FAFF] focus:bg-white text-sm font-semibold text-[#172B4D] outline-none focus:border-[#1565C0]"
              />
            </label>
          </div>

          {/* Office Address & District Matching Fields */}
          <div className="p-3.5 rounded-2xl bg-[#F7FAFF] border border-[#CFE2FF] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#172B4D]">
                {isHi
                  ? 'कार्यालय स्थान व जिला (जिलेवार आपूर्ति के लिए) *'
                  : 'Office Location & District (for District-Wise Supply) *'}
              </span>
              <button
                type="button"
                disabled={gpsBusy}
                onClick={() => void handleDetectGps()}
                className="px-2.5 py-1.5 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
              >
                <LocateFixed className="w-3.5 h-3.5" />
                <span>{gpsBusy ? t('home.detecting') : t('home.useGps')}</span>
              </button>
            </div>

            <PanIndiaAddressSearch
              initialValue={officeAddress}
              placeholder={
                isHi
                  ? 'कार्यालय क्षेत्र, शहर, जिला या ६ अंकों का पिन कोड खोजें...'
                  : 'Search Office Area, City, District or 6-digit PIN...'
              }
              onQueryChange={(val) => setOfficeAddress(val)}
              onSelectSuggestion={handlePickSuggestion}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-bold text-[#172B4D]">
                  {t('reg.cust.villageLocalityLabel')}
                </span>
                <input
                  type="text"
                  value={villageLocality}
                  onChange={(e) => setVillageLocality(e.target.value)}
                  placeholder={isHi ? 'उदा., भिटौरा / ट्रांसपोर्ट नगर' : 'e.g. Bhitaura / Transport Nagar'}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#CFE2FF] bg-white text-sm font-semibold text-[#172B4D] outline-none focus:border-[#1565C0]"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-[#172B4D]">{t('dist.city')}</span>
                <input
                  type="text"
                  value={town}
                  onChange={(e) => {
                    setTown(e.target.value);
                    setCity(e.target.value);
                  }}
                  placeholder={isHi ? 'उदा., फ़तेहगंज वेस्ट / बरेली' : 'e.g. Fatehganj West / Bareilly'}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#CFE2FF] bg-white text-sm font-semibold text-[#172B4D] outline-none focus:border-[#1565C0]"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-[#172B4D]">{t('reg.cust.tehsil')}</span>
                <input
                  type="text"
                  value={tehsil}
                  onChange={(e) => setTehsil(e.target.value)}
                  placeholder={isHi ? 'उदा., मीरगंज / सदर' : 'e.g. Meerganj / Sadar'}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#CFE2FF] bg-white text-sm font-semibold text-[#172B4D] outline-none focus:border-[#1565C0]"
                />
              </label>
              <IndianStateDistrictSelectors
                stateValue={state}
                districtValue={district}
                onChangeState={setState}
                onChangeDistrict={setDistrict}
              />
              <label className="block">
                <span className="text-xs font-bold text-[#172B4D]">
                  {t('dist.pincode')} ({isHi ? 'वैकल्पिक' : 'Optional'}) {pinBusy ? `(${isHi ? 'खोज रहे हैं...' : 'Searching...'})` : ''}
                </span>
                <input
                  type="text"
                  maxLength={6}
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder={isHi ? 'वैकल्पिक पिन कोड' : 'Optional postal PIN'}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#CFE2FF] bg-white text-sm font-bold text-[#172B4D] tabular-nums outline-none focus:border-[#1565C0]"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-xs font-bold text-[#172B4D]">{t('reg.cust.countryLabel')} *</span>
                <input
                  type="text"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  placeholder={isHi ? 'भारत' : 'India'}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#CFE2FF] bg-white text-sm font-semibold text-[#172B4D] outline-none focus:border-[#1565C0]"
                />
              </label>
            </div>

            <label className="block">
              <span className="text-xs font-bold text-[#172B4D]">{t('dist.officeAddress')}</span>
              <input
                type="text"
                value={officeAddress}
                onChange={(e) => setOfficeAddress(e.target.value)}
                placeholder={t('dist.officeAddressPh')}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-[#CFE2FF] bg-white text-sm font-semibold text-[#172B4D] outline-none focus:border-[#1565C0]"
              />
            </label>

            <LocationPinPickerMap
              lat={lat}
              lng={lng}
              locationSource={locationSource}
              requiresPinConfirmation={needsPinConfirm}
              busyGps={gpsBusy}
              title={t('pinMap.title')}
              addressLabel={[
                officeAddress,
                formatAuthenticLocationLabel(
                  { villageLocality, town, tehsil, district, state, pincode, country },
                  { includeCountry: true, includePincode: true }
                ),
              ]
                .filter(Boolean)
                .join(' · ')}
              onRequestLiveGps={() => {
                setNeedsPinConfirm(false);
                void handleDetectGps();
              }}
              onConfirmCurrentPin={() => {
                setNeedsPinConfirm(false);
                setLocationSource('map-pin');
                setErrMsg('');
              }}
              onChangeCoordinates={(nextLat, nextLng, source) => {
                setNeedsPinConfirm(false);
                setLat(nextLat);
                setLng(nextLng);
                setLocationSource(source);
              }}
            />

            <label className="block">
              <span className="text-xs font-bold text-[#172B4D]">{t('dist.gstNumber')}</span>
              <input
                type="text"
                value={gstNumber}
                onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                placeholder="09ABCDE1234F1Z5"
                className="mt-1 w-full px-3 py-2 rounded-xl border border-[#CFE2FF] bg-white text-sm font-mono-num font-semibold text-[#172B4D] outline-none focus:border-[#1565C0]"
              />
            </label>
          </div>

          <MultiCategoryPicker selectedIds={categories} onChange={setCategories} />

          {statusMsg && (
            <div className="p-2.5 rounded-xl bg-[#EAF3FF] border border-[#BFDBFE] text-xs font-semibold text-[#0D47A1]">
              {statusMsg}
            </div>
          )}
          {errMsg && (
            <div
              role="alert"
              className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center justify-between gap-2"
            >
              <span className="break-words">{errMsg}</span>
              <button
                type="submit"
                disabled={saving}
                className="shrink-0 px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer disabled:opacity-60"
              >
                {isHi ? 'दोबारा प्रयास करें' : 'Retry'}
              </button>
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[48px] rounded-2xl bg-gradient-to-r from-[#1565C0] to-[#0D47A1] hover:from-[#0D47A1] hover:to-[#0A3882] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shadow-sm"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            <span>
              {saving
                ? t('dist.savingProfileBtn')
                : existing
                  ? t('dist.saveProfileBtn')
                  : isHi
                    ? 'वितरक पंजीकरण पूरा करें'
                    : 'Complete Distributor Registration'}
            </span>
          </button>
        </form>
      </main>
    </div>
  );
};

/* ============================================================================
 * 3. Leaflet Map View for Matching District Retailers
 * ========================================================================== */
const DistributorRetailersMap: React.FC<{
  distributor: Distributor;
  retailers: MatchedRetailerShop[];
  geoapifyConfigured?: boolean;
}> = ({ distributor, retailers, geoapifyConfigured = true }) => {
  const { language, t } = useLanguage();
  const isHi = language === 'hi';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const hasDistCenter = isValidLatLng(distributor.lat, distributor.lng);
    const firstValidShop = retailers.find((r) => isValidLatLng(r.shop.lat, r.shop.lng));
    const initialCenter: [number, number] = hasDistCenter
      ? [distributor.lat, distributor.lng]
      : firstValidShop
        ? [firstValidShop.shop.lat, firstValidShop.shop.lng]
        : [28.367, 79.4304];

    const map = L.map(el, { center: initialCenter, zoom: 11, zoomControl: true });
    const tile = geoapifyConfigured
      ? L.tileLayer(resolveApiUrl('/api/geoapify/tile/{z}/{x}/{y}.png'), {
          maxZoom: 19,
          attribution: 'Powered by Geoapify | &copy; OpenStreetMap contributors',
        })
      : L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap contributors',
        });
    tile.addTo(map);
    const grp = L.layerGroup().addTo(map);
    mapRef.current = map;
    layersRef.current = grp;

    const timer = setTimeout(() => {
      try {
        map.invalidateSize();
      } catch {
        // ignore unmount resize
      }
    }, 150);

    return () => {
      clearTimeout(timer);
      try {
        map.remove();
      } catch {
        // ignore unmount cleanup
      }
      mapRef.current = null;
      layersRef.current = null;
    };
  }, [geoapifyConfigured, distributor.lat, distributor.lng, retailers]);

  useEffect(() => {
    const map = mapRef.current;
    const grp = layersRef.current;
    if (!map || !grp) return;

    grp.clearLayers();
    const pts: L.LatLngExpression[] = [];

    if (isValidLatLng(distributor.lat, distributor.lng)) {
      const center: [number, number] = [distributor.lat, distributor.lng];
      pts.push(center);
      const distIcon = L.divIcon({
        className: 'opm-dist-pin',
        html: `<div style="padding:4px 8px;border-radius:10px;background:#0D47A1;color:#fff;border:2px solid #fff;font-size:11px;font-weight:800;white-space:nowrap;transform:translate(-50%,-50%);box-shadow:0 4px 10px rgba(13,71,161,0.35);">${escapeHtml(t('map.officeLabel'))}</div>`,
        iconSize: [10, 10],
        iconAnchor: [0, 0],
      });
      L.marker(center, { icon: distIcon })
        .bindPopup(
          `<div style="font-size:12px"><strong>${escapeHtml(distributor.companyName)}</strong><br/>${escapeHtml(distributor.district)}, ${escapeHtml(distributor.state)}</div>`
        )
        .addTo(grp);
    }

    retailers.forEach((m, idx) => {
      if (!isValidLatLng(m.shop.lat, m.shop.lng)) return;
      const pt: [number, number] = [m.shop.lat, m.shop.lng];
      pts.push(pt);
      const icon = L.divIcon({
        className: 'opm-ret-pin',
        html: `<div style="padding:3px 7px;border-radius:10px;background:#1565C0;color:#fff;border:2px solid #fff;font-size:11px;font-weight:700;white-space:nowrap;transform:translate(-50%,-50%);box-shadow:0 3px 8px rgba(21,101,192,0.3);">#${idx + 1} ${escapeHtml(m.shop.name.slice(0, 16))}</div>`,
        iconSize: [10, 10],
        iconAnchor: [0, 0],
      });
      L.marker(pt, { icon })
        .bindPopup(
          `<div style="font-size:12px;line-height:1.4"><strong>${escapeHtml(m.shop.name)}</strong><br/>${escapeHtml(m.categoryLabel)}<br/>${escapeHtml(m.shop.address)}<br/>${escapeHtml(isHi ? 'जिला' : 'District')}: ${escapeHtml(m.resolvedDistrict)}</div>`
        )
        .addTo(grp);
    });

    try {
      if (pts.length > 1) {
        map.fitBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 13 });
      } else if (pts.length === 1) {
        map.setView(pts[0], 12);
      }
    } catch {
      // ignore transient bounds errors
    }
  }, [distributor, retailers, isHi, t]);

  return (
    <div className="rounded-2xl overflow-hidden border border-[#CFE2FF] bg-[#EAF3FF]">
      <div ref={containerRef} className="w-full h-72 sm:h-80 z-0" />
    </div>
  );
};

/* ============================================================================
 * 4. Distributor Dashboard (Smart Category-Based District Shop Discovery)
 * ========================================================================== */
interface DistributorDashboardViewProps {
  distributor: Distributor | null;
  matchingRetailers: MatchedRetailerShop[];
  diagnosticShops?: Shop[];
  districtSyncError?: string;
  allDistrictRetailers?: MatchedRetailerShop[];
  nearbyMatchingRetailers?: MatchedRetailerShop[];
  products: DistributorProduct[];
  orders: WholesaleOrder[];
  geoapifyConfigured?: boolean;
  hasMoreRetailersInDb?: boolean;
  loadingMoreRetailers?: boolean;
  onLoadMoreRetailersFromDb?: () => Promise<void> | void;
  onChangeLocation?: (patch: {
    state: string;
    district: string;
    officeAddress: string;
    pincode?: string;
  }) => Promise<void>;
  onChangeDistrict?: (nextDistrict: string, nextState?: string) => Promise<void>;
  onChangeCategories?: (nextCategories: string[]) => Promise<void>;
  onNavigate: (
    screen:
      | 'distributor-register'
      | 'distributor-catalog'
      | 'distributor-orders'
      | 'distributor-profile'
  ) => void;
}

const RETAILERS_PER_PAGE = 12;

export const DistributorDashboardView: React.FC<DistributorDashboardViewProps> = ({
  distributor,
  matchingRetailers = [],
  diagnosticShops = [],
  districtSyncError,
  products = [],
  orders = [],
  geoapifyConfigured = true,
  hasMoreRetailersInDb = false,
  loadingMoreRetailers = false,
  onLoadMoreRetailersFromDb,
  onChangeLocation,
  onChangeDistrict,
  onChangeCategories,
  onNavigate,
}) => {
  const { language, t } = useLanguage();
  const isHi = language === 'hi';
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [selectedSubcategoryId, setSelectedSubcategoryId] = useState<string>('all');
  const [searchText, setSearchText] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [showDiagnosticsDetails, setShowDiagnosticsDetails] = useState(false);
  const [editingDistrict, setEditingDistrict] = useState(false);
  const [stateDraft, setStateDraft] = useState(distributor?.state || '');
  const [districtDraft, setDistrictDraft] = useState(distributor?.district || '');
  const [addressDraft, setAddressDraft] = useState(distributor?.officeAddress || '');
  const [pincodeDraft, setPincodeDraft] = useState(distributor?.pincode || '');
  const [savingDistrict, setSavingDistrict] = useState(false);
  const [districtErr, setDistrictErr] = useState('');
  const [editingCategories, setEditingCategories] = useState(false);
  const [categoriesDraft, setCategoriesDraft] = useState<string[]>(distributor?.categories || []);
  const [savingCategories, setSavingCategories] = useState(false);
  const [categoriesErr, setCategoriesErr] = useState('');

  const permittedCategoryIds = useMemo(() => {
    const raw = normalizeCategoryIds(distributor?.categories || []);
    const nonOther = raw.filter((id) => id !== 'other');
    return nonOther.length > 0 ? nonOther : raw;
  }, [distributor?.categories]);

  useEffect(() => {
    setStateDraft(distributor?.state || '');
    setDistrictDraft(distributor?.district || '');
    setAddressDraft(distributor?.officeAddress || '');
    setPincodeDraft(distributor?.pincode || '');
    setSelectedSubcategoryId('all');
    setCurrentPage(1);
  }, [distributor?.state, distributor?.district, distributor?.officeAddress, distributor?.pincode]);

  useEffect(() => {
    setCategoriesDraft(distributor?.categories || []);
    setSelectedCategoryId((prev) => {
      if (prev === 'all') return 'all';
      return permittedCategoryIds.includes(prev) ? prev : 'all';
    });
    setSelectedSubcategoryId('all');
    setCurrentPage(1);
  }, [distributor?.categories, permittedCategoryIds]);

  const effectiveSelectedCategoryId = useMemo(() => {
    if (permittedCategoryIds.length === 1) {
      return permittedCategoryIds[0];
    }
    if (selectedCategoryId !== 'all' && permittedCategoryIds.includes(selectedCategoryId)) {
      return selectedCategoryId;
    }
    return 'all';
  }, [permittedCategoryIds, selectedCategoryId]);

  const getSubcategoryLabel = (sub: CategorySubcategoryDefinition): string => {
    if (isHi) return sub.nameHi;
    if (language !== 'en') {
      return (
        getLocalizedValueFromBundle(language, 'categories', sub.nameEn) ||
        getLocalizedValueFromBundle(language, 'phrases', sub.nameEn) ||
        sub.nameEn
      );
    }
    return sub.nameEn;
  };

  // Strictly scoped to the distributor's permitted business category(ies) in the selected district
  const categoryScopedRetailers = useMemo(() => {
    if (effectiveSelectedCategoryId === 'all') {
      return matchingRetailers;
    }
    return matchingRetailers.filter(
      (item) =>
        item.categoryId === effectiveSelectedCategoryId ||
        (item.matchedCategoryIds || []).includes(effectiveSelectedCategoryId)
    );
  }, [matchingRetailers, effectiveSelectedCategoryId]);

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of matchingRetailers) {
      const matchedIds =
        r.matchedCategoryIds && r.matchedCategoryIds.length > 0
          ? r.matchedCategoryIds
          : [r.categoryId];
      for (const id of matchedIds) {
        if (permittedCategoryIds.includes(id)) {
          map.set(id, (map.get(id) || 0) + 1);
        }
      }
    }
    return map;
  }, [matchingRetailers, permittedCategoryIds]);

  // Related subcategories for the currently selected permitted category (or all permitted categories)
  const availableSubcategories = useMemo(() => {
    const targetCatIds =
      effectiveSelectedCategoryId !== 'all'
        ? [effectiveSelectedCategoryId]
        : permittedCategoryIds;
    const seen = new Set<string>();
    const list: CategorySubcategoryDefinition[] = [];
    for (const catId of targetCatIds) {
      for (const sub of getCategorySubcategories(catId)) {
        if (!seen.has(sub.id)) {
          seen.add(sub.id);
          list.push(sub);
        }
      }
    }
    return list;
  }, [effectiveSelectedCategoryId, permittedCategoryIds]);

  const subcategoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of categoryScopedRetailers) {
      for (const sub of item.matchedSubcategories || []) {
        map.set(sub.id, (map.get(sub.id) || 0) + 1);
      }
    }
    return map;
  }, [categoryScopedRetailers]);

  const filteredRetailers = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const qNormDist = q ? normalizeDistrictName(q) : '';
    return categoryScopedRetailers.filter((item) => {
      if (selectedSubcategoryId !== 'all') {
        const hasSub = (item.matchedSubcategories || []).some(
          (s) => s.id === selectedSubcategoryId
        );
        if (!hasSub) return false;
      }
      if (!q) return true;
      const catDef = findCategoryDefinition(item.categoryId);
      const keywordHit = catDef
        ? catDef.keywords.some((kw) => kw.toLowerCase().includes(q))
        : false;
      const subHit = (item.matchedSubcategories || []).some(
        (sub) =>
          sub.nameEn.toLowerCase().includes(q) ||
          sub.nameHi.toLowerCase().includes(q) ||
          sub.keywords.some((kw) => kw.toLowerCase().includes(q))
      );
      return (
        keywordHit ||
        subHit ||
        item.shop.name.toLowerCase().includes(q) ||
        item.shop.ownerName.toLowerCase().includes(q) ||
        item.shop.address.toLowerCase().includes(q) ||
        item.shop.city.toLowerCase().includes(q) ||
        (item.shop.pincode || '').toLowerCase().includes(q) ||
        (item.shop.contact || '').toLowerCase().includes(q) ||
        (item.shop.shopType || '').toLowerCase().includes(q) ||
        (item.shop.gstNumber || '').toLowerCase().includes(q) ||
        item.resolvedDistrict.toLowerCase().includes(q) ||
        (qNormDist ? normalizeDistrictName(item.resolvedDistrict) === qNormDist : false) ||
        item.resolvedState.toLowerCase().includes(q) ||
        item.categoryLabel.toLowerCase().includes(q)
      );
    });
  }, [categoryScopedRetailers, selectedSubcategoryId, searchText]);

  const approvedFilteredRetailers = useMemo(
    () => filteredRetailers.filter((item) => isApprovedActiveRetailer(item.shop)),
    [filteredRetailers]
  );

  const discoveryDiagnostic = useMemo(() => {
    if (!distributor || !isApprovedActiveDistributor(distributor)) {
      return null;
    }
    return diagnoseDistributorRetailerExclusions({
      distributor,
      shops: diagnosticShops,
      selectedCategoryId: effectiveSelectedCategoryId,
      subcategoryFilterId: selectedSubcategoryId,
      searchText,
    });
  }, [
    distributor,
    diagnosticShops,
    effectiveSelectedCategoryId,
    selectedSubcategoryId,
    searchText,
  ]);

  const totalPages = Math.max(1, Math.ceil(approvedFilteredRetailers.length / RETAILERS_PER_PAGE));
  const safeCurrentPage = Math.min(currentPage, totalPages);

  useEffect(() => {
    setCurrentPage(1);
  }, [effectiveSelectedCategoryId, selectedSubcategoryId, searchText]);

  const paginatedRetailers = useMemo(() => {
    const startIdx = (safeCurrentPage - 1) * RETAILERS_PER_PAGE;
    return approvedFilteredRetailers.slice(startIdx, startIdx + RETAILERS_PER_PAGE);
  }, [approvedFilteredRetailers, safeCurrentPage]);

  const canEditLocation = Boolean(onChangeLocation || onChangeDistrict);

  const handleSaveQuickDistrict = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const nextState = stateDraft.trim() || inferStateForDistrict(districtDraft.trim());
    const nextDist = districtDraft.trim();
    const nextAddress = addressDraft.trim();
    const nextPin = pincodeDraft.replace(/\D/g, '').slice(0, 6);

    if (nextState.length < 2) {
      setDistrictErr(isHi ? 'कृपया अपना राज्य चुनें।' : 'Please select your State.');
      return;
    }
    if (nextDist.length < 2) {
      setDistrictErr(
        isHi ? 'कृपया मान्य जिला चुनें या दर्ज करें।' : 'Please select or enter a valid district.'
      );
      return;
    }
    if (nextAddress.length < 3) {
      setDistrictErr(
        isHi
          ? 'कृपया कम से कम 3 अक्षरों का पूरा व्यापार पता दर्ज करें।'
          : 'Please enter your complete business address (at least 3 characters).'
      );
      return;
    }
    if (!onChangeLocation && !onChangeDistrict) {
      onNavigate('distributor-profile');
      return;
    }
    setDistrictErr('');
    setSavingDistrict(true);
    try {
      if (onChangeLocation) {
        await onChangeLocation({
          state: nextState,
          district: nextDist,
          officeAddress: nextAddress,
          pincode: nextPin || distributor?.pincode,
        });
      } else if (onChangeDistrict) {
        await onChangeDistrict(nextDist, nextState || undefined);
      }
      setEditingDistrict(false);
    } catch (err) {
      setDistrictErr(
        formatFirestorePermissionError(err) ||
          (isHi ? 'जिला और पता अपडेट नहीं हो सका।' : 'Unable to update location and address.')
      );
    } finally {
      setSavingDistrict(false);
    }
  };

  const handleSaveQuickCategories = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const normCats = normalizeCategoryIds(categoriesDraft);
    if (normCats.length === 0) {
      setCategoriesErr(
        isHi
          ? 'कृपया कम से कम १ व्यापार श्रेणी चुनें।'
          : 'Please select at least 1 business category.'
      );
      return;
    }
    if (!onChangeCategories) {
      onNavigate('distributor-profile');
      return;
    }
    setCategoriesErr('');
    setSavingCategories(true);
    try {
      await onChangeCategories(normCats);
      setSelectedCategoryId('all');
      setSelectedSubcategoryId('all');
      setEditingCategories(false);
    } catch (err) {
      setCategoriesErr(
        formatFirestorePermissionError(err) ||
          (isHi ? 'व्यापार श्रेणी अपडेट नहीं हो सकी।' : 'Unable to update business categories.')
      );
    } finally {
      setSavingCategories(false);
    }
  };

  if (!distributor) {
    return (
      <div className="max-w-md mx-auto bg-white rounded-3xl border border-[#CFE2FF] p-7 text-center space-y-3 shadow-sm">
        <Building2 className="w-10 h-10 text-[#1565C0] mx-auto" />
        <h2 className="font-display font-bold text-lg text-[#172B4D]">
          {isHi ? 'पहले वितरक प्रोफ़ाइल पूरी करें' : 'Complete Distributor Profile First'}
        </h2>
        <p className="text-xs text-slate-600">
          {isHi
            ? 'अपने जिले के दुकानदारों से जुड़ने के लिए अपना राज्य, जिला और आपूर्ति श्रेणियाँ चुनें।'
            : 'Select your State, District, and Supply Categories to connect with retailers across your district.'}
        </p>
        <button
          type="button"
          onClick={() => onNavigate('distributor-register')}
          className="px-5 py-2.5 rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold cursor-pointer"
        >
          {isHi ? 'वितरक पंजीकरण खोलें' : 'Open Distributor Registration'}
        </button>
      </div>
    );
  }

  const newOrdersCount = orders.filter((o) => o.status === 'New Order').length;
  const activeOrdersCount = orders.filter((o) =>
    ['Accepted', 'Processing', 'Dispatched'].includes(o.status)
  ).length;

  const activeCategoryNames = permittedCategoryIds
    .map((catId) => {
      const def = SHOP_CATEGORIES.find((c) => c.id === catId);
      return def ? getLocalizedCategoryLabel(def, language).primary : catId;
    })
    .filter(Boolean)
    .join(', ');

  return (
    <div className="space-y-5 text-[#172B4D]">
      {/* Header Banner */}
      <section className="rounded-3xl bg-gradient-to-br from-[#0D47A1] via-[#1565C0] to-[#1E88E5] text-white p-5 sm:p-6 shadow-md space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold bg-white/15 px-2.5 py-1 rounded-lg">
                <MapPin className="w-3.5 h-3.5 text-[#EAF3FF]" />
                <span>
                  {isHi ? 'जिला क्षेत्र:' : 'District Zone:'} {distributor.district}, {distributor.state}
                </span>
              </div>
              <div className="inline-flex items-center gap-1 text-[11px] font-bold bg-emerald-400/20 border border-emerald-300/40 text-emerald-50 px-2.5 py-1 rounded-lg">
                <span>
                  {isHi
                    ? 'पूरा जिला · कोई दूरी सीमा नहीं'
                    : 'Entire District · No Distance Limit'}
                </span>
              </div>
              {canEditLocation && (
                <button
                  type="button"
                  onClick={() => {
                    setStateDraft(distributor.state || '');
                    setDistrictDraft(distributor.district || '');
                    setAddressDraft(distributor.officeAddress || '');
                    setPincodeDraft(distributor.pincode || '');
                    setDistrictErr('');
                    setEditingDistrict((prev) => !prev);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold bg-white/20 hover:bg-white/30 px-2.5 py-1 rounded-lg cursor-pointer transition-colors"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>{isHi ? 'स्थान / पता बदलें' : 'Edit State, District & Address'}</span>
                </button>
              )}
            </div>
            <h2 className="font-display font-extrabold text-xl sm:text-2xl">
              {distributor.companyName}
            </h2>
            <p className="text-xs text-[#EAF3FF]">
              {distributor.fullName} · {distributor.officeAddress} ({distributor.pincode})
            </p>
            {activeCategoryNames && (
              <div className="inline-flex flex-wrap items-center gap-1.5 text-[11px] font-semibold bg-white/15 px-2.5 py-1 rounded-lg text-[#EAF3FF]">
                <Package className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isHi ? 'व्यापार श्रेणी:' : 'Business Category:'}{' '}
                  <strong className="text-white">{activeCategoryNames}</strong>
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate('distributor-catalog')}
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#EAF3FF] text-[#0D47A1] font-bold text-xs cursor-pointer shadow-sm transition-colors"
            >
              {t('dist.addWholesaleBtn')}
            </button>
            <button
              type="button"
              onClick={() => {
                if (onChangeCategories) {
                  setCategoriesDraft(distributor.categories || []);
                  setCategoriesErr('');
                  setEditingCategories((prev) => !prev);
                } else {
                  onNavigate('distributor-profile');
                }
              }}
              className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-xs cursor-pointer transition-colors"
            >
              {isHi ? 'व्यापार श्रेणी बदलें' : 'Switch Business Category'}
            </button>
          </div>
        </div>

        {editingDistrict && canEditLocation && (
          <form
            onSubmit={(e) => void handleSaveQuickDistrict(e)}
            className="rounded-2xl bg-white text-[#172B4D] p-4 shadow-sm space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="font-display font-bold text-sm text-[#0D47A1]">
                  {isHi
                    ? 'अपना राज्य, जिला और पूरा व्यापार पता अपडेट करें'
                    : 'Update Your State, District & Business Address'}
                </h4>
                <p className="text-[11px] text-slate-600">
                  {isHi
                    ? 'सहेजने के बाद चुने गए पूरे जिले में आपकी श्रेणी के सभी स्वीकृत दुकानदार स्वतः दिखेंगे।'
                    : 'After saving, all approved and active retailers matching your State, District, and Category appear automatically.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingDistrict(false);
                  setDistrictErr('');
                }}
                className="p-1.5 rounded-lg hover:bg-[#EAF3FF] text-[#172B4D] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <IndianStateDistrictSelectors
                compact
                stateValue={stateDraft}
                districtValue={districtDraft}
                onChangeState={setStateDraft}
                onChangeDistrict={setDistrictDraft}
              />
              <label className="block sm:col-span-2">
                <span className="text-[11px] font-bold text-[#0D47A1]">
                  {isHi ? 'पूरा व्यापार पता *' : 'Complete Business Address *'}
                </span>
                <input
                  type="text"
                  value={addressDraft}
                  onChange={(e) => setAddressDraft(e.target.value)}
                  placeholder={
                    isHi
                      ? 'उदा., मेन मार्केट, फतेहगंज वेस्ट, बरेली'
                      : 'e.g. Main Market, Fatehganj West, Bareilly'
                  }
                  className="mt-0.5 w-full px-3 py-2 rounded-xl border border-[#93C5FD] bg-[#F7FAFF] focus:bg-white text-xs font-bold text-[#172B4D] outline-none focus:border-[#1565C0]"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-bold text-slate-600">
                  {t('dist.pincode')}
                </span>
                <input
                  type="text"
                  maxLength={6}
                  value={pincodeDraft}
                  onChange={(e) => setPincodeDraft(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="243001"
                  className="mt-0.5 w-full px-3 py-2 rounded-xl border border-[#CFE2FF] bg-[#F7FAFF] focus:bg-white text-xs font-bold text-[#172B4D] tabular-nums outline-none focus:border-[#1565C0]"
                />
              </label>
            </div>

            {districtErr && (
              <p className="text-xs font-semibold text-rose-700">{districtErr}</p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={savingDistrict}
                onClick={() => {
                  setEditingDistrict(false);
                  setDistrictErr('');
                }}
                className="px-3 py-2 rounded-xl border border-[#CFE2FF] text-xs font-bold text-[#172B4D] hover:bg-[#F7FAFF] cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={savingDistrict}
                className="px-4 py-2 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {savingDistrict && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isHi ? 'स्थान और दुकानदार अपडेट करें' : 'Save & Discover Retailers'}</span>
              </button>
            </div>
          </form>
        )}

        {editingCategories && onChangeCategories && (
          <form
            onSubmit={(e) => void handleSaveQuickCategories(e)}
            className="rounded-2xl bg-white text-[#172B4D] p-4 shadow-sm space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="font-display font-bold text-sm text-[#0D47A1]">
                  {isHi
                    ? 'अपनी व्यापार श्रेणियाँ चुनें या बदलें'
                    : 'Select or Switch Your Business Categories'}
                </h4>
                <p className="text-[11px] text-slate-600">
                  {isHi
                    ? 'चुनी गई श्रेणियों और उनकी संबंधित उपश्रेणियों के अनुसार पूरे जिले की स्वीकृत दुकानें स्वतः दिखेंगी।'
                    : 'Approved retailer shops matching your selected categories and related subcategories will sync automatically across the district.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingCategories(false);
                  setCategoriesErr('');
                }}
                className="p-1.5 rounded-lg hover:bg-[#EAF3FF] text-[#172B4D] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <MultiCategoryPicker selectedIds={categoriesDraft} onChange={setCategoriesDraft} />
            {categoriesErr && (
              <p className="text-xs font-semibold text-rose-700">{categoriesErr}</p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={savingCategories}
                onClick={() => {
                  setEditingCategories(false);
                  setCategoriesErr('');
                }}
                className="px-3 py-2 rounded-xl border border-[#CFE2FF] text-xs font-bold text-[#172B4D] hover:bg-[#F7FAFF] cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={savingCategories}
                className="px-4 py-2 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {savingCategories && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isHi ? 'श्रेणियाँ लागू करें' : 'Apply Categories'}</span>
              </button>
            </div>
          </form>
        )}

        {!distributor.verified && (
          <div className="rounded-2xl bg-amber-400/20 border border-amber-300/40 px-3.5 py-2.5 text-xs text-amber-100 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0" />
            <span>
              {distributor.kycStatus === 'rejected'
                ? t('dist.rejectedKycBanner')
                : t('dist.pendingKycBanner')}
            </span>
          </div>
        )}
      </section>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-[#CFE2FF] p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-600">
            {isHi ? 'संबंधित श्रेणी दुकानें' : 'Matching Category Shops'}
          </div>
          <div className="font-display font-extrabold text-2xl text-[#1565C0] mt-1 tabular-nums">
            {matchingRetailers.length}
          </div>
          <div className="text-[11px] text-slate-500">
            {isHi ? `पूरा ${distributor.district} जिला` : `Entire ${distributor.district} district`}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#CFE2FF] p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-600">
            {isHi ? 'थोक सूची उत्पाद' : 'Wholesale Catalog Items'}
          </div>
          <div className="font-display font-extrabold text-2xl text-[#172B4D] mt-1 tabular-nums">
            {products.length}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('distributor-catalog')}
            className="text-[11px] font-bold text-[#1565C0] hover:text-[#0D47A1] hover:underline cursor-pointer mt-0.5"
          >
            {isHi ? 'सूची संभालें →' : 'Manage Catalog →'}
          </button>
        </div>
        <div className="bg-white rounded-2xl border border-[#CFE2FF] p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-600">
            {isHi ? 'नए थोक ऑर्डर' : 'New Wholesale Orders'}
          </div>
          <div className="font-display font-extrabold text-2xl text-amber-600 mt-1 tabular-nums">
            {newOrdersCount}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('distributor-orders')}
            className="text-[11px] font-bold text-[#1565C0] hover:text-[#0D47A1] hover:underline cursor-pointer mt-0.5"
          >
            {isHi ? 'ऑर्डर देखें →' : 'Review Orders →'}
          </button>
        </div>
        <div className="bg-white rounded-2xl border border-[#CFE2FF] p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-600">
            {isHi ? 'सक्रिय / प्रगति में' : 'Active / In-Progress'}
          </div>
          <div className="font-display font-extrabold text-2xl text-[#0D47A1] mt-1 tabular-nums">
            {activeOrdersCount}
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums">
            {isHi ? `कुल ऑर्डर: ${orders.length}` : `Total Orders: ${orders.length}`}
          </div>
        </div>
      </div>

      {/* Smart Category-Based District Retailer Discovery (Permission-Gated) */}
      <section className="bg-white rounded-3xl border border-[#CFE2FF] p-4 sm:p-5 shadow-sm space-y-3.5">
        {!isApprovedActiveDistributor(distributor) ? (
          <div className="rounded-2xl bg-amber-50 border border-amber-200 p-6 text-center space-y-2">
            <ShieldCheck className="w-8 h-8 text-amber-600 mx-auto" />
            <h3 className="font-display font-bold text-base text-[#172B4D]">
              {isHi
                ? 'वितरक स्वीकृति के बाद दुकानदार सूची खुलेगी'
                : 'Retailer Directory Restricted Until Distributor Approval'}
            </h3>
            <p className="text-xs text-slate-700 max-w-lg mx-auto leading-relaxed">
              {isHi ? (
                <>
                  आपके वितरक खाते की वर्तमान स्थिति:{' '}
                  <strong>
                    {distributor.kycStatus === 'rejected'
                      ? translateKycStatus('rejected', language)
                      : distributor.accountStatus === 'suspended' || distributor.accountStatus === 'deactivated'
                        ? translateAccountStatus(distributor.accountStatus, language)
                        : translateKycStatus('pending', language)}
                  </strong>
                  । {distributor.district} के स्वीकृत दुकानदारों के नाम, फ़ोटो और संपर्क विवरण प्रशासक सत्यापन के बाद दिखाई देंगे।
                </>
              ) : (
                <>
                  Your distributor account is currently{' '}
                  <strong>
                    {distributor.kycStatus === 'rejected'
                      ? 'Rejected'
                      : distributor.accountStatus === 'suspended' || distributor.accountStatus === 'deactivated'
                        ? distributor.accountStatus
                        : 'Pending Admin Verification'}
                  </strong>
                  . Approved retailer shop names, shop photos, and business contacts in {distributor.district} become visible only after Admin verification.
                </>
              )}
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-bold text-base text-[#172B4D]">
                  {isHi
                    ? `${distributor.district} की स्मार्ट श्रेणी दुकानें (${filteredRetailers.length})`
                    : `Smart Category Shops in ${distributor.district} (${filteredRetailers.length})`}
                </h3>
                <p className="text-xs text-slate-600">
                  {isHi
                    ? `पूरे ${distributor.district} जिले में केवल आपकी व्यापार श्रेणी व संबंधित उपश्रेणियों की स्वीकृत और सक्रिय रिटेलर दुकानें (नई एडमिन-स्वीकृत दुकानें स्वतः जुड़ती हैं)`
                    : `Approved & active retailer shops across entire ${distributor.district} matching your business category and related subcategories (newly admin-approved shops appear automatically)`}
                </p>
              </div>

              <div className="flex items-center gap-1.5 bg-[#EAF3FF] p-1 rounded-xl w-fit shrink-0">
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                    viewMode === 'list' ? 'bg-white text-[#0D47A1] shadow-xs' : 'text-[#172B4D]/75'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span>{isHi ? 'सूची दृश्य' : 'List View'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('map')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                    viewMode === 'map' ? 'bg-white text-[#0D47A1] shadow-xs' : 'text-[#172B4D]/75'
                  }`}
                >
                  <MapIcon className="w-3.5 h-3.5" />
                  <span>{isHi ? 'मानचित्र दृश्य' : 'Map View'}</span>
                </button>
              </div>
            </div>

            {/* Permitted Business Categories Selector (No unrelated categories) */}
            <div className="rounded-2xl bg-[#F7FAFF] border border-[#CFE2FF] p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[#0D47A1]">
                  {isHi
                    ? 'आपकी अनुमत व्यापार श्रेणियाँ (केवल संबंधित दुकानें):'
                    : 'Your Permitted Business Categories (Matching Shops Only):'}
                </span>
                {onChangeCategories && (
                  <button
                    type="button"
                    onClick={() => {
                      setCategoriesDraft(distributor.categories || []);
                      setCategoriesErr('');
                      setEditingCategories((prev) => !prev);
                    }}
                    className="text-[11px] font-bold text-[#1565C0] hover:text-[#0D47A1] hover:underline cursor-pointer inline-flex items-center gap-1"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>{isHi ? 'दूसरी श्रेणी चुनें' : 'Select Another Category'}</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {permittedCategoryIds.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategoryId('all');
                      setSelectedSubcategoryId('all');
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                      effectiveSelectedCategoryId === 'all'
                        ? 'bg-[#1565C0] text-white'
                        : 'bg-white text-[#172B4D] border border-[#CFE2FF] hover:bg-[#EAF3FF]'
                    }`}
                  >
                    {isHi
                      ? `मेरी सभी श्रेणियाँ (${matchingRetailers.length})`
                      : `All My Categories (${matchingRetailers.length})`}
                  </button>
                )}

                {permittedCategoryIds.map((catId) => {
                  const def = SHOP_CATEGORIES.find((c) => c.id === catId);
                  const cnt = categoryCounts.get(catId) || 0;
                  const catName = def ? getLocalizedCategoryLabel(def, language).primary : catId;
                  const isActive = effectiveSelectedCategoryId === catId;
                  return (
                    <button
                      key={catId}
                      type="button"
                      onClick={() => {
                        setSelectedCategoryId(catId);
                        setSelectedSubcategoryId('all');
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1 transition-colors ${
                        isActive
                          ? 'bg-[#1565C0] text-white shadow-xs'
                          : 'bg-white text-[#0D47A1] border border-[#BFDBFE] hover:bg-[#EAF3FF]'
                      }`}
                    >
                      <span>{def?.emoji || '🏪'}</span>
                      <span>{catName}</span>
                      <span className="tabular-nums">({cnt})</span>
                    </button>
                  );
                })}
              </div>

              {/* Related Subcategories Row (e.g., Cement, Steel/Sariya, Bricks, Sand, Gravel/Aggregate) */}
              {availableSubcategories.length > 0 && (
                <div className="pt-2 border-t border-[#DCEBFF] space-y-1.5">
                  <span className="block text-[11px] font-bold text-slate-600">
                    {isHi ? 'संबंधित उपश्रेणियाँ:' : 'Related Subcategories:'}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedSubcategoryId('all')}
                      className={`px-2.5 py-1 rounded-xl text-[11px] font-bold cursor-pointer transition-colors ${
                        selectedSubcategoryId === 'all'
                          ? 'bg-[#0D47A1] text-white'
                          : 'bg-white text-[#172B4D] border border-[#CFE2FF] hover:bg-[#EAF3FF]'
                      }`}
                    >
                      {isHi
                        ? `सभी संबंधित (${categoryScopedRetailers.length})`
                        : `All Related (${categoryScopedRetailers.length})`}
                    </button>
                    {availableSubcategories.map((sub) => {
                      const subCnt = subcategoryCounts.get(sub.id) || 0;
                      const isSubActive = selectedSubcategoryId === sub.id;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => setSelectedSubcategoryId(sub.id)}
                          className={`px-2.5 py-1 rounded-xl text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 transition-colors ${
                            isSubActive
                              ? 'bg-[#0D47A1] text-white'
                              : 'bg-white text-[#172B4D] border border-[#CFE2FF] hover:bg-[#EAF3FF]'
                          }`}
                        >
                          <span>{sub.emoji}</span>
                          <span>{getSubcategoryLabel(sub)}</span>
                          <span className="tabular-nums">({subCnt})</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-[#1565C0] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder={
                  isHi
                    ? 'दुकान का नाम, सीमेंट/सरिया/ईंट/बालू/बजरी, मालिक, शहर या पिन कोड खोजें...'
                    : 'Search Shop Name, Cement/Steel/Bricks/Sand/Gravel, Owner, City or PIN...'
                }
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#CFE2FF] bg-[#F7FAFF] text-xs font-semibold text-[#172B4D] outline-none focus:border-[#1565C0] focus:bg-white"
              />
            </div>

            {districtSyncError && (
              <div className="rounded-2xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-bold">
                    {isHi
                      ? 'फ़ायरबेस रिटेलर डेटा सिंक त्रुटि'
                      : 'Firebase Retailer Sync Warning'}
                  </div>
                  <div className="text-[11px] text-rose-800 break-words">{districtSyncError}</div>
                </div>
              </div>
            )}

            {approvedFilteredRetailers.length > 0 &&
              discoveryDiagnostic &&
              discoveryDiagnostic.targetDistrictExcluded.length > 0 && (
                <div className="rounded-2xl bg-[#F7FAFF] border border-[#CFE2FF] px-3.5 py-2.5 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 text-[#0D47A1] font-bold">
                      <Info className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {isHi
                          ? `${distributor.district} की ${discoveryDiagnostic.targetDistrictExcluded.length} अन्य दुकान(ें) श्रेणी/स्थिति कारणों से बाहर रखी गई हैं`
                          : `${discoveryDiagnostic.targetDistrictExcluded.length} other shop(s) in ${distributor.district} excluded by category/status rules`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowDiagnosticsDetails((prev) => !prev)}
                      className="text-[11px] font-bold text-[#1565C0] hover:underline cursor-pointer"
                    >
                      {showDiagnosticsDetails
                        ? isHi
                          ? 'विवरण छिपाएं'
                          : 'Hide Diagnostic'
                        : isHi
                          ? 'कारण देखें'
                          : 'View Exact Reasons'}
                    </button>
                  </div>
                  {showDiagnosticsDetails && (
                    <div className="space-y-1.5 pt-1 border-t border-[#DCEBFF]">
                      {discoveryDiagnostic.targetDistrictExcluded.slice(0, 6).map((item) => (
                        <div
                          key={item.shopId}
                          className="rounded-xl bg-white border border-[#DCEBFF] px-3 py-2 text-[11px] space-y-0.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1 font-bold text-[#172B4D]">
                            <span>{item.shopName}</span>
                            <span className="text-[#1565C0]">
                              {item.rawShopType} → {item.resolvedCategoryId}
                            </span>
                          </div>
                          <div className="text-slate-600">
                            {isHi ? item.reasonSummaryHi : item.reasonSummaryEn}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

            {approvedFilteredRetailers.length === 0 ? (
              <div className="rounded-2xl bg-[#F7FAFF] border border-[#CFE2FF] p-5 sm:p-6 space-y-3.5">
                <div className="text-center space-y-1.5">
                  <Store className="w-8 h-8 text-[#93C5FD] mx-auto" />
                  <p className="text-sm font-bold text-[#172B4D]">
                    {isHi
                      ? `${distributor.district} में आपकी श्रेणी से जुड़ी कोई स्वीकृत दुकान नहीं मिली`
                      : `No approved shops matching your category found in ${distributor.district}`}
                  </p>
                  <p className="text-xs text-slate-700 max-w-xl mx-auto font-medium">
                    {discoveryDiagnostic
                      ? isHi
                        ? discoveryDiagnostic.primaryExplanationHi
                        : discoveryDiagnostic.primaryExplanationEn
                      : selectedSubcategoryId !== 'all'
                        ? isHi
                          ? 'इस उपश्रेणी की कोई दुकान नहीं मिली। "सभी संबंधित" पर क्लिक करें या दूसरी व्यापार श्रेणी चुनें।'
                          : 'No shops matched this subcategory filter. Click "All Related" or switch category above.'
                        : isHi
                          ? 'अन्य असंबंधित श्रेणियों की दुकानें छिपाई गई हैं। जब एडमिन इस जिले व श्रेणी की कोई नई दुकान स्वीकृत करेंगे, वह यहाँ स्वतः दिखाई देगी।'
                          : 'Unrelated category shops are hidden. Newly admin-approved shops in this district and category will appear here automatically.'}
                  </p>
                </div>

                {/* Live Discovery Diagnostic Panel */}
                {discoveryDiagnostic && (
                  <div className="rounded-2xl bg-white border border-[#CFE2FF] p-3.5 sm:p-4 text-left space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0D47A1]">
                        <Info className="w-4 h-4 shrink-0" />
                        <span>
                          {isHi
                            ? 'खोज निदान विवरण (Firebase डेटा जाँच)'
                            : 'Discovery Diagnostic (Live Firebase Inspection)'}
                        </span>
                      </div>
                      <span className="text-[11px] font-bold text-slate-600 tabular-nums">
                        {isHi
                          ? `कुल लोड की गई दुकानें: ${discoveryDiagnostic.totalLoadedShops}`
                          : `Loaded from Firebase: ${discoveryDiagnostic.totalLoadedShops} verified shop(s)`}
                      </span>
                    </div>

                    <div className="rounded-xl bg-[#F7FAFF] border border-[#DCEBFF] px-3 py-2 text-[11px] text-[#172B4D] space-y-1">
                      <div>
                        <span className="font-bold text-[#0D47A1]">
                          {isHi ? 'आपकी सहेजी गई शर्तें:' : 'Your Saved Filter:'}
                        </span>{' '}
                        {isHi ? 'राज्य' : 'State'} ={' '}
                        <strong>{discoveryDiagnostic.distributorState || '(empty)'}</strong> ·{' '}
                        {isHi ? 'जिला' : 'District'} ={' '}
                        <strong>{discoveryDiagnostic.distributorDistrict || '(empty)'}</strong> ·{' '}
                        {isHi ? 'श्रेणी IDs' : 'Category IDs'} ={' '}
                        <strong>
                          {discoveryDiagnostic.permittedCategoryIds.join(', ') || '(none)'}
                        </strong>
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-slate-600">
                        {discoveryDiagnostic.countsByReason.category_mismatch > 0 && (
                          <span>
                            {isHi ? 'श्रेणी अंतर:' : 'Category mismatch:'}{' '}
                            <strong>{discoveryDiagnostic.countsByReason.category_mismatch}</strong>
                          </span>
                        )}
                        {discoveryDiagnostic.countsByReason.out_of_stock > 0 && (
                          <span>
                            {isHi ? 'स्टॉक-आउट / बंद (inStock=false):' : 'Out of stock / paused:'}{' '}
                            <strong>{discoveryDiagnostic.countsByReason.out_of_stock}</strong>
                          </span>
                        )}
                        {discoveryDiagnostic.countsByReason.state_mismatch > 0 && (
                          <span>
                            {isHi ? 'राज्य अंतर:' : 'State mismatch:'}{' '}
                            <strong>{discoveryDiagnostic.countsByReason.state_mismatch}</strong>
                          </span>
                        )}
                        {discoveryDiagnostic.countsByReason.district_mismatch > 0 && (
                          <span>
                            {isHi ? 'अन्य जिले:' : 'Other districts:'}{' '}
                            <strong>{discoveryDiagnostic.countsByReason.district_mismatch}</strong>
                          </span>
                        )}
                        {discoveryDiagnostic.countsByReason.not_approved +
                          discoveryDiagnostic.countsByReason.rejected +
                          discoveryDiagnostic.countsByReason.inactive_account >
                          0 && (
                          <span>
                            {isHi ? 'KYC लंबित / अस्वीकृत / निष्क्रिय:' : 'Pending/Rejected/Inactive:'}{' '}
                            <strong>
                              {discoveryDiagnostic.countsByReason.not_approved +
                                discoveryDiagnostic.countsByReason.rejected +
                                discoveryDiagnostic.countsByReason.inactive_account}
                            </strong>
                          </span>
                        )}
                      </div>
                    </div>

                    {discoveryDiagnostic.targetDistrictExcluded.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold text-[#172B4D]">
                          {isHi
                            ? `${distributor.district} की बाहर रखी गई मौजूदा दुकानें:`
                            : `Existing shop(s) in ${distributor.district} excluded from results:`}
                        </div>
                        <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                          {discoveryDiagnostic.targetDistrictExcluded.slice(0, 6).map((item) => (
                            <div
                              key={item.shopId}
                              className="rounded-xl border border-[#DCEBFF] bg-[#FAFCFF] px-3 py-2 text-[11px] space-y-1"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="font-bold text-[#172B4D]">{item.shopName}</span>
                                <span className="px-2 py-0.5 rounded-lg bg-[#EAF3FF] text-[#0D47A1] font-bold">
                                  {item.rawShopType} ({item.resolvedCategoryId})
                                </span>
                              </div>
                              <div className="text-slate-600">
                                {isHi ? 'सहेजा स्थान:' : 'Saved location:'}{' '}
                                {[item.rawDistrict, item.rawCity, item.rawState, item.rawPincode]
                                  .filter(Boolean)
                                  .join(', ') || '(None)'}{' '}
                                · KYC: <strong>{item.kycStatus}</strong> ·{' '}
                                {isHi ? 'स्टॉक:' : 'inStock:'}{' '}
                                <strong>{item.inStock ? 'true' : 'false'}</strong>
                              </div>
                              <div className="font-semibold text-amber-800">
                                {isHi ? item.reasonSummaryHi : item.reasonSummaryEn}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {discoveryDiagnostic.targetDistrictExcluded.length === 0 &&
                      discoveryDiagnostic.globalExcludedSamples.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-bold text-[#172B4D]">
                            {isHi
                              ? 'अन्य जिलों की मिली दुकानें (जिला नाम जांचें):'
                              : 'Verified shop(s) found in other districts (check saved District/PIN):'}
                          </div>
                          <div className="space-y-1 max-h-40 overflow-y-auto pr-0.5">
                            {discoveryDiagnostic.globalExcludedSamples.slice(0, 4).map((item) => (
                              <div
                                key={item.shopId}
                                className="rounded-xl border border-[#DCEBFF] bg-[#FAFCFF] px-3 py-1.5 text-[11px] flex flex-wrap items-center justify-between gap-1.5"
                              >
                                <span className="font-bold text-[#172B4D]">{item.shopName}</span>
                                <span className="text-slate-600">
                                  {item.resolvedDistrict}, {item.resolvedState} · {item.rawShopType}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {selectedSubcategoryId !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setSelectedSubcategoryId('all')}
                      className="px-3.5 py-2 rounded-xl bg-[#0D47A1] hover:bg-[#1565C0] text-white text-xs font-bold cursor-pointer"
                    >
                      {isHi ? 'सभी उपश्रेणियाँ दिखाएं' : 'Show All Subcategories'}
                    </button>
                  )}
                  {searchText.trim() && (
                    <button
                      type="button"
                      onClick={() => setSearchText('')}
                      className="px-3.5 py-2 rounded-xl bg-white border border-[#CFE2FF] hover:bg-[#EAF3FF] text-[#0D47A1] text-xs font-bold cursor-pointer"
                    >
                      {isHi ? 'खोज साफ़ करें' : 'Clear Search Filter'}
                    </button>
                  )}
                  {hasMoreRetailersInDb && onLoadMoreRetailersFromDb && (
                    <button
                      type="button"
                      disabled={loadingMoreRetailers}
                      onClick={() => void onLoadMoreRetailersFromDb()}
                      className="px-4 py-2 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {loadingMoreRetailers && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>
                        {isHi ? 'डेटाबेस से और दुकानें लोड करें' : 'Load More Retailers from Database'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            ) : viewMode === 'map' ? (
              <DistributorRetailersMap
                distributor={distributor}
                retailers={approvedFilteredRetailers}
                geoapifyConfigured={geoapifyConfigured}
              />
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {paginatedRetailers.map((item) => {
                    const shopImg = getRetailerShopImage(item.shop);
                    const authenticArea = formatAuthenticLocationLabel(
                      {
                        villageLocality: item.shop.villageLocality,
                        town: item.shop.town || item.shop.city,
                        tehsil: item.shop.tehsil,
                        district: item.resolvedDistrict,
                        state: item.resolvedState,
                        pincode: item.shop.pincode,
                      },
                      { includePincode: true }
                    );
                    const itemCat = SHOP_CATEGORIES.find((c) => c.id === item.categoryId);
                    const catDisplay = itemCat
                      ? getLocalizedCategoryLabel(itemCat, language).primary
                      : item.categoryLabel.split('(')[0].trim();
                    const subs = item.matchedSubcategories || [];
                    return (
                      <div
                        key={item.shop.id}
                        className="rounded-2xl border border-[#CFE2FF] p-4 bg-white hover:border-[#1565C0] hover:bg-[#F7FAFF]/60 transition-colors space-y-2.5 shadow-xs"
                      >
                        <div className="flex items-start gap-3">
                          <div className="w-14 h-14 rounded-2xl border border-[#CFE2FF] bg-[#EAF3FF] flex items-center justify-center shrink-0 overflow-hidden">
                            {shopImg ? (
                              <img
                                src={shopImg}
                                alt={item.shop.name}
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Store className="w-6 h-6 text-[#1565C0]" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-display font-bold text-sm text-[#172B4D] truncate">
                                    {item.shop.name}
                                  </span>
                                  <BadgeCheck className="w-4 h-4 text-[#1565C0] shrink-0" />
                                </div>
                                <div className="text-xs text-slate-600 font-medium">
                                  {t('shopDetails.ownerLabel', { name: item.shop.ownerName })}
                                  {item.shop.gstNumber
                                    ? ` · ${t('bill.gstinLabel')}: ${item.shop.gstNumber}`
                                    : ''}
                                </div>
                              </div>
                              <span className="px-2 py-0.5 rounded-lg bg-[#EAF3FF] text-[#0D47A1] border border-[#BFDBFE] text-[11px] font-bold shrink-0">
                                {catDisplay}
                              </span>
                            </div>
                          </div>
                        </div>

                        {subs.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {subs.slice(0, 5).map((sub) => (
                              <span
                                key={sub.id}
                                className="px-2 py-0.5 rounded-lg bg-[#F0F7FF] border border-[#D4E6FF] text-[10px] font-bold text-[#1565C0] inline-flex items-center gap-1"
                              >
                                <span>{sub.emoji}</span>
                                <span>{getSubcategoryLabel(sub)}</span>
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="text-xs text-[#172B4D]/85 leading-snug flex items-start gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[#1565C0] shrink-0 mt-0.5" />
                          <span>{item.shop.address || authenticArea}</span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#EAF3FF] text-[11px] text-slate-600">
                          <span>
                            {isHi ? 'स्थान:' : 'Location:'}{' '}
                            <strong className="text-[#172B4D]">{authenticArea || item.resolvedDistrict}</strong>
                          </span>
                          {item.shop.contact && (
                            <span className="inline-flex items-center gap-1 font-bold text-[#0D47A1]">
                              <Phone className="w-3 h-3 text-[#1565C0]" />
                              {item.shop.contact}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Pagination & Database Cursor Controls */}
                {(totalPages > 1 || (hasMoreRetailersInDb && onLoadMoreRetailersFromDb)) && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-[#EAF3FF]">
                    <span className="text-xs font-semibold text-slate-600 tabular-nums">
                      {isHi
                        ? `दिखा रहे हैं ${(safeCurrentPage - 1) * RETAILERS_PER_PAGE + 1}–${Math.min(safeCurrentPage * RETAILERS_PER_PAGE, approvedFilteredRetailers.length)} / ${approvedFilteredRetailers.length} दुकानें`
                        : `Showing ${(safeCurrentPage - 1) * RETAILERS_PER_PAGE + 1}–${Math.min(safeCurrentPage * RETAILERS_PER_PAGE, approvedFilteredRetailers.length)} of ${approvedFilteredRetailers.length} retailers`}
                    </span>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {totalPages > 1 && (
                        <>
                          <button
                            type="button"
                            disabled={safeCurrentPage <= 1}
                            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                            className="px-3 py-1.5 rounded-xl border border-[#CFE2FF] bg-white hover:bg-[#EAF3FF] text-xs font-bold text-[#172B4D] cursor-pointer disabled:opacity-40"
                          >
                            {isHi ? 'पिछला' : 'Prev'}
                          </button>
                          <span className="px-2.5 py-1 text-xs font-bold text-[#0D47A1] tabular-nums">
                            {safeCurrentPage} / {totalPages}
                          </span>
                          <button
                            type="button"
                            disabled={safeCurrentPage >= totalPages}
                            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                            className="px-3 py-1.5 rounded-xl border border-[#CFE2FF] bg-white hover:bg-[#EAF3FF] text-xs font-bold text-[#172B4D] cursor-pointer disabled:opacity-40"
                          >
                            {isHi ? 'अगला' : 'Next'}
                          </button>
                        </>
                      )}

                      {hasMoreRetailersInDb && onLoadMoreRetailersFromDb && (
                        <button
                          type="button"
                          disabled={loadingMoreRetailers}
                          onClick={() => void onLoadMoreRetailersFromDb()}
                          className="px-3 py-1.5 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                        >
                          {loadingMoreRetailers && <Loader2 className="w-3 h-3 animate-spin" />}
                          <span>{isHi ? 'और लोड करें' : 'Load More'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
};

/* ============================================================================
 * 5. Distributor Wholesale Catalog Manager
 * ========================================================================== */
interface DistributorCatalogViewProps {
  distributor: Distributor | null;
  products: DistributorProduct[];
  onSaveProduct: (product: DistributorProduct, isNew: boolean) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void>;
}

const WHOLESALE_UNITS = [
  'Bag',
  'Ton',
  'Kg',
  'Piece',
  '1000 Pcs',
  'Trolley',
  'Sq.Ft',
  'Litre',
  'Box',
  'Bundle',
  'Carton',
] as const;

function getLocalizedUnitLabel(unit: string, isHi: boolean): string {
  if (!isHi) return unit;
  const map: Record<string, string> = {
    Bag: 'बोरी',
    Ton: 'टन',
    Kg: 'किग्रा',
    Piece: 'पीस',
    '1000 Pcs': '1000 पीस',
    Trolley: 'ट्रॉली',
    'Sq.Ft': 'वर्ग फुट',
    Litre: 'लीटर',
    Box: 'बॉक्स',
    Bundle: 'बंडल',
    Carton: 'कार्टन',
  };
  return map[unit] || unit;
}

interface DistributorDraftPhoto {
  id: string;
  originalUrl: string;
  originalFile?: File;
  existingUrl?: string;
  enhancedFile?: File;
  enhancedPreviewUrl?: string;
  cutoutFile?: File;
  cutoutPreviewUrl?: string;
  bgRemoved?: boolean;
  bgChoice: 'white' | 'transparent' | 'original';
  bgStatus: 'idle' | 'processing' | 'done' | 'failed';
  bgError?: string;
}

export const DistributorCatalogView: React.FC<DistributorCatalogViewProps> = ({
  distributor,
  products,
  onSaveProduct,
  onDeleteProduct,
}) => {
  const { t, language, isHi } = useLanguage();
  const distProdDraftKey = `dist_prod:${distributor?.id || 'none'}`;
  const distProdIdScope = `dist_prod_id:${distributor?.id || 'none'}`;
  const prodDraft = loadFormDraft<{
    draftProdId?: string;
    categoryId?: string;
    name?: string;
    brand?: string;
    unit?: string;
    minOrderQty?: string;
    wholesalePrice?: string;
    stock?: string;
    gstPercent?: string;
    gstInclusive?: boolean;
    gstClassification?: string;
    hsnCode?: string;
    description?: string;
    distBarcode?: string;
    distSku?: string;
    distBarcodeFormat?: string;
  }>(distProdDraftKey);
  const catSavingRef = useRef(false);
  const draftProdIdRef = useRef<string>(
    prodDraft?.draftProdId ||
      getOrCreateStableDraftId(distProdIdScope, () => `wp-${Date.now()}`)
  );

  const [editingId, setEditingId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string>(
    prodDraft?.categoryId || distributor?.categories?.[0] || 'building_material'
  );
  const [name, setName] = useState(prodDraft?.name || '');
  const [brand, setBrand] = useState(prodDraft?.brand || '');
  const [unit, setUnit] = useState(prodDraft?.unit || 'Bag');
  const [minOrderQty, setMinOrderQty] = useState(prodDraft?.minOrderQty || '10');
  const [wholesalePrice, setWholesalePrice] = useState(prodDraft?.wholesalePrice || '');
  const [stock, setStock] = useState(prodDraft?.stock || '500');
  const [gstPercent, setGstPercent] = useState(prodDraft?.gstPercent || '18');
  const [gstInclusive, setGstInclusive] = useState(Boolean(prodDraft?.gstInclusive));
  const [gstClassification, setGstClassification] = useState(prodDraft?.gstClassification || '');
  const [hsnCode, setHsnCode] = useState(prodDraft?.hsnCode || '');
  const [description, setDescription] = useState(prodDraft?.description || '');
  const [draftPhotos, setDraftPhotos] = useState<DistributorDraftPhoto[]>([]);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [bgRunning, setBgRunning] = useState(false);
  const [bgProgress, setBgProgress] = useState<{ done: number; total: number } | null>(null);
  const [listed, setListed] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const [errMsg, setErrMsg] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false);
  const [distBarcode, setDistBarcode] = useState(prodDraft?.distBarcode || '');
  const [distSku, setDistSku] = useState(prodDraft?.distSku || '');
  const [distBarcodeFormat, setDistBarcodeFormat] = useState(prodDraft?.distBarcodeFormat || '');
  const [distBarcodeLookingUp, setDistBarcodeLookingUp] = useState(false);
  const [distBarcodeResult, setDistBarcodeResult] =
    useState<BarcodeCatalogLookupResult | null>(null);
  const [distBarcodeError, setDistBarcodeError] = useState('');
  const manualGstSelectedRef = useRef(false);
  const photoUrlsToRevokeRef = useRef<string[]>([]);

  useEffect(() => {
    if (editingId) return;
    if (!name && !brand && !wholesalePrice && !distBarcode && !description) return;
    saveFormDraft(distProdDraftKey, {
      draftProdId: draftProdIdRef.current,
      categoryId,
      name,
      brand,
      unit,
      minOrderQty,
      wholesalePrice,
      stock,
      gstPercent,
      gstInclusive,
      gstClassification,
      hsnCode,
      description,
      distBarcode,
      distSku,
      distBarcodeFormat,
    });
  }, [
    editingId,
    distProdDraftKey,
    categoryId,
    name,
    brand,
    unit,
    minOrderQty,
    wholesalePrice,
    stock,
    gstPercent,
    gstInclusive,
    gstClassification,
    hsnCode,
    description,
    distBarcode,
    distSku,
    distBarcodeFormat,
  ]);

  const revokeDraftObjectUrls = () => {
    for (const u of photoUrlsToRevokeRef.current) {
      try {
        URL.revokeObjectURL(u);
      } catch {
        // Ignore cleanup errors
      }
    }
    photoUrlsToRevokeRef.current = [];
  };

  useEffect(() => {
    return () => {
      revokeDraftObjectUrls();
    };
  }, []);

  const availableCategories = useMemo(() => {
    const distCats = normalizeCategoryIds(distributor?.categories || []);
    const matched = SHOP_CATEGORIES.filter((c) => distCats.includes(c.id));
    return matched.length > 0 ? matched : SHOP_CATEGORIES;
  }, [distributor]);

  useEffect(() => {
    if (!editingId && availableCategories.length > 0) {
      if (!availableCategories.some((c) => c.id === categoryId)) {
        setCategoryId(availableCategories[0].id);
      }
    }
  }, [availableCategories, categoryId, editingId]);

  // Auto-suggest GST rate & HSN for new wholesale items unless manually selected
  useEffect(() => {
    if (editingId || manualGstSelectedRef.current) return;
    if (!name.trim() && !brand.trim()) return;
    const catObj = SHOP_CATEGORIES.find((c) => c.id === categoryId);
    const suggestion = suggestGstClassification({
      name,
      category: catObj?.displayValue || categoryId,
      brand,
      price: Number(wholesalePrice) || 0,
    });
    if (suggestion) {
      setGstPercent(String(suggestion.gstPercent));
      setGstClassification(suggestion.label.slice(0, 100));
      setHsnCode(suggestion.hsnCode.slice(0, 16));
    }
  }, [editingId, name, brand, categoryId, wholesalePrice]);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setBrand('');
    setUnit('Bag');
    setMinOrderQty('10');
    setWholesalePrice('');
    setStock('500');
    setGstPercent('18');
    setGstInclusive(false);
    setGstClassification('');
    setHsnCode('');
    setDescription('');
    revokeDraftObjectUrls();
    setDraftPhotos([]);
    setActivePhotoIdx(0);
    setBgRunning(false);
    setBgProgress(null);
    setUploadProgress(null);
    setListed(true);
    setErrMsg('');
    setDistBarcode('');
    setDistSku('');
    setDistBarcodeFormat('');
    setDistBarcodeResult(null);
    setDistBarcodeError('');
    manualGstSelectedRef.current = false;
    clearStableDraftId(distProdIdScope);
    draftProdIdRef.current = getOrCreateStableDraftId(
      distProdIdScope,
      () => `wp-${Date.now()}`
    );
    clearFormDraft(distProdDraftKey);
  };

  const startEdit = (p: DistributorProduct) => {
    const resolved = resolveStoredProductGstPricing(p);
    setEditingId(p.id);
    setCategoryId(p.categoryId);
    setName(p.name);
    setBrand(p.brand || '');
    setDistBarcode(p.barcode || '');
    setDistSku(p.sku || '');
    setDistBarcodeFormat(p.barcodeFormat || '');
    setUnit(p.unit);
    setMinOrderQty(String(p.minOrderQty || 1));
    setWholesalePrice(
      String(resolved.gstInclusive ? resolved.finalPrice : resolved.basePrice)
    );
    setStock(String(p.stock));
    setGstPercent(String(resolved.gstPercent));
    setGstInclusive(resolved.gstInclusive);
    setGstClassification(p.gstClassification || '');
    setHsnCode(p.hsnCode || '');
    setDescription(p.description || '');
    revokeDraftObjectUrls();
    const existingList = Array.from(
      new Set([...(Array.isArray(p.photoUrls) ? p.photoUrls : []), ...(p.photoUrl ? [p.photoUrl] : [])])
    )
      .filter(Boolean)
      .slice(0, 12);
    setDraftPhotos(
      existingList.map((url, idx) => ({
        id: `dist-existing-${p.id}-${idx}`,
        originalUrl: url,
        existingUrl: url,
        bgChoice: p.bgMode || 'original',
        bgStatus: 'idle',
      }))
    );
    setActivePhotoIdx(0);
    setListed(p.listed);
    manualGstSelectedRef.current = true;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const getEffectiveDraftPhotoUrl = (photo: DistributorDraftPhoto): string => {
    if (photo.bgChoice === 'original') return photo.originalUrl;
    if (photo.bgChoice === 'transparent' && photo.cutoutPreviewUrl) return photo.cutoutPreviewUrl;
    return photo.enhancedPreviewUrl || photo.originalUrl;
  };

  const runAutoBgForDistributorPhotos = async (targets: DistributorDraftPhoto[]) => {
    const fileItems = targets.filter((p) => Boolean(p.originalFile));
    if (fileItems.length === 0) return;
    const targetIds = new Set(fileItems.map((f) => f.id));

    setDraftPhotos((prev) =>
      prev.map((p) => (targetIds.has(p.id) ? { ...p, bgStatus: 'processing', bgError: undefined } : p))
    );
    setBgRunning(true);
    setBgProgress({ done: 0, total: fileItems.length });

    const errorMap = new Map<number, string>();
    try {
      const catDef = SHOP_CATEGORIES.find((c) => c.id === categoryId);
      const results = await batchEnhanceProductPhotos({
        files: fileItems.map((f) => f.originalFile as File),
        category: catDef?.displayValue || categoryId,
        includeAllCutouts: true,
        concurrency: 2,
        onItemComplete: (item) => {
          if (item.error) errorMap.set(item.index, item.error);
          setBgProgress({ done: item.completedCount, total: item.total });
        },
      });

      const resolvedByPhotoId = new Map<
        string,
        { enhanced?: EnhancedBgPhotoResult; error?: string }
      >();
      results.forEach((res, idx) => {
        const entry = fileItems[idx];
        if (!entry) return;
        if (!res) {
          resolvedByPhotoId.set(entry.id, {
            error:
              errorMap.get(idx) ||
              (isHi
                ? 'बैकग्राउंड साफ़ नहीं हो पाया — मूल फ़ोटो सुरक्षित है'
                : 'BG cleanup failed — original kept safely'),
          });
        } else {
          photoUrlsToRevokeRef.current.push(res.previewUrl);
          if (res.cutoutPreviewUrl) photoUrlsToRevokeRef.current.push(res.cutoutPreviewUrl);
          resolvedByPhotoId.set(entry.id, { enhanced: res });
        }
      });

      setDraftPhotos((prev) =>
        prev.map((p) => {
          const outcome = resolvedByPhotoId.get(p.id);
          if (!outcome) return p;
          if (outcome.enhanced) {
            return {
              ...p,
              enhancedFile: outcome.enhanced.file,
              enhancedPreviewUrl: outcome.enhanced.previewUrl,
              cutoutFile: outcome.enhanced.cutoutFile,
              cutoutPreviewUrl: outcome.enhanced.cutoutPreviewUrl,
              bgRemoved: outcome.enhanced.bgRemoved,
              bgChoice: outcome.enhanced.bgRemoved ? 'white' : 'original',
              bgStatus: 'done',
              bgError: undefined,
            };
          }
          return {
            ...p,
            bgChoice: 'original',
            bgStatus: 'failed',
            bgError: outcome.error,
          };
        })
      );
    } finally {
      setBgRunning(false);
    }
  };

  const handleRetryDistributorPhotoBg = async (photoId: string) => {
    const target = draftPhotos.find((p) => p.id === photoId);
    if (!target?.originalFile) return;
    setDraftPhotos((prev) =>
      prev.map((p) => (p.id === photoId ? { ...p, bgStatus: 'processing', bgError: undefined } : p))
    );
    try {
      const catDef = SHOP_CATEGORIES.find((c) => c.id === categoryId);
      const res = await removeBackgroundAndEnhanceViaServer(target.originalFile, {
        category: catDef?.displayValue || categoryId,
        includeCutout: true,
      });
      photoUrlsToRevokeRef.current.push(res.previewUrl);
      if (res.cutoutPreviewUrl) photoUrlsToRevokeRef.current.push(res.cutoutPreviewUrl);
      setDraftPhotos((prev) =>
        prev.map((p) =>
          p.id === photoId
            ? {
                ...p,
                enhancedFile: res.file,
                enhancedPreviewUrl: res.previewUrl,
                cutoutFile: res.cutoutFile,
                cutoutPreviewUrl: res.cutoutPreviewUrl,
                bgRemoved: res.bgRemoved,
                bgChoice: res.bgRemoved ? 'white' : 'original',
                bgStatus: 'done',
                bgError: undefined,
              }
            : p
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : isHi ? 'दोबारा प्रयास विफल' : 'Retry failed';
      setDraftPhotos((prev) =>
        prev.map((p) => (p.id === photoId ? { ...p, bgStatus: 'failed', bgError: msg } : p))
      );
    }
  };

  const handlePhotoFilesPicked = async (fileList: FileList | File[], replaceFront = false) => {
    setErrMsg('');
    const incoming = Array.from(fileList).filter((f) => f.type.startsWith('image/') || !f.type);
    if (incoming.length === 0) return;

    const slotsLeft = replaceFront
      ? Math.max(1, 12 - draftPhotos.length + (draftPhotos.length > 0 ? 1 : 0))
      : Math.max(0, 12 - draftPhotos.length);

    if (!replaceFront && slotsLeft <= 0) {
      setErrMsg(
        isHi ? 'अधिकतम 12 फ़ोटो ही अपलोड की जा सकती हैं।' : 'Maximum 12 product photos allowed.'
      );
      return;
    }

    const accepted = incoming.slice(0, replaceFront ? Math.min(12, incoming.length) : slotsLeft);
    const created: DistributorDraftPhoto[] = accepted.map((file, idx) => {
      const objUrl = URL.createObjectURL(file);
      photoUrlsToRevokeRef.current.push(objUrl);
      return {
        id: `dist-photo-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`,
        originalUrl: objUrl,
        originalFile: file,
        bgChoice: 'white',
        bgStatus: 'processing',
      };
    });

    if (replaceFront && draftPhotos.length > 0) {
      setDraftPhotos((prev) => [created[0], ...prev.slice(1), ...created.slice(1)].slice(0, 12));
      setActivePhotoIdx(0);
    } else {
      const nextIdx = draftPhotos.length;
      setDraftPhotos((prev) => [...prev, ...created].slice(0, 12));
      setActivePhotoIdx(nextIdx);
    }

    await runAutoBgForDistributorPhotos(created);
  };

  const handleDistributorBarcodeLookup = async (
    rawCode: string,
    detectedFormat?: UniversalBarcodeFormat
  ) => {
    const validation = validateAndClassifyUniversalBarcode(rawCode, {
      declaredSymbology: detectedFormat,
    });
    if (!validation.supported) {
      setDistBarcodeError(
        isHi
          ? validation.errorHi || 'यह बारकोड फ़ॉर्मेट समर्थित नहीं है।'
          : validation.errorEn || 'Unsupported barcode format rejected.'
      );
      setDistBarcodeResult(null);
      return;
    }

    const cleanCode = validation.code || rawCode.trim();
    if (cleanCode.length < 3) return;
    const fmtLabel = detectedFormat || validation.format || 'Barcode';
    setDistBarcode(cleanCode);
    setDistBarcodeFormat(fmtLabel);
    setDistBarcodeLookingUp(true);
    setDistBarcodeError('');
    setDistBarcodeResult(null);
    try {
      const norm = normalizeBarcodeOrSku(cleanCode);
      const dupProd = products.find(
        (p) =>
          p.id !== editingId &&
          ((p.barcode && normalizeBarcodeOrSku(p.barcode) === norm) ||
            (p.sku && normalizeBarcodeOrSku(p.sku) === norm))
      );
      if (dupProd) {
        setDistBarcodeError(
          isHi
            ? `डुप्लीकेट चेतावनी: यह कोड पहले से आपके थोक उत्पाद "${dupProd.name}" (ID: ${dupProd.id}) से जुड़ा है।`
            : `Duplicate notice: Code already linked to wholesale product "${dupProd.name}" (ID: ${dupProd.id}).`
        );
      }

      const catDef = SHOP_CATEGORIES.find((c) => c.id === categoryId);
      const res = await lookupBarcodeCatalog(
        cleanCode,
        catDef?.displayValue || categoryId,
        fmtLabel
      );
      setDistBarcodeResult(res);
      if (res.found && res.product) {
        if (res.product.productName && !name.trim()) {
          setName(res.product.productName.slice(0, 120));
        }
        if (res.product.brand && !brand.trim()) {
          setBrand(res.product.brand.slice(0, 80));
        }
        if (res.product.description && !description.trim()) {
          setDescription(res.product.description.slice(0, 400));
        }
        if (res.product.imageUrl && draftPhotos.length === 0) {
          setDraftPhotos([
            {
              id: `dist-bc-${Date.now()}`,
              originalUrl: res.product.imageUrl,
              existingUrl: res.product.imageUrl,
              bgChoice: 'original',
              bgStatus: 'idle',
            },
          ]);
        }
        if (res.product.category) {
          const matchedCat = resolveCategoryIdFromShopType(res.product.category);
          if (matchedCat && availableCategories.some((c) => c.id === matchedCat)) {
            setCategoryId(matchedCat);
          }
        }
      }
    } catch (err) {
      setDistBarcodeError(
        err instanceof Error
          ? err.message
          : isHi
            ? 'बारकोड खोज विफल रही। आप हाथ से विवरण भर सकते हैं।'
            : 'Barcode lookup failed. You can fill product details manually.'
      );
    } finally {
      setDistBarcodeLookingUp(false);
    }
  };

  if (!distributor) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200 p-7 text-center text-sm text-slate-600">
        {isHi
          ? 'थोक सूची प्रबंधित करने के लिए पहले वितरक पंजीकरण पूरा करें।'
          : 'Complete Distributor Registration first to manage wholesale catalog.'}
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg('');
    if (name.trim().length < 2) {
      setErrMsg(
        isHi
          ? 'उत्पाद का नाम कम से कम 2 अक्षरों का होना चाहिए।'
          : 'Product name must be at least 2 characters.'
      );
      return;
    }
    const priceNum = Number(wholesalePrice);
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setErrMsg(isHi ? 'मान्य थोक मूल्य दर्ज करें।' : 'Enter a valid wholesale price.');
      return;
    }
    const pricing = calculateProductGstPricing({
      enteredPrice: priceNum,
      gstPercent: Number(gstPercent) || 0,
      gstInclusive,
    });
    const catDef = SHOP_CATEGORIES.find((c) => c.id === categoryId);
    if (catSavingRef.current) return;
    catSavingRef.current = true;
    setSaving(true);
    try {
      const prodId = editingId || draftProdIdRef.current;

      const normBc = normalizeBarcodeOrSku(distBarcode);
      const normSku = normalizeBarcodeOrSku(distSku);
      const dupMatch = products.find(
        (p) =>
          p.id !== editingId &&
          ((normBc &&
            ((p.barcode && normalizeBarcodeOrSku(p.barcode) === normBc) ||
              (p.sku && normalizeBarcodeOrSku(p.sku) === normBc))) ||
            (normSku &&
              ((p.sku && normalizeBarcodeOrSku(p.sku) === normSku) ||
                (p.barcode && normalizeBarcodeOrSku(p.barcode) === normSku))))
      );
      if (dupMatch) {
        setErrMsg(
          isHi
            ? `डुप्लीकेट बारकोड/SKU ब्लॉक: "${dupMatch.name}" पहले से इस कोड के साथ मौजूद है।`
            : `Duplicate barcode/SKU blocked: "${dupMatch.name}" already uses this code.`
        );
        setSaving(false);
        return;
      }

      let resolvedPhotoUrl: string | undefined;
      let resolvedPhotoUrls: string[] | undefined;

      if (draftPhotos.length > 0) {
        const uploadItems = draftPhotos.slice(0, 12).map((p) => {
          const chosenFile =
            p.bgChoice === 'original'
              ? p.originalFile
              : p.bgChoice === 'transparent' && p.cutoutFile
                ? p.cutoutFile
                : p.enhancedFile || p.originalFile;
          return {
            file: chosenFile,
            existingUrl: chosenFile ? undefined : p.existingUrl,
          };
        });
        const uploadRes = await uploadDistributorProductPhotosToStorage({
          distributorId: distributor.id,
          ownerUid: distributor.ownerUid,
          productId: prodId,
          items: uploadItems,
          preserveOriginal: true,
          onProgress: (done, total) => setUploadProgress({ done, total }),
        });
        resolvedPhotoUrls = uploadRes.photoUrls.length > 0 ? uploadRes.photoUrls : undefined;
        resolvedPhotoUrl = uploadRes.coverPhotoUrl || uploadRes.photoUrls[0];
      }

      const firstChoice = draftPhotos[0]?.bgChoice || 'original';
      const anyEnhanced = draftPhotos.some(
        (p) => p.bgRemoved && p.bgChoice !== 'original'
      );

      const prod: DistributorProduct = {
        id: prodId,
        distributorId: distributor.id,
        ownerUid: distributor.ownerUid,
        categoryId,
        categoryLabel: catDef?.displayValue || categoryId,
        name: name.trim(),
        brand: brand.trim(),
        barcode: distBarcode.trim() ? distBarcode.trim().slice(0, 64) : undefined,
        sku: distSku.trim() ? distSku.trim().slice(0, 64) : undefined,
        barcodeFormat: distBarcodeFormat.trim()
          ? distBarcodeFormat.trim().slice(0, 32)
          : undefined,
        unit: unit.trim() || 'Piece',
        minOrderQty: Math.max(1, Number(minOrderQty) || 1),
        wholesalePrice: pricing.basePrice,
        basePrice: pricing.basePrice,
        gstAmount: pricing.gstAmount,
        finalPrice: pricing.finalPrice,
        gstMode: pricing.gstMode,
        gstInclusive: pricing.gstInclusive,
        gstClassification: gstClassification.trim()
          ? gstClassification.trim().slice(0, 100)
          : undefined,
        hsnCode: hsnCode.trim() ? hsnCode.trim().slice(0, 16) : undefined,
        stock: Math.max(0, Number(stock) || 0),
        gstPercent: pricing.gstPercent,
        description: description.trim(),
        photoUrl: resolvedPhotoUrl,
        photoUrls: resolvedPhotoUrls,
        bgMode: draftPhotos.length > 0 ? firstChoice : undefined,
        aiPhotoshootUsed: anyEnhanced,
        photoshootStatus: anyEnhanced ? 'studio-enhanced' : 'none',
        listed,
      };
      await onSaveProduct(prod, !editingId);
      resetForm();
    } catch (err) {
      console.error('[OPM Distributor Product Save Error]', {
        distributorId: distributor.id,
        ownerUid: distributor.ownerUid,
        error: err instanceof Error ? err.message : String(err),
      });
      const localDataPreserved =
        !editingId &&
        saveFormDraft(distProdDraftKey, {
          draftProdId: draftProdIdRef.current,
          categoryId,
          name,
          brand,
          unit,
          minOrderQty,
          wholesalePrice,
          stock,
          gstPercent,
          gstInclusive,
          gstClassification,
          hsnCode,
          description,
          distBarcode,
          distSku,
          distBarcodeFormat,
        });
      const isStorageErr =
        err instanceof Error &&
        (err.message.toLowerCase().includes('storage/') ||
          err.message.toLowerCase().includes('upload'));
      setErrMsg(
        (isStorageErr
          ? formatStorageUploadError(err)
          : formatFirestorePermissionError(err, { localDataPreserved })) ||
          (isHi ? 'उत्पाद सहेजा नहीं जा सका।' : 'Failed to save product.')
      );
    } finally {
      catSavingRef.current = false;
      setSaving(false);
      setUploadProgress(null);
    }
  };

  return (
    <div className="space-y-5 text-[#172B4D]">
      <form
        onSubmit={(e) => void handleSave(e)}
        className="bg-white rounded-3xl border border-[#CFE2FF] p-5 shadow-sm space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display font-bold text-base text-[#172B4D]">
            {editingId
              ? isHi
                ? 'थोक उत्पाद संपादित करें'
                : 'Edit Wholesale Product'
              : isHi
                ? 'थोक उत्पाद जोड़ें'
                : 'Add Wholesale Product'}
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowBarcodeScanner((prev) => !prev)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer border ${
                showBarcodeScanner
                  ? 'bg-[#1565C0] border-[#1565C0] text-white'
                  : 'bg-[#EAF3FF] border-[#CFE2FF] text-[#1565C0] hover:bg-[#DCEBFF]'
              }`}
            >
              <Barcode className="w-3.5 h-3.5" />
              <span>
                {showBarcodeScanner
                  ? isHi
                    ? 'स्कैनर बंद करें'
                    : 'Hide Barcode Scanner'
                  : isHi
                    ? 'बारकोड स्कैनर'
                    : 'Scan Barcode'}
              </span>
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-bold text-rose-600 cursor-pointer"
              >
                {t('product.cancelEditBtn')}
              </button>
            )}
          </div>
        </div>

        {showBarcodeScanner && (
          <LiveBarcodeScanner
            barcodeValue={distBarcode}
            onBarcodeChange={setDistBarcode}
            onLookupBarcode={handleDistributorBarcodeLookup}
            lookingUp={distBarcodeLookingUp}
            lookupResult={distBarcodeResult}
            lookupError={distBarcodeError}
            onFallbackToManual={() => setShowBarcodeScanner(false)}
            titleHi="थोक उत्पाद बारकोड स्कैनर"
            titleEn="Wholesale Product Barcode Scanner"
            subtitleHi="बारकोड स्कैन करें — मिलने पर उत्पाद का नाम, ब्रांड और विवरण अपने आप भर जाएगा।"
            subtitleEn="Scan or enter product barcode to auto-fill wholesale name, brand & details."
          />
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs font-bold text-[#172B4D]">
              {isHi ? 'श्रेणी *' : 'Category *'}
            </span>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#CFE2FF] bg-[#F7FAFF] focus:bg-white focus:border-[#1565C0] text-sm font-semibold text-[#172B4D] outline-none"
            >
              {availableCategories.map((c) => {
                const { primary } = getLocalizedCategoryLabel(c, language);
                return (
                  <option key={c.id} value={c.id}>
                    {c.emoji} {primary}
                  </option>
                );
              })}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-bold text-[#172B4D]">{t('product.companyLabel')}</span>
            <input
              type="text"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder={
                isHi
                  ? 'उदा. अल्ट्राटेक, टाटा टिस्कॉन, एशियन पेंट्स'
                  : 'e.g. UltraTech, Tata Tiscon, Asian Paints'
              }
              className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#CFE2FF] bg-[#F7FAFF] focus:bg-white focus:border-[#1565C0] text-sm font-semibold text-[#172B4D] outline-none"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="text-xs font-bold text-[#172B4D]">
              {isHi ? 'थोक उत्पाद का नाम *' : 'Wholesale Product Name *'}
            </span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                isHi
                  ? 'उदा. अल्ट्राटेक ओपीसी 43 ग्रेड सीमेंट (50 किग्रा बोरी)'
                  : 'e.g. UltraTech OPC 43 Grade Cement (50kg Bag)'
              }
              className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#CFE2FF] bg-[#F7FAFF] focus:bg-white focus:border-[#1565C0] text-sm font-semibold text-[#172B4D] outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-bold text-[#172B4D]">
              {isHi ? 'बारकोड (वैकल्पिक)' : 'Barcode (Optional)'}
            </span>
            <input
              type="text"
              value={distBarcode}
              onChange={(e) => setDistBarcode(e.target.value)}
              placeholder={isHi ? 'EAN-13 / UPC / Code-128' : 'EAN-13 / UPC / Code-128'}
              className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#CFE2FF] bg-[#F7FAFF] focus:bg-white focus:border-[#1565C0] text-sm font-semibold text-[#172B4D] outline-none tabular-nums"
            />
          </label>
          <label className="block">
            <span className="text-xs font-bold text-[#172B4D] flex items-center justify-between">
              <span>{isHi ? 'कस्टम SKU (वैकल्पिक)' : 'Custom SKU (Optional)'}</span>
              <button
                type="button"
                onClick={() => {
                  const existingCodes = products
                    .filter((p) => p.id !== editingId)
                    .flatMap((p) => [p.barcode || '', p.sku || '']);
                  const gen = generateCustomSkuCode({
                    shopName: distributor.companyName,
                    category: categoryId,
                    productName: name,
                    existingBarcodesAndSkus: existingCodes,
                  });
                  setDistSku(gen);
                  if (!distBarcodeFormat) setDistBarcodeFormat('Code-128');
                }}
                className="text-[10px] font-extrabold text-[#1565C0] hover:underline cursor-pointer"
              >
                {isHi ? 'SKU बनाएँ' : 'Generate SKU'}
              </button>
            </span>
            <input
              type="text"
              value={distSku}
              onChange={(e) => setDistSku(e.target.value)}
              placeholder={isHi ? 'जैसे OPM-DIST-101' : 'e.g. OPM-DIST-101'}
              className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#CFE2FF] bg-[#F7FAFF] focus:bg-white focus:border-[#1565C0] text-sm font-semibold text-[#172B4D] outline-none tabular-nums"
            />
          </label>

          {/* 1 to 12 Wholesale Product Photos + Automatic AI #FFFFFF Background Changer */}
          <div className="sm:col-span-2 rounded-2xl border border-[#CFE2FF] bg-[#F7FAFF] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#1565C0]" />
                <span className="text-xs font-extrabold text-[#172B4D]">
                  {isHi
                    ? `थोक उत्पाद फ़ोटो (${draftPhotos.length}/12) · स्वचालित AI बैकग्राउंड रिमूवर (#FFFFFF)`
                    : `Wholesale Photos (${draftPhotos.length}/12) · Auto AI #FFFFFF Background Remover`}
                </span>
              </div>
              {draftPhotos.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    revokeDraftObjectUrls();
                    setDraftPhotos([]);
                    setActivePhotoIdx(0);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-slate-200 text-rose-600 text-[11px] font-bold cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  <span>{isHi ? 'सभी हटाएँ' : 'Clear All'}</span>
                </button>
              )}
            </div>

            {bgRunning && bgProgress && (
              <div className="rounded-xl bg-[#EAF3FF] border border-[#CFE2FF] px-3 py-2 flex items-center gap-2 text-xs font-bold text-[#1565C0]">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>
                  {isHi
                    ? `AI बैकग्राउंड साफ़ कर #FFFFFF पर सेट कर रहा है (${bgProgress.done}/${bgProgress.total})...`
                    : `AI cleaning background onto Pure #FFFFFF studio (${bgProgress.done}/${bgProgress.total})...`}
                </span>
              </div>
            )}

            {draftPhotos.length > 0 && (
              <div className="space-y-2.5">
                {(() => {
                  const activePhoto = draftPhotos[activePhotoIdx] || draftPhotos[0];
                  const activeUrl = activePhoto ? getEffectiveDraftPhotoUrl(activePhoto) : '';
                  return activePhoto ? (
                    <div className="rounded-2xl bg-white border border-[#CFE2FF] p-2.5 space-y-2">
                      <div className="relative h-44 rounded-xl bg-white overflow-hidden flex items-center justify-center border border-slate-100">
                        <img
                          src={activeUrl}
                          alt={name || 'Preview'}
                          className="h-full w-full object-contain"
                        />
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-slate-900/80 text-white text-[10px] font-bold tabular-nums">
                          {activePhotoIdx === 0 ? 'Front · 1' : `#${activePhotoIdx + 1}`}/{draftPhotos.length}
                        </span>
                        {activePhoto.bgStatus === 'processing' && (
                          <span className="absolute top-2 right-2 px-2 py-0.5 rounded bg-[#1565C0] text-white text-[10px] font-bold flex items-center gap-1">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>AI BG...</span>
                          </span>
                        )}
                      </div>

                      {activePhoto.bgStatus === 'failed' && (
                        <div className="flex items-center justify-between gap-2 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] text-amber-950">
                          <span className="truncate font-semibold">
                            {activePhoto.bgError ||
                              (isHi ? 'BG रिमूव विफल (मूल सुरक्षित)' : 'BG cleanup failed (original kept)')}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleRetryDistributorPhotoBg(activePhoto.id)}
                            className="px-2.5 py-1 rounded-md bg-[#1565C0] text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Retry</span>
                          </button>
                        </div>
                      )}

                      {activePhoto.originalFile && (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div className="flex items-center gap-1">
                            {(['white', 'transparent', 'original'] as const).map((mode) => {
                              const disabled =
                                mode === 'transparent' && !activePhoto.cutoutPreviewUrl;
                              if (disabled) return null;
                              const active = activePhoto.bgChoice === mode;
                              return (
                                <button
                                  key={mode}
                                  type="button"
                                  onClick={() =>
                                    setDraftPhotos((prev) =>
                                      prev.map((p) =>
                                        p.id === activePhoto.id ? { ...p, bgChoice: mode } : p
                                      )
                                    )
                                  }
                                  className={`px-2.5 py-1 rounded-lg font-bold border cursor-pointer ${
                                    active
                                      ? 'bg-[#1565C0] text-white border-[#1565C0]'
                                      : 'bg-slate-50 text-slate-700 border-slate-200'
                                  }`}
                                >
                                  {mode === 'white'
                                    ? '#FFFFFF'
                                    : mode === 'transparent'
                                      ? 'Transparent PNG'
                                      : 'Original'}
                                </button>
                              );
                            })}
                          </div>
                          {draftPhotos.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setDraftPhotos((prev) =>
                                  prev.map((p) => ({
                                    ...p,
                                    bgChoice:
                                      activePhoto.bgChoice === 'transparent' &&
                                      !p.cutoutPreviewUrl
                                        ? 'white'
                                        : activePhoto.bgChoice,
                                  }))
                                )
                              }
                              className="text-[10px] font-bold text-[#1565C0] hover:underline cursor-pointer"
                            >
                              {isHi ? 'सभी फ़ोटो पर लागू करें' : 'Apply mode to all'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ) : null;
                })()}

                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {draftPhotos.map((p, idx) => (
                    <div
                      key={p.id}
                      onClick={() => setActivePhotoIdx(idx)}
                      className={`relative shrink-0 w-16 h-16 rounded-xl overflow-hidden border-2 bg-white cursor-pointer ${
                        idx === activePhotoIdx
                          ? 'border-[#1565C0] ring-2 ring-[#1565C0]/20'
                          : 'border-slate-200'
                      }`}
                    >
                      <img
                        src={getEffectiveDraftPhotoUrl(p)}
                        alt={`Wholesale photo ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                      {p.bgStatus === 'failed' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleRetryDistributorPhotoBg(p.id);
                          }}
                          className="absolute bottom-0 inset-x-0 bg-amber-600 text-white text-[8px] font-bold text-center py-0.5 cursor-pointer"
                        >
                          Retry BG
                        </button>
                      )}
                      {idx > 0 && p.bgStatus !== 'failed' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDraftPhotos((prev) => {
                              const copy = [...prev];
                              const [chosen] = copy.splice(idx, 1);
                              return [chosen, ...copy];
                            });
                            setActivePhotoIdx(0);
                          }}
                          className="absolute bottom-0 inset-x-0 bg-slate-900/75 text-white text-[8px] font-bold text-center py-0.5 cursor-pointer"
                        >
                          {isHi ? 'Front बनाएँ' : 'Front'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDraftPhotos((prev) => prev.filter((item) => item.id !== p.id));
                          setActivePhotoIdx((prevIdx) => Math.max(0, prevIdx - (idx <= prevIdx ? 1 : 0)));
                        }}
                        className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-slate-900/75 text-white flex items-center justify-center cursor-pointer"
                        aria-label={`Remove photo ${idx + 1}`}
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <label
                className={`min-h-[42px] px-3 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer ${
                  saving || draftPhotos.length >= 12 ? 'opacity-60 pointer-events-none' : ''
                }`}
              >
                <Camera className="w-4 h-4 shrink-0" />
                <span>{t('profile.takePhoto')}</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  disabled={saving || draftPhotos.length >= 12}
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      void handlePhotoFilesPicked(e.target.files, false);
                    }
                    e.currentTarget.value = '';
                  }}
                />
              </label>

              <label
                className={`min-h-[42px] px-3 rounded-xl border border-[#1565C0] bg-white hover:bg-[#EAF3FF] text-[#1565C0] font-bold text-xs flex items-center justify-center gap-2 cursor-pointer ${
                  saving || draftPhotos.length >= 12 ? 'opacity-60 pointer-events-none' : ''
                }`}
              >
                <ImageIcon className="w-4 h-4 shrink-0" />
                <span>
                  {draftPhotos.length > 0
                    ? isHi
                      ? `+ गैलरी से जोड़ें (${draftPhotos.length}/12)`
                      : `+ Add Gallery (${draftPhotos.length}/12)`
                    : isHi
                      ? 'गैलरी से 1–12 फ़ोटो चुनें'
                      : 'Gallery (1–12 Photos)'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={saving || draftPhotos.length >= 12}
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      void handlePhotoFilesPicked(e.target.files, false);
                    }
                    e.currentTarget.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          <div className="sm:col-span-2">
            <ProductGstCalculatorCard
              enteredPrice={wholesalePrice}
              onEnteredPriceChange={setWholesalePrice}
              gstPercent={gstPercent}
              onGstPercentChange={setGstPercent}
              gstInclusive={gstInclusive}
              onGstInclusiveChange={setGstInclusive}
              gstClassification={gstClassification}
              onGstClassificationChange={setGstClassification}
              hsnCode={hsnCode}
              onHsnCodeChange={setHsnCode}
              onGstManualSelect={() => {
                manualGstSelectedRef.current = true;
              }}
              productName={name}
              category={
                SHOP_CATEGORIES.find((c) => c.id === categoryId)?.displayValue || categoryId
              }
              brand={brand}
              priceLabel={
                gstInclusive
                  ? isHi
                    ? 'थोक मूल्य (GST सहित) *'
                    : 'Wholesale Selling Price (GST-Inclusive) *'
                  : isHi
                    ? 'मूल थोक मूल्य (GST से पहले) *'
                    : 'Wholesale Base Price (Excl. GST) *'
              }
              priceBadge={isHi ? 'स्वचालित B2B GST प्रणाली' : 'Auto B2B GST Engine'}
              extraFieldsSlot={
                <>
                  <label className="block">
                    <span className="sr-only">{isHi ? 'इकाई' : 'Unit'}</span>
                    <select
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-[#CFE2FF] bg-white focus:border-[#1565C0] text-sm font-semibold text-[#172B4D] outline-none"
                    >
                      {WHOLESALE_UNITS.map((u) => (
                        <option key={u} value={u}>
                          {getLocalizedUnitLabel(u, isHi)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="sr-only">{t('product.stockLabel')}</span>
                    <div className="flex items-center rounded-xl border border-[#CFE2FF] bg-white px-2.5">
                      <span className="text-[11px] font-semibold text-slate-500 mr-1.5 shrink-0">
                        {isHi ? 'स्टॉक:' : 'Stock:'}
                      </span>
                      <input
                        type="number"
                        min={0}
                        value={stock}
                        onChange={(e) => setStock(e.target.value)}
                        className="w-full py-2.5 text-sm font-bold text-[#172B4D] tabular-nums outline-none"
                      />
                    </div>
                  </label>
                </>
              }
            />
          </div>

          <label className="block">
            <span className="text-xs font-bold text-[#172B4D]">{t('dist.moqLabel')}</span>
            <input
              type="number"
              min={1}
              value={minOrderQty}
              onChange={(e) => setMinOrderQty(e.target.value)}
              className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#CFE2FF] bg-[#F7FAFF] focus:bg-white focus:border-[#1565C0] text-sm font-bold text-[#172B4D] tabular-nums outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-bold text-[#172B4D]">
              {isHi ? 'थोक विवरण / विशिष्टताएँ' : 'Wholesale Description / Specs'}
            </span>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                isHi
                  ? 'ग्रेड, थोक छूट स्लैब, डिलीवरी समय...'
                  : 'Grade, bulk discount slab, delivery lead time...'
              }
              className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#CFE2FF] bg-[#F7FAFF] focus:bg-white focus:border-[#1565C0] text-sm font-semibold text-[#172B4D] outline-none"
            />
          </label>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-bold text-[#172B4D] cursor-pointer">
          <input
            type="checkbox"
            checked={listed}
            onChange={(e) => setListed(e.target.checked)}
            className="w-4 h-4 accent-[#1565C0]"
          />
          <span>
            {isHi
              ? 'इस उत्पाद को विक्रेताओं के लिए लाइव दिखाएं (स्टॉक में / सूचीबद्ध)'
              : 'Show this product live to Retailers (In Stock / Listed)'}
          </span>
        </label>

        {errMsg && (
          <div
            role="alert"
            className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center justify-between gap-2"
          >
            <span className="break-words">{errMsg}</span>
            <button
              type="submit"
              disabled={saving}
              className="shrink-0 px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer disabled:opacity-60"
            >
              {isHi ? 'दोबारा प्रयास करें' : 'Retry'}
            </button>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="w-full min-h-[46px] rounded-2xl bg-gradient-to-r from-[#1565C0] to-[#0D47A1] hover:from-[#0D47A1] hover:to-[#0A3882] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shadow-sm"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          <span>
            {saving ? (
              uploadProgress
                ? `${isHi ? 'फ़ोटो अपलोड' : 'Uploading'} (${uploadProgress.done}/${uploadProgress.total})...`
                : isHi
                  ? 'सहेजा जा रहा है...'
                  : 'Saving...'
            ) : editingId
              ? t('product.updateBtn')
              : isHi
                ? 'थोक उत्पाद सहेजें'
                : 'Save Wholesale Product'}
          </span>
        </button>
      </form>

      {/* Catalog Items List */}
      <section className="bg-white rounded-3xl border border-[#CFE2FF] p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-base text-[#172B4D]">
            {isHi
              ? `मेरे थोक उत्पाद (${products.length})`
              : `My Wholesale Products (${products.length})`}
          </h3>
        </div>

        {products.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-600">
            {t('dist.noCatalogProducts')}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {products.map((p) => {
              const catObj = SHOP_CATEGORIES.find((c) => c.id === p.categoryId);
              const catText = catObj
                ? getLocalizedCategoryLabel(catObj, language).primary
                : p.categoryLabel;
              const pricing = resolveStoredProductGstPricing(p);
              const thumbUrl = p.photoUrl || p.photoUrls?.[0];
              const photoCount = Array.isArray(p.photoUrls) ? p.photoUrls.length : thumbUrl ? 1 : 0;
              return (
                <div
                  key={p.id}
                  className="rounded-2xl border border-[#CFE2FF] p-3.5 flex gap-3 justify-between items-start bg-white hover:border-[#1565C0] hover:bg-[#F7FAFF]/50 transition-colors"
                >
                  <div className="flex gap-3 min-w-0">
                    <div className="relative w-14 h-14 rounded-xl bg-[#EAF3FF] border border-[#BFDBFE] flex items-center justify-center shrink-0 overflow-hidden">
                      {thumbUrl ? (
                        <img src={thumbUrl} alt={p.name} className="w-full h-full object-cover" />
                      ) : (
                        <Package className="w-6 h-6 text-[#1565C0]" />
                      )}
                      {photoCount > 1 && (
                        <span className="absolute bottom-0 right-0 px-1 bg-slate-900/80 text-white text-[9px] font-bold rounded-tl tabular-nums">
                          {photoCount}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-bold text-sm text-[#172B4D] truncate">{p.name}</div>
                      <div className="text-[11px] text-slate-600 truncate">
                        {p.brand ? `${p.brand} · ` : ''}
                        {catText}
                        {p.hsnCode ? ` · HSN ${p.hsnCode}` : ''}
                      </div>
                      <div className="text-xs font-extrabold text-[#1565C0] tabular-nums">
                        ₹{pricing.finalPrice.toLocaleString('en-IN')} /{' '}
                        {getLocalizedUnitLabel(p.unit, isHi)} (Incl. {pricing.gstPercent}% GST) ·{' '}
                        {isHi ? 'स्टॉक:' : 'Stock:'} {p.stock}
                      </div>
                      <div className="text-[10px] text-slate-500 tabular-nums">
                        {isHi ? 'मूल कीमत' : 'Base'} ₹{pricing.basePrice.toLocaleString('en-IN')} + GST ₹
                        {pricing.gstAmount.toLocaleString('en-IN')} · {t('dist.moqLabel')}:{' '}
                        {p.minOrderQty || 1} ·{' '}
                        <span
                          className={
                            p.listed ? 'text-[#0D47A1] font-bold' : 'text-amber-700 font-bold'
                          }
                        >
                          {p.listed
                            ? isHi
                              ? 'लाइव'
                              : 'Live'
                            : isHi
                              ? 'छिपा हुआ'
                              : 'Hidden'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(p)}
                      className="p-2 rounded-xl bg-[#EAF3FF] hover:bg-[#DCEBFF] text-[#1565C0] cursor-pointer"
                      aria-label={t('shopDetails.editProduct')}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(p.id)}
                      className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                      aria-label={t('shopDetails.deleteProduct')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {confirmDeleteId && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
            <h3 className="font-display font-bold text-base text-slate-900">
              {isHi ? 'थोक उत्पाद हटाएं?' : 'Delete Wholesale Product?'}
            </h3>
            <p className="text-xs text-slate-600">
              {isHi
                ? 'क्या आप वाकई इस थोक उत्पाद को हटाना चाहते हैं?'
                : 'Are you sure you want to delete this wholesale product?'}
            </p>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = confirmDeleteId;
                  setConfirmDeleteId(null);
                  await onDeleteProduct(id);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
              >
                {t('projects.confirmDeleteBtn')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 6. Distributor Orders View
 * ========================================================================== */
function buildNextWholesaleTimeline(
  prev: WholesaleOrderTimelineStep[],
  nextStatus: WholesaleOrderStatus
): WholesaleOrderTimelineStep[] {
  const nowStr = new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const baseKeys: { key: WholesaleOrderTimelineStep['key']; label: string }[] = [
    { key: 'placed', label: 'New Order' },
    { key: 'accepted', label: 'Accepted' },
    { key: 'processing', label: 'Processing' },
    { key: 'dispatched', label: 'Dispatched' },
    { key: 'completed', label: 'Completed' },
  ];
  const orderIdx: Record<WholesaleOrderStatus, number> = {
    'New Order': 0,
    Accepted: 1,
    Processing: 2,
    Dispatched: 3,
    Completed: 4,
    Rejected: 0,
  };
  const targetIdx = orderIdx[nextStatus];
  return baseKeys.map((b, i) => {
    const old = prev.find((p) => p.key === b.key);
    return {
      key: b.key,
      label: b.label,
      completed: nextStatus !== 'Rejected' && i <= targetIdx,
      active: nextStatus !== 'Rejected' && i === targetIdx,
      timestamp:
        old?.timestamp || (nextStatus !== 'Rejected' && i === targetIdx ? nowStr : ''),
    };
  });
}

interface DistributorOrdersViewProps {
  orders: WholesaleOrder[];
  highlightedOrderId?: string | null;
  onUpdateStatus: (params: {
    order: WholesaleOrder;
    nextStatus: WholesaleOrderStatus;
    nextTimeline: WholesaleOrderTimelineStep[];
    dispatchNote?: string;
  }) => Promise<void>;
}

export const DistributorOrdersView: React.FC<DistributorOrdersViewProps> = ({
  orders,
  highlightedOrderId,
  onUpdateStatus,
}) => {
  const { t, language, isHi } = useLanguage();
  const [statusTab, setStatusTab] = useState<'All' | WholesaleOrderStatus>('All');
  const [noteByOrderId, setNoteByOrderId] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!highlightedOrderId) return;
    setStatusTab('All');
    const timer = window.setTimeout(() => {
      const el = document.getElementById(`wholesale-order-${highlightedOrderId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [highlightedOrderId]);

  const tabs: ('All' | WholesaleOrderStatus)[] = [
    'All',
    'New Order',
    'Accepted',
    'Processing',
    'Dispatched',
    'Completed',
    'Rejected',
  ];

  const filtered = useMemo(
    () =>
      statusTab === 'All'
        ? orders
        : orders.filter((o) => o.status === statusTab),
    [orders, statusTab]
  );

  const handleTransition = async (order: WholesaleOrder, nextStatus: WholesaleOrderStatus) => {
    setBusyId(order.id);
    try {
      await onUpdateStatus({
        order,
        nextStatus,
        nextTimeline: buildNextWholesaleTimeline(order.timeline, nextStatus),
        dispatchNote: noteByOrderId[order.id]?.trim() || order.dispatchNote,
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4 text-[#172B4D]">
      <div className="flex flex-wrap gap-1.5 bg-white p-2 rounded-2xl border border-[#CFE2FF] shadow-sm">
        {tabs.map((tb) => {
          const cnt =
            tb === 'All'
              ? orders.length
              : orders.filter((o) => o.status === tb).length;
          const tabLabel =
            tb === 'All' ? t('common.all') : translateWholesaleOrderStatus(tb, language);
          return (
            <button
              key={tb}
              type="button"
              onClick={() => setStatusTab(tb)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                statusTab === tb
                  ? 'bg-[#1565C0] text-white shadow-xs'
                  : 'bg-[#F7FAFF] text-[#172B4D] hover:bg-[#EAF3FF]'
              }`}
            >
              {tabLabel} ({cnt})
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-3xl border border-[#CFE2FF] p-8 text-center text-xs text-slate-600 shadow-sm">
          <ClipboardList className="w-8 h-8 text-[#93C5FD] mx-auto mb-2" />
          {statusTab === 'All'
            ? t('dist.noOrders')
            : isHi
              ? `"${translateWholesaleOrderStatus(statusTab, language)}" में कोई थोक ऑर्डर नहीं है।`
              : `No wholesale orders in "${statusTab}".`}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((order) => {
            const isHighlighted = highlightedOrderId === order.id;
            return (
            <div
              key={order.id}
              id={`wholesale-order-${order.id}`}
              className={`bg-white rounded-3xl border p-4 sm:p-5 shadow-sm space-y-3 transition-all ${
                isHighlighted
                  ? 'border-[#1565C0] ring-2 ring-[#1565C0]/30 bg-[#F4F9FF]'
                  : 'border-[#CFE2FF]'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-[#EAF3FF]">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono-num font-bold text-sm text-[#172B4D]">
                      {order.id}
                    </span>
                    {isHighlighted && (
                      <span className="px-2 py-0.5 rounded-md bg-[#1565C0] text-white text-[10px] font-bold">
                        {isHi ? 'नोटिफिकेशन से खुला' : 'Opened from Alert'}
                      </span>
                    )}
                    <span
                      className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${
                        order.status === 'Completed'
                          ? 'bg-[#EAF3FF] text-[#0D47A1] border border-[#BFDBFE]'
                          : order.status === 'Rejected'
                            ? 'bg-rose-100 text-rose-700'
                            : order.status === 'New Order'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-[#1565C0]/10 text-[#1565C0]'
                      }`}
                    >
                      {translateWholesaleOrderStatus(order.status, language)}
                    </span>
                    <span className="text-[11px] text-slate-500">{order.createdAt}</span>
                  </div>
                  <div className="text-xs font-bold text-[#172B4D] mt-1">
                    {order.shopName} · {t('shopDetails.ownerLabel', { name: order.shopOwnerName })} (
                    {order.retailerPhone})
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {order.shopCategory} · {t('common.delivery')}: {order.deliveryAddress}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-display font-extrabold text-lg text-[#1565C0] tabular-nums">
                    ₹{order.totalAmount.toLocaleString('en-IN')}
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums">
                    {t('common.subtotal')} ₹{order.subtotal.toLocaleString('en-IN')} +{' '}
                    {order.taxType === 'IGST'
                      ? `IGST ₹${(order.igstAmount ?? order.gstAmount).toLocaleString('en-IN')}`
                      : `CGST ₹${(order.cgstAmount ?? order.gstAmount / 2).toLocaleString('en-IN')} + SGST ₹${(order.sgstAmount ?? order.gstAmount - order.gstAmount / 2).toLocaleString('en-IN')}`}
                  </div>
                  {order.placeOfSupplyState && (
                    <div className="text-[10px] text-slate-400">
                      {isHi ? 'आपूर्ति स्थान:' : 'Place of Supply:'} {order.placeOfSupplyState}
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-2xl bg-[#F7FAFF] border border-[#EAF3FF] p-3 space-y-1">
                {order.items.map((item) => (
                  <div
                    key={item.productId}
                    className="flex items-center justify-between text-xs text-[#172B4D]"
                  >
                    <span>
                      <strong>{item.name}</strong> ({item.quantity}{' '}
                      {getLocalizedUnitLabel(item.unit, isHi)} × ₹{item.wholesalePrice} +{' '}
                      {item.gstPercent}% GST)
                    </span>
                    <span className="font-bold tabular-nums">
                      ₹{item.lineTotal.toLocaleString('en-IN')}
                    </span>
                  </div>
                ))}
              </div>

              {order.orderNote && (
                <div className="text-xs text-[#172B4D] bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl">
                  {t('dist.orderNoteLabel')}: {order.orderNote}
                </div>
              )}

              {!(order.status === 'Completed' || order.status === 'Rejected') && (
                <div className="space-y-2 pt-1">
                  <input
                    type="text"
                    value={noteByOrderId[order.id] ?? order.dispatchNote ?? ''}
                    onChange={(e) =>
                      setNoteByOrderId((prev) => ({ ...prev, [order.id]: e.target.value }))
                    }
                    placeholder={t('dist.dispatchNotePh')}
                    className="w-full px-3 py-2 rounded-xl border border-[#CFE2FF] bg-[#F7FAFF] focus:bg-white focus:border-[#1565C0] text-xs font-semibold text-[#172B4D] outline-none"
                  />

                  <div className="flex flex-wrap gap-2">
                    {order.status === 'New Order' && (
                      <>
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => void handleTransition(order, 'Accepted')}
                          className="px-4 py-2 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{t('orders.acceptBtn')}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => void handleTransition(order, 'Rejected')}
                          className="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>{t('admin.rejectBtn')}</span>
                        </button>
                      </>
                    )}
                    {order.status === 'Accepted' && (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => void handleTransition(order, 'Processing')}
                        className="px-4 py-2 rounded-xl bg-[#0D47A1] hover:bg-[#0A3882] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                      >
                        {isHi ? 'प्रोसेसिंग शुरू करें' : 'Start Processing'}
                      </button>
                    )}
                    {order.status === 'Processing' && (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => void handleTransition(order, 'Dispatched')}
                        className="px-4 py-2 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        <span>{isHi ? 'प्रेषित चिह्नित करें' : 'Mark Dispatched'}</span>
                      </button>
                    )}
                    {order.status === 'Dispatched' && (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => void handleTransition(order, 'Completed')}
                        className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#1565C0] to-[#0D47A1] hover:from-[#0D47A1] hover:to-[#0A3882] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{isHi ? 'पूर्ण चिह्नित करें' : 'Mark Completed'}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 7. Distributor Business Profile (Professional Header, KPI Dashboard & Sections)
 * ========================================================================== */
export interface DistributorPayoutInfo {
  bankAccount: string;
  ifscCode: string;
  upiId: string;
  panNumber: string;
}

interface DistributorProfileViewProps {
  distributor: Distributor | null;
  matchingRetailersCount?: number;
  productsCount?: number;
  orders?: WholesaleOrder[];
  payoutInfo?: DistributorPayoutInfo;
  onNavigate?: (
    screen:
      | 'distributor-dashboard'
      | 'distributor-catalog'
      | 'distributor-orders'
      | 'distributor-register'
  ) => void;
  onUpdate: (updated: Distributor, payoutPatch?: DistributorPayoutInfo) => Promise<void>;
  onSubmitComplaint?: (payload: {
    complaintId?: string;
    category: CustomerComplaint['category'];
    subject: string;
    message: string;
    orderId?: string;
  }) => Promise<string | void>;
  onSignOut: () => void;
}

type DistributorProfileSheet =
  | 'business'
  | 'categories'
  | 'orders'
  | 'bank'
  | 'gst'
  | 'notifications'
  | 'support'
  | null;

export const DistributorProfileView: React.FC<DistributorProfileViewProps> = ({
  distributor,
  matchingRetailersCount = 0,
  productsCount = 0,
  orders = [],
  payoutInfo,
  onNavigate,
  onUpdate,
  onSubmitComplaint,
  onSignOut,
}) => {
  const { t, language, languageInfo, isHi, openLanguageSelector } = useLanguage();

  // Photo upload & crop state
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const [photoLoadError, setPhotoLoadError] = useState(false);
  const [showPhotoSourceSheet, setShowPhotoSourceSheet] = useState(false);
  const [confirmRemovePhoto, setConfirmRemovePhoto] = useState(false);
  const [pendingCropFile, setPendingCropFile] = useState<File | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState('');

  // Modal & sheet state
  const [activeSheet, setActiveSheet] = useState<DistributorProfileSheet>(null);
  const [showEditModal, setShowEditModal] = useState(false);

  // Business / Edit Profile form states
  const [fullName, setFullName] = useState(distributor?.fullName || '');
  const [companyName, setCompanyName] = useState(distributor?.companyName || '');
  const [mobile, setMobile] = useState(distributor?.mobile || '');
  const [email, setEmail] = useState(distributor?.email || '');
  const [gstNumber, setGstNumber] = useState(distributor?.gstNumber || '');
  const [panNumber, setPanNumber] = useState(payoutInfo?.panNumber || '');
  const [villageLocality, setVillageLocality] = useState(distributor?.villageLocality || '');
  const [town, setTown] = useState(distributor?.town || '');
  const [tehsil, setTehsil] = useState(distributor?.tehsil || '');
  const [city, setCity] = useState(distributor?.city || '');
  const [district, setDistrict] = useState(distributor?.district || '');
  const [state, setState] = useState(distributor?.state || '');
  const [pincode, setPincode] = useState(distributor?.pincode || '');
  const [officeAddress, setOfficeAddress] = useState(distributor?.officeAddress || '');
  const [lat, setLat] = useState(distributor?.lat || 0);
  const [lng, setLng] = useState(distributor?.lng || 0);
  const [locationSource, setLocationSource] = useState<Distributor['locationSource']>(
    distributor?.locationSource
  );
  const [categories, setCategories] = useState<string[]>(distributor?.categories || []);
  const [active, setActive] = useState(distributor?.active ?? true);

  // Payment & Bank form states
  const [bankAccount, setBankAccount] = useState(payoutInfo?.bankAccount || '');
  const [ifscCode, setIfscCode] = useState(payoutInfo?.ifscCode || '');
  const [upiId, setUpiId] = useState(payoutInfo?.upiId || '');

  // Notification toggle preferences
  const [notifWholesaleOrders, setNotifWholesaleOrders] = useState(true);
  const [notifRetailerUpdates, setNotifRetailerUpdates] = useState(true);

  // Support complaint states
  const [cmpCategory, setCmpCategory] = useState<CustomerComplaint['category']>('order');
  const [cmpOrderId, setCmpOrderId] = useState('');
  const [cmpSubject, setCmpSubject] = useState('');
  const [cmpMessage, setCmpMessage] = useState('');
  const [cmpBusy, setCmpBusy] = useState(false);
  const [cmpError, setCmpError] = useState('');
  const [cmpNotice, setCmpNotice] = useState('');
  const pendingComplaintIdRef = useRef<string>(
    `cmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  );

  // Saving & feedback states
  const [saving, setSaving] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [formMsg, setFormMsg] = useState('');
  const [formErr, setFormErr] = useState('');

  const syncFormFromProps = () => {
    if (!distributor) return;
    setFullName(distributor.fullName || '');
    setCompanyName(distributor.companyName || '');
    setMobile(distributor.mobile || '');
    setEmail(distributor.email || '');
    setGstNumber(distributor.gstNumber || '');
    setVillageLocality(distributor.villageLocality || '');
    setTown(distributor.town || '');
    setTehsil(distributor.tehsil || '');
    setCity(distributor.city || '');
    setDistrict(distributor.district || '');
    setState(distributor.state || '');
    setPincode(distributor.pincode || '');
    setOfficeAddress(distributor.officeAddress || '');
    setLat(distributor.lat || 0);
    setLng(distributor.lng || 0);
    setLocationSource(distributor.locationSource);
    setCategories(distributor.categories || []);
    setActive(distributor.active ?? true);
    setBankAccount(payoutInfo?.bankAccount || '');
    setIfscCode(payoutInfo?.ifscCode || '');
    setUpiId(payoutInfo?.upiId || '');
    setPanNumber(payoutInfo?.panNumber || '');
    setFormErr('');
    setFormMsg('');
  };

  useEffect(() => {
    syncFormFromProps();
    setPhotoLoadError(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [distributor, payoutInfo]);

  const totalBusinessValue = useMemo(
    () =>
      orders
        .filter((o) => o.status !== 'Rejected')
        .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0),
    [orders]
  );

  if (!distributor) {
    return (
      <div className="max-w-xl mx-auto">
        <div className="bg-white rounded-3xl border border-[#CFE2FF] p-6 shadow-sm text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-[#EAF3FF] border border-[#CFE2FF] text-[#1565C0] flex items-center justify-center mx-auto">
            <Building2 className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display font-extrabold text-lg text-[#172B4D]">
              {isHi ? 'वितरक प्रोफ़ाइल अभी पूरी नहीं हुई है' : 'Distributor Profile Not Set Up Yet'}
            </h2>
            <p className="text-xs text-slate-600">
              {isHi
                ? 'थोक विक्रेताओं से जुड़ने के लिए अपनी कंपनी का विवरण, जिला और आपूर्ति श्रेणियाँ दर्ज करें।'
                : 'Complete your company details, district location, and supply categories to connect with retailers.'}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 justify-center">
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('distributor-register')}
                className="px-5 py-3 rounded-2xl bg-gradient-to-r from-[#1565C0] to-[#0D47A1] text-white text-sm font-bold cursor-pointer shadow-sm"
              >
                {isHi ? 'वितरक पंजीकरण पूरा करें' : 'Complete Distributor Registration'}
              </button>
            )}
            <button
              type="button"
              onClick={onSignOut}
              className="px-5 py-3 rounded-2xl border border-[#CFE2FF] text-[#172B4D] hover:bg-[#F7FAFF] text-sm font-bold cursor-pointer inline-flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              <span>{t('profile.signOutBtn')}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const normalizedCategories = normalizeCategoryIds(distributor.categories);
  const kycStatus: 'verified' | 'pending' | 'rejected' =
    distributor.kycStatus || (distributor.verified ? 'verified' : 'pending');
  const isVerifiedKyc = kycStatus === 'verified' || distributor.verified;
  const kycLabel = translateKycStatus(kycStatus, language);
  const roleLabel = translateRoleLabel('distributor', language);
  const accountLabel = translateAccountStatus(distributor.accountStatus || 'active', language);
  const authenticLocation = formatAuthenticLocationLabel(
    {
      villageLocality: distributor.villageLocality,
      town: distributor.town,
      city: distributor.city,
      tehsil: distributor.tehsil,
      district: distributor.district,
      state: distributor.state,
      pincode: distributor.pincode,
      country: distributor.country || 'India',
    },
    { includePincode: true }
  );

  // Photo handlers
  const handlePhotoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setShowPhotoSourceSheet(false);
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setPhotoError(isHi ? 'कृपया केवल मान्य छवि फ़ाइल चुनें।' : 'Please select a valid image file.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setPhotoError(
        isHi
          ? 'छवि फ़ाइल बहुत बड़ी है। कृपया 15 MB से कम की फ़ोटो चुनें।'
          : 'Image file is too large. Please select a photo under 15 MB.'
      );
      return;
    }
    setPhotoError('');
    setPendingCropFile(file);
  };

  const handleConfirmCroppedPhoto = async (result: CroppedPhotoResult) => {
    setPhotoBusy(true);
    setPhotoError('');
    try {
      let nextPhotoUrl = result.dataUrl;
      const targetOwnerUid = distributor.ownerUid || auth.currentUser?.uid || '';
      if (targetOwnerUid) {
        const uploaded = await uploadEntityProfilePhotoToStorage({
          entityType: 'distributor',
          entityId: distributor.id,
          ownerUid: targetOwnerUid,
          kind: 'logo',
          blob: result.blob,
          fallbackDataUrl: result.dataUrl,
        });
        nextPhotoUrl = uploaded.photoUrl;
      }
      setPhotoLoadError(false);
      await onUpdate({ ...distributor, photoUrl: nextPhotoUrl });
      setPendingCropFile(null);
    } catch (err) {
      console.error('[OPM Distributor Profile Photo Error]', err);
      setPhotoError(
        formatStorageUploadError(err) ||
          formatFirestorePermissionError(err) ||
          (isHi ? 'प्रोफ़ाइल फ़ोटो सहेजा नहीं जा सका।' : 'Unable to save profile photo.')
      );
      throw err;
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleConfirmRemovePhoto = async () => {
    setPhotoBusy(true);
    setPhotoError('');
    try {
      if (distributor.ownerUid && auth.currentUser?.uid === distributor.ownerUid) {
        await deleteCustomerProfilePhotoFromStorage(distributor.ownerUid);
      }
      setPhotoLoadError(false);
      await onUpdate({ ...distributor, photoUrl: '' });
      setConfirmRemovePhoto(false);
    } catch (err) {
      setPhotoError(
        formatFirestorePermissionError(err) ||
          (isHi ? 'प्रोफ़ाइल फ़ोटो हटाया नहीं जा सका।' : 'Unable to remove profile photo.')
      );
    } finally {
      setPhotoBusy(false);
    }
  };

  // Location helpers inside Edit Modal
  const handleDetectGpsForEdit = async () => {
    setFormErr('');
    setGpsBusy(true);
    try {
      const gps = await getCurrentBrowserGps();
      setLat(gps.lat);
      setLng(gps.lng);
      setLocationSource('gps');
      try {
        const rev = await reverseGeocodeViaServer(gps.lat, gps.lng);
        if (rev.city || rev.district) {
          setCity(rev.city || rev.district || '');
        }
        if (rev.district) setDistrict(rev.district);
        if (rev.state) setState(rev.state);
        if (rev.pincode) setPincode(rev.pincode);
        if (rev.formattedAddress || rev.addressLine1) {
          setOfficeAddress(rev.formattedAddress || rev.addressLine1);
        }
      } catch {
        // Keep coordinates even if reverse lookup fails
      }
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : t('profile.gpsDetectErr'));
    } finally {
      setGpsBusy(false);
    }
  };

  const handlePickSuggestionForEdit = (item: AddressSuggestion) => {
    if (isValidLatLng(item.lat, item.lng)) {
      setLat(item.lat);
      setLng(item.lng);
      setLocationSource('geocoded-address');
    }
    if (item.city || item.district) {
      setCity(item.city || item.district || '');
    }
    if (item.district) setDistrict(item.district);
    if (item.state) setState(item.state);
    if (item.pincode) setPincode(item.pincode);
    if (item.formatted || item.addressLine1) {
      setOfficeAddress(item.formatted || item.addressLine1);
    }
  };

  // Persist helper for full Edit Profile modal
  const handleSaveFullProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr('');
    setFormMsg('');

    if (fullName.trim().length < 2) {
      setFormErr(isHi ? 'पूरा नाम कम से कम 2 अक्षरों का होना चाहिए।' : 'Full Name must be at least 2 characters.');
      return;
    }
    if (companyName.trim().length < 2) {
      setFormErr(isHi ? 'कंपनी का नाम आवश्यक है।' : 'Company Name is required.');
      return;
    }
    if (mobile.trim().length < 6) {
      setFormErr(isHi ? 'मान्य मोबाइल नंबर दर्ज करें।' : 'Valid Mobile Number is required.');
      return;
    }
    if (district.trim().length < 2 || state.trim().length < 2) {
      setFormErr(isHi ? 'जिला और राज्य आवश्यक हैं।' : 'District and State are required.');
      return;
    }
    if (officeAddress.trim().length < 3) {
      setFormErr(isHi ? 'पूरा व्यवसाय पता दर्ज करें।' : 'Full Office / Warehouse Address is required.');
      return;
    }
    if (pincode.trim() && !/^[1-9]\d{5}$/.test(pincode.trim())) {
      setFormErr(isHi ? 'यदि पिन कोड दर्ज करें तो 6 अंकों का मान्य पिन कोड दें।' : 'Optional PIN Code must be 6 digits if provided.');
      return;
    }
    const normCats = normalizeCategoryIds(categories);
    if (normCats.length === 0) {
      setFormErr(
        isHi ? 'कृपया कम से कम 1 आपूर्ति श्रेणी चुनें।' : 'Please select at least 1 supply category.'
      );
      return;
    }

    setSaving(true);
    try {
      const updatedDistributor: Distributor = {
        ...distributor,
        fullName: fullName.trim(),
        companyName: companyName.trim(),
        mobile: mobile.trim(),
        email: email.trim(),
        gstNumber: gstNumber.trim().toUpperCase(),
        villageLocality: villageLocality.trim() || undefined,
        town: town.trim() || undefined,
        tehsil: tehsil.trim() || undefined,
        city: city.trim() || town.trim() || villageLocality.trim() || district.trim(),
        district: district.trim(),
        state: state.trim(),
        pincode: pincode.trim(),
        officeAddress: officeAddress.trim(),
        lat,
        lng,
        locationSource,
        categories: normCats,
        categoryLabels: resolveCategoryLabels(normCats),
        active,
      };
      const payoutPatch: DistributorPayoutInfo = {
        bankAccount: bankAccount.trim(),
        ifscCode: ifscCode.trim().toUpperCase(),
        upiId: upiId.trim(),
        panNumber: panNumber.trim().toUpperCase(),
      };
      await onUpdate(updatedDistributor, payoutPatch);
      setShowEditModal(false);
    } catch (err) {
      setFormErr(
        formatFirestorePermissionError(err) ||
          (isHi ? 'प्रोफ़ाइल सहेजी नहीं जा सकी।' : 'Failed to save distributor profile.')
      );
    } finally {
      setSaving(false);
    }
  };

  // Persist helper for Supply Categories sheet
  const handleSaveCategoriesSheet = async () => {
    setFormErr('');
    setFormMsg('');
    const normCats = normalizeCategoryIds(categories);
    if (normCats.length === 0) {
      setFormErr(
        isHi ? 'कृपया कम से कम 1 आपूर्ति श्रेणी चुनें।' : 'Please select at least 1 supply category.'
      );
      return;
    }
    setSaving(true);
    try {
      await onUpdate({
        ...distributor,
        categories: normCats,
        categoryLabels: resolveCategoryLabels(normCats),
      });
      setFormMsg(
        isHi
          ? 'आपूर्ति श्रेणियाँ अपडेट हो गईं! मिलान वाले विक्रेता रीफ़्रेश हो गए।'
          : 'Supply categories updated! Connected retailers refreshed.'
      );
    } catch (err) {
      setFormErr(
        formatFirestorePermissionError(err) ||
          (isHi ? 'श्रेणियाँ सहेजी नहीं जा सकीं।' : 'Unable to save categories.')
      );
    } finally {
      setSaving(false);
    }
  };

  // Persist helper for Payment & Bank Details or GST/PAN sheets
  const handleSavePayoutAndTax = async (e: React.FormEvent, mode: 'bank' | 'gst') => {
    e.preventDefault();
    setFormErr('');
    setFormMsg('');
    setSaving(true);
    try {
      const updatedDist: Distributor =
        mode === 'gst'
          ? { ...distributor, gstNumber: gstNumber.trim().toUpperCase() }
          : distributor;
      const payoutPatch: DistributorPayoutInfo = {
        bankAccount: bankAccount.trim(),
        ifscCode: ifscCode.trim().toUpperCase(),
        upiId: upiId.trim(),
        panNumber: panNumber.trim().toUpperCase(),
      };
      await onUpdate(updatedDist, payoutPatch);
      setFormMsg(
        mode === 'bank'
          ? isHi
            ? 'भुगतान और बैंक विवरण सहेजे गए।'
            : 'Payment & bank details saved successfully.'
          : isHi
            ? 'जीएसटी और दस्तावेज़ विवरण सहेजे गए।'
            : 'GST & document details saved successfully.'
      );
    } catch (err) {
      setFormErr(
        formatFirestorePermissionError(err) ||
          (isHi ? 'विवरण सहेजा नहीं जा सका।' : 'Unable to save details.')
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAcceptingOrders = async (nextActive: boolean) => {
    setActive(nextActive);
    setSaving(true);
    setFormErr('');
    setFormMsg('');
    try {
      await onUpdate({ ...distributor, active: nextActive });
      setFormMsg(
        nextActive
          ? isHi
            ? 'अब आप विक्रेताओं से थोक ऑर्डर स्वीकार कर रहे हैं।'
            : 'Now accepting wholesale orders from retailers.'
          : isHi
            ? 'थोक ऑर्डर स्वीकार करना अस्थायी रूप से रोका गया है।'
            : 'Wholesale order intake paused.'
      );
    } catch (err) {
      setActive(distributor.active);
      setFormErr(
        formatFirestorePermissionError(err) ||
          (isHi ? 'स्थिति अपडेट नहीं हो सकी।' : 'Unable to update active status.')
      );
    } finally {
      setSaving(false);
    }
  };

  // 10 clickable business profile sections
  const profileMenuRows: Array<{
    key: string;
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    subLabel?: string;
    badge?: string;
    badgeTone?: 'blue' | 'amber' | 'rose';
    onClick: () => void;
  }> = [
    {
      key: 'business',
      icon: Building2,
      label: isHi ? 'मेरा व्यवसाय विवरण' : 'My Business Details',
      subLabel: authenticLocation || `${distributor.district}, ${distributor.state}`,
      onClick: () => {
        syncFormFromProps();
        setActiveSheet('business');
      },
    },
    {
      key: 'categories',
      icon: LayoutGrid,
      label: isHi ? 'मेरी आपूर्ति श्रेणियाँ' : 'My Supply Categories',
      subLabel:
        normalizedCategories
          .slice(0, 2)
          .map((catId) => {
            const def = findCategoryDefinition(catId);
            return def ? getLocalizedCategoryLabel(def, language).primary : catId;
          })
          .join(', ') + (normalizedCategories.length > 2 ? ` +${normalizedCategories.length - 2}` : ''),
      badge: `${normalizedCategories.length}`,
      badgeTone: 'blue',
      onClick: () => {
        syncFormFromProps();
        setActiveSheet('categories');
      },
    },
    {
      key: 'products',
      icon: Package,
      label: isHi ? 'मेरे उत्पाद' : 'My Products',
      subLabel: isHi ? 'थोक कैटलॉग और स्टॉक प्रबंधित करें' : 'Manage wholesale catalog & stock',
      badge: `${productsCount}`,
      badgeTone: 'blue',
      onClick: () => onNavigate?.('distributor-catalog'),
    },
    {
      key: 'retailers',
      icon: Store,
      label: isHi ? 'मेरे विक्रेता' : 'My Retailers',
      subLabel: isHi ? 'जिले के स्वीकृत विक्रेता देखें' : 'View approved retailers in service area',
      badge: `${matchingRetailersCount}`,
      badgeTone: 'blue',
      onClick: () => onNavigate?.('distributor-dashboard'),
    },
    {
      key: 'orders',
      icon: ClipboardList,
      label: isHi ? 'मेरे ऑर्डर' : 'My Orders',
      subLabel: isHi ? 'थोक ऑर्डर और डिस्पैच स्थिति' : 'Wholesale orders & dispatch status',
      badge: `${orders.length}`,
      badgeTone: 'blue',
      onClick: () => {
        syncFormFromProps();
        setActiveSheet('orders');
      },
    },
    {
      key: 'bank',
      icon: Landmark,
      label: isHi ? 'भुगतान और बैंक विवरण' : 'Payment & Bank Details',
      subLabel: payoutInfo?.bankAccount
        ? `A/C ••••${payoutInfo.bankAccount.slice(-4)}${payoutInfo.upiId ? ` · ${payoutInfo.upiId}` : ''}`
        : isHi
          ? 'बैंक खाता, आईएफएससी और यूपीआई जोड़ें'
          : 'Add Bank Account, IFSC & UPI ID',
      onClick: () => {
        syncFormFromProps();
        setActiveSheet('bank');
      },
    },
    {
      key: 'gst',
      icon: FileText,
      label: isHi ? 'जीएसटी और दस्तावेज़' : 'GST & Documents',
      subLabel: distributor.gstNumber
        ? `${t('bill.gstinLabel')}: ${distributor.gstNumber}`
        : isHi
          ? 'जीएसटीआईएन, पैन और सत्यापन स्थिति'
          : 'GSTIN, PAN & KYC verification status',
      badge: kycLabel,
      badgeTone: kycStatus === 'rejected' ? 'rose' : isVerifiedKyc ? 'blue' : 'amber',
      onClick: () => {
        syncFormFromProps();
        setActiveSheet('gst');
      },
    },
    {
      key: 'notifications',
      icon: Bell,
      label: isHi ? 'सूचनाएँ और भाषा' : 'Notifications & Language',
      subLabel: `${t('profile.languageRowTitle')}: ${languageInfo.nativeName}`,
      badge: languageInfo.nativeName,
      badgeTone: 'blue',
      onClick: () => {
        syncFormFromProps();
        setActiveSheet('notifications');
      },
    },
    {
      key: 'support',
      icon: Headphones,
      label: isHi ? 'सहायता और समर्थन' : 'Help & Support',
      subLabel: isHi ? 'हेल्पडेस्क और सहायता टिकट दर्ज करें' : 'Helpdesk & raise support ticket',
      onClick: () => {
        setCmpError('');
        setCmpNotice('');
        setActiveSheet('support');
      },
    },
    {
      key: 'edit-profile',
      icon: Edit3,
      label: t('profile.editBtn'),
      subLabel: isHi ? 'कंपनी, पता, संपर्क और श्रेणियाँ संपादित करें' : 'Update company, location, contact & categories',
      onClick: () => {
        syncFormFromProps();
        setShowEditModal(true);
      },
    },
  ];

  return (
    <div className="max-w-xl mx-auto space-y-4">
      <div className="bg-white rounded-3xl border border-[#CFE2FF] overflow-hidden shadow-sm">
        {/* Top Premium Blue Business Banner */}
        <div className="h-20 bg-gradient-to-r from-[#0D47A1] via-[#1565C0] to-[#1E88E5] relative">
          <div className="absolute inset-0 opacity-20 bg-[radial-gradient(circle_at_top_right,#FFFFFF,transparent_60%)]" />
          <div className="relative px-5 pt-3.5 flex items-center justify-between text-white">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/15 backdrop-blur-sm border border-white/25 text-[11px] font-bold">
              <Building2 className="w-3.5 h-3.5" />
              <span>{roleLabel}</span>
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                kycStatus === 'rejected'
                  ? 'bg-rose-600 text-white border-rose-300'
                  : isVerifiedKyc
                    ? 'bg-white text-[#0D47A1] border-white'
                    : 'bg-amber-400 text-[#172B4D] border-amber-200'
              }`}
            >
              {kycStatus === 'rejected' ? (
                <XCircle className="w-3.5 h-3.5" />
              ) : isVerifiedKyc ? (
                <BadgeCheck className="w-3.5 h-3.5 text-[#1565C0]" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5" />
              )}
              <span>{kycLabel}</span>
            </span>
          </div>
        </div>

        <div className="px-5 sm:px-6 pb-6">
          {/* Profile Header: Avatar, Full Name, Company, Mobile, Location, GSTIN */}
          <div className="flex flex-col items-center text-center -mt-12 relative z-10">
            <div className="relative">
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => {
                  setPhotoError('');
                  setShowPhotoSourceSheet(true);
                }}
                className="relative w-24 h-24 rounded-full overflow-hidden border-4 border-white ring-2 ring-[#CFE2FF] shadow-md bg-[#EAF3FF] cursor-pointer block"
                aria-label={distributor.photoUrl ? t('profile.changePhoto') : t('profile.addPhoto')}
              >
                {distributor.photoUrl && !photoLoadError ? (
                  <img
                    src={distributor.photoUrl}
                    alt={distributor.companyName || distributor.fullName}
                    referrerPolicy="no-referrer"
                    decoding="async"
                    onError={() => setPhotoLoadError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <UserPortrait name={distributor.fullName || distributor.companyName} />
                )}

                {photoBusy && (
                  <div className="absolute inset-0 bg-slate-900/50 flex items-center justify-center">
                    <Loader2 className="w-6 h-6 animate-spin text-white" />
                  </div>
                )}
              </button>

              <button
                type="button"
                disabled={photoBusy}
                onClick={() => {
                  setPhotoError('');
                  setShowPhotoSourceSheet(true);
                }}
                className="absolute -bottom-0.5 -right-0.5 w-8 h-8 rounded-full bg-[#1565C0] hover:bg-[#0D47A1] text-white border-2 border-white shadow-md flex items-center justify-center cursor-pointer disabled:opacity-60"
                aria-label={distributor.photoUrl ? t('profile.changePhoto') : t('profile.addPhoto')}
              >
                <Camera className="w-4 h-4" />
              </button>
            </div>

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

            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => {
                  setPhotoError('');
                  setShowPhotoSourceSheet(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#EAF3FF] hover:bg-[#DCEBFF] border border-[#CFE2FF] text-[#1565C0] text-[11px] font-bold cursor-pointer disabled:opacity-60"
              >
                <Camera className="w-3 h-3" />
                <span>{distributor.photoUrl ? t('profile.changePhoto') : t('profile.addPhoto')}</span>
              </button>
              {distributor.photoUrl && (
                <button
                  type="button"
                  disabled={photoBusy}
                  onClick={() => {
                    setPhotoError('');
                    setConfirmRemovePhoto(true);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-bold cursor-pointer disabled:opacity-60"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{t('common.delete')}</span>
                </button>
              )}
            </div>

            {photoError && (
              <p className="mt-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-xl max-w-sm">
                {photoError}
              </p>
            )}

            <h2 className="font-display font-extrabold text-xl text-[#172B4D] mt-3">
              {distributor.fullName}
            </h2>
            <p className="text-sm font-bold text-[#0D47A1] mt-0.5">
              {distributor.companyName}
            </p>

            {/* Quick Contact, Location & GSTIN Summary Chips */}
            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5 text-xs">
              {distributor.mobile && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#F7FAFF] border border-[#CFE2FF] text-[#172B4D] font-bold tabular-nums">
                  <Phone className="w-3 h-3 text-[#1565C0]" />
                  <span>{distributor.mobile}</span>
                </span>
              )}
              {(authenticLocation || distributor.district) && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#EAF3FF] border border-[#BFDBFE] text-[#0D47A1] font-bold">
                  <MapPin className="w-3 h-3 text-[#1565C0]" />
                  <span>{authenticLocation || `${distributor.district}, ${distributor.state}`}</span>
                </span>
              )}
              {distributor.gstNumber && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#F7FAFF] border border-[#CFE2FF] text-[#172B4D] font-mono-num font-bold">
                  <FileText className="w-3 h-3 text-[#1565C0]" />
                  <span>{t('bill.gstinLabel')}: {distributor.gstNumber}</span>
                </span>
              )}
            </div>

            {!isVerifiedKyc && (
              <div
                className={`mt-3 w-full rounded-2xl px-3.5 py-2.5 text-xs font-semibold flex items-start gap-2 text-left border ${
                  kycStatus === 'rejected'
                    ? 'bg-rose-50 border-rose-200 text-rose-800'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">
                    {kycStatus === 'rejected'
                      ? isHi
                        ? 'प्रोफ़ाइल सत्यापन अस्वीकृत'
                        : 'Profile Verification Rejected'
                      : isHi
                        ? 'प्रशासक सत्यापन लंबित है'
                        : 'Admin KYC Verification Pending'}
                  </p>
                  {distributor.adminNote && (
                    <p className="text-[11px] mt-0.5 opacity-90">{distributor.adminNote}</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 3-Tile Professional Business Dashboard */}
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3 mt-5">
            <button
              type="button"
              onClick={() => onNavigate?.('distributor-dashboard')}
              className="rounded-2xl bg-[#EAF3FF] hover:bg-[#DCEBFF] border border-[#CFE2FF] p-3 text-center transition-colors cursor-pointer"
            >
              <div className="font-display font-extrabold text-lg sm:text-xl text-[#0D47A1] tabular-nums">
                {matchingRetailersCount}
              </div>
              <div className="text-[11px] sm:text-xs font-semibold text-[#172B4D] leading-tight mt-0.5">
                {isHi ? 'जुड़े विक्रेता' : 'Total Retailers'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate?.('distributor-orders')}
              className="rounded-2xl bg-[#F4F8FF] hover:bg-[#EAF3FF] border border-[#CFE2FF] p-3 text-center transition-colors cursor-pointer"
            >
              <div className="font-display font-extrabold text-lg sm:text-xl text-[#1565C0] tabular-nums">
                {orders.length}
              </div>
              <div className="text-[11px] sm:text-xs font-semibold text-[#172B4D] leading-tight mt-0.5">
                {isHi ? 'कुल ऑर्डर' : 'Total Orders'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                syncFormFromProps();
                setActiveSheet('orders');
              }}
              className="rounded-2xl bg-[#E3F2FD] hover:bg-[#D4EBFC] border border-[#90CAF9] p-3 text-center transition-colors cursor-pointer"
            >
              <div className="font-display font-extrabold text-base sm:text-lg text-[#0D47A1] tabular-nums truncate">
                ₹{totalBusinessValue.toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] sm:text-xs font-semibold text-[#172B4D] leading-tight mt-0.5">
                {isHi ? 'कुल व्यापार मूल्य' : 'Business Value'}
              </div>
            </button>
          </div>

          {/* 10 Separate Clickable Profile Sections */}
          <div className="mt-5 divide-y divide-[#EAF3FF]">
            {profileMenuRows.map((row) => {
              const Icon = row.icon;
              return (
                <button
                  key={row.key}
                  type="button"
                  onClick={row.onClick}
                  className="w-full py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F7FAFF] px-2 rounded-xl transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-[#EAF3FF] border border-[#CFE2FF] text-[#1565C0] flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#172B4D] truncate">{row.label}</div>
                      {row.subLabel && (
                        <div className="text-[11px] font-medium text-slate-600 truncate">
                          {row.subLabel}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {row.badge && (
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-extrabold tabular-nums border ${
                          row.badgeTone === 'rose'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : row.badgeTone === 'amber'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-[#EAF3FF] text-[#0D47A1] border-[#BFDBFE]'
                        }`}
                      >
                        {row.badge}
                      </span>
                    )}
                    <ChevronRight className="w-4 h-4 text-[#1565C0]/60" />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Primary Action Footer */}
          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                syncFormFromProps();
                setShowEditModal(true);
              }}
              className="w-full min-h-[46px] rounded-2xl bg-gradient-to-r from-[#1565C0] to-[#0D47A1] hover:from-[#0D47A1] hover:to-[#0A3882] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer shadow-sm"
            >
              <Edit3 className="w-4 h-4" />
              <span>{t('profile.editBtn')}</span>
            </button>

            <button
              type="button"
              onClick={onSignOut}
              className="w-full min-h-[46px] rounded-2xl border border-[#CFE2FF] bg-[#F7FAFF] hover:bg-rose-50 hover:border-rose-200 text-[#172B4D] hover:text-rose-700 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>{t('profile.signOutBtn')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Section Detail Sheet Modal */}
      {activeSheet && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#CFE2FF] max-w-lg w-full p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto text-[#172B4D]">
            <div className="flex items-center justify-between border-b border-[#EAF3FF] pb-3">
              <h3 className="font-display font-bold text-lg text-[#172B4D]">
                {activeSheet === 'business' && (isHi ? 'मेरा व्यवसाय विवरण' : 'My Business Details')}
                {activeSheet === 'categories' && (isHi ? 'मेरी आपूर्ति श्रेणियाँ' : 'My Supply Categories')}
                {activeSheet === 'orders' && (isHi ? 'मेरे थोक ऑर्डर' : 'My Wholesale Orders')}
                {activeSheet === 'bank' && (isHi ? 'भुगतान और बैंक विवरण' : 'Payment & Bank Details')}
                {activeSheet === 'gst' && (isHi ? 'जीएसटी और दस्तावेज़' : 'GST & Documents')}
                {activeSheet === 'notifications' && (isHi ? 'सूचनाएँ और भाषा' : 'Notifications & Language')}
                {activeSheet === 'support' && t('profile.helpdeskTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setActiveSheet(null)}
                className="w-8 h-8 rounded-full bg-[#EAF3FF] hover:bg-[#DCEBFF] text-[#0D47A1] flex items-center justify-center cursor-pointer"
                aria-label={t('common.close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {activeSheet === 'business' && (
              <div className="space-y-3 text-sm">
                <div className="rounded-2xl bg-[#F7FAFF] border border-[#CFE2FF] p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-display font-bold text-base text-[#172B4D]">
                        {distributor.companyName}
                      </div>
                      <div className="text-xs font-semibold text-[#0D47A1]">
                        {distributor.fullName}
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-[#EAF3FF] border border-[#BFDBFE] text-[#0D47A1] text-[11px] font-bold">
                      {roleLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1">
                    <div className="flex items-center gap-1.5 text-[#172B4D]">
                      <Phone className="w-3.5 h-3.5 text-[#1565C0] shrink-0" />
                      <span className="font-semibold tabular-nums">{distributor.mobile || '—'}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[#172B4D] truncate">
                      <Mail className="w-3.5 h-3.5 text-[#1565C0] shrink-0" />
                      <span className="font-semibold truncate">{distributor.email || '—'}</span>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#EAF3FF] space-y-1 text-xs">
                    <div className="font-bold text-[#0D47A1] flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-[#1565C0]" />
                      <span>{isHi ? 'पंजीकृत व्यवसाय पता' : 'Registered Business Address'}</span>
                    </div>
                    <p className="text-[#172B4D] font-medium whitespace-normal break-words leading-snug">
                      {distributor.officeAddress}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {distributor.villageLocality && (
                        <span className="px-2 py-0.5 rounded-lg bg-white border border-[#CFE2FF] text-[11px] font-semibold">
                          {distributor.villageLocality}
                        </span>
                      )}
                      {(distributor.town || distributor.city) && (
                        <span className="px-2 py-0.5 rounded-lg bg-white border border-[#CFE2FF] text-[11px] font-semibold">
                          {distributor.town || distributor.city}
                        </span>
                      )}
                      {distributor.tehsil && (
                        <span className="px-2 py-0.5 rounded-lg bg-white border border-[#CFE2FF] text-[11px] font-semibold">
                          {distributor.tehsil}
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-lg bg-[#EAF3FF] border border-[#BFDBFE] text-[#0D47A1] text-[11px] font-bold">
                        {distributor.district}, {distributor.state} - {distributor.pincode}
                      </span>
                    </div>
                    {isValidLatLng(distributor.lat, distributor.lng) && (
                      <p className="text-[11px] font-mono-num text-[#1565C0] pt-1">
                        GPS: {distributor.lat.toFixed(5)}, {distributor.lng.toFixed(5)}
                      </p>
                    )}
                  </div>
                </div>

                <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#EAF3FF]/70 border border-[#CFE2FF] cursor-pointer">
                  <div>
                    <div className="text-xs font-bold text-[#172B4D]">
                      {isHi ? 'विक्रेताओं से थोक ऑर्डर स्वीकारें' : 'Accepting Wholesale Orders'}
                    </div>
                    <div className="text-[11px] text-slate-600">
                      {active
                        ? isHi
                          ? 'आपकी कंपनी अभी विक्रेता निर्देशिका में सक्रिय है।'
                          : 'Your business is currently active for retailers.'
                        : isHi
                          ? 'ऑर्डर अस्थायी रूप से रुके हुए हैं।'
                          : 'Wholesale orders are temporarily paused.'}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={active}
                    disabled={saving}
                    onChange={(e) => void handleToggleAcceptingOrders(e.target.checked)}
                    className="w-4 h-4 accent-[#1565C0] cursor-pointer"
                  />
                </label>

                {formMsg && (
                  <p className="text-xs font-semibold text-[#0D47A1] bg-[#EAF3FF] border border-[#BFDBFE] px-3 py-2 rounded-xl">
                    {formMsg}
                  </p>
                )}
                {formErr && (
                  <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
                    {formErr}
                  </p>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setActiveSheet(null);
                    syncFormFromProps();
                    setShowEditModal(true);
                  }}
                  className="w-full py-2.5 rounded-2xl bg-[#EAF3FF] hover:bg-[#DCEBFF] border border-[#CFE2FF] text-[#0D47A1] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{isHi ? 'पूरा व्यवसाय विवरण संपादित करें' : 'Edit Full Business Details'}</span>
                </button>
              </div>
            )}

            {activeSheet === 'categories' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-600">
                  {isHi
                    ? 'अपनी आपूर्ति श्रेणियाँ चुनें। उसी के अनुसार आपके जिले के संबंधित विक्रेता दिखेंगे।'
                    : 'Choose your wholesale supply categories. Retailers matching your district and categories sync automatically.'}
                </p>
                <MultiCategoryPicker selectedIds={categories} onChange={setCategories} />
                {formMsg && (
                  <p className="text-xs font-semibold text-[#0D47A1] bg-[#EAF3FF] border border-[#BFDBFE] px-3 py-2 rounded-xl">
                    {formMsg}
                  </p>
                )}
                {formErr && (
                  <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
                    {formErr}
                  </p>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveCategoriesSheet()}
                  className="w-full min-h-[44px] rounded-2xl bg-gradient-to-r from-[#1565C0] to-[#0D47A1] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{saving ? t('common.saving') : t('profile.saveBtn')}</span>
                </button>
              </div>
            )}

            {activeSheet === 'orders' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-2xl bg-[#F7FAFF] border border-[#CFE2FF] p-3 text-center">
                    <div className="font-display font-extrabold text-lg text-[#1565C0] tabular-nums">
                      {orders.length}
                    </div>
                    <div className="text-[11px] font-semibold text-slate-600">
                      {isHi ? 'कुल थोक ऑर्डर' : 'Total Wholesale Orders'}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-[#EAF3FF] border border-[#BFDBFE] p-3 text-center">
                    <div className="font-display font-extrabold text-lg text-[#0D47A1] tabular-nums">
                      ₹{totalBusinessValue.toLocaleString('en-IN')}
                    </div>
                    <div className="text-[11px] font-semibold text-slate-600">
                      {isHi ? 'कुल व्यापार मूल्य' : 'Total Business Value'}
                    </div>
                  </div>
                </div>

                {orders.length === 0 ? (
                  <div className="rounded-2xl bg-[#F7FAFF] border border-[#CFE2FF] p-6 text-center space-y-1.5 text-xs text-slate-600">
                    <ClipboardList className="w-7 h-7 text-[#1565C0] mx-auto" />
                    <p className="font-bold text-[#172B4D]">
                      {isHi ? 'अभी कोई थोक ऑर्डर नहीं आया है' : 'No Wholesale Orders Yet'}
                    </p>
                    <p>
                      {isHi
                        ? 'जब जिले के विक्रेता आपके कैटलॉग से ऑर्डर देंगे तो वे यहाँ दिखेंगे।'
                        : 'Incoming wholesale orders from connected retailers will appear here.'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {orders.slice(0, 8).map((o) => (
                      <div
                        key={o.id}
                        className="rounded-2xl bg-[#F7FAFF] border border-[#CFE2FF] p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-num font-bold text-[#172B4D]">{o.id}</span>
                          <span
                            className={`px-2 py-0.5 rounded-lg font-bold text-[10px] border ${
                              o.status === 'Rejected'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : o.status === 'New Order'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-[#EAF3FF] text-[#0D47A1] border-[#BFDBFE]'
                            }`}
                          >
                            {translateWholesaleOrderStatus(o.status, language)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#172B4D] truncate">{o.shopName}</span>
                          <span className="font-display font-extrabold text-[#0D47A1] tabular-nums">
                            ₹{Number(o.totalAmount || 0).toLocaleString('en-IN')}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSheet(null);
                      onNavigate('distributor-orders');
                    }}
                    className="w-full min-h-[44px] rounded-2xl bg-gradient-to-r from-[#1565C0] to-[#0D47A1] text-white font-bold text-sm cursor-pointer"
                  >
                    {isHi ? 'सभी थोक ऑर्डर खोलें' : 'Open All Wholesale Orders'}
                  </button>
                )}
              </div>
            )}

            {activeSheet === 'bank' && (
              <form onSubmit={(e) => void handleSavePayoutAndTax(e, 'bank')} className="space-y-3 text-sm">
                <div className="rounded-2xl bg-[#F7FAFF] border border-[#CFE2FF] p-4 space-y-3">
                  <label className="block">
                    <span className="text-xs font-bold text-[#172B4D]">{t('reg.ret.bankAcc')}</span>
                    <input
                      type="text"
                      maxLength={32}
                      value={bankAccount}
                      onChange={(e) => setBankAccount(e.target.value)}
                      placeholder={isHi ? 'बैंक खाता संख्या दर्ज करें' : 'Enter bank account number'}
                      className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#CFE2FF] bg-white focus:border-[#1565C0] text-sm font-mono-num font-bold text-[#172B4D] outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-bold text-[#172B4D]">{t('reg.ret.ifsc')}</span>
                    <input
                      type="text"
                      maxLength={20}
                      value={ifscCode}
                      onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                      placeholder="SBIN0001234"
                      className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#CFE2FF] bg-white focus:border-[#1565C0] text-sm font-mono-num font-bold text-[#172B4D] outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-bold text-[#172B4D]">{t('reg.ret.upi')}</span>
                    <input
                      type="text"
                      maxLength={80}
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="business@okaxis"
                      className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#CFE2FF] bg-white focus:border-[#1565C0] text-sm font-bold text-[#0D47A1] outline-none"
                    />
                  </label>
                </div>

                {formMsg && (
                  <p className="text-xs font-semibold text-[#0D47A1] bg-[#EAF3FF] border border-[#BFDBFE] px-3 py-2 rounded-xl">
                    {formMsg}
                  </p>
                )}
                {formErr && (
                  <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
                    {formErr}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full min-h-[44px] rounded-2xl bg-gradient-to-r from-[#1565C0] to-[#0D47A1] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{saving ? t('common.saving') : t('profile.saveBtn')}</span>
                </button>
              </form>
            )}

            {activeSheet === 'gst' && (
              <form onSubmit={(e) => void handleSavePayoutAndTax(e, 'gst')} className="space-y-3 text-sm">
                <div className="rounded-2xl bg-[#F7FAFF] border border-[#CFE2FF] p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 font-semibold">
                      {isHi ? 'केवाईसी सत्यापन स्थिति' : 'KYC Verification Status'}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-lg font-bold border ${
                        kycStatus === 'rejected'
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : isVerifiedKyc
                            ? 'bg-[#EAF3FF] text-[#0D47A1] border-[#BFDBFE]'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {kycLabel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 font-semibold">
                      {isHi ? 'खाता स्थिति' : 'Account Status'}
                    </span>
                    <span className="font-bold text-[#172B4D]">{accountLabel}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 font-semibold">
                      {isHi ? 'पंजीकृत जिला' : 'Registered District'}
                    </span>
                    <span className="font-bold text-[#0D47A1]">
                      {distributor.district}, {distributor.state}
                    </span>
                  </div>
                  {distributor.adminNote && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5 text-xs text-amber-900">
                      <span className="font-bold">{isHi ? 'प्रशासक टिप्पणी:' : 'Admin Note:'} </span>
                      <span>{distributor.adminNote}</span>
                    </div>
                  )}
                </div>

                <div className="rounded-2xl bg-[#F7FAFF] border border-[#CFE2FF] p-4 space-y-3">
                  <label className="block">
                    <span className="text-xs font-bold text-[#172B4D]">{t('bill.gstinLabel')}</span>
                    <input
                      type="text"
                      maxLength={20}
                      value={gstNumber}
                      onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                      placeholder="09ABCDE1234F1Z5"
                      className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#CFE2FF] bg-white focus:border-[#1565C0] text-sm font-mono-num font-bold text-[#172B4D] outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-bold text-[#172B4D]">
                      {isHi ? 'पैन नंबर (PAN)' : 'PAN Number'}
                    </span>
                    <input
                      type="text"
                      maxLength={20}
                      value={panNumber}
                      onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                      placeholder="ABCDE1234F"
                      className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[#CFE2FF] bg-white focus:border-[#1565C0] text-sm font-mono-num font-bold text-[#172B4D] outline-none"
                    />
                  </label>
                </div>

                {formMsg && (
                  <p className="text-xs font-semibold text-[#0D47A1] bg-[#EAF3FF] border border-[#BFDBFE] px-3 py-2 rounded-xl">
                    {formMsg}
                  </p>
                )}
                {formErr && (
                  <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
                    {formErr}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full min-h-[44px] rounded-2xl bg-gradient-to-r from-[#1565C0] to-[#0D47A1] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{saving ? t('common.saving') : t('profile.saveBtn')}</span>
                </button>
              </form>
            )}

            {activeSheet === 'notifications' && (
              <div className="space-y-3 text-sm">
                <button
                  type="button"
                  onClick={() => {
                    setActiveSheet(null);
                    openLanguageSelector();
                  }}
                  className="w-full p-3.5 rounded-2xl bg-[#EAF3FF] hover:bg-[#DCEBFF] border border-[#CFE2FF] flex items-center justify-between gap-3 cursor-pointer text-left"
                >
                  <span className="flex items-center gap-2.5">
                    <Globe className="w-4 h-4 text-[#1565C0]" />
                    <span>
                      <span className="block font-bold text-[#172B4D] text-sm">
                        {t('profile.languageRowTitle')}
                      </span>
                      <span className="block text-[11px] text-slate-600">
                        {t('profile.languageRowSub', { lang: languageInfo.nativeName })}
                      </span>
                    </span>
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-white border border-[#BFDBFE] text-[#0D47A1] text-xs font-extrabold">
                    {languageInfo.nativeName}
                  </span>
                </button>

                <label className="flex items-center justify-between p-3.5 rounded-2xl bg-[#F7FAFF] border border-[#CFE2FF] cursor-pointer">
                  <span className="font-semibold text-[#172B4D]">
                    {isHi ? 'नए थोक ऑर्डर अलर्ट' : 'New Wholesale Order Alerts'}
                  </span>
                  <input
                    type="checkbox"
                    checked={notifWholesaleOrders}
                    onChange={(e) => setNotifWholesaleOrders(e.target.checked)}
                    className="w-4 h-4 accent-[#1565C0]"
                  />
                </label>

                <label className="flex items-center justify-between p-3.5 rounded-2xl bg-[#F7FAFF] border border-[#CFE2FF] cursor-pointer">
                  <span className="font-semibold text-[#172B4D]">
                    {isHi ? 'नए विक्रेता और केवाईसी अपडेट' : 'Retailer Network & KYC Updates'}
                  </span>
                  <input
                    type="checkbox"
                    checked={notifRetailerUpdates}
                    onChange={(e) => setNotifRetailerUpdates(e.target.checked)}
                    className="w-4 h-4 accent-[#1565C0]"
                  />
                </label>
              </div>
            )}

            {activeSheet === 'support' && (
              <div className="space-y-3">
                <div className="space-y-1.5 text-sm bg-[#EAF3FF]/80 p-4 rounded-2xl border border-[#CFE2FF]">
                  <p className="font-bold text-[#172B4D]">{t('profile.helpdeskTitle')}</p>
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
                    className="space-y-2.5 bg-[#F7FAFF] p-4 rounded-2xl border border-[#CFE2FF]"
                  >
                    <p className="text-xs font-bold text-[#172B4D]">
                      {t('profile.complaintSectionTitle')}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <select
                        value={cmpCategory}
                        onChange={(e) =>
                          setCmpCategory(e.target.value as CustomerComplaint['category'])
                        }
                        className="px-2.5 py-2 rounded-xl border border-[#CFE2FF] bg-white text-xs font-semibold text-[#172B4D]"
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
                          className="px-2.5 py-2 rounded-xl border border-[#CFE2FF] bg-white text-xs font-semibold text-[#172B4D]"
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
                      className="w-full px-3 py-2 rounded-xl border border-[#CFE2FF] bg-white text-xs font-semibold text-[#172B4D] outline-none focus:border-[#1565C0]"
                    />
                    <textarea
                      rows={3}
                      maxLength={600}
                      placeholder={t('profile.complaintMessagePh')}
                      value={cmpMessage}
                      onChange={(e) => setCmpMessage(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[#CFE2FF] bg-white text-xs font-medium text-[#172B4D] outline-none focus:border-[#1565C0]"
                    />
                    {cmpError && (
                      <p className="text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1.5 rounded-xl">
                        {cmpError}
                      </p>
                    )}
                    {cmpNotice && (
                      <p className="text-[11px] font-semibold text-[#0D47A1] bg-[#EAF3FF] border border-[#BFDBFE] px-2.5 py-1.5 rounded-xl">
                        {cmpNotice}
                      </p>
                    )}
                    <button
                      type="submit"
                      disabled={cmpBusy}
                      className="w-full py-2.5 rounded-xl bg-[#0D47A1] hover:bg-[#0A3882] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                    >
                      {cmpBusy ? t('profile.complaintSubmitting') : t('profile.complaintSubmitBtn')}
                    </button>
                  </form>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setActiveSheet(null)}
              className="w-full min-h-[44px] rounded-2xl border border-[#CFE2FF] bg-[#F7FAFF] hover:bg-[#EAF3FF] text-[#0D47A1] font-bold text-sm cursor-pointer"
            >
              {t('common.close')}
            </button>
          </div>
        </div>
      )}

      {/* Comprehensive Edit Distributor Profile Modal */}
      {showEditModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSaveFullProfile(e)}
            className="bg-white rounded-3xl border border-[#CFE2FF] max-w-2xl w-full p-5 sm:p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto text-[#172B4D]"
          >
            <div className="flex items-center justify-between border-b border-[#EAF3FF] pb-3">
              <div>
                <h3 className="font-display font-extrabold text-lg text-[#172B4D]">
                  {t('profile.editBtn')}
                </h3>
                <p className="text-xs text-slate-600">
                  {isHi
                    ? 'अपना व्यवसाय विवरण, पता, बैंक और आपूर्ति श्रेणियाँ अपडेट करें।'
                    : 'Update your distributor business profile, address, bank details, and supply categories.'}
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowEditModal(false)}
                className="w-8 h-8 rounded-full bg-[#EAF3FF] hover:bg-[#DCEBFF] text-[#0D47A1] flex items-center justify-center cursor-pointer"
                aria-label={t('common.close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Identity & Contact */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-bold text-[#172B4D]">{t('auth.fullNameLabel')}</span>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#CFE2FF] bg-[#F7FAFF] focus:bg-white focus:border-[#1565C0] text-sm font-semibold text-[#172B4D] outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-[#172B4D]">
                  {isHi ? 'कंपनी का नाम' : 'Company Name'}
                </span>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#CFE2FF] bg-[#F7FAFF] focus:bg-white focus:border-[#1565C0] text-sm font-semibold text-[#172B4D] outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-[#172B4D]">{t('reg.cust.mobile')}</span>
                <input
                  type="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#CFE2FF] bg-[#F7FAFF] focus:bg-white focus:border-[#1565C0] text-sm font-semibold tabular-nums text-[#172B4D] outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-[#172B4D]">{t('auth.emailLabel')}</span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#CFE2FF] bg-[#F7FAFF] focus:bg-white focus:border-[#1565C0] text-sm font-semibold text-[#172B4D] outline-none"
                />
              </label>
            </div>

            {/* Business Location Search & GPS */}
            <div className="rounded-2xl bg-[#F7FAFF] border border-[#CFE2FF] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0D47A1] flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#1565C0]" />
                  <span>{isHi ? 'व्यवसाय स्थान और जिला' : 'Business Location & District'}</span>
                </span>
                <button
                  type="button"
                  disabled={gpsBusy}
                  onClick={() => void handleDetectGpsForEdit()}
                  className="px-3 py-1 rounded-lg bg-[#1565C0] hover:bg-[#0D47A1] text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                >
                  {gpsBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <LocateFixed className="w-3 h-3" />}
                  <span>{t('home.useGps')}</span>
                </button>
              </div>

              <PanIndiaAddressSearch
                initialValue={officeAddress}
                placeholder={t('addr.searchPlaceholder')}
                onQueryChange={(val) => setOfficeAddress(val)}
                onSelectSuggestion={handlePickSuggestionForEdit}
              />

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <label className="block">
                  <span className="text-[11px] font-bold text-slate-600">
                    {isHi ? 'गाँव / क्षेत्र' : 'Village / Locality'}
                  </span>
                  <input
                    type="text"
                    value={villageLocality}
                    onChange={(e) => setVillageLocality(e.target.value)}
                    className="mt-0.5 w-full px-2.5 py-2 rounded-xl border border-[#CFE2FF] bg-white text-xs font-semibold outline-none focus:border-[#1565C0]"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-bold text-slate-600">{t('reg.cust.city')}</span>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-0.5 w-full px-2.5 py-2 rounded-xl border border-[#CFE2FF] bg-white text-xs font-semibold outline-none focus:border-[#1565C0]"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-bold text-slate-600">{t('reg.cust.tehsil')}</span>
                  <input
                    type="text"
                    value={tehsil}
                    onChange={(e) => setTehsil(e.target.value)}
                    className="mt-0.5 w-full px-2.5 py-2 rounded-xl border border-[#CFE2FF] bg-white text-xs font-semibold outline-none focus:border-[#1565C0]"
                  />
                </label>
                <div className="col-span-2 sm:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <IndianStateDistrictSelectors
                    compact
                    stateValue={state}
                    districtValue={district}
                    onChangeState={setState}
                    onChangeDistrict={setDistrict}
                  />
                </div>
                <label className="block">
                  <span className="text-[11px] font-bold text-slate-600">{t('reg.cust.pincode')}</span>
                  <input
                    type="text"
                    maxLength={6}
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                    className="mt-0.5 w-full px-2.5 py-2 rounded-xl border border-[#CFE2FF] bg-white text-xs font-bold tabular-nums outline-none focus:border-[#1565C0]"
                  />
                </label>
                <label className="block col-span-2 sm:col-span-3">
                  <span className="text-[11px] font-bold text-slate-600">
                    {isHi ? 'कार्यालय / गोदाम का पता' : 'Office / Warehouse Address'}
                  </span>
                  <input
                    type="text"
                    value={officeAddress}
                    onChange={(e) => setOfficeAddress(e.target.value)}
                    className="mt-0.5 w-full px-2.5 py-2 rounded-xl border border-[#CFE2FF] bg-white text-xs font-semibold outline-none focus:border-[#1565C0]"
                  />
                </label>
              </div>
            </div>

            {/* Tax & Payout Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-bold text-[#172B4D]">{t('bill.gstinLabel')}</span>
                <input
                  type="text"
                  maxLength={20}
                  value={gstNumber}
                  onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#CFE2FF] bg-[#F7FAFF] focus:bg-white focus:border-[#1565C0] text-sm font-mono-num font-semibold text-[#172B4D] outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-[#172B4D]">
                  {isHi ? 'पैन नंबर (PAN)' : 'PAN Number'}
                </span>
                <input
                  type="text"
                  maxLength={20}
                  value={panNumber}
                  onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#CFE2FF] bg-[#F7FAFF] focus:bg-white focus:border-[#1565C0] text-sm font-mono-num font-semibold text-[#172B4D] outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-[#172B4D]">{t('reg.ret.bankAcc')}</span>
                <input
                  type="text"
                  maxLength={32}
                  value={bankAccount}
                  onChange={(e) => setBankAccount(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#CFE2FF] bg-[#F7FAFF] focus:bg-white focus:border-[#1565C0] text-sm font-mono-num font-semibold text-[#172B4D] outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-[#172B4D]">{t('reg.ret.ifsc')}</span>
                <input
                  type="text"
                  maxLength={20}
                  value={ifscCode}
                  onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#CFE2FF] bg-[#F7FAFF] focus:bg-white focus:border-[#1565C0] text-sm font-mono-num font-semibold text-[#172B4D] outline-none"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-xs font-bold text-[#172B4D]">{t('reg.ret.upi')}</span>
                <input
                  type="text"
                  maxLength={80}
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#CFE2FF] bg-[#F7FAFF] focus:bg-white focus:border-[#1565C0] text-sm font-semibold text-[#0D47A1] outline-none"
                />
              </label>
            </div>

            <MultiCategoryPicker selectedIds={categories} onChange={setCategories} />

            <label className="inline-flex items-center gap-2 text-xs font-bold text-[#172B4D] cursor-pointer">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="w-4 h-4 accent-[#1565C0]"
              />
              <span>
                {isHi
                  ? 'विक्रेताओं से थोक ऑर्डर स्वीकार कर रहे हैं (सक्रिय खाता)'
                  : 'Accepting Wholesale Orders from Retailers (Active Account)'}
              </span>
            </label>

            {formErr && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                {formErr}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowEditModal(false)}
                className="min-h-[46px] rounded-2xl border border-[#CFE2FF] text-[#172B4D] font-bold text-sm cursor-pointer hover:bg-[#F7FAFF]"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[46px] rounded-2xl bg-gradient-to-r from-[#1565C0] to-[#0D47A1] hover:from-[#0D47A1] hover:to-[#0A3882] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shadow-sm"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{saving ? t('common.saving') : t('profile.saveBtn')}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Photo Source Sheet */}
      {showPhotoSourceSheet && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 flex items-end sm:items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#CFE2FF] max-w-sm w-full p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-base text-[#172B4D]">
                  {t('profile.photoTitle')}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {t('profile.takePhoto')} / {t('profile.chooseGallery')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPhotoSourceSheet(false)}
                className="w-8 h-8 rounded-full bg-[#EAF3FF] text-[#0D47A1] flex items-center justify-center cursor-pointer"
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
                  <div className="text-sm font-bold text-[#172B4D]">{t('profile.takePhoto')}</div>
                  <div className="text-[11px] text-slate-600">{t('product.cameraBtn')}</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="w-full flex items-center gap-3 p-3.5 rounded-2xl bg-[#F7FAFF] hover:bg-[#EAF3FF] border border-[#CFE2FF] text-left cursor-pointer"
              >
                <span className="w-10 h-10 rounded-xl bg-[#0D47A1] text-white flex items-center justify-center shrink-0">
                  <ImageIcon className="w-5 h-5" />
                </span>
                <div>
                  <div className="text-sm font-bold text-[#172B4D]">{t('profile.chooseGallery')}</div>
                  <div className="text-[11px] text-slate-600">{t('product.galleryBtn')}</div>
                </div>
              </button>

              {distributor.photoUrl && (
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
              className="w-full min-h-[42px] rounded-2xl border border-[#CFE2FF] text-[#172B4D] font-bold text-xs cursor-pointer"
            >
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}

      {/* Confirm Remove Photo Modal */}
      {confirmRemovePhoto && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#CFE2FF] max-w-xs w-full p-5 space-y-4 shadow-2xl text-center">
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-display font-bold text-base text-[#172B4D]">
                {t('profile.removePhoto')}?
              </h3>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => setConfirmRemovePhoto(false)}
                className="min-h-[42px] rounded-2xl border border-[#CFE2FF] text-[#172B4D] font-bold text-xs cursor-pointer"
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
      {pendingCropFile && (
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
