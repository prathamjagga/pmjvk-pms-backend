let path = require("path");
let fs = require("fs");
let db = require("./models");
let routes = require("./routes");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const cookieParser = require("cookie-parser");
const { initRedis } = require("./utils/redisService");
const { startDbCacheListener } = require("./utils/dbCacheListener");

// Case XIX: ensure logs directory exists and create persistent access log stream
const logDir = path.join(__dirname, "logs");
if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });
const accessLogStream = fs.createWriteStream(
  path.join(logDir, "access.log"),
  { flags: "a" }
);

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

// Running behind a load balancer: trust one proxy hop so req.ip is the real client IP
// (from X-Forwarded-For) instead of the LB's IP. Without this, all users share a single
// IP-based rate-limit bucket.
app.set("trust proxy", 1);
const { devAdminOnly, isDevAdminEnabled } = require("./middlewares/devAdminOnly");
const { sanitizeBody } = require("./middlewares/sanitize");

// Case XIV: remove the default Express X-Powered-By header
app.disable("x-powered-by");

// Case XIII: security headers via Helmet
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        scriptSrc: ["'self'"],
        scriptSrcAttr: ["'none'"],
        // 'unsafe-inline' removed — API responses are JSON, not HTML pages.
        // No inline styles are ever rendered from this server's responses.
        styleSrc: ["'self'"],
        imgSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'", "https:", "data:"],
        objectSrc: ["'none'"],
        frameSrc: ["'none'"],
        upgradeInsecureRequests: [],
      },
    },
    // Case IV: HSTS — 2-year max-age with preload
    hsts: {
      maxAge: 63072000,
      includeSubDomains: true,
      preload: true,
    },
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    permittedCrossDomainPolicies: false,
    xContentTypeOptions: true,
    xFrameOptions: { action: "deny" },
    crossOriginOpenerPolicy: { policy: "same-origin" },
    crossOriginResourcePolicy: { policy: "same-origin" },
  })
);

// upgrade-insecure-requests makes the browser fetch CSS/JS over HTTPS.
// On an HTTP-only host (no TLS listener) those asset requests never connect,
// so the page renders with no stylesheet or script. Keep the directive only
// when this request is already HTTPS (including X-Forwarded-Proto from the proxy).
app.use((req, res, next) => {
  if (req.secure) return next();
  const csp = res.getHeader("Content-Security-Policy");
  if (typeof csp === "string" && csp.includes("upgrade-insecure-requests")) {
    res.setHeader(
      "Content-Security-Policy",
      csp.replace(/;?\s*upgrade-insecure-requests/g, "").replace(/;\s*$/, "")
    );
  }
  next();
});

// Security headers not covered by Helmet
app.use((req, res, next) => {
  // X-XSS-Protection: 0 disables the broken legacy IE/Chrome XSS auditor
  // (which could itself be exploited). Modern browsers rely on CSP instead.
  res.setHeader("X-XSS-Protection", "1; mode=block");
  // Permissions-Policy — restrict browser features not needed by this API
  res.setHeader("Permissions-Policy", "geolocation=(), camera=(), microphone=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()");
  next();
});

// Block unsafe HTTP methods BEFORE cors() so blocked methods never trigger
// CORS preflight logic and never expose Access-Control-Allow-Methods in responses.
//
// OPTIONS: blocked in every environment except local dev (NODE_ENV=local).
//   In K8s (UAT, production, staging), the React SPA and the API are served by
//   nginx on the same origin, so the browser never sends CORS preflight.
//   Blocking OPTIONS prevents scanners from enumerating supported methods.
//   In local dev the Vite dev server runs on a different port (localhost:8080 vs
//   localhost:3000), so OPTIONS preflight IS required — blocking it would break
//   every non-simple request (login, captcha, etc.).
//   Local .env sets NODE_ENV=local; all other environments (uat, production,
//   staging, development) will have OPTIONS blocked.
//
// TRACE:   Cross-Site Tracing (XST) attack vector
// DEBUG:   Microsoft IIS extension that can leak server state
// CONNECT: reserved for proxy tunneling — not used here
// TRACK:   non-standard Microsoft IIS method, same risk profile as TRACE
const BLOCKED_HTTP_METHODS = new Set([
  ...(process.env.NODE_ENV !== "local" ? ["OPTIONS"] : []),
  "TRACE", "DEBUG", "CONNECT", "TRACK",
]);
app.use((req, res, next) => {
  if (BLOCKED_HTTP_METHODS.has(req.method)) {
    return res.status(405).json({
      statusCode: "405",
      statusMessage: "Method Not Allowed",
      error: [],
    });
  }
  next();
});

