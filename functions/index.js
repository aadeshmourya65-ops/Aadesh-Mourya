/**
 * OPM MART - Firebase Cloud Functions (2nd Gen) for FCM Push Notifications
 * Database: ai-studio-opmmart-0b17adb6-6fdf-4a57-b79e-0fa825003dd8
 * Dispatches role-specific WebPush/Mobile FCM notifications via Firebase Admin SDK
 * for Customer, Retailer, Distributor, and Admin without any secrets in frontend code.
 */
const {
  onDocumentCreated,
  onDocumentUpdated,
  onDocumentWritten,
} = require('firebase-functions/v2/firestore');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');

const FIRESTORE_DATABASE_ID = 'ai-studio-opmmart-0b17adb6-6fdf-4a57-b79e-0fa825003dd8';
const REGION = 'asia-south1';

if (getApps().length === 0) {
  initializeApp();
}

const db = getFirestore(FIRESTORE_DATABASE_ID);
const messaging = getMessaging();

function buildDeepLink({ orderId, type, role }) {
  const qs = new URLSearchParams();
  if (orderId) qs.set('open_order', String(orderId));
  if (type) qs.set('notif_type', String(type));
  if (role) qs.set('target_role', String(role));
  const encoded = qs.toString();
  return encoded ? `/?${encoded}` : '/';
}

async function fetchActiveTokensByUidOrAdmin({ recipientUid, role }) {
  const snap =
    role === 'admin' || recipientUid === 'admin'
      ? await db
          .collection('fcmTokens')
          .where('role', '==', 'admin')
          .where('active', '==', true)
          .limit(50)
          .get()
      : await db
          .collection('fcmTokens')
          .where('uid', '==', String(recipientUid))
          .where('active', '==', true)
          .limit(20)
          .get();

  const docs = [];
  const seen = new Set();
  for (const d of snap.docs) {
    const data = d.data() || {};
    const tok = String(data.token || '').trim();
    if (!tok || seen.has(tok)) continue;
    seen.add(tok);
    docs.push({ ref: d.ref, token: tok });
  }
  return docs;
}

async function sendRolePush({ recipientUid, role, title, body, orderId, shopId, type }) {
  if (!recipientUid && role !== 'admin') return;
  const targets = await fetchActiveTokensByUidOrAdmin({ recipientUid, role });
  if (targets.length === 0) return;

  const url = buildDeepLink({ orderId, type, role });
  const tag = orderId ? `opm-order-${orderId}-${type}` : `opm-mart-${type}`;

  const resp = await messaging.sendEachForMulticast({
    tokens: targets.map((t) => t.token),
    data: {
      title: String(title || 'OPM MART Alert').slice(0, 120),
      body: String(body || '').slice(0, 300),
      orderId: String(orderId || ''),
      shopId: String(shopId || ''),
      type: String(type || 'status_update'),
      role: String(role || 'customer'),
      url,
      tag,
    },
    android: {
      priority: 'high',
      ttl: 86400 * 1000,
    },
    webpush: {
      headers: {
        Urgency: 'high',
        TTL: '86400',
      },
      fcmOptions: {
        link: url,
      },
    },
  });

  // Automatically remove invalid/unregistered FCM tokens from Firestore
  const cleanupPromises = [];
  resp.responses.forEach((item, idx) => {
    if (!item.success && item.error) {
      const code = String(item.error.code || '').toLowerCase();
      if (
        code.includes('registration-token-not-registered') ||
        code.includes('invalid-registration-token') ||
        code === 'messaging/invalid-argument'
      ) {
        cleanupPromises.push(targets[idx].ref.delete().catch(() => undefined));
      }
    }
  });
  await Promise.all(cleanupPromises);
}

exports.onOrderCreatedPush = onDocumentCreated(
  {
    document: 'orders/{orderId}',
    database: FIRESTORE_DATABASE_ID,
    region: REGION,
  },
  async (event) => {
    const order = event.data?.data();
    if (!order) return;
    const orderId = String(order.id || event.params.orderId);
    const amountText = Number(order.totalAmount || 0).toLocaleString('en-IN');

    await Promise.all([
      sendRolePush({
        recipientUid: order.retailerUid,
        role: 'retailer',
        orderId,
        shopId: order.shopId,
        type: 'new_order',
        title: `New Order ${orderId} Received!`,
        body: `${order.customerName || 'Customer'} ordered ₹${amountText} · ${order.deliveryAddress || ''}`,
      }),
      sendRolePush({
        recipientUid: 'admin',
        role: 'admin',
        orderId,
        shopId: order.shopId,
        type: 'new_order',
        title: `New Order ${orderId} Placed`,
        body: `${order.shopName || 'Shop'} · ${order.customerName || 'Customer'} (₹${amountText})`,
      }),
    ]);
  }
);

