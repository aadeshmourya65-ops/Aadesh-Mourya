import type { LanguageCode } from '../i18n/languages';

export type UserRole = 'customer' | 'retailer' | 'distributor' | 'admin';

export type AppScreen =
  | 'welcome'
  | 'customer-register'
  | 'retailer-register'
  | 'distributor-register'
  | 'home'
  | 'nearby-shops'
  | 'city-discovery'
  | 'shop-details'
  | 'projects'
  | 'add-material'
  | 'confirm-order'
  | 'track-order'
  | 'orders-list'
  | 'wallet'
  | 'profile'
  | 'rental-service'
  | 'admin-dashboard'
  | 'distributor-dashboard'
  | 'distributor-catalog'
  | 'distributor-orders'
  | 'distributor-profile'
  | 'retailer-distributors';

export const DEFAULT_BUILDING_CATEGORIES = [
  'Cement',
  'Bricks',
  'Steel',
  'Sand',
  'Aggregate',
  'Tiles',
] as const;

export type MaterialCategory = string;

export interface ProductSpecification {
  label: string;
  value: string;
  confirmed?: boolean;
}

export interface CatalogPhotoItem {
  id: string;
  angleKey: string;
  label: string;
  url: string;
  thumbUrl?: string;
  approved: boolean;
  sourceType?: 'ai-studio' | 'studio-enhanced' | 'original-upload';
}

export interface ProductVariant {
  id: string;
  sku?: string;
  label: string;
  color?: string;
  size?: string;
  ram?: string;
  storage?: string;
  material?: string;
  weight?: string;
  purchaseRate?: number;
  saleRate: number;
  basePrice: number;
  gstAmount: number;
  finalPrice: number;
  stock: number;
  photoUrl?: string;
  photoUrls?: string[];
}

export interface MaterialItem {
  id: string;
  shopId: string;
  ownerUid: string;
  type: MaterialCategory;
  subcategory?: string;
  name: string;
  company: string;
  brand?: string;
  model?: string;
  barcode?: string;
  sku?: string;
  barcodeFormat?: string;
  unit: string;
  variant?: string;
  color?: string;
  material?: string;
  size?: string;
  weight?: string;
  packagingDetails?: string;
  additionalInfo?: string;
  productSourceUrl?: string;
  quantityLabel?: string;
  description?: string;
  features?: string[];
  specifications?: ProductSpecification[];
  aiDetectedCategory?: string;
  fieldsRequiringConfirmation?: string[];
  deliveryAvailable?: boolean;
  aiAssisted?: boolean;
  aiPhotoshootUsed?: boolean;
  photoshootStatus?: 'none' | 'studio-enhanced' | 'ai-generated';
  bgMode?: 'white' | 'transparent' | 'original';
  confirmedByRetailer?: boolean;
  searchKeywords?: string[];
  mrp?: number;
  purchaseRate: number;
  saleRate: number;
  basePrice?: number;
  gstAmount?: number;
  finalPrice?: number;
  gstMode?: 'exclusive' | 'inclusive';
  gstInclusive?: boolean;
  gstClassification?: string;
  hsnCode?: string;
  stock: number;
  gstPercent: number;
  listed: boolean;
  photoUrl?: string;
  photoUrls?: string[];
  catalogPhotos?: CatalogPhotoItem[];
  variants?: ProductVariant[];
}

export interface Shop {
  id: string;
  ownerUid: string;
  name: string;
  handle: string;
  ownerName: string;
  shopType?: string;
  ownerPhoto?: string;
  shopPhoto?: string;
  bio?: string;
  verified: boolean;
  kycStatus: 'verified' | 'pending' | 'rejected';
  accountStatus?: 'active' | 'deactivated' | 'suspended';
  adminNote?: string;
  rating: number;
  reviewCount: number;
  distanceKm: number;
  straightLineKm?: number;
  roadDistanceKm?: number | null;
  durationMinutes?: number | null;
  routeStatus?: 'pending' | 'verified' | 'unavailable';
  routeError?: string;
  distanceSource?: 'routing-api' | 'straight-line-gps';
  isEstimated?: boolean;
  lat: number;
  lng: number;
  locationSource?: 'gps' | 'map-pin' | 'geocoded-address' | 'pincode-centroid';
  address: string;
  villageLocality?: string;
  town?: string;
  tehsil?: string;
  city: string;
  district?: string;
  state: string;
  country?: string;
  pincode: string;
  gstNumber: string;
  panNumber?: string;
  upiId?: string;
  contact: string;
  inStock: boolean;
  coverageAreaKm: number;
  deliveryBaseFee: number;
  deliveryBaseKm: number;
  deliveryExtraPerKm: number;
  fare5Km: number;
  fare10Km: number;
  fare15Km: number;
  rentalEnabled: boolean;
  minCharge?: number;
  maxCharge?: number;
  loadingChargeEnabled?: boolean;
  loadingCharge?: number;
  unloadingChargeEnabled?: boolean;
  unloadingCharge?: number;
  returnChargeEnabled?: boolean;
  returnCharge?: number;
  mapCoords: { x: number; y: number };
  materials: MaterialItem[];
}

