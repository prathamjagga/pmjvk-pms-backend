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
    await invalidateDashboardCache();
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
  invalidateProjectCaches,
  scheduleCacheInvalidation,
  registerDashboardCacheHooks,
  registerSequelizeMutationHook,
};
