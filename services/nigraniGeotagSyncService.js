"use strict";

const { parseStringPromise } = require("xml2js");
const db = require("../models");
const { invalidateDashboardCache } = require("../utils/cacheInvalidation");

const SOAP_URL =
  process.env.NIGRANI_SOAP_URL ||
  "http://103.39.134.234/PMJVKNIGRANI/public/ClientDataService.asmx";
const SOAP_ACTION = "http://tempuri.org/CDS_GetAllProjectsData";
const AUTH_PASSWORD =
  process.env.NIGRANI_SOAP_PASSWORD || "TU85MU1BODJFVzM3UE1TNDY1";

const PROJECT_ID_FIELD = "ProjectID";
const UNIT_ID_FIELD = "UnitID";
const LAT_FIELD = "Latitude";
const LNG_FIELD = "Longitude";
const IMAGE_ENTITY_TYPE = "PROJECT_UNIT_IMAGE";
const IMAGE_ATTACHMENT_TYPE = "image";
const MAX_PAGES = Number(process.env.NIGRANI_SYNC_MAX_PAGES || 500);

let syncInProgress = false;

const buildSoapEnvelope = (pageno) =>
  `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
               xmlns:xsd="http://www.w3.org/2001/XMLSchema"
               xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <CDS_GetAllProjectsData xmlns="http://tempuri.org/">
      <AuthenticationPassword>${AUTH_PASSWORD}</AuthenticationPassword>
      <paramMobile></paramMobile>
      <paramCGOType></paramCGOType>
      <paramState></paramState>
      <paramDistrict></paramDistrict>
      <paramBlock></paramBlock>
      <paramStatus></paramStatus>
      <paramProjectYear></paramProjectYear>
      <pageno>${pageno}</pageno>
      <param1></param1>
      <param2></param2>
      <param3></param3>
    </CDS_GetAllProjectsData>
  </soap:Body>
</soap:Envelope>`;

