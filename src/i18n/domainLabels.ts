import {
  CustomerComplaint,
  OrderStatus,
  ProjectItem,
  RetailerSubscription,
  UserRole,
  WholesaleOrderStatus,
} from '../types/opm';
import { SHOP_CATEGORIES, ShopCategoryDefinition } from '../utils/shopCategories';
import { LanguageCode } from './languages';
import { getActiveLanguage, translateByKey } from './LanguageContext';
import { getLocalizedValueFromBundle } from './localeRegistry';

export function translateOrderStatus(status: OrderStatus | string, lang?: LanguageCode): string {
  switch (status) {
    case 'Pending Acceptance':
      return translateByKey('status.pendingAcceptance', undefined, lang);
    case 'Order Placed':
      return translateByKey('status.placed', undefined, lang);
    case 'Accepted by Retailer':
      return translateByKey('status.accepted', undefined, lang);
    case 'Material Ready':
      return translateByKey('status.ready', undefined, lang);
    case 'Out for Delivery':
      return translateByKey('status.out', undefined, lang);
    case 'Delivered':
      return translateByKey('status.delivered', undefined, lang);
    case 'Rejected':
      return translateByKey('status.rejected', undefined, lang);
    case 'Cancelled':
      return translateByKey('status.cancelled', undefined, lang);
    default:
      return String(status);
  }
}

export function translateWholesaleOrderStatus(
  status: WholesaleOrderStatus | string,
  lang?: LanguageCode
): string {
  switch (status) {
    case 'New Order':
      return translateByKey('wsStatus.newOrder', undefined, lang);
    case 'Accepted':
      return translateByKey('wsStatus.accepted', undefined, lang);
    case 'Processing':
      return translateByKey('wsStatus.processing', undefined, lang);
    case 'Packed':
      return translateByKey('wsStatus.packed', undefined, lang);
    case 'Dispatched':
      return translateByKey('wsStatus.dispatched', undefined, lang);
    case 'Completed':
      return translateByKey('wsStatus.completed', undefined, lang);
    case 'Delivered':
      return translateByKey('wsStatus.delivered', undefined, lang);
    case 'Rejected':
      return translateByKey('wsStatus.rejected', undefined, lang);
    default:
      return String(status);
  }
}

export function translateTimelineStepLabel(
  key: string,
  fallback: string,
  lang?: LanguageCode
): string {
  switch (key) {
    case 'placed':
      return translateByKey('track.stepPlaced', undefined, lang);
    case 'accepted':
      return translateByKey('track.stepAccepted', undefined, lang);
    case 'ready':
      return translateByKey('track.stepReady', undefined, lang);
    case 'out':
      return translateByKey('track.stepOut', undefined, lang);
    case 'delivered':
      return translateByKey('track.stepDelivered', undefined, lang);
    case 'new':
      return translateByKey('wsStatus.newOrder', undefined, lang);
    case 'processing':
      return translateByKey('wsStatus.processing', undefined, lang);
    case 'packed':
      return translateByKey('wsStatus.packed', undefined, lang);
    case 'dispatched':
      return translateByKey('wsStatus.dispatched', undefined, lang);
    case 'completed':
      return translateByKey('wsStatus.completed', undefined, lang);
    default:
      return fallback;
  }
}

export function translateProjectStatus(status: ProjectItem['status'] | string, lang?: LanguageCode): string {
  switch (status) {
    case 'Active':
      return translateByKey('status.active', undefined, lang);
    case 'In Progress':
      return translateByKey('status.inProgress', undefined, lang);
    case 'Planning':
      return translateByKey('status.planning', undefined, lang);
    case 'Completed':
      return translateByKey('status.completed', undefined, lang);
    default:
      return String(status);
  }
}

export function translateRoleLabel(role: UserRole | string, lang?: LanguageCode): string {
  switch (role) {
    case 'retailer':
      return translateByKey('nav.retailer', undefined, lang);
    case 'distributor':
      return translateByKey('nav.distributor', undefined, lang);
    case 'admin':
      return translateByKey('nav.admin', undefined, lang);
    case 'customer':
    default:
      return translateByKey('nav.customer', undefined, lang);
  }
}

export function translateKycStatus(
  status?: 'verified' | 'pending' | 'rejected' | string,
  lang?: LanguageCode
): string {
  switch (status) {
    case 'verified':
      return translateByKey('admin.kycVerified', undefined, lang);
    case 'rejected':
      return translateByKey('admin.kycRejected', undefined, lang);
    case 'pending':
    default:
      return translateByKey('admin.kycPending', undefined, lang);
  }
}

