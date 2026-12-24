"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.toDecimal = toDecimal;
exports.roundMoney = roundMoney;
exports.toNumber = toNumber;
exports.toMoneyString = toMoneyString;
exports.calculateLineItem = calculateLineItem;
exports.calculateDocumentTotals = calculateDocumentTotals;
exports.getIndianFinancialYearRange = getIndianFinancialYearRange;
exports.resolveDateRange = resolveDateRange;
const decimal_js_1 = __importDefault(require("decimal.js"));
decimal_js_1.default.set({ precision: 20, rounding: decimal_js_1.default.ROUND_HALF_UP });
function toDecimal(value) {
    if (value === null || value === undefined || value === '') {
        return new decimal_js_1.default(0);
    }
    return new decimal_js_1.default(value.toString());
}
function roundMoney(value) {
    return toDecimal(value).toDecimalPlaces(2, decimal_js_1.default.ROUND_HALF_UP);
}
function toNumber(value) {
    return roundMoney(value).toNumber();
}
function toMoneyString(value) {
    return roundMoney(value).toFixed(2);
}
/**
 * Decimal-safe line item calculation with explicit intra-state (CGST + SGST)
 * vs inter-state (IGST) GST split.
 */
function calculateLineItem(item, isInterState, defaultGstRate = 18) {
    const quantity = toDecimal(item.quantity || 1);
    const unitPrice = roundMoney(item.unitPrice || 0);
    const grossAmount = roundMoney(quantity.mul(unitPrice));
    let discountAmount = toDecimal(item.discountAmount || 0);
    let discountPercent = toDecimal(item.discountPercent || 0);
    if (discountAmount.gt(0)) {
        discountAmount = roundMoney(decimal_js_1.default.min(discountAmount, grossAmount));
        discountPercent = grossAmount.gt(0)
            ? discountAmount.div(grossAmount).mul(100).toDecimalPlaces(2, decimal_js_1.default.ROUND_HALF_UP)
            : new decimal_js_1.default(0);
    }
    else if (discountPercent.gt(0)) {
        discountPercent = decimal_js_1.default.min(discountPercent, new decimal_js_1.default(100));
        discountAmount = roundMoney(grossAmount.mul(discountPercent).div(100));
    }
    const taxableAmount = roundMoney(decimal_js_1.default.max(grossAmount.minus(discountAmount), 0));
    const gstRate = item.gstRate !== undefined && item.gstRate !== null
        ? toDecimal(item.gstRate)
        : toDecimal(defaultGstRate);
    const totalGst = roundMoney(taxableAmount.mul(gstRate).div(100));
    let cgst = new decimal_js_1.default(0);
    let sgst = new decimal_js_1.default(0);
    let igst = new decimal_js_1.default(0);
    if (isInterState) {
        igst = totalGst;
    }
    else {
        // Split evenly; if odd paise, keep sum exact: cgst + sgst == totalGst
        cgst = totalGst.div(2).toDecimalPlaces(2, decimal_js_1.default.ROUND_HALF_UP);
        sgst = roundMoney(totalGst.minus(cgst));
    }
    const totalAmount = roundMoney(taxableAmount.plus(cgst).plus(sgst).plus(igst));
    return {
        quantity,
        unitPrice,
        grossAmount,
        discountAmount,
        discountPercent,
        taxableAmount,
        gstRate,
        cgst,
        sgst,
        igst,
        totalAmount,
    };
}
function calculateDocumentTotals(rawItems, isInterState, defaultGstRate = 18) {
    const items = rawItems.map((i) => calculateLineItem(i, isInterState, defaultGstRate));
    let subtotal = new decimal_js_1.default(0);
    let discountTotal = new decimal_js_1.default(0);
    let taxableAmount = new decimal_js_1.default(0);
    let cgstTotal = new decimal_js_1.default(0);
    let sgstTotal = new decimal_js_1.default(0);
    let igstTotal = new decimal_js_1.default(0);
    let totalAmount = new decimal_js_1.default(0);
    for (const item of items) {
        subtotal = subtotal.plus(item.grossAmount);
        discountTotal = discountTotal.plus(item.discountAmount);
        taxableAmount = taxableAmount.plus(item.taxableAmount);
        cgstTotal = cgstTotal.plus(item.cgst);
        sgstTotal = sgstTotal.plus(item.sgst);
        igstTotal = igstTotal.plus(item.igst);
        totalAmount = totalAmount.plus(item.totalAmount);
    }
    return {
        subtotal: roundMoney(subtotal),
        discountTotal: roundMoney(discountTotal),
        taxableAmount: roundMoney(taxableAmount),
        cgstTotal: roundMoney(cgstTotal),
        sgstTotal: roundMoney(sgstTotal),
        igstTotal: roundMoney(igstTotal),
        totalAmount: roundMoney(totalAmount),
        items,
    };
}
/**
 * Determine Indian Financial Year (April 1 to March 31) start/end dates.
 */
