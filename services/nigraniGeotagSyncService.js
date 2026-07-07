"use strict";

const fs = require("fs");
const path = require("path");
const { parseStringPromise } = require("xml2js");
const db = require("../models");
const { invalidateDashboardCache } = require("../utils/cacheInvalidation");

// Persisted snapshot of the last sync so the Nigrani dashboard header can show the
// exact source numbers: Geo Tagged = geo records the SOAP API returned, and Total =
// source grand total (the API does NOT return a total, so it is configurable).
const SYNC_META_PATH =
  process.env.NIGRANI_SYNC_META_PATH ||
  path.join(__dirname, "..", "data", "nigraniSyncMeta.json");
const NIGRANI_SOURCE_TOTAL = Number(process.env.NIGRANI_SOURCE_TOTAL || 32097);

const readSyncMeta = () => {
  try {
    const raw = fs.readFileSync(SYNC_META_PATH, "utf8");
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") return parsed;
  } catch (_) {
    // no meta yet
  }
  return {};
};

const writeSyncMeta = (meta) => {
  try {
    fs.mkdirSync(path.dirname(SYNC_META_PATH), { recursive: true });
    fs.writeFileSync(SYNC_META_PATH, JSON.stringify(meta, null, 2), "utf8");
  } catch (err) {
    console.error("Failed to persist Nigrani sync meta:", err.message);
  }
};

/**
 * Returns the numbers the Nigrani dashboard header should display so it matches the
 * source Nigrani app. geoTaggedCount comes from the last sync; sourceTotal is
 * configurable via NIGRANI_SOURCE_TOTAL (API does not expose a grand total).
 */
const getNigraniDashboardMeta = () => {
  const meta = readSyncMeta();
  return {
    geoTaggedCount:
      typeof meta.geoTaggedCount === "number" ? meta.geoTaggedCount : null,
    sourceTotal:
      typeof meta.sourceTotal === "number" ? meta.sourceTotal : NIGRANI_SOURCE_TOTAL,
    geoStatusCounts:
      meta.geoStatusCounts && typeof meta.geoStatusCounts === "object"
        ? meta.geoStatusCounts
        : null,
    syncedAt: meta.syncedAt || null,
  };
};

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
const STATUS_FIELD = "CurrentStatus";
const IMAGE_ENTITY_TYPE = "PROJECT_UNIT_IMAGE";
const IMAGE_ATTACHMENT_TYPE = "image";
const MAX_PAGES = Number(process.env.NIGRANI_SYNC_MAX_PAGES || 500);

let syncInProgress = false;

const createIdleSyncStatus = () => ({
  inProgress: false,
  startedAt: null,
  finishedAt: null,
  lastResult: null,
  lastError: null,
  progress: { page: 0, pageCount: 0, fetched: 0 },
});

let syncStatus = createIdleSyncStatus();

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

/** Map Nigrani API CurrentStatus to dashboard status bucket. */
const mapApiStatusToBucket = (status) => {
  const normalized = String(status ?? "").trim().toLowerCase();
  if (normalized === "completed" || normalized === "complete") return "completed";
  if (
    normalized === "work in progress" ||
    normalized === "wip" ||
    normalized === "ongoing" ||
    normalized === "in progress"
  ) {
    return "wip";
  }
  if (
    normalized === "not started" ||
    normalized === "new" ||
    normalized === "" ||
    normalized === "not started yet"
  ) {
    return "notStarted";
  }
  return "other";
};

/** Tally geo-tagged record statuses from the SOAP API (matches source Nigrani app). */
const tallyGeoStatusFromApi = (records) => {
  const counts = { completed: 0, wip: 0, notStarted: 0, other: 0, total: 0 };
  for (const record of records) {
    const hasCoords =
      parseCoordinate(record[LAT_FIELD]) !== null &&
      parseCoordinate(record[LNG_FIELD]) !== null;
    if (!hasCoords) continue;
    counts.total += 1;
    const bucket = mapApiStatusToBucket(record[STATUS_FIELD]);
    counts[bucket] += 1;
  }
  return counts;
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

const UPDATE_CONCURRENCY = Number(process.env.NIGRANI_SYNC_UPDATE_CONCURRENCY || 10);
const ATTACHMENT_INSERT_CHUNK = Number(process.env.NIGRANI_SYNC_ATTACHMENT_CHUNK || 500);

// Run async tasks with a bounded concurrency to avoid exhausting the DB pool.
const runWithConcurrency = async (items, limit, worker) => {
  let index = 0;
  const runners = new Array(Math.min(limit, items.length)).fill(null).map(async () => {
    while (index < items.length) {
      const current = index++;
      await worker(items[current], current);
    }
  });
  await Promise.all(runners);
};

const syncRecords = async (records, { dryRun = false } = {}) => {
  const stats = createEmptyStats();
  stats.total = records.length;

  const maps = await buildLookupMaps();
  const existingAttachmentKeys = await buildExistingAttachmentKeys();

  // Group identical update payloads so many units collapse into a single
  // UPDATE ... WHERE Id IN (...) statement (e.g. units that already have coords
  // only need isNigrani/isGeotagged flags), and collect attachment rows for bulk insert.
  const updateGroups = new Map(); // payloadKey -> { updates, ids: [] }
  const attachmentRows = [];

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
      existingAttachmentKeys.add(key);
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

    if (hasUnitUpdates) {
      if (hasCoordFieldUpdates || updates.isNigrani === 1) {
        stats.wouldUpdate += 1;
        if (!dryRun) stats.updated += 1;
      }
      Object.assign(targetUnit, updates);
      if (apiUnitId) maps.unitByUnitId.set(apiUnitId, targetUnit);

      const payloadKey = JSON.stringify(updates);
      if (!updateGroups.has(payloadKey)) {
        updateGroups.set(payloadKey, { updates, ids: [] });
      }
      updateGroups.get(payloadKey).ids.push(targetUnit.Id);
    }

    for (const image of newAttachments) {
      attachmentRows.push({
        entityId: targetUnit.Id,
        entityType: IMAGE_ENTITY_TYPE,
        attachmentType: IMAGE_ATTACHMENT_TYPE,
        path: image.path,
        name: image.name,
        remarks: image.remarks,
        status: image.status,
        progress: image.progress,
      });
    }
    stats.attachmentsWouldCreate += newAttachments.length;
  }

  if (dryRun) {
    return stats;
  }

  // Apply grouped unit updates with bounded concurrency.
  const groups = Array.from(updateGroups.values());
  await runWithConcurrency(groups, UPDATE_CONCURRENCY, async (group) => {
    try {
      await db.projectUnitDetails.update(group.updates, {
        where: { Id: { [db.Sequelize.Op.in]: group.ids } },
      });
    } catch (err) {
      stats.updated -= group.ids.length;
      stats.failed += group.ids.length;
      stats.errors.push({ message: err.message, unitIds: group.ids.slice(0, 20) });
    }
  });

  // Bulk-insert attachments in chunks.
  for (let start = 0; start < attachmentRows.length; start += ATTACHMENT_INSERT_CHUNK) {
    const chunk = attachmentRows.slice(start, start + ATTACHMENT_INSERT_CHUNK);
    try {
      await db.attachments.bulkCreate(chunk);
      stats.attachmentsCreated += chunk.length;
    } catch (err) {
      stats.attachmentsFailed += chunk.length;
      stats.errors.push({ message: `attachment bulk insert: ${err.message}` });
    }
  }

  return stats;
};