export interface CartItem {
  materialId: string;
  variantId?: string;
  variantLabel?: string;
  variantPhotoUrl?: string;
  shopId: string;
  name: string;
  company: string;
  type: MaterialCategory;
  unit: string;
  pricePerUnit: number;
  basePrice?: number;
  finalPrice?: number;
  gstPercent: number;
  gstInclusive?: boolean;
  hsnCode?: string;
  quantity: number;
}

export interface ProjectItem {
  id: string;
  ownerUid: string;
  title: string;
  status: 'Active' | 'In Progress' | 'Completed';
  customerName: string;
  address: string;
  areaSqFt: number;
  floors: string;
  startDate: string;
  artworkType: 'dream-home' | 'shop-construction';
  materialsSummary: {
    cementBags: number;
    bricksPcs: number;
    steelTons: number;
  };
  estimatedBudget: number;
  progressPercent: number;
}

export type OrderStatus =
  | 'Pending Acceptance'
  | 'Order Placed'
  | 'Accepted by Retailer'
  | 'Material Ready'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Cancelled'
  | 'Rejected';

export interface OrderTimelineStep {
  key: 'placed' | 'accepted' | 'ready' | 'out' | 'delivered';
  label: string;
  timestamp: string;
  completed: boolean;
  active: boolean;
}

export interface Order {
  id: string;
  customerUid: string;
  retailerUid: string;
  shopId: string;
  shopName: string;
  shopDistanceKm: number;
  shopRating: number;
  customerName: string;
  customerPhone?: string;
  projectName: string;
  deliveryAddress: string;
  customerLat: number;
  customerLng: number;
  shopLat: number;
  shopLng: number;
  orderNote?: string;
  deliveryMode: 'standard' | 'self-pickup';
  items: {
    name: string;
    quantityLabel: string;
    amount: number;
    gstPercent: number;
    gstAmount: number;
    cgstAmount?: number;
    sgstAmount?: number;
    igstAmount?: number;
    finalAmount?: number;
    gstInclusive?: boolean;
    hsnCode?: string;
  }[];
  subtotal: number;
  gstAmount: number;
  taxType?: 'CGST_SGST' | 'IGST';
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  sellerState?: string;
  buyerState?: string;
  placeOfSupplyState?: string;
  isInterState?: boolean;
  deliveryCharge: number;
  totalAmount: number;
  paymentMethod: 'stripe' | 'cod';
  paymentStatus: 'paid' | 'pending' | 'cod_due' | 'refunded';
  paymentSessionId?: string;
  status: OrderStatus;
  createdAt: string;
  deliveryPartnerName: string;
  deliveryPartnerPhone: string;
  vehicleNumber: string;
  liveDeliveryLat?: number;
  liveDeliveryLng?: number;
  liveTrackingActive: boolean;
  timeline: OrderTimelineStep[];
}

export interface AppNotification {
  id: string;
  recipientUid: string;
  senderUid: string;
  orderId: string;
  shopId: string;
  title: string;
  body: string;
  type: 'new_order' | 'status_update' | 'payment' | 'kyc' | 'complaint' | 'registration' | 'subscription' | 'test_push';
  read: boolean;
  createdAtLabel?: string;
}

export interface WalletTransaction {
  id: string;
  ownerUid: string;
  role: 'customer' | 'retailer';
  orderId?: string;
  title: string;
  date: string;
  amount: number;
  type: 'credit' | 'debit';
  category: 'order' | 'platform' | 'rental' | 'refund' | 'payout';
}

export interface RentalSettings {
  enabled: boolean;
  baseFee: number;
  baseKm: number;
  distanceRatePerKm: number;
  fare5Km: number;
  fare10Km: number;
  fare15Km: number;
  minCharge: number;
  maxCharge: number;
  loadingChargeEnabled: boolean;
  loadingCharge: number;
  unloadingChargeEnabled: boolean;
  unloadingCharge: number;
  returnChargeEnabled: boolean;
  returnCharge: number;
  coverageAreaKm: number;
}