function getIndianFinancialYearRange(referenceDate = new Date(), fyStartMonth = 4) {
    const year = referenceDate.getFullYear();
    const month = referenceDate.getMonth() + 1; // 1..12
    const startYear = month >= fyStartMonth ? year : year - 1;
    const startDate = new Date(startYear, fyStartMonth - 1, 1, 0, 0, 0, 0);
    const endDate = new Date(startYear + 1, fyStartMonth - 1, 0, 23, 59, 59, 999);
    const label = `FY ${startYear}-${String(startYear + 1).slice(-2)}`;
    return { startDate, endDate, label };
}
function resolveDateRange(preset, from, to, fyStartMonth = 4, day, month, year) {
    const now = new Date();
    if (day) {
        const start = new Date(`${day}T00:00:00.000`);
        const end = new Date(`${day}T23:59:59.999`);
        if (!isNaN(start.getTime()))
            return { startDate: start, endDate: end };
    }
    if (month) {
        const m = Number(month);
        const y = Number(year || now.getFullYear());
        if (m >= 1 && m <= 12 && y >= 1970) {
            return {
                startDate: new Date(y, m - 1, 1, 0, 0, 0, 0),
                endDate: new Date(y, m, 0, 23, 59, 59, 999),
            };
        }
    }
    if (year && !month && !preset) {
        const y = Number(year);
        if (y >= 1970) {
            return {
                startDate: new Date(y, 0, 1, 0, 0, 0, 0),
                endDate: new Date(y, 11, 31, 23, 59, 59, 999),
            };
        }
    }
    const p = (preset || 'all');
    if (p === 'custom' || (from && to)) {
        return {
            startDate: from ? new Date(`${from}T00:00:00.000Z`) : undefined,
            endDate: to ? new Date(`${to}T23:59:59.999Z`) : undefined,
        };
    }
    if (p === 'today') {
        const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
        const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
        return { startDate: start, endDate: end };
    }
    if (p === 'week') {
        const day = now.getDay();
        const diff = now.getDate() - day + (day === 0 ? -6 : 1);
        const start = new Date(now.getFullYear(), now.getMonth(), diff, 0, 0, 0, 0);
        const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
        return { startDate: start, endDate: end };
    }
    if (p === 'month') {
        const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
        const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
        return { startDate: start, endDate: end };
    }
    if (p === 'quarter') {
        const qMonth = Math.floor(now.getMonth() / 3) * 3;
        const start = new Date(now.getFullYear(), qMonth, 1, 0, 0, 0, 0);
        const end = new Date(now.getFullYear(), qMonth + 3, 0, 23, 59, 59, 999);
        return { startDate: start, endDate: end };
    }
    if (p === 'year' || p === 'fy') {
        const fy = getIndianFinancialYearRange(now, fyStartMonth);
        return { startDate: fy.startDate, endDate: fy.endDate };
    }
    return {};
}
