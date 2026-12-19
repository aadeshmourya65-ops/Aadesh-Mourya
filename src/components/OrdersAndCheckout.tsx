import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  FileText,
  Loader2,
  LocateFixed,
  MapPin,
  MessageSquareText,
  Minus,
  Navigation,
  PackageCheck,
  Phone,
  Plus,
  ShoppingCart,
  Star,
  Store,
  Trash2,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { computeOrderPricing } from '../utils/geoAndPricing';
import { computeLineItemTotals } from '../utils/gstCalculator';
import { getCartLineKey } from '../utils/productVariants';
import { CartItem, Order, ProjectItem, Shop, UserRole } from '../types/opm';
import { translateOrderStatus, translateTimelineStepLabel, useLanguage } from '../i18n';
import { formatFirestorePermissionError } from '../lib/firebase';
import { generateUniqueOrderId } from '../services/firestoreService';
import {
  clearFormDraft,
  clearStableDraftId,
  getOrCreateStableDraftId,
  hasPersistedFormDraft,
  loadFormDraft,
  saveFormDraft,
} from '../utils/formDraftStorage';
import { ShopFrontArtwork } from './Illustrations';
import { CachedImage } from './CachedImage';
const LiveDeliveryMap = lazy(() =>
  import('./MapsView').then((m) => ({ default: m.LiveDeliveryMap }))
);

interface ConfirmOrderViewProps {
  shop: Shop;
  cart: CartItem[];
  projects: ProjectItem[];
  defaultAddress: string;
  buyerState?: string;
  stripeConfigured: boolean;
  onSetCartQty: (materialId: string, quantity: number) => void;
  onRemoveCartItem: (materialId: string) => void;
  onPlaceOrder: (
    deliveryAddress: string,
    projectName: string,
    orderNote: string,
    deliveryMode: 'standard' | 'self-pickup',
    paymentMethod: 'stripe' | 'cod',
    stableOrderId?: string
  ) => Promise<void>;
  onGoToShops: () => void;
}

