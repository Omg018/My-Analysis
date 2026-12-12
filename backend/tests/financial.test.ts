import { describe, it, expect } from 'vitest';
import {
  calculateLineItem,
  calculateDocumentTotals,
  getIndianFinancialYearRange,
  roundMoney,
} from '../src/utils/money';

describe('Decimal-Safe Financial & GST Calculations', () => {
  it('splits GST equally into CGST and SGST for intra-state transactions', () => {
    const item = calculateLineItem(
      { quantity: 1, unitPrice: 10000, gstRate: 18 },
      false
    );
    expect(item.taxableAmount.toNumber()).toBe(10000);
    expect(item.cgst.toNumber()).toBe(900);
    expect(item.sgst.toNumber()).toBe(900);
    expect(item.igst.toNumber()).toBe(0);
    expect(item.totalAmount.toNumber()).toBe(11800);
  });

  it('keeps odd-paise CGST + SGST exact to total GST', () => {
    // 101 * 5% = 5.05 -> CGST 2.53, SGST 2.52 => sum 5.05
    const item = calculateLineItem(
      { quantity: 1, unitPrice: 101, gstRate: 5 },
      false
    );
    expect(item.cgst.plus(item.sgst).toNumber()).toBe(5.05);
    expect(item.totalAmount.toNumber()).toBe(106.05);
  });

  it('applies IGST for inter-state transactions', () => {
    const item = calculateLineItem(
      { quantity: 2, unitPrice: 25000, discountPercent: 10, gstRate: 18 },
      true
    );
    // Gross = 50000, Discount 10% = 5000, Taxable = 45000, IGST 18% = 8100, Total = 53100
    expect(item.grossAmount.toNumber()).toBe(50000);
    expect(item.discountAmount.toNumber()).toBe(5000);
    expect(item.taxableAmount.toNumber()).toBe(45000);
    expect(item.cgst.toNumber()).toBe(0);
    expect(item.sgst.toNumber()).toBe(0);
    expect(item.igst.toNumber()).toBe(8100);
    expect(item.totalAmount.toNumber()).toBe(53100);
  });

  it('aggregates multi-item document totals without floating-point drift', () => {
    const totals = calculateDocumentTotals(
      [
        { quantity: 3, unitPrice: 199.99, gstRate: 18 },
        { quantity: 1, unitPrice: 0.1, gstRate: 18 },
      ],
      false
    );
    expect(roundMoney(totals.subtotal).toFixed(2)).toBe('600.07');
    expect(
      totals.taxableAmount
        .plus(totals.cgstTotal)
        .plus(totals.sgstTotal)
        .plus(totals.igstTotal)
        .toFixed(2)
    ).toBe(totals.totalAmount.toFixed(2));
  });

  it('calculates Indian April-March Financial Year correctly', () => {
    const janDate = new Date(2026, 0, 15); // Jan 15, 2026 -> FY 2025-26
    const janFy = getIndianFinancialYearRange(janDate, 4);
    expect(janFy.label).toBe('FY 2025-26');
    expect(janFy.startDate.getFullYear()).toBe(2025);
    expect(janFy.startDate.getMonth()).toBe(3); // April (0-indexed)
    expect(janFy.endDate.getFullYear()).toBe(2026);
    expect(janFy.endDate.getMonth()).toBe(2); // March

    const aprDate = new Date(2026, 3, 1); // Apr 1, 2026 -> FY 2026-27
    const aprFy = getIndianFinancialYearRange(aprDate, 4);
    expect(aprFy.label).toBe('FY 2026-27');
  });
});

