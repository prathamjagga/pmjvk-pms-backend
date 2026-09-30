"use strict";

const redisService = require("../utils/redisService");

// Import filter utilities
const {
  parseIsMsdp,
  parseIsNigrani,
  hasFilterValue,
  addLegacyYearFilter
} = require("./dashboard/filterUtils");

// Import main dashboard engines
const {
  getDashboard,
  getFinancialSummary,
  getProjectTypeStateSummary,
  getHomepageData,
  getPmjvkLegacyDashboard,
  getNigraniLegacyDashboard,
  getPmjvkLegacyDashboardHeaderData,
  getNigraniLegacyDashboardHeaderData,
  getPmjvkDashboardMotherSanction,
  getPfmsDataAggregates,
  getPmjvkDashboardSummaryCards,
} = require("./dashboard/mainDashboard");

// Import status counts, paginated units and breakdowns
const {
  getPmjvkLegacyDashboardSectorWise,
  getNigraniLegacyDashboardSectorWise,
  getPmjvkLegacyDashboardProjectUnitsPaginated,
  getNigraniLegacyDashboardProjectUnitsPaginated,
  getPmjvkLegacyStatewiseStatusCounts,
  getNigraniLegacyStatewiseStatusCounts,
  getPmjvkLegacyDistrictwiseStatusCounts,
  getNigraniLegacyDistrictwiseStatusCounts,
  getPmjvkLegacyYearwiseStatusCounts,
  getNigraniLegacyYearwiseStatusCounts,
  getPmjvkLegacyStatewiseGeotaggedBreakdown,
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

const getCacheKey = (prefix, params = {}) => {
  if (!params || Object.keys(params).length === 0) {
    return `pms:dashboard:${prefix}:all`;
  }
  const sortedParams = Object.keys(params)
    .sort()
    .map(key => `${key}:${params[key] ?? ""}`)
    .join(":");
  return `pms:dashboard:${prefix}:${sortedParams}`;
};

const withCaching = (fn, name, ttl = 86400) => {
  return async (...args) => {
    const params = args[0] || {};
    const cacheKey = getCacheKey(name, params);
    const cached = await redisService.get(cacheKey);
    if (cached) return cached;

    const result = await fn(...args);
    await redisService.set(cacheKey, result, ttl);
    return result;
  };
};

/* ─────────────────────────────────────────────
   Delegated Dashboard Wrappers
───────────────────────────────────────────── */

const getPmjvkDashboard = async (filters = {}) => {
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isNigrani === true) {
    return getNigraniLegacyDashboard(filters);
  }
  const isMsdp = parseIsMsdp(filters.isMsdp);
  return getPmjvkLegacyDashboard(addLegacyYearFilter(filters, isMsdp));
};

const getPmjvkDashboardSectorWise = async (filters = {}) => {
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isNigrani == true) {
    return getNigraniLegacyDashboardSectorWise(filters);
  }
  const isMsdp = parseIsMsdp(filters.isMsdp);
  return getPmjvkLegacyDashboardSectorWise(addLegacyYearFilter(filters, isMsdp));
};

const getPmjvkDashboardProjectUnitsPaginated = async (filters = {}) => {
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isNigrani === true) {
    return getNigraniLegacyDashboardProjectUnitsPaginated(filters);
  }
  const isMsdp = parseIsMsdp(filters.isMsdp);
  return getPmjvkLegacyDashboardProjectUnitsPaginated(addLegacyYearFilter(filters, isMsdp));
};

const getPmjvkDashboardHeaderData = async (filters = {}) => {
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isNigrani === true) {
    return getNigraniLegacyDashboardHeaderData(filters);
  }
  const isMsdp = parseIsMsdp(filters.isMsdp);
  return getPmjvkLegacyDashboardHeaderData(addLegacyYearFilter(filters, isMsdp));
};

const getPmjvkStatewiseStatusCounts = async (filters = {}) => {
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isNigrani === true) {
    return getNigraniLegacyStatewiseStatusCounts(filters);
  }
  const isMsdp = parseIsMsdp(filters.isMsdp);
  return getPmjvkLegacyStatewiseStatusCounts(addLegacyYearFilter(filters, isMsdp));
};

const getPmjvkDistrictwiseStatusCounts = async (filters = {}) => {
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isNigrani === true) {
    return getNigraniLegacyDistrictwiseStatusCounts(filters);
  }
  const isMsdp = parseIsMsdp(filters.isMsdp);
  return getPmjvkLegacyDistrictwiseStatusCounts(addLegacyYearFilter(filters, isMsdp));
};

const getPmjvkStatewiseGeotaggedBreakdown = async (filters = {}) => {
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isNigrani === true) {
    return getNigraniLegacyStatewiseGeotaggedBreakdown(filters);
  }
  const isMsdp = parseIsMsdp(filters.isMsdp);
  return getPmjvkLegacyStatewiseGeotaggedBreakdown(addLegacyYearFilter(filters, isMsdp));
};

