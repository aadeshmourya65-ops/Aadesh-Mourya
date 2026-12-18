import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Building2,
  CheckCircle2,
  ClipboardList,
  Loader2,
  MapPin,
  Minus,
  Package,
  Phone,
  Plus,
  Search,
  ShoppingCart,
  Truck,
} from 'lucide-react';
import {
  Distributor,
  DistributorProduct,
  RetailerProfile,
  Shop,
  WholesaleOrder,
  WholesaleOrderItem,
} from '../types/opm';
import { formatFirestorePermissionError } from '../lib/firebase';
import {
  clearFormDraft,
  clearStableDraftId,
  getOrCreateStableDraftId,
  hasPersistedFormDraft,
  loadFormDraft,
  saveFormDraft,
} from '../utils/formDraftStorage';
import {
  getLocalizedCategoryLabel,
  translateKycStatus,
  translateTimelineStepLabel,
  translateWholesaleOrderStatus,
  useLanguage,
} from '../i18n';
import { SHOP_CATEGORIES, resolveCategoryIdFromShopType } from '../utils/shopCategories';
import {
  calculateWholesaleOrderTotals,
  findMatchingDistributorsForRetailer,
  normalizeCategoryIds,
  normalizeDistrictName,
  resolveShopDistrictAndState,
} from '../utils/districtMatching';
import {
  formatAuthenticLocationLabel,
  getDistributorBusinessImage,
  getDistributorProductImage,
  isApprovedActiveRetailer,
} from '../utils/businessRoleGuards';
import {
  computeLineItemTotals,
  determinePlaceOfSupplyTaxType,
  resolveStoredProductGstPricing,
} from '../utils/gstCalculator';
import { subscribeToDistributorProducts } from '../services/distributorFirestoreService';
import {
  sanitizeWholesaleOrderItem,
  stripUndefinedDeep,
  validateWholesaleOrderInput,
} from '../utils/wholesaleOrderSanitizer';

interface RetailerDistributorMarketViewProps {
  retailerUid: string | null;
  myShop?: Shop;
  retailerProfile: RetailerProfile;
  distributors: Distributor[];
  orders: WholesaleOrder[];
  highlightedOrderId?: string | null;
  onPlaceWholesaleOrder: (order: WholesaleOrder) => Promise<void>;
  onGoRegisterShop: () => void;
}

