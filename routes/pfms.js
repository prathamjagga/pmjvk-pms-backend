const pfmsController = require("../controllers/pfmsController");
const routes = require("express").Router();
const multer = require("multer");
const authMiddleware = require("../middlewares/authMiddleware");
const checkPermission = require("../middlewares/permissionMiddleware");

// Set up simple file upload with multer locally
const upload = multer({ dest: "uploads/" });

routes.use(authMiddleware);

routes.post("/upload", checkPermission("sparsh", "sparsh_upload"), upload.array("files", 10), pfmsController.uploadFiles);
routes.get("/list", checkPermission("sparsh", "view_payment_file_section"), pfmsController.getList);
routes.get("/list-grouped-by-state-payment-file", checkPermission("sparsh", "view_payment_file_section"), pfmsController.getListGroupedByStatePaymentFile);
routes.get("/summary-list", checkPermission("sparsh", "view_summary_section"), pfmsController.getSummaryList);
routes.get("/download-summary", checkPermission("sparsh", "sparsh_download_excel"), pfmsController.downloadSummaryCsv);
routes.post("/update-project", checkPermission("sparsh", "sparsh_link_project"), pfmsController.updateProjectId);
routes.post("/financial-details", checkPermission("sparsh", "sparsh_link_project"), pfmsController.saveFinancialDetails);
routes.post("/update-status", checkPermission("sparsh", "sparsh_approve_reject"), pfmsController.updateStatus);
routes.post("/update-financial-detail", checkPermission("sparsh", "sparsh_link_project"), pfmsController.updateFinancialDetailByRowId);

module.exports = routes;
