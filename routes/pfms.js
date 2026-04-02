const pfmsController = require("../controllers/pfmsController");
const routes = require("express").Router();
const multer = require("multer");
const authMiddleware = require("../middlewares/authMiddleware");
const checkPermission = require("../middlewares/permissionMiddleware");

// Set up simple file upload with multer locally
const upload = multer({ dest: "uploads/" });

routes.use(authMiddleware);

routes.post("/upload", checkPermission("monitoring-evaluation", "submit_evaluation"), upload.single("file"), pfmsController.uploadCsv);
routes.post("/upload-summary", checkPermission("monitoring-evaluation", "submit_evaluation"), upload.single("file"), pfmsController.uploadSummaryCsv);
routes.get("/list", checkPermission("monitoring-evaluation", "view_monitoring"), pfmsController.getList);
routes.get("/list-grouped-by-state-payment-file", checkPermission("monitoring-evaluation", "view_monitoring"), pfmsController.getListGroupedByStatePaymentFile);
routes.get("/summary-list", checkPermission("monitoring-evaluation", "view_monitoring"), pfmsController.getSummaryList);
routes.get("/download-summary", checkPermission("monitoring-evaluation", "view_monitoring"), pfmsController.downloadSummaryCsv);
routes.post("/update-project", checkPermission("monitoring-evaluation", "submit_evaluation"), pfmsController.updateProjectId);

module.exports = routes;
