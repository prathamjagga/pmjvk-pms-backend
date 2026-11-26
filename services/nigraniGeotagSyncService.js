"use strict";

const fs = require("fs");
const http = require("http");
const path = require("path");
const bcrypt = require("bcryptjs");
const axios = require("axios");
const FormData = require("form-data");
const { parseStringPromise } = require("xml2js");

// Force IPv4 — Nigrani server (103.39.134.234) only supports IPv4; Node 18/20+
// Happy Eyeballs tries IPv6 simultaneously which gets ECONNREFUSED → AggregateError.
const nigraniHttpAgent = new http.Agent({ family: 4, keepAlive: false });
const db = require("../models");
const { invalidateDashboardCache } = require("../utils/cacheInvalidation");
const {
  encryptStringWithPublicKey,
  decryptStringWithPrivateKey,
} = require("../utils/crypto");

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
const VIDEO_ENTITY_TYPE = "PROJECT_UNIT_VIDEO";
const VIDEO_ATTACHMENT_TYPE = "video";
const AUDIO_ENTITY_TYPE = "PROJECT_UNIT_AUDIO";
const AUDIO_ATTACHMENT_TYPE = "audio";
const ATTACHMENT_ENTITY_TYPES = [
  IMAGE_ENTITY_TYPE,
  VIDEO_ENTITY_TYPE,
  AUDIO_ENTITY_TYPE,
];
const MAX_PAGES = Number(process.env.NIGRANI_SYNC_MAX_PAGES || 500);

const NIGRANI_MONTHS = {
  Jan: 0,
  Feb: 1,
  Mar: 2,
  Apr: 3,
  May: 4,
  Jun: 5,
  Jul: 6,
  Aug: 7,
  Sep: 8,
  Oct: 9,
  Nov: 10,
  Dec: 11,
};

