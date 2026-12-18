import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GST_SLABS,
  calculateProductGstPricing,
  computeCustomerOrderGstSummary,
  computeWholesaleOrderGstSummary,
  determinePlaceOfSupplyTaxType,
  inferGstTaxStatus,
  resolveStoredProductGstPricing,
  suggestGstClassification,
} from '../src/utils/gstCalculator';
import { calculateWholesaleOrderTotals } from '../src/utils/districtMatching';

test('supports all statutory GST slabs (0%, 5%, 12%, 18%, 28%) in exclusive mode', () => {
  assert.deepEqual([...GST_SLABS], [0, 5, 12, 18, 28]);

  const case100 = calculateProductGstPricing({
    enteredPrice: 100,
    gstPercent: 18,
    gstInclusive: false,
  });
  assert.equal(case100.basePrice, 100);
  assert.equal(case100.gstPercent, 18);
  assert.equal(case100.gstAmount, 18);
  assert.equal(case100.finalPrice, 118);
  assert.equal(case100.cgstAmount, 9);
  assert.equal(case100.sgstAmount, 9);
  assert.equal(case100.igstAmount, 18);

  const case300 = calculateProductGstPricing({
    enteredPrice: 300,
    gstPercent: 18,
    gstInclusive: false,
  });
  assert.equal(case300.basePrice, 300);
  assert.equal(case300.gstAmount, 54);
  assert.equal(case300.finalPrice, 354);

  const expectedFinals = new Map<number, number>([
    [0, 1000],
    [5, 1050],
    [12, 1120],
    [18, 1180],
    [28, 1280],
  ]);
  for (const slab of GST_SLABS) {
    const res = calculateProductGstPricing({
      enteredPrice: 1000,
      gstPercent: slab,
      gstInclusive: false,
    });
    assert.equal(res.finalPrice, expectedFinals.get(slab));
  }
});

test('extracts GST cleanly in inclusive mode without applying GST twice', () => {
  const inclusive118 = calculateProductGstPricing({
    enteredPrice: 118,
    gstPercent: 18,
    gstInclusive: true,
  });
  assert.equal(inclusive118.gstMode, 'inclusive');
  assert.equal(inclusive118.gstInclusive, true);
  assert.equal(inclusive118.basePrice, 100);
  assert.equal(inclusive118.gstAmount, 18);
  assert.equal(inclusive118.finalPrice, 118);

  // Round-trip edit hydration should never double-add GST
  const storedInclusiveProduct = {
    saleRate: inclusive118.basePrice,
    basePrice: inclusive118.basePrice,
    gstPercent: inclusive118.gstPercent,
    gstAmount: inclusive118.gstAmount,
    finalPrice: inclusive118.finalPrice,
    gstMode: inclusive118.gstMode,
    gstInclusive: inclusive118.gstInclusive,
  };
  const hydrated = resolveStoredProductGstPricing(storedInclusiveProduct);
  assert.equal(hydrated.gstInclusive, true);
  assert.equal(hydrated.enteredPrice, 118);
  assert.equal(hydrated.basePrice, 100);
  assert.equal(hydrated.gstAmount, 18);
  assert.equal(hydrated.finalPrice, 118);

  // Re-saving after edit preserves identical numbers
  const resaved = calculateProductGstPricing({
    enteredPrice: hydrated.gstInclusive ? hydrated.finalPrice : hydrated.basePrice,
    gstPercent: hydrated.gstPercent,
    gstInclusive: hydrated.gstInclusive,
  });
  assert.equal(resaved.basePrice, 100);
  assert.equal(resaved.gstAmount, 18);
  assert.equal(resaved.finalPrice, 118);
});