exports.onOrderUpdatedPush = onDocumentUpdated(
  {
    document: 'orders/{orderId}',
    database: FIRESTORE_DATABASE_ID,
    region: REGION,
  },
  async (event) => {
    const before = event.data?.before?.data();
    const after = event.data?.after?.data();
    if (!before || !after) return;

    const orderId = String(after.id || event.params.orderId);
    const amountText = Number(after.totalAmount || 0).toLocaleString('en-IN');
    const tasks = [];

    if (before.status !== after.status) {
      const nextStatus = String(after.status || '');
      let title = `Order ${orderId}: ${nextStatus}`;
      let body = `${after.shopName || 'Shop'} updated your order status to "${nextStatus}".`;
      if (nextStatus === 'Accepted by Retailer') {
        body = `${after.shopName || 'Shop'} accepted your order (₹${amountText}). Invoice is ready!`;
      } else if (nextStatus === 'Rejected') {
        title = `Order ${orderId} Rejected`;
        body = `${after.shopName || 'Shop'} could not accept order ${orderId} (₹${amountText}).`;
      } else if (nextStatus === 'Cancelled') {
        title = `Order ${orderId} Cancelled`;
        body = `Order ${orderId} (₹${amountText}) has been cancelled.`;
      } else if (nextStatus === 'Material Ready') {
        body = `${after.shopName || 'Shop'} packed your materials and marked order ${orderId} ready for dispatch.`;
      } else if (nextStatus === 'Out for Delivery') {
        body = `Your order ${orderId} is Out for Delivery${after.deliveryPartnerName ? ` with ${after.deliveryPartnerName}` : ''}.`;
      } else if (nextStatus === 'Delivered') {
        title = `Order ${orderId} Delivered`;
        body = `Order ${orderId} from ${after.shopName || 'Shop'} has been delivered.`;
      }

      tasks.push(
        sendRolePush({
          recipientUid: after.customerUid,
          role: 'customer',
          orderId,
          shopId: after.shopId,
          type: 'status_update',
          title,
          body,
        })
      );

      if (nextStatus === 'Cancelled' && after.retailerUid) {
        tasks.push(
          sendRolePush({
            recipientUid: after.retailerUid,
            role: 'retailer',
            orderId,
            shopId: after.shopId,
            type: 'status_update',
            title: `Order ${orderId} Cancelled`,
            body: `${after.customerName || 'Customer'} order ${orderId} (₹${amountText}) was cancelled.`,
          })
        );
      }

      if (nextStatus === 'Rejected' || nextStatus === 'Delivered' || nextStatus === 'Cancelled') {
        tasks.push(
          sendRolePush({
            recipientUid: 'admin',
            role: 'admin',
            orderId,
            shopId: after.shopId,
            type: 'status_update',
            title,
            body: `${after.shopName || 'Shop'} -> ${after.customerName || 'Customer'}: ${body}`,
          })
        );
      }
    } else if (!before.liveTrackingActive && after.liveTrackingActive && after.customerUid) {
      tasks.push(
        sendRolePush({
          recipientUid: after.customerUid,
          role: 'customer',
          orderId,
          shopId: after.shopId,
          type: 'status_update',
          title: `Live Delivery Tracking Started (${orderId})`,
          body: `${after.deliveryPartnerName || after.shopName || 'Delivery partner'} started live GPS tracking for your order.`,
        })
      );
    }

    if (before.paymentStatus !== 'paid' && after.paymentStatus === 'paid') {
      const payTitle = `Payment Confirmed: Order ${orderId}`;
      tasks.push(
        sendRolePush({
          recipientUid: after.customerUid,
          role: 'customer',
          orderId,
          shopId: after.shopId,
          type: 'payment',
          title: payTitle,
          body: `₹${amountText} payment confirmed for ${after.shopName || 'your order'}.`,
        }),
        sendRolePush({
          recipientUid: after.retailerUid,
          role: 'retailer',
          orderId,
          shopId: after.shopId,
          type: 'payment',
          title: payTitle,
          body: `${after.customerName || 'Customer'} paid ₹${amountText} online for order ${orderId}.`,
        }),
        sendRolePush({
          recipientUid: 'admin',
          role: 'admin',
          orderId,
          shopId: after.shopId,
          type: 'payment',
          title: payTitle,
          body: `${after.customerName || 'Customer'} -> ${after.shopName || 'Shop'} (₹${amountText})`,
        })
      );
    }

    await Promise.all(tasks);
  }
);