export const RetailerDistributorMarketView: React.FC<RetailerDistributorMarketViewProps> = ({
  retailerUid,
  myShop,
  retailerProfile,
  distributors,
  orders,
  highlightedOrderId,
  onPlaceWholesaleOrder,
  onGoRegisterShop,
}) => {
  const { language, t } = useLanguage();
  const isHi = language === 'hi';
  const resolvedShopLoc = useMemo(
    () =>
      myShop
        ? resolveShopDistrictAndState(myShop, {
            district: retailerProfile.district,
            state: retailerProfile.state,
          })
        : {
            districtDisplay: retailerProfile.district || retailerProfile.city || '',
            districtNormalized: '',
            stateDisplay: retailerProfile.state || '',
            stateNormalized: '',
          },
    [myShop, retailerProfile.district, retailerProfile.city, retailerProfile.state]
  );

  const defaultCatId = useMemo(
    () =>
      myShop?.shopType || retailerProfile.shopType
        ? resolveCategoryIdFromShopType(myShop?.shopType || retailerProfile.shopType)
        : 'building_material',
    [myShop?.shopType, retailerProfile.shopType]
  );

  const [tab, setTab] = useState<'discover' | 'orders'>('discover');

  useEffect(() => {
    if (!highlightedOrderId) return;
    setTab('orders');
    const timer = window.setTimeout(() => {
      const el = document.getElementById(`retailer-wholesale-order-${highlightedOrderId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [highlightedOrderId]);
  const [stateFilter, setStateFilter] = useState(resolvedShopLoc.stateDisplay);
  const [districtFilter, setDistrictFilter] = useState(resolvedShopLoc.districtDisplay);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [includeNearbyDistricts, setIncludeNearbyDistricts] = useState<boolean>(true);
  const [searchText, setSearchText] = useState('');

  const [selectedDistId, setSelectedDistId] = useState<string>('');
  const [distProducts, setDistProducts] = useState<DistributorProduct[]>([]);
  const [productsLoading, setProductsLoading] = useState(false);

  const wsDraftKey = `ws_order:${myShop?.id || 'none'}:${selectedDistId || 'none'}`;
  const wsOrderIdScope = `ws_order_id:${myShop?.id || 'none'}:${selectedDistId || 'none'}`;

  const [cartQtyByProdId, setCartQtyByProdId] = useState<Record<string, number>>({});
  const [deliveryAddress, setDeliveryAddress] = useState(
    myShop?.address ||
      [retailerProfile.city, retailerProfile.district, retailerProfile.state, retailerProfile.pincode]
        .filter(Boolean)
        .join(', ')
  );
  const [orderNote, setOrderNote] = useState('');
  const [placing, setPlacing] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!myShop?.id || !selectedDistId) return;
    const saved = loadFormDraft<{
      deliveryAddress?: string;
      orderNote?: string;
      cartQtyByProdId?: Record<string, number>;
    }>(wsDraftKey);
    if (!saved) return;
    if (saved.deliveryAddress) setDeliveryAddress(saved.deliveryAddress);
    if (saved.orderNote) setOrderNote(saved.orderNote);
    if (saved.cartQtyByProdId && Object.keys(saved.cartQtyByProdId).length > 0) {
      setCartQtyByProdId(saved.cartQtyByProdId);
    }
  }, [wsDraftKey, myShop?.id, selectedDistId]);

  useEffect(() => {
    if (!myShop?.id || !selectedDistId) return;
    if (!orderNote && Object.keys(cartQtyByProdId).length === 0) return;
    saveFormDraft(wsDraftKey, {
      deliveryAddress,
      orderNote,
      cartQtyByProdId,
    });
  }, [wsDraftKey, myShop?.id, selectedDistId, deliveryAddress, orderNote, cartQtyByProdId]);

  // Keep defaults synced if shop loads after initial mount
  useEffect(() => {
    if (!stateFilter && resolvedShopLoc.stateDisplay) {
      setStateFilter(resolvedShopLoc.stateDisplay);
    }
    if (!districtFilter && resolvedShopLoc.districtDisplay) {
      setDistrictFilter(resolvedShopLoc.districtDisplay);
    }
    if (myShop?.address && !deliveryAddress) {
      setDeliveryAddress(myShop.address);
    }
  }, [
    resolvedShopLoc.stateDisplay,
    resolvedShopLoc.districtDisplay,
    myShop?.address,
    stateFilter,
    districtFilter,
    deliveryAddress,
  ]);

  const matchingDistributors = useMemo(() => {
    const base = findMatchingDistributorsForRetailer({
      distributors,
      state: stateFilter,
      district: districtFilter,
      categoryIdOrShopType: categoryFilter,
      includeAllDistrictCategories: categoryFilter === 'all',
      includeNearbyDistricts,
      pincode: myShop?.pincode || retailerProfile.pincode,
    });
    const q = searchText.trim().toLowerCase();
    if (!q) return base;
    return base.filter((d) => {
      const catIds = normalizeCategoryIds(d.categories);
      const keywordHit = catIds.some((cid) => {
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
        d.officeAddress.toLowerCase().includes(q) ||
        d.city.toLowerCase().includes(q) ||
        d.district.toLowerCase().includes(q) ||
        normalizeDistrictName(d.district).includes(q) ||
        d.state.toLowerCase().includes(q) ||
        d.pincode.toLowerCase().includes(q) ||
        d.mobile.toLowerCase().includes(q) ||
        (d.gstNumber || '').toLowerCase().includes(q) ||
        (d.categoryLabels || []).some((lbl) => lbl.toLowerCase().includes(q))
      );
    });
  }, [
    distributors,
    stateFilter,
    districtFilter,
    categoryFilter,
    includeNearbyDistricts,
    myShop?.pincode,
    retailerProfile.pincode,
    searchText,
  ]);

  const selectedDistributor = useMemo(
    () => matchingDistributors.find((d) => d.id === selectedDistId) ?? null,
    [matchingDistributors, selectedDistId]
  );

  // Live subscription to selected Distributor's wholesale catalog
  useEffect(() => {
    if (!selectedDistributor) {
      setDistProducts([]);
      setCartQtyByProdId({});
      return;
    }
    setProductsLoading(true);
    setCartQtyByProdId({});
    const unsub = subscribeToDistributorProducts(
      selectedDistributor.id,
      null,
      false,
      (items) => {
        setDistProducts(items.filter((p) => p.listed));
        setProductsLoading(false);
      }
    );
    return () => {
      unsub();
    };
  }, [selectedDistributor?.id]);

  const supply = useMemo(
    () =>
      determinePlaceOfSupplyTaxType({
        sellerState: selectedDistributor?.state,
        sellerGstin: selectedDistributor?.gstNumber,
        sellerAddress: selectedDistributor?.officeAddress,
        buyerState: myShop?.state || retailerProfile.state,
        buyerGstin: myShop?.gstNumber || retailerProfile.gstNumber,
        buyerAddress: deliveryAddress || myShop?.address,
      }),
    [
      selectedDistributor?.state,
      selectedDistributor?.gstNumber,
      selectedDistributor?.officeAddress,
      myShop?.state,
      myShop?.gstNumber,
      myShop?.address,
      retailerProfile.state,
      retailerProfile.gstNumber,
      deliveryAddress,
    ]
  );

  const cartItems = useMemo<WholesaleOrderItem[]>(() => {
    const list: WholesaleOrderItem[] = [];
    for (const prod of distProducts) {
      const qty = cartQtyByProdId[prod.id] || 0;
      if (qty <= 0) continue;
      const resolved = resolveStoredProductGstPricing(prod);
      const calc = computeLineItemTotals({
        unitBasePrice: resolved.basePrice,
        gstPercent: resolved.gstPercent,
        quantity: qty,
        gstInclusive: resolved.gstInclusive,
        unitFinalPrice: resolved.finalPrice,
        taxType: supply.taxType,
      });
      list.push(
        sanitizeWholesaleOrderItem({
          productId: prod.id,
          name: prod.name,
          categoryLabel: prod.categoryLabel || 'Other',
          unit: prod.unit,
          wholesalePrice: resolved.basePrice,
          basePrice: resolved.basePrice,
          finalPrice: resolved.finalPrice,
          gstInclusive: resolved.gstInclusive,
          ...(prod.hsnCode ? { hsnCode: prod.hsnCode } : {}),
          quantity: qty,
          gstPercent: resolved.gstPercent,
          lineCgst: calc.lineCgst,
          lineSgst: calc.lineSgst,
          lineIgst: calc.lineIgst,
          lineSubtotal: calc.lineSubtotal,
          lineGst: calc.lineGst,
          lineTotal: calc.lineTotal,
        })
      );
    }
    return list;
  }, [distProducts, cartQtyByProdId, supply.taxType]);

  const totals = useMemo(
    () =>
      calculateWholesaleOrderTotals(cartItems, {
        sellerState: selectedDistributor?.state,
        sellerGstin: selectedDistributor?.gstNumber,
        sellerAddress: selectedDistributor?.officeAddress,
        buyerState: myShop?.state || retailerProfile.state,
        buyerGstin: myShop?.gstNumber || retailerProfile.gstNumber,
        buyerAddress: deliveryAddress || myShop?.address,
      }),
    [
      cartItems,
      selectedDistributor?.state,
      selectedDistributor?.gstNumber,
      selectedDistributor?.officeAddress,
      myShop?.state,
      myShop?.gstNumber,
      myShop?.address,
      retailerProfile.state,
      retailerProfile.gstNumber,
      deliveryAddress,
    ]
  );

  const handleSetQty = (prod: DistributorProduct, nextQty: number) => {
    const clamped = Math.max(0, Math.min(prod.stock, nextQty));
    setCartQtyByProdId((prev) => {
      if (clamped <= 0) {
        const copy = { ...prev };
        delete copy[prod.id];
        return copy;
      }
      return { ...prev, [prod.id]: clamped };
    });
  };

  const handleSubmitWholesaleOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setFeedbackMsg('');

    if (!retailerUid || !myShop) {
      setErrorMsg(
        isHi
          ? 'थोक ऑर्डर देने से पहले कृपया अपनी दुकान पंजीकृत करें।'
          : 'Please register your shop first before placing a wholesale order.'
      );
      return;
    }
    if (!selectedDistributor) return;
    if (cartItems.length === 0) {
      setErrorMsg(
        isHi ? 'कृपया कम से कम १ थोक उत्पाद चुनें।' : 'Please select at least 1 wholesale product.'
      );
      return;
    }
    if (deliveryAddress.trim().length < 3) {
      setErrorMsg(
        isHi ? 'कृपया मान्य डिलीवरी पता दर्ज करें।' : 'Please enter a valid delivery address.'
      );
      return;
    }

    const trimmedNote = orderNote.trim();
    const resolvedRetailerGstin = (myShop.gstNumber || retailerProfile.gstNumber || '').trim();
    const resolvedDistGstin = (selectedDistributor.gstNumber || '').trim();
    const resolvedOwnerName = (myShop.ownerName || retailerProfile.fullName || '').trim();
    const resolvedRetailerPhone = (myShop.contact || retailerProfile.mobile || '').trim();
    const nowStr = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const stableWholesaleOrderId = getOrCreateStableDraftId(
      wsOrderIdScope,
      () => `WO-${Date.now()}`
    );

    const order: WholesaleOrder = stripUndefinedDeep({
      id: stableWholesaleOrderId,
      retailerUid,
      shopId: myShop.id,
      shopName: myShop.name,
      shopOwnerName: resolvedOwnerName,
      shopCategory: myShop.shopType || retailerProfile.shopType || 'Retail Store',
      retailerPhone: resolvedRetailerPhone,
      distributorId: selectedDistributor.id,
      distributorOwnerUid: selectedDistributor.ownerUid,
      distributorCompanyName: selectedDistributor.companyName,
      distributorName: selectedDistributor.fullName,
      distributorPhone: selectedDistributor.mobile,
      state: selectedDistributor.state || resolvedShopLoc.stateDisplay,
      district: selectedDistributor.district || resolvedShopLoc.districtDisplay,
      deliveryAddress: deliveryAddress.trim(),
      ...(trimmedNote ? { orderNote: trimmedNote } : {}),
      items: cartItems,
      subtotal: totals.subtotal,
      gstAmount: totals.gstAmount,
      cgstAmount: totals.cgstAmount,
      sgstAmount: totals.sgstAmount,
      igstAmount: totals.igstAmount,
      taxType: totals.taxType,
      ...(totals.sellerState ? { sellerState: totals.sellerState } : {}),
      ...(totals.buyerState ? { buyerState: totals.buyerState } : {}),
      ...(totals.placeOfSupplyState ? { placeOfSupplyState: totals.placeOfSupplyState } : {}),
      isInterState: totals.isInterState,
      ...(resolvedRetailerGstin ? { retailerGstin: resolvedRetailerGstin } : {}),
      ...(resolvedDistGstin ? { distributorGstin: resolvedDistGstin } : {}),
      totalAmount: totals.totalAmount,
      status: 'New Order',
      createdAt: 'Just now',
      timeline: [
        {
          key: 'placed',
          label: 'New Order',
          timestamp: nowStr,
          completed: true,
          active: true,
        },
        { key: 'accepted', label: 'Accepted', timestamp: '', completed: false, active: false },
        { key: 'processing', label: 'Processing', timestamp: '', completed: false, active: false },
        { key: 'dispatched', label: 'Dispatched', timestamp: '', completed: false, active: false },
        { key: 'completed', label: 'Completed', timestamp: '', completed: false, active: false },
      ],
    });

    const validationError = validateWholesaleOrderInput(order, { isHi });
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    const localSaved = saveFormDraft(wsDraftKey, {
      deliveryAddress,
      orderNote,
      cartQtyByProdId,
    });

    setPlacing(true);
    try {
      await onPlaceWholesaleOrder(order);
      clearFormDraft(wsDraftKey);
      clearStableDraftId(wsOrderIdScope);
      setCartQtyByProdId({});
      setOrderNote('');
      setSelectedDistId('');
      setFeedbackMsg(
        t('dist.wholesaleOrderSentToast', {
          id: order.id,
          company: selectedDistributor.companyName,
        })
      );
      setTab('orders');
    } catch (err) {
      const localDataPreserved = localSaved || hasPersistedFormDraft(wsDraftKey);
      setErrorMsg(
        formatFirestorePermissionError(err, { localDataPreserved }) ||
          (isHi ? 'थोक ऑर्डर नहीं भेजा जा सका।' : 'Failed to place wholesale order.')
      );
    } finally {
      setPlacing(false);
    }
  };

  const isRetailerPermitted = isApprovedActiveRetailer(myShop);

  if (!myShop) {
    return (
      <div className="max-w-md mx-auto bg-white rounded-3xl border border-[#CFE2FF] p-7 text-center space-y-3 shadow-sm">
        <Building2 className="w-10 h-10 text-[#1565C0] mx-auto" />
        <h2 className="font-display font-bold text-lg text-[#172B4D]">
          {t('product.registerFirstTitle')}
        </h2>
        <p className="text-xs text-slate-600">
          {isHi
            ? 'अपने जिले के वितरकों से थोक ऑर्डर देने के लिए पहले अपनी ख़ुदरा दुकान पंजीकृत करें।'
            : 'Please register your retail store first to place wholesale orders from Distributors in your district.'}
        </p>
        <button
          type="button"
          onClick={onGoRegisterShop}
          className="px-5 py-2.5 rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold cursor-pointer"
        >
          {t('product.openRegisterBtn')}
        </button>
      </div>
    );
  }

  if (!isRetailerPermitted) {
    return (
      <div className="max-w-lg mx-auto bg-white rounded-3xl border border-amber-200 p-7 text-center space-y-3 shadow-sm">
        <Building2 className="w-10 h-10 text-amber-600 mx-auto" />
        <h2 className="font-display font-bold text-lg text-[#172B4D]">
          {isHi ? 'दुकानदार स्वीकृति के बाद वितरक पहुँच खुलेगी' : 'Distributor Access Pending Retailer Approval'}
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          {isHi ? (
            <>
              आपकी दुकान ({myShop.name}) की वर्तमान स्थिति:{' '}
              <strong className="text-slate-900">
                {myShop.kycStatus === 'rejected'
                  ? translateKycStatus('rejected', language)
                  : myShop.accountStatus === 'suspended' || myShop.accountStatus === 'deactivated'
                    ? translateKycStatus(myShop.accountStatus, language)
                    : translateKycStatus('pending', language)}
              </strong>
              । आपका दुकानदार खाता स्वीकृत और सक्रिय होने पर वितरक प्रोफ़ाइल, थोक दरें और ऑर्डर सुविधा उपलब्ध हो जाएगी।
            </>
          ) : (
            <>
              Your retail store ({myShop.name}) currently has status:{' '}
              <strong className="text-slate-900">
                {myShop.kycStatus === 'rejected'
                  ? 'KYC Rejected'
                  : myShop.accountStatus === 'suspended' || myShop.accountStatus === 'deactivated'
                    ? myShop.accountStatus
                    : 'Pending Admin Verification'}
              </strong>
              . Distributor profiles, wholesale pricing, and B2B ordering unlock once your retailer account is approved and active.
            </>
          )}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header + Tabs */}
      <div className="rounded-3xl bg-gradient-to-r from-[#0D47A1] via-[#1565C0] to-[#1E88E5] text-white p-5 shadow-md space-y-3">
        <div>
          <h2 className="font-display font-extrabold text-lg sm:text-xl">
            {isHi ? 'वितरक खोजें और थोक ऑर्डर दें' : 'Find Distributors & Place Wholesale Orders'}
          </h2>
          <p className="text-xs text-blue-100 mt-0.5">
            {isHi
              ? 'अपने जिले और व्यवसाय श्रेणी के सत्यापित वितरकों से सीधे थोक स्टॉक ऑर्डर करें।'
              : 'Order wholesale inventory directly from verified Distributors matching your district and business category.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedDistId('');
              setTab('discover');
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              tab === 'discover'
                ? 'bg-white text-[#1565C0]'
                : 'bg-white/15 hover:bg-white/25 text-white'
            }`}
          >
            {isHi
              ? `वितरक खोजें (${matchingDistributors.length})`
              : `Find Distributors (${matchingDistributors.length})`}
          </button>
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              tab === 'orders'
                ? 'bg-white text-[#1565C0]'
                : 'bg-white/15 hover:bg-white/25 text-white'
            }`}
          >
            {isHi ? `मेरे थोक ऑर्डर (${orders.length})` : `My Wholesale Orders (${orders.length})`}
          </button>
        </div>
      </div>

      {feedbackMsg && (
        <div className="p-3 rounded-2xl bg-[#EAF3FF] border border-[#CFE2FF] text-xs font-bold text-[#0D47A1] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#1565C0]" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {tab === 'discover' && !selectedDistributor && (
        <div className="space-y-4">
          {/* District + Category Filter Card */}
          <section className="bg-white rounded-3xl border border-[#CFE2FF] p-4 shadow-sm space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="block">
                <span className="text-[11px] font-bold text-slate-600">{t('reg.cust.state')}</span>
                <input
                  type="text"
                  value={stateFilter}
                  onChange={(e) => setStateFilter(e.target.value)}
                  placeholder={isHi ? 'उत्तर प्रदेश' : 'Uttar Pradesh'}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold outline-none focus:border-[#1565C0]"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-bold text-[#1565C0]">
                  {isHi ? 'जिला *' : 'District *'}
                </span>
                <input
                  type="text"
                  value={districtFilter}
                  onChange={(e) => setDistrictFilter(e.target.value)}
                  placeholder={isHi ? 'बरेली' : 'Bareilly'}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#CFE2FF] bg-white text-xs font-bold outline-none focus:border-[#1565C0]"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-bold text-slate-600">
                  {isHi ? 'व्यवसाय श्रेणी' : 'Business Category'}
                </span>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold outline-none focus:border-[#1565C0]"
                >
                  <option value="all">
                    {isHi ? 'जिले की सभी श्रेणियाँ' : 'All Categories in District'}
                  </option>
                  {SHOP_CATEGORIES.map((c) => {
                    const lbl = getLocalizedCategoryLabel(c, language);
                    return (
                      <option key={c.id} value={c.id}>
                        {c.emoji} {lbl.primary}
                      </option>
                    );
                  })}
                </select>
              </label>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder={
                    isHi
                      ? 'कंपनी, शहर, जिला, पिन (जैसे 243001), श्रेणी (सीमेंट, सरिया, पेंट) खोजें...'
                      : 'Search Company, City, District, PIN (e.g. 243001), Category (Cement, Steel, Paint)...'
                  }
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold outline-none focus:border-[#1565C0]"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIncludeNearbyDistricts((v) => !v)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                    includeNearbyDistricts
                      ? 'bg-[#EAF3FF] border-[#CFE2FF] text-[#1565C0]'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {includeNearbyDistricts
                    ? isHi
                      ? '✓ नजदीकी जिले चालू'
                      : '✓ Nearby Districts On'
                    : isHi
                      ? 'नजदीकी जिले शामिल करें'
                      : 'Include Nearby Districts'}
                </button>
                {(stateFilter || districtFilter || categoryFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setStateFilter('');
                      setDistrictFilter('');
                      setCategoryFilter('all');
                    }}
                    className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                  >
                    {isHi ? 'सभी क्षेत्र दिखाएं' : 'Show All Areas'}
                  </button>
                )}
                {defaultCatId && categoryFilter !== defaultCatId && (
                  <button
                    type="button"
                    onClick={() => setCategoryFilter(defaultCatId)}
                    className="px-3 py-2 rounded-xl text-xs font-bold bg-[#EAF3FF] hover:bg-blue-100 text-[#1565C0] cursor-pointer"
                  >
                    {isHi ? 'मेरी दुकान की श्रेणी' : 'My Shop Category'}
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Matching Distributors Grid */}
          {matchingDistributors.length === 0 ? (
            <div className="bg-white rounded-3xl border border-[#CFE2FF] p-8 text-center space-y-2.5">
              <Building2 className="w-9 h-9 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-[#172B4D]">
                {isHi
                  ? `"${districtFilter || 'चयनित क्षेत्र'}" में कोई स्वीकृत वितरक नहीं मिला`
                  : `No Approved Distributors found in "${districtFilter || 'selected area'}"`}
              </p>
              <p className="text-xs text-slate-500">
                {isHi
                  ? 'कोई अन्य श्रेणी चुनें, या सभी जिलों के वितरक देखने के लिए नीचे "सभी स्वीकृत वितरक दिखाएं" चुनें।'
                  : 'Try choosing another category, or select "Show All Approved Distributors" below to browse all districts.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setStateFilter('');
                  setDistrictFilter('');
                  setCategoryFilter('all');
                  setSearchText('');
                }}
                className="px-4 py-2 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold cursor-pointer"
              >
                {isHi ? 'सभी स्वीकृत वितरक दिखाएं' : 'Show All Approved Distributors'}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {matchingDistributors.map((dist) => {
                const isNearbyMatch =
                  Boolean(districtFilter.trim()) &&
                  normalizeDistrictName(dist.district) !== normalizeDistrictName(districtFilter);
                return (
                <div
                  key={dist.id}
                  className="bg-white rounded-3xl border border-[#CFE2FF] p-4 shadow-sm hover:border-[#1565C0] transition-colors flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-11 h-11 rounded-2xl bg-[#EAF3FF] text-[#1565C0] flex items-center justify-center shrink-0 overflow-hidden border border-[#CFE2FF]">
                          {getDistributorBusinessImage(dist, 'retailer') ? (
                            <img
                              src={getDistributorBusinessImage(dist, 'retailer')}
                              alt={dist.companyName}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Building2 className="w-5 h-5" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1">
                            <h3 className="font-display font-bold text-sm text-[#172B4D] truncate">
                              {dist.companyName}
                            </h3>
                            <BadgeCheck className="w-4 h-4 text-[#1565C0] shrink-0" />
                          </div>
                          <p className="text-xs text-slate-500 truncate">{dist.fullName}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {isNearbyMatch && (
                          <span className="px-2 py-0.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                            {isHi ? 'नजदीकी' : 'Nearby'}
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded-lg bg-[#EAF3FF] text-[#1565C0] text-[11px] font-bold">
                          {dist.town || dist.city || dist.district}
                        </span>
                      </div>
                    </div>

                    <div className="text-xs text-slate-600 flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#1565C0] shrink-0 mt-0.5" />
                      <span>
                        {dist.officeAddress}
                        {(() => {
                          const locLabel = formatAuthenticLocationLabel(
                            {
                              villageLocality: dist.villageLocality,
                              town: dist.town,
                              city: dist.city,
                              tehsil: dist.tehsil,
                              district: dist.district,
                              state: dist.state,
                              pincode: dist.pincode,
                            },
                            { includePincode: true }
                          );
                          return locLabel ? ` · ${locLabel}` : '';
                        })()}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {(dist.categoryLabels?.length ? dist.categoryLabels : dist.categories).map(
                        (lbl) => {
                          const cat = SHOP_CATEGORIES.find(
                            (c) => c.id === lbl || c.displayValue === lbl || c.nameEn === lbl
                          );
                          const display = cat
                            ? getLocalizedCategoryLabel(cat, language).primary
                            : lbl.split('(')[0].trim();
                          return (
                            <span
                              key={lbl}
                              className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-[10px] font-bold"
                            >
                              {display}
                            </span>
                          );
                        }
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDistId(dist.id);
                      setErrorMsg('');
                      setFeedbackMsg('');
                    }}
                    className="w-full py-2.5 rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold cursor-pointer"
                  >
                    {isHi ? 'थोक उत्पाद देखें और ऑर्डर करें →' : 'View Wholesale Products & Order →'}
                  </button>
                </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Selected Distributor Storefront + Wholesale Cart Checkout */}
      {tab === 'discover' && selectedDistributor && (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setSelectedDistId('')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{isHi ? 'वितरक सूची पर लौटें' : 'Back to Distributors'}</span>
          </button>

          <section className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <h3 className="font-display font-extrabold text-lg text-slate-900">
                    {selectedDistributor.companyName}
                  </h3>
                  <BadgeCheck className="w-4 h-4 text-[#1565C0]" />
                </div>
                <p className="text-xs text-slate-600">
                  {isHi ? 'वितरक:' : 'Distributor:'}{' '}
                  <strong>{selectedDistributor.fullName}</strong> ·{' '}
                  <Phone className="w-3 h-3 inline text-[#1565C0]" /> {selectedDistributor.mobile}
                  {selectedDistributor.gstNumber
                    ? ` · ${isHi ? 'जीएसटी' : 'GST'}: ${selectedDistributor.gstNumber}`
                    : ''}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedDistributor.officeAddress}, {selectedDistributor.district},{' '}
                  {selectedDistributor.state} ({selectedDistributor.pincode})
                </p>
              </div>
              <div className="flex flex-wrap gap-1">
                {(selectedDistributor.categoryLabels?.length
                  ? selectedDistributor.categoryLabels
                  : selectedDistributor.categories
                ).map((lbl) => {
                  const cat = SHOP_CATEGORIES.find(
                    (c) => c.id === lbl || c.displayValue === lbl || c.nameEn === lbl
                  );
                  const display = cat
                    ? getLocalizedCategoryLabel(cat, language).primary
                    : lbl.split('(')[0].trim();
                  return (
                    <span
                      key={lbl}
                      className="px-2.5 py-1 rounded-xl bg-[#EAF3FF] text-[#1565C0] text-[11px] font-bold"
                    >
                      {display}
                    </span>
                  );
                })}
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
            {/* Wholesale Product Catalog */}
            <div className="lg:col-span-2 bg-white rounded-3xl border border-[#CFE2FF] p-4 shadow-sm space-y-3">
              <h4 className="font-display font-bold text-sm text-[#172B4D]">
                {isHi
                  ? `उपलब्ध थोक उत्पाद (${distProducts.length})`
                  : `Available Wholesale Products (${distProducts.length})`}
              </h4>

              {productsLoading ? (
                <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-[#1565C0]" />
                  <span>{isHi ? 'थोक सूची लोड हो रही है...' : 'Loading wholesale catalog...'}</span>
                </div>
              ) : distProducts.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  {isHi
                    ? 'इस वितरक ने अभी तक थोक उत्पाद सूचीबद्ध नहीं किए हैं।'
                    : 'This distributor has not added listed wholesale products yet.'}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {distProducts.map((prod) => {
                    const qty = cartQtyByProdId[prod.id] || 0;
                    const minQty = prod.minOrderQty || 1;
                    const prodCat = SHOP_CATEGORIES.find(
                      (c) =>
                        c.id === prod.categoryId ||
                        c.displayValue === prod.categoryLabel ||
                        c.nameEn === prod.categoryLabel
                    );
                    const prodCatLabel = prodCat
                      ? getLocalizedCategoryLabel(prodCat, language).primary
                      : prod.categoryLabel.split('(')[0].trim();
                    return (
                      <div
                        key={prod.id}
                        className="rounded-2xl border border-[#CFE2FF] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F7FAFF]"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-14 h-14 rounded-xl bg-[#EAF3FF] border border-[#CFE2FF] flex items-center justify-center shrink-0 overflow-hidden">
                            {getDistributorProductImage(prod, 'retailer') ? (
                              <img
                                src={getDistributorProductImage(prod, 'retailer')}
                                alt={prod.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Package className="w-6 h-6 text-[#1565C0]" />
                            )}
                          </div>
                          <div className="min-w-0 space-y-0.5">
                            <div className="font-bold text-sm text-[#172B4D]">{prod.name}</div>
                            <div className="text-[11px] text-slate-500">
                              {prod.brand ? `${prod.brand} · ` : ''}
                              {prodCatLabel} · {t('common.gst')} {prod.gstPercent}%
                              {prod.hsnCode ? ` · HSN ${prod.hsnCode}` : ''}
                            </div>
                            {(() => {
                              const pricing = resolveStoredProductGstPricing(prod);
                              return (
                                <>
                                  <div className="text-xs font-extrabold text-[#1565C0] tabular-nums">
                                    ₹{pricing.finalPrice.toLocaleString('en-IN')} / {prod.unit}{' '}
                                    <span className="text-[10px] font-bold text-slate-600">
                                      (Incl. {pricing.gstPercent}% GST)
                                    </span>
                                  </div>
                                  <div className="text-[10px] text-slate-500 tabular-nums">
                                    {isHi ? 'मूल थोक दर' : 'Base Rate'} ₹
                                    {pricing.basePrice.toLocaleString('en-IN')} + GST ₹
                                    {pricing.gstAmount.toLocaleString('en-IN')}
                                  </div>
                                </>
                              );
                            })()}
                            <div className="text-[11px] text-slate-500 tabular-nums">
                              {isHi ? 'स्टॉक:' : 'Stock:'} {prod.stock} {prod.unit} ·{' '}
                              {isHi ? 'न्यूनतम ऑर्डर:' : 'Min Order:'} {minQty}
                            </div>
                            {prod.description && (
                              <div className="text-[11px] text-slate-500">{prod.description}</div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                          {prod.stock <= 0 ? (
                            <span className="px-2.5 py-1 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold">
                              {t('shopDetails.outOfStockBadge')}
                            </span>
                          ) : qty === 0 ? (
                            <button
                              type="button"
                              onClick={() => handleSetQty(prod, Math.min(prod.stock, minQty))}
                              className="px-3.5 py-2 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-bold cursor-pointer"
                            >
                              {isHi ? `+ जोड़ें (${minQty})` : `+ Add (${minQty})`}
                            </button>
                          ) : (
                            <div className="flex items-center gap-1.5 bg-white border border-[#CFE2FF] rounded-xl p-1">
                              <button
                                type="button"
                                onClick={() =>
                                  handleSetQty(prod, qty <= minQty ? 0 : qty - 1)
                                }
                                className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <input
                                type="number"
                                min={0}
                                max={prod.stock}
                                value={qty}
                                onChange={(e) =>
                                  handleSetQty(prod, Math.max(0, Number(e.target.value) || 0))
                                }
                                className="w-14 text-center text-xs font-extrabold tabular-nums outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleSetQty(prod, qty + 1)}
                                className="w-7 h-7 rounded-lg bg-[#EAF3FF] hover:bg-blue-100 text-[#1565C0] flex items-center justify-center cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Wholesale Order Checkout Panel */}
            <form
              onSubmit={(e) => void handleSubmitWholesaleOrder(e)}
              className="bg-white rounded-3xl border border-[#CFE2FF] p-4 shadow-sm space-y-3 sticky top-20"
            >
              <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                <ShoppingCart className="w-4 h-4 text-[#1565C0]" />
                <h4 className="font-display font-bold text-sm text-[#172B4D]">
                  {isHi ? 'थोक ऑर्डर सारांश' : 'Wholesale Order Summary'}
                </h4>
              </div>

              {cartItems.length === 0 ? (
                <p className="text-xs text-slate-500 py-3">
                  {isHi
                    ? 'थोक कुल राशि की गणना के लिए बाईं ओर से उत्पाद और मात्रा चुनें।'
                    : 'Select items & quantities from left to calculate wholesale total.'}
                </p>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {cartItems.map((c) => (
                    <div key={c.productId} className="flex justify-between text-xs text-slate-700">
                      <span className="truncate pr-2">
                        {c.name} ({c.quantity} {c.unit})
                      </span>
                      <span className="font-bold tabular-nums shrink-0">
                        ₹{c.lineSubtotal.toLocaleString('en-IN')}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="rounded-2xl bg-[#F7FAFF] border border-[#CFE2FF] p-3 space-y-1 text-xs">
                <div className="flex items-center justify-between text-[10px] font-bold text-[#0D47A1] pb-1 border-b border-[#CFE2FF]">
                  <span>
                    {totals.taxType === 'IGST'
                      ? isHi
                        ? 'अंतर-राज्यीय आपूर्ति (IGST)'
                        : 'Inter-State Supply (IGST)'
                      : isHi
                        ? 'राज्य के भीतर आपूर्ति (CGST + SGST)'
                        : 'Intra-State Supply (CGST + SGST)'}
                  </span>
                  {totals.placeOfSupplyState && <span>{totals.placeOfSupplyState}</span>}
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>{t('common.subtotal')} (Excl. GST)</span>
                  <span className="font-bold tabular-nums">₹{totals.subtotal.toLocaleString('en-IN')}</span>
                </div>
                {totals.taxType === 'IGST' ? (
                  <div className="flex justify-between text-slate-600">
                    <span>IGST</span>
                    <span className="font-bold tabular-nums">₹{totals.igstAmount.toLocaleString('en-IN')}</span>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between text-slate-600 text-[11px]">
                      <span>CGST</span>
                      <span className="font-semibold tabular-nums">₹{totals.cgstAmount.toLocaleString('en-IN')}</span>
                    </div>
                    <div className="flex justify-between text-slate-600 text-[11px]">
                      <span>SGST</span>
                      <span className="font-semibold tabular-nums">₹{totals.sgstAmount.toLocaleString('en-IN')}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between text-sm font-extrabold text-[#1565C0] pt-1 border-t border-[#CFE2FF]">
                  <span>{t('bill.grandTotal')}</span>
                  <span className="tabular-nums">₹{totals.totalAmount.toLocaleString('en-IN')}</span>
                </div>
              </div>

              <label className="block">
                <span className="text-[11px] font-bold text-slate-600">
                  {isHi ? 'दुकान डिलीवरी पता *' : 'Shop Delivery Address *'}
                </span>
                <textarea
                  rows={2}
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold outline-none focus:border-[#1565C0]"
                />
              </label>

              <label className="block">
                <span className="text-[11px] font-bold text-slate-600">
                  {isHi ? 'ऑर्डर टिप्पणी (वैकल्पिक)' : 'Order Notes (Optional)'}
                </span>
                <input
                  type="text"
                  value={orderNote}
                  onChange={(e) => setOrderNote(e.target.value)}
                  placeholder={
                    isHi
                      ? 'डिलीवरी समय, परिवहन प्राथमिकता...'
                      : 'Delivery timing, transport preference...'
                  }
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold outline-none focus:border-[#1565C0]"
                />
              </label>

              {errorMsg && (
                <div
                  role="alert"
                  className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[11px] font-semibold text-rose-700 flex items-center justify-between gap-2"
                >
                  <span className="break-words">{errorMsg}</span>
                  <button
                    type="submit"
                    disabled={placing || cartItems.length === 0}
                    className="shrink-0 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer disabled:opacity-60"
                  >
                    {isHi ? 'दोबारा प्रयास करें' : 'Retry'}
                  </button>
                </div>
              )}

              <button
                type="submit"
                disabled={placing || cartItems.length === 0}
                className="w-full min-h-[44px] rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {placing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                <span>
                  {placing
                    ? isHi
                      ? 'थोक ऑर्डर भेजा जा रहा है...'
                      : 'Placing Wholesale Order...'
                    : t('dist.placeWholesaleOrderBtn')}
                </span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Retailer Wholesale Order Tracking Tab */}
      {tab === 'orders' && (
        <section className="space-y-3">
          {orders.length === 0 ? (
            <div className="bg-white rounded-3xl border border-[#CFE2FF] p-8 text-center text-xs text-slate-500">
              <ClipboardList className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              {isHi
                ? `अभी कोई थोक ऑर्डर नहीं दिया गया है। स्टॉक ऑर्डर करने के लिए ${districtFilter || 'अपने जिले'} के वितरक खोजें!`
                : `No wholesale orders placed yet. Discover matching distributors in ${districtFilter || 'your district'} to order stock!`}
            </div>
          ) : (
            orders.map((order) => (
              <div
                key={order.id}
                id={`retailer-wholesale-order-${order.id}`}
                className={`bg-white rounded-3xl border p-4 sm:p-5 shadow-sm space-y-3 transition-all ${
                  highlightedOrderId === order.id
                    ? 'border-[#1565C0] ring-2 ring-[#1565C0]/30 bg-[#F4F9FF]'
                    : 'border-[#CFE2FF]'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono-num font-bold text-sm text-slate-900">
                        {order.id}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${
                          order.status === 'Completed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : order.status === 'Rejected'
                              ? 'bg-rose-100 text-rose-700'
                              : order.status === 'New Order'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-[#EAF3FF] text-[#1565C0]'
                        }`}
                      >
                        {translateWholesaleOrderStatus(order.status, language)}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {order.createdAt === 'Just now' ? t('common.justNow') : order.createdAt}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-slate-800 mt-1">
                      {isHi ? 'वितरक:' : 'Distributor:'} {order.distributorCompanyName} ({order.distributorName} · {order.distributorPhone})
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {order.district}, {order.state} · {isHi ? 'डिलीवरी:' : 'Delivery:'} {order.deliveryAddress}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-display font-extrabold text-base text-[#1565C0] tabular-nums">
                      ₹{order.totalAmount.toLocaleString('en-IN')}
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      {t('common.subtotal')} ₹{order.subtotal.toLocaleString('en-IN')} +{' '}
                      {order.taxType === 'IGST'
                        ? `IGST ₹${(order.igstAmount ?? order.gstAmount).toLocaleString('en-IN')}`
                        : `CGST ₹${(order.cgstAmount ?? order.gstAmount / 2).toLocaleString('en-IN')} + SGST ₹${(order.sgstAmount ?? order.gstAmount - order.gstAmount / 2).toLocaleString('en-IN')}`}
                    </div>
                    {order.placeOfSupplyState && (
                      <div className="text-[10px] text-slate-400">
                        {isHi ? 'आपूर्ति स्थान:' : 'Place of Supply:'} {order.placeOfSupplyState}
                      </div>
                    )}
                  </div>
                </div>

                {/* Live Timeline Steps */}
                <div className="flex flex-wrap items-center gap-2">
                  {order.timeline.map((step) => (
                    <span
                      key={step.key}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 ${
                        step.completed
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-slate-50 text-slate-400 border border-slate-100'
                      }`}
                    >
                      {step.key === 'dispatched' && <Truck className="w-3 h-3" />}
                      <span>{translateTimelineStepLabel(step.key, step.label, language)}</span>
                      {step.timestamp && (
                        <span className="text-[10px]">
                          ({step.timestamp === 'Just now' ? t('common.justNow') : step.timestamp})
                        </span>
                      )}
                    </span>
                  ))}
                </div>

                {order.dispatchNote && (
                  <div className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-xl">
                    {isHi ? 'वितरक अपडेट:' : 'Distributor Update:'} {order.dispatchNote}
                  </div>
                )}

                <div className="rounded-2xl bg-slate-50 p-3 space-y-1">
                  {order.items.map((item) => (
                    <div key={item.productId} className="flex justify-between text-xs text-slate-700">
                      <span>
                        {item.name} ({item.quantity} {item.unit} × ₹{item.wholesalePrice})
                      </span>
                      <span className="font-bold tabular-nums">
                        ₹{item.lineTotal.toLocaleString('en-IN')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </section>
      )}
    </div>
  );
};
