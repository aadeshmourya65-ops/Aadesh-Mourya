import React, { useState } from 'react';
import {
  BadgeCheck,
  CheckCircle2,
  IndianRupee,
  ShieldCheck,
  ShoppingBag,
  Store,
  Users,
  XCircle,
} from 'lucide-react';
import { Order, Shop, UserDirectoryRecord } from '../types/opm';
import { translateOrderStatus, translateRoleLabel, useLanguage } from '../i18n';

interface AdminDashboardProps {
  isAuthorizedAdmin: boolean;
  adminEmail: string;
  shops: Shop[];
  orders: Order[];
  users: UserDirectoryRecord[];
  onToggleShopVerification: (shopId: string, nextVerified: boolean, kycStatus?: Shop['kycStatus']) => Promise<void>;
  onInspectOrder: (orderId: string) => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  isAuthorizedAdmin,
  adminEmail,
  shops,
  orders,
  users,
  onToggleShopVerification,
  onInspectOrder,
}) => {
  const { t } = useLanguage();
  const [tab, setTab] = useState<'shops' | 'customers' | 'orders'>('shops');

  if (!isAuthorizedAdmin) {
    return (
      <div className="max-w-lg mx-auto bg-white rounded-3xl border border-amber-200 p-7 text-center space-y-3 shadow-sm">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <h2 className="font-display font-bold text-lg text-slate-900">{t('admin.authRequiredTitle')}</h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          {t('admin.authRequiredDesc', { email: adminEmail })}
        </p>
      </div>
    );
  }

  const totalGMV = orders.reduce((sum, o) => sum + o.totalAmount, 0);
  const totalGst = orders.reduce((sum, o) => sum + o.gstAmount, 0);
  const verifiedCount = shops.filter((s) => s.verified).length;
  const pendingShops = shops.filter((s) => !s.verified && s.kycStatus !== 'rejected');
  const sortedShops = [...shops].sort((a, b) => {
    const rank = (s: Shop) => (!s.verified && s.kycStatus !== 'rejected' ? 0 : s.verified ? 1 : 2);
    return rank(a) - rank(b);
  });
  const customers = users.filter((u) => u.role === 'customer');
  const retailers = users.filter((u) => u.role === 'retailer');

  return (
    <div className="space-y-5">
      {pendingShops.length > 0 && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="text-xs text-amber-950">
            {t('admin.pendingAlert', { count: pendingShops.length })}
          </div>
          <button
            type="button"
            onClick={() => setTab('shops')}
            className="shrink-0 px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-bold cursor-pointer"
          >
            {t('admin.reviewPendingBtn', { count: pendingShops.length })}
          </button>
        </div>
      )}

      {/* Admin KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>{t('admin.kpiVerified')}</span>
            <Store className="w-4 h-4 text-[#2800B8]" />
          </div>
          <div className="font-display font-extrabold text-2xl text-slate-900 mt-1 tabular-nums">
            {verifiedCount} / {shops.length}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>{t('admin.kpiUsers')}</span>
            <Users className="w-4 h-4 text-blue-600" />
          </div>
          <div className="font-display font-extrabold text-2xl text-slate-900 mt-1 tabular-nums">
            {users.length}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>{t('admin.kpiOrders')}</span>
            <ShoppingBag className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="font-display font-extrabold text-2xl text-slate-900 mt-1 tabular-nums">
            {orders.length}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>{t('admin.kpiGmv')}</span>
            <IndianRupee className="w-4 h-4 text-amber-600" />
          </div>
          <div className="font-display font-extrabold text-2xl text-emerald-700 mt-1 tabular-nums">
            ₹{totalGMV.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-slate-400 tabular-nums">
            {t('admin.gstCollected', { amount: totalGst.toLocaleString('en-IN') })}
          </div>
        </div>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2 bg-white p-1.5 rounded-2xl border border-slate-200 w-fit">
        {(
          [
            { id: 'shops', label: t('admin.tabShops', { count: shops.length }) },
            { id: 'customers', label: t('admin.tabCustomers', { c: customers.length, r: retailers.length }) },
            { id: 'orders', label: t('admin.tabOrders', { count: orders.length }) },
          ] as const
        ).map((tb) => (
          <button
            key={tb.id}
            type="button"
            onClick={() => setTab(tb.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
              tab === tb.id ? 'bg-[#2800B8] text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {tb.label}
          </button>
        ))}
      </div>

      {tab === 'shops' && (
        <section className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('admin.shopsHeading')}
            </h2>
            <span className="text-xs font-medium text-slate-500">{t('admin.liveSync')}</span>
          </div>

          {sortedShops.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">{t('admin.noShops')}</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {sortedShops.map((shop) => (
                <div
                  key={shop.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="font-display font-bold text-sm text-slate-900">{shop.name}</span>
                      {shop.verified && <BadgeCheck className="w-4 h-4 text-blue-600" />}
                    </div>
                    <div className="text-xs text-slate-500">
                      {t('shopDetails.ownerLabel', { name: shop.ownerName })} · GST:{' '}
                      <span className="font-mono-num text-slate-700">{shop.gstNumber}</span> ·{' '}
                      {shop.coverageAreaKm} {t('common.km')}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {shop.address}
                      {shop.city ? ` · ${shop.city}` : ''}
                      {shop.pincode ? ` (${shop.pincode})` : ''}
                    </div>
                    <div className="text-[11px] font-mono-num text-slate-400">
                      GPS: {shop.lat.toFixed(5)}, {shop.lng.toFixed(5)}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <span
                      className={`text-xs font-bold px-2.5 py-1 rounded-xl ${
                        shop.verified
                          ? 'bg-emerald-100 text-emerald-700'
                          : shop.kycStatus === 'rejected'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {shop.verified
                        ? t('admin.kycVerified')
                        : shop.kycStatus === 'rejected'
                          ? t('admin.kycRejected')
                          : t('admin.kycPending')}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void onToggleShopVerification(
                          shop.id,
                          !shop.verified,
                          !shop.verified ? 'verified' : 'pending'
                        )
                      }
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer ${
                        shop.verified
                          ? 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      }`}
                    >
                      {shop.verified ? (
                        <>
                          <XCircle className="w-3.5 h-3.5" />
                          <span>{t('admin.revokeBtn')}</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{t('admin.approveKycBtn')}</span>
                        </>
                      )}
                    </button>
                    {shop.kycStatus !== 'rejected' && (
                      <button
                        type="button"
                        onClick={() => void onToggleShopVerification(shop.id, false, 'rejected')}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer bg-rose-50 hover:bg-rose-100 text-rose-700"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{t('admin.rejectBtn')}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'customers' && (
        <section className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-3">
          <h2 className="font-display font-bold text-base text-slate-900">
            {t('admin.usersHeading')}
          </h2>
          {users.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">{t('admin.noUsers')}</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {users.map((u) => (
                <div key={u.uid} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-sm text-slate-900">{u.fullName}</div>
                    <div className="text-xs text-slate-500">
                      {u.mobile || u.email} · {u.city || t('admin.noCity')} {u.pincode ? `(${u.pincode})` : ''}
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-bold px-2.5 py-1 rounded-lg ${
                      u.role === 'retailer'
                        ? 'bg-blue-100 text-blue-800'
                        : 'bg-indigo-100 text-indigo-800'
                    }`}
                  >
                    {translateRoleLabel(u.role)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'orders' && (
        <section className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-3">
          <h2 className="font-display font-bold text-base text-slate-900">{t('admin.ordersHeading')}</h2>
          {orders.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">{t('admin.noOrders')}</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {orders.map((o) => (
                <div key={o.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-mono-num font-bold text-sm text-slate-900">
                      {o.id} · {o.shopName}
                    </div>
                    <div className="text-xs text-slate-500">
                      {o.customerName} ({o.projectName}) · {translateOrderStatus(o.status)} ·{' '}
                      {o.paymentStatus === 'paid' ? t('admin.paid') : t('admin.codPending')}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-bold text-sm text-[#2800B8] tabular-nums">
                      ₹{o.totalAmount.toLocaleString('en-IN')}
                    </span>
                    <button
                      type="button"
                      onClick={() => onInspectOrder(o.id)}
                      className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-[#2800B8] font-bold text-xs cursor-pointer"
                    >
                      {t('common.track')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