export function translateAccountStatus(
  status?: 'active' | 'blocked' | 'deactivated' | 'suspended' | string,
  lang?: LanguageCode
): string {
  switch (status) {
    case 'suspended':
      return translateByKey('status.suspended', undefined, lang);
    case 'blocked':
      return translateByKey('status.blocked', undefined, lang);
    case 'deactivated':
      return translateByKey('status.deactivated', undefined, lang);
    case 'active':
    default:
      return translateByKey('status.active', undefined, lang);
  }
}

export function translateComplaintStatus(
  status: CustomerComplaint['status'] | string,
  lang?: LanguageCode
): string {
  switch (status) {
    case 'open':
    case 'Open':
      return translateByKey('complaintStatus.open', undefined, lang);
    case 'in_review':
    case 'In Progress':
      return translateByKey('complaintStatus.inProgress', undefined, lang);
    case 'resolved':
    case 'Resolved':
      return translateByKey('complaintStatus.resolved', undefined, lang);
    case 'Closed':
      return translateByKey('complaintStatus.closed', undefined, lang);
    default:
      return String(status);
  }
}

export function translateComplaintCategory(
  category: CustomerComplaint['category'] | string,
  lang?: LanguageCode
): string {
  switch (category) {
    case 'order':
      return translateByKey('orders.title', undefined, lang);
    case 'payment':
    case 'Payment Issue':
      return translateByKey('complaintCat.paymentIssue', undefined, lang);
    case 'quality':
    case 'Product Quality':
      return translateByKey('complaintCat.productQuality', undefined, lang);
    case 'delivery':
    case 'Delivery Delay':
      return translateByKey('complaintCat.deliveryDelay', undefined, lang);
    case 'account':
    case 'KYC / Verification':
      return translateByKey('complaintCat.kycVerification', undefined, lang);
    case 'App Issue':
      return translateByKey('complaintCat.appIssue', undefined, lang);
    case 'other':
    case 'Other':
      return translateByKey('complaintCat.other', undefined, lang);
    default:
      return String(category);
  }
}

export function translateSubscriptionStatus(
  status: RetailerSubscription['status'] | string,
  lang?: LanguageCode
): string {
  switch (status) {
    case 'active':
      return translateByKey('subStatus.active', undefined, lang);
    case 'due':
      return translateByKey('subStatus.due', undefined, lang);
    case 'paused':
      return translateByKey('subStatus.paused', undefined, lang);
    case 'waived':
      return translateByKey('subStatus.waived', undefined, lang);
    case 'expired':
      return translateByKey('subStatus.expired', undefined, lang);
    default:
      return String(status);
  }
}

export function translatePaymentStatusLabel(
  status?: 'paid' | 'pending' | 'cod' | 'cod_due' | 'refunded' | 'failed' | string,
  lang?: LanguageCode
): string {
  switch (status) {
    case 'paid':
      return translateByKey('payStatus.paid', undefined, lang);
    case 'pending':
      return translateByKey('payStatus.pending', undefined, lang);
    case 'cod_due':
      return translateByKey('payStatus.codDue', undefined, lang);
    case 'refunded':
      return translateByKey('payStatus.refunded', undefined, lang);
    case 'failed':
      return translateByKey('payStatus.failed', undefined, lang);
    case 'cod':
    default:
      return translateByKey('payStatus.cod', undefined, lang);
  }
}

export function translatePaymentMethodLabel(
  method?: 'stripe' | 'cod' | string,
  lang?: LanguageCode
): string {
  if (method === 'stripe') {
    return translateByKey('payMethod.stripe', undefined, lang);
  }
  return translateByKey('payMethod.cod', undefined, lang);
}

export function getLocalizedCategoryLabel(
  cat: Pick<ShopCategoryDefinition, 'nameEn'> & Partial<Pick<ShopCategoryDefinition, 'id' | 'nameHi'>>,
  lang?: LanguageCode
): { primary: string; secondary: string } {
  const effectiveLang = lang ?? getActiveLanguage();
  if (effectiveLang === 'hi' && cat.nameHi) {
    return { primary: cat.nameHi, secondary: '' };
  }
  if (effectiveLang !== 'en') {
    const catId =
      cat.id || SHOP_CATEGORIES.find((item) => item.nameEn === cat.nameEn)?.id || '';
    const translated =
      (catId && getLocalizedValueFromBundle(effectiveLang, 'categories', catId)) ||
      getLocalizedValueFromBundle(effectiveLang, 'categories', cat.nameEn) ||
      getLocalizedValueFromBundle(effectiveLang, 'phrases', cat.nameEn);
    if (translated) {
      return { primary: translated, secondary: '' };
    }
  }
  return { primary: cat.nameEn, secondary: '' };
}
