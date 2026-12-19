import {
  collection,
  collectionGroup,
  doc,
  DocumentReference,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  Unsubscribe,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  executeFirestoreWithRetry,
  extractFirestoreErrorCode,
  formatFirestorePermissionError,
  handleFirestoreError,
  isTargetIdCollisionError,
  OperationType,
  subscribeResilientSnapshot,
} from '../lib/firebase';
import { dispatchOrderPushNotification } from './fcmFirestoreService';
import {
  AdminAuditLog,
  CustomerComplaint,
  Distributor,
  DistributorProduct,
  MaterialItem,
  Order,
  OrderStatus,
  RetailerSubscription,
  Shop,
  UserDirectoryRecord,
} from '../types/opm';
import { RETAILER_SUBSCRIPTION_FEE_INR } from '../utils/adminFinance';
import { normalizeCategoryIds, resolveCategoryLabels } from '../utils/districtMatching';

const cleanString = (val: unknown, maxLen: number): string =>
  String(val ?? '').trim().slice(0, maxLen);

const cleanId = (val: string): string => {
  const sanitized = String(val || '')
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 128);
  return sanitized || `id_${Date.now()}`;
};

function formatTs(ts: unknown): string {
  const rec = ts as { toDate?: () => Date } | undefined;
  if (rec?.toDate) {
    return rec.toDate().toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return 'Just now';
}

function getTsMillis(ts: unknown): number {
  const rec = ts as { toMillis?: () => number; toDate?: () => Date } | undefined;
  if (rec?.toMillis) return rec.toMillis();
  if (rec?.toDate) return rec.toDate().getTime();
  return 0;
}

export async function logAdminAction(params: {
  action: string;
  targetType: AdminAuditLog['targetType'];
  targetId: string;
  summary: string;
  details?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const logId = cleanId(`audit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  try {
    const payload: Record<string, unknown> = {
      id: logId,
      adminUid: cleanId(user.uid),
      adminEmail: cleanString(user.email || 'aadeshmourya65@gmail.com', 120),
      action: cleanString(params.action, 80) || 'admin_action',
      targetType: params.targetType,
      targetId: cleanId(params.targetId),
      summary: cleanString(params.summary, 250) || 'Admin update',
      createdAt: serverTimestamp(),
    };
    if (params.details && params.details.trim()) {
      payload.details = cleanString(params.details, 500);
    }
    await setDoc(doc(db, 'adminAuditLogs', logId), payload);
  } catch (err) {
    console.warn('Admin audit log write skipped:', err);
  }
}

async function sendAdminNotificationSafe(params: {
  recipientUid: string;
  recipientRole?: 'customer' | 'retailer' | 'distributor' | 'admin';
  orderOrTargetId: string;
  shopId: string;
  title: string;
  body: string;
  type: 'kyc' | 'status_update' | 'subscription' | 'complaint';
}) {
  const sender = auth.currentUser;
  if (!sender || !params.recipientUid) return;
  const notifId = cleanId(`notif_adm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  try {
    const safeTitle = cleanString(params.title, 118);
    const safeBody = cleanString(params.body, 295);
    await setDoc(doc(db, 'notifications', notifId), {
      id: notifId,
      recipientUid: cleanId(params.recipientUid),
      senderUid: cleanId(sender.uid),
      orderId: cleanId(params.orderOrTargetId),
      shopId: cleanId(params.shopId || 'platform'),
      title: safeTitle,
      body: safeBody,
      type: params.type,
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    void dispatchOrderPushNotification({
      recipientUid: cleanId(params.recipientUid),
      recipientRole: params.recipientRole || 'customer',
      title: safeTitle,
      body: safeBody,
      orderId: cleanId(params.orderOrTargetId),
      shopId: cleanId(params.shopId || 'platform'),
      type: params.type,
    });
  } catch (err) {
    console.warn('Admin notification delivery warning:', err);
  }
}

export async function adminUpdateShopModeration(
  shop: Shop,
  patch: {
    verified?: boolean;
    kycStatus?: Shop['kycStatus'];
    accountStatus?: 'active' | 'deactivated' | 'suspended';
    inStock?: boolean;
    adminNote?: string;
  }
): Promise<void> {
  const safeShopId = cleanId(shop.id);
  const path = `shops/${safeShopId}`;
  try {
    const updateBody: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.verified !== undefined) updateBody.verified = Boolean(patch.verified);
    if (patch.kycStatus !== undefined) updateBody.kycStatus = patch.kycStatus;
    if (patch.accountStatus !== undefined) updateBody.accountStatus = patch.accountStatus;
    if (patch.inStock !== undefined) updateBody.inStock = Boolean(patch.inStock);
    if (patch.adminNote !== undefined) updateBody.adminNote = cleanString(patch.adminNote, 300);

    await executeFirestoreWithRetry(
      () => updateDoc(doc(db, 'shops', safeShopId), updateBody),
      {
        operationKey: `adminShopMod:${safeShopId}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 20000,
        confirmTimeoutMs: 22000,
      }
    );

    const statusSummary =
      patch.accountStatus === 'suspended'
        ? `Suspended retailer shop "${shop.name}"`
        : patch.accountStatus === 'deactivated'
          ? `Deactivated retailer shop "${shop.name}"`
          : patch.verified === true
            ? `Approved KYC & activated shop "${shop.name}"`
            : patch.kycStatus === 'rejected'
              ? `Rejected KYC for shop "${shop.name}"`
              : `Updated shop moderation for "${shop.name}"`;

    await logAdminAction({
      action: patch.accountStatus
        ? `shop_${patch.accountStatus}`
        : `shop_kyc_${patch.kycStatus || 'updated'}`,
      targetType: 'shop',
      targetId: safeShopId,
      summary: statusSummary,
      details: patch.adminNote ? cleanString(patch.adminNote, 500) : undefined,
    });

    if (shop.ownerUid) {
      await sendAdminNotificationSafe({
        recipientUid: shop.ownerUid,
        recipientRole: 'retailer',
        orderOrTargetId: safeShopId,
        shopId: safeShopId,
        title:
          patch.accountStatus === 'suspended'
            ? `Shop Suspended: ${shop.name}`
            : patch.verified
              ? `Shop Approved: ${shop.name}`
              : patch.kycStatus === 'rejected'
                ? `Shop KYC Rejected: ${shop.name}`
                : `Shop Status Updated: ${shop.name}`,
        body:
          patch.accountStatus === 'suspended'
            ? 'Admin temporarily suspended your shop visibility. Contact support for review.'
            : patch.verified
              ? 'Your shop KYC is approved and live in Customer 15 KM discovery!'
              : patch.kycStatus === 'rejected'
                ? 'Your shop KYC was rejected. Please review documents and resubmit.'
                : `Shop status updated (${patch.accountStatus || patch.kycStatus || 'active'}).`,
        type: 'kyc',
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminUpdateUserAccountStatus(
  user: UserDirectoryRecord,
  accountStatus: 'active' | 'deactivated' | 'blocked',
  adminNote?: string
): Promise<void> {
  const safeUid = cleanId(user.uid);
  const path = `users/${safeUid}`;
  try {
    const updateBody: Record<string, unknown> = {
      accountStatus,
      updatedAt: serverTimestamp(),
    };
    if (adminNote !== undefined) {
      updateBody.adminNote = cleanString(adminNote, 300);
    }
    await executeFirestoreWithRetry(
      () => updateDoc(doc(db, 'users', safeUid), updateBody),
      {
        operationKey: `adminUserStatus:${safeUid}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 20000,
        confirmTimeoutMs: 22000,
      }
    );

    await logAdminAction({
      action: `user_${accountStatus}`,
      targetType: 'user',
      targetId: safeUid,
      summary: `${accountStatus.toUpperCase()} user "${user.fullName || user.email || safeUid}" (${user.role})`,
      details: adminNote ? cleanString(adminNote, 500) : undefined,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminUpdateDistributorManagement(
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
): Promise<void> {
  const safeDistId = cleanId(distributor.id);
  const path = `distributors/${safeDistId}`;
  try {
    const updateBody: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.verified !== undefined) updateBody.verified = Boolean(patch.verified);
    if (patch.kycStatus !== undefined) updateBody.kycStatus = patch.kycStatus;
    if (patch.active !== undefined) updateBody.active = Boolean(patch.active);
    if (patch.accountStatus !== undefined) updateBody.accountStatus = patch.accountStatus;
    if (patch.state !== undefined) updateBody.state = cleanString(patch.state, 80);
    if (patch.district !== undefined) updateBody.district = cleanString(patch.district, 80);
    if (patch.city !== undefined) updateBody.city = cleanString(patch.city, 80);
    if (patch.officeAddress !== undefined) updateBody.officeAddress = cleanString(patch.officeAddress, 300);
    if (patch.pincode !== undefined) updateBody.pincode = cleanString(patch.pincode, 12);
    if (patch.adminNote !== undefined) updateBody.adminNote = cleanString(patch.adminNote, 300);
    if (patch.categories !== undefined) {
      const normalized = normalizeCategoryIds(patch.categories);
      if (normalized.length > 0) {
        updateBody.categories = normalized.slice(0, 20);
        updateBody.categoryLabels = resolveCategoryLabels(normalized).slice(0, 20);
      }
    }

    await executeFirestoreWithRetry(
      () => updateDoc(doc(db, 'distributors', safeDistId), updateBody),
      {
        operationKey: `adminDistMgmt:${safeDistId}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 20000,
        confirmTimeoutMs: 22000,
      }
    );

    await logAdminAction({
      action: patch.accountStatus
        ? `distributor_${patch.accountStatus}`
        : patch.categories || patch.district
          ? 'distributor_profile_edit'
          : `distributor_kyc_${patch.kycStatus || 'updated'}`,
      targetType: 'distributor',
      targetId: safeDistId,
      summary: `Updated distributor "${distributor.companyName}" (${patch.district || distributor.district})`,
      details: patch.adminNote ? cleanString(patch.adminNote, 500) : undefined,
    });

    if (distributor.ownerUid && (patch.verified !== undefined || patch.kycStatus !== undefined || patch.accountStatus !== undefined)) {
      await sendAdminNotificationSafe({
        recipientUid: distributor.ownerUid,
        recipientRole: 'distributor',
        orderOrTargetId: safeDistId,
        shopId: safeDistId,
        title:
          patch.accountStatus === 'suspended'
            ? `Distributor Suspended: ${distributor.companyName}`
            : patch.verified
              ? `Distributor Approved: ${distributor.companyName}`
              : `Distributor Status Updated`,
        body:
          patch.verified
            ? `Your wholesale distributor account is live for ${patch.district || distributor.district} retailers!`
            : `Admin updated your distributor account status (${patch.accountStatus || patch.kycStatus || 'updated'}).`,
        type: 'kyc',
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminUpdateOrderStatus(
  order: Order,
  nextStatus: OrderStatus,
  note?: string
): Promise<void> {
  const safeOrderId = cleanId(order.id);
  const path = `orders/${safeOrderId}`;
  try {
    const statusOrder = [
      'Order Placed',
      'Accepted by Retailer',
      'Material Ready',
      'Out for Delivery',
      'Delivered',
    ];
    const targetIdx = statusOrder.indexOf(nextStatus);
    const nowLabel = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const nextTimeline = (order.timeline || []).slice(0, 5).map((step, idx) => {
      if (nextStatus === 'Cancelled' || nextStatus === 'Rejected') {
        return { ...step, active: false };
      }
      if (targetIdx >= 0) {
        return {
          ...step,
          completed: idx <= targetIdx,
          active: idx === targetIdx,
          timestamp: idx === targetIdx ? nowLabel : step.timestamp,
        };
      }
      return step;
    });

    const updateBody: Record<string, unknown> = {
      status: nextStatus,
      timeline: nextTimeline,
      liveTrackingActive: nextStatus === 'Out for Delivery',
      updatedAt: serverTimestamp(),
    };
    if (nextStatus === 'Cancelled' && order.paymentMethod === 'stripe' && order.paymentStatus === 'paid') {
      updateBody.paymentStatus = 'refunded';
    }

    await executeFirestoreWithRetry(
      () => updateDoc(doc(db, 'orders', safeOrderId), updateBody),
      {
        operationKey: `adminOrderStatus:${safeOrderId}:${nextStatus}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 20000,
        confirmTimeoutMs: 22000,
      }
    );

    await logAdminAction({
      action: `order_${nextStatus.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      targetType: 'order',
      targetId: safeOrderId,
      summary: `Admin changed order ${safeOrderId} status from "${order.status}" to "${nextStatus}"`,
      details: note ? cleanString(note, 500) : undefined,
    });

    if (order.customerUid) {
      await sendAdminNotificationSafe({
        recipientUid: order.customerUid,
        orderOrTargetId: safeOrderId,
        shopId: order.shopId,
        title: `Admin Order Update ${safeOrderId}: ${nextStatus}`,
        body: note
          ? `${nextStatus} · ${cleanString(note, 180)}`
          : `Platform Admin updated order ${safeOrderId} status to "${nextStatus}".`,
        type: 'status_update',
      });
    }
    if (order.retailerUid) {
      await sendAdminNotificationSafe({
        recipientUid: order.retailerUid,
        recipientRole: 'retailer',
        orderOrTargetId: safeOrderId,
        shopId: order.shopId,
        title: `Admin Order Update ${safeOrderId}: ${nextStatus}`,
        body: `Platform Admin updated order ${safeOrderId} to "${nextStatus}".`,
        type: 'status_update',
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminUpsertRetailerSubscription(params: {
  shop: Shop;
  billingMonth: string;
  status: RetailerSubscription['status'];
  paymentMode: RetailerSubscription['paymentMode'];
  planAmount?: number;
  note?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin authentication required.');
  const safeShopId = cleanId(params.shop.id);
  const safeMonth = /^\d{4}-\d{2}$/.test(params.billingMonth)
    ? params.billingMonth
    : new Date().toISOString().slice(0, 7);
  const subId = cleanId(`sub_${safeShopId}_${safeMonth}`);
  const path = `retailerSubscriptions/${subId}`;

  try {
    const ref = doc(db, 'retailerSubscriptions', subId);
    const existing = await getDoc(ref);
    const planAmount = Math.max(0, Math.min(100000, Number(params.planAmount ?? RETAILER_SUBSCRIPTION_FEE_INR)));
    const paidLabel =
      params.status === 'active'
        ? new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
        : '';

    const payload: Record<string, unknown> = {
      id: subId,
      shopId: safeShopId,
      shopName: cleanString(params.shop.name, 120) || 'OPM MART Retailer',
      retailerUid: cleanId(params.shop.ownerUid),
      ownerName: cleanString(params.shop.ownerName, 100) || 'Retailer',
      mobile: cleanString(params.shop.contact, 24),
      planAmount,
      billingMonth: safeMonth,
      status: params.status,
      paymentMode: params.paymentMode,
      paidAtLabel: paidLabel,
      note: cleanString(params.note || '', 300),
      updatedByAdminUid: cleanId(user.uid),
      updatedAt: serverTimestamp(),
    };

    await executeFirestoreWithRetry(
      async () => {
        if (!existing.exists()) {
          await setDoc(ref, {
            ...payload,
            createdAt: serverTimestamp(),
          });
        } else {
          await updateDoc(ref, {
            ...payload,
            createdAt: existing.data()?.createdAt || serverTimestamp(),
          });
        }
      },
      {
        operationKey: `adminSub:${subId}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 20000,
        confirmTimeoutMs: 22000,
      }
    );

    await logAdminAction({
      action: `subscription_${params.status}`,
      targetType: 'subscription',
      targetId: subId,
      summary: `Marked ₹${planAmount} subscription for "${params.shop.name}" (${safeMonth}) as ${params.status.toUpperCase()}`,
      details: params.note ? cleanString(params.note, 500) : undefined,
    });

    if (params.shop.ownerUid) {
      await sendAdminNotificationSafe({
        recipientUid: params.shop.ownerUid,
        recipientRole: 'retailer',
        orderOrTargetId: subId,
        shopId: safeShopId,
        title: `Subscription ${safeMonth}: ${params.status.toUpperCase()}`,
        body:
          params.status === 'active'
            ? `Your ₹${planAmount}/mo OPM MART Retailer plan for ${safeMonth} is marked PAID (${params.paymentMode.toUpperCase()}).`
            : `Your ₹${planAmount}/mo OPM MART Retailer plan for ${safeMonth} status is ${params.status.toUpperCase()}.`,
        type: 'subscription',
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function createSupportComplaint(params: {
  complaintId?: string;
  userRole: 'customer' | 'retailer' | 'distributor';
  userName: string;
  userPhone?: string;
  shopId?: string;
  shopName?: string;
  orderId?: string;
  category: CustomerComplaint['category'];
  subject: string;
  message: string;
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in before submitting a support ticket.');
  const complaintId = cleanId(
    params.complaintId || `cmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  );
  const path = `complaints/${complaintId}`;

  try {
    const payload: Record<string, unknown> = {
      id: complaintId,
      userUid: cleanId(user.uid),
      userRole: params.userRole,
      userName: cleanString(params.userName, 100) || 'OPM MART User',
      category: params.category,
      subject: cleanString(params.subject, 120) || 'Support Request',
      message: cleanString(params.message, 600),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.userPhone?.trim()) payload.userPhone = cleanString(params.userPhone, 24);
    if (params.shopId?.trim()) payload.shopId = cleanId(params.shopId);
    if (params.shopName?.trim()) payload.shopName = cleanString(params.shopName, 120);
    if (params.orderId?.trim()) payload.orderId = cleanId(params.orderId);

    const complaintRef = doc(db, 'complaints', complaintId);
    let hasAttemptedCreate = false;
    await executeFirestoreWithRetry(
      async () => {
        if (hasAttemptedCreate) {
          const existingOnRetry = await getDocFromServer(complaintRef).catch(() => null);
          if (existingOnRetry?.exists()) return;
        }
        hasAttemptedCreate = true;
        await setDoc(complaintRef, payload);
      },
      {
        operationKey: `createComplaint:${complaintId}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 20000,
        confirmTimeoutMs: 22000,
        verifyServerWritten: async () => {
          const snap = await getDocFromServer(complaintRef);
          return snap.exists();
        },
      }
    );
    void dispatchOrderPushNotification({
      recipientUid: 'admin',
      recipientRole: 'admin',
      title: cleanString(`New Support Ticket: ${params.subject}`, 118),
      body: cleanString(
        `${params.userName || 'OPM MART User'} (${params.userRole}): ${params.message}`,
        295
      ),
      orderId: cleanId(params.orderId || complaintId),
      shopId: params.shopId ? cleanId(params.shopId) : 'platform',
      type: 'complaint',
    });
    return complaintId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function adminResolveComplaint(
  complaint: CustomerComplaint,
  nextStatus: CustomerComplaint['status'],
  adminResponse: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin authentication required.');
  const safeId = cleanId(complaint.id);
  const path = `complaints/${safeId}`;
  try {
    await executeFirestoreWithRetry(
      () =>
        updateDoc(doc(db, 'complaints', safeId), {
          status: nextStatus,
          adminResponse: cleanString(adminResponse, 500),
          resolvedByUid: cleanId(user.uid),
          updatedAt: serverTimestamp(),
        }),
      {
        operationKey: `adminComplaint:${safeId}:${nextStatus}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 20000,
        confirmTimeoutMs: 22000,
      }
    );

    await logAdminAction({
      action: `complaint_${nextStatus}`,
      targetType: 'complaint',
      targetId: safeId,
      summary: `Marked complaint "${complaint.subject}" as ${nextStatus.toUpperCase()}`,
      details: cleanString(adminResponse, 500),
    });

    if (complaint.userUid) {
      await sendAdminNotificationSafe({
        recipientUid: complaint.userUid,
        recipientRole: complaint.userRole || 'customer',
        orderOrTargetId: complaint.orderId || safeId,
        shopId: complaint.shopId || 'platform',
        title: `Support Ticket ${nextStatus === 'resolved' ? 'Resolved' : 'Updated'}`,
        body: cleanString(adminResponse || `Ticket "${complaint.subject}" is now ${nextStatus}.`, 290),
        type: 'complaint',
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeToRetailerSubscriptionsAdmin(
  onData: (items: RetailerSubscription[]) => void,
  onError?: (errMsg: string) => void
): Unsubscribe {
  return subscribeResilientSnapshot(
    query(collection(db, 'retailerSubscriptions'), limit(500)),
    (snap) => {
      const list: RetailerSubscription[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          shopId: String(data.shopId || ''),
          shopName: String(data.shopName || ''),
          retailerUid: String(data.retailerUid || ''),
          ownerName: String(data.ownerName || ''),
          mobile: data.mobile ? String(data.mobile) : undefined,
          planAmount: Number(data.planAmount ?? RETAILER_SUBSCRIPTION_FEE_INR),
          billingMonth: String(data.billingMonth || ''),
          status: (data.status as RetailerSubscription['status']) || 'due',
          paymentMode: (data.paymentMode as RetailerSubscription['paymentMode']) || 'upi',
          paidAtLabel: data.paidAtLabel ? String(data.paidAtLabel) : undefined,
          note: data.note ? String(data.note) : undefined,
          updatedByAdminUid: data.updatedByAdminUid ? String(data.updatedByAdminUid) : undefined,
          createdAtLabel: formatTs(data.createdAt),
        };
      });
      onError?.('');
      onData(list);
    },
    (err) => {
      console.error('Admin subscriptions listener error:', err);
      onError?.(formatFirestorePermissionError(err));
    }
  );
}

export function subscribeToComplaintsAdmin(
  onData: (items: CustomerComplaint[]) => void,
  onError?: (errMsg: string) => void
): Unsubscribe {
  return subscribeResilientSnapshot(
    query(collection(db, 'complaints'), limit(300)),
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            ts: getTsMillis(data.createdAt),
            item: {
              id: String(data.id || d.id),
              userUid: String(data.userUid || ''),
              userRole: (data.userRole as CustomerComplaint['userRole']) || 'customer',
              userName: String(data.userName || ''),
              userPhone: data.userPhone ? String(data.userPhone) : undefined,
              shopId: data.shopId ? String(data.shopId) : undefined,
              shopName: data.shopName ? String(data.shopName) : undefined,
              orderId: data.orderId ? String(data.orderId) : undefined,
              category: (data.category as CustomerComplaint['category']) || 'other',
              subject: String(data.subject || ''),
              message: String(data.message || ''),
              status: (data.status as CustomerComplaint['status']) || 'open',
              adminResponse: data.adminResponse ? String(data.adminResponse) : undefined,
              resolvedByUid: data.resolvedByUid ? String(data.resolvedByUid) : undefined,
              createdAtLabel: formatTs(data.createdAt),
            } satisfies CustomerComplaint,
          };
        })
        .sort((a, b) => b.ts - a.ts)
        .map((x) => x.item);
      onError?.('');
      onData(list);
    },
    (err) => {
      console.error('Admin complaints listener error:', err);
      onError?.(formatFirestorePermissionError(err));
    }
  );
}

export function subscribeToAdminAuditLogs(
  onData: (items: AdminAuditLog[]) => void,
  onError?: (errMsg: string) => void
): Unsubscribe {
  return subscribeResilientSnapshot(
    query(collection(db, 'adminAuditLogs'), limit(200)),
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            ts: getTsMillis(data.createdAt),
            item: {
              id: String(data.id || d.id),
              adminUid: String(data.adminUid || ''),
              adminEmail: String(data.adminEmail || ''),
              action: String(data.action || ''),
              targetType: (data.targetType as AdminAuditLog['targetType']) || 'system',
              targetId: String(data.targetId || ''),
              summary: String(data.summary || ''),
              details: data.details ? String(data.details) : undefined,
              createdAtLabel: formatTs(data.createdAt),
            } satisfies AdminAuditLog,
          };
        })
        .sort((a, b) => b.ts - a.ts)
        .map((x) => x.item);
      onError?.('');
      onData(list);
    },
    (err) => {
      console.error('Admin audit logs listener error:', err);
      onError?.(formatFirestorePermissionError(err));
    }
  );
}

export function subscribeToAllMaterialsAdmin(
  shops: Shop[],
  onMaterials: (items: MaterialItem[]) => void,
  onError?: (errMsg: string) => void
): Unsubscribe {
  let disposed = false;
  let fallbackUnsubs: Unsubscribe[] = [];

  const mapMat = (d: { id: string; data: () => Record<string, unknown> }, fallbackShopId = ''): MaterialItem => {
    const data = d.data();
    return {
      id: String(data.id || d.id),
      shopId: String(data.shopId || fallbackShopId),
      ownerUid: String(data.ownerUid || ''),
      type: String(data.type || 'General'),
      name: String(data.name || ''),
      company: String(data.company || ''),
      unit: String(data.unit || 'Piece'),
      variant: data.variant ? String(data.variant) : undefined,
      quantityLabel: data.quantityLabel ? String(data.quantityLabel) : undefined,
      description: data.description ? String(data.description) : undefined,
      purchaseRate: Number(data.purchaseRate || 0),
      saleRate: Number(data.saleRate || 0),
      basePrice: data.basePrice !== undefined ? Number(data.basePrice) : undefined,
      gstAmount: data.gstAmount !== undefined ? Number(data.gstAmount) : undefined,
      finalPrice: data.finalPrice !== undefined ? Number(data.finalPrice) : undefined,
      gstMode:
        data.gstMode === 'inclusive' || data.gstMode === 'exclusive'
          ? data.gstMode
          : undefined,
      gstInclusive: data.gstInclusive !== undefined ? Boolean(data.gstInclusive) : undefined,
      gstClassification: data.gstClassification ? String(data.gstClassification) : undefined,
      hsnCode: data.hsnCode ? String(data.hsnCode) : undefined,
      stock: Number(data.stock || 0),
      gstPercent: Number(data.gstPercent || 0),
      listed: Boolean(data.listed),
      photoUrl: data.photoUrl ? String(data.photoUrl) : undefined,
    };
  };

  const unsubCg = subscribeResilientSnapshot(
    query(collectionGroup(db, 'materials'), limit(1000)),
    (snap) => {
      if (disposed) return;
      onError?.('');
      onMaterials(snap.docs.map((d) => mapMat(d)));
    },
    (err) => {
      if (disposed) return;
      const errCode = extractFirestoreErrorCode(err);
      const shouldFallback =
        !isTargetIdCollisionError(err) &&
        (errCode === 'failed-precondition' || errCode === 'permission-denied');
      onError?.(formatFirestorePermissionError(err));
      if (!shouldFallback) {
        return;
      }
      console.warn('Admin collectionGroup materials fallback triggered:', err);
      // Fallback: read per shop subcollection directly (capped to prevent watch-stream storms)
      const byShop = new Map<string, MaterialItem[]>();
      fallbackUnsubs.forEach((u) => u());
      fallbackUnsubs = shops.slice(0, 40).map((s) =>
        subscribeResilientSnapshot(
          query(collection(db, 'shops', cleanId(s.id), 'materials'), limit(200)),
          (snap) => {
            if (disposed) return;
            onError?.('');
            byShop.set(s.id, snap.docs.map((d) => mapMat(d, s.id)));
            onMaterials(Array.from(byShop.values()).flat());
          },
          () => undefined
        )
      );
    }
  );

  return () => {
    disposed = true;
    unsubCg();
    fallbackUnsubs.forEach((u) => u());
  };
}

export function subscribeToAllDistributorProductsAdmin(
  distributors: Distributor[],
  onProducts: (items: DistributorProduct[]) => void,
  onError?: (errMsg: string) => void
): Unsubscribe {
  let disposed = false;
  let fallbackUnsubs: Unsubscribe[] = [];

  const mapProd = (
    d: { id: string; data: () => Record<string, unknown> },
    fallbackDistId = ''
  ): DistributorProduct => {
    const data = d.data();
    return {
      id: String(data.id || d.id),
      distributorId: String(data.distributorId || fallbackDistId),
      ownerUid: String(data.ownerUid || ''),
      categoryId: String(data.categoryId || 'other'),
      categoryLabel: String(data.categoryLabel || 'Other'),
      name: String(data.name || ''),
      brand: data.brand ? String(data.brand) : '',
      unit: String(data.unit || 'Piece'),
      minOrderQty: data.minOrderQty !== undefined ? Number(data.minOrderQty) : 1,
      wholesalePrice: Number(data.wholesalePrice || 0),
      basePrice: data.basePrice !== undefined ? Number(data.basePrice) : undefined,
      gstAmount: data.gstAmount !== undefined ? Number(data.gstAmount) : undefined,
      finalPrice: data.finalPrice !== undefined ? Number(data.finalPrice) : undefined,
      gstMode:
        data.gstMode === 'inclusive' || data.gstMode === 'exclusive'
          ? data.gstMode
          : undefined,
      gstInclusive: data.gstInclusive !== undefined ? Boolean(data.gstInclusive) : undefined,
      gstClassification: data.gstClassification ? String(data.gstClassification) : undefined,
      hsnCode: data.hsnCode ? String(data.hsnCode) : undefined,
      stock: Number(data.stock || 0),
      gstPercent: Number(data.gstPercent ?? 18),
      description: data.description ? String(data.description) : '',
      photoUrl: data.photoUrl ? String(data.photoUrl) : undefined,
      listed: data.listed === undefined ? true : Boolean(data.listed),
    };
  };

  const unsubCg = subscribeResilientSnapshot(
    query(collectionGroup(db, 'products'), limit(1000)),
    (snap) => {
      if (disposed) return;
      onError?.('');
      onProducts(snap.docs.map((d) => mapProd(d)));
    },
    (err) => {
      if (disposed) return;
      const errCode = extractFirestoreErrorCode(err);
      const shouldFallback =
        !isTargetIdCollisionError(err) &&
        (errCode === 'failed-precondition' || errCode === 'permission-denied');
      onError?.(formatFirestorePermissionError(err));
      if (!shouldFallback) {
        return;
      }
      console.warn('Admin collectionGroup distributor products fallback triggered:', err);
      const byDist = new Map<string, DistributorProduct[]>();
      fallbackUnsubs.forEach((u) => u());
      fallbackUnsubs = distributors.slice(0, 40).map((dist) =>
        subscribeResilientSnapshot(
          query(collection(db, 'distributors', cleanId(dist.id), 'products'), limit(200)),
          (snap) => {
            if (disposed) return;
            onError?.('');
            byDist.set(dist.id, snap.docs.map((d) => mapProd(d, dist.id)));
            onProducts(Array.from(byDist.values()).flat());
          },
          () => undefined
        )
      );
    }
  );

  return () => {
    disposed = true;
    unsubCg();
    fallbackUnsubs.forEach((u) => u());
  };
}

export async function fetchAllShopMaterialsOnce(shopId: string): Promise<MaterialItem[]> {
  const safeShopId = cleanId(shopId);
  try {
    const snap = await getDocs(query(collection(db, 'shops', safeShopId, 'materials'), limit(500)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        shopId: String(data.shopId || safeShopId),
        ownerUid: String(data.ownerUid || ''),
        type: String(data.type || 'General'),
        name: String(data.name || ''),
        company: String(data.company || ''),
        unit: String(data.unit || 'Piece'),
        variant: data.variant ? String(data.variant) : undefined,
        quantityLabel: data.quantityLabel ? String(data.quantityLabel) : undefined,
        description: data.description ? String(data.description) : undefined,
        purchaseRate: Number(data.purchaseRate || 0),
        saleRate: Number(data.saleRate || 0),
        basePrice: data.basePrice !== undefined ? Number(data.basePrice) : undefined,
        gstAmount: data.gstAmount !== undefined ? Number(data.gstAmount) : undefined,
        finalPrice: data.finalPrice !== undefined ? Number(data.finalPrice) : undefined,
        gstMode:
          data.gstMode === 'inclusive' || data.gstMode === 'exclusive'
            ? data.gstMode
            : undefined,
        gstInclusive: data.gstInclusive !== undefined ? Boolean(data.gstInclusive) : undefined,
        gstClassification: data.gstClassification ? String(data.gstClassification) : undefined,
        hsnCode: data.hsnCode ? String(data.hsnCode) : undefined,
        stock: Number(data.stock || 0),
        gstPercent: Number(data.gstPercent || 0),
        listed: Boolean(data.listed),
        photoUrl: data.photoUrl ? String(data.photoUrl) : undefined,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `shops/${safeShopId}/materials`);
  }
}

export interface PlatformResetSummary {
  shops: number;
  materials: number;
  distributors: number;
  distributorProducts: number;
  orders: number;
  wholesaleOrders: number;
  users: number;
  notifications: number;
  projects: number;
  walletTransactions: number;
  retailerSubscriptions: number;
  complaints: number;
  adminAuditLogs: number;
  totalDeleted: number;
}

const PROTECTED_ADMIN_EMAIL = 'aadeshmourya65@gmail.com';

async function deleteDocRefsInBatches(refs: DocumentReference[]): Promise<number> {
  if (refs.length === 0) return 0;
  let deleted = 0;
  const CHUNK_SIZE = 350;
  for (let i = 0; i < refs.length; i += CHUNK_SIZE) {
    const chunk = refs.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    chunk.forEach((ref) => batch.delete(ref));
    await batch.commit();
    deleted += chunk.length;
  }
  return deleted;
}

/**
 * Permanently removes all demo/test records across Firestore collections while strictly
 * preserving Firebase project setup, rules, admins collection, and the verified Admin user.
 */
export async function resetPlatformDemoData(
  currentAdminUid: string,
  adminEmail?: string
): Promise<PlatformResetSummary> {
  const user = auth.currentUser;
  if (!user || (user.email || '').toLowerCase() !== PROTECTED_ADMIN_EMAIL) {
    throw new Error(`Only verified Admin (${PROTECTED_ADMIN_EMAIL}) can execute a full platform reset.`);
  }

  const summary: PlatformResetSummary = {
    shops: 0,
    materials: 0,
    distributors: 0,
    distributorProducts: 0,
    orders: 0,
    wholesaleOrders: 0,
    users: 0,
    notifications: 0,
    projects: 0,
    walletTransactions: 0,
    retailerSubscriptions: 0,
    complaints: 0,
    adminAuditLogs: 0,
    totalDeleted: 0,
  };

  // 1. Delete shop subcollections (materials) and shop documents
  const shopsSnap = await getDocs(collection(db, 'shops'));
  const materialRefs: DocumentReference[] = [];
  const shopRefs: DocumentReference[] = [];
  for (const shopDoc of shopsSnap.docs) {
    shopRefs.push(shopDoc.ref);
    const matsSnap = await getDocs(collection(db, 'shops', shopDoc.id, 'materials'));
    matsSnap.docs.forEach((m) => materialRefs.push(m.ref));
  }
  summary.materials = await deleteDocRefsInBatches(materialRefs);
  summary.shops = await deleteDocRefsInBatches(shopRefs);

  // 2. Delete distributor subcollections (products) and distributor documents
  const distSnap = await getDocs(collection(db, 'distributors'));
  const distProdRefs: DocumentReference[] = [];
  const distRefs: DocumentReference[] = [];
  for (const distDoc of distSnap.docs) {
    distRefs.push(distDoc.ref);
    const prodSnap = await getDocs(collection(db, 'distributors', distDoc.id, 'products'));
    prodSnap.docs.forEach((p) => distProdRefs.push(p.ref));
  }
  summary.distributorProducts = await deleteDocRefsInBatches(distProdRefs);
  summary.distributors = await deleteDocRefsInBatches(distRefs);

  // 3. Delete transactional & activity collections (adminAuditLogs is immutable per firestore.rules)
  const topCollections: Array<{
    name: string;
    key: keyof Omit<PlatformResetSummary, 'shops' | 'materials' | 'distributors' | 'distributorProducts' | 'users' | 'adminAuditLogs' | 'totalDeleted'>;
  }> = [
    { name: 'orders', key: 'orders' },
    { name: 'wholesaleOrders', key: 'wholesaleOrders' },
    { name: 'notifications', key: 'notifications' },
    { name: 'projects', key: 'projects' },
    { name: 'walletTransactions', key: 'walletTransactions' },
    { name: 'retailerSubscriptions', key: 'retailerSubscriptions' },
    { name: 'complaints', key: 'complaints' },
  ];

  for (const col of topCollections) {
    const snap = await getDocs(collection(db, col.name));
    summary[col.key] = await deleteDocRefsInBatches(snap.docs.map((d) => d.ref));
  }

  // 4. Delete all non-admin user profiles (strictly protect Admin UID & Admin email)
  const protectedEmailLower = (adminEmail || PROTECTED_ADMIN_EMAIL).toLowerCase();
  const usersSnap = await getDocs(collection(db, 'users'));
  const userRefsToDelete = usersSnap.docs
    .filter((d) => {
      const data = d.data();
      const email = String(data.email || '').toLowerCase();
      const role = String(data.role || '').toLowerCase();
      if (d.id === currentAdminUid || d.id === user.uid) return false;
      if (email === PROTECTED_ADMIN_EMAIL || email === protectedEmailLower) return false;
      if (role === 'admin') return false;
      return true;
    })
    .map((d) => d.ref);
  summary.users = await deleteDocRefsInBatches(userRefsToDelete);

  summary.totalDeleted =
    summary.shops +
    summary.materials +
    summary.distributors +
    summary.distributorProducts +
    summary.orders +
    summary.wholesaleOrders +
    summary.users +
    summary.notifications +
    summary.projects +
    summary.walletTransactions +
    summary.retailerSubscriptions +
    summary.complaints;

  await logAdminAction({
    action: 'platform_demo_reset',
    targetType: 'system',
    targetId: 'platform',
    summary: `Reset platform data (${summary.totalDeleted} records deleted)`,
  });

  return summary;
}

