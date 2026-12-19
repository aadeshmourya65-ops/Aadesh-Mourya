import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BadgeCheck,
  Ban,
  BarChart3,
  Barcode,
  Bell,
  Building2,
  CheckCircle2,
  ClipboardList,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  IndianRupee,
  Loader2,
  Lock,
  MapPin,
  MessageSquareWarning,
  Package,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Store,
  Trash2,
  Truck,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import type { PlatformResetSummary } from '../services/adminFirestoreService';
import type { FcmTokenSyncResult } from '../lib/fcm';
import {
  AdminAuditLog,
  AppNotification,
  CustomerComplaint,
  Distributor,
  DistributorProduct,
  FcmClientDiagnostics,
  FcmTokenRecord,
  MaterialItem,
  Order,
  OrderStatus,
  RetailerSubscription,
  Shop,
  UserDirectoryRecord,
  WholesaleOrder,
} from '../types/opm';
import { AdminFcmDiagnosticsPanel } from './AdminFcmDiagnosticsPanel';
import { ApiHealthMonitor } from './ApiHealthMonitor';
import { LiveBarcodeScanner } from './LiveBarcodeScanner';
import { lookupFirebaseBarcodeLinks } from '../services/firestoreService';
import {
  lookupBarcodeCatalog,
  type BarcodeCatalogLookupResult,
} from '../utils/aiProductScan';
import {
  normalizeBarcodeOrSku,
  type UniversalBarcodeFormat,
  validateAndClassifyUniversalBarcode,
} from '../utils/barcodeFormats';
import {
  calculateOrderCommission,
  computeFinancialSummaryReport,
  getCurrentBillingMonth,
  isCancelledOrRejectedOrder,
  isCompletedOrder,
  RETAILER_SUBSCRIPTION_FEE_INR,
} from '../utils/adminFinance';
import {
  findMatchingRetailersForDistributor,
  normalizeCategoryIds,
  normalizeDistrictName,
} from '../utils/districtMatching';
import {
  findCategoryDefinition,
  resolveCategoryIdFromShopType,
  SHOP_CATEGORIES,
} from '../utils/shopCategories';
import {
  getLocalizedCategoryLabel,
  translateAccountStatus,
  translateComplaintCategory,
  translateComplaintStatus,
  translateKycStatus,
  translateOrderStatus,
  translatePaymentStatusLabel,
  translateRoleLabel,
  translateSubscriptionStatus,
  translateWholesaleOrderStatus,
  useLanguage,
} from '../i18n';

export type AdminTabId =
  | 'overview'
  | 'shops'
  | 'customers'
  | 'distributors'
  | 'orders'
  | 'finance'
  | 'alerts'
  | 'api-health';

