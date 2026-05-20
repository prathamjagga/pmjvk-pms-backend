"use strict";

require("dotenv").config();

const fs = require("fs");
const path = require("path");
const csv = require("csv-parser");
const db = require("../models");

const CSV_PATH = path.join(__dirname, "pmjvk_dump_all_States.csv");
const UNITS_JSON_PATH = path.join(__dirname, "units.json");
const PROJECT_ID_COLUMN_INDEX = 1;
const UNIT_ID_COLUMN_INDEX = 2;
const LAT_COLUMN_INDEX = 17;
const LONG_COLUMN_INDEX = 18;

const ENTITY_TYPE = "PROJECT_UNIT";
const ATTACHMENT_TYPE = "UNIT_PHOTO";

const normalizeCell = (value) => {
  if (value == null) return "";
  const trimmed = String(value).trim();
  if (trimmed === "" || trimmed.toUpperCase() === "NULL") return "";
  return trimmed;
};

const hasValue = (value) =>
  value != null && value !== undefined && String(value).trim() !== "";

const parseCoordinate = (value) => {
  if (!hasValue(value)) return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
};

const rowObjectToArray = (row) =>
  Object.keys(row)
    .sort((a, b) => Number(a) - Number(b))
    .map((key) => row[key]);

const shouldKeepRow = (row) => {
  const unitId = row[UNIT_ID_COLUMN_INDEX];
  return typeof unitId === "string" && unitId.endsWith("/1");
};

const keepFirstRowPerColumnValue = (
  rows,
  columnIndex = UNIT_ID_COLUMN_INDEX
) => {
  const seen = new Set();
  const deduped = [];

  for (const row of rows) {
    const key = String(row[columnIndex] ?? "").trim();
    if (!key || seen.has(key)) {
      continue;
    }
    seen.add(key);
    deduped.push(row);
  }

  return deduped;
};

const countUniqueColumnValues = (rows, columnIndex = UNIT_ID_COLUMN_INDEX) => {
  const unique = new Set();
  for (const row of rows) {
    const value = row[columnIndex];
    if (value !== undefined && value !== null && String(value).trim() !== "") {
      unique.add(String(value).trim());
    }
  }
  return unique.size;
};

/**
 * Loads pmjvk_dump_all_States.csv as an array of rows (each row is a string[]).
 * Skips the header row, keeps rows whose Unit ID (column 3) ends with "/1",
 * and keeps only the first row per Unit ID.
 */
const loadLatLngFromCsv = () =>
  new Promise((resolve, reject) => {
    const rows = [];
    let isHeaderRow = true;

    fs.createReadStream(CSV_PATH)
      .pipe(csv({ headers: false }))
      .on("data", (row) => {
        if (isHeaderRow) {
          isHeaderRow = false;
          return;
        }

        const rowArray = rowObjectToArray(row);
        if (shouldKeepRow(rowArray)) {
          rows.push(rowArray);
        }
      })
      .on("end", () =>
        resolve(keepFirstRowPerColumnValue(rows, UNIT_ID_COLUMN_INDEX))
      )
      .on("error", reject);
  });

const transformRowsToUnits = (rows) =>
  rows.map((row) => {
    const photo1Index = row.length - 2;
    const photo2Index = row.length - 1;

    return {
      projectId: normalizeCell(row[PROJECT_ID_COLUMN_INDEX]),
      unitId: normalizeCell(row[UNIT_ID_COLUMN_INDEX]),
      photo1: normalizeCell(row[photo1Index]),
      photo2: normalizeCell(row[photo2Index]),
      lat: normalizeCell(row[LAT_COLUMN_INDEX]),
      long: normalizeCell(row[LONG_COLUMN_INDEX]),
    };
  });

const exportUnitsToJson = async (outputPath = UNITS_JSON_PATH) => {
  const rows = await loadLatLngFromCsv();
  const units = transformRowsToUnits(rows);
  await fs.promises.writeFile(
    outputPath,
    JSON.stringify(units, null, 2),
    "utf8"
  );
  return { units, outputPath, count: units.length };
};

