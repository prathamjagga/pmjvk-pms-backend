"use strict";

const EXCLUDED_VALID_STATE_NAMES = [
  "Andaman & Nicobar",
  "CHANDIGARH",
  "DADRA AND NAGAR HAVELI",
  "DAMAN AND DIU",
  "LADAKH",
  "LAKSHADWEEP",
  "PONDICHERRY",
  "THE DADRA AND NAGAR HAVELI",
];

/** Exact state.name values treated as union territories for list filters. */
const UNION_TERRITORY_STATE_NAMES = [
  "Andaman & Nicobar",
  "CHANDIGARH",
  "DADRA AND NAGAR HAVELI",
  "DAMAN AND DIU",
  "DELHI",
  "LAKSHADWEEP",
  "THE DADRA AND NAGAR HAVELI",
  "LADAKH",
  "PONDICHERRY",
];

module.exports = {
  EXCLUDED_VALID_STATE_NAMES,
  UNION_TERRITORY_STATE_NAMES,
};
