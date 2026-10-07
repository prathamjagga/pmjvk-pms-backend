"use strict";

const { generateTabularExport } = require("./tabularExport");
const { formatExportDateTime } = require("./exportFormat");
const { lakhsToRupees, toNumber } = require("./decimalMath");

const REMARKS_MAX_LENGTH = 200;

const trimRemarks = (remarks) => {
  const text = remarks == null ? "" : String(remarks);
  if (text.length <= REMARKS_MAX_LENGTH) return text;
  return `${text.slice(0, REMARKS_MAX_LENGTH)}...`;
};

const buildDocumentUrl = (document) => {
  const path = document?.path;
  if (!path) return "";
  const baseUrl = (process.env.PMS_BASE_URL || "").replace(/\/$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${baseUrl}/api/v1/pms${normalizedPath}`;
};

const userDisplayName = (user) => {
  if (!user) return "";
  if (user.name) return user.name;
  return [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
};

/** Listing tables store amounts in lakhs. Excel exports show rupees. */
const lakhsToExportRupees = (value) => {
  if (value == null || value === "") return "";
  return toNumber(lakhsToRupees(value));
};

const mapSharedFields = (row) => ({
  stateOrCgoName: row.cgo?.name || row.state?.name || "",
  stateId: row.stateId || "",
  cgoId: row.cgoId || "",
  financialYear: row.financialYearDetails?.value || row.financialYear || "",
  financialYearId: row.financialYear || "",
  remarks: trimRemarks(row.remarks),
  documentUrl: buildDocumentUrl(row.document),
});

const EXPORT_CONFIG = {
  MOTHER_SANCTION: {
    sheetName: "Mother Sanction",
    baseFileName: "mother-sanction",
    columns: [
      { header: "S.No.", key: "sno", width: 8 },
      { header: "Sanction Number", key: "sanctionNumber", width: 22 },
      { header: "State", key: "stateOrCgoName", width: 20 },
      { header: "Financial Year", key: "financialYear", width: 16 },
      { header: "Release Date", key: "releaseDate", width: 14 },
      { header: "Amount Allocated (Rs.)", key: "amountAllocated", width: 22 },
      { header: "Status", key: "statusName", width: 14 },
      { header: "Remarks", key: "remarks", width: 30 },
      { header: "Document URL", key: "documentUrl", width: 50 },
    ],
    mapRow: (row, index) => ({
      sno: index + 1,
      ...mapSharedFields(row),
      sanctionNumber: row.sanctionNumber || "",
      releaseDate: row.releaseDate || "",
      amountAllocated: lakhsToExportRupees(row.amountAllocated),
      statusName: row.statusDetails?.name || "",
    }),
  },
  CFI_RETURNS: {
    sheetName: "CFI Returns",
    baseFileName: "cfi-returns",
    columns: [
      { header: "S.No.", key: "sno", width: 8 },
      { header: "Amount (Rs.)", key: "amount", width: 18 },
      { header: "Return Date", key: "returnDate", width: 14 },
      { header: "State/CGO", key: "stateOrCgoName", width: 20 },
      { header: "UTR/Challan", key: "sanctionNo", width: 22 },
      { header: "Financial Year", key: "financialYear", width: 16 },
      { header: "Remarks", key: "remarks", width: 30 },
      { header: "Created By", key: "createdByName", width: 22 },
      { header: "Updated By", key: "updatedByName", width: 22 },
      { header: "Created At", key: "createdAt", width: 22 },
      { header: "Updated At", key: "updatedAt", width: 22 },
      { header: "Document URL", key: "documentUrl", width: 50 },
    ],
    mapRow: (row, index) => ({
      sno: index + 1,
      ...mapSharedFields(row),
      amount: lakhsToExportRupees(row.amount),
      returnDate: row.returnDate || "",
      sanctionNo: row.sanctionNo || "",
      createdByName: userDisplayName(row.creator),
      updatedByName: userDisplayName(row.updater),
      createdAt: formatExportDateTime(row.createdAt),
      updatedAt: formatExportDateTime(row.updatedAt),
    }),
  },
  CGO_CENTRAL_RELEASE: {
    sheetName: "CGO Central Release",
    baseFileName: "cgo-central-release",
    columns: [
      { header: "S.No.", key: "sno", width: 8 },
      { header: "Amount (Rs.)", key: "amount", width: 18 },
      { header: "Release Date", key: "releaseDate", width: 14 },
      { header: "State/CGO", key: "stateOrCgoName", width: 20 },
      { header: "Sanction No", key: "sanctionNo", width: 22 },
      { header: "Financial Year", key: "financialYear", width: 16 },
      { header: "Financial Year Id", key: "financialYearId", width: 18 },
      { header: "Remarks", key: "remarks", width: 30 },
      { header: "Document URL", key: "documentUrl", width: 50 },
    ],
    mapRow: (row, index) => ({
      sno: index + 1,
      ...mapSharedFields(row),
      amount: lakhsToExportRupees(row.amount),
      releaseDate: row.releaseDate || "",
      sanctionNo: row.sanctionNo || "",
    }),
  },
  INTEREST_REMIT: {
    sheetName: "Interest Remit",
    baseFileName: "interest-remit",
    columns: [
      { header: "S.No.", key: "sno", width: 8 },
      { header: "Amount (Rs.)", key: "amount", width: 18 },
      { header: "Remittance Date", key: "remittanceDate", width: 16 },
      { header: "State/CGO", key: "stateOrCgoName", width: 20 },
      { header: "State Id", key: "stateId", width: 18 },
      { header: "CGO Id", key: "cgoId", width: 18 },
      { header: "UTR/Challan", key: "sanctionNo", width: 22 },
      { header: "Financial Year", key: "financialYear", width: 16 },
      { header: "Status", key: "statusName", width: 14 },
      { header: "Remarks", key: "remarks", width: 30 },
      { header: "Document URL", key: "documentUrl", width: 50 },
    ],
    mapRow: (row, index) => ({
      sno: index + 1,
      ...mapSharedFields(row),
      amount: lakhsToExportRupees(row.amount),
      remittanceDate: row.remittanceDate || "",
      sanctionNo: row.sanctionNo || "",
      statusName: row.statusDetails?.name || "",
    }),
  },
  INTEREST_DEPOSIT_TO_CFI: {
    sheetName: "Interest Deposit To CFI",
    baseFileName: "interest-deposit-to-cfi",
    columns: [
      { header: "S.No.", key: "sno", width: 8 },
      { header: "Amount", key: "amount", width: 16 },
      { header: "Date", key: "date", width: 14 },
      { header: "Challan No", key: "challanNo", width: 22 },
      { header: "State", key: "stateOrCgoName", width: 20 },
      { header: "State Id", key: "stateId", width: 18 },
      { header: "Financial Year", key: "financialYear", width: 16 },
      { header: "Remarks", key: "remarks", width: 30 },
      { header: "Document URL", key: "documentUrl", width: 50 },
    ],
    mapRow: (row, index) => ({
      sno: index + 1,
      ...mapSharedFields(row),
      amount: row.amount ?? "",
      date: row.date || "",
      challanNo: row.challanNo || "",
    }),
  },
  STATE_RELEASE: {
    sheetName: "State Release",
    baseFileName: "state-release",
    columns: [
      { header: "S.No.", key: "sno", width: 8 },
      { header: "Amount (Rs.)", key: "amount", width: 18 },
      { header: "Release Date", key: "releaseDate", width: 14 },
      { header: "Release No", key: "releaseNo", width: 22 },
      { header: "Sanction No", key: "sanctionNo", width: 22 },
      { header: "State", key: "stateOrCgoName", width: 20 },
      { header: "State Id", key: "stateId", width: 18 },
      { header: "Financial Year", key: "financialYear", width: 16 },
      { header: "Remarks", key: "remarks", width: 30 },
      { header: "Document URL", key: "documentUrl", width: 50 },
    ],
    mapRow: (row, index) => ({
      sno: index + 1,
      ...mapSharedFields(row),
      amount: lakhsToExportRupees(row.amount),
      releaseDate: row.releaseDate || "",
      releaseNo: row.releaseNo || "",
      sanctionNo: row.sanctionNo || "",
    }),
  },
};

async function generateFinanceAdminExport(entityType, data) {
  const config = EXPORT_CONFIG[entityType];
  if (!config) {
    const err = new Error(`Unsupported finance-admin export entity: ${entityType}`);
    err.statusCode = 400;
    throw err;
  }

  const rows = (data || []).map((row, index) => config.mapRow(row, index));
  const dateStamp = new Date().toISOString().slice(0, 10);

  return generateTabularExport({
    rows,
    columns: config.columns,
    format: "excel",
    baseFileName: `${config.baseFileName}-${dateStamp}`,
    sheetName: config.sheetName,
  });
}

function getFinanceAdminExportColumns(entityType) {
  return (EXPORT_CONFIG[entityType]?.columns || []).map((c) => c.header);
}

module.exports = {
  EXPORT_CONFIG,
  generateFinanceAdminExport,
  getFinanceAdminExportColumns,
};