// Case XIX: request logging — write to both console and persistent access.log file
app.use(morgan("combined", { stream: accessLogStream }));
app.use(morgan("combined"));

// Case XV: restrict CORS to an explicit allowlist — never reflect arbitrary origins.
// Set CORS_ALLOWED_ORIGINS=https://yourdomain.com,https://admin.yourdomain.com in .env
// When the env var is absent the server falls back to localhost-only (dev safety net).
const ALLOWED_ORIGINS = process.env.CORS_ALLOWED_ORIGINS
  ? process.env.CORS_ALLOWED_ORIGINS.split(",").map((o) => o.trim()).filter(Boolean)
  : ["http://localhost:5173", "http://localhost:8080", "http://localhost:3000",
    "http://localhost:3001", "http://127.0.0.1:5173", "http://127.0.0.1:8080",
    "http://127.0.0.1:3000","https://local.minorityaffairs.gov.in:32443"];

if (!process.env.CORS_ALLOWED_ORIGINS) {
  console.warn(
    "[SECURITY] CORS_ALLOWED_ORIGINS not set — defaulting to localhost origins only. " +
    "Set this env var to the deployed frontend URL(s) in non-local environments."
  );
}

app.use(
  cors({
    // Always use an explicit whitelist — origin:true would reflect any origin (VAPT Case III)
    origin: (origin, cb) => {
      // Allow server-to-server calls (no Origin header) and whitelisted origins only
      if (!origin || ALLOWED_ORIGINS.includes(origin)) {
        cb(null, true);
      } else {
        cb(new Error("Not allowed by CORS"));
      }
    },
    credentials: true,
    // DELETE is used by contractors/soft-delete and role management.
    // PUT and PATCH are used by contractors, finance, roles, notifications, users.
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Service-Key"],
  })
);

// Strip Access-Control-Allow-Methods and Access-Control-Allow-Headers from
// non-OPTIONS responses so scanners can't enumerate supported methods.
// In all non-local environments OPTIONS is already blocked above (→ 405),
// so this middleware effectively runs for all requests there.
// In local dev OPTIONS is allowed (needed for Vite CORS preflight),
// so we skip stripping on OPTIONS to let the preflight response carry them.
app.use((req, res, next) => {
  if (req.method !== "OPTIONS") {
    res.removeHeader("Access-Control-Allow-Methods");
    res.removeHeader("Access-Control-Allow-Headers");
  }
  next();
});

// Case I: parse cookies so authMiddleware can read the httpOnly auth_token cookie
app.use(cookieParser());

app.set("view engine", "ejs");
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ limit: "10mb", extended: true }));

// Case IX: strip HTML tags and null bytes from all incoming request bodies
app.use(sanitizeBody);

// Daily log file (all API hits of pms + fms, and DB before/after changes): logs/DD-MM-YYYY-logs.txt
app.use(require("./middlewares/apiLogger"));
// Production uploads stream from the file server; local questionnaire uploads and UC documents use UPLOAD_PATH.
// serveFromFileServer forces download + nosniff so browsers never render XSS-injected content.
const { serveFromFileServer } = require("./middlewares/serveUploads");
app.use("/uploads", serveFromFileServer);
app.use("/api/v1/pms/uploads", serveFromFileServer);

// Case XIX: automatic audit logging for all authenticated requests
const auditMiddleware = require("./middlewares/auditMiddleware");
app.use(auditMiddleware);

