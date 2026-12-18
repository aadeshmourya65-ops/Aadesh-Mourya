import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User as FirebaseUser } from 'firebase/auth';
import {
  ArrowLeft,
  Bell,
  FolderKanban,
  Globe,
  Home,
  LayoutGrid,
  Loader2,
  LogOut,
  MapPin,
  Menu,
  PlusSquare,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Store,
  Truck,
  User,
  Wallet,
  X,
} from 'lucide-react';
import {
  ADMIN_EMAIL,
  auth,
  deleteCustomerProfilePhotoFromStorage,
  formatFirestorePermissionError,
  getAuthHeader,
  saveCustomerProfilePhotoToStorage,
  startPerfTrace,
} from './lib/firebase';
import {
  addShopMaterial,
  adminToggleShopKyc,
  createOrderAndNotifyRetailer,
  deleteMaterialFromShop,
  deleteProjectFromFirestore,
  getShopByOwnerUid,
  getUserProfile,
  markNotificationRead,
  markOrderPaymentConfirmed,
  recordWalletTransaction,
  saveProjectToFirestore,
  saveShop,
  saveUserProfile,
  subscribeToAllUsersAdmin,
  subscribeToNotifications,
  subscribeToProjects,
  subscribeToShopMaterials,
  subscribeToUserOrders,
  subscribeToVerifiedShops,
  subscribeToWalletTransactions,
  updateCustomerProfilePhoto,
  updateOrderLiveLocation,
  updateOrderStatusAndNotify,
  updateShopCategory,
  updateShopMaterial,
} from './services/firestoreService';
import {
  calculateDistanceKm,
  composeIndianAddressLine,
  computeOrderPricing,
  EMPTY_CUSTOMER_PROFILE,
  EMPTY_RETAILER_PROFILE,
  fetchRoadDistancesBatchViaServer,
  fetchServerOrderQuote,
  formatFullCustomerAddress,
  getCachedReverseGeocode,
  getCachedRoadMetricsForShops,
  getCurrentBrowserGps,
  isValidLatLng,
  requestNotificationPermission,
  reverseGeocodeViaServer,
  RoadDistanceResult,
  showBrowserNotification,
} from './utils/geoAndPricing';
import { downloadOrderBill, playOrderNotificationSound } from './utils/invoice';
import {
  AppNotification,
  AppScreen,
  CartItem,
  CustomerProfile,
  MaterialItem,
  Order,
  OrderStatus,
  ProjectItem,
  RentalSettings,
  RetailerProfile,
  Shop,
  UserDirectoryRecord,
  UserRole,
  WalletTransaction,
} from './types/opm';
import { OPM_LOGO_PNG_FALLBACK, OPM_LOGO_SM_SRC, OPM_LOGO_SRC, OpmLogo } from './components/Illustrations';
import {
  getLanguageOption,
  translateByKey,
  translateOrderStatus,
  translateRoleLabel,
  useLanguage,
} from './i18n';
import { WelcomeScreen } from './components/WelcomeAndAuth';

function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await factory();
    } catch (firstErr) {
      await new Promise((resolve) => window.setTimeout(resolve, 350));
      try {
        return await factory();
      } catch {
        throw firstErr;
      }
    }
  });
}

const LanguageSelectorView = lazyWithRetry(() =>
  import('./components/LanguageSelectorView').then((m) => ({ default: m.LanguageSelectorView }))
);
const CustomerRegistration = lazyWithRetry(() =>
  import('./components/RegistrationViews').then((m) => ({ default: m.CustomerRegistration }))
);
const RetailerRegistration = lazyWithRetry(() =>
  import('./components/RegistrationViews').then((m) => ({ default: m.RetailerRegistration }))
);

const HomeDashboard = lazyWithRetry(() =>
  import('./components/HomeAndShops').then((m) => ({ default: m.HomeDashboard }))
);
const NearbyShopsView = lazyWithRetry(() =>
  import('./components/HomeAndShops').then((m) => ({ default: m.NearbyShopsView }))
);
const ShopDetailsView = lazyWithRetry(() =>
  import('./components/HomeAndShops').then((m) => ({ default: m.ShopDetailsView }))
);
const AddMaterialView = lazyWithRetry(() =>
  import('./components/ProjectsAndMaterials').then((m) => ({ default: m.AddMaterialView }))
);
const MyProjectsView = lazyWithRetry(() =>
  import('./components/ProjectsAndMaterials').then((m) => ({ default: m.MyProjectsView }))
);
const RentalServiceView = lazyWithRetry(() =>
  import('./components/ProjectsAndMaterials').then((m) => ({ default: m.RentalServiceView }))
);
const ConfirmOrderView = lazyWithRetry(() =>
  import('./components/OrdersAndCheckout').then((m) => ({ default: m.ConfirmOrderView }))
);
const NewOrderNotificationModal = lazyWithRetry(() =>
  import('./components/OrdersAndCheckout').then((m) => ({ default: m.NewOrderNotificationModal }))
);
const OrderBillModal = lazyWithRetry(() =>
  import('./components/OrderBillModal').then((m) => ({ default: m.OrderBillModal }))
);
const OrdersListView = lazyWithRetry(() =>
  import('./components/OrdersAndCheckout').then((m) => ({ default: m.OrdersListView }))
);
const TrackOrderView = lazyWithRetry(() =>
  import('./components/OrdersAndCheckout').then((m) => ({ default: m.TrackOrderView }))
);
const MyProfileView = lazyWithRetry(() =>
  import('./components/WalletAndProfile').then((m) => ({ default: m.MyProfileView }))
);
const MyWalletView = lazyWithRetry(() =>
  import('./components/WalletAndProfile').then((m) => ({ default: m.MyWalletView }))
);
const AdminDashboard = lazyWithRetry(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);

const INITIAL_RENTAL_SETTINGS: RentalSettings = {
  enabled: true,
  baseFee: 50,
  baseKm: 5,
  distanceRatePerKm: 10,
  fare5Km: 50,
  fare10Km: 100,
  fare15Km: 150,
  minCharge: 50,
  maxCharge: 250,
  loadingChargeEnabled: false,
  loadingCharge: 100,
  unloadingChargeEnabled: false,
  unloadingCharge: 100,
  returnChargeEnabled: false,
  returnCharge: 150,
  coverageAreaKm: 15,
};