/** Parse Nigrani date strings like "09-Jun-2026 13:00:00" or "/Date(ms)/". */
const parseNigraniDateTime = (value) => {
  if (value == null || String(value).trim() === "") return null;
  const raw = String(value).trim();

  const named = raw.match(
    /^(\d{1,2})-([A-Za-z]{3})-(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
  );
  if (named) {
    const month = NIGRANI_MONTHS[named[2]];
    if (month == null) return null;
    const date = new Date(
      Number(named[3]),
      month,
      Number(named[1]),
      Number(named[4] || 0),
      Number(named[5] || 0),
      Number(named[6] || 0)
    );
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const msMatch = raw.match(/\/Date\((-?\d+)\)\//);
  if (msMatch) {
    const date = new Date(Number(msMatch[1]));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
};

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

const NIGRANI_SYNC_PAGE_FETCH_RETRIES = Number(
  process.env.NIGRANI_SYNC_PAGE_FETCH_RETRIES || 3
);
const NIGRANI_SYNC_PAGE_FETCH_RETRY_DELAY_MS = Number(
  process.env.NIGRANI_SYNC_PAGE_FETCH_RETRY_DELAY_MS || 2000
);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Retries with exponential backoff — the upstream Nigrani SOAP source
// occasionally 504s on a single page under load, which used to fail the
// entire sync even when the other pages were fine.
const fetchSoapPage = async (pageno) => {
  let lastErr;
  for (let attempt = 1; attempt <= NIGRANI_SYNC_PAGE_FETCH_RETRIES; attempt++) {
    try {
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

      return await response.text();
    } catch (err) {
      lastErr = err;
      if (attempt < NIGRANI_SYNC_PAGE_FETCH_RETRIES) {
        const delay = NIGRANI_SYNC_PAGE_FETCH_RETRY_DELAY_MS * 2 ** (attempt - 1);
        console.error(
          `[NigraniSync] page ${pageno} fetch failed (attempt ${attempt}/${NIGRANI_SYNC_PAGE_FETCH_RETRIES}): ${err.message} — retrying in ${delay}ms`
        );
        await sleep(delay);
      }
    }
  }
  throw lastErr;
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
  if (normalized === "new") return "new";
  if (
    normalized === "not started" ||
    normalized === "" ||
    normalized === "not started yet"
  ) {
    return "notStarted";
  }
  return "other";
};

/** Tally geo-tagged record statuses from the SOAP API (matches source Nigrani app). */
const tallyGeoStatusFromApi = (records) => {
  const counts = { completed: 0, wip: 0, notStarted: 0, new: 0, other: 0, total: 0 };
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
  attachmentsUpdated: 0,
  attachmentsSkipped: 0,
  attachmentsWouldCreate: 0,
  attachmentsWouldUpdate: 0,
  attachmentsMoved: 0,
  flagsUpdated: 0,
  attachmentsFailed: 0,
  attachmentsDownloaded: 0,
  attachmentsDownloadFailed: 0,
  usersCreated: 0,
  usersReused: 0,
  userProjectsCreated: 0,
  userProjectsReactivated: 0,
  userProjectsSkipped: 0,
  userProjectsWouldCreate: 0,
  failed: 0,
  errors: [],
});

// -----------------------------
// Download & local storage of Nigrani-sourced media
// -----------------------------
const NIGRANI_SYNC_DOWNLOAD_CONCURRENCY = Number(
  process.env.NIGRANI_SYNC_DOWNLOAD_CONCURRENCY || 5
);
const NIGRANI_SYNC_DOWNLOAD_TIMEOUT_MS = Number(
  process.env.NIGRANI_SYNC_DOWNLOAD_TIMEOUT_MS || 15000
);
const NIGRANI_SYNC_MAX_FILE_SIZE_BYTES = Number(
  process.env.NIGRANI_SYNC_MAX_FILE_SIZE_BYTES || 50 * 1024 * 1024
);
const FILE_SERVER_URL = process.env.FILE_SERVER_URL;

const DEFAULT_EXTENSION_BY_TYPE = {
  [IMAGE_ATTACHMENT_TYPE]: ".jpg",
  [AUDIO_ATTACHMENT_TYPE]: ".mp3",
  [VIDEO_ATTACHMENT_TYPE]: ".mp4",
};

const guessExtension = (url, attachmentType) => {
  try {
    const ext = path.extname(new URL(url).pathname);
    if (ext && ext.length <= 6) return ext;
  } catch (_) {
    // not a valid absolute URL, fall through to the type default
  }
  return DEFAULT_EXTENSION_BY_TYPE[attachmentType] || "";
};

/**
 * Downloads a Nigrani-sourced file from `url` and forwards it to the
 * file-server microservice (FILE_SERVER_URL/uploadFiles), which stores it
 * under uploads/{projectUniqueId}/{Image|Audio|Video}/ — the same convention
 * used by the mobile upload flow. Returns the local relative path returned by
 * the file server, or null on any failure (caller keeps the remote URL).
 */
const downloadAndStoreAttachment = async ({ url, projectUniqueId, attachmentType }) => {
  if (!url || !projectUniqueId || !FILE_SERVER_URL) return { path: null, error: "missing params or FILE_SERVER_URL" };

  try {
    const downloadRes = await axios.get(url, {
      httpAgent: nigraniHttpAgent,
      responseType: "arraybuffer",
      timeout: NIGRANI_SYNC_DOWNLOAD_TIMEOUT_MS,
      maxContentLength: NIGRANI_SYNC_MAX_FILE_SIZE_BYTES,
      maxBodyLength: NIGRANI_SYNC_MAX_FILE_SIZE_BYTES,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
      },
    });

    const buffer = Buffer.from(downloadRes.data);
    if (buffer.length > NIGRANI_SYNC_MAX_FILE_SIZE_BYTES) return { path: null, error: `buffer ${buffer.length} exceeds limit` };

    const fieldName = attachmentType.toLowerCase(); // file server typeFolderMap expects lowercase
    const ext = guessExtension(url, attachmentType);
    const filename = `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
    const contentType = downloadRes.headers["content-type"] || undefined;

    const form = new FormData();
    form.append("location", projectUniqueId);
    form.append(fieldName, buffer, { filename, contentType });

    const uploadResponse = await axios.post(
      `${FILE_SERVER_URL}/uploadFiles`,
      form,
      { headers: form.getHeaders(), maxBodyLength: Infinity, maxContentLength: Infinity }
    );

    const files = uploadResponse.data?.files;
    if (!files || files.length === 0) return { path: null, error: "file server returned no files" };

    return { path: files[0].path, error: null };
  } catch (err) {
    const msg = `${err?.code || err?.name || "Error"}: ${err?.message || String(err)} — ${url}`;
    return { path: null, error: msg };
  }
};

const normalizePath = (value) =>
  String(value || "").trim().toLowerCase().replace(/\\/g, "/");

const sameTimestamp = (a, b) => {
  if (a == null && b == null) return true;
  if (a == null || b == null) return false;
  const aMs = new Date(a).getTime();
  const bMs = new Date(b).getTime();
  if (Number.isNaN(aMs) || Number.isNaN(bMs)) return false;
  return aMs === bMs;
};

const sameProgress = (a, b) => String(a ?? "") === String(b ?? "");

// DB columns are DECIMAL(9,6) while the API sends 12+ decimals, so compare at
// the stored precision — an exact compare always reports "different" and
// rewrites the same rounded value on every run.
const sameCoordinate = (a, b) => {
  if (a == null && b == null) return true;
  if (a == null || b == null) return false;
  // half a unit of the 6th decimal, plus a hair for float error (15.176208 vs
  // 15.1762075 differ by exactly 5e-7 and must count as equal).
  return Math.abs(Number(a) - Number(b)) < 5.1e-7;
};

/** Normalize Indian mobile numbers to last 10 digits. */
const normalizePhone = (value) => {
  const digits = String(value || "").replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
};

const splitOfficerName = (fullName) => {
  const parts = String(fullName || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return { firstName: null, lastName: null, name: null };
  if (parts.length === 1) {
    return { firstName: parts[0], lastName: null, name: parts[0] };
  }
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(" "),
    name: parts.join(" "),
  };
};

const mapDesignationToRoleName = (designation) => {
  const normalized = String(designation || "")
    .trim()
    .toLowerCase();
  if (normalized.includes("state")) return "State Officer";
  if (normalized.includes("district")) return "District Officer";
  if (normalized.includes("field")) return "Field Officer";
  return "Field Officer";
};

const decryptUserPhone = async (encryptedOrPlain) => {
  if (encryptedOrPlain == null || encryptedOrPlain === "") return null;
  const raw = String(encryptedOrPlain);
  if (raw.startsWith("eyJ")) {
    try {
      return await decryptStringWithPrivateKey(
        raw,
        process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
      );
    } catch (_) {
      return null;
    }
  }
  return raw;
};

/**
 * Build a phone->userId resolver that reuses existing PMS users or creates
 * officer accounts from Nigrani MobileNo / EmployeeName / Designation.
 */
const createNigraniOfficerResolver = async ({ allowCreate = true } = {}) => {
  const phoneUserMap = new Map();
  const pendingByPhone = new Map();
  const roleIdByName = new Map();
  const touchedPhones = new Set();
  const stats = { usersCreated: 0, usersReused: 0 };

  const users = await db.users.findAll({
    attributes: ["Id", "phoneNumber"],
    where: {
      phoneNumber: { [db.Sequelize.Op.ne]: null },
      isDeleted: 0,
    },
    raw: true,
  });

  for (const user of users) {
    const phone = normalizePhone(await decryptUserPhone(user.phoneNumber));
    if (phone && !phoneUserMap.has(phone)) {
      phoneUserMap.set(phone, user.Id);
    }
  }

  const getRoleId = async (designation) => {
    const roleName = mapDesignationToRoleName(designation);
    if (roleIdByName.has(roleName)) return roleIdByName.get(roleName);

    let role = await db.roles.findOne({
      where: { name: roleName },
      attributes: ["Id", "name"],
      raw: true,
    });
    if (!role && roleName !== "Field Officer") {
      role = await db.roles.findOne({
        where: { name: "Field Officer" },
        attributes: ["Id", "name"],
        raw: true,
      });
    }
    const roleId = role?.Id || null;
    roleIdByName.set(roleName, roleId);
    return roleId;
  };

  const createOfficerUser = async ({ mobile, name, designation }) => {
    const phone = normalizePhone(mobile);
    if (!phone) return null;

    const publicKey = process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY;
    if (!publicKey) {
      throw new Error(
        "LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY is required to create Nigrani officer users"
      );
    }

    const roleId = await getRoleId(designation);
    const { firstName, lastName, name: fullName } = splitOfficerName(
      name || `Nigrani Officer ${phone}`
    );
    const username = `officer_${phone}`;
    const password = phone.length >= 4 ? phone.slice(-4) : "1234";
    const passwordHash = await bcrypt.hash(password, 10);

    const [encryptedPhone, encryptedUsername] = await Promise.all([
      encryptStringWithPublicKey(phone, publicKey),
      encryptStringWithPublicKey(username, publicKey),
    ]);

    const user = await db.users.create({
      firstName,
      lastName,
      name: fullName,
      username: encryptedUsername,
      phoneNumber: encryptedPhone,
      passwordHash,
      roleId,
      designation: String(designation || "").trim() || null,
      isActive: true,
    });

    return user.Id;
  };

  const resolve = async (officer) => {
    const phone = normalizePhone(officer?.mobile);
    if (!phone) return null;

    if (phoneUserMap.has(phone)) {
      if (!touchedPhones.has(phone)) {
        touchedPhones.add(phone);
        stats.usersReused += 1;
      }
      return phoneUserMap.get(phone);
    }

    if (pendingByPhone.has(phone)) {
      return pendingByPhone.get(phone);
    }

    if (!allowCreate) {
      return null;
    }

    const createPromise = (async () => {
      try {
        const userId = await createOfficerUser({
          mobile: phone,
          name: officer?.name,
          designation: officer?.designation,
        });
        if (userId) {
          phoneUserMap.set(phone, userId);
          if (!touchedPhones.has(phone)) {
            touchedPhones.add(phone);
            stats.usersCreated += 1;
          }
        }
        return userId;
      } catch (err) {
        // Another concurrent insert may have won — rebuild lookup for this phone.
        console.error(
          `Failed to create Nigrani officer user for ${phone}:`,
          err.message
        );
        const retryUsers = await db.users.findAll({
          attributes: ["Id", "phoneNumber"],
          where: { phoneNumber: { [db.Sequelize.Op.ne]: null } },
          raw: true,
        });
        for (const user of retryUsers) {
          const existingPhone = normalizePhone(
            await decryptUserPhone(user.phoneNumber)
          );
          if (existingPhone === phone) {
            phoneUserMap.set(phone, user.Id);
            if (!touchedPhones.has(phone)) {
              touchedPhones.add(phone);
              stats.usersReused += 1;
            }
            return user.Id;
          }
        }
        return null;
      }
    })();

    pendingByPhone.set(phone, createPromise);
    try {
      return await createPromise;
    } finally {
      pendingByPhone.delete(phone);
    }
  };

  return { resolve, stats };
};

const truncateProgress = (value) => {
  if (value == null || String(value).trim() === "") return null;
  return String(value).trim().slice(0, 3);
};

/**
 * Extract image / audio / video attachments from a Nigrani SOAP record.
 * - Photos: lstImageFiles (createdAt from SnapTimeStampStr), else PPLImagePublicPath
 * - Audio: lstAudioFiles (createdAt from parent strLogDateTime)
 * - Video: lstVideoFiles (createdAt from parent strLogDateTime)
 * - progress: unitCompleted / UnitsCompleted on the progress log
 */
const extractApiAttachments = (apiRecord) => {
  const logs = apiRecord.lstCDS_PPL;
  if (!logs) return [];

  const items = Array.isArray(logs) ? logs : [logs];
  const seenPaths = new Set();
  const attachments = [];
  const status = String(apiRecord.CurrentStatus || "").trim() || null;

  const pushAttachment = ({
    filePath,
    name,
    entityType,
    attachmentType,
    remarks,
    progress,
    createdAt,
    officer,
    lat,
    lng,
  }) => {
    const normalized = String(filePath || "").trim();
    if (!normalized) return;
    const key = normalizePath(normalized);
    if (seenPaths.has(key)) return;
    seenPaths.add(key);

    attachments.push({
      path: normalized,
      name: name || normalized.split("/").pop() || "nigrani-file",
      entityType,
      attachmentType,
      remarks,
      status,
      progress,
      createdAt: createdAt || null,
      officer: officer || null,
      lat: lat ?? null,
      lng: lng ?? null,
    });
  };

  for (const log of items) {
    const remarks = String(log.Remarks || "").trim() || null;
    const progress = truncateProgress(log.unitCompleted ?? log.UnitsCompleted);
    const logCreatedAt = parseNigraniDateTime(log.strLogDateTime || log.LogDateTime);
    const officer = {
      mobile: String(log.MobileNo || log.mobileNo || "").trim() || null,
      name: String(log.EmployeeName || log.employeeName || "").trim() || null,
      designation: String(log.Designation || log.designation || "").trim() || null,
    };

    const imageFiles = Array.isArray(log.lstImageFiles) ? log.lstImageFiles : [];
    if (imageFiles.length > 0) {
      for (const file of imageFiles) {
        const filePath = String(
          file.VtlSnapimage || file.PPLImagePublicPath || file.PPLImagePath || ""
        ).trim();
        pushAttachment({
          filePath,
          name: filePath.split("/").pop() || "nigrani-photo",
          entityType: IMAGE_ENTITY_TYPE,
          attachmentType: IMAGE_ATTACHMENT_TYPE,
          remarks,
          progress,
          createdAt:
            parseNigraniDateTime(
              file.SnapTimeStampStr || file.snapTimeStampStr || file.SnapTimeStamp
            ) || logCreatedAt,
          officer,
          lat: parseCoordinate(file.Latitude),
          lng: parseCoordinate(file.Longitude),
        });
      }
    } else {
      const filePath = String(log.PPLImagePublicPath || log.PPLImagePath || "").trim();
      pushAttachment({
        filePath,
        name: filePath.split("/").pop() || "nigrani-photo",
        entityType: IMAGE_ENTITY_TYPE,
        attachmentType: IMAGE_ATTACHMENT_TYPE,
        remarks,
        progress,
        createdAt: logCreatedAt,
        officer,
        lat: parseCoordinate(log.Latitude),
        lng: parseCoordinate(log.Longitude),
      });
    }

    const audioFiles = Array.isArray(log.lstAudioFiles) ? log.lstAudioFiles : [];
    for (const file of audioFiles) {
      const filePath = String(
        file.PPLogImagePublicPath || file.PPLogImagePath || ""
      ).trim();
      pushAttachment({
        filePath,
        name:
          String(file.PPLogImageName || "").trim() ||
          filePath.split("/").pop() ||
          "nigrani-audio",
        entityType: AUDIO_ENTITY_TYPE,
        attachmentType: AUDIO_ATTACHMENT_TYPE,
        remarks,
        progress,
        createdAt: logCreatedAt,
        officer,
        lat: parseCoordinate(file.Latitude),
        lng: parseCoordinate(file.Longitude),
      });
    }

    const videoFiles = Array.isArray(log.lstVideoFiles) ? log.lstVideoFiles : [];
    for (const file of videoFiles) {
      const filePath = String(
        file.PPLogImagePublicPath || file.PPLogImagePath || ""
      ).trim();
      pushAttachment({
        filePath,
        name:
          String(file.PPLogImageName || "").trim() ||
          filePath.split("/").pop() ||
          "nigrani-video",
        entityType: VIDEO_ENTITY_TYPE,
        attachmentType: VIDEO_ATTACHMENT_TYPE,
        remarks,
        progress,
        createdAt: logCreatedAt,
        officer,
        lat: parseCoordinate(file.Latitude),
        lng: parseCoordinate(file.Longitude),
      });
    }
  }

  return attachments;
};

/** @deprecated Prefer extractApiAttachments — kept for callers that only need images. */
const extractApiImages = (apiRecord) =>
  extractApiAttachments(apiRecord).filter(
    (item) => item.attachmentType === IMAGE_ATTACHMENT_TYPE
  );

const buildLookupMaps = async () => {
  const projects = await db.projects.findAll({
    attributes: ["Id", "projectUniqueId"],
    raw: true,
  });
  const projectByUniqueId = new Map();
  const projectUniqueIdById = new Map();
  for (const project of projects) {
    const key = String(project.projectUniqueId ?? "").trim();
    if (key) projectByUniqueId.set(key, project.Id);
    if (project.Id && key) projectUniqueIdById.set(String(project.Id), key);
  }

  const units = await db.projectUnitDetails.findAll({
    attributes: [
      "Id",
      "projectId",
      "unitCode",
      "lat",
      "lng",
      "isNigrani",
      "isGeotagged",
      "nigraniCurrentStatus",
      "droppedUnit",
      "noOfUnitsTobedropped",
    ],
    raw: true,
  });

  // Nigrani's UnitID is projectUnitDetails.unitCode (same key the legacy
  // isNigrani/isGeotagged CSV import used). The `unitId` column is NOT the
  // same numbering for many legacy rows, so it must not be used for matching.
  const unitByUnitCode = new Map();
  const ambiguousUnitCodes = new Set();
  for (const unit of units) {
    const code = String(unit.unitCode ?? "").trim();
    if (!code) continue;
    if (unitByUnitCode.has(code)) ambiguousUnitCodes.add(code);
    else unitByUnitCode.set(code, unit);
  }

  return { projectByUniqueId, projectUniqueIdById, unitByUnitCode, ambiguousUnitCodes };
};

const buildExistingAttachmentsMap = async () => {
  const { Op } = db.Sequelize;
  // Only load Nigrani-sourced attachments (path = Nigrani URL or sourceUrl set).
  // Mobile-app uploads (path = hash.pdf, /uploads/... with sourceUrl null) are
  // irrelevant to the sync and loading all 600K+ rows causes OOM on low-RAM machines.
  const rows = await db.attachments.findAll({
    where: {
      entityType: { [Op.in]: ATTACHMENT_ENTITY_TYPES },
      [Op.or]: [
        { sourceUrl: { [Op.ne]: null } },
        { path: { [Op.like]: "http://%" } },
        { path: { [Op.like]: "https://%" } },
      ],
    },
    attributes: [
      "Id",
      "entityId",
      "path",
      "sourceUrl",
      "createdAt",
      "progress",
      "createdBy",
      "updatedBy",
      "lat",
      "lng",
    ],
    raw: true,
  });

  // Dedup key is the Nigrani source URL when present (sourceUrl), since `path`
  // holds the local downloaded path once a file has been fetched. Mobile-app
  // uploads never set sourceUrl, so they fall back to keying on their own path.
  const byEntityPath = new Map();
  const byPath = new Map();
  for (const row of rows) {
    const pathKey = normalizePath(row.sourceUrl || row.path);
    byEntityPath.set(`${row.entityId}|${pathKey}`, row);
    if (!byPath.has(pathKey)) byPath.set(pathKey, []);
    byPath.get(pathKey).push(row);
  }
  return { byEntityPath, byPath };
};

// Exact unitCode match only. No positional/"first unit" guessing — writing a
// unit's coordinates onto a neighbouring unit is worse than skipping it.
const resolveTargetUnit = (apiRecord, maps) => {
  const apiUnitCode = String(apiRecord[UNIT_ID_FIELD] ?? "").trim();
  if (!apiUnitCode || maps.ambiguousUnitCodes.has(apiUnitCode)) return null;
  return maps.unitByUnitCode.get(apiUnitCode) || null;
};

const buildExistingUserProjectMap = async () => {
  const rows = await db.userProjects.findAll({
    attributes: ["Id", "userId", "projectId", "isActive"],
    raw: true,
  });

  const map = new Map();
  for (const row of rows) {
    map.set(`${row.userId}|${row.projectId}`, row);
  }
  return map;
};

const UPDATE_CONCURRENCY = Number(process.env.NIGRANI_SYNC_UPDATE_CONCURRENCY || 10);
const ATTACHMENT_MOVE_CHUNK = Number(process.env.NIGRANI_SYNC_ATTACHMENT_MOVE_CHUNK || 1000);
const ATTACHMENT_INSERT_CHUNK = Number(process.env.NIGRANI_SYNC_ATTACHMENT_CHUNK || 500);
const USER_PROJECT_INSERT_CHUNK = Number(
  process.env.NIGRANI_SYNC_USER_PROJECT_CHUNK || 500
);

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

// syncAttachments=false (default — what the API endpoint uses): only
// projectUnitDetails.lat/lng are updated. syncAttachments=true additionally
// syncs attachments rows (used by the apply script). File download stays
// disabled either way — new attachment rows keep the remote Nigrani URL as
// `path`.
// Officer users / userProjects are off by default even with syncAttachments:
// officers are only looked up among existing users (createdBy stays null for
// unknown phones) unless createOfficerUsers=true, and userProjects links are
// only written when syncUserProjects=true.
// syncNigraniFlags=true also derives isNigrani / isGeotagged /
// nigraniCurrentStatus from the response: every unit the API lists is a Nigrani
// unit (isNigrani=1), has isGeotagged=1 when it carries lat+lng, and gets its
// nigraniCurrentStatus from CurrentStatus. It only ever turns flags ON/sets
// them for listed units — units missing from the response are never reset.
// repointMisattachedAttachments=true (with syncAttachments): when the same
// Nigrani file already exists under a DIFFERENT unit (left over from the old
// unitId/positional matching), move that row to the correct unit instead of
// creating a duplicate.
// downloadAttachments=true (with syncAttachments): each NEW attachment file is
// downloaded through the file-server microservice (FILE_SERVER_URL) and its
// `path` becomes the local /uploads/... path while `sourceUrl` keeps the Nigrani
// URL (used to skip files that already exist on the next run). Existing rows are
// never re-downloaded here — rows still holding a remote path are picked up by
// the attachment backfill.
const syncRecords = async (
  records,
  {
    dryRun = false,
    syncAttachments = false,
    createOfficerUsers = false,
    syncUserProjects = false,
    syncNigraniFlags = false,
    repointMisattachedAttachments = false,
    downloadAttachments = false,
  } = {}
) => {
  if (downloadAttachments && syncAttachments && !dryRun && !FILE_SERVER_URL) {
    // Fail before any DB write rather than silently keeping every row remote.
    throw new Error(
      "Attachment download is enabled but FILE_SERVER_URL is not set (file-server microservice)."
    );
  }
  const stats = createEmptyStats();
  stats.total = records.length;

  const maps = await buildLookupMaps();
  let byEntityPath = null;
  let byPath = null;
  let existingUserProjects = null;
  let officerResolver = null;
  if (syncAttachments) {
    ({ byEntityPath, byPath } = await buildExistingAttachmentsMap());
    if (syncUserProjects) {
      existingUserProjects = await buildExistingUserProjectMap();
    }
    officerResolver = await createNigraniOfficerResolver({
      allowCreate: createOfficerUsers && !dryRun,
    });
  }

  // Group identical update payloads so many units collapse into a single
  // UPDATE ... WHERE Id IN (...) statement (e.g. units sharing the same
  // lat/lng), and collect attachment rows for bulk insert.
  const updateGroups = new Map(); // payloadKey -> { updates, ids: [] }
  const unitUpdates = new Map(); // unit Id -> { lat, lng, ...flags } (last record wins)
  const flagChangedUnitIds = new Set();
  const attachmentMoves = new Map(); // attachment Id -> correct unit Id
  const claimedAttachmentIds = new Set(); // rows already matched/moved this run
  const attachmentRows = [];
  const attachmentMetaById = new Map(); // id -> updates
  const userProjectsToCreate = [];
  const userProjectIdsToReactivate = [];
  const queuedUserProjectKeys = new Set();
  const seenActiveUserProjectKeys = new Set();

  const queueAttachmentMetaUpdate = (id, updates) => {
    if (!id || !updates || Object.keys(updates).length === 0) return false;
    const prev = attachmentMetaById.get(id) || {};
    const next = { ...prev };
    let changed = false;
    for (const [key, value] of Object.entries(updates)) {
      if (prev[key] !== value) {
        next[key] = value;
        changed = true;
      }
    }
    if (!changed) return false;
    attachmentMetaById.set(id, next);
    return true;
  };

  const buildAttachmentMetaPatch = (existing, attachment) => {
    const patch = {};
    if (
      attachment.createdAt &&
      !sameTimestamp(existing.createdAt, attachment.createdAt)
    ) {
      patch.createdAt = attachment.createdAt;
    }
    if (
      attachment.progress != null &&
      !sameProgress(existing.progress, attachment.progress)
    ) {
      patch.progress = attachment.progress;
    }
    if (attachment.createdBy && existing.createdBy !== attachment.createdBy) {
      patch.createdBy = attachment.createdBy;
    }
    if (attachment.updatedBy && existing.updatedBy !== attachment.updatedBy) {
      patch.updatedBy = attachment.updatedBy;
    }
    if (attachment.lat != null && !sameCoordinate(existing.lat, attachment.lat)) {
      patch.lat = attachment.lat;
    }
    if (attachment.lng != null && !sameCoordinate(existing.lng, attachment.lng)) {
      patch.lng = attachment.lng;
    }
    return patch;
  };

  for (let i = 0; i < records.length; i++) {
    const apiRecord = records[i];
    const apiProjectId = String(apiRecord[PROJECT_ID_FIELD] ?? "").trim();
    const apiLat = parseCoordinate(apiRecord[LAT_FIELD]);
    const apiLng = parseCoordinate(apiRecord[LNG_FIELD]);
    const apiAttachments = syncAttachments ? extractApiAttachments(apiRecord) : [];

    for (const attachment of apiAttachments) {
      const userId = await officerResolver.resolve(attachment.officer);
      attachment.createdBy = userId;
      attachment.updatedBy = userId;
    }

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

    // Link Nigrani officers to this unit in userProjects (projectId = unit Id).
    // No-op unless syncUserProjects (and syncAttachments). Dropped / to-be-dropped units are never assigned.
    const officerIds = new Set(
      syncUserProjects &&
        Number(targetUnit.droppedUnit || 0) <= 0 &&
        Number(targetUnit.noOfUnitsTobedropped || 0) <= 0
        ? apiAttachments.map((attachment) => attachment.createdBy).filter(Boolean)
        : []
    );
    for (const userId of officerIds) {
      const key = `${userId}|${targetUnit.Id}`;
      if (queuedUserProjectKeys.has(key) || seenActiveUserProjectKeys.has(key)) {
        continue;
      }

      const existing = existingUserProjects.get(key);
      if (existing?.Id) {
        const isActive = existing.isActive === true || existing.isActive === 1;
        if (isActive) {
          seenActiveUserProjectKeys.add(key);
          stats.userProjectsSkipped += 1;
        } else {
          queuedUserProjectKeys.add(key);
          userProjectIdsToReactivate.push(existing.Id);
          existing.isActive = true;
          stats.userProjectsWouldCreate += 1;
        }
        continue;
      }

      queuedUserProjectKeys.add(key);
      existingUserProjects.set(key, {
        Id: null,
        userId,
        projectId: targetUnit.Id,
        isActive: true,
      });
      userProjectsToCreate.push({
        userId,
        projectId: targetUnit.Id,
        status: "Assigned",
        isActive: true,
        isManu: 1,
        remarks: "Nigrani sync",
      });
      stats.userProjectsWouldCreate += 1;
    }

    // Nigrani API is authoritative for lat/lng — force-override every record's
    // lat/lng on every run (not just when it differs) so this full re-sync
    // overwrites whatever bad values are currently in projectUnitDetails.
    // On projectUnitDetails this only ever touches lat/lng (plus
    // isNigrani/isGeotagged/nigraniCurrentStatus when syncNigraniFlags) —
    // never unitId or any other column.
    const updates = {};
    if (apiLat !== null) updates.lat = apiLat;
    if (apiLng !== null) updates.lng = apiLng;

    if (syncNigraniFlags) {
      const flagUpdates = { isNigrani: 1 };
      if (apiLat !== null && apiLng !== null) flagUpdates.isGeotagged = 1;
      const statusBucket = mapApiStatusToBucket(apiRecord[STATUS_FIELD]);
      if (statusBucket !== "other") flagUpdates.nigraniCurrentStatus = statusBucket;
      if (Object.entries(flagUpdates).some(([key, value]) => targetUnit[key] !== value)) {
        flagChangedUnitIds.add(targetUnit.Id);
      }
      Object.assign(updates, flagUpdates);
    }

    const newAttachments = [];
    let attachmentMetaUpdatesForUnit = 0;

    for (const attachment of apiAttachments) {
      const pathKey = normalizePath(attachment.path);
      const entityPathKey = `${targetUnit.Id}|${pathKey}`;
      const samePathRows = byPath.get(pathKey) || [];
      let patchedAnyForPath = false;

      // Repair createdAt/progress/createdBy on ALL rows with this path (including
      // older duplicates under a different entityId). Never deletes rows.
      for (const existing of samePathRows) {
        const patch = buildAttachmentMetaPatch(existing, attachment);
        if (Object.keys(patch).length === 0) continue;
        if (queueAttachmentMetaUpdate(existing.Id, patch)) {
          Object.assign(existing, patch);
          patchedAnyForPath = true;
          attachmentMetaUpdatesForUnit += 1;
          stats.attachmentsWouldUpdate += 1;
        }
      }

      const ownRow = byEntityPath.get(entityPathKey);
      if (ownRow) {
        if (ownRow.Id) claimedAttachmentIds.add(ownRow.Id);
        if (!patchedAnyForPath) stats.attachmentsSkipped += 1;
        continue;
      }

      if (repointMisattachedAttachments) {
        // Same file already stored under another unit (old wrong matching):
        // move that row here rather than creating a duplicate. A row already
        // claimed by another record this run is never moved again.
        const misattached = samePathRows.find(
          (row) =>
            row.Id &&
            row.entityId !== targetUnit.Id &&
            !claimedAttachmentIds.has(row.Id)
        );
        if (misattached) {
          claimedAttachmentIds.add(misattached.Id);
          byEntityPath.delete(`${misattached.entityId}|${pathKey}`);
          attachmentMoves.set(misattached.Id, targetUnit.Id);
          misattached.entityId = targetUnit.Id;
          byEntityPath.set(entityPathKey, misattached);
          stats.attachmentsMoved += 1;
          continue;
        }
      }

      const placeholder = {
        Id: null,
        entityId: targetUnit.Id,
        path: attachment.path,
        createdAt: attachment.createdAt || null,
        progress: attachment.progress ?? null,
        createdBy: attachment.createdBy || null,
        updatedBy: attachment.updatedBy || null,
        lat: attachment.lat ?? null,
        lng: attachment.lng ?? null,
      };
      byEntityPath.set(entityPathKey, placeholder);
      if (!byPath.has(pathKey)) byPath.set(pathKey, []);
      byPath.get(pathKey).push(placeholder);
      newAttachments.push(attachment);
    }

    const hasUnitUpdates = Object.keys(updates).length > 0;

    if (apiLat === null && apiLng === null) {
      stats.skippedNoCoords += 1;
    }

    if (
      !hasUnitUpdates &&
      newAttachments.length === 0 &&
      attachmentMetaUpdatesForUnit === 0
    ) {
      continue;
    }

    if (hasUnitUpdates) {
      Object.assign(targetUnit, updates);
      // One entry per unit — if the API lists a unit more than once the last
      // record wins (otherwise the parallel group updates below would race).
      unitUpdates.set(targetUnit.Id, updates);
    }

    const targetProjectUniqueId = maps.projectUniqueIdById.get(
      String(targetUnit.projectId)
    );

    for (const attachment of newAttachments) {
      const timestamp = attachment.createdAt || new Date();
      attachmentRows.push({
        _projectUniqueId: targetProjectUniqueId, // stripped before insert
        entityId: targetUnit.Id,
        entityType: attachment.entityType,
        attachmentType: attachment.attachmentType,
        path: attachment.path,
        sourceUrl: attachment.path,
        name: attachment.name,
        remarks: attachment.remarks,
        status: attachment.status,
        progress: attachment.progress,
        lat: attachment.lat,
        lng: attachment.lng,
        createdBy: attachment.createdBy || null,
        updatedBy: attachment.updatedBy || null,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
    }
    stats.attachmentsWouldCreate += newAttachments.length;
  }

  if (officerResolver) {
    stats.usersCreated = officerResolver.stats.usersCreated;
    stats.usersReused = officerResolver.stats.usersReused;
  }

  for (const [unitId, updates] of unitUpdates) {
    const payloadKey = JSON.stringify(updates);
    if (!updateGroups.has(payloadKey)) {
      updateGroups.set(payloadKey, { updates, ids: [] });
    }
    updateGroups.get(payloadKey).ids.push(unitId);
  }
  stats.wouldUpdate = unitUpdates.size;
  if (!dryRun) stats.updated = unitUpdates.size;
  stats.flagsUpdated = flagChangedUnitIds.size;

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

  // Move attachments that were stored under the wrong unit to the correct one
  // (empty unless repointMisattachedAttachments). Only entityId changes.
  const moveEntries = Array.from(attachmentMoves.entries());
  for (let start = 0; start < moveEntries.length; start += ATTACHMENT_MOVE_CHUNK) {
    const chunk = moveEntries.slice(start, start + ATTACHMENT_MOVE_CHUNK);
    try {
      await db.sequelize.query(
        `UPDATE "attachments" AS a
         SET "entityId" = v.eid
         FROM (
           SELECT unnest(ARRAY[:ids]::text[]) AS id, unnest(ARRAY[:eids]::text[]) AS eid
         ) AS v
         WHERE a."Id" = v.id`,
        {
          replacements: {
            ids: chunk.map(([attachmentId]) => attachmentId),
            eids: chunk.map(([, unitId]) => unitId),
          },
        }
      );
    } catch (err) {
      stats.attachmentsFailed += chunk.length;
      stats.attachmentsMoved -= chunk.length;
      stats.errors.push({ message: `attachment move: ${err.message}` });
    }
  }

  // Correct createdAt / progress / createdBy on existing attachments.
  // Includes duplicate/orphan rows that share the same path under another entityId.
  // No attachment rows are deleted. (Empty unless syncAttachments.)
  const attachmentMetaUpdateGroups = new Map();
  for (const [id, updates] of attachmentMetaById.entries()) {
    const payloadKey = JSON.stringify(updates);
    if (!attachmentMetaUpdateGroups.has(payloadKey)) {
      attachmentMetaUpdateGroups.set(payloadKey, { updates, ids: [] });
    }
    attachmentMetaUpdateGroups.get(payloadKey).ids.push(id);
  }

  const metaGroups = Array.from(attachmentMetaUpdateGroups.values());
  await runWithConcurrency(metaGroups, UPDATE_CONCURRENCY, async (group) => {
    try {
      await db.attachments.update(
        { ...group.updates, updatedAt: group.updates.updatedAt || new Date() },
        {
          where: { Id: { [db.Sequelize.Op.in]: group.ids } },
          silent: true,
        }
      );
      stats.attachmentsUpdated += group.ids.length;
    } catch (err) {
      stats.attachmentsFailed += group.ids.length;
      stats.errors.push({
        message: `attachment meta update: ${err.message}`,
        attachmentIds: group.ids.slice(0, 20),
      });
    }
  });

  // Download each newly-discovered Nigrani photo/audio/video via the file-server
  // microservice and store under uploads/{projectUniqueId}/{Image|Audio|Video}/,
  // same as mobile app uploads (only when downloadAttachments=true). On failure
  // the row keeps its remote sourceUrl as `path` so the reference is never lost
  // — sourceUrl remains authoritative for dedup on the next sync run. Runs
  // after the unit/attachment-meta updates above so a long download phase never
  // delays them, and just before the rows are inserted (they carry the final path).
  if (downloadAttachments) {
    const downloadableRows = attachmentRows.filter((row) => row._projectUniqueId);
    let downloadDone = 0;
    await runWithConcurrency(
      downloadableRows,
      NIGRANI_SYNC_DOWNLOAD_CONCURRENCY,
      async (row) => {
        const { path: localPath, error: dlErr } = await downloadAndStoreAttachment({
          url: row.sourceUrl,
          projectUniqueId: row._projectUniqueId,
          attachmentType: row.attachmentType,
        });
        if (localPath) {
          row.path = localPath;
          stats.attachmentsDownloaded += 1;
        } else {
          if (dlErr) console.error("[NigraniSync] download failed:", dlErr);
          stats.attachmentsDownloadFailed += 1;
        }
        downloadDone += 1;
        if (downloadDone % 25 === 0 || downloadDone === downloadableRows.length) {
          syncStatus.progress = {
            ...syncStatus.progress,
            downloaded: downloadDone,
            toDownload: downloadableRows.length,
          };
        }
      }
    );
  }

  for (const row of attachmentRows) {
    delete row._projectUniqueId;
  }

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

  // Upsert officer -> unit links in userProjects (projectId stores unit Id).
  if (userProjectIdsToReactivate.length > 0) {
    try {
      await db.userProjects.update(
        { isActive: true, status: "Assigned", updatedAt: new Date() },
        {
          where: { Id: { [db.Sequelize.Op.in]: userProjectIdsToReactivate } },
        }
      );
      stats.userProjectsReactivated += userProjectIdsToReactivate.length;
    } catch (err) {
      stats.errors.push({
        message: `userProjects reactivate: ${err.message}`,
      });
    }
  }

  for (
    let start = 0;
    start < userProjectsToCreate.length;
    start += USER_PROJECT_INSERT_CHUNK
  ) {
    const chunk = userProjectsToCreate.slice(
      start,
      start + USER_PROJECT_INSERT_CHUNK
    );
    try {
      await db.userProjects.bulkCreate(chunk);
      stats.userProjectsCreated += chunk.length;
    } catch (err) {
      stats.errors.push({
        message: `userProjects bulk insert: ${err.message}`,
      });
    }
  }

  return stats;
};

const envFlag = (name, fallback) => {
  const raw = process.env[name];
  if (raw == null || String(raw).trim() === "") return fallback;
  return /^(1|true|yes|on)$/i.test(String(raw).trim());
};

/**
 * What the sync API / syncNigraniGeotagData run, driven by env so the same code
 * behaves differently per machine:
 *   NIGRANI_SYNC_ATTACHMENTS=true   (default) create/patch/re-point attachment rows
 *   NIGRANI_SYNC_DOWNLOAD=false     (default) set true on a machine with storage +
 *                                   the file-server microservice to also download files
 *   NIGRANI_SYNC_FLAGS=false        (default) set true to also set isNigrani/isGeotagged/status
 *   NIGRANI_SYNC_CREATE_OFFICERS=false, NIGRANI_SYNC_LINK_USERPROJECTS=false (defaults)
 * lat/lng are always synced.
 */
const getDefaultSyncOptions = () => {
  const syncAttachments = envFlag("NIGRANI_SYNC_ATTACHMENTS", true);
  return {
    syncAttachments,
    repointMisattachedAttachments: syncAttachments,
    downloadAttachments: syncAttachments && envFlag("NIGRANI_SYNC_DOWNLOAD", false),
    syncNigraniFlags: envFlag("NIGRANI_SYNC_FLAGS", false),
    createOfficerUsers: envFlag("NIGRANI_SYNC_CREATE_OFFICERS", false),
    syncUserProjects: envFlag("NIGRANI_SYNC_LINK_USERPROJECTS", false),
  };
};

// `records` lets a caller (e.g. scripts/syncNigraniFromResponse.js) pass an
// already-fetched response instead of hitting the SOAP source; `syncOptions`
// (when given) is forwarded to syncRecords as-is, otherwise the env-driven
// defaults above apply (the API endpoint passes neither).
async function executeNigraniGeotagSync({
  dryRun = false,
  onPageFetched,
  records: providedRecords = null,
  syncOptions = null,
} = {}) {
  const effectiveSyncOptions = syncOptions || getDefaultSyncOptions();
  const records =
    providedRecords ||
    (await fetchAllRecords({
      onPageFetched: (info) => {
        syncStatus.progress = {
          page: info.page,
          pageCount: info.pageCount,
          fetched: info.total,
        };
        if (onPageFetched) onPageFetched(info);
      },
    }));
  const stats = await syncRecords(records, { dryRun, ...effectiveSyncOptions });

  if (
    !dryRun &&
    (stats.updated > 0 ||
      stats.flagsUpdated > 0 ||
      stats.attachmentsMoved > 0 ||
      stats.attachmentsCreated > 0 ||
      stats.attachmentsUpdated > 0)
  ) {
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
    withImages: records.filter((record) => extractApiAttachments(record).length > 0).length,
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

// -----------------------------
// Attachment Backfill — download all remote-URL attachments via file server
// -----------------------------
const BACKFILL_CONCURRENCY = Number(process.env.NIGRANI_BACKFILL_CONCURRENCY || 10);

let backfillStatus = {
  inProgress: false,
  startedAt: null,
  finishedAt: null,
  currentPage: 0,
  total: 0,
  downloaded: 0,
  failed: 0,
  skipped: 0,
  lastError: null,
  sampleErrors: [],
};

const getBackfillStatus = () => ({ ...backfillStatus });

const FILE_SERVER_UPLOADS_ROOT = process.env.FILE_SERVER_UPLOADS_ROOT || "";

const fileExistsOnServer = (dbPath) => {
  if (!FILE_SERVER_UPLOADS_ROOT || !dbPath) return false;
  // dbPath looks like /uploads/PROJID/Image/file.jpg
  // Strip leading /uploads/ and join with UPLOADS_ROOT
  const relative = dbPath.replace(/^[/\\]uploads[/\\]?/, "");
  const fullPath = path.join(FILE_SERVER_UPLOADS_ROOT, relative);
  return fs.existsSync(fullPath);
};

const runBackfill = async () => {
  const { Op } = db.Sequelize;

  // Step 1: load already-downloaded records, verify physical file exists on disk
  const downloadedRows = await db.attachments.findAll({
    where: {
      sourceUrl: { [Op.ne]: null },
      // (two notLike keys in one object literal would silently keep only the last)
      [Op.and]: [
        { path: { [Op.notLike]: "http://%" } },
        { path: { [Op.notLike]: "https://%" } },
      ],
    },
    attributes: ["sourceUrl", "path"],
    raw: true,
  });

  const downloadedUrls = new Set();
  let physicallyMissing = 0;
  for (const row of downloadedRows) {
    if (!row.sourceUrl) continue;
    if (FILE_SERVER_UPLOADS_ROOT) {
      // Only skip if file physically exists in uploads folder
      if (fileExistsOnServer(row.path)) {
        downloadedUrls.add(row.sourceUrl);
      } else {
        physicallyMissing += 1; // DB says downloaded but file not on disk — re-download
      }
    } else {
      downloadedUrls.add(row.sourceUrl); // no uploads root set, trust DB
    }
  }
  console.log(`[Backfill] Already downloaded (verified on disk): ${downloadedUrls.size}, missing on disk: ${physicallyMissing}`);

  // Step 2: fetch SOAP pages one by one and download missing attachments immediately
  const seenUrls = new Set(); // dedup across pages

  const downloadItem = async (item) => {
    if (seenUrls.has(item.url) || downloadedUrls.has(item.url)) {
      backfillStatus.skipped += 1;
      return;
    }
    seenUrls.add(item.url);
    backfillStatus.total += 1;

    const { path: localPath, error: dlErr } = await downloadAndStoreAttachment({
      url: item.url,
      projectUniqueId: item.projectUniqueId,
      attachmentType: item.attachmentType,
    });

    if (localPath) {
      await db.attachments.update(
        { path: localPath, sourceUrl: item.url },
        {
          where: {
            [Op.or]: [
              { sourceUrl: item.url },
              { path: item.url },
            ],
          },
        }
      );
      downloadedUrls.add(item.url);
      backfillStatus.downloaded += 1;
    } else {
      backfillStatus.failed += 1;
      if (dlErr && backfillStatus.sampleErrors.length < 10) {
        const normalized = dlErr.replace(/\/\d+\.jpg/g, "/<id>.jpg").replace(/\d{5,}/g, "<n>");
        if (!backfillStatus.sampleErrors.includes(normalized)) {
          backfillStatus.sampleErrors.push(normalized);
        }
      }
    }
  };

  for (let page = 1; page <= MAX_PAGES; page++) {
    if (!backfillStatus.inProgress) break; // allow external stop via server restart

    let records;
    let pageFetched = false;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        if (attempt > 0) await new Promise((r) => setTimeout(r, 3000 * attempt));
        const rawText = await fetchSoapPage(page);
        records = await parsePageRecords(rawText);
        pageFetched = true;
        break;
      } catch (err) {
        const msg = `Page ${page} attempt ${attempt + 1}/4: ${err.message}`;
        console.error(`[Backfill] ${msg}`);
        if (attempt === 3) backfillStatus.lastError = msg;
      }
    }
    if (!pageFetched) {
      console.error(`[Backfill] Skipping page ${page} after all retries.`);
      continue; // skip this page, don't stop the whole backfill
    }

    if (!records || records.length === 0) {
      console.log(`[Backfill] No more records at page ${page}, done.`);
      break;
    }

    console.log(`[Backfill] Page ${page}: ${records.length} records`);
    backfillStatus.currentPage = page;

    // Extract all attachment items from this page
    const pageItems = [];
    for (const record of records) {
      const projectUniqueId = record[PROJECT_ID_FIELD];
      if (!projectUniqueId) continue;
      const attachments = extractApiAttachments(record);
      for (const att of attachments) {
        if (!att.path || !att.attachmentType) continue;
        pageItems.push({
          url: att.path,
          attachmentType: att.attachmentType,
          projectUniqueId,
        });
      }
    }

    // Download this page's attachments concurrently before moving to next page
    await runWithConcurrency(pageItems, BACKFILL_CONCURRENCY, downloadItem);
  }
};

const startNigraniAttachmentBackfill = () => {
  if (backfillStatus.inProgress) {
    const error = new Error("Backfill is already in progress");
    error.statusCode = 409;
    throw error;
  }

  backfillStatus = {
    inProgress: true,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    currentPage: 0,
    total: 0,
    downloaded: 0,
    failed: 0,
    skipped: 0,
    lastError: null,
    sampleErrors: [],
  };

  runBackfill()
    .then(() => {
      backfillStatus.lastError = null;
    })
    .catch((err) => {
      backfillStatus.lastError = err?.message || String(err);
      console.error("Nigrani attachment backfill failed:", err);
    })
    .finally(() => {
      backfillStatus.inProgress = false;
      backfillStatus.finishedAt = new Date().toISOString();
    });

  return {
    started: true,
    startedAt: backfillStatus.startedAt,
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
  VIDEO_ENTITY_TYPE,
  VIDEO_ATTACHMENT_TYPE,
  AUDIO_ENTITY_TYPE,
  AUDIO_ATTACHMENT_TYPE,
  fetchSoapPage,
  parsePageRecords,
  fetchAllRecords,
  extractApiAttachments,
  extractApiImages,
  downloadAndStoreAttachment,
  runWithConcurrency,
  syncRecords,
  executeNigraniGeotagSync,
  syncNigraniGeotagData,
  startNigraniGeotagSync,
  getNigraniGeotagSyncStatus,
  getNigraniDashboardMeta,
  startNigraniAttachmentBackfill,
  getBackfillStatus,
};
