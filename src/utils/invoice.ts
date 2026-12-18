import { Order, Shop } from '../types/opm';
import { getLanguageOption, getStoredLanguage, translateByKey, translateOrderStatus } from '../i18n';
import { determinePlaceOfSupplyTaxType, splitGstByTaxType } from './gstCalculator';

function escapeHtml(value: string | number | undefined | null): string {
  const str = String(value ?? '');
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatPaymentLabel(order: Order): string {
  if (order.paymentStatus === 'paid') return translateByKey('bill.paidOnlineVerified');
  if (order.paymentMethod === 'stripe') return translateByKey('bill.onlinePaymentPending');
  return translateByKey('bill.payOnDelivery');
}

export function buildOrderInvoiceHtml(order: Order, shop?: Shop): string {
  const lang = getStoredLanguage();
  const locale = getLanguageOption(lang).localeCode;
  const invoiceNo = `INV-${order.id}`;
  const issuedAt = new Date().toLocaleString(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const fallbackSupply = determinePlaceOfSupplyTaxType({
    sellerState: order.sellerState || shop?.state,
    sellerGstin: shop?.gstNumber,
    sellerAddress: shop?.address,
    buyerState: order.buyerState,
    buyerAddress: order.deliveryAddress,
  });
  const taxType = order.taxType || fallbackSupply.taxType;
  const placeOfSupply = order.placeOfSupplyState || fallbackSupply.placeOfSupplyState;
  const taxSplit = splitGstByTaxType(order.gstAmount, taxType);
  const cgstAmount = order.cgstAmount ?? taxSplit.cgstAmount;
  const sgstAmount = order.sgstAmount ?? taxSplit.sgstAmount;
  const igstAmount = order.igstAmount ?? taxSplit.igstAmount;

  const rowsHtml = order.items
    .map((item, index) => {
      const gstPct = Number.isFinite(item.gstPercent) ? item.gstPercent : 0;
      const gstAmt = Number.isFinite(item.gstAmount)
        ? item.gstAmount
        : Math.round(((item.amount * gstPct) / 100) * 100) / 100;
      const itemSplit = splitGstByTaxType(gstAmt, taxType);
      const itemCgst = item.cgstAmount ?? itemSplit.cgstAmount;
      const itemSgst = item.sgstAmount ?? itemSplit.sgstAmount;
      const itemIgst = item.igstAmount ?? itemSplit.igstAmount;
      const lineTotal = item.finalAmount ?? Math.round((item.amount + gstAmt) * 100) / 100;
      const taxDetailText =
        gstPct > 0
          ? taxType === 'IGST'
            ? `${gstPct}% (IGST ₹${itemIgst.toLocaleString('en-IN')})`
            : `${gstPct}% (CGST ₹${itemCgst.toLocaleString('en-IN')} + SGST ₹${itemSgst.toLocaleString('en-IN')})`
          : '0% (₹0)';
      return `
        <tr>
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;color:#475569;">${index + 1}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;font-weight:700;color:#0f172a;">${escapeHtml(item.name)}${item.hsnCode ? `<div style="font-size:11px;font-weight:500;color:#64748b;">HSN: ${escapeHtml(item.hsnCode)}</div>` : ''}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-weight:600;">${escapeHtml(item.quantityLabel)}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:right;color:#0f172a;">₹${item.amount.toLocaleString('en-IN')}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:right;color:#475569;">${escapeHtml(taxDetailText)}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;color:#0f172a;">₹${lineTotal.toLocaleString('en-IN')}</td>
        </tr>
      `;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="${escapeHtml(lang)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(translateByKey('bill.titlePrefix'))} - ${escapeHtml(invoiceNo)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 20px 12px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      background: #f1f5f9;
      color: #0f172a;
    }
    .sheet {
      max-width: 780px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 16px;
      overflow: hidden;
      box-shadow: 0 10px 28px rgba(15, 23, 42, 0.08);
    }
    .header {
      background: linear-gradient(135deg, #0D47A1 0%, #1565C0 65%, #1E88E5 100%);
      color: #ffffff;
      padding: 22px 24px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      flex-wrap: wrap;
      gap: 12px;
    }
    .brand { font-size: 22px; font-weight: 800; letter-spacing: -0.02em; }
    .tag { font-size: 12px; color: #dbeafe; margin-top: 2px; }
    .inv-meta { text-align: right; }
    .inv-badge {
      display: inline-block;
      background: #facc15;
      color: #0f172a;
      font-weight: 800;
      font-size: 11px;
      padding: 4px 10px;
      border-radius: 999px;
      text-transform: uppercase;
    }
    .body { padding: 22px 24px; }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
      gap: 14px;
      margin-bottom: 18px;
    }
    .card {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 14px;
      font-size: 13px;
      line-height: 1.5;
    }
    .card-title {
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      color: #1565C0;
      margin-bottom: 6px;
      letter-spacing: 0.04em;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
      margin-top: 8px;
    }
    th {
      background: #EAF3FF;
      color: #172B4D;
      text-align: left;
      padding: 10px 8px;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }
    .totals {
      margin-top: 16px;
      margin-left: auto;
      max-width: 320px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 14px;
      font-size: 13px;
    }
    .total-row {
      display: flex;
      justify-content: space-between;
      margin-bottom: 6px;
      color: #475569;
    }
    .grand {
      border-top: 2px solid #cbd5e1;
      margin-top: 8px;
      padding-top: 10px;
      font-size: 18px;
      font-weight: 800;
      color: #1565C0;
      display: flex;
      justify-content: space-between;
    }
    .footer {
      margin-top: 20px;
      padding-top: 12px;
      border-top: 1px dashed #cbd5e1;
      font-size: 11px;
      color: #64748b;
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .sheet { box-shadow: none; border: none; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <div class="brand">${escapeHtml(translateByKey('bill.headerBrand'))}</div>
        <div class="tag">${escapeHtml(translateByKey('bill.headerTagline'))}</div>
      </div>
      <div class="inv-meta">
        <span class="inv-badge">${escapeHtml(translateByKey('bill.taxInvoiceBadge'))}</span>
        <div style="font-size:15px;font-weight:800;margin-top:6px;">${escapeHtml(invoiceNo)}</div>
        <div style="font-size:12px;color:#e0e7ff;">${escapeHtml(order.id)}</div>
        <div style="font-size:11px;color:#c7d2fe;">${escapeHtml(issuedAt)}</div>
      </div>
    </div>

    <div class="body">
      <div class="grid">
        <div class="card">
          <div class="card-title">${escapeHtml(translateByKey('bill.supplierInvoiceTitle'))}</div>
          <div style="font-weight:800;font-size:15px;color:#0f172a;">${escapeHtml(order.shopName)}</div>
          ${shop?.address ? `<div style="margin-top:4px;color:#334155;">${escapeHtml(shop.address)}</div>` : ''}
          ${shop?.gstNumber ? `<div style="margin-top:4px;"><strong>${escapeHtml(translateByKey('bill.gstinLabel'))}:</strong> ${escapeHtml(shop.gstNumber)}</div>` : ''}
          <div><strong>${escapeHtml(translateByKey('bill.contact'))}:</strong> ${escapeHtml(shop?.contact || order.deliveryPartnerPhone || translateByKey('bill.registeredPartner'))}</div>
          <div><strong>${escapeHtml(translateByKey('bill.distance'))}:</strong> ${escapeHtml(order.shopDistanceKm)} ${escapeHtml(translateByKey('common.km'))} &bull; ${escapeHtml(order.deliveryMode === 'self-pickup' ? translateByKey('bill.selfPickupShort') : translateByKey('bill.shopDeliveryShort'))}</div>
        </div>

        <div class="card">
          <div class="card-title">${escapeHtml(translateByKey('bill.customerInvoiceTitle'))}</div>
          <div style="font-weight:800;font-size:15px;color:#0f172a;">${escapeHtml(order.customerName)}</div>
          ${order.customerPhone ? `<div><strong>${escapeHtml(translateByKey('bill.contact'))}:</strong> ${escapeHtml(order.customerPhone)}</div>` : ''}
          <div><strong>${escapeHtml(translateByKey('bill.projectSiteLabel'))}:</strong> ${escapeHtml(order.projectName)}</div>
          <div style="margin-top:6px;padding:8px;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;color:#0f172a;">
            <strong>${escapeHtml(translateByKey('bill.fullDeliveryAddrPlain'))}:</strong><br/>
            ${escapeHtml(order.deliveryAddress)}
          </div>
          ${order.orderNote ? `<div style="margin-top:6px;color:#92400e;"><strong>${escapeHtml(translateByKey('bill.note'))}:</strong> ${escapeHtml(order.orderNote)}</div>` : ''}
        </div>
      </div>

      <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:8px;font-size:12px;background:#f1f5f9;padding:8px 12px;border-radius:10px;">
        <span><strong>${escapeHtml(translateByKey('common.status'))}:</strong> ${escapeHtml(translateOrderStatus(order.status))}</span>
        <span>${escapeHtml(order.createdAt)}</span>
        <span><strong>${escapeHtml(translateByKey('bill.payment'))}:</strong> ${escapeHtml(formatPaymentLabel(order))}</span>
        <span><strong>Tax Mode:</strong> ${escapeHtml(taxType === 'IGST' ? 'IGST (Inter-State)' : 'CGST + SGST (Intra-State)')}${placeOfSupply ? ` &bull; Place of Supply: ${escapeHtml(placeOfSupply)}` : ''}</span>
      </div>

      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>${escapeHtml(translateByKey('bill.materialCol'))}</th>
            <th>${escapeHtml(translateByKey('bill.qtyCol'))}</th>
            <th style="text-align:right;">${escapeHtml(translateByKey('bill.baseCol'))}</th>
            <th style="text-align:right;">${escapeHtml(translateByKey('bill.gstCol'))}</th>
            <th style="text-align:right;">${escapeHtml(translateByKey('bill.totalCol'))}</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>

      <div class="totals">
        <div class="total-row">
          <span>${escapeHtml(translateByKey('bill.materialSubtotal'))}</span>
          <strong>₹${order.subtotal.toLocaleString('en-IN')}</strong>
        </div>
        ${
          taxType === 'IGST'
            ? `<div class="total-row">
                <span>IGST (Inter-State)</span>
                <strong>₹${igstAmount.toLocaleString('en-IN')}</strong>
              </div>`
            : `<div class="total-row">
                <span>CGST</span>
                <strong>₹${cgstAmount.toLocaleString('en-IN')}</strong>
              </div>
              <div class="total-row">
                <span>SGST</span>
                <strong>₹${sgstAmount.toLocaleString('en-IN')}</strong>
              </div>
              <div class="total-row">
                <span>${escapeHtml(translateByKey('bill.totalGst'))}</span>
                <strong>₹${order.gstAmount.toLocaleString('en-IN')}</strong>
              </div>`
        }
        <div class="total-row">
          <span>${escapeHtml(translateByKey('bill.deliveryCharge'))}</span>
          <strong>₹${order.deliveryCharge.toLocaleString('en-IN')}</strong>
        </div>
        <div class="grand">
          <span>${escapeHtml(translateByKey('bill.grandTotal'))}</span>
          <span>₹${order.totalAmount.toLocaleString('en-IN')}</span>
        </div>
      </div>

      <div class="footer">
        <span>${escapeHtml(translateByKey('bill.footerNote'))}</span>
        <span>${escapeHtml(translateByKey('bill.footerSupport'))}</span>
      </div>
    </div>
  </div>
</body>
</html>`;
}

export function downloadOrderBill(order: Order, shop?: Shop): string {
  const html = buildOrderInvoiceHtml(order, shop);
  const fileName = `OPM-Bill-${order.id}.html`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);

  return fileName;
}

let sharedNotificationAudioCtx: AudioContext | null = null;

function getOrCreateNotificationAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedNotificationAudioCtx || sharedNotificationAudioCtx.state === 'closed') {
    sharedNotificationAudioCtx = new AudioCtx();
  }
  return sharedNotificationAudioCtx;
}

export function unlockNotificationAudio(): void {
  const ctx = getOrCreateNotificationAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => undefined);
  }
}

export function playOrderNotificationSound(options?: { urgent?: boolean }): void {
  if (typeof window === 'undefined') return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(options?.urgent ? [280, 100, 280, 100, 360] : [220, 90, 220, 90, 300]);
    }
    const ctx = getOrCreateNotificationAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-16, ctx.currentTime);
    compressor.ratio.setValueAtTime(6, ctx.currentTime);
    compressor.connect(ctx.destination);

    const now = ctx.currentTime;
    // Crisp high-visibility 3-note alert chime (A5 -> D6 -> G6) with bright harmonic layer
    const notes = options?.urgent
      ? [
          { freq: 880, offset: 0, dur: 0.24 },
          { freq: 1174.66, offset: 0.14, dur: 0.24 },
          { freq: 1567.98, offset: 0.28, dur: 0.36 },
          { freq: 1760, offset: 0.46, dur: 0.38 },
        ]
      : [
          { freq: 880, offset: 0, dur: 0.22 },
          { freq: 1174.66, offset: 0.14, dur: 0.24 },
          { freq: 1567.98, offset: 0.28, dur: 0.36 },
        ];

    for (const note of notes) {
      const startAt = now + note.offset;
      const oscMain = ctx.createOscillator();
      const oscHarm = ctx.createOscillator();
      const gain = ctx.createGain();

      oscMain.type = 'triangle';
      oscMain.frequency.setValueAtTime(note.freq, startAt);
      oscHarm.type = 'sine';
      oscHarm.frequency.setValueAtTime(note.freq * 1.5, startAt);

      gain.gain.setValueAtTime(0.001, startAt);
      gain.gain.exponentialRampToValueAtTime(0.42, startAt + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, startAt + note.dur);

      oscMain.connect(gain);
      oscHarm.connect(gain);
      gain.connect(compressor);

      oscMain.start(startAt);
      oscHarm.start(startAt);
      oscMain.stop(startAt + note.dur + 0.02);
      oscHarm.stop(startAt + note.dur + 0.02);
    }
  } catch {
    // Ignore autoplay restriction if user hasn't interacted yet
  }
}

