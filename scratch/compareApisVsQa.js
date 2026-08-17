"use strict";

require("dotenv").config();
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const db = require("../models");
const redisService = require("../utils/redisService");

const LOCAL = "http://localhost:3000";
const QA = "http://localhost:3001";
const TIMEOUT_MS = 180000;

const typeOf = (value) => {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  const t = typeof value;
  if (t === "string" && value !== "" && /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(value)) {
    return "numeric-string";
  }
  return t;
};

const walkTypes = (value, path, acc) => {
  const t = typeOf(value);
  acc.push({ path, type: t });
  if (t === "array") {
    value.slice(0, 3).forEach((item, i) => walkTypes(item, `${path}[${i}]`, acc));
    return;
  }
  if (t === "object") {
    for (const key of Object.keys(value)) {
      walkTypes(value[key], path ? `${path}.${key}` : key, acc);
    }
  }
};

const typeMap = (body) => {
  const acc = [];
  walkTypes(body, "", acc);
  const map = {};
  for (const row of acc) map[row.path] = row.type;
  return map;
};

const fetchJson = async (base, path, { method = "GET", headers = {}, body } = {}) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const started = Date.now();
  try {
    const res = await fetch(`${base}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { _parseError: true, preview: text.slice(0, 200) };
    }
    return { status: res.status, json, ms: Date.now() - started };
  } catch (error) {
    return { status: 0, json: { error: error.message }, ms: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
};

const pickMoneySample = (json) => {
  const keys = [
    "totalProjectCost",
    "totalCentralSupport",
    "centralSupport",
    "total_central_uc_received",
    "unitCost",
    "amount",
    "totalFundsReleased",
    "centralShareBill",
  ];
  const found = {};
  const visit = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.slice(0, 2).forEach(visit);
      return;
    }
    for (const key of keys) {
      if (key in node && found[key] === undefined) found[key] = node[key];
    }
    Object.values(node).slice(0, 20).forEach(visit);
  };
  visit(json);
  return found;
};

(async () => {
  const user = await db.users.findOne({
    where: { username: "admin@pmjvk.gov", isActive: true },
    include: [{ model: db.roles, as: "role", attributes: ["name"] }],
  });
  if (!user) throw new Error("admin user not found");
  const token = jwt.sign(
    { userId: user.Id, phoneNumber: user.phoneNumber || "0000000000" },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );
  await redisService.initRedis();
  const inactivityTtl = parseInt(process.env.SESSION_INACTIVITY_MIN || "20", 10) * 60;
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  await redisService.set(`session:activity:${tokenHash}`, 1, inactivityTtl);

  const auth = { Authorization: `Bearer ${token}` };
  const svc = { "x-service-key": process.env.PMS_SERVICE_KEY || "change-me-shared-secret" };
  const jsonHeaders = { ...auth, "Content-Type": "application/json" };

  const findValue = (node, predicate, depth = 0) => {
    if (!node || typeof node !== "object" || depth > 8) return null;
    if (predicate(node)) return node;
    const values = Array.isArray(node) ? node.slice(0, 20) : Object.values(node).slice(0, 40);
    for (const value of values) {
      const found = findValue(value, predicate, depth + 1);
      if (found) return found;
    }
    return null;
  };

  const statewise = await fetchJson(
    LOCAL,
    "/api/v1/pms/dashboard/pmjvk-dashboard-statewise-status-counts?status=All&isMsdp=all",
    { headers: auth }
  );
  const stateRow = findValue(
    statewise.json,
    (n) => n && typeof n === "object" && !Array.isArray(n) && n.stateId
  );
  const stateId = stateRow?.stateId || null;

  const yearwise = await fetchJson(
    LOCAL,
    "/api/v1/pms/dashboard/pmjvk-dashboard-yearwise-uc-status?status=All&isMsdp=all",
    { headers: auth }
  );
  const yearRow = findValue(
    yearwise.json,
    (n) => n && typeof n === "object" && !Array.isArray(n) && n.year && n.year !== "Unknown"
  );
  const year = yearRow?.year || null;

  const list = await fetchJson(
    LOCAL,
    "/api/v1/pms/project/list-by-role?page=1&limit=2&bypassCache=true",
    { headers: auth }
  );
  const projectRow = findValue(
    list.json,
    (n) =>
      n &&
      typeof n === "object" &&
      !Array.isArray(n) &&
      (n.projectUniqueId || n.projectName) &&
      (n.Id || n.id || n.projectId)
  );
  const projectId = projectRow?.Id || projectRow?.id || projectRow?.projectId || null;
  let unitId =
    projectRow?.unitDetails?.[0]?.Id ||
    projectRow?.units?.[0]?.Id ||
    projectRow?.projectUnitDetails?.[0]?.Id ||
    null;
  if (!unitId) {
    const unitsList = await fetchJson(
      LOCAL,
      "/api/v1/pms/project/units-list-by-role?page=1&limit=1&bypassCache=true",
      { headers: auth }
    );
    const unitRow = findValue(
      unitsList.json,
      (n) => n && typeof n === "object" && !Array.isArray(n) && (n.unitCode || n.unitId) && (n.Id || n.id)
    );
    unitId = unitRow?.Id || unitRow?.id || null;
  }

  const dashQ = "status=All&isMsdp=all";
  const nigQ = `${dashQ}&isNigrani=true`;
  const stateQ = stateId ? `${dashQ}&stateId=${encodeURIComponent(stateId)}` : dashQ;

  const endpoints = [
    { name: "homepage-data", path: "/api/v1/pms/dashboard/homepage-data" },
    { name: "financial-summary", path: "/api/v1/pms/dashboard/financial-summary" },
    { name: "project-type-state-summary", path: "/api/v1/pms/dashboard/project-type-state-summary" },
    { name: "legacy-dashboard-counts", path: "/api/v1/pms/dashboard/dashboard" },
    { name: "pmjvk-dashboard", path: `/api/v1/pms/dashboard/pmjvk-dashboard?${dashQ}`, auth: true },
    { name: "pmjvk-dashboard-header", path: `/api/v1/pms/dashboard/pmjvk-dashboard-header-data?${dashQ}`, auth: true },
    { name: "pmjvk-dashboard-sector-wise", path: `/api/v1/pms/dashboard/pmjvk-dashboard-sector-wise?${dashQ}`, auth: true },
    { name: "pmjvk-statewise-status", path: `/api/v1/pms/dashboard/pmjvk-dashboard-statewise-status-counts?${dashQ}`, auth: true },
    { name: "pmjvk-yearwise-status", path: `/api/v1/pms/dashboard/pmjvk-dashboard-yearwise-status-counts?${dashQ}`, auth: true },
    { name: "pmjvk-yearwise-uc", path: `/api/v1/pms/dashboard/pmjvk-dashboard-yearwise-uc-status?${dashQ}`, auth: true },
    { name: "pmjvk-geotagged-state", path: `/api/v1/pms/dashboard/pmjvk-dashboard-statewise-geotagged-breakdown?${dashQ}`, auth: true },
    { name: "pmjvk-aspirational", path: `/api/v1/pms/dashboard/pmjvk-dashboard-statewise-aspirational-block-counts?${dashQ}`, auth: true },
    { name: "pmjvk-mother-sanction", path: `/api/v1/pms/dashboard/pmjvk-dashboard-mother-sanction?${dashQ}`, auth: true },
    { name: "pfms-aggregates", path: `/api/v1/pms/dashboard/pfms-data-aggregates?${dashQ}`, auth: true },
    { name: "pmjvk-units-page", path: `/api/v1/pms/dashboard/pmjvk-dashboard-project-units-paginated?${dashQ}&page=1&size=5`, auth: true },
    { name: "nigrani-dashboard", path: `/api/v1/pms/dashboard/pmjvk-dashboard?${nigQ}`, auth: true },
    { name: "nigrani-header", path: `/api/v1/pms/dashboard/pmjvk-dashboard-header-data?${nigQ}`, auth: true },
    { name: "nigrani-statewise-status", path: `/api/v1/pms/dashboard/pmjvk-dashboard-statewise-status-counts?${nigQ}`, auth: true },
    { name: "nigrani-yearwise-status", path: `/api/v1/pms/dashboard/pmjvk-dashboard-yearwise-status-counts?${nigQ}`, auth: true },
    { name: "nigrani-yearwise-uc", path: `/api/v1/pms/dashboard/pmjvk-dashboard-yearwise-uc-status?${nigQ}`, auth: true },
    { name: "nigrani-geotagged-state", path: `/api/v1/pms/dashboard/pmjvk-dashboard-statewise-geotagged-breakdown?${nigQ}`, auth: true },
    { name: "project-list-by-role", path: "/api/v1/pms/project/list-by-role?page=1&limit=5&bypassCache=true", auth: true },
    { name: "project-units-list-by-role", path: "/api/v1/pms/project/units-list-by-role?page=1&limit=5&bypassCache=true", auth: true },
    { name: "project-list", path: "/api/v1/pms/project/list?page=1&limit=5&bypassCache=true", auth: true },
    { name: "filter-project", path: "/api/v1/pms/project/filterProject?page=1&size=5&minUcPercentage=0", auth: true },
    { name: "geotagging-eligible-summary", path: "/api/v1/pms/project/geotagging-eligible-units-summary", auth: true },
    { name: "finance-admin-mother-list-all", path: "/api/v1/pms/finance-admin/motherSanction/list-all?page=1&limit=5", auth: true },
    { name: "internal-qpr-stats", path: "/api/internal/qpr/project-stats?page=1&limit=5", headers: svc },
    { name: "internal-qpr-units", path: "/api/internal/qpr/units?page=1&limit=5", headers: svc },
    { name: "internal-majority-sharing-ratio", path: "/api/internal/states/majority-sharing-ratio", headers: svc },
  ];

  if (stateId) {
    endpoints.push(
      { name: "pmjvk-districtwise-status", path: `/api/v1/pms/dashboard/pmjvk-dashboard-districtwise-status-counts?${stateQ}`, auth: true },
      { name: "pmjvk-districtwise-geotagged", path: `/api/v1/pms/dashboard/pmjvk-dashboard-districtwise-geotagged-breakdown?${stateQ}`, auth: true },
      { name: "nigrani-districtwise-status", path: `/api/v1/pms/dashboard/pmjvk-dashboard-districtwise-status-counts?${stateQ}&isNigrani=true`, auth: true }
    );
  }
  if (stateId && year) {
    endpoints.push(
      { name: "internal-mother-sanction", path: `/api/internal/mother-sanction?stateId=${encodeURIComponent(stateId)}&year=${encodeURIComponent(year)}`, headers: svc },
      { name: "internal-mother-list", path: `/api/internal/mother-sanction/list?stateId=${encodeURIComponent(stateId)}&year=${encodeURIComponent(year)}`, headers: svc }
    );
  }
  if (projectId) {
    endpoints.push(
      { name: "project-get-by-id", path: `/api/v1/pms/project/get/${projectId}`, auth: true },
      { name: "project-financial-info", path: `/api/v1/pms/project/financial-info?project_id=${projectId}`, auth: true },
      { name: "internal-project-by-id", path: `/api/internal/projects/${projectId}`, headers: svc },
      {
        name: "internal-projects-batch",
        path: "/api/internal/projects/batch",
        method: "POST",
        headers: { ...svc, "Content-Type": "application/json" },
        body: { ids: [projectId] },
      }
    );
  }
  if (unitId) {
    endpoints.push({ name: "unit-details", path: `/api/v1/pms/project/unit-details/${unitId}`, auth: true });
  }

  const results = [];
  for (const ep of endpoints) {
    const headers = ep.headers || (ep.auth ? auth : {});
    const local = await fetchJson(LOCAL, ep.path, { method: ep.method, headers, body: ep.body });
    const qa = await fetchJson(QA, ep.path, { method: ep.method, headers, body: ep.body });
    const localTypes = local.json ? typeMap(local.json) : {};
    const qaTypes = qa.json ? typeMap(qa.json) : {};
    const paths = new Set([...Object.keys(localTypes), ...Object.keys(qaTypes)]);
    const typeMismatches = [];
    const numericStringOnLocal = [];
    for (const p of paths) {
      const a = localTypes[p];
      const b = qaTypes[p];
      if (p === "statusCode" || p.endsWith(".statusCode")) continue;
      if (a && b && a !== b) typeMismatches.push({ path: p, local: a, qa: b });
      if (a === "numeric-string" && b === "number") numericStringOnLocal.push(p);
    }
    results.push({
      name: ep.name,
      path: ep.path,
      localStatus: local.status,
      qaStatus: qa.status,
      localMs: local.ms,
      qaMs: qa.ms,
      broken: local.status >= 500 || local.status === 0,
      statusMismatch: local.status !== qa.status,
      typeMismatchCount: typeMismatches.length,
      typeMismatches: typeMismatches.slice(0, 25),
      numericStringOnLocal: numericStringOnLocal.slice(0, 15),
      localMoney: pickMoneySample(local.json),
      qaMoney: pickMoneySample(qa.json),
      localError: local.status >= 400 ? local.json?.statusMessage || local.json?.message || local.json?.error : undefined,
      qaError: qa.status >= 400 ? qa.json?.statusMessage || qa.json?.message || qa.json?.error : undefined,
    });
    const flag =
      local.status >= 500 ||
      local.status === 0 ||
      local.status !== qa.status ||
      typeMismatches.length
        ? "FAIL"
        : "OK";
    console.log(
      `${flag} ${ep.name} local=${local.status}/${local.ms}ms qa=${qa.status}/${qa.ms}ms types=${typeMismatches.length}`
    );
  }

  const summary = {
    stateId,
    year,
    projectId,
    unitId,
    tested: results.length,
    broken: results.filter((r) => r.broken).map((r) => r.name),
    statusMismatch: results.filter((r) => r.statusMismatch).map((r) => r.name),
    typeMismatch: results.filter((r) => r.typeMismatchCount > 0).map((r) => r.name),
    numericStrings: results.filter((r) => r.numericStringOnLocal.length).map((r) => r.name),
    results,
  };
  const fs = require("fs");
  fs.writeFileSync("scratch/api-compare-report.json", JSON.stringify(summary, null, 2));
  console.log("\nSUMMARY");
  console.log("tested", summary.tested);
  console.log("broken", summary.broken);
  console.log("statusMismatch", summary.statusMismatch);
  console.log("typeMismatch", summary.typeMismatch);
  console.log("numericStringsOnLocal", summary.numericStrings);
  await db.sequelize.close();
  process.exit(0);
})().catch(async (error) => {
  console.error(error);
  try {
    await db.sequelize.close();
  } catch {}
  process.exit(1);
});
