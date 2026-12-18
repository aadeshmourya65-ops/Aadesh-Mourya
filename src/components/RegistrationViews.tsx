import React, { useEffect, useRef, useState } from "react";
import { signInWithPopup } from "firebase/auth";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  ImagePlus,
  Loader2,
  LocateFixed,
  Mail,
  MapPin,
  Store,
  Trash2,
  User,
  X,
} from "lucide-react";
import { useLanguage } from "../i18n";
import {
  auth,
  compressImageForFirestore,
  extractFirestoreErrorCode,
  formatFirestorePermissionError,
  googleProvider,
} from "../lib/firebase";
import {
  clearFormDraft,
  hasPersistedFormDraft,
  loadFormDraft,
  saveFormDraft,
} from "../utils/formDraftStorage";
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
} from "../utils/geoAndPricing";
import { parseStructuredIndianAddress } from "../utils/indianAddress";
import { inferDistrictAndStateFromPincode } from "../utils/districtMatching";
import { formatAuthenticLocationLabel } from "../utils/businessRoleGuards";
import { CustomerProfile, RetailerProfile } from "../types/opm";
import { LocationPinPickerMap, LocationPinSource } from "./LocationPinPickerMap";
import { PanIndiaAddressSearch } from "./PanIndiaAddressSearch";
import { ShopCategorySelector } from "./ShopCategorySelector";
import { EmailPasswordWidget, formatFirebaseAuthError, RealPhoneOtpWidget } from "./WelcomeAndAuth";
import { UserPortrait } from "./Illustrations";
import { CroppedPhotoResult, ProfilePhotoCropModal } from "./ProfilePhotoCropModal";

interface CustomerRegistrationProps {
  profile: CustomerProfile;
  authUid: string | null;
  authEmail?: string | null;
  authPhone?: string | null;
  onBack: () => void;
  onComplete: (profile: CustomerProfile, croppedPhoto?: CroppedPhotoResult | null) => Promise<void> | void;
}