export default function App() {
  const {
    t,
    language,
    languageInfo,
    needsOnboarding,
    isSelectorOpen,
    openLanguageSelector,
    closeLanguageSelector,
  } = useLanguage();
  const [authUser, setAuthUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [stripeConfigured, setStripeConfigured] = useState(false);
  const [geoapifyConfigured, setGeoapifyConfigured] = useState(false);

  const [role, setRole] = useState<UserRole>('customer');
  const [screen, setScreen] = useState<AppScreen>('welcome');
  const [history, setHistory] = useState<AppScreen[]>([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [customerProfile, setCustomerProfile] = useState<CustomerProfile>(EMPTY_CUSTOMER_PROFILE);
  const customerProfileRef = useRef<CustomerProfile>(EMPTY_CUSTOMER_PROFILE);
  useEffect(() => {
    customerProfileRef.current = customerProfile;
  }, [customerProfile]);
  const [retailerProfile, setRetailerProfile] = useState<RetailerProfile>(EMPTY_RETAILER_PROFILE);
  const [shops, setShops] = useState<Shop[]>([]);
  const [shopsLoading, setShopsLoading] = useState(false);
  const [shopsError, setShopsError] = useState<string | null>(null);
  const [roadMetricsByShop, setRoadMetricsByShop] = useState<Record<string, RoadDistanceResult>>({});
  const [roadDistanceLoading, setRoadDistanceLoading] = useState(false);
  const [roadDistanceError, setRoadDistanceError] = useState<string | null>(null);
  const roadBatchSeqRef = useRef(0);
  const [activeRetailerShopId, setActiveRetailerShopId] = useState<string>('');
  const [selectedShopId, setSelectedShopId] = useState<string>('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [activeOrderId, setActiveOrderId] = useState<string>('');
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [allUsers, setAllUsers] = useState<UserDirectoryRecord[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [rentalSettings, setRentalSettings] = useState<RentalSettings>(INITIAL_RENTAL_SETTINGS);

  const [showNewOrderModal, setShowNewOrderModal] = useState(false);
  const [billOrderId, setBillOrderId] = useState<string | null>(null);
  const [editingMaterial, setEditingMaterial] = useState<MaterialItem | null>(null);
  const [showNotifDropdown, setShowNotifDropdown] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);
  const [profileLoadedUid, setProfileLoadedUid] = useState<string | null>(null);
  const [gpsDenied, setGpsDenied] = useState(false);
  const [gpsNotice, setGpsNotice] = useState('');
  const [liveMaterialShopIds, setLiveMaterialShopIds] = useState<Set<string>>(() => new Set());
  const autoGpsAttemptedUidRef = useRef<string | null>(null);
  const locationSeqRef = useRef(0);
  const liveMaterialsByShopRef = useRef<Record<string, MaterialItem[]>>({});
  const materialUnsubsRef = useRef<
    Map<string, { isOwner: boolean; ownerUid: string; unsub: () => void }>
  >(new Map());
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const surfacedPendingOrderIdsRef = useRef<Set<string>>(new Set());
  const notifInitializedRef = useRef(false);

  const readLocalCustomerLocation = (uid: string): Partial<CustomerProfile> | null => {
    try {
      const raw = window.localStorage.getItem(`opm_cust_loc_${uid}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<CustomerProfile> & { savedAt?: number };
      if (!parsed || typeof parsed.savedAt !== 'number' || Date.now() - parsed.savedAt > 24 * 60 * 60 * 1000) {
        return null;
      }
      if (!parsed.locationConfirmed || !isValidLatLng(Number(parsed.lat), Number(parsed.lng))) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  };

  const writeLocalCustomerLocation = (uid: string, loc: Partial<CustomerProfile>) => {
    if (!loc.locationConfirmed || !isValidLatLng(Number(loc.lat), Number(loc.lng))) return;
    try {
      window.localStorage.setItem(
        `opm_cust_loc_${uid}`,
        JSON.stringify({
          address: loc.address || '',
          houseNo: loc.houseNo || '',
          landmark: loc.landmark || '',
          city: loc.city || '',
          tehsil: loc.tehsil || '',
          district: loc.district || '',
          state: loc.state || '',
          pincode: loc.pincode || '',
          lat: loc.lat,
          lng: loc.lng,
          locationConfirmed: true,
          savedAt: Date.now(),
        })
      );
    } catch {
      // Ignore storage errors
    }
  };

  const isAuthorizedAdmin = Boolean(
    authUser?.email &&
      authUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase() &&
      authUser.emailVerified
  );

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 3400);
  };

  // Load server health / Stripe & Geoapify capabilities
  useEffect(() => {
    fetch('/api/health')
      .then((res) => res.json())
      .then((data: { stripeConfigured?: boolean; geoapifyConfigured?: boolean }) => {
        setStripeConfigured(Boolean(data.stripeConfigured));
        setGeoapifyConfigured(Boolean(data.geoapifyConfigured));
      })
      .catch(() => {
        setStripeConfigured(false);
        setGeoapifyConfigured(false);
      });
  }, []);

  // Subscribe to Firebase Auth state and load user profile (never block initial render on Firestore latency)
  useEffect(() => {
    let active = true;
    const bootTrace = startPerfTrace('opm_app_boot');
    const readyFailsafe = window.setTimeout(() => {
      if (active) {
        setAuthReady(true);
      }
    }, 1500);

    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      window.clearTimeout(readyFailsafe);
      bootTrace.stop();
      setAuthUser(user);
      setAuthReady(true);

      if (!user) {
        setProfileLoadedUid(null);
        autoGpsAttemptedUidRef.current = null;
        setGpsDenied(false);
        setGpsNotice('');
        setCustomerProfile(EMPTY_CUSTOMER_PROFILE);
        setRetailerProfile(EMPTY_RETAILER_PROFILE);
        setCart([]);
        setActiveOrderId('');
        setShops([]);
        setShopsLoading(false);
        setShopsError(null);
        setRoadMetricsByShop({});
        setRoadDistanceLoading(false);
        setRoadDistanceError(null);
        setOrders([]);
        setProjects([]);
        setNotifications([]);
        setTransactions([]);
        setAllUsers([]);
        setActiveRetailerShopId('');
        setSelectedShopId('');
        setBillOrderId(null);
        setShowNewOrderModal(false);
        liveMaterialsByShopRef.current = {};
        setLiveMaterialShopIds(new Set());
        materialUnsubsRef.current.forEach((entry) => entry.unsub());
        materialUnsubsRef.current.clear();
        seenNotifIdsRef.current.clear();
        surfacedPendingOrderIdsRef.current.clear();
        notifInitializedRef.current = false;
        return;
      }

      const localCachedLoc = readLocalCustomerLocation(user.uid);
      if (localCachedLoc) {
        setCustomerProfile((prev) => ({
          ...prev,
          ...localCachedLoc,
        }));
      }

      const profileTrace = startPerfTrace('opm_auth_profile');
      try {
        const profile = await getUserProfile(user.uid);
        if (!active) return;
        if (profile) {
          const mergedCustLoc =
            profile.locationConfirmed && isValidLatLng(profile.lat, profile.lng)
              ? {
                  city: profile.city,
                  district: profile.district || '',
                  tehsil: profile.tehsil || '',
                  state: profile.state || '',
                  address: profile.address,
                  pincode: profile.pincode,
                  lat: profile.lat,
                  lng: profile.lng,
                  locationConfirmed: true,
                }
              : localCachedLoc;

          if (profile.locationConfirmed && isValidLatLng(profile.lat, profile.lng)) {
            writeLocalCustomerLocation(user.uid, profile);
          }

          setCustomerProfile((prev) => ({
            ...prev,
            fullName: profile.fullName || user.displayName || prev.fullName,
            mobile: profile.mobile || user.phoneNumber || prev.mobile,
            email: profile.email || user.email || prev.email,
            city: mergedCustLoc?.city || profile.city || prev.city,
            district: mergedCustLoc?.district || profile.district || prev.district,
            tehsil: mergedCustLoc?.tehsil || profile.tehsil || prev.tehsil,
            state: mergedCustLoc?.state || profile.state || prev.state,
            address: mergedCustLoc?.address || profile.address || prev.address,
            pincode: mergedCustLoc?.pincode || profile.pincode || prev.pincode,
            lat: mergedCustLoc?.lat || profile.lat || prev.lat,
            lng: mergedCustLoc?.lng || profile.lng || prev.lng,
            locationConfirmed: Boolean(mergedCustLoc?.locationConfirmed ?? profile.locationConfirmed),
            photoUrl: profile.photoUrl ?? prev.photoUrl ?? '',
          }));

          setRetailerProfile((prev) => ({
            ...prev,
            fullName: profile.fullName || user.displayName || prev.fullName,
            fatherName: profile.fatherName || prev.fatherName,
            mobile: profile.mobile || user.phoneNumber || prev.mobile,
            email: profile.email || user.email || prev.email,
            block: profile.block || prev.block,
            city: profile.city || prev.city,
            district: profile.district || prev.district,
            tehsil: profile.tehsil || prev.tehsil,
            state: profile.state || prev.state,
            pincode: profile.pincode || prev.pincode,
            bankAccount: profile.bankAccount || prev.bankAccount,
            ifscCode: profile.ifscCode || prev.ifscCode,
            lat: profile.lat || prev.lat,
            lng: profile.lng || prev.lng,
          }));

          if (profile.shopId) {
            setActiveRetailerShopId(profile.shopId);
          }

          const isVerifiedSession = Boolean(
            user.emailVerified || (user.phoneNumber && user.phoneNumber.length >= 10)
          );
          if (
            user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase() &&
            user.emailVerified
          ) {
            setRole('admin');
            setScreen((curr) => (curr === 'welcome' ? 'admin-dashboard' : curr));
          } else {
            const loadedRole: UserRole =
              profile.role === 'retailer' ? 'retailer' : 'customer';
            setRole(loadedRole);
            if (isVerifiedSession) {
              if (loadedRole === 'retailer') {
                let ownedShop: Shop | null = null;
                try {
                  ownedShop = await getShopByOwnerUid(user.uid);
                } catch {
                  // Fallback to profile.shopId below
                }
                if (!active) return;

                if (ownedShop) {
                  setActiveRetailerShopId(ownedShop.id);
                  setRetailerProfile((prev) => ({
                    ...prev,
                    fullName: ownedShop.ownerName || prev.fullName,
                    shopName: ownedShop.name || prev.shopName,
                    shopType: ownedShop.shopType || prev.shopType,
                    bio: ownedShop.bio || prev.bio,
                    ownerPhoto: ownedShop.ownerPhoto || prev.ownerPhoto,
                    shopPhoto: ownedShop.shopPhoto || prev.shopPhoto,
                    city: ownedShop.city || prev.city,
                    state: ownedShop.state || prev.state,
                    pincode: ownedShop.pincode || prev.pincode,
                    gstNumber: ownedShop.gstNumber || prev.gstNumber,
                    panNumber: ownedShop.panNumber || prev.panNumber,
                    upiId: ownedShop.upiId || prev.upiId,
                    mobile: ownedShop.contact || prev.mobile,
                    lat: ownedShop.lat || prev.lat,
                    lng: ownedShop.lng || prev.lng,
                    coverageAreaKm: ownedShop.coverageAreaKm,
                    fare5Km: ownedShop.fare5Km,
                    fare10Km: ownedShop.fare10Km,
                    fare15Km: ownedShop.fare15Km,
                    deliveryBaseFee: ownedShop.deliveryBaseFee,
                    deliveryExtraPerKm: ownedShop.deliveryExtraPerKm,
                  }));
                  if (!profile.shopId) {
                    void saveUserProfile(user.uid, {
                      ...profile,
                      role: 'retailer',
                      shopId: ownedShop.id,
                    }).catch(() => undefined);
                  }
                  setScreen((curr) => (curr === 'welcome' ? 'home' : curr));
                } else if (profile.shopId) {
                  setScreen((curr) => (curr === 'welcome' ? 'home' : curr));
                } else {
                  setScreen((curr) => (curr === 'welcome' ? 'retailer-register' : curr));
                }
              } else {
                setScreen((curr) => (curr === 'welcome' ? 'home' : curr));
              }
            }
          }
        } else {
          setCustomerProfile((prev) => ({
            ...prev,
            fullName: prev.fullName || user.displayName || '',
            mobile: prev.mobile || user.phoneNumber || '',
            email: prev.email || user.email || '',
          }));
          setRetailerProfile((prev) => ({
            ...prev,
            fullName: prev.fullName || user.displayName || '',
            mobile: prev.mobile || user.phoneNumber || '',
            email: prev.email || user.email || '',
          }));
        }
      } catch {
        // Profile read failure will be handled if user triggers registration
      } finally {
        profileTrace.stop();
        if (active) {
          setProfileLoadedUid(user.uid);
        }
      }
    });

    return () => {
      active = false;
      window.clearTimeout(readyFailsafe);
      unsub();
    };
  }, []);

  // Quantize customer GPS center to 0.02° (~2.2 KM) so minor GPS jitter doesn't restart the Firestore shop listener
  const shopGeoCenter = useMemo(() => {
    if (!customerProfile.locationConfirmed || !isValidLatLng(customerProfile.lat, customerProfile.lng)) {
      return null;
    }
    return {
      lat: Math.round(customerProfile.lat * 50) / 50,
      lng: Math.round(customerProfile.lng * 50) / 50,
    };
  }, [customerProfile.locationConfirmed, customerProfile.lat, customerProfile.lng]);

  // Real-time Firestore shops subscription (re-scopes only when geo cell changes)
  useEffect(() => {
    if (!authUser) return;

    setShopsLoading(true);
    setShopsError(null);
    const unsubShops = subscribeToVerifiedShops(
      authUser.uid,
      isAuthorizedAdmin,
      (liveShops) => {
        const mergedWithLiveMaterials = liveShops.map((s) => {
          const liveMats = liveMaterialsByShopRef.current[s.id];
          return liveMats !== undefined ? { ...s, materials: liveMats } : s;
        });
        setShops(mergedWithLiveMaterials);
        const owned = mergedWithLiveMaterials.find((s) => s.ownerUid === authUser.uid);
        if (owned) {
          setActiveRetailerShopId(owned.id);
          setRetailerProfile((prev) => ({
            ...prev,
            fullName: prev.fullName || owned.ownerName,
            shopName: prev.shopName || owned.name,
            shopType: owned.shopType || prev.shopType,
            bio: prev.bio || owned.bio || '',
            ownerPhoto: owned.ownerPhoto || prev.ownerPhoto,
            shopPhoto: owned.shopPhoto || prev.shopPhoto,
            city: prev.city || owned.city,
            state: prev.state || owned.state,
            pincode: prev.pincode || owned.pincode,
            gstNumber: prev.gstNumber || owned.gstNumber,
            panNumber: prev.panNumber || owned.panNumber || '',
            upiId: prev.upiId || owned.upiId || '',
            mobile: prev.mobile || owned.contact,
            lat: owned.lat,
            lng: owned.lng,
            coverageAreaKm: owned.coverageAreaKm,
            fare5Km: owned.fare5Km,
            fare10Km: owned.fare10Km,
            fare15Km: owned.fare15Km,
            deliveryBaseFee: owned.deliveryBaseFee,
            deliveryExtraPerKm: owned.deliveryExtraPerKm,
          }));
        }
      },
      (status) => {
        setShopsLoading(status.loading);
        setShopsError(status.error);
      },
      shopGeoCenter
    );

    return () => {
      unsubShops();
    };
  }, [authUser, isAuthorizedAdmin, shopGeoCenter?.lat, shopGeoCenter?.lng]);

  // Real-time wallet, notifications, and admin users subscriptions (unaffected by location changes)
  useEffect(() => {
    if (!authUser) return;

    const unsubTx = subscribeToWalletTransactions(authUser.uid, setTransactions);

    const unsubNotifs = subscribeToNotifications(authUser.uid, (liveNotifs) => {
      setNotifications(liveNotifs);
      if (!notifInitializedRef.current) {
        liveNotifs.forEach((n) => seenNotifIdsRef.current.add(n.id));
        notifInitializedRef.current = true;
        return;
      }
      for (const n of liveNotifs) {
        if (!seenNotifIdsRef.current.has(n.id)) {
          seenNotifIdsRef.current.add(n.id);
          if (!n.read) {
            showToast(n.title);
            showBrowserNotification(n.title, n.body);
            playOrderNotificationSound();
            if (n.type === 'new_order' && n.orderId) {
              surfacedPendingOrderIdsRef.current.add(n.orderId);
              setActiveOrderId(n.orderId);
              setShowNewOrderModal(true);
            }
          }
        }
      }
    });

    let unsubUsers = () => {};
    if (isAuthorizedAdmin) {
      unsubUsers = subscribeToAllUsersAdmin(setAllUsers);
    }

    return () => {
      unsubTx();
      unsubNotifs();
      unsubUsers();
    };
  }, [authUser, isAuthorizedAdmin]);

  // Role-scoped Orders & Projects listeners (1 query per role instead of scanning both)
  useEffect(() => {
    if (!authUser) return;
    const effectiveRole: UserRole = isAuthorizedAdmin ? 'admin' : role;
    const unsubOrders = subscribeToUserOrders(
      authUser.uid,
      isAuthorizedAdmin,
      (liveOrders) => {
        setOrders(liveOrders);
        if (liveOrders.length > 0) {
          setActiveOrderId((curr) => curr || liveOrders[0].id);
        }
      },
      effectiveRole
    );

    const unsubProjects =
      effectiveRole === 'customer' || effectiveRole === 'retailer'
        ? subscribeToProjects(authUser.uid, setProjects)
        : () => {};

    return () => {
      unsubOrders();
      unsubProjects();
    };
  }, [authUser, isAuthorizedAdmin, role]);

  // Verify Stripe Checkout return session
  useEffect(() => {
    if (!authReady || !authUser) return;
    const params = new URLSearchParams(window.location.search);
    const paymentStatus = params.get('payment_status');
    const orderId = params.get('order_id');
    const sessionId = params.get('session_id');
    if (!paymentStatus || !orderId) return;

    const cleanUrl = () => {
      window.history.replaceState({}, '', window.location.pathname);
    };

    if (paymentStatus === 'success' && sessionId) {
      void (async () => {
        try {
          const headers = await getAuthHeader();
          const res = await fetch(`/api/payments/verify-session/${encodeURIComponent(sessionId)}`, {
            headers,
          });
          const data = (await res.json()) as {
            paid?: boolean;
            amountTotal?: number;
          };
          if (data.paid) {
            await markOrderPaymentConfirmed(orderId, sessionId);
            await recordWalletTransaction({
              id: `tx-stripe-${Date.now()}`,
              ownerUid: authUser.uid,
              role: 'customer',
              orderId,
              title: translateByKey('wallet.onlinePayment', { id: orderId }),
              date: new Date().toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              }),
              amount: Number(data.amountTotal || 0),
              type: 'debit',
              category: 'order',
            });
            showToast(translateByKey('cart.paymentConfirmedToast', { id: orderId }));
          } else {
            showToast(translateByKey('cart.paymentPendingToast', { id: orderId }));
          }
        } catch {
          showToast(translateByKey('cart.paymentVerifyErrToast', { id: orderId }));
        } finally {
          cleanUrl();
          setActiveOrderId(orderId);
          setScreen('track-order');
        }
      })();
    } else if (paymentStatus === 'cancelled') {
      cleanUrl();
      setActiveOrderId(orderId);
      setScreen('track-order');
      showToast(translateByKey('cart.paymentCancelledToast', { id: orderId }));
    }
  }, [authReady, authUser]);

  const navigate = (next: AppScreen) => {
    if (next !== 'add-material') {
      setEditingMaterial(null);
    }
    setHistory((prev) => (screen !== next ? [...prev.slice(-8), screen] : prev));
    setScreen(next);
    setMobileMenuOpen(false);
    setShowNotifDropdown(false);
    window.scrollTo(0, 0);
  };

  const goBack = () => {
    setEditingMaterial(null);
    if (history.length > 0) {
      const prev = history[history.length - 1];
      setHistory((h) => h.slice(0, -1));
      setScreen(prev);
    } else {
      setScreen(role === 'admin' ? 'admin-dashboard' : 'home');
    }
  };

  const handleAuthenticatedRole = async (selectedRole: UserRole, verifiedPhone?: string) => {
    const user = auth.currentUser;
    if (!user) {
      throw new Error(t('auth.sessionNotFound'));
    }

    // Use cached ID token to avoid extra network latency unless claims need refresh
    await user.getIdToken(false);

    if (selectedRole === 'admin') {
      if (user.email?.toLowerCase() !== ADMIN_EMAIL.toLowerCase() || !user.emailVerified) {
        const msg = t('auth.adminRestricted', { email: ADMIN_EMAIL });
        showToast(msg);
        throw new Error(msg);
      }
      setRole('admin');
      setHistory([]);
      setScreen('admin-dashboard');
      return;
    }

    // Never await Notification.requestPermission() during login (can hang in iframes/mobile browsers)
    void requestNotificationPermission().catch(() => undefined);

    const existing = await getUserProfile(user.uid);
    if (!existing) {
      const initialMobile = verifiedPhone || user.phoneNumber || '';
      const initialEmail = user.email || '';
      const initialName =
        user.displayName || (selectedRole === 'retailer' ? 'Retailer' : 'Customer');

      await saveUserProfile(user.uid, {
        role: selectedRole,
        fullName: initialName,
        mobile: initialMobile,
        email: initialEmail,
        lat: customerProfile.lat || 0,
        lng: customerProfile.lng || 0,
        locationConfirmed: Boolean(customerProfile.locationConfirmed),
      });

      if (selectedRole === 'customer') {
        setCustomerProfile((prev) => ({
          ...prev,
          fullName: initialName,
          mobile: initialMobile || prev.mobile,
          email: initialEmail || prev.email,
        }));
      } else {
        setRetailerProfile((prev) => ({
          ...prev,
          fullName: initialName,
          mobile: initialMobile || prev.mobile,
          email: initialEmail || prev.email,
        }));
      }
    } else {
      if (selectedRole === 'customer') {
        setCustomerProfile((prev) => ({
          ...prev,
          fullName: existing.fullName || user.displayName || prev.fullName,
          mobile: verifiedPhone || existing.mobile || user.phoneNumber || prev.mobile,
          email: existing.email || user.email || prev.email,
          city: existing.city || prev.city,
          district: existing.district || prev.district,
          tehsil: existing.tehsil || prev.tehsil,
          state: existing.state || prev.state,
          address: existing.address || prev.address,
          pincode: existing.pincode || prev.pincode,
          lat: existing.lat || prev.lat,
          lng: existing.lng || prev.lng,
          locationConfirmed: existing.locationConfirmed,
          photoUrl: existing.photoUrl || prev.photoUrl || '',
        }));
      }
      if (verifiedPhone && !existing.mobile) {
        await saveUserProfile(user.uid, {
          role: selectedRole,
          fullName: existing.fullName,
          mobile: verifiedPhone,
          email: existing.email || user.email || '',
          address: existing.address,
          city: existing.city,
          pincode: existing.pincode,
          lat: existing.lat,
          lng: existing.lng,
          locationConfirmed: existing.locationConfirmed,
          shopId: existing.shopId,
        });
      }
    }

    let ownedShop: Shop | null =
      shops.find((s) => s.ownerUid === user.uid) ?? null;
    if (selectedRole === 'retailer' && !ownedShop) {
      try {
        ownedShop = await getShopByOwnerUid(user.uid);
      } catch {
        ownedShop = null;
      }
    }

    if (selectedRole === 'retailer' && ownedShop) {
      setActiveRetailerShopId(ownedShop.id);
      setRetailerProfile((prev) => ({
        ...prev,
        fullName: ownedShop.ownerName || prev.fullName,
        shopName: ownedShop.name || prev.shopName,
        shopType: ownedShop.shopType || prev.shopType,
        bio: ownedShop.bio || prev.bio,
        ownerPhoto: ownedShop.ownerPhoto || prev.ownerPhoto,
        shopPhoto: ownedShop.shopPhoto || prev.shopPhoto,
        city: ownedShop.city || prev.city,
        state: ownedShop.state || prev.state,
        pincode: ownedShop.pincode || prev.pincode,
        gstNumber: ownedShop.gstNumber || prev.gstNumber,
        panNumber: ownedShop.panNumber || prev.panNumber,
        upiId: ownedShop.upiId || prev.upiId,
        mobile: ownedShop.contact || prev.mobile,
        lat: ownedShop.lat || prev.lat,
        lng: ownedShop.lng || prev.lng,
        coverageAreaKm: ownedShop.coverageAreaKm,
        fare5Km: ownedShop.fare5Km,
        fare10Km: ownedShop.fare10Km,
        fare15Km: ownedShop.fare15Km,
        deliveryBaseFee: ownedShop.deliveryBaseFee,
        deliveryExtraPerKm: ownedShop.deliveryExtraPerKm,
      }));
      if (existing && !existing.shopId) {
        void saveUserProfile(user.uid, {
          ...existing,
          role: 'retailer',
          shopId: ownedShop.id,
        }).catch(() => undefined);
      }
    } else if (selectedRole === 'retailer' && !existing?.shopId) {
      setActiveRetailerShopId('');
    }

    setRole(selectedRole);
    setHistory([]);
    if (selectedRole === 'retailer') {
      if (ownedShop || existing?.shopId) {
        setScreen('home');
      } else {
        setScreen('retailer-register');
      }
    } else {
      setScreen(existing?.locationConfirmed ? 'home' : 'nearby-shops');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setRole('customer');
    setCustomerProfile(EMPTY_CUSTOMER_PROFILE);
    setRetailerProfile(EMPTY_RETAILER_PROFILE);
    setCart([]);
    setActiveOrderId('');
    setSelectedShopId('');
    setShopsLoading(false);
    setShopsError(null);
    setHistory([]);
    setEditingMaterial(null);
    setMobileMenuOpen(false);
    setScreen('welcome');
    showToast(t('nav.signedOutToast'));
  };

  const myRetailerShop = useMemo(
    () =>
      shops.find((s) => s.id === activeRetailerShopId) ??
      shops.find((s) => authUser && s.ownerUid === authUser.uid),
    [shops, activeRetailerShopId, authUser]
  );

  // Sync cart line items whenever a shop's live materials update from Firestore
  const syncCartWithLiveMaterials = (shopId: string, liveItems: MaterialItem[]) => {
    setCart((prev) => {
      if (!prev.some((c) => c.shopId === shopId)) return prev;
      let changed = false;
      const byId = new Map(liveItems.map((m) => [m.id, m]));
      const next: CartItem[] = [];
      for (const item of prev) {
        if (item.shopId !== shopId) {
          next.push(item);
          continue;
        }
        const liveMat = byId.get(item.materialId);
        if (!liveMat || !liveMat.listed || liveMat.stock <= 0) {
          changed = true;
          continue;
        }
        const nextGst = liveMat.gstPercent ?? 18;
        if (
          liveMat.saleRate !== item.pricePerUnit ||
          liveMat.name !== item.name ||
          liveMat.unit !== item.unit ||
          liveMat.company !== item.company ||
          liveMat.type !== item.type ||
          nextGst !== item.gstPercent
        ) {
          changed = true;
          next.push({
            ...item,
            name: liveMat.name,
            company: liveMat.company,
            type: liveMat.type,
            unit: liveMat.unit,
            pricePerUnit: liveMat.saleRate,
            gstPercent: nextGst,
          });
        } else {
          next.push(item);
        }
      }
      return changed ? next : prev;
    });
  };

  const shopCoordsFingerprint = useMemo(
    () =>
      shops
        .filter((s) => s.inStock !== false && isValidLatLng(s.lat, s.lng))
        .map((s) => `${s.id}:${s.lat.toFixed(5)},${s.lng.toFixed(5)}`)
        .sort()
        .join('|'),
    [shops]
  );

  // Dynamically calculate actual driving road distances whenever customer location or shop coordinates change
  useEffect(() => {
    if (
      !authUser ||
      !customerProfile.locationConfirmed ||
      !isValidLatLng(customerProfile.lat, customerProfile.lng)
    ) {
      roadBatchSeqRef.current += 1;
      setRoadMetricsByShop({});
      setRoadDistanceLoading(false);
      setRoadDistanceError(null);
      return;
    }

    const destinations = shops
      .filter((s) => s.inStock !== false && isValidLatLng(s.lat, s.lng))
      .map((s) => ({ id: s.id, lat: s.lat, lng: s.lng }));

    if (destinations.length === 0) {
      roadBatchSeqRef.current += 1;
      setRoadMetricsByShop({});
      setRoadDistanceLoading(false);
      setRoadDistanceError(null);
      return;
    }

    // Pre-seed synchronously from client cache so cached 15 KM shops display in 0ms
    const { cachedResultsById, uncachedCount } = getCachedRoadMetricsForShops(
      customerProfile.lat,
      customerProfile.lng,
      destinations
    );
    setRoadMetricsByShop(cachedResultsById);
    setRoadDistanceError(null);

    if (uncachedCount === 0) {
      roadBatchSeqRef.current += 1;
      setRoadDistanceLoading(false);
      return;
    }

    const seq = ++roadBatchSeqRef.current;
    const controller = new AbortController();
    setRoadDistanceLoading(true);

    void fetchRoadDistancesBatchViaServer({
      originLat: customerProfile.lat,
      originLng: customerProfile.lng,
      destinations,
      signal: controller.signal,
    })
      .then((resp) => {
        if (seq !== roadBatchSeqRef.current) return;
        setRoadMetricsByShop(resp.resultsById);
        setRoadDistanceError(resp.routingServiceError ? t('shops.routeUnavailable') : null);
      })
      .catch((err) => {
        if (seq !== roadBatchSeqRef.current) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setRoadMetricsByShop(cachedResultsById);
        setRoadDistanceError(
          err instanceof Error && err.message ? err.message : t('shops.routeUnavailable')
        );
      })
      .finally(() => {
        if (seq === roadBatchSeqRef.current) {
          setRoadDistanceLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    authUser?.uid,
    customerProfile.locationConfirmed,
    customerProfile.lat,
    customerProfile.lng,
    shopCoordsFingerprint,
  ]);

  // Strict 15 KM ACTUAL ROAD DISTANCE + Admin KYC Verified + Active Shop visibility for customers
  const nearbyCustomerShops = useMemo(() => {
    if (!customerProfile.locationConfirmed || !isValidLatLng(customerProfile.lat, customerProfile.lng)) {
      return [];
    }
    return shops
      .filter(
        (shop) =>
          shop.verified === true &&
          shop.kycStatus === 'verified' &&
          shop.inStock !== false &&
          isValidLatLng(shop.lat, shop.lng)
      )
      .map((shop): Shop | null => {
        const metric = roadMetricsByShop[shop.id];
        if (
          !metric ||
          !metric.routeAvailable ||
          metric.roadDistanceKm === null ||
          metric.roadDistanceKm > 15
        ) {
          return null;
        }
        return {
          ...shop,
          distanceKm: metric.roadDistanceKm,
          roadDistanceKm: metric.roadDistanceKm,
          straightLineKm: metric.straightLineKm ?? undefined,
          durationMinutes: metric.durationMinutes ?? undefined,
          routeStatus: 'verified',
        };
      })
      .filter((shop): shop is Shop => shop !== null)
      .sort((a, b) => (a.roadDistanceKm ?? a.distanceKm) - (b.roadDistanceKm ?? b.distanceKm));
  }, [shops, roadMetricsByShop, customerProfile.lat, customerProfile.lng, customerProfile.locationConfirmed]);

  // Single deduplicated target descriptor for live Firestore materials subscriptions
  const liveMaterialTargetsKey = useMemo(() => {
    if (!authUser) return '';
    const map = new Map<string, boolean>();
    if (myRetailerShop?.id) {
      map.set(myRetailerShop.id, true);
    }
    if (selectedShopId) {
      const isSelectedOwner = Boolean(
        myRetailerShop && myRetailerShop.id === selectedShopId && myRetailerShop.ownerUid === authUser.uid
      );
      if (!map.has(selectedShopId)) {
        map.set(selectedShopId, isSelectedOwner);
      }
    }
    if (role === 'customer') {
      nearbyCustomerShops.slice(0, 30).forEach((s) => {
        if (!map.has(s.id)) {
          map.set(s.id, false);
        }
      });
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([id, owner]) => `${id}:${owner ? 1 : 0}`)
      .join('|');
  }, [authUser, role, myRetailerShop?.id, myRetailerShop?.ownerUid, selectedShopId, nearbyCustomerShops]);

  // Persistent, zero-duplicate real-time Firestore materials listener manager
  useEffect(() => {
    const activeMap = materialUnsubsRef.current;
    if (!authUser) {
      activeMap.forEach((entry) => entry.unsub());
      activeMap.clear();
      return;
    }

    const desired = new Map<string, boolean>();
    if (liveMaterialTargetsKey) {
      liveMaterialTargetsKey.split('|').forEach((part) => {
        const [shopId, ownerFlag] = part.split(':');
        if (shopId) desired.set(shopId, ownerFlag === '1');
      });
    }

    // Unsubscribe removed or owner-role-changed listeners
    activeMap.forEach((entry, shopId) => {
      const nextIsOwner = desired.get(shopId);
      if (nextIsOwner === undefined || nextIsOwner !== entry.isOwner || entry.ownerUid !== authUser.uid) {
        entry.unsub();
        activeMap.delete(shopId);
      }
    });

    // Attach listeners ONLY for newly added targets (never churn existing ones)
    desired.forEach((isOwner, shopId) => {
      if (activeMap.has(shopId)) return;
      const unsub = subscribeToShopMaterials(shopId, authUser.uid, isOwner, (liveItems) => {
        liveMaterialsByShopRef.current[shopId] = liveItems;
        setLiveMaterialShopIds((prev) => {
          if (prev.has(shopId)) return prev;
          const next = new Set(prev);
          next.add(shopId);
          return next;
        });
        setShops((prev) =>
          prev.map((s) => (s.id === shopId ? { ...s, materials: liveItems } : s))
        );
        syncCartWithLiveMaterials(shopId, liveItems);
      });
      activeMap.set(shopId, { isOwner, ownerUid: authUser.uid, unsub });
    });
  }, [authUser, liveMaterialTargetsKey]);

  useEffect(() => {
    return () => {
      materialUnsubsRef.current.forEach((entry) => entry.unsub());
      materialUnsubsRef.current.clear();
    };
  }, []);

  const selectedShopRaw =
    shops.find((s) => s.id === selectedShopId) ??
    nearbyCustomerShops[0] ??
    (role === 'retailer' ? myRetailerShop : undefined);

  const selectedShop: Shop | undefined = useMemo(() => {
    if (!selectedShopRaw) return undefined;
    const validPair =
      isValidLatLng(customerProfile.lat, customerProfile.lng) &&
      isValidLatLng(selectedShopRaw.lat, selectedShopRaw.lng);
    const metric = roadMetricsByShop[selectedShopRaw.id];
    const straightKm = validPair
      ? calculateDistanceKm(
          customerProfile.lat,
          customerProfile.lng,
          selectedShopRaw.lat,
          selectedShopRaw.lng
        )
      : undefined;
    const roadKm =
      metric && metric.routeAvailable && typeof metric.roadDistanceKm === 'number'
        ? metric.roadDistanceKm
        : null;
    return {
      ...selectedShopRaw,
      distanceKm: roadKm ?? straightKm ?? 999,
      roadDistanceKm: roadKm,
      straightLineKm: metric?.straightLineKm ?? straightKm,
      durationMinutes: metric?.durationMinutes ?? null,
      routeStatus: validPair
        ? metric
          ? metric.routeAvailable
            ? 'verified'
            : 'unavailable'
          : roadDistanceLoading
            ? 'pending'
            : 'unavailable'
        : 'unavailable',
      routeError: metric?.error,
    };
  }, [
    selectedShopRaw,
    roadMetricsByShop,
    roadDistanceLoading,
    customerProfile.lat,
    customerProfile.lng,
  ]);

  const isShopRangeLocked =
    role === 'customer' &&
    (!selectedShop ||
      !selectedShop.verified ||
      selectedShop.kycStatus !== 'verified' ||
      selectedShop.inStock === false ||
      !customerProfile.locationConfirmed ||
      !isValidLatLng(customerProfile.lat, customerProfile.lng) ||
      !isValidLatLng(selectedShop.lat, selectedShop.lng) ||
      selectedShop.routeStatus !== 'verified' ||
      selectedShop.roadDistanceKm == null ||
      selectedShop.roadDistanceKm > 15);

  const handleOpenCustomerShop = (shop: Shop) => {
    const validPair =
      isValidLatLng(customerProfile.lat, customerProfile.lng) && isValidLatLng(shop.lat, shop.lng);
    if (role === 'customer') {
      if (!(shop.verified === true && shop.kycStatus === 'verified') || shop.inStock === false) {
        showToast(t('home.shopLiveBanner'));
        return;
      }
      if (!customerProfile.locationConfirmed || !validPair) {
        showToast(t('shops.mustWithin15Km'));
        return;
      }
      const metric = roadMetricsByShop[shop.id];
      if (!metric) {
        const straightKm = calculateDistanceKm(
          customerProfile.lat,
          customerProfile.lng,
          shop.lat,
          shop.lng
        );
        showToast(
          straightKm > 15
            ? t('shops.mustWithin15Km')
            : roadDistanceLoading
              ? t('shops.checkingRoutes')
              : t('shops.routeUnavailable')
        );
        return;
      }
      if (!metric.routeAvailable || metric.roadDistanceKm === null || metric.roadDistanceKm > 15) {
        showToast(
          metric.routeAvailable ? t('shops.mustWithin15Km') : t('shops.routeUnavailable')
        );
        return;
      }
    }
    setSelectedShopId(shop.id);
    navigate('shop-details');
  };

  const retailerOrders = useMemo(
    () => orders.filter((o) => myRetailerShop && o.shopId === myRetailerShop.id),
    [orders, myRetailerShop]
  );

  const customerOrders = useMemo(
    () => (authUser ? orders.filter((o) => o.customerUid === authUser.uid) : []),
    [orders, authUser]
  );

  const pendingRetailerOrder =
    retailerOrders.find((o) => o.id === activeOrderId && o.status === 'Pending Acceptance') ??
    retailerOrders.find((o) => o.status === 'Pending Acceptance');

  const billOrder = billOrderId ? orders.find((o) => o.id === billOrderId) ?? null : null;

  useEffect(() => {
    if (role !== 'retailer' || !pendingRetailerOrder) return;
    if (surfacedPendingOrderIdsRef.current.has(pendingRetailerOrder.id)) return;
    surfacedPendingOrderIdsRef.current.add(pendingRetailerOrder.id);
    setActiveOrderId(pendingRetailerOrder.id);
    setShowNewOrderModal(true);
    playOrderNotificationSound();
    showToast(t('orders.newOrderToast', { id: pendingRetailerOrder.id }));
  }, [role, pendingRetailerOrder]);

  const roleTransactions = useMemo(
    () =>
      transactions.filter((t) =>
        role === 'retailer' ? t.role === 'retailer' : t.role === 'customer'
      ),
    [transactions, role]
  );

  const computedWalletBalance = useMemo(() => {
    return roleTransactions.reduce(
      (sum, tx) => (tx.type === 'credit' ? sum + tx.amount : Math.max(0, sum - tx.amount)),
      0
    );
  }, [roleTransactions]);

  const totalCustomerSpent = useMemo(
    () =>
      customerOrders
        .filter((o) => o.status !== 'Rejected')
        .reduce((sum, o) => sum + o.totalAmount, 0),
    [customerOrders]
  );

  const handleUpdateCustomerLocation = async (patch: Partial<CustomerProfile>) => {
    locationSeqRef.current += 1;
    setGpsDenied(false);
    setGpsNotice('');
    const nextProfile: CustomerProfile = { ...customerProfileRef.current, ...patch };
    const composedAddr = composeIndianAddressLine({
      houseNo: patch.houseNo ?? nextProfile.houseNo,
      address: patch.address ?? nextProfile.address,
      landmark: patch.landmark ?? nextProfile.landmark,
    });
    const cleanNextProfile: CustomerProfile = {
      ...nextProfile,
      address: composedAddr || nextProfile.address,
    };
    customerProfileRef.current = cleanNextProfile;
    setCustomerProfile(cleanNextProfile);
    if (authUser) {
      writeLocalCustomerLocation(authUser.uid, cleanNextProfile);
      try {
        await saveUserProfile(authUser.uid, {
          role: role === 'retailer' ? 'retailer' : 'customer',
          fullName: cleanNextProfile.fullName || authUser.displayName || 'Customer',
          mobile: cleanNextProfile.mobile || authUser.phoneNumber || '',
          email: cleanNextProfile.email || authUser.email || '',
          gender: cleanNextProfile.gender,
          dob: cleanNextProfile.dob,
          address: cleanNextProfile.address,
          state: cleanNextProfile.state,
          district: cleanNextProfile.district,
          tehsil: cleanNextProfile.tehsil,
          city: cleanNextProfile.city,
          pincode: cleanNextProfile.pincode,
          lat: cleanNextProfile.lat,
          lng: cleanNextProfile.lng,
          locationConfirmed: Boolean(cleanNextProfile.locationConfirmed),
          shopId: activeRetailerShopId || undefined,
        });
        showToast(t('home.locUpdatedToast'));
      } catch {
        showToast(t('home.locSavedLocalToast'));
      }
    }
  };

  const handleSaveCustomerPhoto = async (cropped: { blob: Blob; dataUrl: string }) => {
    const activeAuthUser = auth.currentUser;
    if (!activeAuthUser) {
      throw new Error(t('profile.loginFirstErr'));
    }
    const result = await saveCustomerProfilePhotoToStorage(
      activeAuthUser.uid,
      cropped.blob,
      cropped.dataUrl
    );
    await updateCustomerProfilePhoto(activeAuthUser.uid, result.photoUrl);
    setCustomerProfile((prev) => ({
      ...prev,
      photoUrl: result.photoUrl,
    }));
    showToast(t('profile.photoSavedToast'));
  };

  const handleRemoveCustomerPhoto = async () => {
    const activeAuthUser = auth.currentUser;
    if (!activeAuthUser) {
      throw new Error(t('profile.loginFirstErr'));
    }
    await deleteCustomerProfilePhotoFromStorage(activeAuthUser.uid);
    await updateCustomerProfilePhoto(activeAuthUser.uid, '');
    setCustomerProfile((prev) => ({
      ...prev,
      photoUrl: '',
    }));
    showToast(t('profile.photoRemovedToast'));
  };

  // Automatic Pan-India GPS lock when customer grants permission, with non-blocking reverse geocode enrichment
  useEffect(() => {
    if (!authUser || profileLoadedUid !== authUser.uid || role !== 'customer') return;
    if (screen !== 'home' && screen !== 'nearby-shops') return;
    if (customerProfile.locationConfirmed && isValidLatLng(customerProfile.lat, customerProfile.lng)) return;
    if (autoGpsAttemptedUidRef.current === authUser.uid) return;

    autoGpsAttemptedUidRef.current = authUser.uid;
    let cancelled = false;

    void (async () => {
      try {
        const gps = await getCurrentBrowserGps();
        if (cancelled || !isValidLatLng(gps.lat, gps.lng)) return;

        const cachedRev = getCachedReverseGeocode(gps.lat, gps.lng);
        // Apply GPS coordinates IMMEDIATELY so 15 KM shop discovery starts without waiting for reverse-geocode RTT
        void handleUpdateCustomerLocation({
          address: cachedRev?.addressLine1 || cachedRev?.formattedAddress || 'Live GPS Location',
          city: cachedRev?.city || cachedRev?.district || 'GPS Area',
          district: cachedRev?.district || '',
          state: cachedRev?.state || '',
          pincode: cachedRev?.pincode || '',
          houseNo: '',
          landmark: '',
          lat: gps.lat,
          lng: gps.lng,
          locationConfirmed: true,
        });

        const seqAtGps = locationSeqRef.current;
        if (!cachedRev) {
          void reverseGeocodeViaServer(gps.lat, gps.lng)
            .then((rev) => {
              if (cancelled || locationSeqRef.current !== seqAtGps) return;
              const revAddress = rev.addressLine1 || rev.formattedAddress || '';
              if (!revAddress && !rev.city && !rev.pincode) return;
              void handleUpdateCustomerLocation({
                address: revAddress || 'Live GPS Location',
                city: rev.city || rev.district || 'GPS Area',
                district: rev.district || '',
                state: rev.state || '',
                pincode: rev.pincode || '',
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
        if (cancelled) return;
        setGpsDenied(true);
        setGpsNotice(
          err instanceof Error
            ? err.message
            : 'GPS permission denied. Search any Indian city, village, locality, landmark, or PIN code below.'
        );
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    authUser,
    profileLoadedUid,
    role,
    screen,
    customerProfile.locationConfirmed,
    customerProfile.lat,
    customerProfile.lng,
  ]);

  const handleUpdateShopLocation = async (patch: {
    lat: number;
    lng: number;
    address?: string;
    city?: string;
    state?: string;
    pincode?: string;
  }) => {
    if (!authUser || !myRetailerShop) return;
    await saveShop(
      {
        ...myRetailerShop,
        lat: patch.lat,
        lng: patch.lng,
        address: patch.address || myRetailerShop.address,
        city: patch.city || myRetailerShop.city,
        state: patch.state || myRetailerShop.state,
        pincode: patch.pincode || myRetailerShop.pincode,
      },
      false
    );
    await saveUserProfile(authUser.uid, {
      role: 'retailer',
      fullName: retailerProfile.fullName || myRetailerShop.ownerName,
      fatherName: retailerProfile.fatherName,
      mobile: retailerProfile.mobile || myRetailerShop.contact,
      email: retailerProfile.email || authUser.email || '',
      address: patch.address || myRetailerShop.address,
      state: patch.state || myRetailerShop.state,
      city: patch.city || myRetailerShop.city,
      pincode: patch.pincode || myRetailerShop.pincode,
      lat: patch.lat,
      lng: patch.lng,
      locationConfirmed: true,
      shopId: myRetailerShop.id,
    });
    setRetailerProfile((prev) => ({
      ...prev,
      lat: patch.lat,
      lng: patch.lng,
      city: patch.city || prev.city,
      state: patch.state || prev.state,
      pincode: patch.pincode || prev.pincode,
    }));
    showToast(t('home.shopGpsUpdatedToast'));
  };

  const handleSetShopCartQty = (material: MaterialItem, quantity: number) => {
    setCart((prev) => {
      const filtered = prev.filter((i) => i.shopId === material.shopId);
      const nextQty = Math.max(0, Math.floor(quantity));
      const existing = filtered.find((i) => i.materialId === material.id);
      if (nextQty <= 0) {
        return filtered.filter((i) => i.materialId !== material.id);
      }
      if (existing) {
        return filtered.map((i) =>
          i.materialId === material.id ? { ...i, quantity: nextQty } : i
        );
      }
      return [
        ...filtered,
        {
          materialId: material.id,
          shopId: material.shopId,
          name: material.name,
          company: material.company,
          type: material.type,
          unit: material.unit,
          pricePerUnit: material.saleRate,
          gstPercent: material.gstPercent ?? 18,
          quantity: nextQty,
        },
      ];
    });
  };

  const handleSetCartItemQty = (materialId: string, quantity: number) => {
    const nextQty = Math.max(0, Math.floor(quantity));
    setCart((prev) =>
      prev
        .map((item) => (item.materialId === materialId ? { ...item, quantity: nextQty } : item))
        .filter((item) => item.quantity > 0)
    );
  };

  const handleProceedToOrder = () => {
    if (!selectedShop) return;
    const shopCart = cart.filter((c) => c.shopId === selectedShop.id);
    if (shopCart.length === 0) {
      if (selectedShop.materials.length === 0) {
        showToast(t('shops.noProductsYet'));
        return;
      }
      const firstMat = selectedShop.materials[0];
      setCart([
        {
          materialId: firstMat.id,
          shopId: selectedShop.id,
          name: firstMat.name,
          company: firstMat.company,
          type: firstMat.type,
          unit: firstMat.unit,
          pricePerUnit: firstMat.saleRate,
          gstPercent: firstMat.gstPercent ?? 18,
          quantity: 1,
        },
      ]);
    }
    navigate('confirm-order');
  };

  const handlePlaceOrder = async (
    deliveryAddress: string,
    projectName: string,
    orderNote: string,
    deliveryMode: 'standard' | 'self-pickup',
    paymentMethod: 'stripe' | 'cod'
  ) => {
    if (!authUser || !selectedShop) {
      throw new Error(t('cart.signInAndSelectErr'));
    }
    if (!selectedShop.verified || selectedShop.kycStatus !== 'verified' || selectedShop.inStock === false) {
      throw new Error(t('home.shopLiveBanner'));
    }
    if (!customerProfile.locationConfirmed) {
      throw new Error(t('cart.confirmLocErr'));
    }

    const quote = await fetchServerOrderQuote({
      shop: selectedShop,
      customerLat: customerProfile.lat,
      customerLng: customerProfile.lng,
      cart,
      deliveryMode,
    });

    const localPricing = computeOrderPricing(cart, selectedShop, deliveryMode);
    const newId = `OPG${Math.floor(100000 + Math.random() * 899999)}`;

    const newOrder: Order = {
      id: newId,
      customerUid: authUser.uid,
      retailerUid: selectedShop.ownerUid,
      shopId: selectedShop.id,
      shopName: selectedShop.name,
      shopDistanceKm: quote.roadDistanceKm ?? quote.distanceKm,
      shopRating: selectedShop.rating,
      customerName: customerProfile.fullName || authUser.displayName || 'Customer',
      customerPhone: customerProfile.mobile || authUser.phoneNumber || '',
      projectName,
      deliveryAddress,
      customerLat: customerProfile.lat,
      customerLng: customerProfile.lng,
      shopLat: selectedShop.lat,
      shopLng: selectedShop.lng,
      orderNote: orderNote.trim() || undefined,
      deliveryMode,
      items: localPricing.lineItems,
      subtotal: quote.subtotal,
      gstAmount: quote.gstAmount,
      deliveryCharge: quote.deliveryCharge,
      totalAmount: quote.totalAmount,
      paymentMethod,
      paymentStatus: paymentMethod === 'stripe' ? 'pending' : 'cod_due',
      status: 'Pending Acceptance',
      createdAt: 'Just now',
      deliveryPartnerName:
        deliveryMode === 'self-pickup' ? 'Self Pickup at Shop' : `${selectedShop.ownerName} Dispatch`,
      deliveryPartnerPhone: selectedShop.contact,
      vehicleNumber: deliveryMode === 'self-pickup' ? 'Self Pickup' : 'Assigned at Dispatch',
      liveTrackingActive: false,
      timeline: [
        { key: 'placed', label: 'Order Placed', timestamp: 'Just now', completed: true, active: true },
        { key: 'accepted', label: 'Accepted by Retailer', timestamp: 'Pending', completed: false, active: false },
        { key: 'ready', label: 'Material Ready', timestamp: 'Pending', completed: false, active: false },
        { key: 'out', label: 'Out for Delivery', timestamp: 'Pending', completed: false, active: false },
        { key: 'delivered', label: 'Delivered', timestamp: 'Pending', completed: false, active: false },
      ],
    };

    await createOrderAndNotifyRetailer(newOrder);
    setCart([]);

    if (paymentMethod === 'stripe') {
      const headers = await getAuthHeader();
      const res = await fetch('/api/payments/create-checkout-session', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          orderId: newId,
          shopName: selectedShop.name,
          customerEmail: customerProfile.email || authUser.email || undefined,
          items: localPricing.lineItems.map((i) => ({
            name: i.name,
            quantityLabel: i.quantityLabel,
            amount: i.amount,
          })),
          gstAmount: quote.gstAmount,
          deliveryCharge: quote.deliveryCharge,
          totalAmount: quote.totalAmount,
        }),
      });
      const sessionData = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !sessionData.url) {
        throw new Error(sessionData.error || t('cart.stripeLaunchErr'));
      }
      window.location.assign(sessionData.url);
      return;
    }

    await recordWalletTransaction({
      id: `tx-${Date.now()}`,
      ownerUid: authUser.uid,
      role: 'customer',
      orderId: newId,
      title: t('wallet.orderPlacedCod', { id: newId }),
      date: new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
      amount: quote.totalAmount,
      type: 'debit',
      category: 'order',
    });

    setActiveOrderId(newId);
    showToast(t('cart.orderSentToast', { id: newId, shop: selectedShop.name }));
    navigate('track-order');
  };

  const handleAdvanceOrderStatus = async (order: Order) => {
    if (!authUser) return;
    const firstIncomplete = order.timeline.findIndex((s) => !s.completed);
    if (firstIncomplete === -1) return;

    const statusMap: Record<number, OrderStatus> = {
      0: 'Order Placed',
      1: 'Accepted by Retailer',
      2: 'Material Ready',
      3: 'Out for Delivery',
      4: 'Delivered',
    };
    const nextStatus = statusMap[firstIncomplete] ?? order.status;
    const nextTimeline = order.timeline.map((s, idx) => ({
      ...s,
      completed: idx <= firstIncomplete,
      active: idx === firstIncomplete,
      timestamp:
        idx === firstIncomplete
          ? new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
          : s.timestamp,
    }));

    await updateOrderStatusAndNotify({
      order,
      senderUid: authUser.uid,
      nextStatus,
      nextTimeline,
      liveTrackingActive:
        nextStatus === 'Out for Delivery'
          ? true
          : nextStatus === 'Delivered'
            ? false
            : order.liveTrackingActive,
    });
    showToast(
      t('track.updatedToast', {
        id: order.id,
        status: translateOrderStatus(nextStatus, language),
      })
    );
  };

  const handleAcceptIncomingOrder = async (order: Order) => {
    if (!authUser) return;
    const nextTimeline = order.timeline.map((t, idx) =>
      idx <= 1
        ? {
            ...t,
            completed: true,
            active: idx === 1,
            timestamp:
              idx === 1
                ? new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
                : t.timestamp,
          }
        : t
    );

    await updateOrderStatusAndNotify({
      order,
      senderUid: authUser.uid,
      nextStatus: 'Accepted by Retailer',
      nextTimeline,
    });

    await recordWalletTransaction({
      id: `rtx-${Date.now()}`,
      ownerUid: authUser.uid,
      role: 'retailer',
      orderId: order.id,
      title: t('wallet.orderAccepted', { id: order.id }),
      date: new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
      amount: order.totalAmount,
      type: 'credit',
      category: 'order',
    });

    setShowNewOrderModal(false);
    setActiveOrderId(order.id);
    setBillOrderId(order.id);
    showToast(t('orders.acceptedToast', { id: order.id }));
    navigate('track-order');
  };

  const handleDownloadBillForOrder = (order: Order) => {
    const shop = shops.find((s) => s.id === order.shopId) ?? myRetailerShop;
    const fileName = downloadOrderBill(order, shop);
    showToast(t('bill.savedToast', { file: fileName }));
  };

  const handleRejectIncomingOrder = async (order: Order) => {
    if (!authUser) return;
    await updateOrderStatusAndNotify({
      order,
      senderUid: authUser.uid,
      nextStatus: 'Rejected',
      nextTimeline: order.timeline,
    });
    setShowNewOrderModal(false);
    showToast(t('orders.declinedToast', { id: order.id }));
  };

  const handleBroadcastLiveGps = async (
    orderId: string,
    lat: number,
    lng: number,
    active: boolean
  ) => {
    await updateOrderLiveLocation(orderId, lat, lng, active);
  };

  const handleUpdateShopCategory = async (nextCategory: string) => {
    if (!authUser || !myRetailerShop) {
      showToast(t('product.registerShopFirstErr'));
      throw new Error(t('product.registerShopFirstErr'));
    }
    await auth.currentUser?.getIdToken(false);
    await updateShopCategory(myRetailerShop.id, nextCategory);
    setRetailerProfile((prev) => ({ ...prev, shopType: nextCategory }));
    setShops((prev) =>
      prev.map((s) => (s.id === myRetailerShop.id ? { ...s, shopType: nextCategory } : s))
    );
    showToast(t('cat.savedToast', { category: nextCategory }));
  };

  const handleEditMaterial = (mat: MaterialItem) => {
    setEditingMaterial(mat);
    navigate('add-material');
  };

  const handleDeleteMaterial = async (mat: MaterialItem) => {
    if (!authUser || !myRetailerShop) {
      const msg = t('product.registerShopFirstErr');
      showToast(msg);
      throw new Error(msg);
    }
    if (myRetailerShop.ownerUid && myRetailerShop.ownerUid !== authUser.uid) {
      const msg = t('product.onlyOwnShop');
      showToast(msg);
      throw new Error(msg);
    }
    await auth.currentUser?.getIdToken(false);
    await deleteMaterialFromShop(myRetailerShop.id, mat.id);
    const nextMats = (liveMaterialsByShopRef.current[myRetailerShop.id] ?? myRetailerShop.materials).filter(
      (existing) => existing.id !== mat.id
    );
    liveMaterialsByShopRef.current[myRetailerShop.id] = nextMats;
    setShops((prev) =>
      prev.map((s) =>
        s.id === myRetailerShop.id
          ? { ...s, materials: nextMats }
          : s
      )
    );
    if (editingMaterial?.id === mat.id) {
      setEditingMaterial(null);
    }
    showToast(t('shopDetails.deletedToast', { name: mat.name }));
  };

  const handleSaveMaterial = async (mat: MaterialItem) => {
    if (!authUser || !myRetailerShop) {
      const msg = t('product.registerShopFirstErr');
      showToast(msg);
      throw new Error(msg);
    }
    if (myRetailerShop.ownerUid && myRetailerShop.ownerUid !== authUser.uid) {
      const msg = t('product.onlyOwnShop');
      showToast(msg);
      throw new Error(msg);
    }
    await auth.currentUser?.getIdToken(false);
    const isEdit =
      Boolean(editingMaterial && editingMaterial.id === mat.id) ||
      myRetailerShop.materials.some((existing) => existing.id === mat.id);
    const savedItem: MaterialItem = {
      ...mat,
      shopId: myRetailerShop.id,
      ownerUid: authUser.uid,
    };
    if (isEdit) {
      await updateShopMaterial(savedItem);
    } else {
      await addShopMaterial(savedItem);
    }
    if (!myRetailerShop.inStock) {
      await saveShop({ ...myRetailerShop, inStock: true }, false);
    }
    const baseMats = liveMaterialsByShopRef.current[myRetailerShop.id] ?? myRetailerShop.materials;
    const nextMats = [
      savedItem,
      ...baseMats.filter((existing) => existing.id !== savedItem.id),
    ];
    liveMaterialsByShopRef.current[myRetailerShop.id] = nextMats;
    setShops((prev) =>
      prev.map((s) =>
        s.id === myRetailerShop.id
          ? {
              ...s,
              inStock: true,
              materials: nextMats,
            }
          : s
      )
    );
    setEditingMaterial(null);
    showToast(
      t(isEdit ? 'product.updatedToast' : 'product.savedToast', {
        name: mat.name,
        shop: myRetailerShop.name,
      })
    );
  };

  const handleWithdraw = async (amount: number, method: string) => {
    if (!authUser) return;
    await recordWalletTransaction({
      id: `wtx-${Date.now()}`,
      ownerUid: authUser.uid,
      role: role === 'retailer' ? 'retailer' : 'customer',
      title: t('wallet.withdrawalTitle', { method: method.split(' ')[0] }),
      date: new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
      amount,
      type: 'debit',
      category: 'payout',
    });
    showToast(t('wallet.recordedToast', { amount: amount.toLocaleString('en-IN') }));
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#1F00B5] text-white flex flex-col items-center justify-center gap-3 px-4">
        <div className="w-20 h-16 rounded-2xl bg-white p-2 shadow-lg flex items-center justify-center">
          {!logoFailed ? (
            <img
              src={OPM_LOGO_SM_SRC}
              alt={t('brand.fullName')}
              decoding="async"
              onError={() => setLogoFailed(true)}
              className="w-full h-full object-contain"
            />
          ) : (
            <span className="font-display font-extrabold text-2xl text-[#2800B8]">G</span>
          )}
        </div>
        <Loader2 className="w-6 h-6 animate-spin text-indigo-100" />
        <p className="text-sm font-semibold text-indigo-100">{t('auth.connectingFirebase')}</p>
      </div>
    );
  }

  if (needsOnboarding) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-slate-50 flex items-center justify-center">
            <Loader2 className="w-7 h-7 animate-spin text-[#2800B8]" />
          </div>
        }
      >
        <LanguageSelectorView
          mode="onboarding"
          onLanguageApplied={(code) =>
            showToast(
              translateByKey('lang.savedToast', { lang: getLanguageOption(code).nativeName }, code)
            )
          }
        />
      </Suspense>
    );
  }

  const languageSelectorModal = isSelectorOpen ? (
    <Suspense fallback={null}>
      <LanguageSelectorView
        mode="modal"
        onClose={closeLanguageSelector}
        onLanguageApplied={(code) =>
          showToast(
            translateByKey('lang.savedToast', { lang: getLanguageOption(code).nativeName }, code)
          )
        }
      />
    </Suspense>
  ) : null;

  // Require login on protected screens
  const activeScreen: AppScreen =
    !authUser &&
    screen !== 'welcome' &&
    screen !== 'customer-register' &&
    screen !== 'retailer-register'
      ? 'welcome'
      : screen;

  if (activeScreen === 'welcome') {
    return (
      <>
        <WelcomeScreen
          currentAuthEmail={authUser?.email ?? null}
          currentAuthPhone={authUser?.phoneNumber ?? null}
          currentAuthVerified={Boolean(
            authUser?.emailVerified || (authUser?.phoneNumber && authUser.phoneNumber.length >= 10)
          )}
          onAuthenticatedRole={handleAuthenticatedRole}
          onSignOutSession={handleSignOut}
          onGoCustomerRegister={() => navigate('customer-register')}
          onGoRetailerRegister={() => navigate('retailer-register')}
        />
        {languageSelectorModal}
        {toastMsg && (
          <div className="fixed bottom-6 right-4 z-50 bg-slate-900 text-white text-xs sm:text-sm font-semibold px-4 py-3 rounded-2xl shadow-xl border border-slate-700 max-w-sm">
            {toastMsg}
          </div>
        )}
      </>
    );
  }

  if (activeScreen === 'customer-register') {
    return (
      <>
        <Suspense
          fallback={
            <div className="min-h-screen bg-slate-50 flex items-center justify-center">
              <Loader2 className="w-7 h-7 animate-spin text-[#2800B8]" />
            </div>
          }
        >
          <CustomerRegistration
            profile={customerProfile}
            authUid={authUser?.uid ?? null}
            authEmail={authUser?.email ?? null}
            authPhone={authUser?.phoneNumber ?? null}
            onBack={() => setScreen('welcome')}
            onComplete={async (updated, croppedPhoto) => {
              const user = auth.currentUser;
              if (!user) {
                showToast(t('auth.pleaseVerifyFirst'));
                return;
              }
              await user.getIdToken(false);
              void requestNotificationPermission().catch(() => undefined);
              const cleanAddr = composeIndianAddressLine({
                houseNo: updated.houseNo,
                address: updated.address,
                landmark: updated.landmark,
              }) || updated.address;

              let finalPhotoUrl = (updated.photoUrl || '').trim();
              if (croppedPhoto) {
                const uploaded = await saveCustomerProfilePhotoToStorage(
                  user.uid,
                  croppedPhoto.blob,
                  croppedPhoto.dataUrl
                );
                finalPhotoUrl = uploaded.photoUrl;
              }

              await saveUserProfile(user.uid, {
                role: 'customer',
                fullName: updated.fullName,
                mobile: updated.mobile,
                email: updated.email,
                gender: updated.gender,
                dob: updated.dob,
                address: cleanAddr,
                state: updated.state,
                district: updated.district,
                tehsil: updated.tehsil,
                city: updated.city,
                pincode: updated.pincode,
                lat: updated.lat,
                lng: updated.lng,
                locationConfirmed: true,
                photoUrl: finalPhotoUrl,
              });
              setCustomerProfile({ ...updated, address: cleanAddr, photoUrl: finalPhotoUrl });
              setRole('customer');
              setHistory([]);
              setScreen('nearby-shops');
              showToast(
                t('reg.cust.savedToast', {
                  place: updated.city || updated.district || updated.pincode,
                })
              );
            }}
          />
        </Suspense>
        {languageSelectorModal}
        {toastMsg && (
          <div className="fixed bottom-6 right-4 z-50 bg-slate-900 text-white text-xs sm:text-sm font-semibold px-4 py-3 rounded-2xl shadow-xl border border-slate-700 max-w-sm">
            {toastMsg}
          </div>
        )}
      </>
    );
  }

  if (activeScreen === 'retailer-register') {
    return (
      <>
        <Suspense
          fallback={
            <div className="min-h-screen bg-slate-50 flex items-center justify-center">
              <Loader2 className="w-7 h-7 animate-spin text-[#2800B8]" />
            </div>
          }
        >
          <RetailerRegistration
            profile={retailerProfile}
            authUid={authUser?.uid ?? null}
            authEmail={authUser?.email ?? null}
            authPhone={authUser?.phoneNumber ?? null}
            onBack={() => setScreen('welcome')}
            onComplete={async (updated) => {
              const user = auth.currentUser;
              if (!user) {
                showToast(t('auth.pleaseVerifyFirst'));
                return;
              }
              await user.getIdToken(false);
              void requestNotificationPermission().catch(() => undefined);
              const newShopId = `shop-${Date.now()}`;
              const handleSlug = updated.shopName
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '_')
                .replace(/^_|_$/g, '');

              const streetLine = composeIndianAddressLine({
                houseNo: updated.houseNo,
                address: updated.landmark,
                landmark: updated.ward,
              });
              const formattedAddress = formatFullCustomerAddress({
                address: streetLine || updated.city,
                city: updated.city,
                tehsil: updated.tehsil,
                district: updated.district,
                state: updated.state,
                pincode: updated.pincode,
              });

              const newShopPayload: Omit<Shop, 'materials' | 'distanceKm' | 'mapCoords'> = {
                id: newShopId,
                ownerUid: user.uid,
                name: updated.shopName,
                handle: handleSlug || 'my_opg_shop',
                ownerName: updated.fullName,
                shopType: updated.shopType,
                ownerPhoto: updated.ownerPhoto,
                shopPhoto: updated.shopPhoto,
                bio: updated.bio,
                verified: false, // Pending Admin KYC approval before appearing in customer 15 KM discovery
                kycStatus: 'pending',
                rating: 5.0,
                reviewCount: 0,
                lat: updated.lat,
                lng: updated.lng,
                address: formattedAddress,
                city: updated.city,
                state: updated.state,
                pincode: updated.pincode,
                gstNumber: updated.gstNumber,
                panNumber: updated.panNumber,
                upiId: updated.upiId,
                contact: updated.mobile,
                inStock: true,
                coverageAreaKm: updated.coverageAreaKm,
                deliveryBaseFee: updated.fare5Km,
                deliveryBaseKm: 5,
                deliveryExtraPerKm: updated.deliveryExtraPerKm,
                fare5Km: updated.fare5Km,
                fare10Km: updated.fare10Km,
                fare15Km: updated.fare15Km,
                rentalEnabled: true,
                minCharge: INITIAL_RENTAL_SETTINGS.minCharge,
                maxCharge: INITIAL_RENTAL_SETTINGS.maxCharge,
              };

              await saveShop(newShopPayload, true);

              await saveUserProfile(user.uid, {
                role: 'retailer',
                fullName: updated.fullName,
                fatherName: updated.fatherName,
                mobile: updated.mobile,
                email: updated.email,
                dob: updated.dob,
                address: formattedAddress,
                state: updated.state,
                district: updated.district,
                tehsil: updated.tehsil,
                block: updated.block,
                city: updated.city,
                pincode: updated.pincode,
                bankAccount: updated.bankAccount,
                ifscCode: updated.ifscCode,
                lat: updated.lat,
                lng: updated.lng,
                locationConfirmed: true,
                shopId: newShopId,
              });

              const createdShop: Shop = {
                ...newShopPayload,
                distanceKm: 0,
                mapCoords: { x: 50, y: 50 },
                materials: [],
              };
              setShops((prev) => [createdShop, ...prev.filter((s) => s.id !== newShopId)]);
              setRetailerProfile(updated);
              setActiveRetailerShopId(newShopId);
              setSelectedShopId(newShopId);
              setRole('retailer');
              setHistory([]);
              setScreen('home');
              showToast(t('reg.ret.savedToast', { shopName: updated.shopName }));
            }}
          />
        </Suspense>
        {languageSelectorModal}
        {toastMsg && (
          <div className="fixed bottom-6 right-4 z-50 bg-slate-900 text-white text-xs sm:text-sm font-semibold px-4 py-3 rounded-2xl shadow-xl border border-slate-700 max-w-sm">
            {toastMsg}
          </div>
        )}
      </>
    );
  }

  const activeUserName =
    role === 'retailer'
      ? retailerProfile.fullName || authUser?.displayName || t('nav.retailer')
      : role === 'admin'
        ? t('nav.admin')
        : customerProfile.fullName || authUser?.displayName || t('nav.customer');

  const screenTitles: Record<AppScreen, string> = {
    welcome: t('brand.fullName'),
    'customer-register': t('nav.customerRegister'),
    'retailer-register': t('nav.retailerRegister'),
    home: t('brand.fullName'),
    'nearby-shops': t('nav.nearbyShops'),
    'shop-details': t('nav.shopProfile'),
    projects: t('nav.projects'),
    'add-material': editingMaterial ? t('product.editTitle') : t('nav.addProductFull'),
    'confirm-order': t('nav.confirmOrder'),
    'track-order': t('nav.trackOrder'),
    'orders-list': t('nav.myOrders'),
    wallet: t('nav.myWallet'),
    profile: t('nav.myProfile'),
    'rental-service': t('nav.rentalSettings'),
    'admin-dashboard': t('nav.adminConsole'),
  };

  const isTopTabScreen = [
    'home',
    'projects',
    'orders-list',
    'wallet',
    'profile',
    'admin-dashboard',
  ].includes(activeScreen);

  const unreadNotifCount = notifications.filter((n) => !n.read).length;
  const visibleOrders =
    role === 'retailer' ? retailerOrders : role === 'admin' ? orders : customerOrders;

  return (
    <div className="min-h-screen bg-[#F4F6FB] flex flex-col lg:flex-row">
      {/* Desktop Left Navigation Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
        <div className="p-5 border-b border-slate-100 flex items-center justify-center">
          <button
            type="button"
            onClick={() => navigate(role === 'admin' ? 'admin-dashboard' : 'home')}
            className="cursor-pointer"
          >
            <OpmLogo size="sm" showTagline />
          </button>
        </div>

        {/* Role Switcher */}
        <div className="p-3 border-b border-slate-100">
          <div className="text-[11px] font-bold text-slate-400 px-2 mb-1.5">Portal Mode</div>
          <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-xl">
            {(['customer', 'retailer', 'admin'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  setRole(r);
                  if (r === 'admin') {
                    setScreen('admin-dashboard');
                  } else if (
                    r === 'retailer' &&
                    !myRetailerShop &&
                    !activeRetailerShopId &&
                    !shopsLoading
                  ) {
                    setScreen('retailer-register');
                  } else {
                    setScreen('home');
                  }
                }}
                className={`py-1.5 rounded-lg text-[11px] font-bold capitalize cursor-pointer transition-colors ${
                  role === r ? 'bg-[#2800B8] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {role === 'admin' ? (
            <>
              <button
                type="button"
                onClick={() => navigate('admin-dashboard')}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold cursor-pointer ${
                  activeScreen === 'admin-dashboard'
                    ? 'bg-[#2800B8] text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Admin Console</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('track-order')}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold cursor-pointer ${
                  activeScreen === 'track-order'
                    ? 'bg-[#2800B8] text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Truck className="w-4 h-4" />
                <span>Track Orders</span>
              </button>
            </>
          ) : role === 'retailer' ? (
            <>
              {[
                { id: 'home' as const, label: 'My Shop Home', icon: Home },
                { id: 'add-material' as const, label: 'Add Product', icon: PlusSquare },
                { id: 'projects' as const, label: t('nav.projects'), icon: FolderKanban },
                { id: 'orders-list' as const, label: 'My Orders', icon: ShoppingBag },
                { id: 'rental-service' as const, label: 'Rental Service', icon: Truck },
                { id: 'track-order' as const, label: 'Track Order', icon: Store },
                { id: 'wallet' as const, label: 'My Wallet', icon: Wallet },
                { id: 'profile' as const, label: 'My Profile', icon: User },
              ].map((item) => {
                const Icon = item.icon;
                const active = activeScreen === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold cursor-pointer transition-colors ${
                      active ? 'bg-[#2800B8] text-white' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}

              {myRetailerShop ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedShopId(myRetailerShop.id);
                    navigate('shop-details');
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold cursor-pointer transition-colors ${
                    activeScreen === 'shop-details'
                      ? 'bg-[#2800B8] text-white'
                      : 'text-indigo-700 bg-indigo-50/70 hover:bg-indigo-100'
                  }`}
                >
                  <Store className="w-4 h-4 shrink-0" />
                  <span className="truncate">My IG Shop View</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate('retailer-register')}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold bg-amber-50 text-amber-800 hover:bg-amber-100 cursor-pointer"
                >
                  <Store className="w-4 h-4 shrink-0" />
                  <span className="truncate">Register My Shop</span>
                </button>
              )}

              {pendingRetailerOrder && (
                <button
                  type="button"
                  onClick={() => setShowNewOrderModal(true)}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-bold bg-emerald-50 text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Bell className="w-4 h-4" />
                    <span>New Order</span>
                  </span>
                  <span className="text-[11px] bg-emerald-600 text-white px-2 py-0.5 rounded-full">
                    1
                  </span>
                </button>
              )}
            </>
          ) : (
            <>
              {[
                { id: 'home' as const, label: 'Home', icon: Home },
                { id: 'nearby-shops' as const, label: 'Nearby Shops (15 KM)', icon: MapPin },
                { id: 'projects' as const, label: 'My Projects', icon: FolderKanban },
                { id: 'orders-list' as const, label: 'My Orders', icon: ShoppingBag },
                { id: 'track-order' as const, label: 'Track Order', icon: Truck },
                { id: 'wallet' as const, label: 'My Wallet', icon: Wallet },
                { id: 'profile' as const, label: 'My Profile', icon: User },
              ].map((item) => {
                const Icon = item.icon;
                const active = activeScreen === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold cursor-pointer transition-colors ${
                      active ? 'bg-[#2800B8] text-white' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </>
          )}
        </nav>

        <div className="p-3 border-t border-slate-100 space-y-1">
          <button
            type="button"
            onClick={() => setScreen('welcome')}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <LayoutGrid className="w-4 h-4" />
            <span>Switch Account / Welcome</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen">
        {/* Top Mobile & Desktop App Header */}
        <header className="sticky top-0 z-30 bg-[#1F00B5] lg:bg-white text-white lg:text-slate-900 border-b border-indigo-900/20 lg:border-slate-200 px-4 h-14 flex items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            {isTopTabScreen ? (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-white/10 cursor-pointer"
                aria-label="Open menu"
              >
                <Menu className="w-5 h-5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={goBack}
                className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-white/10 lg:hover:bg-slate-100 cursor-pointer"
                aria-label="Go back"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}

            <div className="flex items-center gap-2 min-w-0">
              <div className="lg:hidden w-9 h-8 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 shadow-xs">
                {!logoFailed ? (
                  <img
                    src={OPM_LOGO_SM_SRC}
                    alt="OPG Mart"
                    decoding="async"
                    onError={(e) => {
                      const img = e.currentTarget;
                      if (!img.dataset.fallback) {
                        img.dataset.fallback = '1';
                        img.src = OPM_LOGO_PNG_FALLBACK;
                      } else {
                        setLogoFailed(true);
                      }
                    }}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <span className="font-display font-extrabold text-sm text-[#2800B8]">M</span>
                )}
              </div>
              <h1 className="font-display font-bold text-base sm:text-lg truncate">
                {activeScreen === 'home'
                  ? role === 'retailer'
                    ? myRetailerShop?.name || t('nav.retailerHome')
                    : t('nav.homeTitle')
                  : screenTitles[activeScreen]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 relative">
            {cart.length > 0 && role === 'customer' && (
              <button
                type="button"
                onClick={() => navigate('confirm-order')}
                className="relative min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center bg-white/15 lg:bg-indigo-50 lg:text-[#2800B8] cursor-pointer"
                aria-label="View Cart"
              >
                <ShoppingCart className="w-4 h-4" />
                <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-amber-400 text-slate-900 text-[10px] font-extrabold flex items-center justify-center">
                  {cart.length}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowNotifDropdown((v) => !v)}
              className="relative min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center bg-white/15 lg:bg-indigo-50 lg:text-[#2800B8] cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-400 text-slate-900 text-[10px] font-extrabold flex items-center justify-center">
                  {unreadNotifCount}
                </span>
              )}
            </button>

            {showNotifDropdown && (
              <div className="absolute right-0 top-12 w-80 max-w-[90vw] bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-2xl p-3 space-y-2 z-50">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <span className="font-display font-bold text-xs">Notifications</span>
                  <button
                    type="button"
                    onClick={async () => {
                      const perm = await requestNotificationPermission();
                      showToast(
                        perm === 'granted'
                          ? 'Browser push notifications enabled!'
                          : `Notification permission: ${perm}`
                      );
                    }}
                    className="text-[11px] font-bold text-[#2800B8] cursor-pointer"
                  >
                    Enable Push Alerts
                  </button>
                </div>
                {notifications.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3 text-center">No notifications yet.</p>
                ) : (
                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                    {notifications.slice(0, 8).map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={async () => {
                          if (!n.read) await markNotificationRead(n.id);
                          setShowNotifDropdown(false);
                          if (n.orderId) {
                            setActiveOrderId(n.orderId);
                            const targetOrder = orders.find((o) => o.id === n.orderId);
                            if (n.type === 'new_order' && targetOrder?.status === 'Pending Acceptance') {
                              setShowNewOrderModal(true);
                            } else {
                              if (targetOrder && targetOrder.status !== 'Rejected') {
                                setBillOrderId(targetOrder.id);
                              }
                              navigate('track-order');
                            }
                          }
                        }}
                        className={`w-full text-left py-2 px-1.5 rounded-lg hover:bg-slate-50 cursor-pointer ${
                          n.read ? 'opacity-70' : 'bg-indigo-50/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-xs text-slate-900 truncate">{n.title}</span>
                          <span className="text-[10px] text-slate-400 shrink-0">{n.createdAtLabel}</span>
                        </div>
                        <p className="text-[11px] text-slate-600 line-clamp-2 mt-0.5">{n.body}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white/15 lg:bg-indigo-50 lg:text-[#2800B8] text-xs font-bold capitalize">
              <LayoutGrid className="w-3.5 h-3.5" />
              {role}
            </span>
          </div>
        </header>

        {/* Scrollable Workspace Body */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-5 pb-24 lg:pb-8">
          <Suspense
            fallback={
              <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-600">
                <Loader2 className="w-7 h-7 animate-spin text-[#2800B8]" />
                <span className="text-xs font-semibold">Loading screen...</span>
              </div>
            }
          >
          {activeScreen === 'home' && (
            <HomeDashboard
              role={role}
              userName={activeUserName}
              myShop={myRetailerShop}
              customerProfile={customerProfile}
              gpsDenied={gpsDenied}
              gpsNotice={gpsNotice}
              onUpdateCustomerLocation={(patch) => void handleUpdateCustomerLocation(patch)}
              onUpdateShopLocation={handleUpdateShopLocation}
              projectsCount={projects.length}
              ordersCount={visibleOrders.length}
              walletBalance={computedWalletBalance}
              pendingOrder={pendingRetailerOrder}
              nearbyShops={nearbyCustomerShops}
              shopsLoading={shopsLoading}
              shopsError={shopsError}
              roadDistanceLoading={roadDistanceLoading}
              roadDistanceError={roadDistanceError}
              isAuthorizedAdmin={isAuthorizedAdmin}
              onNavigate={navigate}
              onSelectShop={handleOpenCustomerShop}
              onOpenNewOrderModal={() => setShowNewOrderModal(true)}
              onShowSupport={() => showToast(t('brand.supportToast'))}
              onEditMaterial={role === 'retailer' ? handleEditMaterial : undefined}
              onDeleteMaterial={role === 'retailer' ? handleDeleteMaterial : undefined}
            />
          )}

          {activeScreen === 'nearby-shops' && (
            <NearbyShopsView
              shops={shops}
              liveMaterialShopIds={liveMaterialShopIds}
              roadMetricsByShop={roadMetricsByShop}
              roadDistanceLoading={roadDistanceLoading}
              roadDistanceError={roadDistanceError}
              shopsLoading={shopsLoading}
              shopsError={shopsError}
              myShop={myRetailerShop}
              isAuthorizedAdmin={isAuthorizedAdmin}
              customerProfile={customerProfile}
              geoapifyConfigured={geoapifyConfigured}
              gpsDenied={gpsDenied}
              gpsNotice={gpsNotice}
              onUpdateCustomerLocation={(patch) => void handleUpdateCustomerLocation(patch)}
              onSelectShop={handleOpenCustomerShop}
              onNavigate={navigate}
            />
          )}

          {activeScreen === 'shop-details' &&
            (selectedShop ? (
              <ShopDetailsView
                shop={selectedShop}
                cart={cart}
                isOwnShop={Boolean(myRetailerShop && selectedShop.id === myRetailerShop.id && role === 'retailer')}
                isRangeLocked={isShopRangeLocked}
                onSetCartQty={handleSetShopCartQty}
                onProceedToOrder={handleProceedToOrder}
                onGoAddMaterial={() => navigate('add-material')}
                onEditMaterial={
                  myRetailerShop && selectedShop.id === myRetailerShop.id && role === 'retailer'
                    ? handleEditMaterial
                    : undefined
                }
                onDeleteMaterial={
                  myRetailerShop && selectedShop.id === myRetailerShop.id && role === 'retailer'
                    ? handleDeleteMaterial
                    : undefined
                }
                onBackToShops={() => navigate('nearby-shops')}
              />
            ) : (
              <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-3">
                <p className="text-sm text-slate-600">Select a registered shop within 15 KM first.</p>
                <button
                  type="button"
                  onClick={() => navigate('nearby-shops')}
                  className="px-5 py-2.5 rounded-2xl bg-[#2800B8] text-white text-xs font-bold cursor-pointer"
                >
                  Find 15 KM Shops
                </button>
              </div>
            ))}

          {activeScreen === 'projects' && (
            <MyProjectsView
              projects={projects}
              defaultCustomerName={
                role === 'retailer'
                  ? retailerProfile.fullName || myRetailerShop?.ownerName || ''
                  : customerProfile.fullName
              }
              defaultAddress={
                role === 'retailer'
                  ? myRetailerShop?.address || ''
                  : formatFullCustomerAddress(customerProfile)
              }
              onAddProject={async (p) => {
                if (!authUser) return;
                try {
                  await saveProjectToFirestore({ ...p, ownerUid: authUser.uid }, true);
                  showToast(`${p.title} saved to Firestore!`);
                } catch (err) {
                  showToast(formatFirestorePermissionError(err) || t('projects.saveError'));
                  throw err;
                }
              }}
              onUpdateProject={async (updated) => {
                try {
                  await saveProjectToFirestore(updated, false);
                  showToast(`${updated.title} updated!`);
                } catch (err) {
                  showToast(formatFirestorePermissionError(err) || t('projects.saveError'));
                  throw err;
                }
              }}
              onDeleteProject={async (proj) => {
                if (!authUser) return;
                try {
                  await deleteProjectFromFirestore(proj.id);
                  setProjects((prev) => prev.filter((item) => item.id !== proj.id));
                  showToast(t('projects.deletedToast', { title: proj.title }));
                } catch (err) {
                  showToast(formatFirestorePermissionError(err) || t('projects.deleteError'));
                  throw err;
                }
              }}
            />
          )}

          {activeScreen === 'add-material' &&
            (myRetailerShop && authUser ? (
              <AddMaterialView
                shopId={myRetailerShop.id}
                ownerUid={authUser.uid}
                shopName={myRetailerShop.name}
                shopType={myRetailerShop.shopType}
                editingMaterial={editingMaterial}
                onCancelEdit={() => {
                  setEditingMaterial(null);
                  goBack();
                }}
                onUpdateShopCategory={handleUpdateShopCategory}
                onSaveMaterial={handleSaveMaterial}
                onViewMyShop={() => {
                  setEditingMaterial(null);
                  setSelectedShopId(myRetailerShop.id);
                  navigate('shop-details');
                }}
              />
            ) : (
              <div className="max-w-md mx-auto bg-white rounded-3xl border border-slate-200 p-7 text-center space-y-3">
                <h2 className="font-display font-bold text-base text-slate-900">Register Your Shop First</h2>
                <p className="text-xs text-slate-600">
                  Complete retailer registration before adding cement, bricks, steel, or sand products.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('retailer-register')}
                  className="px-5 py-2.5 rounded-2xl bg-[#2800B8] text-white text-xs font-bold cursor-pointer"
                >
                  Open Retailer Registration
                </button>
              </div>
            ))}

          {activeScreen === 'rental-service' &&
            (myRetailerShop ? (
              <RentalServiceView
                key={myRetailerShop.id}
                settings={{
                  ...rentalSettings,
                  baseFee: myRetailerShop.fare5Km ?? myRetailerShop.deliveryBaseFee,
                  baseKm: 5,
                  distanceRatePerKm: myRetailerShop.deliveryExtraPerKm,
                  fare5Km: myRetailerShop.fare5Km ?? myRetailerShop.deliveryBaseFee,
                  fare10Km: myRetailerShop.fare10Km ?? 100,
                  fare15Km: myRetailerShop.fare15Km ?? 150,
                  coverageAreaKm: myRetailerShop.coverageAreaKm,
                  enabled: myRetailerShop.rentalEnabled,
                  minCharge: myRetailerShop.minCharge ?? rentalSettings.minCharge,
                  maxCharge: myRetailerShop.maxCharge ?? rentalSettings.maxCharge,
                  loadingChargeEnabled: Boolean(myRetailerShop.loadingChargeEnabled),
                  loadingCharge: myRetailerShop.loadingCharge ?? rentalSettings.loadingCharge,
                  unloadingChargeEnabled: Boolean(myRetailerShop.unloadingChargeEnabled),
                  unloadingCharge: myRetailerShop.unloadingCharge ?? rentalSettings.unloadingCharge,
                  returnChargeEnabled: Boolean(myRetailerShop.returnChargeEnabled),
                  returnCharge: myRetailerShop.returnCharge ?? rentalSettings.returnCharge,
                }}
                onSave={async (s) => {
                  setRentalSettings(s);
                  await saveShop(
                    {
                      ...myRetailerShop,
                      deliveryBaseFee: s.fare5Km,
                      deliveryBaseKm: 5,
                      deliveryExtraPerKm: s.distanceRatePerKm,
                      fare5Km: s.fare5Km,
                      fare10Km: s.fare10Km,
                      fare15Km: s.fare15Km,
                      coverageAreaKm: s.coverageAreaKm,
                      rentalEnabled: s.enabled,
                      minCharge: s.minCharge,
                      maxCharge: s.maxCharge,
                      loadingChargeEnabled: s.loadingChargeEnabled,
                      loadingCharge: s.loadingCharge,
                      unloadingChargeEnabled: s.unloadingChargeEnabled,
                      unloadingCharge: s.unloadingCharge,
                      returnChargeEnabled: s.returnChargeEnabled,
                      returnCharge: s.returnCharge,
                    },
                    false
                  );
                  showToast(
                    `Saved! Range ${s.coverageAreaKm} KM · 5km ₹${s.fare5Km} | 10km ₹${s.fare10Km} | 15km ₹${s.fare15Km}`
                  );
                }}
              />
            ) : (
              <div className="max-w-md mx-auto bg-white rounded-3xl border border-slate-200 p-7 text-center space-y-3">
                <p className="text-xs text-slate-600">Register your shop first to customize delivery kiraya slabs.</p>
                <button
                  type="button"
                  onClick={() => navigate('retailer-register')}
                  className="px-5 py-2.5 rounded-2xl bg-[#2800B8] text-white text-xs font-bold cursor-pointer"
                >
                  Register Shop
                </button>
              </div>
            ))}

          {activeScreen === 'confirm-order' &&
            (selectedShop ? (
              <ConfirmOrderView
                shop={selectedShop}
                cart={cart}
                projects={projects}
                defaultAddress={formatFullCustomerAddress(customerProfile)}
                stripeConfigured={stripeConfigured}
                onSetCartQty={handleSetCartItemQty}
                onRemoveCartItem={(id) =>
                  setCart((prev) => prev.filter((i) => i.materialId !== id))
                }
                onPlaceOrder={handlePlaceOrder}
                onGoToShops={() => navigate('nearby-shops')}
              />
            ) : (
              <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center">
                <p className="text-sm text-slate-600">Choose a nearby shop within 15 KM to checkout.</p>
              </div>
            ))}

          {activeScreen === 'track-order' && (
            <TrackOrderView
              orders={visibleOrders}
              activeOrderId={activeOrderId}
              role={role}
              geoapifyConfigured={geoapifyConfigured}
              onSelectOrder={setActiveOrderId}
              onAdvanceOrderStatus={handleAdvanceOrderStatus}
              onBroadcastLiveGps={handleBroadcastLiveGps}
              onViewBill={(order) => setBillOrderId(order.id)}
              onDownloadBill={handleDownloadBillForOrder}
            />
          )}

          {activeScreen === 'orders-list' && (
            <OrdersListView
              orders={visibleOrders}
              role={role}
              onTrackOrder={(id) => {
                setActiveOrderId(id);
                navigate('track-order');
              }}
              onAcceptOrder={handleAcceptIncomingOrder}
              onRejectOrder={handleRejectIncomingOrder}
              onReviewIncoming={(order) => {
                setActiveOrderId(order.id);
                setShowNewOrderModal(true);
              }}
              onViewBill={(order) => setBillOrderId(order.id)}
              onDownloadBill={handleDownloadBillForOrder}
            />
          )}

          {activeScreen === 'wallet' && (
            <MyWalletView
              role={role}
              balance={computedWalletBalance}
              transactions={roleTransactions}
              upiId={retailerProfile.upiId || undefined}
              bankLabel={retailerProfile.bankAccount ? `•••• ${retailerProfile.bankAccount.slice(-4)}` : undefined}
              onWithdraw={(amount, method) => void handleWithdraw(amount, method)}
            />
          )}

          {activeScreen === 'profile' && (
            <MyProfileView
              role={role}
              myShop={myRetailerShop}
              customerProfile={customerProfile}
              retailerProfile={retailerProfile}
              projectsCount={projects.length}
              ordersCount={visibleOrders.length}
              orders={visibleOrders}
              totalSpent={totalCustomerSpent}
              onUpdateCustomer={async (p) => {
                const preservedPhoto = p.photoUrl ?? customerProfile.photoUrl ?? '';
                const nextCustomer = { ...p, photoUrl: preservedPhoto };
                setCustomerProfile(nextCustomer);
                if (authUser) {
                  await saveUserProfile(authUser.uid, {
                    role: 'customer',
                    fullName: nextCustomer.fullName,
                    mobile: nextCustomer.mobile,
                    email: nextCustomer.email,
                    gender: nextCustomer.gender,
                    dob: nextCustomer.dob,
                    address: nextCustomer.address,
                    state: nextCustomer.state,
                    district: nextCustomer.district,
                    tehsil: nextCustomer.tehsil,
                    city: nextCustomer.city,
                    pincode: nextCustomer.pincode,
                    lat: nextCustomer.lat,
                    lng: nextCustomer.lng,
                    locationConfirmed: Boolean(nextCustomer.locationConfirmed),
                    photoUrl: preservedPhoto,
                  });
                }
                showToast('Customer profile synced to Firestore!');
              }}
              onSaveCustomerPhoto={handleSaveCustomerPhoto}
              onRemoveCustomerPhoto={handleRemoveCustomerPhoto}
              onUpdateRetailer={async (p) => {
                setRetailerProfile(p);
                if (authUser) {
                  await saveUserProfile(authUser.uid, {
                    role: 'retailer',
                    fullName: p.fullName,
                    mobile: p.mobile,
                    email: p.email,
                    dob: p.dob,
                    address: [p.houseNo, p.landmark, p.ward, p.city].filter(Boolean).join(', '),
                    state: p.state,
                    district: p.district,
                    tehsil: p.tehsil,
                    city: p.city,
                    pincode: p.pincode,
                    lat: p.lat,
                    lng: p.lng,
                    locationConfirmed: true,
                    shopId: myRetailerShop?.id,
                  });
                }
                showToast('Retailer profile synced to Firestore!');
              }}
              onNavigate={navigate}
              onPreviewShopProfile={() => {
                if (myRetailerShop) {
                  setSelectedShopId(myRetailerShop.id);
                  navigate('shop-details');
                } else {
                  navigate('retailer-register');
                }
              }}
              onViewOrderBill={(order) => setBillOrderId(order.id)}
              onDownloadOrderBill={handleDownloadBillForOrder}
              onSwitchRole={() => void handleSignOut()}
            />
          )}

          {activeScreen === 'admin-dashboard' && (
            <AdminDashboard
              isAuthorizedAdmin={isAuthorizedAdmin}
              adminEmail={ADMIN_EMAIL}
              shops={shops}
              orders={orders}
              users={allUsers}
              onToggleShopVerification={async (shopId, nextVerified, kycStatus) => {
                await adminToggleShopKyc(shopId, nextVerified, kycStatus);
                showToast(
                  nextVerified
                    ? 'Shop approved & live in 15 KM customer discovery!'
                    : kycStatus === 'rejected'
                      ? 'Shop KYC rejected.'
                      : 'Shop moved to pending/suspended state.'
                );
              }}
              onInspectOrder={(id) => {
                setActiveOrderId(id);
                navigate('track-order');
              }}
            />
          )}
          </Suspense>
        </main>
      </div>

      {/* Mobile Fixed 5-Tab Bottom Bar */}
      {role !== 'admin' && (
        <nav
          aria-label="Primary Mobile Navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 grid grid-cols-5 h-16 px-1"
        >
          {(role === 'retailer'
            ? [
                { id: 'home' as const, label: 'My Shop', icon: Home },
                { id: 'add-material' as const, label: 'Add Item', icon: PlusSquare },
                { id: 'orders-list' as const, label: 'Orders', icon: ShoppingBag },
                { id: 'wallet' as const, label: 'Wallet', icon: Wallet },
                { id: 'profile' as const, label: 'Profile', icon: User },
              ]
            : [
                { id: 'home' as const, label: 'Home', icon: Home },
                { id: 'nearby-shops' as const, label: '15KM Shops', icon: MapPin },
                { id: 'orders-list' as const, label: 'Orders', icon: ShoppingBag },
                { id: 'wallet' as const, label: 'Wallet', icon: Wallet },
                { id: 'profile' as const, label: 'Profile', icon: User },
              ]
          ).map((tab) => {
            const Icon = tab.icon;
            const active =
              activeScreen === tab.id ||
              (tab.id === 'orders-list' &&
                (activeScreen === 'track-order' || activeScreen === 'confirm-order'));

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigate(tab.id)}
                className={`flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                  active ? 'text-[#2800B8]' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={active ? 2.4 : 1.9} />
                <span className={`text-[10px] tracking-tight ${active ? 'font-bold' : 'font-medium'}`}>
                  {tab.label}
                </span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/55"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-white h-full shadow-2xl flex flex-col z-10">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <OpmLogo size="sm" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 border-b border-slate-100">
              <p className="text-xs font-bold text-slate-400 mb-2">Switch Portal</p>
              <div className="grid grid-cols-3 gap-1.5">
                {(['customer', 'retailer', 'admin'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      setRole(r);
                      setMobileMenuOpen(false);
                      if (r === 'admin') {
                        setScreen('admin-dashboard');
                      } else if (
                        r === 'retailer' &&
                        !myRetailerShop &&
                        !activeRetailerShopId &&
                        !shopsLoading
                      ) {
                        setScreen('retailer-register');
                      } else {
                        setScreen('home');
                      }
                    }}
                    className={`py-2 rounded-xl text-xs font-bold capitalize cursor-pointer ${
                      role === r ? 'bg-[#2800B8] text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 p-3 space-y-1 overflow-y-auto">
              {role === 'retailer' ? (
                <>
                  <button
                    type="button"
                    onClick={() => navigate('add-material')}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
                  >
                    <PlusSquare className="w-4 h-4 text-[#2800B8]" />
                    <span>Add Product / Material</span>
                  </button>
                  {myRetailerShop ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedShopId(myRetailerShop.id);
                        navigate('shop-details');
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
                    >
                      <Store className="w-4 h-4 text-[#2800B8]" />
                      <span>My Instagram Shop Profile</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => navigate('retailer-register')}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-amber-800 bg-amber-50 cursor-pointer"
                    >
                      <Store className="w-4 h-4" />
                      <span>Register My Shop</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate('projects')}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
                  >
                    <FolderKanban className="w-4 h-4 text-[#2800B8]" />
                    <span>{t('nav.projects')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('rental-service')}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
                  >
                    <Truck className="w-4 h-4 text-[#2800B8]" />
                    <span>Rental Service</span>
                  </button>
                  {pendingRetailerOrder && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        setShowNewOrderModal(true);
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold bg-emerald-50 text-emerald-800 cursor-pointer"
                    >
                      <Bell className="w-4 h-4" />
                      <span>New Order Alert ({pendingRetailerOrder.id})</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => navigate('nearby-shops')}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
                  >
                    <MapPin className="w-4 h-4 text-[#2800B8]" />
                    <span>Nearby Shops (15 KM)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('projects')}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
                  >
                    <FolderKanban className="w-4 h-4 text-[#2800B8]" />
                    <span>My Projects</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => navigate('track-order')}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4 text-[#2800B8]" />
                <span>Track Order</span>
              </button>
            </div>

            <div className="p-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Order Received Modal */}
      {showNewOrderModal && pendingRetailerOrder && (
        <Suspense fallback={null}>
          <NewOrderNotificationModal
            order={pendingRetailerOrder}
            onAccept={handleAcceptIncomingOrder}
            onReject={handleRejectIncomingOrder}
            onClose={() => setShowNewOrderModal(false)}
          />
        </Suspense>
      )}

      {/* Order Bill / Invoice Modal */}
      {billOrder && (
        <Suspense fallback={null}>
          <OrderBillModal
            order={billOrder}
            shop={shops.find((s) => s.id === billOrder.shopId) ?? myRetailerShop}
            onClose={() => setBillOrderId(null)}
            onDownloaded={(fileName) => showToast(`Bill saved to device: ${fileName}`)}
          />
        </Suspense>
      )}

      {/* Subtle Toast Banner */}
      {toastMsg && (
        <div className="fixed bottom-20 lg:bottom-6 right-4 z-50 bg-slate-900 text-white text-xs sm:text-sm font-semibold px-4 py-3 rounded-2xl shadow-xl border border-slate-700 max-w-sm">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
