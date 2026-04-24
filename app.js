let path = require("path");
let db = require("./models");
let routes = require("./routes");
const express = require("express");
const app = express();
const cors = require("cors");
app.use(cors());
app.set("view engine", "ejs");
// middleware for retriving request body
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ limit: "10mb", extended: true }));
app.use("/uploads", express.static(path.join(__dirname, "uploads")));
console.log(__dirname);
app.use("/api/v1/voucher",routes.vouchers );
app.use("/api/v1/project",routes.projects );
app.use("/api/v1/files",routes.files );
app.use("/api/v1/login",routes.login );
app.use("/api/v1/mobile",routes.mobile );
app.use("/api/v1/master",routes.master );
app.use("/api/v1/dashboard", routes.dashboard);
app.use("/api/v1/user",routes.user );
app.use("/api/v1/administrative_sanction", routes.administrativeSanction);
app.use("/api/v1/announcement", routes.announcements);
app.use("/api/v1/latest-update", routes.latestUpdates);
app.use("/api/v1/pfms", routes.pfms);
app.use("/api/v1/roles", routes.roles);
app.use("/api/v1/contractor", routes.contractors);
app.use("/api/v1/head-deduction", routes.headDeductions);
app.use("/api/v1/notification", routes.notifications);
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
});
