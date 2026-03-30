const voucherController = require("../controllers/voucherController");
const routes = require("express").Router();
const multer = require("multer");
const path = require("path");
const authMiddleware = require("../middlewares/authMiddleware");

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
routes.post("/", authMiddleware, upload.single("attachment"), voucherController.raiseVoucher);

// Get all vouchers
routes.get("/", voucherController.getAllVouchers);

// Sparsh dashboard records (placeholder)
routes.get("/sparsh-dashboard-records", authMiddleware, voucherController.getSparshDashboardRecords);
routes.get("/sparsh-dashboard-counts", authMiddleware, voucherController.getSparshDashboardCounts);

// Download vouchers in Excel format
routes.get("/download/excel", voucherController.downloadVouchersExcel);

// Download vouchers in PDF format
routes.get("/download/pdf", voucherController.downloadVouchersPdf);

// Get a single voucher by ID
routes.get("/:id", authMiddleware, voucherController.getVoucherById);

// Update approval status
routes.put("/:id/action", authMiddleware, voucherController.updateApprovalStatus);

// Send to IFMIS
routes.post("/send-to-ifmis", authMiddleware, voucherController.sendToIfmis);

// Edit a voucher
routes.put("/:id", authMiddleware, upload.single("attachment"), voucherController.editVoucher);

// Soft delete voucher
routes.delete("/soft-delete", authMiddleware, voucherController.deleteVoucher);

module.exports = routes;
