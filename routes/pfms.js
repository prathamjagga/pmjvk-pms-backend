const routes = require("express").Router();
const { appModules, appPermissions } = require("../models");
const pfmsController = require("../controllers/pfmsController");
const multer = require("multer");
const authMiddleware = require("../middlewares/authMiddleware");
const checkPermission = require("../middlewares/permissionMiddleware");

// Set up simple file upload with multer locally
const upload = multer({ dest: "uploads/" });

routes.use(authMiddleware);

// 1. Upload
routes.post("/upload", checkPermission("sparsh", "sparsh_upload"), upload.array("files", 10), pfmsController.uploadFiles);

// 2. View - Payment File Section (Raw Records)
routes.get("/list", checkPermission("sparsh", "view_payment_file_section"), pfmsController.getList);

// 3. View - Bill Management (Grouped records)
routes.get("/list-grouped-by-state-payment-file", checkPermission("sparsh", "view_bill_management_list"), pfmsController.getListGroupedByStatePaymentFile);

// 4. View - Summary Section (Summary reports)
routes.get("/summary-list", checkPermission("sparsh", "view_summary_section"), pfmsController.getSummaryList);

// 5. Download Excel
routes.get("/download-summary", checkPermission("sparsh", "sparsh_download_excel"), pfmsController.downloadSummaryCsv);

// 6. Project Linking
routes.post("/update-project", checkPermission("sparsh", "sparsh_link_project"), pfmsController.updateProjectId);
routes.post("/financial-details", checkPermission("sparsh", "sparsh_link_project"), pfmsController.saveFinancialDetails);
routes.post("/update-financial-detail", checkPermission("sparsh", "sparsh_link_project"), pfmsController.updateFinancialDetailByRowId);

// 7. Approve/Reject
routes.post("/update-status", checkPermission("sparsh", "sparsh_approve_reject"), pfmsController.updateStatus);

module.exports = routes;
