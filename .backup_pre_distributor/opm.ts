export type UserRole = 'customer' | 'retailer' | 'admin';

export type AppScreen =
  | 'welcome'
  | 'customer-register'
  | 'retailer-register'
  | 'home'
  | 'nearby-shops'
  | 'shop-details'
  | 'projects'
  | 'add-material'
  | 'confirm-order'
  | 'track-order'
  | 'orders-list'
  | 'wallet'
  | 'profile'
  | 'rental-service'
  | 'admin-dashboard';

export const DEFAULT_BUILDING_CATEGORIES = [
  'Cement',
  'Bricks',
  'Steel',
  'Sand',
  'Aggregate',
  'Tiles',
] as const;

export type MaterialCategory = string;

export interface MaterialItem {
  id: string;
  shopId: string;
  ownerUid: string;
  type: MaterialCategory;
  name: string;
  company: string;
  unit: string;
  variant?: string;
  quantityLabel?: string;
  description?: string;
  purchaseRate: number;
  saleRate: number;
  stock: number;
  gstPercent: number;
  listed: boolean;
  photoUrl?: string;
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
  rating: number;
  reviewCount: number;
  distanceKm: number;
  straightLineKm?: number;
  roadDistanceKm?: number | null;
  durationMinutes?: number | null;
  routeStatus?: 'pending' | 'verified' | 'unavailable';
  routeError?: string;
  lat: number;
  lng: number;
  address: string;
  city: string;
  state: string;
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
  shopId: string;
  name: string;
  company: string;
  type: MaterialCategory;
  unit: string;
  pricePerUnit: number;
  gstPercent: number;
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
  }[];
  subtotal: number;
  gstAmount: number;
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
  type: 'new_order' | 'status_update' | 'payment' | 'kyc';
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
  address: string;
  state: string;
  district: string;
  tehsil: string;
  city: string;
  pincode: string;
  lat: number;
  lng: number;
  locationConfirmed?: boolean;
  photoUrl?: string;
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
  city: string;
  ward: string;
  pincode: string;
  houseNo: string;
  landmark: string;
  lat: number;
  lng: number;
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
}

export interface UserDirectoryRecord {
  uid: string;
  role: UserRole;
  fullName: string;
  mobile: string;
  email: string;
  city: string;
  district?: string;
  tehsil?: string;
  state?: string;
  address: string;
  pincode: string;
  lat: number;
  lng: number;
  locationConfirmed: boolean;
  shopId?: string;
  fatherName?: string;
  block?: string;
  bankAccount?: string;
  ifscCode?: string;
  photoUrl?: string;
}
