const pfmsController = require("../controllers/pfmsController");
const routes = require("express").Router();
const multer = require("multer");
const authMiddleware = require("../middlewares/authMiddleware");
const checkPermission = require("../middlewares/permissionMiddleware");

// Set up simple file upload with multer locally
const upload = multer({ dest: "uploads/" });

routes.use(authMiddleware);

routes.post("/upload", checkPermission("monitoring-evaluation", "pfms_upload"), upload.array("files", 10), pfmsController.uploadFiles);
routes.get("/list", checkPermission("monitoring-evaluation", "view_monitoring"), pfmsController.getList);
routes.get("/list-grouped-by-state-payment-file", checkPermission("monitoring-evaluation", "view_monitoring"), pfmsController.getListGroupedByStatePaymentFile);
routes.get("/summary-list", checkPermission("monitoring-evaluation", "view_monitoring"), pfmsController.getSummaryList);
routes.get("/download-summary", checkPermission("monitoring-evaluation", "pfms_download_summary"), pfmsController.downloadSummaryCsv);
routes.post("/update-project", checkPermission("monitoring-evaluation", "pfms_link_project"), pfmsController.updateProjectId);
routes.post("/financial-details", checkPermission("monitoring-evaluation", "pfms_link_project"), pfmsController.saveFinancialDetails);
routes.post("/update-status", checkPermission("monitoring-evaluation", "pfms_link_project"), pfmsController.updateStatus);
routes.post("/update-financial-detail", checkPermission("monitoring-evaluation", "pfms_link_project"), pfmsController.updateFinancialDetailByRowId);

module.exports = routes;