export interface AdminDashboardProps {
  isAuthorizedAdmin: boolean;
  adminEmail: string;
  currentAuthEmail?: string | null;
  currentAuthVerified?: boolean;
  firebaseProjectId?: string;
  firestoreDatabaseId?: string;
  serverVerified?: boolean | null;
  syncErrors?: string[];
  shops: Shop[];
  orders: Order[];
  users: UserDirectoryRecord[];
  distributors: Distributor[];
  materials: MaterialItem[];
  distributorProducts: DistributorProduct[];
  wholesaleOrders: WholesaleOrder[];
  subscriptions: RetailerSubscription[];
  complaints: CustomerComplaint[];
  auditLogs: AdminAuditLog[];
  notifications: AppNotification[];
  fcmTokens?: FcmTokenRecord[];
  fcmDiagnostics?: FcmClientDiagnostics | null;
  fcmSyncStatus?: FcmTokenSyncResult | null;
  onRefreshFcmSetup?: () => Promise<FcmTokenSyncResult | null>;
  onSignOut?: () => Promise<void>;
  onRefreshSession?: () => Promise<void>;
  onToggleShopVerification: (
    shopId: string,
    nextVerified: boolean,
    kycStatus?: Shop['kycStatus']
  ) => Promise<void>;
  onUpdateShopModeration: (
    shop: Shop,
    patch: {
      verified?: boolean;
      kycStatus?: Shop['kycStatus'];
      accountStatus?: 'active' | 'deactivated' | 'suspended';
      inStock?: boolean;
      adminNote?: string;
    }
  ) => Promise<void>;
  onUpdateUserAccountStatus: (
    user: UserDirectoryRecord,
    accountStatus: 'active' | 'deactivated' | 'blocked',
    adminNote?: string
  ) => Promise<void>;
  onUpdateDistributorManagement: (
    distributor: Distributor,
    patch: {
      verified?: boolean;
      kycStatus?: Distributor['kycStatus'];
      active?: boolean;
      accountStatus?: 'active' | 'deactivated' | 'suspended';
      state?: string;
      district?: string;
      city?: string;
      officeAddress?: string;
      pincode?: string;
      categories?: string[];
      adminNote?: string;
    }
  ) => Promise<void>;
  onAdminUpdateOrderStatus: (
    order: Order,
    nextStatus: OrderStatus,
    note?: string
  ) => Promise<void>;
  onUpsertRetailerSubscription: (params: {
    shop: Shop;
    billingMonth: string;
    status: RetailerSubscription['status'];
    paymentMode: RetailerSubscription['paymentMode'];
    planAmount?: number;
    note?: string;
  }) => Promise<void>;
  onResolveComplaint: (
    complaint: CustomerComplaint,
    nextStatus: CustomerComplaint['status'],
    adminResponse: string
  ) => Promise<void>;
  onVerifyFinanceOnServer?: (
    orders: Order[],
    subscriptions: RetailerSubscription[]
  ) => Promise<{ verifiedByServer: boolean; generatedAt: string }>;
  onResetPlatformData?: () => Promise<PlatformResetSummary>;
  onInspectOrder: (orderId: string) => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  isAuthorizedAdmin,
  adminEmail,
  currentAuthEmail,
  currentAuthVerified = false,
  firebaseProjectId = 'opg-marts',
  firestoreDatabaseId = 'ai-studio-opmmart-0b17adb6-6fdf-4a57-b79e-0fa825003dd8',
  serverVerified = null,
  syncErrors = [],
  shops,
  orders,
  users,
  distributors,
  materials,
  distributorProducts,
  wholesaleOrders,
  subscriptions,
  complaints,
  auditLogs,
  notifications,
  fcmTokens = [],
  fcmDiagnostics = null,
  fcmSyncStatus = null,
  onRefreshFcmSetup,
  onSignOut,
  onRefreshSession,
  onUpdateShopModeration,
  onUpdateUserAccountStatus,
  onUpdateDistributorManagement,
  onAdminUpdateOrderStatus,
  onUpsertRetailerSubscription,
  onResolveComplaint,
  onVerifyFinanceOnServer,
  onResetPlatformData,
  onInspectOrder,
}) => {
  const { t, language, isHi } = useLanguage();
  const [tab, setTab] = useState<AdminTabId>('overview');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetInProgress, setResetInProgress] = useState(false);
  const [resetResult, setResetResult] = useState<PlatformResetSummary | null>(null);

  // Retailers filters & inspect modal
  const [shopSearch, setShopSearch] = useState('');
  const [shopFilter, setShopFilter] = useState<
    'all' | 'pending' | 'approved' | 'active' | 'rejected' | 'suspended'
  >('all');
  const [shopCategoryFilter, setShopCategoryFilter] = useState<string>('all');
  const [inspectedShop, setInspectedShop] = useState<Shop | null>(null);

  // Customers filters & detail modal
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<
    'customer' | 'all' | 'restricted'
  >('customer');
  const [inspectedCustomer, setInspectedCustomer] = useState<UserDirectoryRecord | null>(null);

  // Distributors filters & edit/B2B modals
  const [distSearch, setDistSearch] = useState('');
  const [distFilter, setDistFilter] = useState<
    'all' | 'pending' | 'approved' | 'active' | 'suspended'
  >('all');
  const [distCategoryFilter, setDistCategoryFilter] = useState<string>('all');
  const [editingDist, setEditingDist] = useState<Distributor | null>(null);
  const [editDistState, setEditDistState] = useState('');
  const [editDistDistrict, setEditDistDistrict] = useState('');
  const [editDistCity, setEditDistCity] = useState('');
  const [editDistAddress, setEditDistAddress] = useState('');
  const [editDistPin, setEditDistPin] = useState('');
  const [editDistCats, setEditDistCats] = useState<string[]>([]);
  const [editDistNote, setEditDistNote] = useState('');
  const [inspectedDist, setInspectedDist] = useState<Distributor | null>(null);

  // Orders filters & status override
  const [orderPaymentTab, setOrderPaymentTab] = useState<'all' | 'stripe' | 'cod'>('all');
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderOverrideMap, setOrderOverrideMap] = useState<Record<string, OrderStatus>>({});

  // Finance state
  const [billingMonth, setBillingMonth] = useState<string>(getCurrentBillingMonth());
  const [serverFinanceStamp, setServerFinanceStamp] = useState<string | null>(null);

  // Complaints response drafts
  const [complaintFilter, setComplaintFilter] = useState<
    'open' | 'in_review' | 'resolved' | 'all'
  >('all');
  const [complaintDrafts, setComplaintDrafts] = useState<Record<string, string>>({});

  // Admin Barcode Verification Scanner state
  const [showAdminBarcodeModal, setShowAdminBarcodeModal] = useState(false);
  const [adminScanBarcode, setAdminScanBarcode] = useState('');
  const [adminScanLoading, setAdminScanLoading] = useState(false);
  const [adminScanResult, setAdminScanResult] =
    useState<BarcodeCatalogLookupResult | null>(null);
  const [adminScanError, setAdminScanError] = useState('');
  const [adminMatchedItems, setAdminMatchedItems] = useState<
    Array<{ shopName: string; itemName: string; price: number }>
  >([]);

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setActionError(null);
    setBusyKey(key);
    try {
      await fn();
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : isHi
            ? 'प्रशासक कार्य विफल रहा।'
            : 'Admin operation failed.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  if (!isAuthorizedAdmin) {
    return (
      <div className="max-w-lg mx-auto bg-white rounded-3xl border border-amber-200 p-7 text-center space-y-4 shadow-sm">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h2 className="font-display font-bold text-lg text-slate-900">
            {t('admin.authRequiredTitle')}
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            {isHi ? (
              <>
                ओपीएम मार्ट केंद्रीय प्रशासक डैशबोर्ड केवल सत्यापित प्रशासक ईमेल{' '}
                <strong className="text-slate-900">{adminEmail}</strong> और क्लाउड प्रोजेक्ट{' '}
                <strong className="text-slate-900">{firebaseProjectId}</strong> के लिए सुरक्षित है।
              </>
            ) : (
              <>
                OPM MART Central Admin Dashboard is locked exclusively to verified admin email{' '}
                <strong className="text-slate-900">{adminEmail}</strong> on Firebase project{' '}
                <strong className="text-slate-900">{firebaseProjectId}</strong>.
              </>
            )}
          </p>
        </div>

        <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 text-left text-xs space-y-1">
          <div>
            <span className="text-slate-500">
              {isHi ? 'वर्तमान साइन-इन ईमेल:' : 'Current Signed-In Email:'}
            </span>{' '}
            <strong className="text-slate-900">
              {currentAuthEmail || (isHi ? 'साइन इन नहीं है' : 'Not signed in')}
            </strong>
          </div>
          <div>
            <span className="text-slate-500">
              {isHi ? 'ईमेल सत्यापित:' : 'Email Verified:'}
            </span>{' '}
            <strong className={currentAuthVerified ? 'text-emerald-700' : 'text-rose-700'}>
              {currentAuthVerified
                ? isHi
                  ? 'हाँ (सत्यापित)'
                  : 'Yes (Verified)'
                : isHi
                  ? 'नहीं (सत्यापन आवश्यक)'
                  : 'No (Verification Required)'}
            </strong>
          </div>
        </div>

        <div className="flex flex-wrap justify-center gap-2">
          {onRefreshSession && (
            <button
              type="button"
              onClick={() => void onRefreshSession()}
              className="px-4 py-2 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isHi ? 'सत्यापन रीफ़्रेश करें' : 'Refresh Verification'}</span>
            </button>
          )}
          {onSignOut && (
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
            >
              {isHi ? 'साइन आउट करें व प्रशासक के रूप में साइन इन करें' : 'Sign Out & Sign In as Admin'}
            </button>
          )}
        </div>
      </div>
    );
  }

  // Computed real-time metrics across the entire OPM MART ecosystem
  const customers = useMemo(() => users.filter((u) => u.role === 'customer'), [users]);
  const retailersUsers = useMemo(() => users.filter((u) => u.role === 'retailer'), [users]);
  const activeUsers = useMemo(
    () => users.filter((u) => u.accountStatus !== 'blocked' && u.accountStatus !== 'deactivated'),
    [users]
  );
  const blockedUsersCount = users.length - activeUsers.length;

  const pendingShops = useMemo(
    () =>
      shops.filter(
        (s) => !s.verified && s.kycStatus !== 'verified' && s.kycStatus !== 'rejected'
      ),
    [shops]
  );
  const approvedShops = useMemo(
    () =>
      shops.filter(
        (s) => (s.verified === true || s.kycStatus === 'verified') && s.kycStatus !== 'rejected'
      ),
    [shops]
  );
  const verifiedActiveShops = useMemo(
    () =>
      shops.filter(
        (s) =>
          (s.verified === true || s.kycStatus === 'verified') &&
          s.kycStatus !== 'rejected' &&
          s.inStock !== false &&
          s.accountStatus !== 'suspended' &&
          s.accountStatus !== 'deactivated'
      ),
    [shops]
  );
  const pendingDistributors = useMemo(
    () =>
      distributors.filter(
        (d) => !d.verified && d.kycStatus !== 'verified' && d.kycStatus !== 'rejected'
      ),
    [distributors]
  );
  const approvedDistributors = useMemo(
    () =>
      distributors.filter(
        (d) => (d.verified === true || d.kycStatus === 'verified') && d.kycStatus !== 'rejected'
      ),
    [distributors]
  );
  const activeDistributors = useMemo(
    () =>
      approvedDistributors.filter(
        (d) =>
          d.active !== false &&
          d.accountStatus !== 'suspended' &&
          d.accountStatus !== 'deactivated'
      ),
    [approvedDistributors]
  );
  const openComplaints = useMemo(
    () => complaints.filter((c) => c.status !== 'resolved'),
    [complaints]
  );

  const monthSubscriptions = useMemo(
    () => subscriptions.filter((s) => s.billingMonth === billingMonth),
    [subscriptions, billingMonth]
  );
  const subscriptionByShopId = useMemo(() => {
    const map = new Map<string, RetailerSubscription>();
    for (const sub of monthSubscriptions) {
      map.set(sub.shopId, sub);
    }
    return map;
  }, [monthSubscriptions]);

  const finance = useMemo(
    () => computeFinancialSummaryReport(orders, monthSubscriptions),
    [orders, monthSubscriptions]
  );

  const totalMaterialsCount = useMemo(() => {
    if (materials.length > 0) return materials.length;
    return shops.reduce((sum, s) => sum + (s.materials?.length || 0), 0);
  }, [materials, shops]);
  const totalWholesaleProductsCount = distributorProducts.length;
  const totalProductsCount = totalMaterialsCount + totalWholesaleProductsCount;

  const usersByUid = useMemo(() => {
    const map = new Map<string, UserDirectoryRecord>();
    users.forEach((u) => map.set(u.uid, u));
    return map;
  }, [users]);

  const materialsByShopId = useMemo(() => {
    const map = new Map<string, MaterialItem[]>();
    for (const m of materials) {
      const list = map.get(m.shopId) || [];
      list.push(m);
      map.set(m.shopId, list);
    }
    for (const s of shops) {
      if (!map.has(s.id) && s.materials?.length) {
        map.set(s.id, s.materials);
      }
    }
    return map;
  }, [materials, shops]);

  const topDistricts = useMemo(() => {
    const counts = new Map<string, { retailers: number; distributors: number }>();
    for (const s of shops) {
      const distName = (s.district || s.city || 'Unknown').trim();
      const rec = counts.get(distName) || { retailers: 0, distributors: 0 };
      rec.retailers += 1;
      counts.set(distName, rec);
    }
    for (const d of distributors) {
      const distName = (d.district || d.city || 'Unknown').trim();
      const rec = counts.get(distName) || { retailers: 0, distributors: 0 };
      rec.distributors += 1;
      counts.set(distName, rec);
    }
    return Array.from(counts.entries())
      .map(([district, val]) => ({
        district,
        total: val.retailers + val.distributors,
        ...val,
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);
  }, [shops, distributors]);

  // Filtered views
  const filteredShops = useMemo(() => {
    const q = shopSearch.trim().toLowerCase();
    return [...shops]
      .filter((s) => {
        const isApproved =
          (s.verified === true || s.kycStatus === 'verified') && s.kycStatus !== 'rejected';
        const isSuspended =
          s.accountStatus === 'suspended' || s.accountStatus === 'deactivated';
        if (shopFilter === 'pending') return !isApproved && s.kycStatus !== 'rejected';
        if (shopFilter === 'approved') return isApproved;
        if (shopFilter === 'active') return isApproved && s.inStock !== false && !isSuspended;
        if (shopFilter === 'rejected') return s.kycStatus === 'rejected';
        if (shopFilter === 'suspended') return isSuspended;
        return true;
      })
      .filter((s) => {
        if (shopCategoryFilter === 'all') return true;
        return resolveCategoryIdFromShopType(s.shopType) === shopCategoryFilter;
      })
      .filter((s) => {
        if (!q) return true;
        const catDef = findCategoryDefinition(s.shopType);
        const keywordHit = catDef
          ? catDef.keywords.some((kw) => kw.toLowerCase().includes(q)) ||
            catDef.nameEn.toLowerCase().includes(q)
          : false;
        return (
          keywordHit ||
          s.name.toLowerCase().includes(q) ||
          s.ownerName.toLowerCase().includes(q) ||
          s.gstNumber.toLowerCase().includes(q) ||
          s.address.toLowerCase().includes(q) ||
          s.city.toLowerCase().includes(q) ||
          (s.district || '').toLowerCase().includes(q) ||
          normalizeDistrictName(s.district || s.city).includes(q) ||
          s.state.toLowerCase().includes(q) ||
          s.pincode.toLowerCase().includes(q) ||
          s.contact.toLowerCase().includes(q) ||
          (s.shopType || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const rank = (s: Shop) =>
          !s.verified && s.kycStatus !== 'verified' && s.kycStatus !== 'rejected'
            ? 0
            : s.accountStatus === 'suspended'
              ? 1
              : s.verified || s.kycStatus === 'verified'
                ? 2
                : 3;
        return rank(a) - rank(b);
      });
  }, [shops, shopFilter, shopCategoryFilter, shopSearch]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users
      .filter((u) => {
        if (userRoleFilter === 'customer') return u.role === 'customer';
        if (userRoleFilter === 'restricted')
          return u.accountStatus === 'blocked' || u.accountStatus === 'deactivated';
        return true;
      })
      .filter((u) => {
        if (!q) return true;
        return (
          u.fullName.toLowerCase().includes(q) ||
          u.mobile.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.city.toLowerCase().includes(q) ||
          (u.district || '').toLowerCase().includes(q) ||
          u.pincode.toLowerCase().includes(q)
        );
      });
  }, [users, userRoleFilter, userSearch]);

  const filteredDistributors = useMemo(() => {
    const q = distSearch.trim().toLowerCase();
    return [...distributors]
      .filter((d) => {
        const isApproved =
          (d.verified === true || d.kycStatus === 'verified') && d.kycStatus !== 'rejected';
        const isSuspended =
          d.accountStatus === 'suspended' ||
          d.accountStatus === 'deactivated' ||
          d.active === false;
        if (distFilter === 'pending') return !isApproved && d.kycStatus !== 'rejected';
        if (distFilter === 'approved') return isApproved;
        if (distFilter === 'active') return isApproved && !isSuspended;
        if (distFilter === 'suspended') return isSuspended || d.kycStatus === 'rejected';
        return true;
      })
      .filter((d) => {
        if (distCategoryFilter === 'all') return true;
        return normalizeCategoryIds(d.categories).includes(distCategoryFilter);
      })
      .filter((d) => {
        if (!q) return true;
        const distCats = normalizeCategoryIds(d.categories);
        const keywordHit = distCats.some((cid) => {
          const def = SHOP_CATEGORIES.find((c) => c.id === cid);
          return (
            def?.nameEn.toLowerCase().includes(q) ||
            def?.keywords.some((kw) => kw.toLowerCase().includes(q))
          );
        });
        return (
          keywordHit ||
          d.companyName.toLowerCase().includes(q) ||
          d.fullName.toLowerCase().includes(q) ||
          d.district.toLowerCase().includes(q) ||
          normalizeDistrictName(d.district || d.city).includes(q) ||
          d.city.toLowerCase().includes(q) ||
          d.state.toLowerCase().includes(q) ||
          d.officeAddress.toLowerCase().includes(q) ||
          d.pincode.toLowerCase().includes(q) ||
          d.mobile.toLowerCase().includes(q) ||
          (d.email || '').toLowerCase().includes(q) ||
          (d.gstNumber || '').toLowerCase().includes(q) ||
          (d.categoryLabels || []).some((lbl) => lbl.toLowerCase().includes(q)) ||
          (d.categories || []).some((cat) => cat.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        const rank = (d: Distributor) =>
          !d.verified && d.kycStatus !== 'verified' && d.kycStatus !== 'rejected'
            ? 0
            : d.accountStatus === 'suspended' || d.active === false
              ? 1
              : d.verified || d.kycStatus === 'verified'
                ? 2
                : 3;
        return rank(a) - rank(b);
      });
  }, [distributors, distFilter, distCategoryFilter, distSearch]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders
      .filter((o) => {
        if (orderPaymentTab === 'stripe') return o.paymentMethod === 'stripe';
        if (orderPaymentTab === 'cod') return o.paymentMethod === 'cod';
        return true;
      })
      .filter((o) => {
        if (orderStatusFilter === 'all') return true;
        return o.status === orderStatusFilter;
      })
      .filter((o) => {
        if (!q) return true;
        return (
          o.id.toLowerCase().includes(q) ||
          o.shopName.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.projectName.toLowerCase().includes(q) ||
          (o.customerPhone || '').toLowerCase().includes(q)
        );
      });
  }, [orders, orderPaymentTab, orderStatusFilter, orderSearch]);

  const filteredComplaints = useMemo(() => {
    if (complaintFilter === 'all') return complaints;
    return complaints.filter((c) => c.status === complaintFilter);
  }, [complaints, complaintFilter]);

  const synthesizedAlerts = useMemo(() => {
    const alerts: Array<{
      id: string;
      kind: 'retailer' | 'distributor' | 'order' | 'payment' | 'complaint';
      title: string;
      subtitle: string;
      targetTab: AdminTabId;
      urgent: boolean;
    }> = [];

    for (const s of pendingShops) {
      alerts.push({
        id: `al-shop-${s.id}`,
        kind: 'retailer',
        title: isHi ? `नया दुकानदार केवाईसी लंबित: ${s.name}` : `New Retailer Pending KYC: ${s.name}`,
        subtitle: `${s.ownerName} · ${s.city}, ${s.state} (${s.pincode}) · ${t('bill.gstinLabel')}: ${s.gstNumber}`,
        targetTab: 'shops',
        urgent: true,
      });
    }
    for (const d of pendingDistributors) {
      const catNames = (d.categories || [])
        .map((cid) => {
          const catObj = SHOP_CATEGORIES.find((c) => c.id === cid);
          return catObj ? getLocalizedCategoryLabel(catObj, language).primary : cid;
        })
        .join(', ');
      alerts.push({
        id: `al-dist-${d.id}`,
        kind: 'distributor',
        title: isHi
          ? `नया वितरक स्वीकृति लंबित: ${d.companyName}`
          : `New Distributor Pending Approval: ${d.companyName}`,
        subtitle: `${d.fullName} · ${d.district}, ${d.state} · ${
          isHi ? 'श्रेणियाँ:' : 'Categories:'
        } ${catNames || (d.categoryLabels || d.categories).join(', ')}`,
        targetTab: 'distributors',
        urgent: true,
      });
    }
    for (const c of openComplaints) {
      alerts.push({
        id: `al-cmp-${c.id}`,
        kind: 'complaint',
        title: isHi
          ? `शिकायत (${translateRoleLabel(c.userRole, language)}): ${c.subject}`
          : `Complaint (${translateRoleLabel(c.userRole, language)}): ${c.subject}`,
        subtitle: `${c.userName}${
          c.orderId ? ` · ${isHi ? 'ऑर्डर' : 'Order'} ${c.orderId}` : ''
        } · ${c.createdAtLabel || ''}`,
        targetTab: 'alerts',
        urgent: true,
      });
    }
    for (const o of orders.slice(0, 12)) {
      alerts.push({
        id: `al-ord-${o.id}`,
        kind: o.paymentStatus === 'paid' ? 'payment' : 'order',
        title:
          o.paymentStatus === 'paid'
            ? isHi
              ? `ऑनलाइन भुगतान सत्यापित · ${o.id} (₹${o.totalAmount.toLocaleString('en-IN')})`
              : `Online Payment Confirmed · ${o.id} (₹${o.totalAmount.toLocaleString('en-IN')})`
            : isHi
              ? `ऑर्डर ${o.id} · ${translateOrderStatus(o.status, language)} (₹${o.totalAmount.toLocaleString('en-IN')})`
              : `Order ${o.id} · ${translateOrderStatus(o.status, language)} (₹${o.totalAmount.toLocaleString('en-IN')})`,
        subtitle: `${o.customerName} → ${o.shopName} · ${
          o.paymentMethod === 'stripe'
            ? isHi
              ? 'ऑनलाइन (1% कमीशन)'
              : 'Online (1% Comm.)'
            : isHi
              ? 'डिलीवरी पर नकद (0% कमीशन)'
              : 'COD (0% Comm.)'
        } · ${o.createdAt}`,
        targetTab: 'orders',
        urgent: o.status === 'Pending Acceptance',
      });
    }
    for (const n of notifications.slice(0, 8)) {
      alerts.push({
        id: `al-notif-${n.id}`,
        kind: 'order',
        title: n.title,
        subtitle: n.body,
        targetTab: 'alerts',
        urgent: !n.read,
      });
    }
    return alerts;
  }, [pendingShops, pendingDistributors, openComplaints, orders, notifications, isHi, language, t]);

  const openEditDistributorModal = (dist: Distributor) => {
    setEditingDist(dist);
    setEditDistState(dist.state);
    setEditDistDistrict(dist.district);
    setEditDistCity(dist.city || '');
    setEditDistAddress(dist.officeAddress);
    setEditDistPin(dist.pincode);
    setEditDistCats(dist.categories);
    setEditDistNote(dist.adminNote || '');
  };

  const handleDownloadCsv = () => {
    const header = [
      'OrderID',
      'ShopName',
      'CustomerName',
      'OrderStatus',
      'PaymentMethod',
      'PaymentStatus',
      'Subtotal',
      'GST',
      'DeliveryCharge',
      'TotalAmount',
      'CommissionRate',
      'PlatformCommission',
      'NetRetailerPayout',
    ];
    const rows = orders.map((o) => {
      const calc = calculateOrderCommission(o);
      return [
        o.id,
        `"${o.shopName.replace(/"/g, '""')}"`,
        `"${o.customerName.replace(/"/g, '""')}"`,
        o.status,
        o.paymentMethod.toUpperCase(),
        o.paymentStatus,
        o.subtotal,
        o.gstAmount,
        o.deliveryCharge,
        o.totalAmount,
        `${calc.commissionRate * 100}%`,
        calc.commissionAmount,
        calc.netRetailerPayout,
      ].join(',');
    });
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `opg-mart-financial-report-${billingMonth}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Unified Firebase Connection Status & Live Sync Header */}
      <div className="bg-slate-900 text-white rounded-3xl p-4 sm:p-5 shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              {t('admin.liveSync')}
            </span>
            <span className="text-xs font-mono-num text-slate-300">
              {isHi ? 'प्रोजेक्ट:' : 'Project:'} <strong>{firebaseProjectId}</strong>
            </span>
            <span className="text-xs font-mono-num text-slate-400 truncate max-w-[260px]">
              {isHi ? 'डेटाबेस:' : 'DB:'} {firestoreDatabaseId}
            </span>
          </div>
          <h2 className="font-display font-extrabold text-lg sm:text-xl">
            {isHi ? 'ओपीएम मार्ट केंद्रीय नियंत्रण कक्ष' : 'OPM MART Central Command Console'}
          </h2>
          <p className="text-xs text-slate-300">
            {isHi ? 'प्रशासक:' : 'Admin:'} <strong className="text-white">{adminEmail}</strong> ·{' '}
            {serverVerified === true
              ? isHi
                ? 'सर्वर टोकन व भूमिका सत्यापित'
                : 'Server Token & Role Verified'
              : serverVerified === false
                ? isHi
                  ? 'सर्वर प्रशासक जाँच लंबित'
                  : 'Server Admin Check Pending'
                : isHi
                  ? 'रीयल-टाइम क्लाउड व सर्वर सुरक्षा सक्रिय'
                  : 'Real-time Firestore + Server RBAC Active'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('api-health')}
            className="px-3 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/30 text-emerald-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Activity className="w-4 h-4 text-emerald-300" />
            <span>{isHi ? 'API स्वास्थ्य' : 'API Health'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('alerts')}
            className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Bell className="w-4 h-4 text-amber-300" />
            <span>
              {isHi ? 'चेतावनियाँ' : 'Alerts'} (
              {pendingShops.length + pendingDistributors.length + openComplaints.length})
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab('finance')}
            className="px-3 py-2 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer tabular-nums"
          >
            <Wallet className="w-4 h-4" />
            <span>
              {isHi ? 'आय:' : 'Earnings:'} ₹{finance.totalPlatformEarnings.toLocaleString('en-IN')}
            </span>
          </button>
        </div>
      </div>

      {/* Sync or Action Error Banner */}
      {(syncErrors.length > 0 || actionError) && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-800 space-y-1">
          <div className="font-bold flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{isHi ? 'डेटाबेस / संचालन चेतावनी' : 'Firestore / Operation Warning'}</span>
          </div>
          {actionError && <p>{actionError}</p>}
          {syncErrors.map((err, i) => (
            <p key={i} className="text-[11px] font-mono-num">
              {err}
            </p>
          ))}
        </div>
      )}

      {/* Pending Action Bar */}
      {(pendingShops.length > 0 || pendingDistributors.length > 0 || openComplaints.length > 0) && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold text-amber-950 flex flex-wrap items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              {isHi ? 'लंबित कार्य:' : 'Pending Actions:'}{' '}
              <strong>
                {pendingShops.length} {isHi ? 'दुकानदार' : 'Retailers'}
              </strong>{' '}
              ·{' '}
              <strong>
                {pendingDistributors.length} {isHi ? 'वितरक' : 'Distributors'}
              </strong>{' '}
              ·{' '}
              <strong>
                {openComplaints.length} {isHi ? 'खुली शिकायतें' : 'Open Complaints'}
              </strong>
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {pendingShops.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setShopFilter('pending');
                  setTab('shops');
                }}
                className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-bold cursor-pointer"
              >
                {isHi
                  ? `दुकानें देखें (${pendingShops.length})`
                  : `Review Retailers (${pendingShops.length})`}
              </button>
            )}
            {pendingDistributors.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setDistFilter('pending');
                  setTab('distributors');
                }}
                className="px-2.5 py-1 rounded-lg bg-[#1565C0] hover:bg-[#0D47A1] text-white text-[11px] font-bold cursor-pointer"
              >
                {isHi
                  ? `वितरक देखें (${pendingDistributors.length})`
                  : `Review Distributors (${pendingDistributors.length})`}
              </button>
            )}
            {openComplaints.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setComplaintFilter('open');
                  setTab('alerts');
                }}
                className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
              >
                {isHi
                  ? `शिकायतें देखें (${openComplaints.length})`
                  : `Handle Complaints (${openComplaints.length})`}
              </button>
            )}
          </div>
        </div>
      )}

      {/* 7-Tab Navigation Bar */}
      <div className="flex flex-wrap gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200 shadow-xs">
        {(
          [
            {
              id: 'overview',
              label: isHi ? 'अवलोकन व विश्लेषण' : 'Overview & Analytics',
              icon: BarChart3,
            },
            {
              id: 'shops',
              label: isHi ? `दुकानदार (${shops.length})` : `Retailers (${shops.length})`,
              icon: Store,
            },
            {
              id: 'customers',
              label: isHi
                ? `ग्राहक (${customers.length}/${users.length})`
                : `Customers (${customers.length}/${users.length})`,
              icon: Users,
            },
            {
              id: 'distributors',
              label: t('admin.tabDistributors', { count: distributors.length }),
              icon: Building2,
            },
            {
              id: 'orders',
              label: t('admin.tabOrders', { count: orders.length }),
              icon: ShoppingBag,
            },
            {
              id: 'finance',
              label: isHi ? 'वित्त व ₹199 योजना' : 'Finance & ₹199 Plan',
              icon: IndianRupee,
            },
            {
              id: 'alerts',
              label: isHi
                ? `चेतावनियाँ व सुरक्षा (${openComplaints.length})`
                : `Alerts & Security (${openComplaints.length})`,
              icon: ShieldCheck,
            },
            {
              id: 'api-health',
              label: isHi ? 'API स्वास्थ्य' : 'API Health',
              icon: Activity,
            },
          ] as const
        ).map((tb) => {
          const Icon = tb.icon;
          return (
            <button
              key={tb.id}
              type="button"
              onClick={() => setTab(tb.id)}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                tab === tb.id
                  ? 'bg-[#1565C0] text-white shadow-xs'
                  : 'text-slate-600 hover:bg-[#EAF3FF]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tb.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW & LIVE ANALYTICS */}
      {tab === 'overview' && (
        <div className="space-y-5">
          {onResetPlatformData && (
            <div className="bg-white rounded-2xl border border-[#CFE2FF] p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
              <div className="text-xs text-[#172B4D]">
                <span className="font-bold">
                  {isHi ? 'डेटाबेस स्थिति:' : 'Database Status:'}
                </span>{' '}
                {shops.length === 0 &&
                distributors.length === 0 &&
                orders.length === 0 &&
                totalProductsCount === 0 &&
                customers.length === 0 ? (
                  <span className="font-semibold text-emerald-700">
                    {isHi
                      ? 'स्वच्छ शून्य स्थिति — सभी बाज़ार आंकड़े 0 हैं।'
                      : 'Clean Zero State — all marketplace counters are 0.'}
                  </span>
                ) : (
                  <span className="text-slate-600">
                    {isHi
                      ? `लाइव रिकॉर्ड मौजूद हैं (${shops.length} दुकानें, ${distributors.length} वितरक, ${orders.length} ऑर्डर)।`
                      : `Live records present (${shops.length} shops, ${distributors.length} distributors, ${orders.length} orders).`}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAdminBarcodeModal(true)}
                  className="px-3 py-1.5 rounded-xl bg-[#EAF3FF] hover:bg-[#DCEBFF] border border-[#CFE2FF] text-[#1565C0] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Barcode className="w-3.5 h-3.5" />
                  <span>{isHi ? 'बारकोड स्कैनर व जाँच' : 'Barcode Scanner & Verify'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResetConfirmText('');
                    setShowResetModal(true);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isHi ? 'नया प्लेटफ़ॉर्म रीसेट' : 'Fresh Platform Reset'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Primary 10-Metric KPI Grid */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="bg-white rounded-2xl border border-[#CFE2FF] p-4 shadow-xs">
              <div className="flex items-center justify-between text-[11px] text-slate-500 font-bold">
                <span>{isHi ? 'कुल ग्राहक' : 'Total Customers'}</span>
                <Users className="w-4 h-4 text-[#1565C0]" />
              </div>
              <div className="font-display font-extrabold text-2xl text-slate-900 mt-1 tabular-nums">
                {customers.length}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {isHi
                  ? `सक्रिय: ${activeUsers.length} · अवरुद्ध: ${blockedUsersCount}`
                  : `Active Users: ${activeUsers.length} · Blocked: ${blockedUsersCount}`}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <div className="flex items-center justify-between text-[11px] text-slate-500 font-bold">
                <span>{isHi ? 'कुल दुकानदार' : 'Total Retailers'}</span>
                <Store className="w-4 h-4 text-blue-600" />
              </div>
              <div className="font-display font-extrabold text-2xl text-slate-900 mt-1 tabular-nums">
                {shops.length}
              </div>
              <div className="text-[11px] text-emerald-700 font-semibold mt-0.5 tabular-nums">
                {isHi
                  ? `लाइव: ${verifiedActiveShops.length} · उपयोगकर्ता: ${retailersUsers.length}`
                  : `Live: ${verifiedActiveShops.length} · Users: ${retailersUsers.length}`}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#CFE2FF] p-4 shadow-xs">
              <div className="flex items-center justify-between text-[11px] text-slate-500 font-bold">
                <span>{isHi ? 'कुल वितरक' : 'Total Distributors'}</span>
                <Building2 className="w-4 h-4 text-[#1565C0]" />
              </div>
              <div className="font-display font-extrabold text-2xl text-slate-900 mt-1 tabular-nums">
                {distributors.length}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {isHi
                  ? `थोक ऑर्डर: ${wholesaleOrders.length}`
                  : `B2B Orders: ${wholesaleOrders.length}`}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#CFE2FF] p-4 shadow-xs">
              <div className="flex items-center justify-between text-[11px] text-slate-500 font-bold">
                <span>{isHi ? 'लंबित स्वीकृतियाँ' : 'Pending Approvals'}</span>
                <FileCheck2 className="w-4 h-4 text-amber-600" />
              </div>
              <div className="font-display font-extrabold text-2xl text-amber-700 mt-1 tabular-nums">
                {pendingShops.length + pendingDistributors.length}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {isHi
                  ? `${pendingShops.length} दुकानें · ${pendingDistributors.length} वितरक`
                  : `${pendingShops.length} Shops · ${pendingDistributors.length} Dist`}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#CFE2FF] p-4 shadow-xs">
              <div className="flex items-center justify-between text-[11px] text-slate-500 font-bold">
                <span>{isHi ? 'कुल उत्पाद' : 'Total Products'}</span>
                <Package className="w-4 h-4 text-[#1976D2]" />
              </div>
              <div className="font-display font-extrabold text-2xl text-slate-900 mt-1 tabular-nums">
                {totalProductsCount}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {isHi
                  ? `ख़ुदरा: ${totalMaterialsCount} · थोक: ${totalWholesaleProductsCount}`
                  : `Retail: ${totalMaterialsCount} · B2B: ${totalWholesaleProductsCount}`}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#CFE2FF] p-4 shadow-xs">
              <div className="flex items-center justify-between text-[11px] text-slate-500 font-bold">
                <span>{t('admin.kpiOrders')}</span>
                <ShoppingBag className="w-4 h-4 text-[#1565C0]" />
              </div>
              <div className="font-display font-extrabold text-2xl text-slate-900 mt-1 tabular-nums">
                {orders.length}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {isHi
                  ? `पूर्ण: ${finance.completedOrdersCount} · रद्द/अस्वीकृत: ${finance.cancelledOrRejectedCount}`
                  : `Done: ${finance.completedOrdersCount} · Cancel/Rej: ${finance.cancelledOrRejectedCount}`}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#CFE2FF] p-4 shadow-xs">
              <div className="flex items-center justify-between text-[11px] text-slate-500 font-bold">
                <span>{isHi ? 'कुल बिक्री' : 'Total Sales (GMV)'}</span>
                <IndianRupee className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="font-display font-extrabold text-2xl text-emerald-700 mt-1 tabular-nums">
                ₹{finance.grossMerchandiseValue.toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {t('admin.gstCollected', {
                  amount: finance.totalGstCollected.toLocaleString('en-IN'),
                })}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#CFE2FF] p-4 shadow-xs">
              <div className="flex items-center justify-between text-[11px] text-slate-500 font-bold">
                <span>{isHi ? 'ऑनलाइन कमीशन (1%)' : 'Online Comm. (1%)'}</span>
                <CheckCircle2 className="w-4 h-4 text-[#1565C0]" />
              </div>
              <div className="font-display font-extrabold text-2xl text-[#1565C0] mt-1 tabular-nums">
                ₹{finance.onlineCommissionEarned.toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {isHi
                  ? `नकद शुल्क: ₹0 (${finance.codOrdersCount} पर 0%)`
                  : `COD Fee: ₹0 (0% on ${finance.codOrdersCount})`}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#CFE2FF] p-4 shadow-xs">
              <div className="flex items-center justify-between text-[11px] text-slate-500 font-bold">
                <span>{isHi ? 'सदस्यता (₹199)' : 'Subscriptions (₹199)'}</span>
                <Wallet className="w-4 h-4 text-[#1565C0]" />
              </div>
              <div className="font-display font-extrabold text-2xl text-[#1565C0] mt-1 tabular-nums">
                ₹{finance.subscriptionRevenueCollected.toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {isHi
                  ? `भुगतान: ${finance.activeSubscriptionsCount} · ${billingMonth}`
                  : `Paid: ${finance.activeSubscriptionsCount} · ${billingMonth}`}
              </div>
            </div>

            <div className="bg-gradient-to-br from-[#0D47A1] via-[#1565C0] to-[#1E88E5] text-white rounded-2xl p-4 shadow-sm">
              <div className="flex items-center justify-between text-[11px] text-blue-100 font-bold">
                <span>{t('admin.kpiEarnings')}</span>
                <Activity className="w-4 h-4 text-blue-100" />
              </div>
              <div className="font-display font-extrabold text-2xl mt-1 tabular-nums">
                ₹{finance.totalPlatformEarnings.toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] text-blue-100 mt-0.5">
                {isHi ? '1% ऑनलाइन + ₹199 योजनाएँ' : '1% Online + ₹199 Plans'}
              </div>
            </div>
          </div>

          {/* Real-Time Analytics Split */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Payment & Order Analytics */}
            <div className="bg-white rounded-3xl border border-[#CFE2FF] p-5 space-y-3 shadow-xs">
              <h3 className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#1565C0]" />
                <span>{isHi ? 'ऑर्डर व भुगतान विभाजन' : 'Order & Payment Split'}</span>
              </h3>
              <div className="space-y-2.5 text-xs">
                <div>
                  <div className="flex justify-between font-semibold mb-1">
                    <span>
                      {isHi
                        ? 'ऑनलाइन भुगतान (1% कमीशन)'
                        : 'Online Paid (Stripe · 1% Comm)'}
                    </span>
                    <span className="tabular-nums">
                      {finance.onlinePaidOrdersCount} / {finance.onlineOrdersCount} (₹
                      {finance.onlinePaidGrossAmount.toLocaleString('en-IN')})
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-blue-600 rounded-full"
                      style={{
                        width: `${
                          orders.length > 0
                            ? Math.round((finance.onlineOrdersCount / orders.length) * 100)
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between font-semibold mb-1">
                    <span>
                      {isHi
                        ? 'डिलीवरी पर नकद (0% कमीशन)'
                        : 'Cash on Delivery (COD · 0% Comm)'}
                    </span>
                    <span className="tabular-nums">
                      {finance.codOrdersCount} {isHi ? 'ऑर्डर' : 'orders'} (₹
                      {finance.codGrossAmount.toLocaleString('en-IN')})
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-amber-500 rounded-full"
                      style={{
                        width: `${
                          orders.length > 0
                            ? Math.round((finance.codOrdersCount / orders.length) * 100)
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between font-semibold mb-1">
                    <span>{isHi ? 'डिलीवरी पूर्ण दर' : 'Delivered Rate'}</span>
                    <span className="tabular-nums">
                      {orders.length > 0
                        ? Math.round((finance.completedOrdersCount / orders.length) * 100)
                        : 0}
                      % ({finance.completedOrdersCount} {isHi ? 'डिलीवर' : 'delivered'})
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 rounded-full"
                      style={{
                        width: `${
                          orders.length > 0
                            ? Math.round((finance.completedOrdersCount / orders.length) * 100)
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* District Coverage */}
            <div className="bg-white rounded-3xl border border-[#CFE2FF] p-5 space-y-3 shadow-xs">
              <h3 className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#1565C0]" />
                <span>{isHi ? 'शीर्ष सक्रिय ज़िले' : 'Top Active Districts'}</span>
              </h3>
              {topDistricts.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">
                  {isHi ? 'अभी कोई ज़िला नेटवर्क डेटा नहीं है।' : 'No district network data yet.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {topDistricts.map((row) => (
                    <div
                      key={row.district}
                      className="flex items-center justify-between text-xs bg-[#F7FAFF] rounded-xl px-3 py-2"
                    >
                      <span className="font-bold text-slate-800 truncate">{row.district}</span>
                      <span className="text-[11px] font-semibold text-slate-600 tabular-nums shrink-0">
                        {isHi
                          ? `${row.retailers} दुकानें · ${row.distributors} वितरक`
                          : `${row.retailers} Shops · ${row.distributors} Dist`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Live Activity Stream */}
            <div className="bg-white rounded-3xl border border-[#CFE2FF] p-5 space-y-3 shadow-xs">
              <h3 className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#1565C0]" />
                <span>{isHi ? 'लाइव प्लेटफ़ॉर्म गतिविधि' : 'Live Platform Feed'}</span>
              </h3>
              {synthesizedAlerts.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">
                  {isHi ? 'अभी कोई लाइव गतिविधि दर्ज नहीं है।' : 'No live events recorded yet.'}
                </p>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {synthesizedAlerts.slice(0, 6).map((al) => (
                    <button
                      key={al.id}
                      type="button"
                      onClick={() => setTab(al.targetTab)}
                      className="w-full text-left p-2.5 rounded-xl bg-slate-50 hover:bg-[#EAF3FF] border border-slate-100 transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-bold text-slate-900 truncate">{al.title}</div>
                      <div className="text-[11px] text-slate-500 truncate">{al.subtitle}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: RETAILER MANAGEMENT */}
      {tab === 'shops' && (
        <section className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                {isHi
                  ? 'दुकानदार केवाईसी, दृश्यता व नियंत्रण'
                  : 'Retailer KYC, Visibility & Shop Controls'}
              </h2>
              <p className="text-xs text-slate-500">
                {isHi
                  ? 'केवल केवाईसी-सत्यापित, स्टॉक-सहित व सक्रिय (गैर-निलंबित) दुकानदार ही ग्राहक की 15 किमी खोज में दिखाई देते हैं।'
                  : 'Only KYC-verified, in-stock, and active (non-suspended) retailers appear in Customer 15 KM discovery.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: isHi ? `सभी (${shops.length})` : `All (${shops.length})` },
                  {
                    id: 'pending',
                    label: isHi ? `लंबित (${pendingShops.length})` : `Pending (${pendingShops.length})`,
                  },
                  {
                    id: 'approved',
                    label: isHi ? `स्वीकृत (${approvedShops.length})` : `Approved (${approvedShops.length})`,
                  },
                  {
                    id: 'active',
                    label: isHi
                      ? `सक्रिय लाइव (${verifiedActiveShops.length})`
                      : `Active Live (${verifiedActiveShops.length})`,
                  },
                  { id: 'rejected', label: t('admin.kycRejected') },
                  { id: 'suspended', label: t('status.suspended') },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setShopFilter(f.id)}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer ${
                    shopFilter === f.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="relative sm:col-span-2">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={
                  isHi
                    ? 'दुकान, मालिक, क्षेत्र, शहर, ज़िला, पिन कोड, मोबाइल या श्रेणी से खोजें...'
                    : 'Search Shop, Owner, Area, City, District, PIN, Mobile or Category...'
                }
                value={shopSearch}
                onChange={(e) => setShopSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold outline-none focus:border-[#1565C0]"
              />
            </div>
            <select
              value={shopCategoryFilter}
              onChange={(e) => setShopCategoryFilter(e.target.value)}
              aria-label={isHi ? 'श्रेणी के अनुसार दुकानदार फ़िल्टर करें' : 'Filter Retailers by Category'}
              className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 outline-none focus:border-[#1565C0]"
            >
              <option value="all">{t('cityDisc.allCategories')}</option>
              {SHOP_CATEGORIES.map((c) => {
                const { primary } = getLocalizedCategoryLabel(c, language);
                return (
                  <option key={c.id} value={c.id}>
                    {c.emoji} {primary}
                  </option>
                );
              })}
            </select>
          </div>

          {filteredShops.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              {isHi
                ? 'इस फ़िल्टर से कोई दुकानदार नहीं मिला।'
                : 'No retailer shops match this filter.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredShops.map((shop) => {
                const prodCount = (materialsByShopId.get(shop.id) || []).length;
                const sub = subscriptionByShopId.get(shop.id);
                const isApproved =
                  (shop.verified === true || shop.kycStatus === 'verified') &&
                  shop.kycStatus !== 'rejected';
                const isSuspended =
                  shop.accountStatus === 'suspended' || shop.accountStatus === 'deactivated';
                const isActiveLive = isApproved && shop.inStock !== false && !isSuspended;
                const catDef = findCategoryDefinition(shop.shopType);
                const shopTypeDisplay = catDef
                  ? getLocalizedCategoryLabel(catDef, language).primary
                  : shop.shopType;

                return (
                  <div
                    key={shop.id}
                    className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-display font-bold text-sm text-slate-900">
                          {shop.name}
                        </span>
                        {isApproved && !isSuspended && (
                          <BadgeCheck className="w-4 h-4 text-blue-600 shrink-0" />
                        )}
                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md ${
                            isSuspended
                              ? 'bg-rose-100 text-rose-700'
                              : isActiveLive
                                ? 'bg-emerald-100 text-emerald-700'
                                : isApproved
                                  ? 'bg-blue-100 text-blue-800'
                                  : shop.kycStatus === 'rejected'
                                    ? 'bg-rose-100 text-rose-700'
                                    : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {isSuspended
                            ? translateAccountStatus(shop.accountStatus, language)
                            : isActiveLive
                              ? isHi
                                ? 'सक्रिय · लाइव 15 किमी'
                                : 'ACTIVE · LIVE 15KM'
                              : isApproved
                                ? isHi
                                  ? 'स्वीकृत (रुका हुआ)'
                                  : 'APPROVED (PAUSED)'
                                : translateKycStatus(shop.kycStatus, language)}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#EAF3FF] text-[#1565C0] tabular-nums">
                          {prodCount} {t('shopDetails.productsStat')}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-md tabular-nums ${
                            sub?.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {isHi ? '₹199 योजना:' : '₹199 Plan:'}{' '}
                          {sub?.status === 'active' ? t('payStatus.paid') : t('subStatus.due')}
                        </span>
                      </div>

                      <div className="text-xs text-slate-600">
                        {t('shopDetails.ownerLabel', { name: shop.ownerName })} ·{' '}
                        {t('profile.mobilePrefix')}:{' '}
                        <span className="tabular-nums">{shop.contact}</span> · {t('bill.gstinLabel')}:{' '}
                        <span className="font-mono-num">{shop.gstNumber}</span>
                        {shopTypeDisplay ? ` · ${shopTypeDisplay}` : ''}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {shop.address}
                        {shop.district ? ` · ${t('profile.distLabel')}: ${shop.district}` : ''} ·{' '}
                        {shop.coverageAreaKm} {isHi ? 'किमी दायरा' : 'KM range'} ·{' '}
                        {isHi ? 'निर्देशांक:' : 'GPS:'} {shop.lat.toFixed(4)}, {shop.lng.toFixed(4)}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setInspectedShop(shop)}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>
                          {t('admin.inspectBtn')} ({prodCount})
                        </span>
                      </button>

                      {!isApproved && (
                        <button
                          type="button"
                          disabled={busyKey === `shop-approve-${shop.id}`}
                          onClick={() =>
                            void runAction(`shop-approve-${shop.id}`, () =>
                              onUpdateShopModeration(shop, {
                                verified: true,
                                kycStatus: 'verified',
                                accountStatus: 'active',
                                inStock: true,
                              })
                            )
                          }
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                        >
                          {busyKey === `shop-approve-${shop.id}` ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          <span>{isHi ? 'स्वीकृत करें' : 'Approve'}</span>
                        </button>
                      )}

                      {isApproved && shop.inStock === false && !isSuspended && (
                        <button
                          type="button"
                          disabled={busyKey === `shop-activate-${shop.id}`}
                          onClick={() =>
                            void runAction(`shop-activate-${shop.id}`, () =>
                              onUpdateShopModeration(shop, {
                                verified: true,
                                kycStatus: 'verified',
                                accountStatus: 'active',
                                inStock: true,
                              })
                            )
                          }
                          className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{t('admin.unblockBtn')}</span>
                        </button>
                      )}

                      {shop.kycStatus !== 'rejected' && !isApproved && (
                        <button
                          type="button"
                          disabled={busyKey === `shop-reject-${shop.id}`}
                          onClick={() =>
                            void runAction(`shop-reject-${shop.id}`, () =>
                              onUpdateShopModeration(shop, {
                                verified: false,
                                kycStatus: 'rejected',
                              })
                            )
                          }
                          className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>{t('admin.rejectBtn')}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={busyKey === `shop-suspend-${shop.id}`}
                        onClick={() =>
                          void runAction(`shop-suspend-${shop.id}`, () =>
                            onUpdateShopModeration(shop, {
                              accountStatus: isSuspended ? 'active' : 'suspended',
                              verified: isSuspended ? true : shop.verified,
                              kycStatus: isSuspended ? 'verified' : shop.kycStatus,
                              inStock: isSuspended ? true : shop.inStock,
                            })
                          )
                        }
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60 ${
                          isSuspended
                            ? 'bg-blue-600 hover:bg-blue-700 text-white'
                            : 'bg-amber-100 hover:bg-amber-200 text-amber-900'
                        }`}
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>
                          {isSuspended
                            ? isHi
                              ? 'पुनः सक्रिय करें'
                              : 'Reactivate'
                            : isHi
                              ? 'निलंबित करें'
                              : 'Suspend'}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: CUSTOMERS & USER DIRECTORY */}
      {tab === 'customers' && (
        <section className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                {isHi ? 'ग्राहक व उपयोगकर्ता निर्देशिका नियंत्रण' : 'Customer & User Directory Control'}
              </h2>
              <p className="text-xs text-slate-500">
                {isHi
                  ? 'ग्राहक प्रोफ़ाइल, ऑर्डर इतिहास देखें और खातों को लाइव सक्रिय, निष्क्रिय या अवरुद्ध करें।'
                  : 'Inspect customer profiles, order history, and activate, deactivate, or block accounts live.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  {
                    id: 'customer',
                    label: isHi ? `ग्राहक (${customers.length})` : `Customers (${customers.length})`,
                  },
                  {
                    id: 'all',
                    label: isHi ? `सभी उपयोगकर्ता (${users.length})` : `All Users (${users.length})`,
                  },
                  {
                    id: 'restricted',
                    label: isHi
                      ? `अवरुद्ध/निष्क्रिय (${blockedUsersCount})`
                      : `Blocked/Inactive (${blockedUsersCount})`,
                  },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setUserRoleFilter(f.id)}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer ${
                    userRoleFilter === f.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={
                isHi
                  ? 'नाम, मोबाइल, ईमेल, शहर, ज़िला या पिन कोड से खोजें...'
                  : 'Search by Name, Mobile, Email, City, District or PIN Code...'
              }
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold outline-none focus:border-[#1565C0]"
            />
          </div>

          {filteredUsers.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              {isHi ? 'कोई मिलान करने वाला खाता नहीं मिला।' : 'No matching accounts found.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredUsers.map((u) => {
                const uOrders = orders.filter(
                  (o) => o.customerUid === u.uid || o.retailerUid === u.uid
                );
                const isBlocked = u.accountStatus === 'blocked';
                const isDeactivated = u.accountStatus === 'deactivated';

                return (
                  <div
                    key={u.uid}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-sm text-slate-900">
                          {u.fullName || (isHi ? 'अनाम उपयोगकर्ता' : 'Unnamed User')}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                            u.role === 'retailer'
                              ? 'bg-blue-100 text-blue-800'
                              : u.role === 'distributor'
                                ? 'bg-[#EAF3FF] text-[#0D47A1] border border-[#CFE2FF]'
                                : 'bg-sky-100 text-sky-800'
                          }`}
                        >
                          {translateRoleLabel(u.role, language)}
                        </span>
                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md ${
                            isBlocked
                              ? 'bg-rose-100 text-rose-700'
                              : isDeactivated
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {translateAccountStatus(u.accountStatus || 'active', language)}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 tabular-nums">
                        {u.mobile || (isHi ? 'फ़ोन दर्ज नहीं' : 'No phone')} ·{' '}
                        {u.email || (isHi ? 'ईमेल दर्ज नहीं' : 'No email')} ·{' '}
                        {u.city || t('admin.noCity')}
                        {u.district ? `, ${u.district}` : ''}
                        {u.pincode ? ` (${u.pincode})` : ''}
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {t('nav.orders')}: {uOrders.length} · {isHi ? 'स्थान:' : 'Location:'}{' '}
                        {u.locationConfirmed
                          ? `${u.lat.toFixed(4)}, ${u.lng.toFixed(4)}`
                          : isHi
                            ? 'सेट नहीं'
                            : 'Not set'}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setInspectedCustomer(u)}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>
                          {isHi
                            ? `प्रोफ़ाइल व ऑर्डर (${uOrders.length})`
                            : `Profile & Orders (${uOrders.length})`}
                        </span>
                      </button>

                      {u.accountStatus !== 'active' && u.accountStatus !== undefined ? (
                        <button
                          type="button"
                          disabled={busyKey === `user-act-${u.uid}`}
                          onClick={() =>
                            void runAction(`user-act-${u.uid}`, () =>
                              onUpdateUserAccountStatus(u, 'active')
                            )
                          }
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                        >
                          {t('admin.unblockBtn')}
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={busyKey === `user-deact-${u.uid}`}
                            onClick={() =>
                              void runAction(`user-deact-${u.uid}`, () =>
                                onUpdateUserAccountStatus(u, 'deactivated')
                              )
                            }
                            className="px-2.5 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold cursor-pointer disabled:opacity-60"
                          >
                            {isHi ? 'निष्क्रिय करें' : 'Deactivate'}
                          </button>
                          <button
                            type="button"
                            disabled={busyKey === `user-block-${u.uid}`}
                            onClick={() =>
                              void runAction(`user-block-${u.uid}`, () =>
                                onUpdateUserAccountStatus(u, 'blocked')
                              )
                            }
                            className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                          >
                            {t('admin.blockBtn')}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 4: DISTRIBUTOR MANAGEMENT & B2B WHOLESALE */}
      {tab === 'distributors' && (
        <div className="space-y-4">
          <section className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-base text-slate-900">
                  {isHi
                    ? 'वितरक स्वीकृतियाँ, श्रेणियाँ व ज़िला मिलान'
                    : 'Distributor Approvals, Categories & District Matching'}
                </h2>
                <p className="text-xs text-slate-500">
                  {isHi
                    ? 'सप्लाई श्रेणियाँ या ज़िले संपादित करें, खाते स्वीकृत/निलंबित करें और मिलान वाले दुकानदार व थोक ऑर्डर देखें।'
                    : 'Edit supply categories or districts, approve/suspend accounts, and view matched retailers + wholesale orders.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    {
                      id: 'all',
                      label: isHi ? `सभी (${distributors.length})` : `All (${distributors.length})`,
                    },
                    {
                      id: 'pending',
                      label: isHi
                        ? `लंबित (${pendingDistributors.length})`
                        : `Pending (${pendingDistributors.length})`,
                    },
                    {
                      id: 'approved',
                      label: isHi
                        ? `स्वीकृत (${approvedDistributors.length})`
                        : `Approved (${approvedDistributors.length})`,
                    },
                    {
                      id: 'active',
                      label: isHi
                        ? `सक्रिय (${activeDistributors.length})`
                        : `Active (${activeDistributors.length})`,
                    },
                    {
                      id: 'suspended',
                      label: isHi ? 'निलंबित/अस्वीकृत' : 'Suspended/Rejected',
                    },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setDistFilter(f.id)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer ${
                      distFilter === f.id
                        ? 'bg-[#1565C0] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="relative sm:col-span-2">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder={
                    isHi
                      ? 'वितरक, कंपनी, क्षेत्र, ज़िला, पिन कोड, मोबाइल या श्रेणी से खोजें...'
                      : 'Search Distributor, Company, Area, District, PIN, Mobile or Category...'
                  }
                  value={distSearch}
                  onChange={(e) => setDistSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold outline-none focus:border-[#1565C0]"
                />
              </div>
              <select
                value={distCategoryFilter}
                onChange={(e) => setDistCategoryFilter(e.target.value)}
                aria-label={
                  isHi ? 'श्रेणी के अनुसार वितरक फ़िल्टर करें' : 'Filter Distributors by Category'
                }
                className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 outline-none focus:border-[#1565C0]"
              >
                <option value="all">{t('cityDisc.allCategories')}</option>
                {SHOP_CATEGORIES.map((c) => {
                  const { primary } = getLocalizedCategoryLabel(c, language);
                  return (
                    <option key={c.id} value={c.id}>
                      {c.emoji} {primary}
                    </option>
                  );
                })}
              </select>
            </div>

            {filteredDistributors.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">
                {t('admin.noDistributors')}
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredDistributors.map((dist) => {
                  const matched = findMatchingRetailersForDistributor({
                    distributor: dist,
                    shops,
                    usersByUid,
                    includeNearbyDistricts: true,
                  });
                  const distProds = distributorProducts.filter(
                    (p) => p.distributorId === dist.id
                  );
                  const distOrders = wholesaleOrders.filter(
                    (w) => w.distributorId === dist.id
                  );
                  const isApproved =
                    (dist.verified === true || dist.kycStatus === 'verified') &&
                    dist.kycStatus !== 'rejected';
                  const isSuspended =
                    dist.accountStatus === 'suspended' ||
                    dist.accountStatus === 'deactivated' ||
                    dist.active === false;
                  const distCatsText = normalizeCategoryIds(dist.categories)
                    .map((cid) => {
                      const catObj = SHOP_CATEGORIES.find((c) => c.id === cid);
                      return catObj ? getLocalizedCategoryLabel(catObj, language).primary : cid;
                    })
                    .join(', ');

                  return (
                    <div
                      key={dist.id}
                      className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-display font-bold text-sm text-slate-900">
                            {dist.companyName}
                          </span>
                          {isApproved && !isSuspended && (
                            <BadgeCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                          )}
                          <span
                            className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md ${
                              isApproved
                                ? 'bg-emerald-100 text-emerald-700'
                                : dist.kycStatus === 'rejected'
                                  ? 'bg-rose-100 text-rose-700'
                                  : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {isApproved
                              ? isHi
                                ? 'स्वीकृत'
                                : 'APPROVED'
                              : translateKycStatus(dist.kycStatus, language)}
                          </span>
                          <span
                            className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md ${
                              isSuspended
                                ? 'bg-rose-100 text-rose-700'
                                : isApproved
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {isSuspended
                              ? isHi
                                ? 'रोका गया / निलंबित'
                                : 'PAUSED / SUSPENDED'
                              : isApproved
                                ? isHi
                                  ? 'सक्रिय लाइव'
                                  : 'ACTIVE LIVE'
                                : t('common.inactive')}
                          </span>
                        </div>
                        <div className="text-xs text-slate-600">
                          {t('shopDetails.ownerLabel', { name: dist.fullName })} · {dist.mobile}
                          {dist.gstNumber ? ` · ${t('bill.gstinLabel')}: ${dist.gstNumber}` : ''}
                        </div>
                        <div className="text-[11px] text-slate-600">
                          {dist.officeAddress ? `${dist.officeAddress} · ` : ''}
                          {t('profile.distLabel')}: <strong>{dist.district}</strong>, {dist.state} ·{' '}
                          {isHi ? 'पिन कोड:' : 'PIN:'} {dist.pincode}
                        </div>
                        <div className="text-[11px] text-[#1565C0] font-semibold">
                          {isHi ? 'श्रेणियाँ:' : 'Categories:'}{' '}
                          {distCatsText ||
                            (dist.categoryLabels?.length
                              ? dist.categoryLabels
                              : dist.categories
                            ).join(', ')}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {isHi ? 'मिलान दुकानें:' : 'Matched Retailers:'}{' '}
                          <strong>{matched.length}</strong> ·{' '}
                          {isHi ? 'थोक उत्पाद:' : 'Wholesale Products:'}{' '}
                          <strong>{distProds.length}</strong> ·{' '}
                          {isHi ? 'थोक ऑर्डर:' : 'B2B Orders:'} <strong>{distOrders.length}</strong>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setInspectedDist(dist)}
                          className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{t('admin.inspectBtn')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditDistributorModal(dist)}
                          className="px-2.5 py-1.5 rounded-xl bg-[#EAF3FF] hover:bg-[#DCEBFF] text-[#1565C0] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>{t('common.edit')}</span>
                        </button>
                        {!isApproved && (
                          <button
                            type="button"
                            disabled={busyKey === `dist-app-${dist.id}`}
                            onClick={() =>
                              void runAction(`dist-app-${dist.id}`, () =>
                                onUpdateDistributorManagement(dist, {
                                  verified: true,
                                  kycStatus: 'verified',
                                  active: true,
                                  accountStatus: 'active',
                                })
                              )
                            }
                            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                          >
                            {isHi ? 'स्वीकृत करें' : 'Approve'}
                          </button>
                        )}
                        {dist.kycStatus !== 'rejected' && !isApproved && (
                          <button
                            type="button"
                            disabled={busyKey === `dist-rej-${dist.id}`}
                            onClick={() =>
                              void runAction(`dist-rej-${dist.id}`, () =>
                                onUpdateDistributorManagement(dist, {
                                  verified: false,
                                  kycStatus: 'rejected',
                                })
                              )
                            }
                            className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer disabled:opacity-60"
                          >
                            {t('admin.rejectBtn')}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyKey === `dist-susp-${dist.id}`}
                          onClick={() =>
                            void runAction(`dist-susp-${dist.id}`, () =>
                              onUpdateDistributorManagement(dist, {
                                active: isSuspended,
                                accountStatus: isSuspended ? 'active' : 'suspended',
                                verified: isSuspended ? true : dist.verified,
                                kycStatus: isSuspended ? 'verified' : dist.kycStatus,
                              })
                            )
                          }
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-60 ${
                            isSuspended
                              ? 'bg-blue-600 hover:bg-blue-700 text-white'
                              : 'bg-amber-100 hover:bg-amber-200 text-amber-900'
                          }`}
                        >
                          {isSuspended
                            ? t('admin.unblockBtn')
                            : isHi
                              ? 'निलंबित करें'
                              : 'Suspend'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Wholesale Orders Overview */}
          <section className="bg-white rounded-3xl border border-[#CFE2FF] p-5 shadow-xs space-y-3">
            <h3 className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-[#1565C0]" />
              <span>
                {isHi
                  ? `दुकानदार से वितरक थोक ऑर्डर (${wholesaleOrders.length})`
                  : `Retailer-to-Distributor B2B Wholesale Orders (${wholesaleOrders.length})`}
              </span>
            </h3>
            {wholesaleOrders.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">{t('dist.noOrders')}</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {wholesaleOrders.slice(0, 30).map((wo) => (
                  <div
                    key={wo.id}
                    className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-mono-num font-bold text-slate-900">{wo.id}</span> ·{' '}
                      <strong>{wo.shopName}</strong> →{' '}
                      <strong className="text-[#1565C0]">{wo.distributorCompanyName}</strong> (
                      {wo.district})
                      <div className="text-[11px] text-slate-500">
                        {wo.items.length} {isHi ? 'वस्तुएँ' : 'items'} · {wo.createdAt}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 font-bold text-[11px]">
                        {translateWholesaleOrderStatus(wo.status, language)}
                      </span>
                      <span className="font-bold text-[#1565C0] tabular-nums">
                        ₹{wo.totalAmount.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 5: UNIFIED ORDER MANAGEMENT (COD vs ONLINE) */}
      {tab === 'orders' && (
        <section className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                {t('admin.ordersHeading')}
              </h2>
              <p className="text-xs text-slate-500">
                {isHi
                  ? 'नकद व ऑनलाइन भुगतान वाले ऑर्डर फ़िल्टर करें, लाइव जीपीएस ट्रैकिंग देखें या स्थिति अपडेट करें।'
                  : 'Filter COD vs Online Paid orders, inspect live GPS tracking, or update order status.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: isHi ? `सभी (${orders.length})` : `All (${orders.length})` },
                  {
                    id: 'stripe',
                    label: isHi
                      ? `ऑनलाइन · 1% (${finance.onlineOrdersCount})`
                      : `Online / Stripe · 1% (${finance.onlineOrdersCount})`,
                  },
                  {
                    id: 'cod',
                    label: isHi
                      ? `डिलीवरी पर नकद · 0% (${finance.codOrdersCount})`
                      : `COD · 0% (${finance.codOrdersCount})`,
                  },
                ] as const
              ).map((pt) => (
                <button
                  key={pt.id}
                  type="button"
                  onClick={() => setOrderPaymentTab(pt.id)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer ${
                    orderPaymentTab === pt.id
                      ? 'bg-[#1565C0] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {pt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={
                  isHi
                    ? 'ऑर्डर आईडी, दुकान, ग्राहक, फ़ोन या परियोजना खोजें...'
                    : 'Search Order ID, Shop Name, Customer, Phone, Project...'
                }
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold outline-none focus:border-[#1565C0]"
              />
            </div>
            <select
              value={orderStatusFilter}
              onChange={(e) => setOrderStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold"
            >
              <option value="all">{isHi ? 'सभी स्थितियाँ' : 'All Statuses'}</option>
              {(
                [
                  'Pending Acceptance',
                  'Accepted by Retailer',
                  'Material Ready',
                  'Out for Delivery',
                  'Delivered',
                  'Cancelled',
                  'Rejected',
                ] as OrderStatus[]
              ).map((st) => (
                <option key={st} value={st}>
                  {translateOrderStatus(st, language)}
                </option>
              ))}
            </select>
          </div>

          {filteredOrders.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">{t('admin.noOrders')}</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredOrders.map((o) => {
                const comm = calculateOrderCommission(o);
                const selectedNext = orderOverrideMap[o.id] ?? o.status;
                return (
                  <div
                    key={o.id}
                    className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-num font-bold text-sm text-slate-900">
                          {o.id}
                        </span>
                        <span className="text-xs font-bold text-slate-800">· {o.shopName}</span>
                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md ${
                            o.paymentMethod === 'stripe'
                              ? o.paymentStatus === 'paid'
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-slate-100 text-slate-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {o.paymentMethod === 'stripe'
                            ? `${isHi ? 'ऑनलाइन' : 'ONLINE'} (${translatePaymentStatusLabel(
                                o.paymentStatus,
                                language
                              )})`
                            : translatePaymentStatusLabel('cod', language)}
                        </span>
                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md ${
                            isCompletedOrder(o.status)
                              ? 'bg-emerald-100 text-emerald-700'
                              : isCancelledOrRejectedOrder(o.status)
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-[#EAF3FF] text-[#1565C0]'
                          }`}
                        >
                          {translateOrderStatus(o.status, language)}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600">
                        {t('projects.customerLabel')} <strong>{o.customerName}</strong>
                        {o.customerPhone ? ` (${o.customerPhone})` : ''} ·{' '}
                        {t('bill.projectLabel')}: {o.projectName} · {o.createdAt}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {o.items.map((it) => `${it.name} (${it.quantityLabel})`).join(', ')} ·{' '}
                        {isHi ? 'कमीशन:' : 'Commission:'}{' '}
                        <strong className="text-slate-800 tabular-nums">
                          ₹{comm.commissionAmount.toLocaleString('en-IN')} ({comm.commissionRate * 100}
                          %)
                        </strong>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <span className="font-display font-extrabold text-sm text-[#1565C0] tabular-nums">
                        ₹{o.totalAmount.toLocaleString('en-IN')}
                      </span>
                      <select
                        value={selectedNext}
                        onChange={(e) =>
                          setOrderOverrideMap((prev) => ({
                            ...prev,
                            [o.id]: e.target.value as OrderStatus,
                          }))
                        }
                        className="px-2 py-1.5 rounded-xl border border-slate-200 bg-white text-[11px] font-bold"
                      >
                        {(
                          [
                            'Pending Acceptance',
                            'Accepted by Retailer',
                            'Material Ready',
                            'Out for Delivery',
                            'Delivered',
                            'Cancelled',
                            'Rejected',
                          ] as OrderStatus[]
                        ).map((st) => (
                          <option key={st} value={st}>
                            {translateOrderStatus(st, language)}
                          </option>
                        ))}
                      </select>
                      {selectedNext !== o.status && (
                        <button
                          type="button"
                          disabled={busyKey === `ord-${o.id}`}
                          onClick={() =>
                            void runAction(`ord-${o.id}`, () =>
                              onAdminUpdateOrderStatus(o, selectedNext, 'Admin console update')
                            )
                          }
                          className="px-2.5 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
                        >
                          {isHi ? 'लागू करें' : 'Apply'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onInspectOrder(o.id)}
                        className="px-3 py-1.5 rounded-xl bg-[#EAF3FF] hover:bg-[#DCEBFF] text-[#1565C0] font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        <span>{t('common.track')}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 6: FINANCIAL MANAGEMENT & ₹199 SUBSCRIPTIONS */}
      {tab === 'finance' && (
        <div className="space-y-4">
          <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-base text-slate-900">
                  {isHi ? 'ओपीएम मार्ट वित्त व कमीशन नियंत्रण' : 'OPM MART Financial & Commission Control'}
                </h2>
                <p className="text-xs text-slate-500">
                  {isHi ? (
                    <>
                      दुकानदार मासिक योजना: <strong>₹{RETAILER_SUBSCRIPTION_FEE_INR}/माह</strong> ·{' '}
                      ऑनलाइन भुगतान कमीशन: <strong>1%</strong> · नकद डिलीवरी कमीशन:{' '}
                      <strong>0%</strong>
                    </>
                  ) : (
                    <>
                      Retailer Monthly Plan:{' '}
                      <strong>₹{RETAILER_SUBSCRIPTION_FEE_INR}/month</strong> · Online Payment
                      Commission: <strong>1%</strong> · COD Commission: <strong>0%</strong>
                    </>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onVerifyFinanceOnServer && (
                  <button
                    type="button"
                    disabled={busyKey === 'server-finance'}
                    onClick={() =>
                      void runAction('server-finance', async () => {
                        const res = await onVerifyFinanceOnServer(orders, monthSubscriptions);
                        setServerFinanceStamp(res.generatedAt);
                      })
                    }
                    className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {busyKey === 'server-finance' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    )}
                    <span>{isHi ? 'लाइव Firestore कुल सत्यापित करें' : 'Recalculate & Verify from Firestore'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="px-3 py-2 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('admin.exportCsvBtn')}</span>
                </button>
              </div>
            </div>

            {serverFinanceStamp && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800">
                {isHi
                  ? `वित्तीय रिपोर्ट लाइव Firestore डेटा से ${new Date(serverFinanceStamp).toLocaleString('hi-IN')} पर सत्यापित की गई।`
                  : `Financial report verified from live Firestore data at ${new Date(serverFinanceStamp).toLocaleString('en-IN')}.`}
              </div>
            )}

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-2xl bg-[#F7FAFF] border border-[#CFE2FF] p-3.5">
                <div className="text-[11px] font-bold text-slate-500">
                  {isHi ? 'कुल प्लेटफ़ॉर्म राजस्व' : 'Total Platform Revenue'}
                </div>
                <div className="font-display font-extrabold text-xl text-[#1565C0] mt-1 tabular-nums">
                  ₹{finance.totalPlatformEarnings.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-slate-500">
                  {isHi ? 'कमीशन + सदस्यता' : 'Commission + Subscriptions'}
                </div>
              </div>
              <div className="rounded-2xl bg-blue-50 border border-blue-200 p-3.5">
                <div className="text-[11px] font-bold text-blue-700">
                  {isHi ? '1% ऑनलाइन कमीशन' : '1% Online Commission'}
                </div>
                <div className="font-display font-extrabold text-xl text-blue-900 mt-1 tabular-nums">
                  ₹{finance.onlineCommissionEarned.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-blue-700 tabular-nums">
                  {isHi
                    ? `₹${finance.onlinePaidGrossAmount.toLocaleString('en-IN')} ऑनलाइन भुगतान पर`
                    : `On ₹${finance.onlinePaidGrossAmount.toLocaleString('en-IN')} paid online`}
                </div>
              </div>
              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5">
                <div className="text-[11px] font-bold text-amber-800">
                  {isHi ? 'नकद ऑर्डर (0% कमीशन)' : 'COD Orders (0% Comm)'}
                </div>
                <div className="font-display font-extrabold text-xl text-amber-900 mt-1 tabular-nums">
                  ₹0
                </div>
                <div className="text-[11px] text-amber-800 tabular-nums">
                  {finance.codOrdersCount} {isHi ? 'ऑर्डर' : 'orders'} · ₹
                  {finance.codGrossAmount.toLocaleString('en-IN')} {isHi ? 'बिक्री' : 'GMV'}
                </div>
              </div>
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5">
                <div className="text-[11px] font-bold text-emerald-800">
                  {isHi ? 'सदस्यता' : 'Subscriptions'} ({billingMonth})
                </div>
                <div className="font-display font-extrabold text-xl text-emerald-900 mt-1 tabular-nums">
                  ₹{finance.subscriptionRevenueCollected.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-emerald-700 tabular-nums">
                  {isHi
                    ? `${finance.activeSubscriptionsCount} / ${shops.length} दुकानों ने भुगतान किया`
                    : `${finance.activeSubscriptionsCount} / ${shops.length} shops paid`}
                </div>
              </div>
            </div>
          </div>

          {/* Retailer ₹199/Month Subscription Tracker */}
          <section className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-bold text-sm text-slate-900">
                  {isHi
                    ? 'दुकानदार मासिक सदस्यता (₹199 / माह)'
                    : 'Retailer Monthly Subscription (₹199 / month)'}
                </h3>
                <p className="text-xs text-slate-500">
                  {isHi
                    ? 'हर दुकान के लिए ₹199/माह प्लेटफ़ॉर्म शुल्क भुगतान या बकाया चिह्नित करें।'
                    : 'Track and mark ₹199/mo platform fees paid or due for every shop.'}
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
                <span>{isHi ? 'बिलिंग माह:' : 'Billing Month:'}</span>
                <input
                  type="month"
                  value={billingMonth}
                  onChange={(e) => setBillingMonth(e.target.value || getCurrentBillingMonth())}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                />
              </label>
            </div>

            {shops.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">{t('admin.noShops')}</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {shops.map((shop) => {
                  const sub = subscriptionByShopId.get(shop.id);
                  const status = sub?.status || 'due';
                  return (
                    <div
                      key={shop.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-900 truncate">
                            {shop.name}
                          </span>
                          <span
                            className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md ${
                              status === 'active'
                                ? 'bg-emerald-100 text-emerald-700'
                                : status === 'paused'
                                  ? 'bg-slate-200 text-slate-700'
                                  : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {translateSubscriptionStatus(status, language)}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500">
                          {shop.ownerName} · {shop.contact} ·{' '}
                          {sub?.paidAtLabel
                            ? isHi
                              ? `${sub.paidAtLabel} को भुगतान (${sub.paymentMode.toUpperCase()})`
                              : `Paid on ${sub.paidAtLabel} (${sub.paymentMode.toUpperCase()})`
                            : isHi
                              ? `${billingMonth} के लिए ₹${RETAILER_SUBSCRIPTION_FEE_INR} बकाया`
                              : `₹${RETAILER_SUBSCRIPTION_FEE_INR} due for ${billingMonth}`}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busyKey === `sub-paid-${shop.id}`}
                          onClick={() =>
                            void runAction(`sub-paid-${shop.id}`, () =>
                              onUpsertRetailerSubscription({
                                shop,
                                billingMonth,
                                status: 'active',
                                paymentMode: 'upi',
                                planAmount: RETAILER_SUBSCRIPTION_FEE_INR,
                                note: 'Marked Paid via Central Admin Console',
                              })
                            )
                          }
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                        >
                          {isHi ? '₹199 भुगतान चिह्नित करें' : 'Mark ₹199 Paid'}
                        </button>
                        {status !== 'due' && (
                          <button
                            type="button"
                            disabled={busyKey === `sub-due-${shop.id}`}
                            onClick={() =>
                              void runAction(`sub-due-${shop.id}`, () =>
                                onUpsertRetailerSubscription({
                                  shop,
                                  billingMonth,
                                  status: 'due',
                                  paymentMode: 'manual',
                                  planAmount: RETAILER_SUBSCRIPTION_FEE_INR,
                                  note: 'Reset to Due',
                                })
                              )
                            }
                            className="px-2.5 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold cursor-pointer disabled:opacity-60"
                          >
                            {isHi ? 'बकाया चिह्नित करें' : 'Mark Due'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Commission Ledger */}
          <section className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h3 className="font-display font-bold text-sm text-slate-900">
              {isHi
                ? 'विस्तृत कमीशन रिपोर्ट (1% ऑनलाइन / 0% नकद)'
                : 'Itemized Commission Report (1% Online / 0% COD)'}
            </h3>
            {orders.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                {isHi ? 'अभी कोई ऑर्डर लेन-देन नहीं है।' : 'No order transactions yet.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3">{isHi ? 'ऑर्डर' : 'Order'}</th>
                      <th className="py-2 pr-3">{t('nav.retailer')}</th>
                      <th className="py-2 pr-3">{t('bill.payment')}</th>
                      <th className="py-2 pr-3">{t('common.status')}</th>
                      <th className="py-2 pr-3 text-right">
                        {isHi ? 'ऑर्डर कुल' : 'Order Total'}
                      </th>
                      <th className="py-2 pr-3 text-right">
                        {isHi ? 'कमीशन' : 'Commission'}
                      </th>
                      <th className="py-2 text-right">
                        {isHi ? 'दुकानदार शुद्ध' : 'Retailer Net'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {orders.slice(0, 60).map((o) => {
                      const c = calculateOrderCommission(o);
                      return (
                        <tr key={o.id}>
                          <td className="py-2 pr-3 font-mono-num font-bold text-slate-900">{o.id}</td>
                          <td className="py-2 pr-3 truncate max-w-[160px]">{o.shopName}</td>
                          <td className="py-2 pr-3">
                            {o.paymentMethod === 'stripe'
                              ? `${isHi ? 'ऑनलाइन' : 'Online'} (${translatePaymentStatusLabel(
                                  o.paymentStatus,
                                  language
                                )})`
                              : translatePaymentStatusLabel('cod', language)}
                          </td>
                          <td className="py-2 pr-3">{translateOrderStatus(o.status, language)}</td>
                          <td className="py-2 pr-3 text-right tabular-nums">
                            ₹{c.grossAmount.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2 pr-3 text-right font-bold text-blue-700 tabular-nums">
                            ₹{c.commissionAmount.toLocaleString('en-IN')} ({c.commissionRate * 100}%)
                          </td>
                          <td className="py-2 text-right font-bold text-emerald-700 tabular-nums">
                            ₹{c.netRetailerPayout.toLocaleString('en-IN')}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 8: LIVE API HEALTH MONITORING SYSTEM */}
      {tab === 'api-health' && (
        <ApiHealthMonitor
          isHi={isHi}
          firebaseProjectId={firebaseProjectId}
          firestoreDatabaseId={firestoreDatabaseId}
          fcmDiagnostics={fcmDiagnostics}
        />
      )}

      {/* TAB 7: NOTIFICATIONS, FCM PUSH DIAGNOSTICS, COMPLAINTS DESK & SECURITY AUDIT TRAIL */}
      {tab === 'alerts' && (
        <div className="space-y-4">
          <AdminFcmDiagnosticsPanel
            isHi={isHi}
            orders={orders}
            fcmTokens={fcmTokens}
            fcmDiagnostics={fcmDiagnostics}
            fcmSyncStatus={fcmSyncStatus}
            onRefreshFcmSetup={onRefreshFcmSetup}
          />

          {/* Customer / Retailer Complaints Desk */}
          <section className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
                  <MessageSquareWarning className="w-4 h-4 text-rose-600" />
                  <span>
                    {isHi
                      ? `ग्राहक व दुकानदार शिकायत डेस्क (${complaints.length})`
                      : `Customer & Retailer Complaints Desk (${complaints.length})`}
                  </span>
                </h2>
                <p className="text-xs text-slate-500">
                  {isHi
                    ? 'उपयोगकर्ता प्रोफ़ाइल से दर्ज की गई शिकायतें यहाँ तुरंत दिखाई देती हैं।'
                    : 'Complaints submitted from user profiles appear here instantaneously.'}
                </p>
              </div>
              <div className="flex gap-1.5">
                {(['all', 'open', 'in_review', 'resolved'] as const).map((cf) => {
                  const cfLabel =
                    cf === 'all' ? t('common.all') : translateComplaintStatus(cf, language);
                  return (
                    <button
                      key={cf}
                      type="button"
                      onClick={() => setComplaintFilter(cf)}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer ${
                        complaintFilter === cf
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {cfLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {filteredComplaints.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                {isHi ? 'इस दृश्य में कोई शिकायत नहीं है।' : 'No complaints in this view.'}
              </p>
            ) : (
              <div className="space-y-3">
                {filteredComplaints.map((c) => {
                  const draft = complaintDrafts[c.id] ?? c.adminResponse ?? '';
                  return (
                    <div
                      key={c.id}
                      className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-sm text-slate-900">{c.subject}</span>
                          <span className="px-2 py-0.5 rounded-md bg-[#EAF3FF] text-[#1565C0] text-[10px] font-bold">
                            {translateRoleLabel(c.userRole, language)} ·{' '}
                            {translateComplaintCategory(c.category, language)}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                              c.status === 'resolved'
                                ? 'bg-emerald-100 text-emerald-700'
                                : c.status === 'in_review'
                                  ? 'bg-blue-100 text-blue-700'
                                  : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {translateComplaintStatus(c.status, language)}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-500">{c.createdAtLabel}</span>
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed">{c.message}</p>
                      <div className="text-[11px] text-slate-500">
                        {isHi ? 'प्रेषक:' : 'From:'} <strong>{c.userName}</strong>
                        {c.userPhone ? ` (${c.userPhone})` : ''}
                        {c.orderId ? ` · ${isHi ? 'ऑर्डर:' : 'Order:'} ${c.orderId}` : ''}
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        <input
                          type="text"
                          placeholder={
                            isHi
                              ? 'प्रशासक समाधान उत्तर लिखें...'
                              : 'Write admin resolution response...'
                          }
                          value={draft}
                          onChange={(e) =>
                            setComplaintDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))
                          }
                          className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:border-[#1565C0]"
                        />
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            disabled={busyKey === `cmp-rev-${c.id}`}
                            onClick={() =>
                              void runAction(`cmp-rev-${c.id}`, () =>
                                onResolveComplaint(
                                  c,
                                  'in_review',
                                  draft.trim() ||
                                    (isHi
                                      ? 'ओपीएम मार्ट प्रशासक द्वारा समीक्षाधीन।'
                                      : 'Under review by OPM MART Admin.')
                                )
                              )
                            }
                            className="px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                          >
                            {translateComplaintStatus('in_review', language)}
                          </button>
                          <button
                            type="button"
                            disabled={busyKey === `cmp-res-${c.id}`}
                            onClick={() =>
                              void runAction(`cmp-res-${c.id}`, () =>
                                onResolveComplaint(
                                  c,
                                  'resolved',
                                  draft.trim() ||
                                    (isHi
                                      ? 'ओपीएम मार्ट प्रशासक द्वारा समाधान किया गया।'
                                      : 'Resolved by OPM MART Admin.')
                                )
                              )
                            }
                            className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                          >
                            {isHi ? 'समाधान करें' : 'Resolve'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Instant Admin Notifications Feed */}
          <section className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h3 className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
              <Bell className="w-4 h-4 text-amber-600" />
              <span>
                {isHi
                  ? `रीयल-टाइम प्लेटफ़ॉर्म चेतावनियाँ (${synthesizedAlerts.length})`
                  : `Real-Time Platform Alerts (${synthesizedAlerts.length})`}
              </span>
            </h3>
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {synthesizedAlerts.map((al) => (
                <div key={al.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">{al.title}</div>
                    <div className="text-[11px] text-slate-500 truncate">{al.subtitle}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab(al.targetTab)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold shrink-0 cursor-pointer"
                  >
                    {isHi ? 'खोलें' : 'Open'}
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Security Controls & Immutable Admin Audit Logs */}
          <section className="bg-white rounded-3xl border border-[#CFE2FF] p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#1565C0]" />
                <span>
                  {isHi
                    ? `सुरक्षा व अपरिवर्तनीय प्रशासक ऑडिट लॉग (${auditLogs.length})`
                    : `Security & Immutable Admin Audit Trail (${auditLogs.length})`}
                </span>
              </h3>
              <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                {isHi ? 'सुरक्षित प्रशासक:' : 'RBAC Locked:'} {adminEmail}
              </span>
            </div>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                {isHi
                  ? 'अभी कोई प्रशासक ऑडिट प्रविष्टि दर्ज नहीं हुई है। हर स्वीकृति, निलंबन, सदस्यता और ऑर्डर बदलाव यहाँ दर्ज होता है।'
                  : 'No Admin audit entries recorded yet. Every approval, suspension, subscription, and order change logs here.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {auditLogs.map((log) => (
                  <div key={log.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900">{log.summary}</div>
                      <div className="text-[11px] text-slate-500">
                        {log.action} · {log.targetType}:{log.targetId} ·{' '}
                        {isHi ? 'द्वारा' : 'by'} {log.adminEmail}
                        {log.details ? ` · ${t('bill.note')}: ${log.details}` : ''}
                      </div>
                    </div>
                    <span className="text-[11px] text-slate-400 shrink-0">{log.createdAtLabel}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Fresh Platform Reset Card */}
          {onResetPlatformData && (
            <section className="bg-white rounded-3xl border border-rose-200 p-5 shadow-xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
                    <Trash2 className="w-4 h-4 text-rose-600" />
                    <span>{t('admin.resetSectionTitle')}</span>
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {t('admin.resetSectionDesc')} ({adminEmail})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setResetConfirmText('');
                    setShowResetModal(true);
                  }}
                  className="px-4 py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{t('admin.resetBtn')}</span>
                </button>
              </div>

              {resetResult && (
                <div className="rounded-2xl bg-[#EAF3FF] border border-[#CFE2FF] p-3 text-xs text-[#172B4D] space-y-1">
                  <div className="font-bold text-[#0D47A1]">
                    {isHi
                      ? `अंतिम प्लेटफ़ॉर्म रीसेट सारांश: ${resetResult.totalDeleted} रिकॉर्ड हटाए गए`
                      : `Last Platform Reset Summary: ${resetResult.totalDeleted} records removed`}
                  </div>
                  <div className="text-[11px] text-slate-700 tabular-nums">
                    {isHi
                      ? `उपयोगकर्ता: ${resetResult.users} · दुकानें: ${resetResult.shops} · सामग्री: ${resetResult.materials} · वितरक: ${resetResult.distributors} · थोक उत्पाद: ${resetResult.distributorProducts} · ऑर्डर: ${resetResult.orders} · थोक ऑर्डर: ${resetResult.wholesaleOrders} · सदस्यता: ${resetResult.retailerSubscriptions} · शिकायतें: ${resetResult.complaints}`
                      : `Users: ${resetResult.users} · Shops: ${resetResult.shops} · Materials: ${resetResult.materials} · Distributors: ${resetResult.distributors} · Wholesale Products: ${resetResult.distributorProducts} · Orders: ${resetResult.orders} · B2B Orders: ${resetResult.wholesaleOrders} · Subscriptions: ${resetResult.retailerSubscriptions} · Complaints: ${resetResult.complaints}`}
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* MODAL: INSPECT SHOP KYC & PRODUCTS */}
      {inspectedShop && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-lg text-slate-900">
                  {inspectedShop.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {inspectedShop.ownerName} · {inspectedShop.contact} · {t('bill.gstinLabel')}:{' '}
                  {inspectedShop.gstNumber}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedShop(null)}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center cursor-pointer"
                aria-label={t('common.close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(inspectedShop.shopPhoto || inspectedShop.ownerPhoto) && (
              <div className="grid grid-cols-2 gap-3">
                {inspectedShop.shopPhoto && (
                  <img
                    src={inspectedShop.shopPhoto}
                    alt={t('shopDetails.shopFrontPhoto')}
                    className="w-full h-32 object-cover rounded-2xl border border-slate-200"
                  />
                )}
                {inspectedShop.ownerPhoto && (
                  <img
                    src={inspectedShop.ownerPhoto}
                    alt={t('reg.ret.ownerPhoto')}
                    className="w-full h-32 object-cover rounded-2xl border border-slate-200"
                  />
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
              <div>
                <span className="text-slate-500">{isHi ? 'पता:' : 'Address:'}</span>{' '}
                <strong>{inspectedShop.address}</strong>
              </div>
              <div>
                <span className="text-slate-500">
                  {isHi ? 'ज़िला / राज्य:' : 'District / State:'}
                </span>{' '}
                <strong>
                  {inspectedShop.district || inspectedShop.city}, {inspectedShop.state} (
                  {inspectedShop.pincode})
                </strong>
              </div>
              <div>
                <span className="text-slate-500">
                  {isHi ? 'पैन / यूपीआई:' : 'PAN / UPI:'}
                </span>{' '}
                <strong>
                  {inspectedShop.panNumber || (isHi ? 'लागू नहीं' : 'N/A')} ·{' '}
                  {inspectedShop.upiId || (isHi ? 'लागू नहीं' : 'N/A')}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">
                  {isHi ? 'डिलीवरी शुल्क स्लैब:' : 'Delivery Slabs:'}
                </span>{' '}
                <strong>
                  {isHi ? '5 किमी' : '5km'} ₹{inspectedShop.fare5Km} |{' '}
                  {isHi ? '10 किमी' : '10km'} ₹{inspectedShop.fare10Km} |{' '}
                  {isHi ? '15 किमी' : '15km'} ₹{inspectedShop.fare15Km}
                </strong>
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="font-bold text-xs text-slate-900">
                {isHi
                  ? `दुकान इन्वेंटरी (${(materialsByShopId.get(inspectedShop.id) || []).length} उत्पाद)`
                  : `Shop Inventory (${(materialsByShopId.get(inspectedShop.id) || []).length} Products)`}
              </h4>
              {(materialsByShopId.get(inspectedShop.id) || []).length === 0 ? (
                <p className="text-xs text-slate-500">{t('shops.noProductsYet')}</p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto border border-slate-200 rounded-2xl px-3">
                  {(materialsByShopId.get(inspectedShop.id) || []).map((m) => (
                    <div key={m.id} className="py-2 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-bold text-slate-900">{m.name}</span>{' '}
                        <span className="text-slate-500">
                          ({m.type} · {isHi ? 'स्टॉक:' : 'Stock:'} {m.stock} {m.unit})
                        </span>
                      </div>
                      <span className="font-bold text-[#1565C0] tabular-nums">
                        ₹{m.saleRate.toLocaleString('en-IN')}/{m.unit}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CUSTOMER PROFILE & ORDER HISTORY */}
      {inspectedCustomer && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-lg text-slate-900">
                  {inspectedCustomer.fullName}
                </h3>
                <p className="text-xs text-slate-500">
                  {translateRoleLabel(inspectedCustomer.role, language)} ·{' '}
                  {inspectedCustomer.mobile || '—'} · {inspectedCustomer.email || '—'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedCustomer(null)}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center cursor-pointer"
                aria-label={t('common.close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs bg-slate-50 p-3.5 rounded-2xl border border-slate-200 space-y-1">
              <div>
                <strong>{isHi ? 'पता:' : 'Address:'}</strong>{' '}
                {inspectedCustomer.address || (isHi ? 'सहेजा नहीं गया' : 'Not saved')}
              </div>
              <div>
                <strong>{isHi ? 'स्थान:' : 'Location:'}</strong> {inspectedCustomer.city || '—'},{' '}
                {inspectedCustomer.district || '—'}, {inspectedCustomer.state || '—'}{' '}
                {inspectedCustomer.pincode ? `(${inspectedCustomer.pincode})` : ''}
              </div>
              <div>
                <strong>{t('common.status')}:</strong>{' '}
                <span className="font-bold">
                  {translateAccountStatus(inspectedCustomer.accountStatus || 'active', language)}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="font-bold text-xs text-slate-900">
                {isHi ? 'ऑर्डर इतिहास' : 'Order History'}
              </h4>
              {orders.filter(
                (o) =>
                  o.customerUid === inspectedCustomer.uid ||
                  o.retailerUid === inspectedCustomer.uid
              ).length === 0 ? (
                <p className="text-xs text-slate-500">
                  {isHi
                    ? 'इस उपयोगकर्ता द्वारा अभी तक कोई ऑर्डर नहीं दिया गया है।'
                    : 'No orders placed by this user yet.'}
                </p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto border border-slate-200 rounded-2xl px-3">
                  {orders
                    .filter(
                      (o) =>
                        o.customerUid === inspectedCustomer.uid ||
                        o.retailerUid === inspectedCustomer.uid
                    )
                    .map((o) => (
                      <div key={o.id} className="py-2 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-mono-num font-bold">{o.id}</span> · {o.shopName} (
                          {translateOrderStatus(o.status, language)})
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setInspectedCustomer(null);
                            onInspectOrder(o.id);
                          }}
                          className="font-bold text-[#1565C0] cursor-pointer tabular-nums"
                        >
                          ₹{o.totalAmount.toLocaleString('en-IN')} →
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: EDIT DISTRIBUTOR PROFILE & SUPPLY CATEGORIES */}
      {editingDist && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runAction(`dist-edit-${editingDist.id}`, async () => {
                await onUpdateDistributorManagement(editingDist, {
                  state: editDistState,
                  district: editDistDistrict,
                  city: editDistCity,
                  officeAddress: editDistAddress,
                  pincode: editDistPin,
                  categories: editDistCats.length > 0 ? editDistCats : editingDist.categories,
                  adminNote: editDistNote,
                });
                setEditingDist(null);
              });
            }}
            className="bg-white rounded-3xl max-w-lg w-full p-5 space-y-3 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-slate-900">
                {isHi ? 'वितरक संपादित करें:' : 'Edit Distributor:'} {editingDist.companyName}
              </h3>
              <button
                type="button"
                onClick={() => setEditingDist(null)}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center cursor-pointer"
                aria-label={t('common.close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="block">
                <span className="font-bold text-slate-600">{t('reg.cust.state')}</span>
                <input
                  type="text"
                  required
                  value={editDistState}
                  onChange={(e) => setEditDistState(e.target.value)}
                  className="mt-1 w-full px-2.5 py-2 rounded-xl border border-slate-200 font-semibold"
                />
              </label>
              <label className="block">
                <span className="font-bold text-slate-600">{t('reg.cust.district')}</span>
                <input
                  type="text"
                  required
                  value={editDistDistrict}
                  onChange={(e) => setEditDistDistrict(e.target.value)}
                  className="mt-1 w-full px-2.5 py-2 rounded-xl border border-slate-200 font-semibold"
                />
              </label>
              <label className="block">
                <span className="font-bold text-slate-600">{t('reg.cust.townLabel')}</span>
                <input
                  type="text"
                  value={editDistCity}
                  onChange={(e) => setEditDistCity(e.target.value)}
                  className="mt-1 w-full px-2.5 py-2 rounded-xl border border-slate-200 font-semibold"
                />
              </label>
              <label className="block">
                <span className="font-bold text-slate-600">{t('reg.cust.postalCodeLabel')}</span>
                <input
                  type="text"
                  required
                  value={editDistPin}
                  onChange={(e) => setEditDistPin(e.target.value)}
                  className="mt-1 w-full px-2.5 py-2 rounded-xl border border-slate-200 font-semibold tabular-nums"
                />
              </label>
            </div>

            <label className="block text-xs">
              <span className="font-bold text-slate-600">{t('dist.officeAddress')}</span>
              <input
                type="text"
                required
                value={editDistAddress}
                onChange={(e) => setEditDistAddress(e.target.value)}
                className="mt-1 w-full px-2.5 py-2 rounded-xl border border-slate-200 font-semibold"
              />
            </label>

            <div className="space-y-1.5">
              <span className="text-xs font-bold text-slate-600">
                {isHi ? 'सप्लाई श्रेणियाँ' : 'Supply Categories'}
              </span>
              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-2 rounded-xl border border-slate-200 bg-slate-50">
                {SHOP_CATEGORIES.map((cat) => {
                  const selected = editDistCats.includes(cat.id);
                  const { primary } = getLocalizedCategoryLabel(cat, language);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() =>
                        setEditDistCats((prev) =>
                          prev.includes(cat.id)
                            ? prev.filter((id) => id !== cat.id)
                            : [...prev, cat.id]
                        )
                      }
                      className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                        selected
                          ? 'bg-[#1565C0] text-white'
                          : 'bg-white border border-slate-200 text-slate-700'
                      }`}
                    >
                      {cat.emoji} {primary}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="block text-xs">
              <span className="font-bold text-slate-600">
                {isHi ? 'प्रशासक टिप्पणी' : 'Admin Note'}
              </span>
              <input
                type="text"
                value={editDistNote}
                onChange={(e) => setEditDistNote(e.target.value)}
                placeholder={isHi ? 'वैकल्पिक प्रशासकीय टिप्पणी' : 'Optional moderation note'}
                className="mt-1 w-full px-2.5 py-2 rounded-xl border border-slate-200 font-semibold"
              />
            </label>

            <button
              type="submit"
              disabled={busyKey === `dist-edit-${editingDist.id}`}
              className="w-full py-2.5 rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {busyKey === `dist-edit-${editingDist.id}`
                ? t('common.saving')
                : isHi
                  ? 'वितरक बदलाव सहेजें'
                  : 'Save Distributor Changes'}
            </button>
          </form>
        </div>
      )}

      {/* MODAL: INSPECT DISTRIBUTOR MATCHING RETAILERS & WHOLESALE CATALOG */}
      {inspectedDist && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-lg text-slate-900">
                  {inspectedDist.companyName}
                </h3>
                <p className="text-xs text-slate-500">
                  {inspectedDist.district}, {inspectedDist.state} · {inspectedDist.mobile}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedDist(null)}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center cursor-pointer"
                aria-label={t('common.close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <h4 className="font-bold text-xs text-slate-900">
                {isHi
                  ? `${inspectedDist.district} में मिलान वाले स्वीकृत दुकानदार`
                  : `Matching Approved Retailers in ${inspectedDist.district}`}
              </h4>
              {findMatchingRetailersForDistributor({
                distributor: inspectedDist,
                shops,
                usersByUid,
              }).length === 0 ? (
                <p className="text-xs text-slate-500">
                  {isHi
                    ? 'इस ज़िले में अभी कोई मिलान वाला स्वीकृत दुकानदार नहीं है।'
                    : 'No matching approved retailers in this district yet.'}
                </p>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl px-3 max-h-40 overflow-y-auto">
                  {findMatchingRetailersForDistributor({
                    distributor: inspectedDist,
                    shops,
                    usersByUid,
                  }).map((m) => (
                    <div key={m.shop.id} className="py-2 flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-800">{m.shop.name}</span>
                      <span className="text-slate-500">{m.categoryLabel}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <h4 className="font-bold text-xs text-slate-900">
                {isHi ? 'थोक उत्पाद' : 'Wholesale Products'} (
                {distributorProducts.filter((p) => p.distributorId === inspectedDist.id).length})
              </h4>
              {distributorProducts.filter((p) => p.distributorId === inspectedDist.id).length ===
              0 ? (
                <p className="text-xs text-slate-500">{t('dist.noCatalogProducts')}</p>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl px-3 max-h-44 overflow-y-auto">
                  {distributorProducts
                    .filter((p) => p.distributorId === inspectedDist.id)
                    .map((p) => (
                      <div key={p.id} className="py-2 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-bold text-slate-900">{p.name}</span> ·{' '}
                          <span className="text-slate-500">
                            {isHi ? 'न्यूनतम' : 'MOQ'} {p.minOrderQty || 1} {p.unit}
                          </span>
                        </div>
                        <span className="font-bold text-[#1565C0] tabular-nums">
                          ₹{p.wholesalePrice.toLocaleString('en-IN')}/{p.unit}
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: FRESH PLATFORM RESET CONFIRMATION */}
      {showResetModal && onResetPlatformData && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 space-y-4 shadow-2xl border border-[#CFE2FF]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display font-bold text-base text-slate-900">
                    {t('admin.resetModalTitle')}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {isHi
                      ? 'सभी डेमो व परीक्षण बाज़ार रिकॉर्ड हटाता है'
                      : 'Removes all demo & test marketplace records'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={resetInProgress}
                onClick={() => setShowResetModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center cursor-pointer disabled:opacity-50"
                aria-label={t('common.close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-[#F7FAFF] border border-[#CFE2FF] p-3 text-xs text-slate-700 space-y-1.5">
              <p className="font-semibold text-[#172B4D]">
                {isHi
                  ? 'यह क्रिया क्लाउड डेटाबेस से स्थायी रूप से हटाती है:'
                  : 'This action permanently deletes from Firestore:'}
              </p>
              <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600">
                <li>
                  {isHi
                    ? `सभी ग्राहक, दुकानदार व वितरक खाते (प्रशासक ${adminEmail} को छोड़कर)`
                    : `All customer, retailer, and distributor accounts (except Admin ${adminEmail})`}
                </li>
                <li>
                  {isHi
                    ? 'सभी दुकानें, ख़ुदरा सामग्री, वितरक उत्पाद व थोक ऑर्डर'
                    : 'All shops, retail materials, distributor products, and wholesale orders'}
                </li>
                <li>
                  {isHi
                    ? 'सभी ग्राहक ऑर्डर, परियोजनाएँ, सूचनाएँ, शिकायतें व वॉलेट लेन-देन'
                    : 'All customer orders, projects, notifications, complaints, and wallet transactions'}
                </li>
              </ul>
              <p className="text-[11px] font-semibold text-[#1565C0]">
                {isHi
                  ? `सुरक्षित: क्लाउड प्रोजेक्ट (${firebaseProjectId}), सुरक्षा नियम, कुंजियाँ व प्रशासक खाता।`
                  : `Protected: Firebase project (${firebaseProjectId}), rules, API keys, and Admin account.`}
              </p>
            </div>

            <label className="block text-xs space-y-1">
              <span className="font-bold text-slate-700">
                {isHi ? (
                  <>
                    पुष्टि करने के लिए नीचे <span className="font-mono-num text-rose-700">रीसेट</span>{' '}
                    लिखें:
                  </>
                ) : (
                  <>
                    Type <span className="font-mono-num text-rose-700">RESET</span> to confirm:
                  </>
                )}
              </span>
              <input
                type="text"
                value={resetConfirmText}
                disabled={resetInProgress}
                onChange={(e) => setResetConfirmText(e.target.value)}
                placeholder={isHi ? 'रीसेट लिखें' : 'Type RESET'}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs font-bold outline-none focus:border-rose-600"
              />
            </label>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={resetInProgress}
                onClick={() => setShowResetModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={
                  resetInProgress ||
                  (resetConfirmText.trim().toUpperCase() !== 'RESET' &&
                    resetConfirmText.trim() !== 'रीसेट')
                }
                onClick={async () => {
                  setResetInProgress(true);
                  setActionError(null);
                  try {
                    const summary = await onResetPlatformData();
                    setResetResult(summary);
                    setShowResetModal(false);
                    setResetConfirmText('');
                  } catch (err) {
                    setActionError(
                      err instanceof Error
                        ? err.message
                        : isHi
                          ? 'प्लेटफ़ॉर्म रीसेट विफल रहा।'
                          : 'Platform reset failed.'
                    );
                  } finally {
                    setResetInProgress(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {resetInProgress && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {resetInProgress
                    ? t('admin.resetExecuting')
                    : isHi
                      ? 'प्लेटफ़ॉर्म रीसेट निष्पादित करें'
                      : 'Execute Platform Reset'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
      {showAdminBarcodeModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full max-h-[92vh] overflow-y-auto p-5 space-y-4 shadow-2xl border border-[#CFE2FF]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-[#EAF3FF] text-[#1565C0] flex items-center justify-center">
                  <Barcode className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display font-bold text-base text-slate-900">
                    {isHi ? 'प्रशासक बारकोड स्कैनर व जाँच' : 'Admin Barcode Scanner & Catalog Audit'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {isHi
                      ? 'कैमरा, गैलरी फ़ोटो या नंबर से बाज़ार उत्पादों का बारकोड सत्यापित करें'
                      : 'Scan or enter any barcode via camera, gallery photo, or manual digits'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAdminBarcodeModal(false)}
                aria-label={t('common.close')}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <LiveBarcodeScanner
              barcodeValue={adminScanBarcode}
              onBarcodeChange={setAdminScanBarcode}
              onLookupBarcode={async (rawCode, detectedFormat?: UniversalBarcodeFormat) => {
                const validation = validateAndClassifyUniversalBarcode(rawCode, {
                  declaredSymbology: detectedFormat,
                });
                if (!validation.supported) {
                  setAdminScanError(
                    isHi
                      ? validation.errorHi || 'यह बारकोड फ़ॉर्मेट समर्थित नहीं है।'
                      : validation.errorEn || 'Unsupported barcode format rejected.'
                  );
                  setAdminScanResult(null);
                  setAdminMatchedItems([]);
                  return;
                }
                const cleanCode = validation.code || rawCode.trim();
                if (cleanCode.length < 3) return;
                const fmtLabel = detectedFormat || validation.format;
                setAdminScanBarcode(cleanCode);
                setAdminScanLoading(true);
                setAdminScanError('');
                setAdminScanResult(null);

                const norm = normalizeBarcodeOrSku(cleanCode);
                const seenKeys = new Set<string>();
                const matches: Array<{ shopName: string; itemName: string; price: number }> = [];
                for (const m of materials) {
                  const bcHit = m.barcode && normalizeBarcodeOrSku(m.barcode) === norm;
                  const skuHit = m.sku && normalizeBarcodeOrSku(m.sku) === norm;
                  if (bcHit || skuHit) {
                    const sh = shops.find((s) => s.id === m.shopId);
                    seenKeys.add(`${m.shopId}_${m.id}`);
                    matches.push({
                      shopName: sh?.name || m.shopId || 'Shop',
                      itemName: m.name,
                      price: Number(m.finalPrice ?? m.saleRate ?? 0),
                    });
                  }
                }
                try {
                  const fbLinks = await lookupFirebaseBarcodeLinks(cleanCode).catch(() => []);
                  for (const link of fbLinks) {
                    const key = `${link.shopId}_${link.productId}`;
                    if (seenKeys.has(key)) continue;
                    seenKeys.add(key);
                    matches.push({
                      shopName: link.shopName || link.shopId,
                      itemName: link.productName,
                      price: Number(link.saleRate || 0),
                    });
                  }
                  setAdminMatchedItems(matches);
                  const res = await lookupBarcodeCatalog(cleanCode, undefined, fmtLabel);
                  setAdminScanResult(res);
                } catch (err) {
                  setAdminMatchedItems(matches);
                  setAdminScanError(
                    err instanceof Error
                      ? err.message
                      : isHi
                        ? 'बाहरी बारकोड डेटाबेस से जाँच विफल रही।'
                        : 'External barcode catalog check failed.'
                  );
                } finally {
                  setAdminScanLoading(false);
                }
              }}
              lookingUp={adminScanLoading}
              lookupResult={adminScanResult}
              lookupError={adminScanError}
              titleHi="प्रशासक बारकोड सत्यापन स्कैनर"
              titleEn="Admin Barcode Verification Scanner"
            />

            {adminMatchedItems.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-extrabold text-slate-900">
                  {isHi
                    ? `OPM MART में मिले उत्पाद (${adminMatchedItems.length})`
                    : `Matched Marketplace Listings (${adminMatchedItems.length})`}
                </div>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl px-3">
                  {adminMatchedItems.map((m, idx) => (
                    <div key={`${m.shopName}-${idx}`} className="py-2 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-bold text-slate-900">{m.itemName}</span>
                        <span className="text-slate-500"> · {m.shopName}</span>
                      </div>
                      <span className="font-bold text-[#1565C0] tabular-nums">
                        ₹{m.price.toLocaleString('en-IN')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
