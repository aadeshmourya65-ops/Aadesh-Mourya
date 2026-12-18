import assert from 'node:assert/strict';
import {
  calculateOrderCommission,
  computeFinancialSummaryReport,
  getCurrentBillingMonth,
  RETAILER_SUBSCRIPTION_FEE_INR,
} from '../src/utils/adminFinance';
import {
  isDistributorEligibleForMatching,
  isShopEligibleForMatching,
} from '../src/utils/districtMatching';
import type { Distributor, Shop } from '../src/types/opm';

// 1. Financial commission rules: 1% on Stripe paid orders (not cancelled/rejected), 0% on COD
const stripePaid = calculateOrderCommission({
  id: 'OPG1001',
  paymentMethod: 'stripe',
  paymentStatus: 'paid',
  status: 'Delivered',
  totalAmount: 10000,
});
assert.equal(stripePaid.commissionEligible, true);
assert.equal(stripePaid.commissionRate, 0.01);
assert.equal(stripePaid.commissionAmount, 100);
assert.equal(stripePaid.netRetailerPayout, 9900);

const stripePending = calculateOrderCommission({
  id: 'OPG1002',
  paymentMethod: 'stripe',
  paymentStatus: 'pending',
  status: 'Order Placed',
  totalAmount: 5000,
});
assert.equal(stripePending.commissionEligible, false);
assert.equal(stripePending.commissionAmount, 0);

const stripeCancelled = calculateOrderCommission({
  id: 'OPG1003',
  paymentMethod: 'stripe',
  paymentStatus: 'paid',
  status: 'Cancelled',
  totalAmount: 8000,
});
assert.equal(stripeCancelled.commissionEligible, false);
assert.equal(stripeCancelled.commissionAmount, 0);

const codDelivered = calculateOrderCommission({
  id: 'OPG1004',
  paymentMethod: 'cod',
  paymentStatus: 'cod_due',
  status: 'Delivered',
  totalAmount: 15000,
});
assert.equal(codDelivered.commissionEligible, false);
assert.equal(codDelivered.commissionRate, 0);
assert.equal(codDelivered.commissionAmount, 0);
assert.equal(codDelivered.netRetailerPayout, 15000);

// 2. Aggregated Financial Summary + ₹199/mo Subscription calculations
const summary = computeFinancialSummaryReport(
  [
    {
      id: 'OPG1001',
      paymentMethod: 'stripe',
      paymentStatus: 'paid',
      status: 'Delivered',
      totalAmount: 10000,
      gstAmount: 1525,
      deliveryCharge: 100,
    },
    {
      id: 'OPG1003',
      paymentMethod: 'stripe',
      paymentStatus: 'paid',
      status: 'Cancelled',
      totalAmount: 8000,
      gstAmount: 1200,
      deliveryCharge: 50,
    },
    {
      id: 'OPG1004',
      paymentMethod: 'cod',
      paymentStatus: 'cod_due',
      status: 'Delivered',
      totalAmount: 15000,
      gstAmount: 2288,
      deliveryCharge: 150,
    },
    {
      id: 'OPG1005',
      paymentMethod: 'cod',
      paymentStatus: 'cod_due',
      status: 'Rejected',
      totalAmount: 4000,
      gstAmount: 600,
      deliveryCharge: 50,
    },
  ],
  [
    { status: 'active', planAmount: RETAILER_SUBSCRIPTION_FEE_INR },
    { status: 'active', planAmount: RETAILER_SUBSCRIPTION_FEE_INR },
    { status: 'due', planAmount: RETAILER_SUBSCRIPTION_FEE_INR },
    { status: 'paused', planAmount: RETAILER_SUBSCRIPTION_FEE_INR },
  ]
);

assert.equal(summary.totalOrdersCount, 4);
assert.equal(summary.completedOrdersCount, 2);
assert.equal(summary.cancelledOrRejectedCount, 2);
assert.equal(summary.grossMerchandiseValue, 25000);
assert.equal(summary.onlinePaidOrdersCount, 1);
assert.equal(summary.onlineCommissionEarned, 100);
assert.equal(summary.codCommissionEarned, 0);
assert.equal(summary.activeSubscriptionsCount, 2);
assert.equal(summary.dueSubscriptionsCount, 1);
assert.equal(summary.subscriptionRevenueCollected, 398);
assert.equal(summary.totalPlatformEarnings, 498);
assert.match(getCurrentBillingMonth(), /^\d{4}-\d{2}$/);

// 3. Account moderation status enforcement in B2B District + Category matching
const baseShop: Shop = {
  id: 'shop-1',
  ownerUid: 'u1',
  name: 'Test Shop',
  handle: 'test_shop',
  ownerName: 'Owner',
  verified: true,
  kycStatus: 'verified',
  rating: 4.8,
  reviewCount: 10,
  distanceKm: 2,
  lat: 28.36,
  lng: 79.43,
  address: 'Bareilly',
  city: 'Bareilly',
  district: 'Bareilly',
  state: 'Uttar Pradesh',
  pincode: '243001',
  gstNumber: 'GST',
  contact: '9999999999',
  inStock: true,
  accountStatus: 'active',
  deliveryBaseFee: 50,
  deliveryBaseKm: 5,
  deliveryExtraPerKm: 10,
  coverageAreaKm: 15,
  fare5Km: 50,
  fare10Km: 100,
  fare15Km: 150,
  rentalEnabled: true,
  minCharge: 50,
  maxCharge: 250,
  mapCoords: { x: 50, y: 50 },
  materials: [],
};

assert.equal(isShopEligibleForMatching(baseShop), true);
assert.equal(isShopEligibleForMatching({ ...baseShop, accountStatus: 'suspended' }), false);
assert.equal(isShopEligibleForMatching({ ...baseShop, accountStatus: 'deactivated' }), false);
assert.equal(isShopEligibleForMatching({ ...baseShop, inStock: false }), false);

const baseDist: Distributor = {
  id: 'dist-1',
  ownerUid: 'u2',
  fullName: 'Dist Owner',
  mobile: '9999999999',
  email: 'd@example.com',
  companyName: 'Dist Co',
  officeAddress: 'Bareilly',
  city: 'Bareilly',
  district: 'Bareilly',
  state: 'Uttar Pradesh',
  pincode: '243001',
  lat: 28.36,
  lng: 79.43,
  categories: ['cement'],
  verified: true,
  kycStatus: 'verified',
  active: true,
  accountStatus: 'active',
};

assert.equal(isDistributorEligibleForMatching(baseDist), true);
assert.equal(
  isDistributorEligibleForMatching({ ...baseDist, accountStatus: 'suspended' }),
  false
);
assert.equal(
  isDistributorEligibleForMatching({ ...baseDist, accountStatus: 'deactivated' }),
  false
);

console.log('ALL_ADMIN_DASHBOARD_UNIT_TESTS_PASSED');
