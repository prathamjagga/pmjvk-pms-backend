"use strict";

const redisService = require("../utils/redisService");

// Import filter utilities
const {
  parseIsMsdp,
  parseIsNigrani,
  hasFilterValue,
  addLegacyYearFilter,
  applyCpoPmjvkExclusions,
} = require("./dashboard/filterUtils");

// Filters for every isNigrani=true call:
// - excludeUtProjects / excludeToBeDroppedUnits apply to the PMJVK (non-Nigrani) dashboards
//   only, so they are removed and Nigrani figures never change with them.
// - isMsdp applies the same approval-year window as the PMJVK path: false = 2018-19
//   onwards, true = up to 2017-18, "all" or not sent = every year.
const withoutPmjvkOnlyFlags = (filters = {}) => {
  const { excludeUtProjects, excludeToBeDroppedUnits, ...rest } = filters;
  return addLegacyYearFilter(rest, parseIsMsdp(rest.isMsdp));
};

// Import main dashboard engines
const {
  getDashboard,
  getFinancialSummary,
  getProjectTypeStateSummary,
  getHomepageData,
  getPmjvkLegacyDashboard,
  getNigraniLegacyDashboard,
  getPmjvkDashboardMotherSanction,
  getPfmsDataAggregates,
  getPmjvkDashboardSummaryCards,
} = require("./dashboard/mainDashboard");
const { attachCpoUnitDetails } = require("./dashboard/cpoMapLocations");

// Import status counts, paginated units and breakdowns
const {
  getPmjvkLegacyDashboardSectorWise,
  getNigraniLegacyDashboardSectorWise,
  getPmjvkLegacyDashboardProjectUnitsPaginated,
  getNigraniLegacyDashboardProjectUnitsPaginated,
  forEachNigraniExportUnitBatch,
  getPmjvkYearwiseStatusProjects,
  getPmjvkProjectStatusUnits,
  getPmjvkLegacyStatewiseStatusCounts,
  getNigraniLegacyStatewiseStatusCounts,
  getPmjvkLegacyDistrictwiseStatusCounts,
  getNigraniLegacyDistrictwiseStatusCounts,
  getPmjvkLegacyYearwiseStatusCounts,
  getNigraniLegacyYearwiseStatusCounts,
  getPmjvkLegacyDistrictwiseGeotaggedBreakdown,
  getNigraniLegacyStatewiseGeotaggedBreakdown,
  getNigraniLegacyDistrictwiseGeotaggedBreakdown,
  getNigraniLegacyStateDistrictBlockwiseGeotaggedBreakdown,
  getPmjvkLegacyYearwiseUcStatus,
  getNigraniLegacyYearwiseUcStatus,
  getPmjvkStatewiseAspirationalBlockCounts
} = require("./dashboard/statusCounts");

const VALID_PMJVK_STATUSES = [
  "Completed",
  "WIP",
  "All",
  "Not Started",
  "Overdue",
];

// Empty filters are left out of the key, so the same data gets the same key whichever
// fields the caller's filter object happens to list (the controllers send ~25 fields,
// the startup cache warm-up sends 10 — with every key included they never matched).
const getCacheKey = (prefix, params = {}) => {
  const cacheNamespace =
    params.isCPO === true ? `${prefix}:cpo-scope-v2` : prefix;
  const keys = Object.keys(params || {}).filter(
    (key) => params[key] !== undefined && params[key] !== null && String(params[key]).trim() !== ""
  );
  if (keys.length === 0) {
    return `pms:dashboard:${cacheNamespace}:all`;
  }
  const sortedParams = keys
    .sort()
    .map(key => `${key}:${params[key] ?? ""}`)
    .join(":");
  return `pms:dashboard:${cacheNamespace}:${sortedParams}`;
};

// Cache misses being computed right now, by cache key. When the cache is cold (deploy,
// Redis restart or down, new filter combination), every user opening the dashboard would
// otherwise run the same heavy queries in parallel and exhaust the DB pool, so other APIs
// time out (SequelizeConnectionAcquireTimeoutError). Identical requests share one run.
const cacheMissInflight = new Map();

const withCaching = (fn, name, ttl = 86400) => {
  return async (...args) => {
    const params = args[0] || {};
    const cacheKey = getCacheKey(name, params);
    const cached = await redisService.get(cacheKey);
    if (cached) return cached;

    const existing = cacheMissInflight.get(cacheKey);
    if (existing) return existing;

    const pending = (async () => {
      const result = await fn(...args);
      await redisService.set(cacheKey, result, ttl);
      return result;
    })();
    cacheMissInflight.set(cacheKey, pending);
    try {
      return await pending;
    } finally {
      cacheMissInflight.delete(cacheKey);
    }
  };
};

/* ─────────────────────────────────────────────
   Delegated Dashboard Wrappers
───────────────────────────────────────────── */

