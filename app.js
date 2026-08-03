let path = require("path");
let db = require("./models");
let routes = require("./routes");
const express = require("express");
const { initRedis } = require("./utils/redisService");
const { startDbCacheListener } = require("./utils/dbCacheListener");

// Initialize Redis Cache connection — stored so warm-up can await it
const redisReady = initRedis().catch(err => {
  console.warn("Redis initialization failed:", err.message);
  return null;
});

const dbCacheListenerReady = redisReady
  .then(() => startDbCacheListener())
  .catch((err) => {
    console.warn("DB cache listener initialization failed:", err.message);
    return null;
  });

const app = express();
const cors = require("cors");
const { devAdminOnly, isDevAdminEnabled } = require("./middlewares/devAdminOnly");
app.use(cors());
app.set("view engine", "ejs");
// middleware for retriving request body
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ limit: "10mb", extended: true }));
app.use("/uploads", express.static(path.join(__dirname, "uploads")));
app.use("/api/v1/pms/uploads", express.static(path.join(__dirname, "uploads")));
console.log(__dirname);
app.use("/api/internal", require("./routes/internal"));
app.use("/api/v1/pms/project",routes.projects );
app.use("/api/v1/pms/files",routes.files );
app.use("/api/v1/pms/login",routes.login );
app.use("/api/v1/pms/mobile",routes.mobile );
app.use("/api/v1/pms/master",routes.master );
app.use("/api/v1/pms/dashboard", routes.dashboard);
app.use("/api/v1/pms/user",routes.user );
app.use("/api/v1/pms/administrative_sanction", routes.administrativeSanction);
app.use("/api/v1/pms/announcement", routes.announcements);
app.use("/api/v1/pms/latest-update", routes.latestUpdates);
app.use("/api/v1/pms/roles", routes.roles);
app.use("/api/v1/pms/contractor", routes.contractors);
app.use("/api/v1/pms/notification", routes.notifications);
app.use("/api/v1/pms/gatishakti", routes.gatishakti);
app.use("/api/v1/pms", routes.financeAdmin);

const roleMappingPage = path.join(__dirname, "public/admin/role-to-role-mapping.html");
app.get("/api/v1/pms/role-to-role-mapping", (req, res) => {
  res.sendFile(roleMappingPage);
});

if (isDevAdminEnabled()) {
  const adminPage = path.join(__dirname, "public/admin/role-permissions.html");
  app.get("/dev-admin", devAdminOnly, (req, res) => {
    res.sendFile(adminPage);
  });
  app.get("/dev-admin/", devAdminOnly, (req, res) => {
    res.sendFile(adminPage);
  });
}

const PORT = '3000';
const HOST = '0.0.0.0';
process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});

process.on('unhandledRejection', (err) => {
  console.error('Unhandled Rejection:', err);
});
app.listen(PORT, HOST, () => {
  console.log(
    `Pmjvk backend server is running on port http://${HOST}:${PORT}`
  );
  console.log(
    `Role mapping UI: http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}/api/v1/pms/role-to-role-mapping`
  );
  if (isDevAdminEnabled()) {
    console.log(
      `Dev admin UI: http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}/dev-admin`
    );
  }
  // Pre-warm dashboard cache so first user request is fast
  warmDashboardCache().catch(err => console.warn("Cache warm-up failed:", err.message));

  // Refresh dashboard cache every 25 minutes (before 30-min TTL expires)
  const WARM_INTERVAL_MS = 25 * 60 * 1000;
  let warmRunning = false;
  setInterval(async () => {
    if (warmRunning) return;
    warmRunning = true;
    await warmDashboardCache().catch(err => console.warn("Periodic cache warm-up failed:", err.message));
    warmRunning = false;
  }, WARM_INTERVAL_MS);
});

// Matches the filter object shape that getPmjvkQueryFilters() produces from req.query
// so the cache key matches what API requests generate
function makeWarmFilters(isMsdp) {
  return {
    stateId: undefined, districtId: undefined, year: undefined, status: undefined,
    aspirationalBlock: undefined, isMsdp, isNigrani: undefined,
    organization: undefined,
    page: undefined, size: undefined,
  };
}

async function warmDashboardCache() {
  // Wait for Redis to connect before warming so cache gets stored
  await redisReady;

  const svc = require("./services/dashboardService");
  const isMsdpValues = ["true", "false", "all"];
  const fns = [
    svc.getPmjvkDashboard,
    svc.getPmjvkDashboardHeaderData,
    svc.getPmjvkStatewiseStatusCounts,
    svc.getPmjvkDistrictwiseStatusCounts,
    svc.getPmjvkYearwiseStatusCounts,
    svc.getPmjvkDashboardSectorWise,
    svc.getPmjvkStatewiseGeotaggedBreakdown,
    svc.getPmjvkYearwiseUcStatus,
  ].filter(Boolean);

  const tasks = isMsdpValues.flatMap(isMsdp => fns.map(fn => ({ fn, isMsdp })));

  console.log(`Cache warm-up starting... (${tasks.length} tasks, sequential)`);
  const start = Date.now();

  for (const { fn, isMsdp } of tasks) {
    try {
      await fn(makeWarmFilters(isMsdp));
    } catch (err) {
      console.warn(`Cache warm-up task failed (isMsdp=${isMsdp}):`, err.message);
    }
  }

  console.log(`Cache warm-up done in ${((Date.now() - start) / 1000).toFixed(1)}s`);
}
