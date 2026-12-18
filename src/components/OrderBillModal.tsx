import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  MapPin,
  Package,
  Phone,
  Printer,
  Store,
  User,
  X,
} from 'lucide-react';
import { Order, Shop } from '../types/opm';
import { determinePlaceOfSupplyTaxType, splitGstByTaxType } from '../utils/gstCalculator';
import { downloadOrderBill, formatPaymentLabel } from '../utils/invoice';
import { translateOrderStatus, useLanguage } from '../i18n';

interface OrderBillModalProps {
  order: Order;
  shop?: Shop;
  onClose: () => void;
  onDownloaded?: (fileName: string, order: Order) => void;
}

export const OrderBillModal: React.FC<OrderBillModalProps> = ({
  order,
  shop,
  onClose,
  onDownloaded,
}) => {
  const { language, t } = useLanguage();
  const isHi = language === 'hi';
  const [downloadedFile, setDownloadedFile] = useState<string | null>(null);
  const invoiceNo = `INV-${order.id}`;

  const fallbackSupply = determinePlaceOfSupplyTaxType({
    sellerState: order.sellerState || shop?.state,
    sellerGstin: shop?.gstNumber,
    sellerAddress: shop?.address,
    buyerState: order.buyerState,
    buyerAddress: order.deliveryAddress,
  });
  const taxType = order.taxType || fallbackSupply.taxType;
  const placeOfSupply = order.placeOfSupplyState || fallbackSupply.placeOfSupplyState;
  const computedSplit = splitGstByTaxType(order.gstAmount, taxType);
  const cgstAmount = order.cgstAmount ?? computedSplit.cgstAmount;
  const sgstAmount = order.sgstAmount ?? computedSplit.sgstAmount;
  const igstAmount = order.igstAmount ?? computedSplit.igstAmount;

  const handleDownload = () => {
    const fileName = downloadOrderBill(order, shop);
    setDownloadedFile(fileName);
    onDownloaded?.(fileName, order);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200">
        {/* Top Brand Header */}
        <div className="bg-gradient-to-r from-[#0D47A1] via-[#1565C0] to-[#1E88E5] text-white px-5 py-4 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-amber-400 text-slate-900 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider bg-amber-400 text-slate-900 px-2.5 py-0.5 rounded-full">
                  {t('bill.badge')}
                </span>
                <span className="text-xs font-mono-num text-blue-100">{invoiceNo}</span>
              </div>
              <h3 className="font-display font-extrabold text-base sm:text-lg truncate mt-1">
                {order.shopName}
              </h3>
              <p className="text-[11px] text-blue-100 truncate">
                {order.id} · {order.createdAt} · {translateOrderStatus(order.status)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0 cursor-pointer"
            aria-label={t('bill.closeAria')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Invoice Content */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          {/* Customer & Full Delivery Address Card */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-2xl bg-[#EAF3FF]/70 border border-[#CFE2FF] p-3.5 space-y-1.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wide text-[#1565C0] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5" />
                <span>{t('bill.customerTitle')}</span>
              </div>
              <div className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>{order.customerName}</span>
              </div>
              {order.customerPhone && (
                <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 tabular-nums">
                  <Phone className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>{order.customerPhone}</span>
                </div>
              )}
              <div className="text-xs text-slate-600">
                {t('bill.projectLabel')}: <strong className="text-slate-900">{order.projectName}</strong>
              </div>
              <div className="mt-1.5 rounded-xl bg-white border border-[#CFE2FF] p-2.5 text-xs text-slate-900 leading-relaxed whitespace-normal break-words">
                <div className="text-[10px] font-bold uppercase text-[#1565C0] mb-0.5">
                  {t('bill.fullDeliveryAddr', { km: order.shopDistanceKm })}
                </div>
                {order.deliveryAddress}
              </div>
            </div>

            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5 text-xs">
              <div className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600 flex items-center gap-1.5">
                <Store className="w-3.5 h-3.5 text-[#1565C0]" />
                <span>{t('bill.supplierTitle')}</span>
              </div>
              <div className="font-bold text-sm text-slate-900">{order.shopName}</div>
              {shop?.address && (
                <div className="text-slate-600 whitespace-normal break-words">{shop.address}</div>
              )}
              {shop?.gstNumber && (
                <div className="text-slate-700 font-mono-num">
                  <strong>{t('bill.gstinLabel')}:</strong> {shop.gstNumber}
                </div>
              )}
              <div className="text-slate-700 tabular-nums">
                <strong>{t('bill.shopContact')}:</strong> {shop?.contact || order.deliveryPartnerPhone}
              </div>
              <div className="text-slate-700">
                <strong>{t('bill.deliveryMode')}:</strong>{' '}
                {order.deliveryMode === 'self-pickup'
                  ? t('bill.selfPickupShop')
                  : t('bill.shopDeliveryKm', { km: order.shopDistanceKm })}
              </div>
              <div className="text-slate-700">
                <strong>{t('bill.payment')}:</strong> {formatPaymentLabel(order)}
              </div>
              <div className="text-slate-700">
                <strong>{isHi ? 'कर प्रकार:' : 'Tax Type:'}</strong>{' '}
                {taxType === 'IGST' ? 'IGST (Inter-State)' : 'CGST + SGST (Intra-State)'}
                {placeOfSupply ? ` · ${isHi ? 'आपूर्ति स्थान:' : 'Place of Supply:'} ${placeOfSupply}` : ''}
              </div>
              {order.orderNote && (
                <div className="mt-1 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-amber-900">
                  <strong>{t('bill.customerNote')}:</strong> {order.orderNote}
                </div>
              )}
            </div>
          </div>

          {/* Itemized Material Quantity & GST Table */}
          <div className="rounded-2xl border border-slate-200 overflow-hidden">
            <div className="bg-slate-100 px-3.5 py-2.5 flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                <Package className="w-4 h-4 text-[#1565C0]" />
                <span>{t('bill.orderedItemsTitle', { count: order.items.length })}</span>
              </span>
              <span className="text-[11px] font-bold text-slate-500">{t('bill.taxBreakdown')}</span>
            </div>

            <div className="divide-y divide-slate-100">
              {order.items.map((item, idx) => {
                const gstPct = Number.isFinite(item.gstPercent) ? item.gstPercent : 0;
                const gstAmt = Number.isFinite(item.gstAmount)
                  ? item.gstAmount
                  : Math.round(((item.amount * gstPct) / 100) * 100) / 100;
                const itemSplit = splitGstByTaxType(gstAmt, taxType);
                const itemCgst = item.cgstAmount ?? itemSplit.cgstAmount;
                const itemSgst = item.sgstAmount ?? itemSplit.sgstAmount;
                const itemIgst = item.igstAmount ?? itemSplit.igstAmount;
                const lineTotal =
                  item.finalAmount ?? Math.round((item.amount + gstAmt) * 100) / 100;
                return (
                  <div
                    key={`${item.name}-${idx}`}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900">
                        {idx + 1}. {item.name}
                        {item.hsnCode ? (
                          <span className="ml-1.5 text-[10px] font-mono-num font-semibold text-slate-500">
                            (HSN {item.hsnCode})
                          </span>
                        ) : null}
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {t('common.qty')}: <strong className="text-slate-800">{item.quantityLabel}</strong> ·{' '}
                        {isHi ? 'मूल' : 'Base'} ₹{item.amount.toLocaleString('en-IN')} + {t('common.gst')}{' '}
                        {gstPct}% (₹{gstAmt.toLocaleString('en-IN')})
                      </div>
                      {gstPct > 0 && (
                        <div className="text-[10px] text-slate-500 tabular-nums">
                          {taxType === 'IGST'
                            ? `IGST (${gstPct}%): ₹${itemIgst.toLocaleString('en-IN')}`
                            : `CGST (${gstPct / 2}%): ₹${itemCgst.toLocaleString('en-IN')} · SGST (${gstPct / 2}%): ₹${itemSgst.toLocaleString('en-IN')}`}
                        </div>
                      )}
                    </div>
                    <div className="font-display font-bold text-slate-900 tabular-nums shrink-0 text-right">
                      <div>₹{lineTotal.toLocaleString('en-IN')}</div>
                      <div className="text-[10px] font-semibold text-slate-400">
                        {isHi ? 'GST सहित' : 'Incl. GST'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Totals Box */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-1.5 text-xs sm:text-sm">
            <div className="flex justify-between text-slate-600">
              <span>{t('bill.materialSubtotal')}</span>
              <span className="font-bold text-slate-900 tabular-nums">
                ₹{order.subtotal.toLocaleString('en-IN')}
              </span>
            </div>
            {taxType === 'IGST' ? (
              <div className="flex justify-between text-slate-600">
                <span>IGST ({isHi ? 'अंतर-राज्यीय' : 'Inter-State'})</span>
                <span className="font-bold text-slate-900 tabular-nums">
                  ₹{igstAmount.toLocaleString('en-IN')}
                </span>
              </div>
            ) : (
              <>
                <div className="flex justify-between text-slate-600 text-xs">
                  <span>CGST ({isHi ? 'केंद्रीय कर' : 'Central Tax'})</span>
                  <span className="font-semibold text-slate-800 tabular-nums">
                    ₹{cgstAmount.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600 text-xs">
                  <span>SGST ({isHi ? 'राज्य कर' : 'State Tax'})</span>
                  <span className="font-semibold text-slate-800 tabular-nums">
                    ₹{sgstAmount.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>{t('bill.totalGst')}</span>
                  <span className="font-bold text-slate-900 tabular-nums">
                    ₹{order.gstAmount.toLocaleString('en-IN')}
                  </span>
                </div>
              </>
            )}
            <div className="flex justify-between text-slate-600">
              <span>{t('bill.deliveryCharge')}</span>
              <span className="font-bold text-slate-900 tabular-nums">
                ₹{order.deliveryCharge.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
              <span className="font-display font-extrabold text-base text-slate-900">{t('bill.grandTotal')}</span>
              <span className="font-display font-extrabold text-xl text-[#1565C0] tabular-nums">
                ₹{order.totalAmount.toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          {downloadedFile && (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{t('bill.downloadedMsg', { file: downloadedFile })}</span>
            </div>
          )}
        </div>

        {/* Sticky Footer Download Actions */}
        <div className="p-4 border-t border-slate-200 bg-white flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleDownload}
            className="flex-1 min-h-[46px] px-4 rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{t('bill.downloadBtn')}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[46px] px-4 rounded-2xl border border-[#CFE2FF] bg-[#EAF3FF] text-[#1565C0] hover:bg-blue-100 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>{t('bill.printBtn')}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] px-4 rounded-2xl border border-slate-200 text-slate-700 hover:bg-slate-50 font-bold text-xs sm:text-sm cursor-pointer"
          >
            {t('common.close')}
          </button>
        </div>
      </div>
    </div>
  );
};