export const ConfirmOrderView: React.FC<ConfirmOrderViewProps> = ({
  shop,
  cart,
  projects,
  defaultAddress,
  buyerState,
  stripeConfigured,
  onSetCartQty,
  onRemoveCartItem,
  onPlaceOrder,
  onGoToShops,
}) => {
  const { language, t } = useLanguage();
  const isHi = language === 'hi';
  const checkoutDraftKey = `checkout:${shop.id}`;
  const initialDraft = loadFormDraft<{
    address?: string;
    projectName?: string;
    orderNote?: string;
    deliveryMode?: 'standard' | 'self-pickup';
    paymentMethod?: 'stripe' | 'cod';
  }>(checkoutDraftKey);

  const [address, setAddress] = useState(initialDraft?.address || defaultAddress);
  const [editingAddress, setEditingAddress] = useState(Boolean(initialDraft?.address));

  useEffect(() => {
    if (!editingAddress && defaultAddress) {
      setAddress(defaultAddress);
    }
  }, [defaultAddress, editingAddress]);

  const [projectName, setProjectName] = useState(
    initialDraft?.projectName || projects[0]?.title || t('cart.directSiteDelivery')
  );
  const [orderNote, setOrderNote] = useState(initialDraft?.orderNote || '');
  const [deliveryMode, setDeliveryMode] = useState<'standard' | 'self-pickup'>(
    initialDraft?.deliveryMode || 'standard'
  );
  const [paymentMethod, setPaymentMethod] = useState<'stripe' | 'cod'>(
    initialDraft?.paymentMethod || (stripeConfigured ? 'stripe' : 'cod')
  );
  const [submitting, setSubmitting] = useState(false);
  const [orderError, setOrderError] = useState('');
  const submittingRef = useRef(false);
  const orderIdScope = `checkout_order_id:${shop.id}`;
  const pendingOrderIdRef = useRef<string>(
    getOrCreateStableDraftId(orderIdScope, () => generateUniqueOrderId())
  );

  useEffect(() => {
    pendingOrderIdRef.current = getOrCreateStableDraftId(
      orderIdScope,
      () => generateUniqueOrderId()
    );
  }, [orderIdScope]);

  useEffect(() => {
    if (cart.length === 0) return;
    saveFormDraft(checkoutDraftKey, {
      address,
      projectName,
      orderNote,
      deliveryMode,
      paymentMethod,
    });
  }, [checkoutDraftKey, cart.length, address, projectName, orderNote, deliveryMode, paymentMethod]);

  const pricing = computeOrderPricing(cart, shop, deliveryMode, {
    buyerState,
    buyerAddress: address,
  });
  const {
    subtotal,
    gstAmount,
    cgstAmount,
    sgstAmount,
    igstAmount,
    taxType,
    placeOfSupplyState,
    deliveryCharge,
    totalAmount,
  } = pricing;
  const standardDeliveryCharge = computeOrderPricing(cart, shop, 'standard', {
    buyerState,
    buyerAddress: address,
  }).deliveryCharge;

  if (cart.length === 0) {
    return (
      <div className="max-w-lg mx-auto bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-4 shadow-sm">
        <div className="w-14 h-14 rounded-2xl bg-[#EAF3FF] text-[#1565C0] flex items-center justify-center mx-auto">
          <ShoppingCart className="w-7 h-7" />
        </div>
        <h2 className="font-display font-bold text-lg text-slate-900">{t('cart.emptyTitle')}</h2>
        <p className="text-sm text-slate-500">{t('cart.emptyDesc')}</p>
        <button
          type="button"
          onClick={onGoToShops}
          className="px-6 min-h-[46px] rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-sm cursor-pointer"
        >
          {t('cart.browseShopsBtn')}
        </button>
      </div>
    );
  }

  const handleSubmitOrder = async () => {
    if (submittingRef.current) return;
    const trimmedAddress = address.trim();
    if (trimmedAddress.length < 3) {
      setEditingAddress(true);
      setOrderError(
        isHi
          ? 'कृपया कम से कम 3 अक्षरों का पूरा डिलीवरी पता दर्ज करें।'
          : 'Please enter a valid delivery address (at least 3 characters).'
      );
      return;
    }
    const safeProjectName =
      projectName.trim() || projects[0]?.title?.trim() || t('cart.directSiteDelivery') || 'Direct Site Delivery';
    submittingRef.current = true;
    setOrderError('');
    setSubmitting(true);
    const localSaved = saveFormDraft(checkoutDraftKey, {
      address: trimmedAddress,
      projectName: safeProjectName,
      orderNote,
      deliveryMode,
      paymentMethod,
    });
    const stableOrderId = getOrCreateStableDraftId(
      orderIdScope,
      () => pendingOrderIdRef.current || generateUniqueOrderId()
    );
    pendingOrderIdRef.current = stableOrderId;
    try {
      await onPlaceOrder(
        trimmedAddress,
        safeProjectName,
        orderNote.trim(),
        deliveryMode,
        paymentMethod,
        stableOrderId
      );
      clearFormDraft(checkoutDraftKey);
      clearStableDraftId(orderIdScope);
      pendingOrderIdRef.current = getOrCreateStableDraftId(
        orderIdScope,
        () => generateUniqueOrderId()
      );
    } catch (err) {
      const localDataPreserved = localSaved || hasPersistedFormDraft(checkoutDraftKey);
      setOrderError(
        formatFirestorePermissionError(err, { localDataPreserved }) || t('cart.placeOrderErr')
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4">
        {/* Shop Header */}
        <div className="flex items-center gap-3 pb-3.5 border-b border-slate-100">
          <div className="w-16 h-14 rounded-2xl overflow-hidden border border-slate-200 shrink-0">
            {shop.shopPhoto ? (
              <CachedImage
                src={shop.shopPhoto}
                alt={shop.name}
                priority
                className="w-full h-full object-cover"
                fallback={<ShopFrontArtwork shopName={shop.name} className="w-full h-full object-cover" />}
              />
            ) : (
              <ShopFrontArtwork shopName={shop.name} className="w-full h-full object-cover" />
            )}
          </div>
          <div>
            <h2 className="font-display font-extrabold text-base text-slate-900">{shop.name}</h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mt-0.5 tabular-nums">
              <span className="font-bold text-emerald-700">
                {shop.straightLineKm ?? shop.distanceKm} {t('common.km')}
              </span>
              {typeof shop.durationMinutes === 'number' && shop.durationMinutes > 0 && (
                <span>(~{shop.durationMinutes} min)</span>
              )}
              <span>|</span>
              <span className="inline-flex items-center gap-1 font-bold text-slate-800">
                <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                {shop.rating}
              </span>
            </div>
          </div>
        </div>

        {/* Items Table with GST */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-sm text-slate-900">{t('cart.summary')}</h3>
            <span className="text-[11px] text-slate-500">1 {t('common.qty')}</span>
          </div>

          {cart.map((item) => {
            const lineKey = getCartLineKey(item);
            const gstPct = Number.isFinite(item.gstPercent) ? item.gstPercent : 0;
            const unitBase = item.basePrice ?? item.pricePerUnit;
            const calc = computeLineItemTotals({
              unitBasePrice: unitBase,
              gstPercent: gstPct,
              quantity: item.quantity,
              gstInclusive: item.gstInclusive,
              unitFinalPrice: item.finalPrice,
              taxType,
            });

            return (
              <div
                key={lineKey}
                className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 py-2.5 border-b border-slate-100 last:border-0"
              >
                <div className="min-w-0">
                  <p className="font-bold text-sm text-slate-900 truncate">
                    {item.name} ({item.quantity} {item.unit})
                  </p>
                  {item.variantLabel && (
                    <p className="text-[11px] font-semibold text-[#1565C0]">
                      {item.variantLabel}
                    </p>
                  )}
                  <p className="text-xs text-slate-500 tabular-nums">
                    {isHi ? 'मूल' : 'Base'} ₹{calc.lineSubtotal.toLocaleString('en-IN')} + {gstPct}% GST{' '}
                    (₹{calc.lineGst.toLocaleString('en-IN')})
                    {gstPct > 0 && (
                      <span>
                        {' '}
                        ·{' '}
                        {taxType === 'IGST'
                          ? `IGST ₹${calc.lineIgst.toLocaleString('en-IN')}`
                          : `CGST ₹${calc.lineCgst.toLocaleString('en-IN')} + SGST ₹${calc.lineSgst.toLocaleString('en-IN')}`}
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="flex items-center gap-1 bg-slate-100 rounded-xl p-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (item.quantity <= 1) onRemoveCartItem(lineKey);
                        else onSetCartQty(lineKey, item.quantity - 1);
                      }}
                      className="w-8 h-8 rounded-lg bg-white flex items-center justify-center text-slate-700 shadow-xs cursor-pointer"
                      aria-label={t('cart.decQtyAria')}
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      min={1}
                      value={item.quantity}
                      onChange={(e) => {
                        const val = Math.max(1, Math.floor(Number(e.target.value) || 1));
                        onSetCartQty(lineKey, val);
                      }}
                      className="w-14 text-center font-bold text-xs bg-white rounded-lg py-1.5 outline-none tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => onSetCartQty(lineKey, item.quantity + 1)}
                      className="w-8 h-8 rounded-lg bg-white flex items-center justify-center text-slate-700 shadow-xs cursor-pointer"
                      aria-label={t('cart.incQtyAria')}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="text-right w-24 shrink-0">
                    <span className="font-bold text-sm text-slate-900 tabular-nums block">
                      ₹{calc.lineTotal.toLocaleString('en-IN')}
                    </span>
                    <span className="text-[10px] text-slate-500">
                      {isHi ? 'GST सहित' : 'Incl. GST'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveCartItem(lineKey)}
                    className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                    aria-label={t('cart.removeItemAria')}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Order Note */}
        <div className="pt-2 border-t border-slate-100">
          <label className="block">
            <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <MessageSquareText className="w-3.5 h-3.5 text-[#1565C0]" />
              <span>{t('cart.orderNote')}</span>
            </span>
            <textarea
              rows={2}
              value={orderNote}
              onChange={(e) => setOrderNote(e.target.value)}
              placeholder={t('cart.orderNotePh')}
              className="mt-1.5 w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/50 text-xs font-medium text-slate-900 outline-none focus:border-[#1565C0]"
            />
          </label>
        </div>
      </div>

      {/* Right Summary, Payment Gateway & Place Order */}
      <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4">
        <div className="space-y-2">
          <span className="text-xs font-bold text-slate-700">{t('cart.deliveryMode')}</span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setDeliveryMode('standard')}
              className={`p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                deliveryMode === 'standard'
                  ? 'border-[#1565C0] bg-[#EAF3FF]/80'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <Truck className="w-3.5 h-3.5 text-[#1565C0]" />
                <span>{t('cart.standardDelivery')}</span>
              </div>
              <div className="text-[11px] font-bold text-[#1565C0] mt-0.5 tabular-nums">
                ₹{standardDeliveryCharge} ({shop.straightLineKm ?? shop.distanceKm} {t('common.km')})
              </div>
            </button>

            <button
              type="button"
              onClick={() => setDeliveryMode('self-pickup')}
              className={`p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                deliveryMode === 'self-pickup'
                  ? 'border-[#1565C0] bg-[#EAF3FF]/80'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <Store className="w-3.5 h-3.5 text-emerald-600" />
                <span>{t('cart.selfPickup')}</span>
              </div>
              <div className="text-[11px] font-bold text-emerald-700 mt-0.5 tabular-nums">
                ₹0
              </div>
            </button>
          </div>
        </div>

        {/* Auto Pricing Breakdown */}
        <div className="space-y-2 text-sm pt-2 border-t border-slate-100">
          <div className="rounded-xl bg-[#EAF3FF]/70 border border-[#CFE2FF] px-3 py-1.5 text-[11px] font-bold text-[#0D47A1] flex flex-wrap items-center justify-between gap-1">
            <span>
              {taxType === 'IGST'
                ? isHi
                  ? 'अंतर-राज्यीय कर (IGST)'
                  : 'Inter-State Supply (IGST)'
                : isHi
                  ? 'राज्य के भीतर कर (CGST + SGST)'
                  : 'Intra-State Supply (CGST + SGST)'}
            </span>
            {placeOfSupplyState && (
              <span className="text-[#1565C0]">
                {isHi ? 'आपूर्ति स्थान:' : 'Place of Supply:'} {placeOfSupplyState}
              </span>
            )}
          </div>
          <div className="flex items-center justify-between text-slate-600">
            <span>{isHi ? 'मूल कीमत योग (Taxable Base)' : `${t('common.subtotal')} (Excl. GST)`}</span>
            <span className="font-bold text-slate-900 tabular-nums">
              ₹{subtotal.toLocaleString('en-IN')}
            </span>
          </div>
          {taxType === 'IGST' ? (
            <div className="flex items-center justify-between text-slate-600">
              <span>IGST</span>
              <span className="font-bold text-slate-900 tabular-nums">
                ₹{igstAmount.toLocaleString('en-IN')}
              </span>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between text-slate-600 text-xs">
                <span>CGST</span>
                <span className="font-semibold text-slate-800 tabular-nums">
                  ₹{cgstAmount.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-600 text-xs">
                <span>SGST</span>
                <span className="font-semibold text-slate-800 tabular-nums">
                  ₹{sgstAmount.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>{t('common.gst')}</span>
                <span className="font-bold text-slate-900 tabular-nums">
                  ₹{gstAmount.toLocaleString('en-IN')}
                </span>
              </div>
            </>
          )}
          <div className="flex items-center justify-between text-slate-600">
            <span>{t('common.delivery')}</span>
            <span className="font-bold text-slate-900 tabular-nums">₹{deliveryCharge}</span>
          </div>
          <div className="pt-2.5 border-t border-slate-200 flex items-center justify-between">
            <span className="font-display font-extrabold text-base text-slate-900">{t('common.total')}</span>
            <span className="font-display font-extrabold text-xl text-[#1565C0] tabular-nums">
              ₹{totalAmount.toLocaleString('en-IN')}
            </span>
          </div>
        </div>

        {/* Payment Method Selector */}
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <span className="text-xs font-bold text-slate-700">{t('cart.paymentMethod')}</span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPaymentMethod('stripe')}
              className={`p-2.5 rounded-xl border text-left cursor-pointer ${
                paymentMethod === 'stripe'
                  ? 'border-[#1565C0] bg-[#EAF3FF]/80'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <CreditCard className="w-3.5 h-3.5 text-[#1565C0]" />
                <span>{t('cart.payOnline')}</span>
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                {stripeConfigured ? 'Stripe' : 'STRIPE_SECRET_KEY'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setPaymentMethod('cod')}
              className={`p-2.5 rounded-xl border text-left cursor-pointer ${
                paymentMethod === 'cod'
                  ? 'border-[#1565C0] bg-[#EAF3FF]/80'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <Wallet className="w-3.5 h-3.5 text-[#1565C0]" />
                <span>{t('cart.payCod')}</span>
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">{t('payMethod.cod')}</div>
            </button>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 space-y-2">
          <label className="block">
            <span className="text-xs font-bold text-slate-700">{t('cart.projectName')}</span>
            <select
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-900"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.title}>
                  {p.title}
                </option>
              ))}
              <option value={t('cart.directSiteDelivery')}>{t('cart.directSiteDelivery')}</option>
            </select>
          </label>

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs font-bold text-slate-700">{t('cart.deliveryAddress')}</span>
            <button
              type="button"
              onClick={() => setEditingAddress((v) => !v)}
              className="text-xs font-bold text-[#1565C0] cursor-pointer"
            >
              {editingAddress ? t('common.save') : t('common.change')}
            </button>
          </div>
          {editingAddress ? (
            <textarea
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-900 outline-none focus:border-[#1565C0]"
            />
          ) : (
            <p className="text-xs font-medium text-slate-600 flex items-start gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#1565C0] shrink-0 mt-0.5" />
              <span>{address}</span>
            </p>
          )}
        </div>

        {orderError && (
          <div
            role="alert"
            className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2.5 rounded-xl flex items-center justify-between gap-2"
          >
            <span className="break-words">{orderError}</span>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmitOrder()}
              className="shrink-0 px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer disabled:opacity-60"
            >
              {isHi ? 'दोबारा प्रयास करें' : 'Retry'}
            </button>
          </div>
        )}

        <button
          type="button"
          disabled={submitting}
          onClick={() => void handleSubmitOrder()}
          className="w-full min-h-[50px] rounded-2xl bg-gradient-to-r from-[#1565C0] to-[#0D47A1] hover:from-[#0D47A1] hover:to-[#0B3C8A] text-white font-bold text-base flex items-center justify-center gap-2 shadow-md shadow-[#1565C0]/20 cursor-pointer disabled:opacity-60"
        >
          {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : <ShoppingCart className="w-5 h-5" />}
          <span>
            {submitting
              ? t('cart.placingOrder')
              : t('cart.placeOrderBtn', { amount: totalAmount.toLocaleString('en-IN') })}
          </span>
        </button>
      </div>
    </div>
  );
};

interface TrackOrderViewProps {
  orders: Order[];
  activeOrderId: string;
  role: UserRole;
  geoapifyConfigured?: boolean;
  onSelectOrder: (orderId: string) => void;
  onAdvanceOrderStatus: (order: Order) => Promise<void>;
  onBroadcastLiveGps: (orderId: string, lat: number, lng: number, active: boolean) => Promise<void>;
  onViewBill?: (order: Order) => void;
  onDownloadBill?: (order: Order) => void;
}

export const TrackOrderView: React.FC<TrackOrderViewProps> = ({
  orders,
  activeOrderId,
  role,
  geoapifyConfigured = true,
  onSelectOrder,
  onAdvanceOrderStatus,
  onBroadcastLiveGps,
  onViewBill,
  onDownloadBill,
}) => {
  const { language, t } = useLanguage();
  const [showDriverModal, setShowDriverModal] = useState(false);
  const [gpsSharingOrderId, setGpsSharingOrderId] = useState<string | null>(null);
  const [gpsErr, setGpsErr] = useState('');
  const watchIdRef = useRef<number | null>(null);

  const stopGpsWatch = async (orderId?: string) => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    const targetId = orderId || gpsSharingOrderId;
    setGpsSharingOrderId(null);
    if (targetId) {
      const targetOrder = orders.find((o) => o.id === targetId);
      if (targetOrder?.liveDeliveryLat && targetOrder?.liveDeliveryLng) {
        await onBroadcastLiveGps(targetId, targetOrder.liveDeliveryLat, targetOrder.liveDeliveryLng, false);
      }
    }
  };

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const order = orders.find((o) => o.id === activeOrderId) ?? orders[0];
  if (!order) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center text-sm text-slate-500">
        {t('track.noOrders')}
      </div>
    );
  }

  const toggleLivePartnerGps = () => {
    setGpsErr('');
    if (gpsSharingOrderId === order.id) {
      void stopGpsWatch(order.id);
      return;
    }
    if (!navigator.geolocation) {
      setGpsErr(t('map.liveInitError'));
      return;
    }
    setGpsSharingOrderId(order.id);
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        void onBroadcastLiveGps(
          order.id,
          Number(pos.coords.latitude.toFixed(6)),
          Number(pos.coords.longitude.toFixed(6)),
          true
        );
      },
      (err) => {
        setGpsErr(err.message || t('map.routeGpsError'));
        void stopGpsWatch(order.id);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 12000 }
    );
  };

  const activeStepIndex = order.timeline.reduce(
    (acc, step, idx) => (step.completed ? idx : acc),
    0
  );

  const statusBadgeText = translateOrderStatus(order.status, language);
  const canUpdateStage = (role === 'retailer' || role === 'admin') && order.status !== 'Delivered' && order.status !== 'Rejected';

  return (
    <div className="space-y-4">
      {orders.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {orders.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => onSelectOrder(o.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold font-mono-num shrink-0 cursor-pointer transition-colors ${
                o.id === order.id
                  ? 'bg-[#1565C0] text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {o.id}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-6 bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display font-extrabold text-base sm:text-lg text-slate-900 font-mono-num">
              #{order.id}
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                order.status === 'Rejected'
                  ? 'bg-rose-100 text-rose-700'
                  : 'bg-emerald-600 text-white'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{statusBadgeText}</span>
            </span>
          </div>

          <div className="text-xs text-slate-600 flex flex-wrap items-center gap-2 pb-2 border-b border-slate-100">
            <span className="font-bold text-slate-900">{order.shopName}</span>
            <span>·</span>
            <span>{order.projectName}</span>
            <span>·</span>
            <span className="font-bold text-[#1565C0] tabular-nums">
              ₹{order.totalAmount.toLocaleString('en-IN')}
            </span>
            <span className="text-[11px] bg-slate-100 px-2 py-0.5 rounded font-semibold">
              {order.paymentStatus === 'paid'
                ? t('bill.paidOnlineVerified')
                : order.paymentMethod === 'stripe'
                  ? t('bill.onlinePaymentPending')
                  : t('bill.payOnDelivery')}
            </span>
          </div>

          {order.orderNote && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-xs text-amber-900">
              <strong>{t('bill.customerNote')}:</strong> {order.orderNote}
            </div>
          )}

          {/* Ordered Items & Bill Action Buttons */}
          <div className="bg-slate-50 rounded-2xl p-3 border border-slate-100 space-y-2 text-xs">
            <div className="font-bold text-slate-800 flex items-center justify-between">
              <span>{t('cart.summary')} ({order.items.length})</span>
              <span className="text-[#1565C0] tabular-nums">₹{order.totalAmount.toLocaleString('en-IN')}</span>
            </div>
            <div className="space-y-1 text-slate-600">
              {order.items.map((item, idx) => {
                const lineFinal = item.finalAmount ?? Math.round((item.amount + (item.gstAmount ?? 0)) * 100) / 100;
                return (
                  <div key={`${item.name}-${idx}`} className="flex justify-between gap-2">
                    <span className="truncate">
                      {item.name} (<strong>{item.quantityLabel}</strong> · {item.gstPercent}% GST)
                    </span>
                    <span className="tabular-nums font-semibold">₹{lineFinal.toLocaleString('en-IN')}</span>
                  </div>
                );
              })}
            </div>
            {(onViewBill || onDownloadBill) && (
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200">
                {onViewBill && (
                  <button
                    type="button"
                    onClick={() => onViewBill(order)}
                    className="py-2 px-3 rounded-xl bg-[#EAF3FF] border border-[#CFE2FF] text-[#1565C0] hover:bg-[#DCEBFF] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>{t('orders.viewBillBtn')}</span>
                  </button>
                )}
                {onDownloadBill && (
                  <button
                    type="button"
                    onClick={() => onDownloadBill(order)}
                    className="py-2 px-3 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{t('orders.downloadBillBtn')}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Vertical Timeline */}
          <div className="space-y-0 pt-1">
            {order.timeline.map((step, idx) => {
              const isLast = idx === order.timeline.length - 1;
              const isTruck = step.key === 'out' && step.completed;

              return (
                <div key={step.key} className="flex gap-3.5">
                  <div className="flex flex-col items-center">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                        isTruck
                          ? 'bg-blue-600 text-white ring-4 ring-blue-100'
                          : step.completed
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200 text-slate-400'
                      }`}
                    >
                      {isTruck ? (
                        <Truck className="w-4 h-4" />
                      ) : step.completed ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : (
                        <Clock className="w-4 h-4" />
                      )}
                    </div>
                    {!isLast && (
                      <div
                        className={`w-0.5 h-9 ${step.completed ? 'bg-emerald-500' : 'bg-slate-200'}`}
                      />
                    )}
                  </div>
                  <div className="pb-5">
                    <div
                      className={`text-sm font-bold ${
                        step.completed ? 'text-slate-900' : 'text-slate-400'
                      }`}
                    >
                      {translateTimelineStepLabel(step.key, step.label, language)}
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums">{step.timestamp}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Map & Delivery Partner */}
        <div className="lg:col-span-6 bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-sm text-slate-900">{t('map.deliveryRoute')}</h3>
            <span className="text-xs font-semibold text-blue-700 tabular-nums">
              {order.vehicleNumber}
            </span>
          </div>

          <Suspense fallback={<div className="h-[300px] rounded-2xl bg-slate-100 animate-pulse border border-slate-200" />}>
            <LiveDeliveryMap
              progressStep={activeStepIndex}
              originLabel={order.shopName}
              destinationLabel={order.deliveryAddress}
              distanceKm={order.shopDistanceKm}
              shopLat={order.shopLat}
              shopLng={order.shopLng}
              customerLat={order.customerLat}
              customerLng={order.customerLng}
              liveLat={order.liveDeliveryLat}
              liveLng={order.liveDeliveryLng}
              liveTrackingActive={order.liveTrackingActive}
              geoapifyConfigured={geoapifyConfigured}
            />
          </Suspense>

          <div className="bg-slate-50 rounded-2xl p-3.5 border border-slate-100 text-xs space-y-1">
            <div className="font-bold text-slate-900">{t('bill.fullDeliveryAddrPlain')}</div>
            <div className="text-slate-600">{order.deliveryAddress}</div>
          </div>

          {gpsErr && (
            <p className="text-xs font-semibold text-rose-700 bg-rose-50 px-3 py-2 rounded-xl">{gpsErr}</p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setShowDriverModal(true)}
              className="w-full min-h-[46px] rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Phone className="w-4 h-4" />
              <span>{t('track.partner')}</span>
            </button>

            {canUpdateStage && (
              <button
                type="button"
                onClick={() => void onAdvanceOrderStatus(order)}
                className="w-full min-h-[46px] rounded-2xl border border-[#1565C0] text-[#1565C0] hover:bg-[#EAF3FF] font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <PackageCheck className="w-4 h-4" />
                <span>{t('track.advanceBtn')}</span>
              </button>
            )}
          </div>

          {canUpdateStage && (
            <button
              type="button"
              onClick={toggleLivePartnerGps}
              className={`w-full min-h-[44px] rounded-2xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer ${
                gpsSharingOrderId === order.id
                  ? 'bg-rose-600 hover:bg-rose-700 text-white'
                  : 'bg-[#1565C0] hover:bg-[#0D47A1] text-white'
              }`}
            >
              <LocateFixed className="w-4 h-4" />
              <span>
                {gpsSharingOrderId === order.id
                  ? t('track.stopGps')
                  : t('track.broadcastGps')}
              </span>
            </button>
          )}
        </div>
      </div>

      {showDriverModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-slate-900">{t('track.partner')}</h3>
              <button
                type="button"
                onClick={() => setShowDriverModal(false)}
                aria-label={t('common.close')}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-[#EAF3FF] rounded-2xl p-4 space-y-1.5">
              <div className="font-display font-bold text-slate-900">{order.deliveryPartnerName}</div>
              <div className="text-xs text-slate-600 font-mono-num">{t('track.vehicle')}: {order.vehicleNumber}</div>
              <div className="text-sm font-bold text-[#1565C0] tabular-nums">{order.deliveryPartnerPhone}</div>
            </div>
            <a
              href={`tel:${order.deliveryPartnerPhone}`}
              onClick={() => setShowDriverModal(false)}
              className="w-full min-h-[44px] rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-sm flex items-center justify-center gap-2"
            >
              <Phone className="w-4 h-4" />
              <span>{order.deliveryPartnerPhone}</span>
            </a>
          </div>
        </div>
      )}
    </div>
  );
};

interface OrdersListViewProps {
  orders: Order[];
  role: UserRole;
  onTrackOrder: (orderId: string) => void;
  onAcceptOrder: (order: Order) => Promise<void>;
  onRejectOrder: (order: Order) => Promise<void>;
  onReviewIncoming: (order: Order) => void;
  onViewBill: (order: Order) => void;
  onDownloadBill: (order: Order) => void;
}

export const OrdersListView: React.FC<OrdersListViewProps> = ({
  orders,
  role,
  onTrackOrder,
  onAcceptOrder,
  onRejectOrder,
  onReviewIncoming,
  onViewBill,
  onDownloadBill,
}) => {
  const { language, t } = useLanguage();
  const [visibleOrdersCount, setVisibleOrdersCount] = useState(12);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-display font-bold text-lg text-slate-900">
          {t('orders.title')}
        </h2>
        <span className="text-xs font-semibold text-slate-500 tabular-nums">{orders.length} {t('nav.orders')}</span>
      </div>

      {orders.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-1">
          <p className="font-display font-bold text-sm text-slate-900">{t('orders.emptyTitle')}</p>
          <p className="text-xs text-slate-500">{t('orders.emptyDesc')}</p>
        </div>
      ) : (
        <>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {orders.slice(0, visibleOrdersCount).map((order) => (
            <div
              key={order.id}
              className="perf-card bg-white rounded-3xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between space-y-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-num font-bold text-sm text-slate-900">{order.id}</span>
                  <span
                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-lg ${
                      order.status === 'Pending Acceptance'
                        ? 'bg-amber-100 text-amber-800'
                        : order.status === 'Rejected'
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {translateOrderStatus(order.status, language)}
                  </span>
                </div>

                <div className="mt-2">
                  <div className="font-display font-bold text-base text-slate-900">
                    {role === 'retailer' ? order.customerName : order.shopName}
                  </div>
                  <p className="text-xs text-slate-500">
                    {t('bill.projectLabel')}: {order.projectName} · {order.createdAt}
                  </p>
                  <p className="text-xs text-slate-700 mt-1 flex items-start gap-1 whitespace-normal break-words">
                    <MapPin className="w-3.5 h-3.5 text-[#1565C0] shrink-0 mt-0.5" />
                    <span>{order.deliveryAddress}</span>
                  </p>
                </div>

                {order.orderNote && (
                  <p className="mt-2 text-xs text-amber-800 bg-amber-50 px-2.5 py-1.5 rounded-lg">
                    {t('bill.note')}: {order.orderNote}
                  </p>
                )}

                <div className="mt-3 p-3 rounded-2xl bg-slate-50 space-y-1 text-xs">
                  {order.items.map((item, i) => {
                    const lineFinal = item.finalAmount ?? Math.round((item.amount + (item.gstAmount ?? 0)) * 100) / 100;
                    return (
                      <div key={i} className="flex justify-between text-slate-700">
                        <span>
                          {item.name} ({item.quantityLabel})
                        </span>
                        <span className="font-semibold tabular-nums">₹{lineFinal.toLocaleString('en-IN')}</span>
                      </div>
                    );
                  })}
                  <div className="flex justify-between text-slate-500">
                    <span>
                      {order.taxType === 'IGST'
                        ? `IGST ₹${(order.igstAmount ?? order.gstAmount).toLocaleString('en-IN')}`
                        : `CGST+SGST ₹${order.gstAmount.toLocaleString('en-IN')}`}{' '}
                      + {t('common.delivery')}
                    </span>
                    <span className="tabular-nums">
                      ₹{(order.gstAmount + order.deliveryCharge).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="pt-1.5 border-t border-slate-200 flex justify-between font-bold text-slate-900 text-sm">
                    <span>{t('common.total')}</span>
                    <span className="text-[#1565C0] tabular-nums">
                      ₹{order.totalAmount.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              </div>

              {order.status === 'Pending Acceptance' && role === 'retailer' ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void onAcceptOrder(order)}
                      className="min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer"
                    >
                      {t('orders.acceptBtn')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void onRejectOrder(order)}
                      className="min-h-[42px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs cursor-pointer"
                    >
                      {t('orders.rejectBtn')}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onReviewIncoming(order)}
                      className="py-2 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Bell className="w-3.5 h-3.5" />
                      <span>{t('orders.reviewBtn')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onViewBill(order)}
                      className="py-2 rounded-xl border border-[#CFE2FF] bg-[#EAF3FF] text-[#1565C0] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>{t('orders.viewBillBtn')}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onViewBill(order)}
                      className="min-h-[40px] rounded-xl border border-[#CFE2FF] bg-[#EAF3FF] text-[#1565C0] hover:bg-[#DCEBFF] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>{t('orders.viewBillBtn')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDownloadBill(order)}
                      className="min-h-[40px] rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{t('orders.downloadBillBtn')}</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onTrackOrder(order.id)}
                    className="w-full min-h-[42px] rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Navigation className="w-4 h-4" />
                    <span>{t('orders.trackBtn')}</span>
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
        {visibleOrdersCount < orders.length && (
          <button
            type="button"
            onClick={() => setVisibleOrdersCount((c) => c + 12)}
            className="w-full py-3 rounded-2xl bg-[#EAF3FF] hover:bg-[#DCEBFF] border border-[#CFE2FF] text-[#1565C0] font-bold text-xs sm:text-sm cursor-pointer"
          >
            {t('orders.remainingMore', { count: orders.length - visibleOrdersCount })}
          </button>
        )}
        </>
      )}
    </div>
  );
};

interface NewOrderNotificationModalProps {
  order: Order;
  onAccept: (order: Order) => Promise<void>;
  onReject: (order: Order) => Promise<void>;
  onClose: () => void;
}

export const NewOrderNotificationModal: React.FC<NewOrderNotificationModalProps> = ({
  order,
  onAccept,
  onReject,
  onClose,
}) => {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-3xl max-w-md w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200">
        <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-400 text-slate-900 font-display font-extrabold text-xs flex items-center justify-center shrink-0">
              {t('brand.prefix')}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold truncate">{t('brand.fullName')} · {t('orders.pendingBanner')}</div>
              <div className="text-[11px] text-slate-300 truncate">
                #{order.id} · {order.customerName}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 cursor-pointer"
            aria-label={t('common.close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3.5 overflow-y-auto flex-1">
          <div className="flex flex-col items-center text-center">
            <div className="w-12 h-12 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-md mb-2">
              <Bell className="w-6 h-6" />
            </div>
            <h3 className="font-display font-extrabold text-xl text-slate-900">{t('orders.newModalTitle')}</h3>
          </div>

          <div className="space-y-2.5 text-sm bg-slate-50 rounded-2xl p-4 border border-slate-100">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span>
                <span className="text-slate-500">ID: </span>
                <strong className="font-mono-num text-slate-900">{order.id}</strong>
              </span>
              <span className="px-2 py-0.5 rounded-md bg-[#EAF3FF] text-[#1565C0] font-bold">
                {order.deliveryMode === 'self-pickup'
                  ? t('bill.selfPickupShort')
                  : t('bill.shopDeliveryKm', { km: order.shopDistanceKm })}
              </span>
            </div>

            <div className="text-xs space-y-0.5">
              <div>
                <span className="text-slate-500">{t('nav.customer')}: </span>
                <strong className="text-slate-900">{order.customerName}</strong>
                {order.customerPhone && (
                  <span className="text-slate-600 tabular-nums"> ({order.customerPhone})</span>
                )}
              </div>
              <div>
                <span className="text-slate-500">{t('bill.projectLabel')}: </span>
                <strong className="text-slate-900">{order.projectName}</strong>
              </div>
            </div>

            {/* Full Delivery Address Highlight */}
            <div className="rounded-xl bg-white border border-[#CFE2FF] p-2.5 text-xs">
              <div className="font-bold text-[#1565C0] flex items-center gap-1 mb-0.5">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span>{t('bill.fullDeliveryAddrPlain')}:</span>
              </div>
              <p className="text-slate-800 font-medium whitespace-normal break-words leading-snug">
                {order.deliveryAddress}
              </p>
            </div>

            {/* Detailed Ordered Quantity List */}
            <div className="rounded-xl bg-white border border-slate-200 p-2.5 space-y-1 text-xs">
              <div className="font-bold text-slate-700">
                {t('bill.orderedItemsTitle', { count: order.items.length })}
              </div>
              {order.items.map((item, idx) => {
                const lineFinal = item.finalAmount ?? Math.round((item.amount + (item.gstAmount ?? 0)) * 100) / 100;
                return (
                  <div key={`${item.name}-${idx}`} className="flex justify-between gap-2 text-slate-800">
                    <span>
                      {item.name} — <strong>{item.quantityLabel}</strong> ({item.gstPercent}% GST)
                    </span>
                    <span className="font-semibold tabular-nums">₹{lineFinal.toLocaleString('en-IN')}</span>
                  </div>
                );
              })}
            </div>

            {order.orderNote && (
              <div className="text-xs bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-xl text-amber-900">
                <strong>{t('bill.customerNote')}:</strong> {order.orderNote}
              </div>
            )}

            <div className="flex flex-wrap justify-between gap-1 text-xs text-slate-600">
              <span>{t('common.subtotal')}: ₹{order.subtotal.toLocaleString('en-IN')}</span>
              <span>
                {order.taxType === 'IGST'
                  ? `IGST: ₹${(order.igstAmount ?? order.gstAmount).toLocaleString('en-IN')}`
                  : `${t('common.gst')} (CGST+SGST): ₹${order.gstAmount.toLocaleString('en-IN')}`}
              </span>
              <span>{t('common.delivery')}: ₹{order.deliveryCharge}</span>
            </div>
            <div className="pt-1.5 border-t border-slate-200 flex items-center justify-between">
              <span className="font-bold text-slate-700">{t('bill.grandTotal')}:</span>
              <span className="font-display font-extrabold text-lg text-[#1565C0] tabular-nums">
                ₹{order.totalAmount.toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onAccept(order);
                } finally {
                  setBusy(false);
                }
              }}
              className="min-h-[46px] px-3 rounded-2xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold text-xs sm:text-sm cursor-pointer shadow-sm disabled:opacity-60 flex items-center justify-center gap-1.5"
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span>{busy ? t('common.saving') : t('orders.newModalAccept')}</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onReject(order);
                } finally {
                  setBusy(false);
                }
              }}
              className="min-h-[46px] rounded-2xl bg-[#EF4444] hover:bg-[#DC2626] text-white font-bold text-xs sm:text-sm cursor-pointer shadow-sm disabled:opacity-60"
            >
              {t('orders.newModalDecline')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
