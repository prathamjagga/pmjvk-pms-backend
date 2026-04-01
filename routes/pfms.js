const pfmsController = require("../controllers/pfmsController");
const routes = require("express").Router();
const multer = require("multer");
const authMiddleware = require("../middlewares/authMiddleware");

// Set up simple file upload with multer locally
const upload = multer({ dest: "uploads/" });

routes.post("/upload", authMiddleware, upload.single("file"), pfmsController.uploadCsv);
routes.post("/upload-summary", authMiddleware, upload.single("file"), pfmsController.uploadSummaryCsv);
routes.get("/list", authMiddleware, pfmsController.getList);
routes.get("/list-grouped-by-state-payment-file", authMiddleware, pfmsController.getListGroupedByStatePaymentFile);
routes.get("/summary-list", authMiddleware, pfmsController.getSummaryList);
routes.get("/download-summary", authMiddleware, pfmsController.downloadSummaryCsv);

module.exports = routes;