async function executeNigraniGeotagSync({ dryRun = false, onPageFetched } = {}) {
  const records = await fetchAllRecords({
    onPageFetched: (info) => {
      syncStatus.progress = {
        page: info.page,
        pageCount: info.pageCount,
        fetched: info.total,
      };
      if (onPageFetched) onPageFetched(info);
    },
  });
  const stats = await syncRecords(records, { dryRun });

  if (!dryRun && (stats.updated > 0 || stats.attachmentsCreated > 0)) {
    await invalidateDashboardCache();
  }

  // Distinct geo-tagged units the API reported (dedupe by ProjectID+UnitID so
  // duplicate progress rows are not double counted).
  const geoKeys = new Set();
  for (const record of records) {
    const hasCoords =
      parseCoordinate(record[LAT_FIELD]) !== null &&
      parseCoordinate(record[LNG_FIELD]) !== null;
    if (!hasCoords) continue;
    const key = `${String(record[PROJECT_ID_FIELD] ?? "").trim()}|${String(
      record[UNIT_ID_FIELD] ?? ""
    ).trim()}`;
    geoKeys.add(key);
  }

  const withCoordinates = records.filter(
    (record) =>
      parseCoordinate(record[LAT_FIELD]) !== null ||
      parseCoordinate(record[LNG_FIELD]) !== null
  ).length;
  const geoStatusCounts = tallyGeoStatusFromApi(records);

  if (!dryRun) {
    const existing = readSyncMeta();
    writeSyncMeta({
      ...existing,
      geoTaggedCount: withCoordinates,
      distinctGeoUnits: geoKeys.size,
      geoStatusCounts,
      fetched: records.length,
      syncedAt: new Date().toISOString(),
    });
  }

  return {
    ...stats,
    fetched: records.length,
    withCoordinates,
    distinctGeoUnits: geoKeys.size,
    geoStatusCounts,
    withImages: records.filter((record) => extractApiImages(record).length > 0).length,
  };
}

const syncNigraniGeotagData = async ({ dryRun = false, onPageFetched } = {}) => {
  if (syncInProgress) {
    const error = new Error("A geotag sync is already in progress");
    error.statusCode = 409;
    throw error;
  }

  syncInProgress = true;
  try {
    return await executeNigraniGeotagSync({ dryRun, onPageFetched });
  } finally {
    syncInProgress = false;
  }
};

const getNigraniGeotagSyncStatus = () => ({
  inProgress: syncStatus.inProgress,
  startedAt: syncStatus.startedAt,
  finishedAt: syncStatus.finishedAt,
  progress: syncStatus.progress,
  lastResult: syncStatus.lastResult,
  lastError: syncStatus.lastError,
});

/**
 * Starts sync in the background and returns immediately so nginx/proxy
 * timeouts (504) are avoided on long-running SOAP + DB updates.
 */
const startNigraniGeotagSync = () => {
  if (syncInProgress) {
    const error = new Error("A geotag sync is already in progress");
    error.statusCode = 409;
    throw error;
  }

  syncInProgress = true;
  syncStatus = {
    inProgress: true,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    lastResult: null,
    lastError: null,
    progress: { page: 0, pageCount: 0, fetched: 0 },
  };

  executeNigraniGeotagSync({ dryRun: false })
    .then((result) => {
      syncStatus.lastResult = result;
      syncStatus.lastError = null;
    })
    .catch((err) => {
      syncStatus.lastError = err?.message || String(err);
      console.error("Nigrani geotag background sync failed:", err);
    })
    .finally(() => {
      syncInProgress = false;
      syncStatus.inProgress = false;
      syncStatus.finishedAt = new Date().toISOString();
    });

  return {
    started: true,
    startedAt: syncStatus.startedAt,
    inProgress: true,
  };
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
  startNigraniGeotagSync,
  getNigraniGeotagSyncStatus,
  getNigraniDashboardMeta,
};