const getPmjvkDashboard = async (filters = {}) => {
  const isNigrani = parseIsNigrani(filters.isNigrani);
  let dashboard;
  if (isNigrani === true) {
    dashboard = await getNigraniLegacyDashboard(withoutPmjvkOnlyFlags(filters));
  } else {
    const dashboardFilters = applyCpoPmjvkExclusions(filters);
    const isMsdp = parseIsMsdp(filters.isMsdp);
    dashboard = await getPmjvkLegacyDashboard(
      addLegacyYearFilter(dashboardFilters, isMsdp)
    );

    if (filters.isCPO === true) {
      const unitDetails = await getPmjvkDashboardProjectUnitsPaginated(
        dashboardFilters
      );
      return attachCpoUnitDetails(dashboard, unitDetails);
    }
  }

  return dashboard;
};

const getPmjvkDashboardSectorWise = async (filters = {}) => {
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isNigrani == true) {
    return getNigraniLegacyDashboardSectorWise(withoutPmjvkOnlyFlags(filters));
  }
  const isMsdp = parseIsMsdp(filters.isMsdp);
  return getPmjvkLegacyDashboardSectorWise(addLegacyYearFilter(filters, isMsdp));
};

const getPmjvkDashboardProjectUnitsPaginated = async (filters = {}) => {
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isNigrani === true) {
    return getNigraniLegacyDashboardProjectUnitsPaginated(withoutPmjvkOnlyFlags(filters));
  }
  const isMsdp = parseIsMsdp(filters.isMsdp);
  return getPmjvkLegacyDashboardProjectUnitsPaginated(addLegacyYearFilter(filters, isMsdp));
};

const getPmjvkStatewiseStatusCounts = async (filters = {}) => {
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isNigrani === true) {
    return getNigraniLegacyStatewiseStatusCounts(withoutPmjvkOnlyFlags(filters));
  }
  const isMsdp = parseIsMsdp(filters.isMsdp);
  return getPmjvkLegacyStatewiseStatusCounts(addLegacyYearFilter(filters, isMsdp));
};

const getPmjvkDistrictwiseStatusCounts = async (filters = {}) => {
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isNigrani === true) {
    return getNigraniLegacyDistrictwiseStatusCounts(withoutPmjvkOnlyFlags(filters));
  }
  const isMsdp = parseIsMsdp(filters.isMsdp);
  return getPmjvkLegacyDistrictwiseStatusCounts(addLegacyYearFilter(filters, isMsdp));
};

const getPmjvkStatewiseGeotaggedBreakdown = async (filters = {}) => {
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isNigrani !== true) {
    const error = new Error("isNigrani=true is required");
    error.statusCode = 400;
    throw error;
  }
  return getNigraniLegacyStatewiseGeotaggedBreakdown(withoutPmjvkOnlyFlags(filters));
};

const getPmjvkStateDistrictBlockwiseGeotaggedBreakdown = async (filters = {}) => {
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isNigrani !== true) {
    const error = new Error("isNigrani=true is required");
    error.statusCode = 400;
    throw error;
  }
  return getNigraniLegacyStateDistrictBlockwiseGeotaggedBreakdown(withoutPmjvkOnlyFlags(filters));
};

const getPmjvkDistrictwiseGeotaggedBreakdown = async (filters = {}) => {
  if (!hasFilterValue(filters.stateId)) {
    const error = new Error("stateId is required");
    error.statusCode = 400;
    throw error;
  }

  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isNigrani === true) {
    return getNigraniLegacyDistrictwiseGeotaggedBreakdown(withoutPmjvkOnlyFlags(filters));
  }
  const isMsdp = parseIsMsdp(filters.isMsdp);
  return getPmjvkLegacyDistrictwiseGeotaggedBreakdown(addLegacyYearFilter(filters, isMsdp));
};

const getPmjvkYearwiseStatusCounts = async (filters = {}) => {
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isNigrani === true) {
    return getNigraniLegacyYearwiseStatusCounts(withoutPmjvkOnlyFlags(filters));
  }
  const isMsdp = parseIsMsdp(filters.isMsdp);
  return getPmjvkLegacyYearwiseStatusCounts(addLegacyYearFilter(filters, isMsdp));
};

const getPmjvkYearwiseUcStatus = async (filters = {}) => {
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isNigrani === true) {
    return getNigraniLegacyYearwiseUcStatus(withoutPmjvkOnlyFlags(filters));
  }
  const isMsdp = parseIsMsdp(filters.isMsdp);
  const result = await getPmjvkLegacyYearwiseUcStatus(addLegacyYearFilter(filters, isMsdp));
  return {
    ...result,
    yearWise: result.yearWise.map(
      ({
        statusTableCompletedPercentage,
        statusTableUcPercentage,
        statusTablePendingCr,
        statusTablePendingCrMinusBill,
        statusTableCentralBillAmount,
        statusTableTotalUcApproved,
        statusTablePercentageIncludingBills,
        ...row
      }) => row
    ),
  };
};