exports.onWholesaleOrderCreatedPush = onDocumentCreated(
  {
    document: 'wholesaleOrders/{orderId}',
    database: FIRESTORE_DATABASE_ID,
    region: REGION,
  },
  async (event) => {
    const order = event.data?.data();
    if (!order) return;
    const orderId = String(order.id || event.params.orderId);
    const amountText = Number(order.totalAmount || 0).toLocaleString('en-IN');

    await Promise.all([
      sendRolePush({
        recipientUid: order.distributorOwnerUid,
        role: 'distributor',
        orderId,
        shopId: order.shopId,
        type: 'new_order',
        title: `New Wholesale Order ${orderId}`,
        body: `${order.shopName || 'Retailer'} ordered ₹${amountText}`,
      }),
      sendRolePush({
        recipientUid: 'admin',
        role: 'admin',
        orderId,
        shopId: order.shopId,
        type: 'new_order',
        title: `New Wholesale Order ${orderId}`,
        body: `${order.shopName || 'Retailer'} -> ${order.distributorCompanyName || 'Distributor'} (₹${amountText})`,
      }),
    ]);
  }
);

exports.onWholesaleOrderUpdatedPush = onDocumentUpdated(
  {
    document: 'wholesaleOrders/{orderId}',
    database: FIRESTORE_DATABASE_ID,
    region: REGION,
  },
  async (event) => {
    const before = event.data?.before?.data();
    const after = event.data?.after?.data();
    if (!before || !after || before.status === after.status) return;
    const orderId = String(after.id || event.params.orderId);
    const distName = after.distributorCompanyName || 'Distributor';
    const nextStatus = String(after.status || '');
    const amountText = Number(after.totalAmount || 0).toLocaleString('en-IN');

    let body = `${distName} updated your wholesale order to "${nextStatus}".`;
    if (nextStatus === 'Accepted') {
      body = `${distName} accepted wholesale order ${orderId} (₹${amountText}).`;
    } else if (nextStatus === 'Processing') {
      body = `${distName} is processing wholesale order ${orderId}.`;
    } else if (nextStatus === 'Dispatched') {
      body = `${distName} dispatched wholesale order ${orderId}${after.dispatchNote ? ` (${after.dispatchNote})` : ''}.`;
    } else if (nextStatus === 'Completed') {
      body = `Wholesale order ${orderId} from ${distName} has been delivered & completed.`;
    } else if (nextStatus === 'Rejected') {
      body = `${distName} rejected wholesale order ${orderId}${after.dispatchNote ? `: ${after.dispatchNote}` : '.'}`;
    }

    const title = `Wholesale Order ${orderId}: ${nextStatus}`;
    const tasks = [
      sendRolePush({
        recipientUid: after.retailerUid,
        role: 'retailer',
        orderId,
        shopId: after.shopId,
        type: 'status_update',
        title,
        body,
      }),
    ];

    if (nextStatus === 'Completed' || nextStatus === 'Rejected') {
      tasks.push(
        sendRolePush({
          recipientUid: 'admin',
          role: 'admin',
          orderId,
          shopId: after.shopId,
          type: 'status_update',
          title,
          body: `${after.shopName || 'Retailer'} · ${body}`,
        })
      );
    }

    await Promise.all(tasks);
  }
);

exports.onShopWrittenPush = onDocumentWritten(
  {
    document: 'shops/{shopId}',
    database: FIRESTORE_DATABASE_ID,
    region: REGION,
  },
  async (event) => {
    const before = event.data?.before?.data();
    const after = event.data?.after?.data();
    if (!after) return;
    const shopId = String(after.id || event.params.shopId);

    if (!before) {
      await sendRolePush({
        recipientUid: 'admin',
        role: 'admin',
        orderId: shopId,
        shopId,
        type: 'registration',
        title: `New Retailer KYC: ${after.name || 'New Shop'}`,
        body: `${after.ownerName || 'Retailer'} registered in ${after.district || after.city || 'India'}. Tap to review.`,
      });
      return;
    }

    if (
      before.verified !== after.verified ||
      before.kycStatus !== after.kycStatus ||
      before.accountStatus !== after.accountStatus
    ) {
      if (!after.ownerUid) return;
      const title =
        after.accountStatus === 'suspended'
          ? `Shop Suspended: ${after.name || shopId}`
          : after.verified
            ? `Shop Approved: ${after.name || shopId}`
            : after.kycStatus === 'rejected'
              ? `Shop KYC Rejected: ${after.name || shopId}`
              : `Shop Status Updated: ${after.name || shopId}`;
      const body =
        after.accountStatus === 'suspended'
          ? 'Admin temporarily suspended your shop visibility. Contact support for review.'
          : after.verified
            ? 'Your shop KYC is approved and live in Customer 15 KM discovery!'
            : after.kycStatus === 'rejected'
              ? 'Your shop KYC was rejected. Please review documents and resubmit.'
              : `Shop status updated (${after.accountStatus || after.kycStatus || 'active'}).`;

      await sendRolePush({
        recipientUid: after.ownerUid,
        role: 'retailer',
        orderId: shopId,
        shopId,
        type: 'kyc',
        title,
        body,
      });
    }
  }
);