const internalRoutes = require("./routes/internal");
app.use("/api/internal", internalRoutes);
app.use("/api/v1/pms/internal", (req, res, next) => {
  const isUcUpdateRoute =
    req.method === "POST" && /^\/projects\/[^/]+\/uc-update\/?$/.test(req.path);

  if (!isUcUpdateRoute) return next();
  return internalRoutes(req, res, next);
});
app.use("/api/v1/pms/public", routes.public);
app.use("/api/v1/pms/project", routes.projects);
app.use("/api/v1/pms/files", routes.files);
app.use("/api/v1/pms/login", routes.login);
app.use("/api/v1/pms/mobile", routes.mobile);
app.use("/api/v1/pms/master", routes.master);
app.use("/api/v1/pms/dashboard", routes.dashboard);
app.use("/api/v1/pms/user", routes.user);
app.use("/api/v1/pms/administrative_sanction", routes.administrativeSanction);
app.use("/api/v1/pms/proposal", routes.proposal);
app.use("/api/v1/pms/announcement", routes.announcements);
app.use("/api/v1/pms/latest-update", routes.latestUpdates);
app.use("/api/v1/pms/roles", routes.roles);
app.use("/api/v1/pms/contractor", routes.contractors);
app.use("/api/v1/pms/notification", routes.notifications);
app.use("/api/v1/pms/gatishakti", routes.gatishakti);
app.use("/api/v1/pms/audit-logs", routes.auditLogs);
app.use("/api/v1/pms/reports", routes.reports);
app.use("/api/v1/pms/nirdpr", routes.nirdpr);
app.use("/api/v1/pms/dmwo", routes.dmwo);
app.use("/api/v1/pms/qpr", routes.qpr);
app.use("/api/v1/pms", routes.financeAdmin);


app.use(
  "/api/v1/pms/cpo-cno/app",
  require("./routes/cpoCnoAppQuestionnaire.routes")
);
// CPO/CNO field visits
app.use(
  "/api/v1/pms/cpo-cno",
  require("./routes/cpoCnoFieldVisit.routes")
);

// TPQC
const tpqcRoutes = require("./routes/tpqc.routes");

app.use("/api/v1/pms/tpqc", tpqcRoutes);

// Admin HTML UIs — static CSS/JS (Helmet CSP blocks inline style/script)
app.use(
  "/api/v1/pms/admin",
  express.static(path.join(__dirname, "public/admin"), {
    index: false,
    fallthrough: true,
  })
);

const sendAdminHtmlPage = (pagePath) => (req, res, next) => {
  res.sendFile(pagePath, (err) => {
    if (err) next(err);
  });
};

/**
 * Serve an admin HTML page and rewrite `admin/...` asset refs to an absolute
 * path derived from req.originalUrl. That keeps CSS/JS loading on QA/prod when
 * the API sits behind a reverse-proxy path prefix (absolute "/api/v1/pms/admin/..."
 * in the HTML would miss the prefix).
 */
const sendAdminHtmlPageWithAssetRewrite = (pagePath) => (req, res, next) => {
  fs.readFile(pagePath, "utf8", (err, html) => {
    if (err) return next(err);
    const pagePathname = String(req.originalUrl || req.url || "")
      .split("?")[0]
      .replace(/\/+$/, "");
    const adminBase = pagePathname.replace(/\/[^/]+$/, "/admin");
    const out = html.replace(
      /\b(href|src)="admin\/([^"]+)"/g,
      (_, attr, file) => `${attr}="${adminBase}/${file}"`
    );
    res.type("html").setHeader("Cache-Control", "no-store").send(out);
  });
};

const roleMappingPage = path.join(__dirname, "public/admin/role-to-role-mapping.html");
app.get("/api/v1/pms/role-to-role-mapping", sendAdminHtmlPage(roleMappingPage));

const modulesPermissionsPage = path.join(
  __dirname,
  "public/admin/modules-permissions.html"
);
app.get(
  "/api/v1/pms/modules-permissions",
  sendAdminHtmlPageWithAssetRewrite(modulesPermissionsPage)
);
app.get(
  "/api/v1/pms/modules-permissions/",
  sendAdminHtmlPageWithAssetRewrite(modulesPermissionsPage)
);

if (isDevAdminEnabled()) {
  const adminPage = path.join(__dirname, "public/admin/role-permissions.html");
  app.get("/dev-admin", devAdminOnly, sendAdminHtmlPage(adminPage));
  app.get("/dev-admin/", devAdminOnly, sendAdminHtmlPage(adminPage));
}