const fetchSoapPage = async (pageno) => {
  const response = await fetch(SOAP_URL, {
    method: "POST",
    headers: {
      "Content-Type": "text/xml; charset=utf-8",
      Accept: "text/xml",
      SOAPAction: `"${SOAP_ACTION}"`,
    },
    body: buildSoapEnvelope(pageno),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} on page ${pageno}: ${response.statusText}`);
  }

  return response.text();
};

const parsePageRecords = async (rawText) => {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  const jsonStart = trimmed.indexOf("[");
  const jsonEnd = trimmed.lastIndexOf("]");
  if (jsonStart !== -1 && jsonEnd !== -1 && jsonEnd > jsonStart) {
    try {
      const jsonPayload = trimmed.slice(jsonStart, jsonEnd + 1);
      const decoded = JSON.parse(jsonPayload);
      if (Array.isArray(decoded)) return decoded;
      if (decoded && Array.isArray(decoded.Table)) return decoded.Table;
      if (decoded && typeof decoded === "object") return [decoded];
    } catch (_) {
      // fall through
    }
  }

  try {
    const decoded = JSON.parse(trimmed);
    if (Array.isArray(decoded)) return decoded;
    if (decoded && Array.isArray(decoded.Table)) return decoded.Table;
    if (decoded && typeof decoded === "object") return [decoded];
  } catch (_) {
    // fall through
  }

  try {
    const parsed = await parseStringPromise(trimmed, {
      explicitArray: true,
      trim: true,
    });
    const rows = [];
    const findTables = (node) => {
      if (!node || typeof node !== "object") return;
      for (const [key, val] of Object.entries(node)) {
        if (key === "Table") {
          const tables = Array.isArray(val) ? val : [val];
          for (const table of tables) {
            const row = {};
            for (const [field, fieldVal] of Object.entries(table)) {
              if (field === "$") continue;
              row[field] = Array.isArray(fieldVal) ? fieldVal[0] : fieldVal;
            }
            rows.push(row);
          }
        } else {
          findTables(val);
        }
      }
    };
    findTables(parsed);
    return rows;
  } catch (_) {
    return [];
  }
};

const fetchAllRecords = async ({ onPageFetched } = {}) => {
  const allRecords = [];

  for (let page = 1; page <= MAX_PAGES; page++) {
    const rawText = await fetchSoapPage(page);
    const records = await parsePageRecords(rawText);

    if (!records || records.length === 0) break;

    allRecords.push(...records);
    if (onPageFetched) {
      onPageFetched({ page, pageCount: records.length, total: allRecords.length });
    }
  }

  return allRecords;
};

const parseCoordinate = (value) => {
  if (value == null || String(value).trim() === "") return null;
  const num = Number(value);
  return Number.isFinite(num) && num !== 0 ? num : null;
};

const createEmptyStats = () => ({
  total: 0,
  skippedNoId: 0,
  skippedNoCoords: 0,
  projectNotFound: 0,
  unitNotFound: 0,
  alreadyHasCoords: 0,
  wouldUpdate: 0,
  updated: 0,
  attachmentsCreated: 0,
  attachmentsSkipped: 0,
  attachmentsWouldCreate: 0,
  attachmentsFailed: 0,
  failed: 0,
  errors: [],
});

const normalizePath = (value) =>
  String(value || "").trim().toLowerCase().replace(/\\/g, "/");

const truncateProgress = (value) => {
  if (value == null || String(value).trim() === "") return null;
  return String(value).trim().slice(0, 3);
};

const parseApiUnitId = (apiUnitId, apiProjectId) => {
  const raw = String(apiUnitId || "").trim();
  if (!raw) {
    return { projectKey: String(apiProjectId || "").trim(), unitIndex: 0 };
  }

  const slashIndex = raw.lastIndexOf("/");
  if (slashIndex === -1) {
    return { projectKey: raw, unitIndex: 0 };
  }

  const projectKey = raw.slice(0, slashIndex).trim() || String(apiProjectId || "").trim();
  const unitIndex = Math.max(0, (parseInt(raw.slice(slashIndex + 1), 10) || 1) - 1);
  return { projectKey, unitIndex };
};

const getProjectUnits = (maps, projectId) => {
  const units = maps.unitsByProjectId.get(String(projectId)) || [];
  return units
    .slice()
    .sort((a, b) => String(a.Id).localeCompare(String(b.Id)));
};

const extractApiImages = (apiRecord) => {
  const logs = apiRecord.lstCDS_PPL;
  if (!logs) return [];

  const items = Array.isArray(logs) ? logs : [logs];
  const seenPaths = new Set();
  const images = [];

  for (const log of items) {
    const path = String(log.PPLImagePublicPath || log.PPLImagePath || "").trim();
    if (!path) continue;

    const key = normalizePath(path);
    if (seenPaths.has(key)) continue;
    seenPaths.add(key);

    images.push({
      path,
      name: path.split("/").pop() || "nigrani-photo",
      remarks: String(log.Remarks || "").trim() || null,
      status: String(apiRecord.CurrentStatus || "").trim() || null,
      progress: log.UnitsCompleted != null ? truncateProgress(log.UnitsCompleted) : null,
    });
  }

  return images;
};

const buildLookupMaps = async () => {
  const projects = await db.projects.findAll({
    attributes: ["Id", "projectUniqueId"],
    raw: true,
  });
  const projectByUniqueId = new Map();
  for (const project of projects) {
    const key = String(project.projectUniqueId ?? "").trim();
    if (key) projectByUniqueId.set(key, project.Id);
  }

  const units = await db.projectUnitDetails.findAll({
    attributes: ["Id", "projectId", "unitId", "lat", "lng"],
    raw: true,
  });

  const unitByUnitId = new Map();
  const unitsByProjectId = new Map();
  for (const unit of units) {
    const unitKey = String(unit.unitId ?? "").trim();
    if (unitKey) unitByUnitId.set(unitKey, unit);

    const projectKey = String(unit.projectId ?? "").trim();
    if (!projectKey) continue;
    if (!unitsByProjectId.has(projectKey)) unitsByProjectId.set(projectKey, []);
    unitsByProjectId.get(projectKey).push(unit);
  }

  return { projectByUniqueId, unitByUnitId, unitsByProjectId };
};

const buildExistingAttachmentKeys = async () => {
  const rows = await db.attachments.findAll({
    where: {
      entityType: IMAGE_ENTITY_TYPE,
      attachmentType: IMAGE_ATTACHMENT_TYPE,
    },
    attributes: ["entityId", "path"],
    raw: true,
  });

  return new Set(
    rows.map((row) => `${row.entityId}|${normalizePath(row.path)}`)
  );
};

const resolveTargetUnit = (apiRecord, maps) => {
  const apiUnitId = String(apiRecord[UNIT_ID_FIELD] ?? "").trim();
  const apiProjectId = String(apiRecord[PROJECT_ID_FIELD] ?? "").trim();

  if (apiUnitId && maps.unitByUnitId.has(apiUnitId)) {
    return maps.unitByUnitId.get(apiUnitId);
  }

  const { projectKey, unitIndex } = parseApiUnitId(apiUnitId, apiProjectId);
  const projectId =
    maps.projectByUniqueId.get(projectKey) ||
    maps.projectByUniqueId.get(apiProjectId);
  if (!projectId) return null;

  const projectUnits = getProjectUnits(maps, projectId);
  if (projectUnits.length === 0) return null;

  if (apiUnitId) {
    const byIndex = projectUnits[unitIndex];
    if (byIndex) return byIndex;
  }

  return (
    projectUnits.find((unit) => unit.lat == null || unit.lng == null) ||
    projectUnits[0]
  );
};

const syncRecords = async (records, { dryRun = false } = {}) => {
  const stats = createEmptyStats();
  stats.total = records.length;

  const maps = await buildLookupMaps();
  const existingAttachmentKeys = await buildExistingAttachmentKeys();

  for (let i = 0; i < records.length; i++) {
    const apiRecord = records[i];
    const apiProjectId = String(apiRecord[PROJECT_ID_FIELD] ?? "").trim();
    const apiUnitId = String(apiRecord[UNIT_ID_FIELD] ?? "").trim();
    const apiLat = parseCoordinate(apiRecord[LAT_FIELD]);
    const apiLng = parseCoordinate(apiRecord[LNG_FIELD]);
    const apiImages = extractApiImages(apiRecord);

    if (!apiProjectId) {
      stats.skippedNoId += 1;
      continue;
    }

    const targetUnit = resolveTargetUnit(apiRecord, maps);
    if (!targetUnit) {
      if (!maps.projectByUniqueId.has(apiProjectId)) {
        stats.projectNotFound += 1;
      } else {
        stats.unitNotFound += 1;
      }
      continue;
    }

    const updates = {};
    if (apiLat !== null && targetUnit.lat == null) updates.lat = apiLat;
    if (apiLng !== null && targetUnit.lng == null) updates.lng = apiLng;
    if (apiUnitId) updates.unitId = apiUnitId;

    const newAttachments = apiImages.filter((image) => {
      const key = `${targetUnit.Id}|${normalizePath(image.path)}`;
      if (existingAttachmentKeys.has(key)) {
        stats.attachmentsSkipped += 1;
        return false;
      }
      return true;
    });

    const hasCoordFieldUpdates = updates.lat != null || updates.lng != null;
    const finalLat = updates.lat ?? targetUnit.lat;
    const finalLng = updates.lng ?? targetUnit.lng;

    // Mark as Nigrani whenever lat/lng are updated, or API has coordinates for this unit.
    if (hasCoordFieldUpdates || (apiLat !== null && apiLng !== null)) {
      updates.isNigrani = 1;
      if (finalLat != null && finalLng != null) {
        updates.isGeotagged = 1;
      }
    } else if (newAttachments.length > 0) {
      updates.isNigrani = 1;
    }

    const hasUnitUpdates = Object.keys(updates).length > 0;
    if (!hasCoordFieldUpdates && apiLat === null && apiLng === null) {
      stats.skippedNoCoords += 1;
    } else if (!hasCoordFieldUpdates && hasUnitUpdates) {
      stats.alreadyHasCoords += 1;
    } else if (!hasCoordFieldUpdates && !hasUnitUpdates) {
      stats.alreadyHasCoords += 1;
    }

    if (!hasUnitUpdates && newAttachments.length === 0) {
      continue;
    }

    if (dryRun) {
      if (hasCoordFieldUpdates || updates.isNigrani === 1) stats.wouldUpdate += 1;
      stats.attachmentsWouldCreate += newAttachments.length;
      for (const image of newAttachments) {
        existingAttachmentKeys.add(`${targetUnit.Id}|${normalizePath(image.path)}`);
      }
      continue;
    }

    const transaction = await db.sequelize.transaction();
    try {
      if (hasUnitUpdates) {
        await db.projectUnitDetails.update(updates, {
          where: { Id: targetUnit.Id },
          transaction,
        });
        Object.assign(targetUnit, updates);
        if (apiUnitId) {
          maps.unitByUnitId.set(apiUnitId, targetUnit);
        }
        if (hasCoordFieldUpdates || updates.isNigrani === 1) {
          stats.updated += 1;
        }
      }

      for (const image of newAttachments) {
        await db.attachments.create(
          {
            entityId: targetUnit.Id,
            entityType: IMAGE_ENTITY_TYPE,
            attachmentType: IMAGE_ATTACHMENT_TYPE,
            path: image.path,
            name: image.name,
            remarks: image.remarks,
            status: image.status,
            progress: image.progress,
          },
          { transaction }
        );

        existingAttachmentKeys.add(`${targetUnit.Id}|${normalizePath(image.path)}`);
        stats.attachmentsCreated += 1;
      }

      await transaction.commit();
    } catch (err) {
      await transaction.rollback();
      stats.failed += 1;
      stats.errors.push({
        apiProjectId,
        unitDetailId: targetUnit.Id,
        message: err.message,
      });
    }
  }

  return stats;
};

const syncNigraniGeotagData = async ({ dryRun = false, onPageFetched } = {}) => {
  if (syncInProgress) {
    const error = new Error("A geotag sync is already in progress");
    error.statusCode = 409;
    throw error;
  }

  syncInProgress = true;
  try {
    const records = await fetchAllRecords({ onPageFetched });
    const stats = await syncRecords(records, { dryRun });

    if (!dryRun && (stats.updated > 0 || stats.attachmentsCreated > 0)) {
      await invalidateDashboardCache();
    }

    return {
      ...stats,
      fetched: records.length,
      withCoordinates: records.filter(
        (record) =>
          parseCoordinate(record[LAT_FIELD]) !== null ||
          parseCoordinate(record[LNG_FIELD]) !== null
      ).length,
      withImages: records.filter((record) => extractApiImages(record).length > 0).length,
    };
  } finally {
    syncInProgress = false;
  }
};

module.exports = {
  SOAP_URL,
  PROJECT_ID_FIELD,
  UNIT_ID_FIELD,
  LAT_FIELD,
  LNG_FIELD,
  IMAGE_ENTITY_TYPE,
  IMAGE_ATTACHMENT_TYPE,
  fetchSoapPage,
  parsePageRecords,
  fetchAllRecords,
  syncRecords,
  syncNigraniGeotagData,
};
