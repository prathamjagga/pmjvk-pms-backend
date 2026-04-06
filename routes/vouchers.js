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

// Create a new voucher with file upload
routes.post("/", authMiddleware, checkPermission("vouchers", "add_voucher"), upload.single("attachment"), voucherController.raiseVoucher);

// Get all vouchers
routes.get("/", authMiddleware, checkPermission("vouchers", "view_vouchers"), voucherController.getAllVouchers);

// Sparsh dashboard records
routes.get("/sparsh-dashboard-records", authMiddleware, checkPermission("vouchers", "view_vouchers"), voucherController.getSparshDashboardRecords);
routes.get("/sparsh-dashboard-counts", authMiddleware, checkPermission("vouchers", "view_vouchers"), voucherController.getSparshDashboardCounts);

// Download vouchers in Excel format
routes.get("/download/excel", authMiddleware, checkPermission("vouchers", "view_vouchers"), voucherController.downloadVouchersExcel);

// Download vouchers in PDF format
routes.get("/download/pdf", authMiddleware, checkPermission("vouchers", "view_vouchers"), voucherController.downloadVouchersPdf);

// Get a single voucher by ID
routes.get("/:id", authMiddleware, checkPermission("vouchers", "view_vouchers"), voucherController.getVoucherById);

// Update approval status
routes.put("/:id/action", authMiddleware, checkPermission("vouchers", "approve_reject_voucher"), voucherController.updateApprovalStatus);

// Send to IFMIS
routes.post("/send-to-ifmis", authMiddleware, checkPermission("vouchers", "send_to_ifmis"), voucherController.sendToIfmis);

// Edit a voucher
routes.put("/:id", authMiddleware, checkPermission("vouchers", "edit_voucher"), upload.single("attachment"), voucherController.editVoucher);

// Soft delete voucher
routes.delete("/soft-delete", authMiddleware, checkPermission("vouchers", "delete_vouchers"), voucherController.deleteVoucher);

module.exports = routes;