const getPmjvkDashboardSummary = async (filters = {}) => {
  const isMsdp = parseIsMsdp(filters.isMsdp);
  return getPmjvkDashboardSummaryCards(addLegacyYearFilter(filters, isMsdp));
};

// Projects behind a clicked status count in the summary's year-wise table (same filters as the summary)
const getPmjvkYearwiseStatusProjectsList = async (filters = {}) => {
  const isMsdp = parseIsMsdp(filters.isMsdp);
  return getPmjvkYearwiseStatusProjects(addLegacyYearFilter(filters, isMsdp));
};

const getPmjvkDashboardProjectUnitsPaginatedCached = withCaching(
  getPmjvkDashboardProjectUnitsPaginated,
  "getPmjvkDashboardProjectUnitsPaginated:v17"
);

module.exports = {
  forEachNigraniExportUnitBatch: (filters, onBatch) =>
    forEachNigraniExportUnitBatch(withoutPmjvkOnlyFlags(filters), onBatch),
  getDashboard: withCaching(getDashboard, "getDashboard"),
  getFinancialSummary: withCaching(getFinancialSummary, "getFinancialSummary"),
  getProjectTypeStateSummary: withCaching(getProjectTypeStateSummary, "getProjectTypeStateSummary"),
  getHomepageData: withCaching(getHomepageData, "getHomepageData"),
  getPmjvkDashboard: withCaching(getPmjvkDashboard, "getPmjvkDashboard:v14"),
  getPmjvkDashboardSectorWise: withCaching(
    getPmjvkDashboardSectorWise,
    "getPmjvkDashboardSectorWise:v8"
  ),
  getPmjvkDashboardProjectUnitsPaginated: async (filters = {}) => {
    const isNigraniExport =
      String(filters.export).toLowerCase() === "true" &&
      parseIsNigrani(filters.isNigrani) === true;
    if (isNigraniExport) {
      return getPmjvkDashboardProjectUnitsPaginated(filters);
    }
    const unitFilters =
      parseIsNigrani(filters.isNigrani) === true
        ? filters
        : applyCpoPmjvkExclusions(filters);
    return getPmjvkDashboardProjectUnitsPaginatedCached(
      unitFilters
    );
  },
  getPmjvkStatewiseStatusCounts: withCaching(getPmjvkStatewiseStatusCounts, "getPmjvkStatewiseStatusCounts:v10"),
  getPmjvkDistrictwiseStatusCounts: withCaching(getPmjvkDistrictwiseStatusCounts, "getPmjvkDistrictwiseStatusCounts:v8"),
  getPmjvkYearwiseStatusCounts: withCaching(getPmjvkYearwiseStatusCounts, "getPmjvkYearwiseStatusCounts:v7"),
  getPmjvkStatewiseAspirationalBlockCounts: withCaching(getPmjvkStatewiseAspirationalBlockCounts, "getPmjvkStatewiseAspirationalBlockCounts:v2"),
  getPmjvkStatewiseGeotaggedBreakdown: withCaching(getPmjvkStatewiseGeotaggedBreakdown, "getPmjvkStatewiseGeotaggedBreakdown:v5"),
  getPmjvkStateDistrictBlockwiseGeotaggedBreakdown: withCaching(
    getPmjvkStateDistrictBlockwiseGeotaggedBreakdown,
    "getPmjvkStateDistrictBlockwiseGeotaggedBreakdown:v6"
  ),
  getPmjvkDistrictwiseGeotaggedBreakdown: withCaching(getPmjvkDistrictwiseGeotaggedBreakdown, "getPmjvkDistrictwiseGeotaggedBreakdown:v5"),
  getPmjvkYearwiseUcStatus: withCaching(getPmjvkYearwiseUcStatus, "getPmjvkYearwiseUcStatus:v7"),
  getPmjvkDashboardMotherSanction: withCaching(
    getPmjvkDashboardMotherSanction,
    "getPmjvkDashboardMotherSanction"
  ),
  getPfmsDataAggregates: withCaching(getPfmsDataAggregates, "getPfmsDataAggregates:v2"),
  getPmjvkDashboardSummary: withCaching(getPmjvkDashboardSummary, "getPmjvkDashboardSummary:v9"),
  getPmjvkYearwiseStatusProjects: withCaching(getPmjvkYearwiseStatusProjectsList, "getPmjvkYearwiseStatusProjects:v4"),
  getPmjvkProjectStatusUnits: withCaching(getPmjvkProjectStatusUnits, "getPmjvkProjectStatusUnits:v2"),
  VALID_PMJVK_STATUSES,
};