const createPhotoAttachment = async (
  entityId,
  photoPath,
  name,
  transaction
) => {
  await db.attachments.create(
    {
      entityId,
      entityType: ENTITY_TYPE,
      attachmentType: ATTACHMENT_TYPE,
      path: photoPath,
      name,
    },
    { transaction }
  );
};

const processUnitImport = async (unit, stats) => {
  const { projectId, unitId, photo1, photo2, lat, long: lngValue } = unit;

  if (!hasValue(projectId)) {
    stats.skippedNoProjectId += 1;
    return;
  }

  const transaction = await db.sequelize.transaction();

  try {
    const project = await db.projects.findOne({
      where: { projectUniqueId: projectId },
      attributes: ["Id"],
      transaction,
    });

    if (!project) {
      stats.projectNotFound += 1;
      await transaction.commit();
      return;
    }

    const unitDetail = await db.projectUnitDetails.findOne({
      where: { projectId: project.Id },
      order: [["Id", "ASC"]],
      transaction,
    });

    if (!unitDetail) {
      stats.unitDetailsNotFound += 1;
      await transaction.commit();
      return;
    }

    await unitDetail.update(
      {
        unitId: hasValue(unitId) ? String(unitId).trim() : unitDetail.unitId,
        lat: parseCoordinate(lat),
        lng: parseCoordinate(lngValue),
      },
      { transaction }
    );
    stats.unitsUpdated += 1;

    if (hasValue(photo1)) {
      await createPhotoAttachment(
        unitDetail.Id,
        String(photo1).trim(),
        "Photo 1",
        transaction
      );
      stats.photo1Created += 1;
    }

    if (hasValue(photo2)) {
      await createPhotoAttachment(
        unitDetail.Id,
        String(photo2).trim(),
        "Photo 2",
        transaction
      );
      stats.photo2Created += 1;
    }

    await transaction.commit();
    stats.processed += 1;
  } catch (error) {
    await transaction.rollback();
    stats.failed += 1;
    stats.errors.push({
      projectId,
      unitId,
      message: error.message,
    });
  }
};

const importUnitsToDatabase = async (units) => {
  const stats = {
    total: units.length,
    processed: 0,
    failed: 0,
    skippedNoProjectId: 0,
    projectNotFound: 0,
    unitDetailsNotFound: 0,
    unitsUpdated: 0,
    photo1Created: 0,
    photo2Created: 0,
    errors: [],
  };

  console.log(`Importing ${stats.total} units into database...`);

  for (let i = 0; i < units.length; i += 1) {
    await processUnitImport(units[i], stats);

    if ((i + 1) % 500 === 0 || i + 1 === units.length) {
      console.log(`Import progress: ${i + 1} / ${stats.total}`);
    }
  }

  return stats;
};

const run = async () => {
  const { units, outputPath, count } = await exportUnitsToJson();
  console.log(`Exported ${count} units to ${outputPath}`);
  if (units.length > 0) {
    console.log("Sample unit:", units[0]);
  }

  const stats = await importUnitsToDatabase(units);
  console.log("\nImport complete:");
  console.log(JSON.stringify(stats, null, 2));

  if (stats.errors.length > 0) {
    console.log("\nFirst 10 errors:");
    console.log(JSON.stringify(stats.errors.slice(0, 10), null, 2));
  }
};

module.exports = {
  loadLatLngFromCsv,
  keepFirstRowPerColumnValue,
  countUniqueColumnValues,
  transformRowsToUnits,
  exportUnitsToJson,
  importUnitsToDatabase,
  CSV_PATH,
  UNITS_JSON_PATH,
  PROJECT_ID_COLUMN_INDEX,
  UNIT_ID_COLUMN_INDEX,
  LAT_COLUMN_INDEX,
  LONG_COLUMN_INDEX,
};

if (require.main === module) {
  run()
    .catch((err) => {
      console.error("Failed:", err.message);
      process.exit(1);
    })
    .finally(async () => {
      await db.sequelize.close();
    });
}