export interface CustomerProfile {
  fullName: string;
  mobile: string;
  email: string;
  gender: string;
  dob: string;
  houseNo?: string;
  landmark?: string;
  villageLocality?: string;
  town?: string;
  address: string;
  state: string;
  district: string;
  tehsil: string;
  city: string;
  country?: string;
  pincode: string;
  lat: number;
  lng: number;
  locationConfirmed?: boolean;
  locationSource?: 'gps' | 'map-pin' | 'geocoded-address' | 'pincode-centroid';
  photoUrl?: string;
  preferredLanguage?: LanguageCode;
}

export interface RetailerProfile {
  fullName: string;
  fatherName: string;
  mobile: string;
  email: string;
  dob: string;
  shopName: string;
  shopType: string;
  bio: string;
  ownerPhoto?: string;
  shopPhoto?: string;
  country: string;
  state: string;
  district: string;
  tehsil: string;
  block: string;
  villageLocality?: string;
  town?: string;
  city: string;
  ward: string;
  pincode: string;
  houseNo: string;
  landmark: string;
  lat: number;
  lng: number;
  locationSource?: 'gps' | 'map-pin' | 'geocoded-address' | 'pincode-centroid';
  gstNumber: string;
  gstVerified: boolean;
  panNumber: string;
  businessType: string;
  bankAccount: string;
  ifscCode: string;
  upiId: string;
  establishedDate: string;
  coverageAreaKm: number;
  deliveryBaseFee: number;
  deliveryBaseKm: number;
  deliveryExtraPerKm: number;
  fare5Km: number;
  fare10Km: number;
  fare15Km: number;
  preferredLanguage?: LanguageCode;
}

export interface UserDirectoryRecord {
  uid: string;
  role: UserRole;
  fullName: string;
  mobile: string;
  email: string;
  city: string;
  villageLocality?: string;
  town?: string;
  district?: string;
  tehsil?: string;
  state?: string;
  country?: string;
  address: string;
  pincode: string;
  lat: number;
  lng: number;
  locationConfirmed: boolean;
  locationSource?: 'gps' | 'map-pin' | 'geocoded-address' | 'pincode-centroid';
  shopId?: string;
  distributorId?: string;
  fatherName?: string;
  block?: string;
  bankAccount?: string;
  ifscCode?: string;
  upiId?: string;
  panNumber?: string;
  photoUrl?: string;
  accountStatus?: 'active' | 'deactivated' | 'blocked';
  adminNote?: string;
  preferredLanguage?: LanguageCode;
}

export interface Distributor {
  id: string;
  ownerUid: string;
  fullName: string;
  companyName: string;
  mobile: string;
  email: string;
  state: string;
  district: string;
  tehsil?: string;
  villageLocality?: string;
  town?: string;
  city: string;
  country?: string;
  officeAddress: string;
  pincode: string;
  gstNumber?: string;
  categories: string[];
  categoryLabels?: string[];
  photoUrl?: string;
  lat: number;
  lng: number;
  locationSource?: 'gps' | 'map-pin' | 'geocoded-address' | 'pincode-centroid';
  verified: boolean;
  kycStatus: 'verified' | 'pending' | 'rejected';
  active: boolean;
  accountStatus?: 'active' | 'deactivated' | 'suspended';
  adminNote?: string;
}

export interface DistributorProduct {
  id: string;
  distributorId: string;
  ownerUid: string;
  categoryId: string;
  categoryLabel: string;
  name: string;
  brand?: string;
  barcode?: string;
  sku?: string;
  barcodeFormat?: string;
  unit: string;
  minOrderQty?: number;
  wholesalePrice: number;
  basePrice?: number;
  gstAmount?: number;
  finalPrice?: number;
  gstMode?: 'exclusive' | 'inclusive';
  gstInclusive?: boolean;
  gstClassification?: string;
  hsnCode?: string;
  stock: number;
  gstPercent: number;
  description?: string;
  photoUrl?: string;
  photoUrls?: string[];
  bgMode?: 'white' | 'transparent' | 'original';
  aiPhotoshootUsed?: boolean;
  photoshootStatus?: 'none' | 'studio-enhanced' | 'ai-generated';
  listed: boolean;
}

export type WholesaleOrderStatus =
  | 'New Order'
  | 'Accepted'
  | 'Processing'
  | 'Dispatched'
  | 'Completed'
  | 'Rejected';

export interface WholesaleOrderItem {
  productId: string;
  name: string;
  categoryLabel: string;
  unit: string;
  wholesalePrice: number;
  basePrice?: number;
  finalPrice?: number;
  gstInclusive?: boolean;
  hsnCode?: string;
  quantity: number;
  gstPercent: number;
  lineSubtotal: number;
  lineGst: number;
  lineCgst?: number;
  lineSgst?: number;
  lineIgst?: number;
  lineTotal: number;
}