test('calculates CGST+SGST for intra-state and IGST for inter-state customer and wholesale orders', () => {
  const intra = determinePlaceOfSupplyTaxType({
    sellerState: 'Uttar Pradesh',
    buyerState: 'Uttar Pradesh',
  });
  assert.equal(intra.taxType, 'CGST_SGST');
  assert.equal(intra.isInterState, false);
  assert.equal(intra.placeOfSupplyState, 'Uttar Pradesh');

  const interByGstin = determinePlaceOfSupplyTaxType({
    sellerGstin: '09ABCDE1234F1Z5', // 09 -> Uttar Pradesh
    buyerGstin: '27ABCDE1234F1Z5',  // 27 -> Maharashtra
  });
  assert.equal(interByGstin.taxType, 'IGST');
  assert.equal(interByGstin.isInterState, true);
  assert.equal(interByGstin.sellerState, 'Uttar Pradesh');
  assert.equal(interByGstin.buyerState, 'Maharashtra');

  // Customer order summary mixing exclusive & inclusive items without double GST
  const custIntra = computeCustomerOrderGstSummary({
    cart: [
      {
        name: 'TMT Steel Bar',
        unit: 'Kg',
        pricePerUnit: 100,
        basePrice: 100,
        finalPrice: 118,
        gstPercent: 18,
        gstInclusive: true,
        quantity: 2,
        hsnCode: '7214',
      },
      {
        name: 'River Sand',
        unit: 'Trolley',
        pricePerUnit: 1000,
        basePrice: 1000,
        finalPrice: 1050,
        gstPercent: 5,
        gstInclusive: false,
        quantity: 1,
        hsnCode: '6810',
      },
    ],
    deliveryCharge: 50,
    sellerState: 'Uttar Pradesh',
    buyerState: 'Uttar Pradesh',
  });
  assert.equal(custIntra.taxType, 'CGST_SGST');
  assert.equal(custIntra.subtotal, 1200);
  assert.equal(custIntra.gstAmount, 86);
  assert.equal(custIntra.cgstAmount, 43);
  assert.equal(custIntra.sgstAmount, 43);
  assert.equal(custIntra.igstAmount, 0);
  assert.equal(custIntra.totalAmount, 1336);

  // Wholesale inter-state IGST calculation
  const wholesaleInter = computeWholesaleOrderGstSummary({
    items: [
      {
        wholesalePrice: 300,
        basePrice: 300,
        finalPrice: 354,
        quantity: 10,
        gstPercent: 18,
        gstInclusive: false,
      },
    ],
    sellerState: 'Rajasthan',
    buyerState: 'Uttar Pradesh',
  });
  assert.equal(wholesaleInter.taxType, 'IGST');
  assert.equal(wholesaleInter.subtotal, 3000);
  assert.equal(wholesaleInter.gstAmount, 540);
  assert.equal(wholesaleInter.cgstAmount, 0);
  assert.equal(wholesaleInter.sgstAmount, 0);
  assert.equal(wholesaleInter.igstAmount, 540);
  assert.equal(wholesaleInter.totalAmount, 3540);

  const helperTotals = calculateWholesaleOrderTotals(
    [
      {
        wholesalePrice: 300,
        basePrice: 300,
        finalPrice: 384,
        gstInclusive: true,
        quantity: 5,
        gstPercent: 28,
      },
    ],
    { sellerState: 'Uttar Pradesh', buyerState: 'Uttar Pradesh' }
  );
  assert.equal(helperTotals.taxType, 'CGST_SGST');
  assert.equal(helperTotals.subtotal, 1500);
  assert.equal(helperTotals.gstAmount, 420);
  assert.equal(helperTotals.cgstAmount, 210);
  assert.equal(helperTotals.sgstAmount, 210);
  assert.equal(helperTotals.totalAmount, 1920);
});

test('suggests statutory GST classifications & slabs accurately', () => {
  const cement = suggestGstClassification({ name: 'UltraTech Cement 50kg', category: 'Building Material' });
  assert.equal(cement?.gstPercent, 28);

  const sand = suggestGstClassification({ name: 'River Sand / Morang', category: 'Building Material' });
  assert.equal(sand?.gstPercent, 5);

  const shirtLow = suggestGstClassification({ name: 'Cotton Shirt', category: 'Clothing', price: 799 });
  assert.equal(shirtLow?.gstPercent, 5);

  const shirtHigh = suggestGstClassification({ name: 'Cotton Shirt', category: 'Clothing', price: 1499 });
  assert.equal(shirtHigh?.gstPercent, 12);

  const unknownItem = suggestGstClassification({ name: 'Custom Mystery Article X9', category: 'Building Material' });
  assert.equal(unknownItem, null);
});

test('distinguishes Nil-rated, Exempt, Zero-rated, and Non-GST supplies at 0% GST', () => {
  assert.equal(inferGstTaxStatus(0, 'Exempt · Agricultural Produce'), 'exempt');
  assert.equal(inferGstTaxStatus(0, 'Nil-Rated · Unbranded Loose Grains'), 'nil-rated');
  assert.equal(inferGstTaxStatus(0, 'Zero-Rated · SEZ Export Supply'), 'zero-rated');
  assert.equal(inferGstTaxStatus(0, 'Non-GST · Petroleum Fuel'), 'non-gst');
  assert.equal(inferGstTaxStatus(18, 'TMT Steel'), 'taxable');

  const forcedZero = calculateProductGstPricing({
    enteredPrice: 250,
    gstPercent: 18,
    taxStatus: 'non-gst',
  });
  assert.equal(forcedZero.gstPercent, 0);
  assert.equal(forcedZero.gstAmount, 0);
  assert.equal(forcedZero.finalPrice, 250);
  assert.equal(forcedZero.taxStatus, 'non-gst');
});
