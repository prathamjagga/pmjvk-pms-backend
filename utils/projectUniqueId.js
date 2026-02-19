/**
 * Project Unique ID format: SSCCYYYYNNNN
 * - SS: 2 chars state initials (e.g. UP for Uttar Pradesh)
 * - CC: 2 chars sector initials from label (e.g. ED for Education)
 * - YYYY: 4 digits from base financial year (financialDetails.baseFinancialYearId): startYear + endYear last 2 digits each (e.g. 2425 for 2024-25)
 * - NNNN: 4 digit auto-increment sequence for that prefix
 * Example: UPED24250001
 */

const db = require("../models");

/**
 * Get 2-char state initials from state name.
 * "Uttar Pradesh" -> "UP", "Maharashtra" -> "MA"
 */
function getStateInitials(stateName) {
  if (!stateName || typeof stateName !== "string") return null;
  const trimmed = stateName.trim().toUpperCase();
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] || "") + (words[1][0] || "");
  }
  return trimmed.slice(0, 2) || null;
}

/**
 * Get 2-char sector initials from sector label (or name).
 */
function getSectorInitials(labelOrName) {
  if (!labelOrName || typeof labelOrName !== "string") return null;
  const s = labelOrName.trim().toUpperCase().slice(0, 2);
  return s.length === 2 ? s : null;
}

/**
 * Get 4-char FY part from financial year startYear and endYear.
 * 2024, 2025 -> "2425"
 */
function getFYPart(startYear, endYear) {
  if (startYear == null || endYear == null) return null;
  const s = String(Number(startYear) % 100).padStart(2, "0");
  const e = String(Number(endYear) % 100).padStart(2, "0");
  return s + e;
}

/**
 * Get next 4-digit sequence for the given 8-char prefix.
 * Finds max projectUniqueId with that prefix and increments last 4 digits.
 */
async function getNextSequence(prefix, transaction) {
  const list = await db.sequelize.query(
    `SELECT "projectUniqueId" FROM projects
     WHERE "projectUniqueId" LIKE :pattern
     ORDER BY "projectUniqueId" DESC
     LIMIT 1`,
    {
      replacements: { pattern: `${prefix}%` },
      transaction,
      type: db.sequelize.QueryTypes.SELECT,
    }
  );
  const current = Array.isArray(list) ? list[0] : null;
  const lastId = current?.projectUniqueId || null;
  let next = 1;
  if (lastId && lastId.length >= 12) {
    const seqPart = lastId.slice(-4);
    const num = parseInt(seqPart, 10);
    if (!Number.isNaN(num)) next = num + 1;
  }
  if (next > 9999) {
    throw new Error("Project unique ID sequence exhausted for prefix " + prefix);
  }
  return String(next).padStart(4, "0");
}

/**
 * Generate full 12-char project unique ID.
 * Uses districtId, sectorId and baseFinancialYearId (from financialDetails.baseFinancialYearId).
 * @returns {Promise<string|null>} Generated id or null if required data missing
 */
async function generateProjectUniqueId(
  districtId,
  sectorId,
  baseFinancialYearId,
  transaction
) {
  if (!districtId || !sectorId || !baseFinancialYearId) return null;

  const [district, sector, fy] = await Promise.all([
    db.districts.findByPk(districtId, {
      include: [{ model: db.states, as: "state", attributes: ["name"] }],
      transaction,
    }),
    db.sectors.findByPk(sectorId, { transaction, attributes: ["label", "name"] }),
    db.financialYears.findByPk(baseFinancialYearId, {
      transaction,
      attributes: ["startYear", "endYear"],
    }),
  ]);

  const stateInitials = district?.state?.name
    ? getStateInitials(district.state.name)
    : null;
  const sectorInitials = sector
    ? getSectorInitials(sector.label || sector.name)
    : null;
  const fyPart = fy ? getFYPart(fy.startYear, fy.endYear) : null;

  if (!stateInitials || !sectorInitials || !fyPart) return null;

  const prefix = stateInitials + sectorInitials + fyPart;
  const sequence = await getNextSequence(prefix, transaction);
  return prefix + sequence;
}

module.exports = {
  getStateInitials,
  getSectorInitials,
  getFYPart,
  getNextSequence,
  generateProjectUniqueId,
};
