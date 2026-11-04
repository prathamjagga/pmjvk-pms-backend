"use strict";

const fs = require("fs");
const path = require("path");
const PizZip = require("pizzip");
const Docxtemplater = require("docxtemplater");
const fileServerClient = require("./fileServerClient");

const TEMPLATE_PATH = path.join(
  __dirname,
  "..",
  "templates",
  "Mother sanction.docx"
);

const { lakhsToRupees, toNumber, LAKHS_TO_RUPEES } = require("./decimalMath");

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];

const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

/** Two-digit number (0–99) → English words. */
function twoDigits(n) {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}

/** Integer rupees → Indian-style English words (crore / lakh / thousand). */
function integerToIndianWords(n) {
  if (n === 0) return "Zero";

  const parts = [];
  const crore = Math.floor(n / 1e7);
  n %= 1e7;
  const lakh = Math.floor(n / 1e5);
  n %= 1e5;
  const thousand = Math.floor(n / 1e3);
  n %= 1e3;
  const hundred = Math.floor(n / 100);
  const rest = n % 100;

  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (hundred) parts.push(`${ONES[hundred]} Hundred`);
  if (rest) parts.push(twoDigits(rest));

  return parts.join(" ");
}

/**
 * Format rupees with Indian grouping (e.g. 12,34,56,789.50).
 * @param {number} rupees
 */
function formatIndianCommaSeparated(rupees) {
  const n = Number(rupees);
  if (!Number.isFinite(n)) return "";
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
  }).format(n);
}

/**
 * Rupees → "Rupees … Only" using Indian crore/lakh scale.
 * @param {number} rupees
 */
function formatIndianAmountReadable(rupees) {
  const n = Number(rupees);
  if (!Number.isFinite(n)) return "";

  const abs = Math.abs(n);
  const whole = Math.floor(abs);
  const paise = Math.round((abs - whole) * 100);

  let words = integerToIndianWords(whole);
  if (paise > 0) {
    words = `${words} and ${twoDigits(paise)} Paise`;
  }

  const prefix = n < 0 ? "Minus " : "";
  return `${prefix}Rupees ${words} Only`;
}

/**
 * Build docxtemplater data for Mother sanction.docx.
 * amountAllocatedLakhs is stored in DB/system units (lakhs).
 */
function buildTemplateData({
  amountAllocatedLakhs,
  fyValue,
  stateName,
  sharingRatioValue,
  pmjvkSlsCode,
  pmjvkBankName,
  pmjvkBankAccount,
  pmjvkIfscCode,
  sanctionNumber,
  sanctionNo,
}) {
  const rupees = toNumber(lakhsToRupees(amountAllocatedLakhs));

  return {
    amountCommaSeperatedLocal: formatIndianCommaSeparated(rupees),
    amountReadableLocal: formatIndianAmountReadable(rupees),
    fyValue: fyValue || "",
    stateName: stateName || "",
    sharingRatioValue: sharingRatioValue || "",
    pmjvkSlsCode: pmjvkSlsCode || "",
    pmjvkBankName: pmjvkBankName || "",
    pmjvkBankAccount: pmjvkBankAccount || "",
    pmjvkIfscCode: pmjvkIfscCode || "",
    sanctionNo: sanctionNo || sanctionNumber || "",
  };
}

/**
 * Fill Mother sanction.docx and return a buffer + suggested file name.
 * @returns {{ buffer: Buffer, fileName: string, data: object }}
 */
function generateMotherSanctionDoc(input) {
  if (!fs.existsSync(TEMPLATE_PATH)) {
    throw new Error(`Mother sanction template not found at ${TEMPLATE_PATH}`);
  }

  const data = buildTemplateData(input);
  const content = fs.readFileSync(TEMPLATE_PATH);
  const zip = new PizZip(content);
  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
  });

  doc.render(data);

  const buffer = doc.getZip().generate({
    type: "nodebuffer",
    compression: "DEFLATE",
  });

  const safeSanction = String(input.sanctionNumber || "mother_sanction")
    .replaceAll(/[^\w.-]+/g, "_")
    .slice(0, 60);

  return {
    buffer,
    fileName: `${safeSanction}_Mother_Sanction.docx`,
    data,
  };
}

/**
 * Upload a generated .docx to the file server, into the same folder the
 * mother-sanction document upload uses (uploads/mother-sanction/<year>/<month>/).
 * Returns a multer-like file object ({ path: "/uploads/...", originalname }) for
 * saveDocumentAttachment.
 */
async function writeMotherSanctionDocFile(buffer, originalname) {
  const year = String(new Date().getFullYear());
  const month = String(new Date().getMonth() + 1).padStart(2, "0");
  const name = originalname || "Mother_Sanction.docx";

  const storedPath = await fileServerClient.uploadFile(
    {
      buffer,
      originalname: name,
      fieldname: "document",
      mimetype: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    },
    { location: "mother-sanction", keys: [year, month] }
  );

  return { path: storedPath, originalname: name };
}

module.exports = {
  TEMPLATE_PATH,
  LAKHS_TO_RUPEES,
  formatIndianCommaSeparated,
  formatIndianAmountReadable,
  buildTemplateData,
  generateMotherSanctionDoc,
  writeMotherSanctionDocFile,
};
