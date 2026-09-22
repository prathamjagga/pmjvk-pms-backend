"use strict";

const Decimal = require("decimal.js");

Decimal.set({ precision: 40 });
Decimal.prototype.toJSON = function toJSON() {
  return this.toNumber();
};

const LAKHS_TO_RUPEES = 100000;

const isEmpty = (value) => value === null || value === undefined || value === "";

const D = (value) => {
  if (value instanceof Decimal) return value;
  if (isEmpty(value)) return new Decimal(0);
  if (typeof value === "number" && !Number.isFinite(value)) return new Decimal(0);
  try {
    return new Decimal(value);
  } catch {
    return new Decimal(0);
  }
};

const toNumber = (value) => D(value).toNumber();

const toNumberOrNull = (value) => {
  if (isEmpty(value)) return null;
  try {
    const d = value instanceof Decimal ? value : new Decimal(value);
    if (!d.isFinite()) return null;
    return d.toNumber();
  } catch {
    return null;
  }
};

const add = (...values) => values.reduce((acc, value) => acc.plus(D(value)), new Decimal(0));

const sub = (a, b) => D(a).minus(D(b));

const mul = (a, b) => D(a).times(D(b));

const div = (a, b) => {
  const denom = D(b);
  if (denom.isZero()) return new Decimal(0);
  return D(a).div(denom);
};

const max = (...values) => Decimal.max(...values.map(D));

const min = (...values) => Decimal.min(...values.map(D));

const gt = (a, b) => D(a).gt(D(b));
const gte = (a, b) => D(a).gte(D(b));
const lt = (a, b) => D(a).lt(D(b));
const lte = (a, b) => D(a).lte(D(b));

const rupeesToLakhs = (rupees) => D(rupees).div(LAKHS_TO_RUPEES);
const lakhsToRupees = (lakhs) => D(lakhs).times(LAKHS_TO_RUPEES);

const toFixedNumber = (value, digits = 2) => Number(D(value).toFixed(digits));

/** Truncate toward zero to `digits` decimal places (no rounding). */
const toTruncatedNumber = (value, digits = 2) =>
  Number(D(value).toDecimalPlaces(digits, Decimal.ROUND_DOWN));

const percent = (numerator, denominator) =>
  gt(denominator, 0) ? mul(div(numerator, denominator), 100) : new Decimal(0);

const pendingAmount = (support, received) => max(0, sub(support, received));

const accum = (target, key, value, scale = 1) => {
  target[key] = D(target[key]).plus(D(value).times(D(scale)));
};

const sqlNumeric = (expression) => `CAST((${expression}) AS NUMERIC)`;

const sqlRupeesToLakhs = (expression) =>
  `(${sqlNumeric(expression)} / 100000)`;

// central_share_bill (not total_billed_amount) — total_billed_amount is the
// combined central+state gross bill total, while centralSupport is
// central-only. Subtracting the gross total here double-counts the state's
// share against the central ceiling, making a project's central headroom
// look exhausted using money that was actually the state's share.
// central_share_bill is the central-only portion (kept in sync with
// total_billed_amount by the same PATCH /billed-amount route, in rupees
// too, so the same ÷100000 conversion applies).
const SQL_REMAINING_CENTRAL_UC = `(
  ${sqlNumeric(`COALESCE("financialDetails"."centralSupport", 0)`)}
  - (
      ${sqlNumeric(`COALESCE("financialDetails"."totalCentralUcReceived", 0)`)}
      + ${sqlRupeesToLakhs(`COALESCE("financialDetails"."central_share_bill", 0)`)}
    )
)`;

module.exports = {
  Decimal,
  D,
  toNumber,
  toNumberOrNull,
  add,
  sub,
  mul,
  div,
  max,
  min,
  gt,
  gte,
  lt,
  lte,
  rupeesToLakhs,
  lakhsToRupees,
  toFixedNumber,
  toTruncatedNumber,
  percent,
  pendingAmount,
  accum,
  sqlNumeric,
  sqlRupeesToLakhs,
  SQL_REMAINING_CENTRAL_UC,
  LAKHS_TO_RUPEES,
};