export interface WholesaleOrderTimelineStep {
  key: 'placed' | 'accepted' | 'processing' | 'dispatched' | 'completed';
  label: string;
  timestamp: string;
  completed: boolean;
  active: boolean;
}

export interface WholesaleOrder {
  id: string;
  retailerUid: string;
  shopId: string;
  shopName: string;
  shopOwnerName: string;
  shopCategory: string;
  retailerPhone: string;
  retailerGstin?: string;
  distributorId: string;
  distributorOwnerUid: string;
  distributorCompanyName: string;
  distributorName: string;
  distributorPhone: string;
  distributorGstin?: string;
  state: string;
  district: string;
  deliveryAddress: string;
  orderNote?: string;
  dispatchNote?: string;
  items: WholesaleOrderItem[];
  subtotal: number;
  gstAmount: number;
  taxType?: 'CGST_SGST' | 'IGST';
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  sellerState?: string;
  buyerState?: string;
  placeOfSupplyState?: string;
  isInterState?: boolean;
  totalAmount: number;
  status: WholesaleOrderStatus;
  createdAt: string;
  timeline: WholesaleOrderTimelineStep[];
}

export interface RetailerSubscription {
  id: string;
  shopId: string;
  shopName: string;
  retailerUid: string;
  ownerName: string;
  mobile?: string;
  planAmount: number;
  billingMonth: string; // YYYY-MM
  status: 'active' | 'due' | 'paused';
  paymentMode: 'upi' | 'online' | 'cash' | 'manual';
  paidAtLabel?: string;
  note?: string;
  updatedByAdminUid?: string;
  createdAtLabel?: string;
}

export interface CustomerComplaint {
  id: string;
  userUid: string;
  userRole: 'customer' | 'retailer' | 'distributor';
  userName: string;
  userPhone?: string;
  shopId?: string;
  shopName?: string;
  orderId?: string;
  category: 'order' | 'payment' | 'quality' | 'delivery' | 'account' | 'other';
  subject: string;
  message: string;
  status: 'open' | 'in_review' | 'resolved';
  adminResponse?: string;
  resolvedByUid?: string;
  createdAtLabel?: string;
}

export interface AdminAuditLog {
  id: string;
  adminUid: string;
  adminEmail: string;
  action: string;
  targetType: 'shop' | 'user' | 'distributor' | 'order' | 'subscription' | 'complaint' | 'system';
  targetId: string;
  summary: string;
  details?: string;
  createdAtLabel?: string;
}

export type FcmPlatform = 'android-web' | 'android-pwa' | 'web' | 'ios-web';

export interface FcmTokenRecord {
  id: string;
  uid: string;
  role: UserRole;
  userName?: string;
  email?: string;
  token: string;
  platform: FcmPlatform;
  userAgent?: string;
  active: boolean;
  lastRefreshedLabel?: string;
  updatedAtMs?: number;
}

export interface FcmClientDiagnostics {
  isSupported: boolean;
  isSecureContext: boolean;
  permission: NotificationPermission | 'unsupported';
  vapidConfigured: boolean;
  serviceWorkerSupported: boolean;
  serviceWorkerRegistered: boolean;
  serviceWorkerState: string;
  fcmInitialized: boolean;
  currentToken: string | null;
  deviceId: string;
  platform: FcmPlatform;
  blockingReason:
    | null
    | 'unsupported_environment'
    | 'insecure_context'
    | 'missing_vapid_key'
    | 'permission_denied'
    | 'permission_default'
    | 'sw_failed'
    | 'token_failed';
  blockingMessage: string | null;
}

export interface FcmTokenSendAttempt {
  uid: string;
  role: UserRole;
  userName?: string;
  platform: FcmPlatform;
  tokenPreview: string;
  success: boolean;
  messageId?: string;
  errorCode?: string;
  errorMessage?: string;
  shouldRemoveToken?: boolean;
}

export interface FcmPushDeliveryResult {
  attempted: number;
  successCount: number;
  failureCount: number;
  iamOrCredentialError?: string;
  results: FcmTokenSendAttempt[];
  checkedAt: string;
}

export interface BarcodeLinkRecord {
  id: string;
  productId: string;
  shopId: string;
  ownerUid: string;
  shopName?: string;
  productName: string;
  brand?: string;
  category?: string;
  unit?: string;
  barcode?: string;
  barcodeNormalized?: string;
  sku?: string;
  skuNormalized?: string;
  barcodeFormat?: string;
  mrp?: number;
  saleRate?: number;
  photoUrl?: string;
  listed: boolean;
}

