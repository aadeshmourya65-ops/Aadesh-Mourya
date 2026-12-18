import type { Order, RetailerSubscription } from '../types/opm';

export const RETAILER_SUBSCRIPTION_FEE_INR = 199;
export const ONLINE_PAYMENT_COMMISSION_RATE = 0.01; // 1% on Online (Stripe) payments
export const COD_PAYMENT_COMMISSION_RATE = 0; // 0% on Cash on Delivery orders

export interface OrderCommissionBreakdown {
  orderId: string;
  paymentMethod: 'stripe' | 'cod';
  paymentStatus: Order['paymentStatus'];
  orderStatus: Order['status'];
  grossAmount: number;
  commissionRate: number;
  commissionAmount: number;
  netRetailerPayout: number;
  commissionEligible: boolean;
}

export interface FinancialSummaryReport {
  totalOrdersCount: number;
  completedOrdersCount: number;
  cancelledOrRejectedCount: number;
  grossMerchandiseValue: number;
  totalGstCollected: number;
  totalDeliveryCharges: number;
  onlineOrdersCount: number;
  onlinePaidOrdersCount: number;
  onlinePaidGrossAmount: number;
  onlineCommissionEarned: number;
  codOrdersCount: number;
  codGrossAmount: number;
  codCommissionEarned: number;
  retailerSubscriptionMonthlyFee: number;
  activeSubscriptionsCount: number;
  dueSubscriptionsCount: number;
  subscriptionRevenueCollected: number;
  totalPlatformEarnings: number;
}

export function isCancelledOrRejectedOrder(status: Order['status']): boolean {
  return status === 'Cancelled' || status === 'Rejected';
}

export function isCompletedOrder(status: Order['status']): boolean {
  return status === 'Delivered';
}

export function calculateOrderCommission(order: Pick<Order, 'id' | 'paymentMethod' | 'paymentStatus' | 'status' | 'totalAmount'>): OrderCommissionBreakdown {
  const gross = Math.max(0, Number(order.totalAmount || 0));
  const cancelled = isCancelledOrRejectedOrder(order.status);

  if (order.paymentMethod === 'stripe') {
    const isPaid = order.paymentStatus === 'paid' && !cancelled;
    const commissionAmount = isPaid
      ? Math.round(gross * ONLINE_PAYMENT_COMMISSION_RATE * 100) / 100
      : 0;
    return {
      orderId: order.id,
      paymentMethod: 'stripe',
      paymentStatus: order.paymentStatus,
      orderStatus: order.status,
      grossAmount: gross,
      commissionRate: ONLINE_PAYMENT_COMMISSION_RATE,
      commissionAmount,
      netRetailerPayout: Math.round((gross - commissionAmount) * 100) / 100,
      commissionEligible: isPaid,
    };
  }

  return {
    orderId: order.id,
    paymentMethod: 'cod',
    paymentStatus: order.paymentStatus,
    orderStatus: order.status,
    grossAmount: gross,
    commissionRate: COD_PAYMENT_COMMISSION_RATE,
    commissionAmount: 0,
    netRetailerPayout: gross,
    commissionEligible: false,
  };
}

export function computeFinancialSummaryReport(
  orders: Array<
    Pick<
      Order,
      'id' | 'paymentMethod' | 'paymentStatus' | 'status' | 'totalAmount' | 'gstAmount' | 'deliveryCharge'
    >
  >,
  subscriptions: Array<Pick<RetailerSubscription, 'status' | 'planAmount'>> = []
): FinancialSummaryReport {
  let completedOrdersCount = 0;
  let cancelledOrRejectedCount = 0;
  let grossMerchandiseValue = 0;
  let totalGstCollected = 0;
  let totalDeliveryCharges = 0;

  let onlineOrdersCount = 0;
  let onlinePaidOrdersCount = 0;
  let onlinePaidGrossAmount = 0;
  let onlineCommissionEarned = 0;

  let codOrdersCount = 0;
  let codGrossAmount = 0;

  for (const order of orders) {
    const total = Math.max(0, Number(order.totalAmount || 0));
    const gst = Math.max(0, Number(order.gstAmount || 0));
    const delivery = Math.max(0, Number(order.deliveryCharge || 0));

    if (isCancelledOrRejectedOrder(order.status)) {
      cancelledOrRejectedCount += 1;
    } else {
      grossMerchandiseValue += total;
      totalGstCollected += gst;
      totalDeliveryCharges += delivery;
      if (isCompletedOrder(order.status)) {
        completedOrdersCount += 1;
      }
    }

    if (order.paymentMethod === 'stripe') {
      onlineOrdersCount += 1;
      const calc = calculateOrderCommission(order);
      if (calc.commissionEligible) {
        onlinePaidOrdersCount += 1;
        onlinePaidGrossAmount += total;
        onlineCommissionEarned += calc.commissionAmount;
      }
    } else {
      codOrdersCount += 1;
      if (!isCancelledOrRejectedOrder(order.status)) {
        codGrossAmount += total;
      }
    }
  }

  let activeSubscriptionsCount = 0;
  let dueSubscriptionsCount = 0;
  let subscriptionRevenueCollected = 0;

  for (const sub of subscriptions) {
    if (sub.status === 'active') {
      activeSubscriptionsCount += 1;
      subscriptionRevenueCollected += Math.max(
        0,
        Number(sub.planAmount || RETAILER_SUBSCRIPTION_FEE_INR)
      );
    } else if (sub.status === 'due') {
      dueSubscriptionsCount += 1;
    }
  }

  onlineCommissionEarned = Math.round(onlineCommissionEarned * 100) / 100;
  const totalPlatformEarnings =
    Math.round((onlineCommissionEarned + subscriptionRevenueCollected) * 100) / 100;

  return {
    totalOrdersCount: orders.length,
    completedOrdersCount,
    cancelledOrRejectedCount,
    grossMerchandiseValue: Math.round(grossMerchandiseValue * 100) / 100,
    totalGstCollected: Math.round(totalGstCollected * 100) / 100,
    totalDeliveryCharges: Math.round(totalDeliveryCharges * 100) / 100,
    onlineOrdersCount,
    onlinePaidOrdersCount,
    onlinePaidGrossAmount: Math.round(onlinePaidGrossAmount * 100) / 100,
    onlineCommissionEarned,
    codOrdersCount,
    codGrossAmount: Math.round(codGrossAmount * 100) / 100,
    codCommissionEarned: 0,
    retailerSubscriptionMonthlyFee: RETAILER_SUBSCRIPTION_FEE_INR,
    activeSubscriptionsCount,
    dueSubscriptionsCount,
    subscriptionRevenueCollected: Math.round(subscriptionRevenueCollected * 100) / 100,
    totalPlatformEarnings,
  };
}

export function getCurrentBillingMonth(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}