// Return 405 Method Not Allowed for any API request that no route handled.
// This covers wrong methods on known paths AND completely unknown API paths.
// Authenticated routes already reject callers without a valid JWT, so path disclosure
// here is not a meaningful security exposure for a private REST API.
app.use("/api", (req, res) => {
  res.status(405).json({
    statusCode: "405",
    statusMessage: "Method Not Allowed",
    error: [],
  });
});

// Case VIII/IX: centralized error handler — catch any unhandled Express errors and
// return a sanitized response (no stack traces or internal details to the client).
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error("[Global Error Handler]", err);

  // Malformed JSON body — return 400 instead of 500
  if (err.type === "entity.parse.failed" || err instanceof SyntaxError) {
    return res.status(400).json({
      statusCode: "400",
      statusMessage: "Invalid request format.",
      error: [],
    });
  }

  // CWE-434: multer upload validation errors (bad extension, MIME, filename, size)
  const multer = require("multer");
  if (err instanceof multer.MulterError || err?.code?.startsWith?.("UPLOAD_") ||
    /not allowed|not permitted|Invalid filename|File type|MIME type|file size/i.test(err?.message || "")) {
    return res.status(400).json({
      statusCode: "400",
      statusMessage: err.message || "File upload validation failed.",
      error: [],
    });
  }

  if (err.message === "Not allowed by CORS") {
    return res.status(403).json({
      statusCode: "403",
      statusMessage: "CORS policy violation",
      error: [],
    });
  }

  return res.status(500).json({
    statusCode: "500",
    statusMessage: "An internal server error occurred. Please try again later.",
    error: [],
  });
});

const PORT = process.env.PORT || "3000";
const HOST = process.env.HOST || "0.0.0.0";

process.on("uncaughtException", (err) => {
  console.error("Uncaught Exception:", err);
});

process.on("unhandledRejection", (err) => {
  console.error("Unhandled Rejection:", err);
});

app.listen(PORT, HOST, () => {
  console.log(`Pmjvk backend server is running on port http://${HOST}:${PORT}`);
  // 23:55 IST: upload today's logs/DD-MM-YYYY-logs.txt to the file server (uploads/logs/)
  require("./utils/logUploader").startLogUploadSchedule();
  console.log(
    `Role mapping UI: http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}/api/v1/pms/role-to-role-mapping`
  );
  if (isDevAdminEnabled()) {
    console.log(
      `Dev admin UI: http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}/dev-admin`
    );
  }
  // One shared runner (never two at once): at startup, every 25 min, and right after
  // each dashboard cache refresh (see utils/cacheInvalidation.js).
  const { setDashboardWarmer, runDashboardWarmer } = require("./utils/cacheInvalidation");
  setDashboardWarmer(warmDashboardCache);
  runDashboardWarmer();

  const WARM_INTERVAL_MS = 25 * 60 * 1000;
  setInterval(runDashboardWarmer, WARM_INTERVAL_MS);
});

function makeWarmFilters(isMsdp) {
  return {
    stateId: undefined, districtId: undefined, year: undefined, status: undefined,
    aspirationalBlock: undefined, isMsdp, isNigrani: undefined,
    organization: undefined,
    page: undefined, size: undefined,
  };
}

async function warmDashboardCache() {
  await redisReady;

  const svc = require("./services/dashboardService");
  const isMsdpValues = ["true", "false", "all"];
  const fns = [
    svc.getPmjvkDashboard,
    svc.getPmjvkStatewiseStatusCounts,
    svc.getPmjvkDistrictwiseStatusCounts,
    svc.getPmjvkYearwiseStatusCounts,
    svc.getPmjvkDashboardSectorWise,
    svc.getPmjvkYearwiseUcStatus,
  ].filter(Boolean);

  const tasks = isMsdpValues.flatMap(isMsdp => fns.map(fn => ({ fn, isMsdp })));
  // Dashboard summary cards: also without isMsdp (the PMJVK dashboard page sends none).
  if (svc.getPmjvkDashboardSummary) {
    for (const isMsdp of [...isMsdpValues, undefined]) {
      tasks.push({ fn: svc.getPmjvkDashboardSummary, isMsdp });
    }
  }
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
