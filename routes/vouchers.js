const voucherController = require("../controllers/voucherController");
const routes = require("express").Router();
const multer = require("multer");
const path = require("path");
const authMiddleware = require("../middlewares/authMiddleware");
const checkPermission = require("../middlewares/permissionMiddleware");

// Set up multer for file storage
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, "uploads/");
  },
  filename: function (req, file, cb) {
    cb(null, Date.now() + path.extname(file.originalname)); // Append extension
  },
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit for the file
    fieldSize: 5 * 1024 * 1024 // 5MB limit for text fields
  }
});

const SPARSH_DASHBOARD_PERMISSIONS = [
  ["sparsh", "sparsh_dashboard"],
  ["vouchers", "view_vouchers"], // backward compatibility for existing roles
];

const SPARSH_BILL_REPORT_PERMISSIONS = [
  ["sparsh", "sparsh_bill_report"],
  ["vouchers", "view_vouchers"], // backward compatibility for existing roles
];

// Create a new voucher with file upload
routes.post("/", authMiddleware, checkPermission("vouchers", "add_voucher"), upload.single("attachment"), voucherController.raiseVoucher);

// Get all vouchers
routes.get("/", authMiddleware, checkPermission("vouchers", "view_vouchers"), voucherController.getAllVouchers);

// Sparsh dashboard records
routes.get(
  "/sparsh-dashboard-records",
  authMiddleware,
  checkPermission.any(SPARSH_BILL_REPORT_PERMISSIONS),
  voucherController.getSparshDashboardRecords
);
routes.get(
  "/sparsh-dashboard-counts",
  authMiddleware,
  checkPermission.any(SPARSH_DASHBOARD_PERMISSIONS),
  voucherController.getSparshDashboardCounts
);

// Download vouchers in Excel format
routes.get("/download/excel", authMiddleware, checkPermission("vouchers", "view_vouchers"), voucherController.downloadVouchersExcel);

// Download vouchers in PDF format
routes.get("/download/pdf", authMiddleware, checkPermission("vouchers", "view_vouchers"), voucherController.downloadVouchersPdf);

// Submit multiple Draft vouchers in one call (must be before /:id routes)
routes.post("/submit", authMiddleware, checkPermission("vouchers", "add_voucher"), voucherController.bulkSubmitVouchers);

// Get a single voucher by ID
routes.get("/:id", authMiddleware, checkPermission("vouchers", "view_vouchers"), voucherController.getVoucherById);

// Submit a Draft voucher for approval (Draft → Submitted)
routes.post("/:id/submit", authMiddleware, checkPermission("vouchers", "add_voucher"), voucherController.submitVoucher);

// Update approval status (APPROVE / REJECT / QUERY)
routes.put("/:id/action", authMiddleware, checkPermission("vouchers", "approve_reject_voucher"), voucherController.updateApprovalStatus);

// Respond to a query raised by Ministry
routes.post("/:id/query-response", authMiddleware, checkPermission("vouchers", "add_voucher"), voucherController.respondToQuery);

// Resolve (close) an open query — only the query raiser (approver) can do this
routes.put("/:id/query-resolve", authMiddleware, checkPermission("vouchers", "approve_reject_voucher"), voucherController.resolveQuery);

// Full audit trail for a voucher
routes.get("/:id/audit-trail", authMiddleware, checkPermission("vouchers", "view_vouchers"), voucherController.getAuditTrail);

// Get query logs history for a voucher
routes.get("/:id/query-logs", authMiddleware, checkPermission("vouchers", "view_vouchers"), voucherController.getQueryLogs);

// Send to IFMIS
routes.post("/send-to-ifmis", authMiddleware, checkPermission("vouchers", "send_to_ifmis"), voucherController.sendToIfmis);

// Edit a voucher
routes.put("/:id", authMiddleware, checkPermission("vouchers", "edit_voucher"), upload.single("attachment"), voucherController.editVoucher);

// Soft delete voucher
routes.delete("/soft-delete", authMiddleware, checkPermission("vouchers", "delete_vouchers"), voucherController.deleteVoucher);

module.exports = routes;
