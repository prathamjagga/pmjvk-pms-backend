const redisService = require("./redisService");

let invalidationTimer = null;

const runAfterTransaction = (transaction, fn) => {
  if (transaction && typeof transaction.afterCommit === "function") {
    transaction.afterCommit(fn);
    return;
  }
  fn();
};

async function invalidateDashboardCache() {
  await redisService.delPattern("pms:dashboard:*");
  lastDashboardInvalidationAt = Date.now();
  runDashboardWarmer();
}

// Every change to projects, units, attachments, userProjects or documents (model hooks and
// the pms_cache_invalidate DB triggers) asks for a dashboard refresh. Field uploads make that
// near-constant, and wiping on each one left the cache empty, so most visitors waited minutes
// for the dashboards to be recomputed. Automatic refreshes are batched to at most one per
// DASHBOARD_CACHE_REFRESH_MS (default 15 min; 0 = refresh on every change), and the server
// recomputes the common dashboards right after, instead of the next visitor.
const DASHBOARD_CACHE_REFRESH_MS = (() => {
  const value = parseInt(process.env.DASHBOARD_CACHE_REFRESH_MS, 10);
  return Number.isFinite(value) && value >= 0 ? value : 15 * 60 * 1000;
})();
let lastDashboardInvalidationAt = Date.now(); // the startup warm-up fills the cache
let dashboardInvalidationTimer = null;
let dashboardWarmer = null;
let dashboardWarmerRunning = null;

function setDashboardWarmer(fn) {
  dashboardWarmer = fn;
}

function runDashboardWarmer() {
  if (!dashboardWarmer || dashboardWarmerRunning) return dashboardWarmerRunning;
  dashboardWarmerRunning = Promise.resolve()
    .then(() => dashboardWarmer())
    .catch((err) => console.warn("Dashboard cache warm-up failed:", err.message))
    .finally(() => {
      dashboardWarmerRunning = null;
    });
  return dashboardWarmerRunning;
}

function requestDashboardInvalidation() {
  if (dashboardInvalidationTimer) return;
  const wait = Math.max(0, lastDashboardInvalidationAt + DASHBOARD_CACHE_REFRESH_MS - Date.now());
  dashboardInvalidationTimer = setTimeout(async () => {
    dashboardInvalidationTimer = null;
    try {
      await invalidateDashboardCache();
    } catch (err) {
      console.error("Failed to invalidate dashboard cache:", err.message);
    }
  }, wait);
}

async function invalidateProjectCaches(projectId = null) {
  try {
    const ids = Array.isArray(projectId)
      ? projectId.filter(Boolean)
      : projectId
        ? [projectId]
        : [];
    for (const id of ids) {
      await redisService.del(`pms:project:detail:${id}`);
      await redisService.del(`pms:project:financial_info:${id}`);
      await redisService.del(`fms:project:${id}`);
      await redisService.delPattern(`fms:project_voucher:${id}`);
    }
    await redisService.delPattern("pms:project:list:*");
    await redisService.delPattern("pms:project:listbyrole:*");
    await redisService.delPattern("pms:project:unitslistbyrole:*");
    await redisService.delPattern("pms:project:listv2:*");
    await redisService.delPattern("pms:project:incomplete:*");
    await redisService.delPattern("pms:project:all:*");
    await redisService.delPattern("fms:project:*");
    await redisService.delPattern("fms:project_voucher:*");
    requestDashboardInvalidation();
  } catch (err) {
    console.error("Failed to invalidate project cache:", err.message);
  }
}

function scheduleCacheInvalidation(transaction = null) {
  runAfterTransaction(transaction, () => {
    if (invalidationTimer) return;
    invalidationTimer = setTimeout(async () => {
      invalidationTimer = null;
      await invalidateProjectCaches();
    }, 100);
  });
}

const DASHBOARD_CACHE_MODELS = [
  "projects",
  "projectUnitDetails",
  "projectFinancialDetails",
  "projectMilestones",
  "attachments",
  "userProjects",
  "documents",
];

const CACHE_INVALIDATION_HOOKS = [
  "afterCreate",
  "afterUpdate",
  "afterDestroy",
  "afterBulkCreate",
  "afterBulkUpdate",
  "afterBulkDestroy",
];

function registerDashboardCacheHooks(db) {
  for (const modelName of DASHBOARD_CACHE_MODELS) {
    const model = db[modelName];
    if (!model) continue;

    for (const hookName of CACHE_INVALIDATION_HOOKS) {
      model.addHook(hookName, (_instance, options = {}) => {
        scheduleCacheInvalidation(options.transaction);
      });
    }
  }
}

const SEQUELIZE_MUTATION_TYPES = new Set([
  "INSERT",
  "UPDATE",
  "DELETE",
  "BULKUPDATE",
  "BULKDELETE",
  "UPSERT",
]);

function registerSequelizeMutationHook(sequelize) {
  sequelize.addHook("afterQuery", (options = {}) => {
    if (!SEQUELIZE_MUTATION_TYPES.has(options.type)) return;
    scheduleCacheInvalidation(options.transaction);
  });
}

module.exports = {
  invalidateDashboardCache,
  requestDashboardInvalidation,
  setDashboardWarmer,
  runDashboardWarmer,
  invalidateProjectCaches,
  scheduleCacheInvalidation,
  registerDashboardCacheHooks,
  registerSequelizeMutationHook,
};