exports.onDistributorWrittenPush = onDocumentWritten(
  {
    document: 'distributors/{distributorId}',
    database: FIRESTORE_DATABASE_ID,
    region: REGION,
  },
  async (event) => {
    const before = event.data?.before?.data();
    const after = event.data?.after?.data();
    if (!after) return;
    const distId = String(after.id || event.params.distributorId);

    if (!before) {
      await sendRolePush({
        recipientUid: 'admin',
        role: 'admin',
        orderId: distId,
        shopId: distId,
        type: 'registration',
        title: `New Distributor KYC: ${after.companyName || 'Distributor'}`,
        body: `${after.ownerName || 'Owner'} applied for wholesale distributorship in ${after.district || ''}.`,
      });
      return;
    }

    if (
      before.verified !== after.verified ||
      before.kycStatus !== after.kycStatus ||
      before.accountStatus !== after.accountStatus
    ) {
      if (!after.ownerUid) return;
      const title =
        after.accountStatus === 'suspended'
          ? `Distributor Suspended: ${after.companyName || distId}`
          : after.verified
            ? `Distributor Approved: ${after.companyName || distId}`
            : `Distributor Status Updated`;
      const body = after.verified
        ? `Your wholesale distributor account is live for ${after.district || 'your district'} retailers!`
        : `Admin updated your distributor account status (${after.accountStatus || after.kycStatus || 'updated'}).`;

      await sendRolePush({
        recipientUid: after.ownerUid,
        role: 'distributor',
        orderId: distId,
        shopId: distId,
        type: 'kyc',
        title,
        body,
      });
    }
  }
);

exports.onRetailerSubscriptionWrittenPush = onDocumentWritten(
  {
    document: 'retailerSubscriptions/{subId}',
    database: FIRESTORE_DATABASE_ID,
    region: REGION,
  },
  async (event) => {
    const before = event.data?.before?.data();
    const after = event.data?.after?.data();
    if (!after || !after.retailerUid) return;
    if (before && before.status === after.status && before.paymentMode === after.paymentMode) {
      return;
    }
    const subId = String(after.id || event.params.subId);
    const month = String(after.billingMonth || '');
    const statusLabel = String(after.status || 'due').toUpperCase();
    const planAmount = Number(after.planAmount || 0);

    await sendRolePush({
      recipientUid: after.retailerUid,
      role: 'retailer',
      orderId: subId,
      shopId: after.shopId || 'platform',
      type: 'subscription',
      title: `Subscription ${month}: ${statusLabel}`,
      body:
        after.status === 'active'
          ? `Your ₹${planAmount}/mo OPM MART Retailer plan for ${month} is marked PAID (${String(after.paymentMode || 'upi').toUpperCase()}).`
          : `Your ₹${planAmount}/mo OPM MART Retailer plan for ${month} status is ${statusLabel}.`,
    });
  }
);

exports.onComplaintCreatedPush = onDocumentCreated(
  {
    document: 'complaints/{complaintId}',
    database: FIRESTORE_DATABASE_ID,
    region: REGION,
  },
  async (event) => {
    const c = event.data?.data();
    if (!c) return;
    const complaintId = String(c.id || event.params.complaintId);
    await sendRolePush({
      recipientUid: 'admin',
      role: 'admin',
      orderId: c.orderId || complaintId,
      shopId: c.shopId || 'platform',
      type: 'complaint',
      title: `New Support Ticket: ${c.subject || 'Support Request'}`,
      body: `${c.userName || 'User'} (${c.userRole || 'customer'}): ${c.message || ''}`,
    });
  }
);

exports.onComplaintUpdatedPush = onDocumentUpdated(
  {
    document: 'complaints/{complaintId}',
    database: FIRESTORE_DATABASE_ID,
    region: REGION,
  },
  async (event) => {
    const before = event.data?.before?.data();
    const after = event.data?.after?.data();
    if (!before || !after || before.status === after.status || !after.userUid) return;
    const complaintId = String(after.id || event.params.complaintId);
    const role =
      after.userRole === 'retailer' || after.userRole === 'distributor'
        ? after.userRole
        : 'customer';
    await sendRolePush({
      recipientUid: after.userUid,
      role,
      orderId: after.orderId || complaintId,
      shopId: after.shopId || 'platform',
      type: 'complaint',
      title: `Support Ticket ${after.status === 'resolved' ? 'Resolved' : 'Updated'}`,
      body: after.adminResponse || `Ticket "${after.subject || complaintId}" is now ${after.status}.`,
    });
  }
);