const getPmjvkStateDistrictBlockwiseGeotaggedBreakdown = async (filters = {}) => {
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isNigrani !== true) {
    const error = new Error("isNigrani=true is required");
    error.statusCode = 400;
    throw error;
  }
  return getNigraniLegacyStateDistrictBlockwiseGeotaggedBreakdown(filters);
};

const getPmjvkDistrictwiseGeotaggedBreakdown = async (filters = {}) => {
  if (!hasFilterValue(filters.stateId)) {
    const error = new Error("stateId is required");
    error.statusCode = 400;
    throw error;
  }

  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isNigrani === true) {
    return getNigraniLegacyDistrictwiseGeotaggedBreakdown(filters);
  }
  const isMsdp = parseIsMsdp(filters.isMsdp);
  return getPmjvkLegacyDistrictwiseGeotaggedBreakdown(addLegacyYearFilter(filters, isMsdp));
};

const getPmjvkYearwiseStatusCounts = async (filters = {}) => {
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isNigrani === true) {
    return getNigraniLegacyYearwiseStatusCounts(filters);
  }
  const isMsdp = parseIsMsdp(filters.isMsdp);
  return getPmjvkLegacyYearwiseStatusCounts(addLegacyYearFilter(filters, isMsdp));
};

const getPmjvkYearwiseUcStatus = async (filters = {}) => {
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isNigrani === true) {
    return getNigraniLegacyYearwiseUcStatus(filters);
  }
  const isMsdp = parseIsMsdp(filters.isMsdp);
  return getPmjvkLegacyYearwiseUcStatus(addLegacyYearFilter(filters, isMsdp));
};

const getPmjvkDashboardSummary = async (filters = {}) => {
  const isMsdp = parseIsMsdp(filters.isMsdp);
  return getPmjvkDashboardSummaryCards(addLegacyYearFilter(filters, isMsdp));
};

const getPmjvkDashboardProjectUnitsPaginatedCached = withCaching(
  getPmjvkDashboardProjectUnitsPaginated,
  "getPmjvkDashboardProjectUnitsPaginated"
);

module.exports = {
  getDashboard: withCaching(getDashboard, "getDashboard"),
  getFinancialSummary: withCaching(getFinancialSummary, "getFinancialSummary"),
  getProjectTypeStateSummary: withCaching(getProjectTypeStateSummary, "getProjectTypeStateSummary"),
  getHomepageData: withCaching(getHomepageData, "getHomepageData"),
  getPmjvkDashboard: withCaching(getPmjvkDashboard, "getPmjvkDashboard"),
  getPmjvkDashboardSectorWise: withCaching(
    getPmjvkDashboardSectorWise,
    "getPmjvkDashboardSectorWise"
  ),
  getPmjvkDashboardProjectUnitsPaginated: async (filters = {}) => {
    const isNigraniExport =
      String(filters.export).toLowerCase() === "true" &&
      parseIsNigrani(filters.isNigrani) === true;
    if (isNigraniExport) {
      return getPmjvkDashboardProjectUnitsPaginated(filters);
    }
    return getPmjvkDashboardProjectUnitsPaginatedCached(filters);
  },
  getPmjvkDashboardHeaderData: withCaching(getPmjvkDashboardHeaderData, "getPmjvkDashboardHeaderData"),
  getPmjvkStatewiseStatusCounts: withCaching(getPmjvkStatewiseStatusCounts, "getPmjvkStatewiseStatusCounts"),
  getPmjvkDistrictwiseStatusCounts: withCaching(getPmjvkDistrictwiseStatusCounts, "getPmjvkDistrictwiseStatusCounts"),
  getPmjvkYearwiseStatusCounts: withCaching(getPmjvkYearwiseStatusCounts, "getPmjvkYearwiseStatusCounts"),
  getPmjvkStatewiseAspirationalBlockCounts: withCaching(getPmjvkStatewiseAspirationalBlockCounts, "getPmjvkStatewiseAspirationalBlockCounts"),
  getPmjvkStatewiseGeotaggedBreakdown: withCaching(getPmjvkStatewiseGeotaggedBreakdown, "getPmjvkStatewiseGeotaggedBreakdown"),
  getPmjvkStateDistrictBlockwiseGeotaggedBreakdown: withCaching(
    getPmjvkStateDistrictBlockwiseGeotaggedBreakdown,
    "getPmjvkStateDistrictBlockwiseGeotaggedBreakdown"
  ),
  getPmjvkDistrictwiseGeotaggedBreakdown: withCaching(getPmjvkDistrictwiseGeotaggedBreakdown, "getPmjvkDistrictwiseGeotaggedBreakdown"),
  getPmjvkYearwiseUcStatus: withCaching(getPmjvkYearwiseUcStatus, "getPmjvkYearwiseUcStatus"),
  getPmjvkDashboardMotherSanction: withCaching(
    getPmjvkDashboardMotherSanction,
    "getPmjvkDashboardMotherSanction"
  ),
  getPfmsDataAggregates: withCaching(getPfmsDataAggregates, "getPfmsDataAggregates"),
  getPmjvkDashboardSummary: withCaching(getPmjvkDashboardSummary, "getPmjvkDashboardSummary"),
  VALID_PMJVK_STATUSES,
};
