let path = require("path");
let db = require("./models");
let routes = require("./routes");
const express = require("express");
const { initRedis } = require("./utils/redisService");

// Initialize Redis Cache connection asynchronously
initRedis().catch(err => console.warn("Redis initialization failed:", err.message));

const app = express();
const cors = require("cors");
const { devAdminOnly, isDevAdminEnabled } = require("./middlewares/devAdminOnly");
app.use(cors());
app.set("view engine", "ejs");
// middleware for retriving request body
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ limit: "10mb", extended: true }));
app.use("/uploads", express.static(path.join(__dirname, "uploads")));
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
  if (isDevAdminEnabled()) {
    console.log(
      `Dev admin UI: http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}/dev-admin`
    );
  }
});