export const CustomerRegistration: React.FC<CustomerRegistrationProps> = ({
  profile,
  authUid,
  authEmail,
  authPhone,
  onBack,
  onComplete,
}) => {
  const { t } = useLanguage();
  const custDraftKey = `cust_reg:${authUid || 'anon'}`;
  const custDraft = loadFormDraft<{
    step?: 'personal' | 'address' | 'confirm';
    form?: Partial<CustomerProfile>;
  }>(custDraftKey);
  const custSavingRef = useRef(false);

  const [step, setStep] = useState<'personal' | 'address' | 'confirm'>(
    custDraft?.step || 'personal'
  );
  const [stepGuardMsg, setStepGuardMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [locationMsg, setLocationMsg] = useState('');
  const [geoCandidates, setGeoCandidates] = useState<AddressSuggestion[]>([]);
  const [needsPinConfirm, setNeedsPinConfirm] = useState(false);
  const [pinInfo, setPinInfo] = useState<IndianPincodeInfo | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinErr, setPinErr] = useState('');
  const autoGpsTriedRef = useRef(false);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const [showPhotoSourceSheet, setShowPhotoSourceSheet] = useState(false);
  const [pendingCropFile, setPendingCropFile] = useState<File | null>(null);
  const [pendingCroppedPhoto, setPendingCroppedPhoto] = useState<CroppedPhotoResult | null>(null);
  const [photoLoadError, setPhotoLoadError] = useState(false);
  const [photoError, setPhotoError] = useState('');

  const [form, setForm] = useState<CustomerProfile>({
    ...profile,
    fullName: custDraft?.form?.fullName || profile.fullName || '',
    mobile: authPhone || custDraft?.form?.mobile || profile.mobile || '',
    email: authEmail || custDraft?.form?.email || profile.email || '',
    houseNo: custDraft?.form?.houseNo || profile.houseNo || '',
    landmark: custDraft?.form?.landmark || profile.landmark || '',
    villageLocality: custDraft?.form?.villageLocality || profile.villageLocality || '',
    town: custDraft?.form?.town || profile.town || profile.city || '',
    address: custDraft?.form?.address || profile.address || '',
    city: custDraft?.form?.city || profile.city || profile.town || '',
    tehsil: custDraft?.form?.tehsil || profile.tehsil || '',
    district: custDraft?.form?.district || profile.district || '',
    state: custDraft?.form?.state || profile.state || '',
    country: custDraft?.form?.country || profile.country || 'India',
    pincode: custDraft?.form?.pincode || profile.pincode || '',
    photoUrl: profile.photoUrl || '',
    lat: custDraft?.form?.lat ?? profile.lat,
    lng: custDraft?.form?.lng ?? profile.lng,
    locationConfirmed: Boolean(
      (custDraft?.form?.locationConfirmed ?? profile.locationConfirmed) &&
        (custDraft?.form?.locationSource ?? profile.locationSource) !== 'pincode-centroid' &&
        isValidLatLng(custDraft?.form?.lat ?? profile.lat, custDraft?.form?.lng ?? profile.lng)
    ),
    locationSource:
      (custDraft?.form?.locationSource ?? profile.locationSource) &&
      (custDraft?.form?.locationSource ?? profile.locationSource) !== 'pincode-centroid'
        ? (custDraft?.form?.locationSource ?? profile.locationSource)
        : isValidLatLng(custDraft?.form?.lat ?? profile.lat, custDraft?.form?.lng ?? profile.lng)
          ? 'geocoded-address'
          : undefined,
  });

  useEffect(() => {
    saveFormDraft(custDraftKey, { step, form });
  }, [custDraftKey, step, form]);

  const isAuthVerified = Boolean(authUid);

  // Optional postal PIN lookup ONLY prefills postal text (district/state/tehsil) — NEVER computes or overwrites coordinates
  useEffect(() => {
    const cleanPin = form.pincode.trim();
    if (step !== 'address' || !/^[1-9]\d{5}$/.test(cleanPin)) {
      if (cleanPin.length < 6) {
        setPinInfo(null);
        setPinErr('');
      }
      return;
    }

    const applyOptionalPostalText = (info: IndianPincodeInfo) => {
      setPinInfo(info);
      setForm((prev) => ({
        ...prev,
        tehsil: prev.tehsil || info.tehsil || '',
        district: prev.district || info.district || '',
        state: prev.state || info.state || '',
      }));
    };

    const cachedPin = getCachedIndianPincode(cleanPin);
    if (cachedPin) {
      setPinBusy(false);
      setPinErr('');
      applyOptionalPostalText(cachedPin);
      return;
    }

    let cancelled = false;
    setPinBusy(true);
    setPinErr('');
    void lookupIndianPincodeViaServer(cleanPin)
      .then((info) => {
        if (cancelled) return;
        applyOptionalPostalText(info);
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
  }, [form.pincode, step]);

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

  const handleConfirmCroppedPhoto = (cropped: CroppedPhotoResult) => {
    setPendingCroppedPhoto(cropped);
    setPhotoLoadError(false);
    setPhotoError('');
    setForm((prev) => ({
      ...prev,
      photoUrl: cropped.dataUrl,
    }));
    setPendingCropFile(null);
  };

  const handleGoogleVerify = async () => {
    setStepGuardMsg('');
    try {
      const res = await signInWithPopup(auth, googleProvider);
      setForm((prev) => ({
        ...prev,
        fullName: prev.fullName || res.user.displayName || '',
        email: res.user.email || prev.email,
        photoUrl: prev.photoUrl || res.user.photoURL || '',
      }));
    } catch (err) {
      setStepGuardMsg(formatFirebaseAuthError(err));
    }
  };

  const fullAddressLine = composeIndianAddressLine({
    houseNo: form.houseNo,
    address: form.address,
    landmark: form.landmark,
  });

  const handleDetectGps = async () => {
    setLocationMsg('');
    setGpsLoading(true);
    try {
      const gps = await getCurrentBrowserGps();
      const cachedRev = getCachedReverseGeocode(gps.lat, gps.lng);
      setForm((prev) => ({
        ...prev,
        address: prev.address || cachedRev?.addressLine1 || cachedRev?.formattedAddress || '',
        villageLocality: prev.villageLocality || cachedRev?.villageLocality || '',
        town: prev.town || cachedRev?.town || cachedRev?.city || '',
        city: prev.city || cachedRev?.city || cachedRev?.villageLocality || '',
        tehsil: prev.tehsil || cachedRev?.tehsil || '',
        district: prev.district || cachedRev?.district || '',
        state: prev.state || cachedRev?.state || '',
        pincode: prev.pincode || cachedRev?.pincode || '',
        lat: gps.lat,
        lng: gps.lng,
        locationSource: 'gps',
        locationConfirmed: true,
      }));
      setLocationMsg(`GPS Coordinates Locked: ${gps.lat}, ${gps.lng}`);
      setGpsLoading(false);

      if (!cachedRev) {
        void reverseGeocodeViaServer(gps.lat, gps.lng)
          .then((rev) => {
            setForm((prev) => {
              if (prev.lat !== gps.lat || prev.lng !== gps.lng) return prev;
              return {
                ...prev,
                address: prev.address || rev.addressLine1 || rev.formattedAddress,
                villageLocality: prev.villageLocality || rev.villageLocality || '',
                town: prev.town || rev.town || rev.city,
                city: prev.city || rev.city || rev.villageLocality || '',
                tehsil: prev.tehsil || rev.tehsil || '',
                district: prev.district || rev.district,
                state: prev.state || rev.state,
                pincode: prev.pincode || rev.pincode,
              };
            });
          })
          .catch(() => undefined);
      }
    } catch (err) {
      setLocationMsg(
        err instanceof Error
          ? err.message
          : 'GPS disabled. Enter your address, town/city, state, and PIN code below and tap "Save Address".'
      );
      setGpsLoading(false);
    }
  };

  useEffect(() => {
    if (step !== 'address' || autoGpsTriedRef.current || form.locationConfirmed) return;
    autoGpsTriedRef.current = true;
    void handleDetectGps();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const handleSelectSuggestion = (item: AddressSuggestion) => {
    setLocationMsg('');
    setPinErr('');
    setGeoCandidates([]);
    const requiresConfirm = Boolean(item.requiresPinConfirmation || item.matchPrecision === 'coarse');
    setNeedsPinConfirm(requiresConfirm);
    const nextForm: CustomerProfile = {
      ...form,
      address: item.addressLine1 || item.formatted || form.address,
      villageLocality: item.villageLocality || form.villageLocality || item.city || '',
      town: item.town || item.city || form.town || form.city,
      city: item.city || item.villageLocality || form.city,
      tehsil: item.tehsil || form.tehsil,
      district: item.district || form.district,
      state: item.state || form.state,
      pincode: item.pincode || form.pincode,
      lat: item.lat,
      lng: item.lng,
      locationSource: 'geocoded-address',
      locationConfirmed: !requiresConfirm,
    };
    setForm(nextForm);
    setLocationMsg(
      requiresConfirm
        ? 'Approximate area match selected. Please drag the map pin to your exact village/house or tap Confirm Pin.'
        : `Address Selected: ${formatFullCustomerAddress(nextForm)}`
    );
  };

  const handleSearchCompleteCustomerAddress = async (rawQuery: string) => {
    setLocationMsg('');
    const parsed = parseStructuredIndianAddress(rawQuery);
    if (parsed.isPinOnly) {
      setLocationMsg(
        'Please enter your complete village, mohalla, town, and district alongside PIN code — coordinates are never derived from PIN alone.'
      );
      return;
    }
    const effVillage = parsed.villageOrMohalla || (form.villageLocality || '').trim();
    const effTown = parsed.nearbyTown || (form.town || '').trim();
    const effTehsil = parsed.tehsil || form.tehsil.trim();
    const effDistrict = parsed.district || form.district.trim();
    const effState = parsed.state || form.state.trim();
    const effPin = parsed.pincode || form.pincode.trim();
    const effCity = effVillage || effTown || form.city.trim() || effTehsil || effDistrict;

    setForm((prev) => ({
      ...prev,
      houseNo: parsed.houseOrPlot || prev.houseNo,
      address: rawQuery.trim(),
      villageLocality: effVillage || prev.villageLocality,
      town: effTown || prev.town,
      city: effCity || prev.city,
      tehsil: effTehsil || prev.tehsil,
      district: effDistrict || prev.district,
      state: effState || prev.state,
      pincode: effPin || prev.pincode,
      locationConfirmed: false,
    }));

    setGpsLoading(true);
    try {
      const geo = await geocodeAddressViaServer({
        address: parsed.cleanedPlaceQuery || rawQuery.trim(),
        city: effCity || effDistrict,
        tehsil: effTehsil,
        district: effDistrict,
        state: effState,
        pincode: effPin,
      });
      const candidateList = Array.isArray(geo.candidates) ? geo.candidates : [];
      setGeoCandidates(candidateList.length > 1 ? candidateList : []);
      const requiresConfirm = Boolean(geo.requiresPinConfirmation || geo.precision === 'coarse');
      setNeedsPinConfirm(requiresConfirm);

      const updatedForm: CustomerProfile = {
        ...form,
        houseNo: parsed.houseOrPlot || form.houseNo,
        address: rawQuery.trim() || geo.formattedAddress || form.address,
        villageLocality: effVillage || geo.villageLocality || '',
        town: effTown || geo.town || geo.city || '',
        city: effCity || geo.city || '',
        tehsil: effTehsil || geo.tehsil || '',
        district: effDistrict || geo.district || '',
        state: effState || geo.state || '',
        pincode: effPin || geo.pincode || '',
        lat: geo.lat,
        lng: geo.lng,
        locationSource: 'geocoded-address',
        locationConfirmed: !requiresConfirm,
      };
      setForm(updatedForm);
      setLocationMsg(
        geo.warning ||
          (requiresConfirm
            ? 'Approximate match found. Pick the exact locality below or drag the map pin and tap Confirm Pin.'
            : `Address Verified: ${formatFullCustomerAddress(updatedForm)}`)
      );
    } catch (err) {
      setLocationMsg(
        err instanceof Error
          ? err.message
          : 'Unable to find that exact address. Please select a suggested locality or drop a pin on the map.'
      );
    } finally {
      setGpsLoading(false);
    }
  };

  const handleGeocodeAddress = async () => {
    setLocationMsg('');
    const effTownOrCity = (form.town || form.city).trim();
    const validationErr = validateCustomerAddressFields({
      address: fullAddressLine || form.address,
      city: effTownOrCity || form.villageLocality,
      tehsil: form.tehsil,
      district: form.district,
      state: form.state,
      pincode: form.pincode,
    });
    if (validationErr) {
      setLocationMsg(validationErr);
      return;
    }

    setGpsLoading(true);
    try {
      const freeParsed = parseFreeformIndianAddress(fullAddressLine || form.address);
      const effCity = effTownOrCity || (form.villageLocality || '').trim() || freeParsed.city;
      const effState = form.state.trim() || freeParsed.state;
      const effPin = freeParsed.pincode || form.pincode.trim();
      const geo = await geocodeAddressViaServer({
        address: fullAddressLine || form.address,
        city: effCity || form.tehsil || form.district,
        tehsil: form.tehsil,
        district: form.district,
        state: effState,
        pincode: effPin,
      });
      const candidateList = Array.isArray(geo.candidates) ? geo.candidates : [];
      setGeoCandidates(candidateList.length > 1 ? candidateList : []);
      const requiresConfirm = Boolean(geo.requiresPinConfirmation || geo.precision === 'coarse');
      setNeedsPinConfirm(requiresConfirm);

      const updatedForm: CustomerProfile = {
        ...form,
        address: form.address || geo.formattedAddress || form.address,
        villageLocality: form.villageLocality || geo.city || '',
        town: form.town || effCity || geo.city || '',
        city: effCity || geo.city || '',
        tehsil: form.tehsil || geo.tehsil || '',
        district: form.district || geo.district || '',
        state: effState || geo.state || '',
        pincode: effPin || geo.pincode || '',
        lat: geo.lat,
        lng: geo.lng,
        locationSource: 'geocoded-address',
        locationConfirmed: !requiresConfirm,
      };
      setForm(updatedForm);
      setLocationMsg(
        geo.warning ||
          (requiresConfirm
            ? 'Approximate match found. Pick the closest result below or drag the map pin to your exact location.'
            : `Address Verified: ${formatFullCustomerAddress(updatedForm)}`)
      );
    } catch (err) {
      setLocationMsg(
        err instanceof Error
          ? err.message
          : 'Address lookup failed. Please enter your village, locality, landmark, or district name.'
      );
    } finally {
      setGpsLoading(false);
    }
  };

  const handleFinish = async () => {
    if (custSavingRef.current) return;
    custSavingRef.current = true;
    setSaving(true);
    setLocationMsg('');
    try {
      const validationErr = validateCustomerAddressFields({
        address: fullAddressLine || form.address,
        city: form.town || form.city || form.villageLocality,
        tehsil: form.tehsil,
        district: form.district,
        state: form.state,
        pincode: form.pincode,
      });
      if (validationErr && !form.locationConfirmed) {
        throw new Error(validationErr);
      }

      const freeParsed = parseFreeformIndianAddress(fullAddressLine || form.address);
      let lat = form.lat;
      let lng = form.lng;
      let locSource = form.locationSource;
      let resolvedCity = (form.town || form.city || form.villageLocality || '').trim() || freeParsed.city;
      let resolvedTehsil = form.tehsil.trim();
      let resolvedDistrict = form.district.trim();
      let resolvedState = form.state.trim() || freeParsed.state;
      let resolvedPin = freeParsed.pincode || form.pincode.trim();
      let resolvedAddr = fullAddressLine || form.address.trim();

      if (!form.locationConfirmed || !isValidLatLng(lat, lng)) {
        const geo = await geocodeAddressViaServer({
          address: fullAddressLine || form.address,
          city: resolvedCity || resolvedTehsil || resolvedDistrict,
          tehsil: resolvedTehsil,
          district: resolvedDistrict,
          state: resolvedState,
          pincode: resolvedPin,
        });
        lat = geo.lat;
        lng = geo.lng;
        locSource = 'geocoded-address';
        resolvedCity = resolvedCity || geo.city || '';
        resolvedTehsil = resolvedTehsil || geo.tehsil || '';
        resolvedDistrict = resolvedDistrict || geo.district || '';
        resolvedState = resolvedState || geo.state || '';
        resolvedPin = resolvedPin || geo.pincode || '';
        resolvedAddr = resolvedAddr || geo.formattedAddress || resolvedCity;
        if (geo.requiresPinConfirmation || geo.precision === 'coarse') {
          if (Array.isArray(geo.candidates) && geo.candidates.length > 0) {
            setGeoCandidates(geo.candidates);
          }
          setNeedsPinConfirm(true);
          setForm((prev) => ({
            ...prev,
            lat,
            lng,
            locationSource: 'geocoded-address',
            locationConfirmed: false,
          }));
          throw new Error(
            'Your address match is approximate. Please choose an exact matching address or drag & confirm the map pin.'
          );
        }
      }

      if (!isValidLatLng(lat, lng)) {
        throw new Error('Could not resolve valid location coordinates. Use GPS or place a pin on the map.');
      }

      await onComplete(
        {
          ...form,
          fullName: form.fullName.trim() || 'Customer',
          mobile: form.mobile.trim() || authPhone || '',
          email: form.email.trim() || authEmail || '',
          villageLocality: form.villageLocality?.trim() || undefined,
          town: form.town?.trim() || resolvedCity || undefined,
          address: resolvedAddr || resolvedCity || 'Delivery Location',
          tehsil: resolvedTehsil,
          city: resolvedCity || resolvedTehsil || resolvedDistrict,
          district: resolvedDistrict || resolvedCity,
          state: resolvedState,
          country: (form.country || 'India').trim(),
          pincode: resolvedPin,
          lat,
          lng,
          locationSource: locSource && locSource !== 'pincode-centroid' ? locSource : 'geocoded-address',
          locationConfirmed: true,
        },
        pendingCroppedPhoto
      );
      clearFormDraft(custDraftKey);
    } catch (err) {
      const localDataPreserved = hasPersistedFormDraft(custDraftKey);
      setLocationMsg(
        formatFirestorePermissionError(err, { localDataPreserved }) ||
          'Failed to save customer profile.'
      );
    } finally {
      custSavingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-gradient-to-r from-[#0D47A1] to-[#1565C0] text-white px-4 h-14 flex items-center justify-between gap-3 sticky top-0 z-30 shadow-sm">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-white/10 cursor-pointer"
            aria-label={t('nav.goBack')}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-display font-bold text-base sm:text-lg truncate">{t('nav.customerRegister')}</h1>
        </div>
      </header>

      <main className="max-w-xl w-full mx-auto px-4 py-5 flex-1">
        <div className="grid grid-cols-3 gap-2 p-1.5 bg-white rounded-2xl border border-slate-200 mb-5 shadow-sm">
          {([
            { id: 'personal', label: t('reg.cust.fullName').replace(' *', '') },
            { id: 'address', label: t('home.savedDeliveryAddr').split('(')[0].trim() },
            { id: 'confirm', label: t('common.submit') },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (tab.id !== 'personal' && !isAuthVerified) {
                  setStepGuardMsg(t('auth.pleaseVerifyFirst'));
                  return;
                }
                if (tab.id === 'confirm' && needsPinConfirm) {
                  setLocationMsg(
                    'Approximate area match selected. Please choose an exact match or drag and confirm the pin on the map first.'
                  );
                  return;
                }
                setStepGuardMsg('');
                setStep(tab.id);
              }}
              className={`py-2 px-3 rounded-xl text-xs font-bold transition-colors cursor-pointer truncate ${
                step === tab.id ? 'bg-[#1565C0] text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 space-y-4">
          {step === 'personal' && (
            <>
              <div className="flex flex-col items-center text-center pb-2 border-b border-slate-100">
                <div className="relative">
                  <div
                    onClick={() => {
                      setPhotoError('');
                      setShowPhotoSourceSheet(true);
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setPhotoError('');
                        setShowPhotoSourceSheet(true);
                      }
                    }}
                    aria-label={form.photoUrl ? t('profile.changePhoto') : t('profile.addPhoto')}
                    className="relative w-24 h-24 rounded-full overflow-hidden border-4 border-[#CFE2FF] shadow-sm bg-slate-50 cursor-pointer"
                  >
                    {form.photoUrl && !photoLoadError ? (
                      <img
                        src={form.photoUrl}
                        alt={form.fullName || t('profile.photoTitle')}
                        referrerPolicy="no-referrer"
                        decoding="async"
                        onError={() => setPhotoLoadError(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <UserPortrait name={form.fullName || 'Customer'} />
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoError('');
                      setShowPhotoSourceSheet(true);
                    }}
                    aria-label={form.photoUrl ? t('profile.changePhoto') : t('profile.addPhoto')}
                    className="absolute -bottom-0.5 -right-0.5 w-8 h-8 rounded-full bg-[#1565C0] hover:bg-[#0D47A1] text-white border-2 border-white shadow-md flex items-center justify-center cursor-pointer"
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

                <p className="mt-2.5 text-xs font-bold text-slate-700">{t('profile.photoTitle')}</p>

                <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EAF3FF] hover:bg-[#DCEBFF] border border-[#CFE2FF] text-[#1565C0] text-xs font-bold cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{t('profile.takePhoto')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>{t('profile.chooseGallery')}</span>
                  </button>
                  {form.photoUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setPendingCroppedPhoto(null);
                        setPhotoLoadError(false);
                        setForm((prev) => ({ ...prev, photoUrl: '' }));
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold cursor-pointer"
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
              </div>

              <div className="space-y-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-500">{t('reg.cust.fullName')}</span>
                  <div className="mt-1 flex items-center gap-2.5 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus-within:border-[#1565C0] focus-within:bg-white">
                    <User className="w-4 h-4 text-[#1565C0]" />
                    <input
                      type="text"
                      placeholder={t('auth.fullNamePlaceholder')}
                      value={form.fullName}
                      onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                      className="w-full bg-transparent text-sm font-semibold text-slate-900 outline-none"
                    />
                  </div>
                </label>

                <RealPhoneOtpWidget
                  phone={form.mobile}
                  onChangePhone={(val) => setForm({ ...form, mobile: val })}
                  verifiedLabel={authPhone || undefined}
                  accentColor="blue"
                  onVerified={(verifiedPhone) => {
                    setForm((prev) => ({ ...prev, mobile: verifiedPhone }));
                    setStepGuardMsg('');
                  }}
                />

                {!isAuthVerified && (
                  <div className="space-y-2">
                    <EmailPasswordWidget
                      defaultEmail={form.email}
                      onSuccess={(em) => {
                        setForm((prev) => ({ ...prev, email: em }));
                        setStepGuardMsg('');
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => void handleGoogleVerify()}
                      className="w-full py-2.5 px-3 rounded-xl border border-[#CFE2FF] bg-[#EAF3FF] hover:bg-[#DCEBFF] text-[#1565C0] font-bold text-xs cursor-pointer"
                    >
                      {t('auth.googleBtn')}
                    </button>
                  </div>
                )}

                <label className="block">
                  <span className="text-xs font-medium text-slate-500">{t('reg.cust.email')}</span>
                  <div className="mt-1 flex items-center gap-2.5 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus-within:border-[#1565C0] focus-within:bg-white">
                    <Mail className="w-4 h-4 text-[#1565C0]" />
                    <input
                      type="email"
                      placeholder={t('auth.emailPlaceholder')}
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      className="w-full bg-transparent text-sm font-semibold text-slate-900 outline-none"
                    />
                  </div>
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">{t('reg.cust.gender')}</span>
                    <select
                      value={form.gender}
                      onChange={(e) => setForm({ ...form, gender: e.target.value })}
                      className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 text-sm font-semibold text-slate-900 outline-none"
                    >
                      <option value="Male">{t('reg.cust.male')}</option>
                      <option value="Female">{t('reg.cust.female')}</option>
                      <option value="Other">{t('reg.cust.other')}</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">{t('reg.cust.dob')}</span>
                    <div className="mt-1 flex items-center gap-2 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50">
                      <Calendar className="w-4 h-4 text-[#1565C0] shrink-0" />
                      <input
                        type="date"
                        value={form.dob}
                        onChange={(e) => setForm({ ...form, dob: e.target.value })}
                        className="w-full bg-transparent text-sm font-semibold text-slate-900 outline-none tabular-nums"
                      />
                    </div>
                  </label>
                </div>
              </div>

              {stepGuardMsg && (
                <p className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
                  {stepGuardMsg}
                </p>
              )}

              <button
                type="button"
                onClick={() => {
                  if (!isAuthVerified) {
                    setStepGuardMsg(t('auth.pleaseVerifyFirst'));
                    return;
                  }
                  setStep('address');
                }}
                className={`w-full min-h-[48px] rounded-2xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                  isAuthVerified
                    ? 'bg-[#1565C0] hover:bg-[#0D47A1] text-white'
                    : 'bg-slate-200 text-slate-500'
                }`}
              >
                <span>{isAuthVerified ? t('reg.cust.addrHeading') : t('auth.pleaseVerifyFirst')}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          )}

          {step === 'address' && (
            <>
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display font-bold text-slate-900 text-base">
                  {t('reg.cust.addrHeading')}
                </h2>
                {form.locationConfirmed && (
                  <span className="text-xs font-bold text-emerald-700">{t('home.gpsLocked')}</span>
                )}
              </div>

              <div className="space-y-2.5">
                <div>
                  <PanIndiaAddressSearch
                    initialValue={form.address}
                    placeholder="Enter complete address (e.g. Parwariya Village, Fatehganj West, Tehsil Meerganj, District Bareilly, UP 243501)"
                    searchBusy={gpsLoading}
                    onQueryChange={(val) =>
                      setForm((prev) => ({ ...prev, address: val, locationConfirmed: false }))
                    }
                    onSearchSubmit={(q) => void handleSearchCompleteCustomerAddress(q)}
                    onSelectSuggestion={handleSelectSuggestion}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">{t('reg.cust.houseNo')}</span>
                    <input
                      type="text"
                      placeholder="H-12 / Shop 4"
                      value={form.houseNo || ''}
                      onChange={(e) => setForm({ ...form, houseNo: e.target.value })}
                      className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 text-sm font-semibold text-slate-900 outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">{t('reg.cust.landmark')}</span>
                    <input
                      type="text"
                      placeholder={t('reg.cust.landmark')}
                      value={form.landmark || ''}
                      onChange={(e) => setForm({ ...form, landmark: e.target.value, locationConfirmed: false })}
                      className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 text-sm font-semibold text-slate-900 outline-none"
                    />
                  </label>
                </div>

                <label className="block">
                  <span className="text-xs font-medium text-slate-500">{t('reg.cust.street')}</span>
                  <div className="mt-1 flex items-center gap-2 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus-within:border-[#1565C0]">
                    <MapPin className="w-4 h-4 text-[#1565C0]" />
                    <input
                      type="text"
                      placeholder={t('reg.cust.street')}
                      value={form.address}
                      onChange={(e) => setForm({ ...form, address: e.target.value, locationConfirmed: false })}
                      className="w-full bg-transparent text-sm font-semibold text-slate-900 outline-none"
                    />
                  </div>
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">Village / Locality</span>
                    <input
                      type="text"
                      placeholder="e.g. Bhitaura"
                      value={form.villageLocality || ''}
                      onChange={(e) => setForm({ ...form, villageLocality: e.target.value })}
                      className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 text-sm font-semibold text-slate-900 outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">Town / City</span>
                    <input
                      type="text"
                      placeholder={t('reg.cust.city')}
                      value={form.town || form.city}
                      onChange={(e) => setForm({ ...form, town: e.target.value, city: e.target.value })}
                      className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 text-sm font-semibold text-slate-900 outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">{t('reg.cust.tehsil')}</span>
                    <input
                      type="text"
                      placeholder={t('reg.cust.tehsil')}
                      value={form.tehsil}
                      onChange={(e) => setForm({ ...form, tehsil: e.target.value })}
                      className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 text-sm font-semibold text-slate-900 outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">{t('reg.cust.district')}</span>
                    <input
                      type="text"
                      placeholder={t('reg.cust.district')}
                      value={form.district}
                      onChange={(e) => setForm({ ...form, district: e.target.value })}
                      className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 text-sm font-semibold text-slate-900 outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">{t('reg.cust.state')}</span>
                    <input
                      type="text"
                      placeholder={t('reg.cust.state')}
                      value={form.state}
                      onChange={(e) => setForm({ ...form, state: e.target.value })}
                      className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 text-sm font-semibold text-slate-900 outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">Postal Code (PIN) (Optional)</span>
                    <input
                      type="text"
                      maxLength={6}
                      placeholder="Optional postal PIN (e.g. 243001)"
                      value={form.pincode}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          pincode: e.target.value.replace(/[^\d]/g, '').slice(0, 6),
                        })
                      }
                      className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 text-sm font-semibold text-slate-900 outline-none tabular-nums"
                    />
                  </label>
                  <label className="block col-span-2">
                    <span className="text-xs font-medium text-slate-500">Country</span>
                    <input
                      type="text"
                      placeholder="India"
                      value={form.country || 'India'}
                      onChange={(e) => setForm({ ...form, country: e.target.value })}
                      className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 text-sm font-semibold text-slate-900 outline-none"
                    />
                  </label>
                </div>

                {(pinBusy || pinInfo || pinErr) && (
                  <div className="rounded-xl bg-[#EAF3FF]/80 border border-[#CFE2FF] px-3 py-2 text-[11px] space-y-1.5">
                    {pinBusy && <span className="font-semibold text-[#1565C0]">{t('addr.pinLookingUp')}</span>}
                    {pinErr && <span className="font-semibold text-amber-800">{pinErr}</span>}
                    {pinInfo && !pinBusy && (
                      <>
                        <div className="font-bold text-slate-900">
                          Postal PIN {pinInfo.pincode} (text only): {pinInfo.district}, {pinInfo.state}
                        </div>
                        {pinInfo.localities.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-slate-600 font-semibold">{t('addr.areaPo')}</span>
                            {pinInfo.localities.slice(0, 6).map((loc) => (
                              <button
                                key={loc}
                                type="button"
                                onClick={() =>
                                  setForm((prev) => ({
                                    ...prev,
                                    villageLocality: prev.villageLocality || loc,
                                    address: prev.address || loc,
                                  }))
                                }
                                className="px-2 py-0.5 rounded-lg bg-white border border-[#CFE2FF] text-[#1565C0] font-bold hover:bg-[#DCEBFF] cursor-pointer"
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

                {geoCandidates.length > 1 && (
                  <div className="rounded-2xl border border-[#CFE2FF] bg-white p-2.5 space-y-1.5">
                    <div className="text-[11px] font-bold text-[#0D47A1]">
                      Multiple matching locations found — select your exact village/locality:
                    </div>
                    <div className="space-y-1 max-h-48 overflow-y-auto">
                      {geoCandidates.map((cand) => (
                        <button
                          key={cand.id}
                          type="button"
                          onClick={() => handleSelectSuggestion(cand)}
                          className="w-full text-left px-2.5 py-2 rounded-xl border border-slate-100 hover:border-[#1565C0] hover:bg-[#EAF3FF]/70 text-xs transition-colors cursor-pointer"
                        >
                          <div className="font-bold text-slate-900">{cand.formatted}</div>
                          <div className="text-[10px] text-slate-600">
                            {[cand.city, cand.tehsil, cand.district, cand.state].filter(Boolean).join(' · ')}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <LocationPinPickerMap
                lat={form.lat}
                lng={form.lng}
                locationSource={form.locationSource || 'geocoded-address'}
                requiresPinConfirmation={needsPinConfirm}
                busyGps={gpsLoading}
                heightClassName="h-48"
                title="Verify Delivery Pin on Map"
                addressLabel={
                  formatAuthenticLocationLabel(
                    {
                      villageLocality: form.villageLocality,
                      town: form.town || form.city,
                      tehsil: form.tehsil,
                      district: form.district,
                      state: form.state,
                      pincode: form.pincode,
                      country: form.country,
                    },
                    { includeCountry: true, includePincode: true }
                  ) || form.address
                }
                onRequestLiveGps={() => {
                  setNeedsPinConfirm(false);
                  void handleDetectGps();
                }}
                onConfirmCurrentPin={() => {
                  setNeedsPinConfirm(false);
                  setLocationMsg('Delivery map pin confirmed.');
                }}
                onChangeCoordinates={(nextLat, nextLng, source) => {
                  setNeedsPinConfirm(false);
                  setForm((prev) => ({
                    ...prev,
                    lat: nextLat,
                    lng: nextLng,
                    locationSource: source,
                    locationConfirmed: true,
                  }));
                  setLocationMsg(`Map pin updated: ${nextLat}, ${nextLng}`);
                }}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={gpsLoading}
                  onClick={() => void handleDetectGps()}
                  className="min-h-[44px] rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {gpsLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <LocateFixed className="w-4 h-4" />}
                  <span>{gpsLoading ? t('reg.cust.detecting') : t('reg.cust.useGps')}</span>
                </button>
                <button
                  type="button"
                  disabled={gpsLoading}
                  onClick={() => void handleGeocodeAddress()}
                  className="min-h-[44px] rounded-2xl border border-[#1565C0] text-[#1565C0] hover:bg-[#EAF3FF] font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <MapPin className="w-4 h-4" />
                  <span>Verify Typed Address</span>
                </button>
              </div>

              {locationMsg && (
                <p className="text-xs font-semibold text-slate-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl whitespace-normal break-words">
                  {locationMsg}
                </p>
              )}

              <button
                type="button"
                onClick={() => {
                  if (needsPinConfirm) {
                    setLocationMsg(
                      'Approximate area match selected. Please choose an exact match or drag and confirm the pin on the map first.'
                    );
                    return;
                  }
                  const err = validateCustomerAddressFields({
                    address: fullAddressLine || form.address,
                    city: form.city,
                    tehsil: form.tehsil,
                    district: form.district,
                    state: form.state,
                    pincode: form.pincode,
                  });
                  if (err && !form.locationConfirmed) {
                    setLocationMsg(err);
                    return;
                  }
                  setLocationMsg('');
                  setStep('confirm');
                }}
                className="w-full min-h-[48px] rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{t('common.submit')}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          )}

          {step === 'confirm' && (
            <>
              <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
                <div className="w-14 h-14 rounded-full overflow-hidden border-2 border-[#CFE2FF] bg-slate-50 shrink-0">
                  {form.photoUrl && !photoLoadError ? (
                    <img
                      src={form.photoUrl}
                      alt={form.fullName || t('nav.customer')}
                      referrerPolicy="no-referrer"
                      decoding="async"
                      onError={() => setPhotoLoadError(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <UserPortrait name={form.fullName || 'Customer'} />
                  )}
                </div>
                <div>
                  <h2 className="font-display font-bold text-slate-900">{t('reg.cust.title')}</h2>
                  <p className="text-xs text-slate-500">{t('reg.cust.subtitle')}</p>
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">{t('reg.cust.fullName')}</dt>
                  <dd className="font-semibold text-slate-900">{form.fullName || t('nav.customer')}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">{t('reg.cust.mobile')}</dt>
                  <dd className="font-semibold text-slate-900 tabular-nums">{form.mobile || '—'}</dd>
                </div>
                <div className="col-span-2 bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-1.5">
                  <dt className="text-xs font-bold text-slate-500">{t('home.savedDeliveryAddr')}</dt>
                  <dd className="font-bold text-slate-900 whitespace-normal break-words leading-snug">
                    {formatFullCustomerAddress(form) || '—'}
                  </dd>
                  <div className="grid grid-cols-2 gap-2 pt-1 text-xs text-slate-600">
                    <div>{t('reg.cust.city')}: <strong className="text-slate-900">{form.city || '—'}</strong></div>
                    <div>{t('reg.cust.tehsil')}: <strong className="text-slate-900">{form.tehsil || '—'}</strong></div>
                    <div>{t('reg.cust.district')}: <strong className="text-slate-900">{form.district || '—'}</strong></div>
                    <div>{t('reg.cust.state')}: <strong className="text-slate-900">{form.state || '—'}</strong></div>
                    <div className="col-span-2">
                      {t('reg.cust.pincode')}: <strong className="text-[#1565C0] tabular-nums">{form.pincode || '—'}</strong>
                    </div>
                  </div>
                </div>
                <div className="col-span-2">
                  <dt className="text-xs text-slate-500">GPS</dt>
                  <dd className="font-mono-num text-xs font-bold text-[#1565C0]">
                    {form.lat !== 0 ? `${form.lat}, ${form.lng}` : '—'}
                  </dd>
                </div>
              </dl>

              {locationMsg && (
                <p className="text-xs font-semibold text-rose-700 bg-rose-50 px-3 py-2 rounded-xl whitespace-normal break-words">
                  {locationMsg}
                </p>
              )}

              <button
                type="button"
                disabled={saving}
                onClick={() => void handleFinish()}
                className="w-full min-h-[48px] rounded-2xl bg-gradient-to-r from-[#1565C0] to-[#0D47A1] hover:from-[#0D47A1] hover:to-[#0B3C8A] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                <span>{saving ? t('common.saving') : t('reg.cust.saveContinue')}</span>
              </button>
            </>
          )}
        </div>
      </main>

      {/* Photo Source Selection Sheet */}
      {showPhotoSourceSheet && (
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
                  <ImagePlus className="w-5 h-5" />
                </span>
                <div>
                  <div className="text-sm font-bold text-slate-900">{t('profile.chooseGallery')}</div>
                  <div className="text-[11px] text-slate-600">{t('product.galleryBtn')}</div>
                </div>
              </button>

              {form.photoUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setPendingCroppedPhoto(null);
                    setPhotoLoadError(false);
                    setForm((prev) => ({ ...prev, photoUrl: '' }));
                    setShowPhotoSourceSheet(false);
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

      {/* Circular Profile Crop Modal */}
      {pendingCropFile && (
        <ProfilePhotoCropModal
          imageFile={pendingCropFile}
          onCancel={() => setPendingCropFile(null)}
          onConfirmCrop={handleConfirmCroppedPhoto}
        />
      )}
    </div>
  );
};

interface RetailerRegistrationProps {
  profile: RetailerProfile;
  authUid: string | null;
  authEmail?: string | null;
  authPhone?: string | null;
  onBack: () => void;
  onComplete: (profile: RetailerProfile) => Promise<void> | void;
}

export const RetailerRegistration: React.FC<RetailerRegistrationProps> = ({
  profile,
  authUid,
  authEmail,
  authPhone,
  onBack,
  onComplete,
}) => {
  const { t } = useLanguage();
  const retDraftKey = `ret_reg:${authUid || 'anon'}`;
  const retDraft = loadFormDraft<{
    step?: 'personal' | 'business' | 'gst';
    form?: Partial<RetailerProfile>;
  }>(retDraftKey);
  const retSavingRef = useRef(false);

  const [step, setStep] = useState<'personal' | 'business' | 'gst'>(retDraft?.step || 'personal');
  const [stepGuardMsg, setStepGuardMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [locMsg, setLocMsg] = useState('');
  const [shopGeoCandidates, setShopGeoCandidates] = useState<AddressSuggestion[]>([]);
  const [shopNeedsPinConfirm, setShopNeedsPinConfirm] = useState(false);
  const [pinInfo, setPinInfo] = useState<IndianPincodeInfo | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinErr, setPinErr] = useState('');
  const [coordSource, setCoordSource] = useState<LocationPinSource | null>(
    (retDraft?.form?.locationSource ?? profile.locationSource) &&
      (retDraft?.form?.locationSource ?? profile.locationSource) !== 'pincode-centroid'
      ? (retDraft?.form?.locationSource ?? profile.locationSource) || null
      : isValidLatLng(retDraft?.form?.lat ?? profile.lat, retDraft?.form?.lng ?? profile.lng)
        ? 'gps'
        : null
  );
  const autoGpsTriedRef = useRef(false);

  const [form, setForm] = useState<RetailerProfile>({
    ...profile,
    fullName:
      retDraft?.form?.fullName ||
      (profile.fullName && profile.fullName !== 'Retailer' ? profile.fullName : ''),
    fatherName: retDraft?.form?.fatherName || '',
    mobile: authPhone || retDraft?.form?.mobile || profile.mobile || '',
    email: authEmail || retDraft?.form?.email || profile.email || '',
    shopName: retDraft?.form?.shopName || '',
    shopType: retDraft?.form?.shopType || '',
    bio: retDraft?.form?.bio || '',
    ownerPhoto: undefined,
    shopPhoto: undefined,
    country: retDraft?.form?.country || 'India',
    state: retDraft?.form?.state || '',
    district: retDraft?.form?.district || '',
    tehsil: retDraft?.form?.tehsil || '',
    block: retDraft?.form?.block || '',
    villageLocality: retDraft?.form?.villageLocality || '',
    town: retDraft?.form?.town || '',
    city: retDraft?.form?.city || '',
    ward: retDraft?.form?.ward || '',
    pincode: retDraft?.form?.pincode || '',
    houseNo: retDraft?.form?.houseNo || '',
    landmark: retDraft?.form?.landmark || '',
    lat: retDraft?.form?.lat ?? profile.lat,
    lng: retDraft?.form?.lng ?? profile.lng,
    locationSource: retDraft?.form?.locationSource ?? undefined,
    gstNumber: retDraft?.form?.gstNumber || '',
    panNumber: retDraft?.form?.panNumber || '',
    bankAccount: retDraft?.form?.bankAccount || '',
    ifscCode: retDraft?.form?.ifscCode || '',
    upiId: retDraft?.form?.upiId || '',
    coverageAreaKm: retDraft?.form?.coverageAreaKm ?? 15,
    deliveryBaseFee: retDraft?.form?.deliveryBaseFee ?? 50,
    deliveryBaseKm: retDraft?.form?.deliveryBaseKm ?? 5,
    deliveryExtraPerKm: retDraft?.form?.deliveryExtraPerKm ?? 10,
    fare5Km: retDraft?.form?.fare5Km ?? 50,
    fare10Km: retDraft?.form?.fare10Km ?? 100,
    fare15Km: retDraft?.form?.fare15Km ?? 150,
  });

  useEffect(() => {
    saveFormDraft(retDraftKey, { step, form });
  }, [retDraftKey, step, form]);

  const isAuthVerified = Boolean(authUid);

  useEffect(() => {
    setForm((prev) => ({
      ...prev,
      mobile: prev.mobile || authPhone || profile.mobile || '',
      email: prev.email || authEmail || profile.email || '',
    }));
  }, [authPhone, authEmail, profile.mobile, profile.email]);

  // Optional postal PIN lookup ONLY prefills postal text (tehsil/district/state) — NEVER touches lat/lng or coordSource
  useEffect(() => {
    const cleanPin = form.pincode.trim();
    if (step !== 'business' || !/^[1-9]\d{5}$/.test(cleanPin)) {
      if (cleanPin.length < 6) {
        setPinInfo(null);
        setPinErr('');
      }
      return;
    }

    const applyRetailerPostalText = (info: IndianPincodeInfo) => {
      setPinInfo(info);
      setForm((prev) => ({
        ...prev,
        tehsil: prev.tehsil || info.tehsil || '',
        district: prev.district || info.district || '',
        state: prev.state || info.state || '',
      }));
    };

    const cachedPin = getCachedIndianPincode(cleanPin);
    if (cachedPin) {
      setPinBusy(false);
      setPinErr('');
      applyRetailerPostalText(cachedPin);
      return;
    }

    let cancelled = false;
    setPinBusy(true);
    setPinErr('');
    void lookupIndianPincodeViaServer(cleanPin)
      .then((info) => {
        if (cancelled) return;
        applyRetailerPostalText(info);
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
  }, [step, form.pincode]);

  const handleGoogleVerify = async () => {
    setStepGuardMsg('');
    try {
      const res = await signInWithPopup(auth, googleProvider);
      setForm((prev) => ({
        ...prev,
        fullName: prev.fullName || res.user.displayName || '',
        email: res.user.email || prev.email,
      }));
    } catch (err) {
      setStepGuardMsg(formatFirebaseAuthError(err));
    }
  };

  const handlePhotoUpload = async (file: File, field: 'ownerPhoto' | 'shopPhoto') => {
    try {
      const compressed = await compressImageForFirestore(file);
      setForm((prev) => ({ ...prev, [field]: compressed }));
    } catch (err) {
      console.error('[OPM Retailer Photo Processing Error]', { field, error: err });
      setStepGuardMsg('Could not process selected photo.');
    }
  };

  const handleDetectGps = async () => {
    setLocMsg('');
    setGpsLoading(true);
    try {
      const gps = await getCurrentBrowserGps();
      const cachedRev = getCachedReverseGeocode(gps.lat, gps.lng);
      setForm((prev) => ({
        ...prev,
        landmark: prev.landmark || cachedRev?.addressLine1 || cachedRev?.formattedAddress || '',
        villageLocality: prev.villageLocality || cachedRev?.villageLocality || '',
        town: prev.town || cachedRev?.town || cachedRev?.city || '',
        city: prev.city || cachedRev?.city || cachedRev?.villageLocality || '',
        tehsil: prev.tehsil || cachedRev?.tehsil || '',
        district: prev.district || cachedRev?.district || '',
        state: prev.state || cachedRev?.state || '',
        pincode: prev.pincode || cachedRev?.pincode || '',
        lat: gps.lat,
        lng: gps.lng,
        locationSource: 'gps',
      }));
      setCoordSource('gps');
      setLocMsg(`Shop GPS Locked: ${gps.lat}, ${gps.lng}`);
      setGpsLoading(false);

      if (!cachedRev) {
        void reverseGeocodeViaServer(gps.lat, gps.lng)
          .then((rev) => {
            setForm((prev) => {
              if (prev.lat !== gps.lat || prev.lng !== gps.lng) return prev;
              return {
                ...prev,
                landmark: prev.landmark || rev.addressLine1 || rev.formattedAddress,
                villageLocality: prev.villageLocality || rev.villageLocality || '',
                town: prev.town || rev.town || rev.city,
                city: prev.city || rev.city || rev.villageLocality || '',
                tehsil: prev.tehsil || rev.tehsil || '',
                district: prev.district || rev.district,
                state: prev.state || rev.state,
                pincode: prev.pincode || rev.pincode,
              };
            });
          })
          .catch(() => undefined);
      }
    } catch (err) {
      setLocMsg(
        err instanceof Error
          ? err.message
          : 'GPS disabled. Enter shop town/city, street, and PIN code below and tap "Verify Typed Address".'
      );
      setGpsLoading(false);
    }
  };

  useEffect(() => {
    if (step !== 'business' || autoGpsTriedRef.current || isValidLatLng(form.lat, form.lng)) return;
    autoGpsTriedRef.current = true;
    void handleDetectGps();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const handleSelectShopSuggestion = (item: AddressSuggestion) => {
    setPinErr('');
    setShopGeoCandidates([]);
    const requiresConfirm = Boolean(item.requiresPinConfirmation || item.matchPrecision === 'coarse');
    setShopNeedsPinConfirm(requiresConfirm);
    setForm((prev) => ({
      ...prev,
      landmark: item.addressLine1 || item.formatted || prev.landmark,
      villageLocality: item.villageLocality || prev.villageLocality || item.city || '',
      town: item.town || item.city || prev.town || prev.city,
      city: item.city || item.villageLocality || prev.city,
      tehsil: item.tehsil || prev.tehsil,
      district: item.district || prev.district,
      state: item.state || prev.state,
      pincode: item.pincode || prev.pincode,
      lat: item.lat,
      lng: item.lng,
      locationSource: 'geocoded-address',
    }));
    setCoordSource('geocoded-address');
    setLocMsg(
      requiresConfirm
        ? 'Approximate shop area match — please drag the map pin to your exact shop entrance or tap Confirm Pin.'
        : `Shop Location Selected: ${item.formatted || item.city || item.state} (${item.lat}, ${item.lng})`
    );
  };

  const handleSearchCompleteShopAddress = async (rawQuery: string) => {
    setLocMsg('');
    const parsed = parseStructuredIndianAddress(rawQuery);
    if (parsed.isPinOnly) {
      setLocMsg(
        'Please enter your complete shop address (village/market, town, tehsil, district) rather than PIN code alone.'
      );
      return;
    }
    const effVillage = parsed.villageOrMohalla || (form.villageLocality || '').trim();
    const effTown = parsed.nearbyTown || (form.town || '').trim();
    const effTehsil = parsed.tehsil || form.tehsil.trim();
    const effDistrict = parsed.district || form.district.trim();
    const effState = parsed.state || form.state.trim();
    const effPin = parsed.pincode || form.pincode.trim();
    const effCity = effVillage || effTown || form.city.trim() || effTehsil || effDistrict;

    setForm((prev) => ({
      ...prev,
      houseNo: parsed.houseOrPlot || prev.houseNo,
      landmark: rawQuery.trim(),
      villageLocality: effVillage || prev.villageLocality,
      town: effTown || prev.town,
      city: effCity || prev.city,
      tehsil: effTehsil || prev.tehsil,
      district: effDistrict || prev.district,
      state: effState || prev.state,
      pincode: effPin || prev.pincode,
    }));

    setGpsLoading(true);
    try {
      const geo = await geocodeAddressViaServer({
        address: parsed.cleanedPlaceQuery || rawQuery.trim(),
        city: effCity || effDistrict,
        tehsil: effTehsil,
        district: effDistrict,
        state: effState,
        pincode: effPin,
      });
      const candidateList = Array.isArray(geo.candidates) ? geo.candidates : [];
      setShopGeoCandidates(candidateList.length > 1 ? candidateList : []);
      const requiresConfirm = Boolean(geo.requiresPinConfirmation || geo.precision === 'coarse');
      setShopNeedsPinConfirm(requiresConfirm);
      const nextSrc: LocationPinSource = 'geocoded-address';
      setForm((prev) => ({
        ...prev,
        houseNo: parsed.houseOrPlot || prev.houseNo,
        landmark: rawQuery.trim() || geo.formattedAddress || prev.landmark,
        villageLocality: effVillage || geo.villageLocality || '',
        town: effTown || geo.town || geo.city || '',
        city: effCity || geo.city || '',
        tehsil: effTehsil || geo.tehsil || '',
        district: effDistrict || geo.district || '',
        state: effState || geo.state || '',
        pincode: effPin || geo.pincode || '',
        lat: geo.lat,
        lng: geo.lng,
        locationSource: nextSrc,
      }));
      setCoordSource(nextSrc);
      setLocMsg(
        geo.warning ||
          (requiresConfirm
            ? 'Approximate match found. Pick your exact locality below or drag & confirm the map pin.'
            : `Shop Coordinates Verified: ${effCity || geo.city || geo.state || ''} (${geo.lat}, ${geo.lng})`)
      );
    } catch (err) {
      setLocMsg(err instanceof Error ? err.message : 'Shop address lookup failed.');
    } finally {
      setGpsLoading(false);
    }
  };

  const handleResolveShopAddress = async () => {
    setLocMsg('');
    setGpsLoading(true);
    try {
      const addrText = composeIndianAddressLine({
        houseNo: form.houseNo,
        address: form.landmark,
        landmark: form.ward,
      });
      const freeParsed = parseFreeformIndianAddress(addrText);
      const effCity =
        (form.town || form.city || form.villageLocality || '').trim() ||
        freeParsed.city ||
        form.district.trim();
      const effState = form.state.trim() || freeParsed.state;
      const effPin = freeParsed.pincode || form.pincode.trim();
      const geo = await geocodeAddressViaServer({
        address: addrText,
        city: effCity,
        tehsil: form.tehsil,
        district: form.district,
        state: effState,
        pincode: effPin,
      });
      const candidateList = Array.isArray(geo.candidates) ? geo.candidates : [];
      setShopGeoCandidates(candidateList.length > 1 ? candidateList : []);
      const requiresConfirm = Boolean(geo.requiresPinConfirmation || geo.precision === 'coarse');
      setShopNeedsPinConfirm(requiresConfirm);
      const nextSrc: LocationPinSource = 'geocoded-address';
      setForm((prev) => ({
        ...prev,
        landmark: prev.landmark || geo.formattedAddress || effCity || prev.landmark,
        villageLocality: prev.villageLocality || geo.city || '',
        town: prev.town || effCity || geo.city || '',
        city: effCity || geo.city || '',
        tehsil: prev.tehsil || geo.tehsil || '',
        district: prev.district || geo.district || '',
        state: effState || geo.state || '',
        pincode: effPin || geo.pincode || '',
        lat: geo.lat,
        lng: geo.lng,
        locationSource: nextSrc,
      }));
      setCoordSource(nextSrc);
      setLocMsg(
        geo.warning ||
          (requiresConfirm
            ? 'Approximate match found. Pick your exact locality below or drag & confirm the map pin.'
            : `Shop Coordinates Verified: ${effCity || geo.city || geo.state || ''} (${geo.lat}, ${geo.lng})`)
      );
    } catch (err) {
      setLocMsg(err instanceof Error ? err.message : 'Address lookup failed.');
    } finally {
      setGpsLoading(false);
    }
  };

  const handleComplete = async () => {
    if (retSavingRef.current) return;
    retSavingRef.current = true;
    setSaving(true);
    setLocMsg('');
    try {
      if (!auth.currentUser) {
        throw new Error('Please sign in with Phone OTP, Email, or Google before submitting your shop.');
      }

      const trimmedShopName = form.shopName.trim();
      const trimmedShopType = form.shopType.trim();
      const trimmedOwnerName = form.fullName.trim();
      const trimmedMobile = (form.mobile.trim() || authPhone || '').trim();
      const trimmedEmail = (form.email.trim() || authEmail || '').trim();
      const rawGst = form.gstNumber.trim();
      const trimmedGst = rawGst || 'UNREG';

      if (trimmedShopName.length < 2) {
        throw new Error('Please enter your shop name.');
      }
      if (trimmedShopType.length < 2) {
        throw new Error('Please select your shop category.');
      }
      if (trimmedOwnerName.length < 2) {
        throw new Error('Please enter the shop owner full name.');
      }
      if (trimmedMobile.length < 6) {
        throw new Error('Please enter a valid mobile number.');
      }
      if (rawGst && (rawGst.length < 5 || rawGst.length > 20)) {
        throw new Error('GST number must be between 5 and 20 characters (or leave blank).');
      }

      const addrText = composeIndianAddressLine({
        houseNo: form.houseNo,
        address: form.landmark,
        landmark: form.ward,
      });
      const freeParsed = parseFreeformIndianAddress(addrText);
      let lat = form.lat;
      let lng = form.lng;
      let resolvedSource: LocationPinSource =
        coordSource && coordSource !== 'pincode-centroid'
          ? coordSource
          : form.locationSource && form.locationSource !== 'pincode-centroid'
            ? form.locationSource
            : 'geocoded-address';
      let resolvedCity =
        (form.town || form.city || form.villageLocality || '').trim() || freeParsed.city;
      let resolvedTehsil = form.tehsil.trim();
      let resolvedDistrict = form.district.trim();
      let resolvedState = form.state.trim() || freeParsed.state;
      let resolvedPincode = freeParsed.pincode || form.pincode.trim();

      const pinInferred = resolvedPincode ? inferDistrictAndStateFromPincode(resolvedPincode) : null;

      if (!isValidLatLng(lat, lng)) {
        const geo = await geocodeAddressViaServer({
          address: addrText,
          city: resolvedCity || resolvedTehsil || resolvedDistrict || '',
          tehsil: resolvedTehsil,
          district: resolvedDistrict,
          state: resolvedState,
          pincode: resolvedPincode,
        });
        lat = geo.lat;
        lng = geo.lng;
        resolvedSource = 'geocoded-address';
        resolvedCity = resolvedCity || geo.city || '';
        resolvedTehsil = resolvedTehsil || geo.tehsil || '';
        resolvedDistrict = resolvedDistrict || geo.district || '';
        resolvedState = resolvedState || geo.state || '';
        resolvedPincode = resolvedPincode || geo.pincode || '';
        if (geo.requiresPinConfirmation || geo.precision === 'coarse') {
          if (Array.isArray(geo.candidates) && geo.candidates.length > 0) {
            setShopGeoCandidates(geo.candidates);
          }
          setShopNeedsPinConfirm(true);
          setForm((prev) => ({ ...prev, lat, lng, locationSource: 'geocoded-address' }));
          setStep('business');
          throw new Error(
            'Your shop address match is approximate. Please confirm your exact shop location on the map in Step 2.'
          );
        }
      }

      if (shopNeedsPinConfirm && resolvedSource !== 'gps' && resolvedSource !== 'map-pin') {
        setStep('business');
        throw new Error(
          'Please confirm your exact shop pin on the map (drag pin or tap Confirm Pin) in Step 2 before submitting.'
        );
      }

      if (pinInferred) {
        resolvedDistrict = resolvedDistrict || pinInferred.district;
        resolvedState = resolvedState || pinInferred.state;
      }

      if (!isValidLatLng(lat, lng)) {
        throw new Error('Please verify your shop location on the map or tap Use Live GPS in Step 2.');
      }
      if (resolvedPincode && !/^[1-9]\d{5}$/.test(resolvedPincode)) {
        throw new Error('Optional PIN code must be 6 digits (e.g. 243001).');
      }
      if (!resolvedCity && !resolvedDistrict) {
        throw new Error('Please enter your shop village, town, or city.');
      }
      if (!resolvedState && !resolvedDistrict) {
        throw new Error('Please enter your shop district or state.');
      }

      const cityVal = resolvedCity || resolvedDistrict;
      await onComplete({
        ...form,
        fullName: trimmedOwnerName,
        shopName: trimmedShopName,
        shopType: trimmedShopType,
        mobile: trimmedMobile,
        email: trimmedEmail,
        deliveryBaseFee: form.fare5Km,
        deliveryBaseKm: 5,
        bio:
          form.bio.trim() ||
          `${trimmedShopType} · Range ${form.coverageAreaKm} KM · 5km ₹${form.fare5Km} | 10km ₹${form.fare10Km} | 15km ₹${form.fare15Km}`,
        villageLocality: form.villageLocality?.trim() || undefined,
        town: (form.town || cityVal).trim(),
        city: cityVal,
        tehsil: resolvedTehsil,
        district: resolvedDistrict || pinInferred?.district || cityVal,
        state: resolvedState || pinInferred?.state || '',
        country: (form.country || 'India').trim(),
        ward: form.ward.trim(),
        pincode: resolvedPincode,
        gstNumber: trimmedGst,
        lat,
        lng,
        locationSource: resolvedSource,
      });
      clearFormDraft(retDraftKey);
    } catch (err) {
      const firestoreCode = extractFirestoreErrorCode(err);
      const isStructuredFirestoreErr =
        Boolean(firestoreCode) ||
        (err instanceof Error && err.message.trim().startsWith('{'));
      const localDataPreserved = hasPersistedFormDraft(retDraftKey);
      setLocMsg(
        isStructuredFirestoreErr
          ? formatFirestorePermissionError(err, { localDataPreserved })
          : formatFirebaseAuthError(err)
      );
    } finally {
      retSavingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-gradient-to-r from-[#0D47A1] to-[#1565C0] text-white px-4 h-14 flex items-center justify-between gap-3 sticky top-0 z-30 shadow-sm">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-white/10 cursor-pointer"
            aria-label={t('nav.goBack')}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-display font-bold text-base sm:text-lg truncate">
            {t('reg.ret.title')}
          </h1>
        </div>
      </header>

      <main className="max-w-xl w-full mx-auto px-4 py-5 flex-1">
        <div className="mb-4 rounded-2xl bg-[#EAF3FF] border border-[#CFE2FF] px-4 py-3 text-xs text-[#172B4D]">
          <strong className="text-[#0D47A1]">{t('reg.ret.title')}:</strong> {t('reg.ret.subtitle')}
        </div>

        <div className="grid grid-cols-3 gap-2 p-1.5 bg-white rounded-2xl border border-slate-200 mb-5 shadow-sm">
          {(
            [
              { id: 'personal', label: `1. ${t('reg.ret.shopInfo')}` },
              { id: 'business', label: `2. ${t('reg.ret.addrHeading').split('&')[0].trim()}` },
              { id: 'gst', label: `3. ${t('common.save')}` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (tab.id !== 'personal' && !isAuthVerified) {
                  setStepGuardMsg(t('auth.pleaseVerifyFirst'));
                  return;
                }
                if (tab.id !== 'personal') {
                  if (form.shopName.trim().length < 2) {
                    setStepGuardMsg(t('reg.ret.shopName'));
                    return;
                  }
                  if (form.shopType.trim().length < 2) {
                    setStepGuardMsg(t('product.shopCategory'));
                    return;
                  }
                  if (form.fullName.trim().length < 2) {
                    setStepGuardMsg(t('reg.ret.ownerName'));
                    return;
                  }
                  if ((form.mobile.trim() || authPhone || '').length < 6) {
                    setStepGuardMsg(t('auth.invalidPhone'));
                    return;
                  }
                }
                setStepGuardMsg('');
                setStep(tab.id);
              }}
              className={`py-2 px-2 rounded-xl text-xs font-bold transition-colors cursor-pointer truncate ${
                step === tab.id ? 'bg-[#1565C0] text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 space-y-4">
          {step === 'personal' && (
            <>
              <div className="flex flex-col items-center">
                <label className="cursor-pointer group flex flex-col items-center">
                  <div className="relative w-24 h-24 rounded-full bg-[#EAF3FF] border-2 border-dashed border-[#93C5FD] group-hover:border-[#1565C0] flex items-center justify-center text-[#1565C0] overflow-hidden">
                    {form.ownerPhoto ? (
                      <img src={form.ownerPhoto} alt={form.fullName} className="w-full h-full object-cover" />
                    ) : (
                      <User className="w-10 h-10" />
                    )}
                    <span className="absolute bottom-1 right-1 w-7 h-7 rounded-full bg-[#1565C0] text-white flex items-center justify-center border-2 border-white shadow">
                      <Camera className="w-3.5 h-3.5" />
                    </span>
                  </div>
                  <span className="text-xs font-bold text-[#1565C0] mt-2">
                    {t('reg.ret.ownerPhoto')}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handlePhotoUpload(file, 'ownerPhoto');
                    }}
                  />
                </label>
              </div>

              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">{t('reg.ret.ownerName')}</span>
                    <input
                      type="text"
                      placeholder={t('auth.fullNamePlaceholder')}
                      value={form.fullName}
                      onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 outline-none focus:border-[#1565C0]"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">{t('reg.ret.fatherName')}</span>
                    <input
                      type="text"
                      placeholder={t('reg.ret.fatherName')}
                      value={form.fatherName}
                      onChange={(e) => setForm({ ...form, fatherName: e.target.value })}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 outline-none focus:border-[#1565C0]"
                    />
                  </label>
                </div>

                <RealPhoneOtpWidget
                  phone={form.mobile}
                  onChangePhone={(val) => setForm({ ...form, mobile: val })}
                  verifiedLabel={authPhone || undefined}
                  accentColor="blue"
                  onVerified={(verifiedPhone) => {
                    setForm((prev) => ({ ...prev, mobile: verifiedPhone }));
                    setStepGuardMsg('');
                  }}
                />

                {!isAuthVerified && (
                  <div className="space-y-2">
                    <EmailPasswordWidget
                      defaultEmail={form.email}
                      onSuccess={(em) => {
                        setForm((prev) => ({ ...prev, email: em }));
                        setStepGuardMsg('');
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => void handleGoogleVerify()}
                      className="w-full py-2.5 px-3 rounded-xl border border-[#CFE2FF] bg-[#EAF3FF] hover:bg-[#DCEBFF] text-[#1565C0] font-bold text-xs cursor-pointer"
                    >
                      {t('auth.googleBtn')}
                    </button>
                  </div>
                )}

                <label className="block">
                  <span className="text-xs font-medium text-slate-500">{t('reg.ret.email')}</span>
                  <input
                    type="email"
                    placeholder={t('auth.emailPlaceholder')}
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 outline-none"
                  />
                </label>

                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">{t('reg.ret.shopName')}</span>
                    <input
                      type="text"
                      placeholder={t('reg.ret.shopNamePh')}
                      value={form.shopName}
                      onChange={(e) => setForm({ ...form, shopName: e.target.value })}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 outline-none"
                    />
                  </label>

                  <div className="rounded-2xl border border-[#CFE2FF] bg-[#EAF3FF]/40 p-3.5">
                    <ShopCategorySelector
                      compact
                      selectedCategory={form.shopType}
                      onSelectCategory={(category) => {
                        setForm((prev) => ({ ...prev, shopType: category }));
                      }}
                    />
                  </div>

                  <label className="block cursor-pointer">
                    <span className="text-xs font-medium text-slate-500">{t('reg.ret.shopPhoto')}</span>
                    <div className="mt-1 rounded-2xl border-2 border-dashed border-[#CFE2FF] bg-[#EAF3FF]/40 hover:border-[#1565C0] p-3 flex items-center gap-3">
                      {form.shopPhoto ? (
                        <img
                          src={form.shopPhoto}
                          alt={t('shopDetails.shopFrontPhoto')}
                          className="w-20 h-14 rounded-xl object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-20 h-14 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-[#1565C0] shrink-0">
                          <ImagePlus className="w-6 h-6" />
                        </div>
                      )}
                      <div>
                        <div className="text-xs font-bold text-[#1565C0]">
                          {form.shopPhoto ? t('common.verified') : t('reg.ret.uploadPhoto')}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {t('reg.ret.subtitle')}
                        </div>
                      </div>
                    </div>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handlePhotoUpload(file, 'shopPhoto');
                      }}
                    />
                  </label>
                </div>
              </div>

              {stepGuardMsg && (
                <p className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
                  {stepGuardMsg}
                </p>
              )}

              <button
                type="button"
                onClick={() => {
                  if (!isAuthVerified) {
                    setStepGuardMsg(t('auth.pleaseVerifyFirst'));
                    return;
                  }
                  if (form.shopName.trim().length < 2) {
                    setStepGuardMsg(t('reg.ret.shopName'));
                    return;
                  }
                  if (form.shopType.trim().length < 2) {
                    setStepGuardMsg(t('product.shopCategory'));
                    return;
                  }
                  if (form.fullName.trim().length < 2) {
                    setStepGuardMsg(t('reg.ret.ownerName'));
                    return;
                  }
                  if ((form.mobile.trim() || authPhone || '').length < 6) {
                    setStepGuardMsg(t('auth.invalidPhone'));
                    return;
                  }
                  setStepGuardMsg('');
                  setStep('business');
                }}
                className={`w-full min-h-[48px] rounded-2xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                  isAuthVerified
                    ? 'bg-[#1565C0] hover:bg-[#0D47A1] text-white'
                    : 'bg-slate-200 text-slate-500'
                }`}
              >
                <span>{isAuthVerified ? t('reg.ret.addrHeading') : t('auth.pleaseVerifyFirst')}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          )}

          {step === 'business' && (
            <>
              <div className="space-y-3">
                <div>
                  <PanIndiaAddressSearch
                    initialValue={form.landmark}
                    placeholder="Enter complete shop address (e.g. Main Market, Fatehganj West, Tehsil Meerganj, Bareilly, UP 243501)"
                    searchBusy={gpsLoading}
                    onQueryChange={(val) => {
                      setForm((prev) => ({ ...prev, landmark: val }));
                    }}
                    onSearchSubmit={(q) => void handleSearchCompleteShopAddress(q)}
                    onSelectSuggestion={handleSelectShopSuggestion}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">{t('reg.ret.houseNo')}</span>
                    <input
                      type="text"
                      placeholder="Plot 14 / Shop 3"
                      value={form.houseNo}
                      onChange={(e) => setForm({ ...form, houseNo: e.target.value })}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">Postal Code (PIN) (Optional)</span>
                    <input
                      type="text"
                      maxLength={6}
                      placeholder="Optional postal PIN"
                      value={form.pincode}
                      onChange={(e) => {
                        setForm({
                          ...form,
                          pincode: e.target.value.replace(/[^\d]/g, '').slice(0, 6),
                        });
                      }}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold tabular-nums outline-none"
                    />
                  </label>
                  <label className="block col-span-2">
                    <span className="text-xs font-medium text-slate-500">{t('reg.ret.landmark')}</span>
                    <input
                      type="text"
                      placeholder={t('reg.ret.landmark')}
                      value={form.landmark}
                      onChange={(e) => {
                        setForm({ ...form, landmark: e.target.value });
                      }}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">Village / Locality</span>
                    <input
                      type="text"
                      placeholder="e.g. Bhitaura"
                      value={form.villageLocality || ''}
                      onChange={(e) => {
                        setForm({ ...form, villageLocality: e.target.value });
                      }}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">Town / City</span>
                    <input
                      type="text"
                      placeholder="e.g. Fatehganj West"
                      value={form.town || form.city}
                      onChange={(e) => {
                        setForm({ ...form, town: e.target.value, city: e.target.value });
                      }}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">{t('reg.ret.tehsil')}</span>
                    <input
                      type="text"
                      placeholder={t('reg.ret.tehsil')}
                      value={form.tehsil}
                      onChange={(e) => {
                        setForm({ ...form, tehsil: e.target.value });
                      }}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">{t('reg.ret.district')}</span>
                    <input
                      type="text"
                      placeholder={t('reg.ret.district')}
                      value={form.district}
                      onChange={(e) => {
                        setForm({ ...form, district: e.target.value });
                      }}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">{t('reg.ret.state')}</span>
                    <input
                      type="text"
                      placeholder={t('reg.ret.state')}
                      value={form.state}
                      onChange={(e) => {
                        setForm({ ...form, state: e.target.value });
                      }}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">Country</span>
                    <input
                      type="text"
                      placeholder="India"
                      value={form.country || 'India'}
                      onChange={(e) => {
                        setForm({ ...form, country: e.target.value });
                      }}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold outline-none"
                    />
                  </label>
                </div>

                {(pinBusy || pinInfo || pinErr) && (
                  <div className="rounded-xl bg-[#EAF3FF]/80 border border-[#CFE2FF] px-3 py-2 text-[11px] space-y-1.5">
                    {pinBusy && <span className="font-semibold text-[#1565C0]">{t('addr.pinLookingUp')}</span>}
                    {pinErr && <span className="font-semibold text-amber-800">{pinErr}</span>}
                    {pinInfo && !pinBusy && (
                      <>
                        <div className="font-bold text-slate-900">
                          Postal PIN {pinInfo.pincode} (text only): {pinInfo.district}, {pinInfo.state}
                        </div>
                        {pinInfo.localities.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-slate-600 font-semibold">{t('addr.areaPo')}</span>
                            {pinInfo.localities.slice(0, 6).map((loc) => (
                              <button
                                key={loc}
                                type="button"
                                onClick={() =>
                                  setForm((prev) => ({
                                    ...prev,
                                    villageLocality: prev.villageLocality || loc,
                                    landmark: prev.landmark || loc,
                                  }))
                                }
                                className="px-2 py-0.5 rounded-lg bg-white border border-[#CFE2FF] text-[#1565C0] font-bold hover:bg-[#DCEBFF] cursor-pointer"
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

                {shopGeoCandidates.length > 1 && (
                  <div className="rounded-2xl border border-[#CFE2FF] bg-white p-2.5 space-y-1.5">
                    <div className="text-[11px] font-bold text-[#0D47A1]">
                      Multiple matching locations found — select your exact shop locality:
                    </div>
                    <div className="space-y-1 max-h-48 overflow-y-auto">
                      {shopGeoCandidates.map((cand) => (
                        <button
                          key={cand.id}
                          type="button"
                          onClick={() => handleSelectShopSuggestion(cand)}
                          className="w-full text-left px-2.5 py-2 rounded-xl border border-slate-100 hover:border-[#1565C0] hover:bg-[#EAF3FF]/70 text-xs transition-colors cursor-pointer"
                        >
                          <div className="font-bold text-slate-900">{cand.formatted}</div>
                          <div className="text-[10px] text-slate-600">
                            {[cand.city, cand.tehsil, cand.district, cand.state].filter(Boolean).join(' · ')}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <LocationPinPickerMap
                  lat={form.lat}
                  lng={form.lng}
                  locationSource={coordSource || form.locationSource || 'geocoded-address'}
                  requiresPinConfirmation={shopNeedsPinConfirm}
                  busyGps={gpsLoading}
                  title="Preview & Pin Exact Shop Location"
                  addressLabel={
                    formatAuthenticLocationLabel(
                      {
                        villageLocality: form.villageLocality,
                        town: form.town || form.city,
                        tehsil: form.tehsil,
                        district: form.district,
                        state: form.state,
                        pincode: form.pincode,
                        country: form.country,
                      },
                      { includeCountry: true, includePincode: true }
                    ) || form.landmark
                  }
                  onRequestLiveGps={() => {
                    setShopNeedsPinConfirm(false);
                    void handleDetectGps();
                  }}
                  onConfirmCurrentPin={() => {
                    setShopNeedsPinConfirm(false);
                    setLocMsg('Exact shop map pin confirmed.');
                  }}
                  onChangeCoordinates={(nextLat, nextLng, source) => {
                    setShopNeedsPinConfirm(false);
                    setCoordSource(source);
                    setForm((prev) => ({
                      ...prev,
                      lat: nextLat,
                      lng: nextLng,
                      locationSource: source,
                    }));
                    setLocMsg(`Exact shop pin moved to ${nextLat}, ${nextLng}`);
                  }}
                />

                {/* Custom Distance Slabs */}
                <div className="p-3.5 rounded-2xl bg-[#EAF3FF]/80 border border-[#CFE2FF] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#172B4D]">
                      {t('reg.ret.rangeHeading')}
                    </span>
                    <span className="text-[11px] font-bold text-[#1565C0] tabular-nums">
                      {form.coverageAreaKm} {t('common.km')}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: t('reg.ret.fare5'), key: 'fare5Km' as const },
                      { label: t('reg.ret.fare10'), key: 'fare10Km' as const },
                      { label: t('reg.ret.fare15'), key: 'fare15Km' as const },
                    ].map((slab) => (
                      <label key={slab.key} className="block">
                        <span className="text-[11px] font-semibold text-slate-600">{slab.label}</span>
                        <input
                          type="number"
                          min={0}
                          value={form[slab.key]}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            setForm({
                              ...form,
                              [slab.key]: val,
                              ...(slab.key === 'fare5Km' ? { deliveryBaseFee: val } : {}),
                            });
                          }}
                          className="mt-1 w-full px-2.5 py-2 rounded-xl border border-[#CFE2FF] bg-white text-xs font-bold tabular-nums outline-none"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={gpsLoading}
                    onClick={() => void handleDetectGps()}
                    className="min-h-[42px] rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <LocateFixed className="w-4 h-4" />
                    <span>{t('reg.cust.useGps')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={gpsLoading}
                    onClick={() => void handleResolveShopAddress()}
                    className="min-h-[42px] rounded-2xl border border-[#1565C0] text-[#1565C0] hover:bg-[#EAF3FF] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <MapPin className="w-4 h-4" />
                    <span>Verify Typed Address</span>
                  </button>
                </div>

                {locMsg && (
                  <p className="text-xs font-semibold text-slate-700 bg-slate-100 px-3 py-2 rounded-xl">
                    {locMsg}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => setStep('gst')}
                className="w-full min-h-[48px] rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{t('common.submit')}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          )}

          {step === 'gst' && (
            <>
              <div className="space-y-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-500">
                    {t('reg.ret.bio')}
                  </span>
                  <input
                    type="text"
                    placeholder={t('reg.ret.bioPh')}
                    value={form.bio}
                    onChange={(e) => setForm({ ...form, bio: e.target.value })}
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-slate-500">{t('reg.ret.gst')}</span>
                  <div className="mt-1 flex items-center gap-2 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50">
                    <Building2 className="w-4 h-4 text-[#1565C0]" />
                    <input
                      type="text"
                      placeholder="09ABCDE1234F1Z5"
                      value={form.gstNumber}
                      onChange={(e) => setForm({ ...form, gstNumber: e.target.value.toUpperCase() })}
                      className="w-full bg-transparent text-sm font-mono-num font-bold text-slate-900 outline-none"
                    />
                  </div>
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">{t('reg.ret.pan')}</span>
                    <input
                      type="text"
                      placeholder="AABCDE1234A"
                      value={form.panNumber}
                      onChange={(e) => setForm({ ...form, panNumber: e.target.value.toUpperCase() })}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono-num font-semibold outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">{t('reg.ret.upi')}</span>
                    <input
                      type="text"
                      placeholder="yourname@okaxis"
                      value={form.upiId}
                      onChange={(e) => setForm({ ...form, upiId: e.target.value })}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold outline-none"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">{t('reg.ret.bankAcc')}</span>
                    <input
                      type="text"
                      placeholder={t('reg.ret.bankAcc')}
                      value={form.bankAccount}
                      onChange={(e) => setForm({ ...form, bankAccount: e.target.value })}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono-num font-semibold outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">{t('reg.ret.ifsc')}</span>
                    <input
                      type="text"
                      placeholder="SBIN0001234"
                      value={form.ifscCode}
                      onChange={(e) => setForm({ ...form, ifscCode: e.target.value.toUpperCase() })}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono-num font-semibold outline-none"
                    />
                  </label>
                </div>
                <LocationPinPickerMap
                  lat={form.lat}
                  lng={form.lng}
                  readOnly
                  heightClassName="h-44"
                  locationSource={coordSource || form.locationSource || 'geocoded-address'}
                  title="Verified Shop Location Summary (Before Submit)"
                  addressLabel={[
                    composeIndianAddressLine({
                      houseNo: form.houseNo,
                      address: form.landmark,
                      landmark: form.ward,
                    }),
                    formatAuthenticLocationLabel(
                      {
                        villageLocality: form.villageLocality,
                        town: form.town || form.city,
                        tehsil: form.tehsil,
                        district: form.district,
                        state: form.state,
                        pincode: form.pincode,
                        country: form.country,
                      },
                      { includeCountry: true, includePincode: true }
                    ),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                />
              </div>

              {locMsg && (
                <p className="text-xs font-semibold text-rose-700 bg-rose-50 px-3 py-2 rounded-xl">
                  {locMsg}
                </p>
              )}

              <button
                type="button"
                disabled={saving}
                onClick={() => void handleComplete()}
                className="w-full min-h-[48px] rounded-2xl bg-gradient-to-r from-[#1565C0] to-[#0D47A1] hover:from-[#0D47A1] hover:to-[#0B3C8A] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                <span>{saving ? t('reg.ret.savingBtn') : t('reg.ret.saveBtn')}</span>
              </button>
            </>
          )}
        </div>
      </main>
    </div>
  );
};
