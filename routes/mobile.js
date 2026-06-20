const mobileController = require("../controllers/mobileController");
const routes = require("express").Router();
const authMiddleware = require("../middlewares/authMiddleware");
const {getMulterUpload} = require("../middlewares/uploadFiles");
const {
  resPaginationDoc,
  resFound,
  resServerError,
} = require("../utils/response");

routes.get("/dashboard",authMiddleware,mobileController.getDashboard);
routes.get("/getOfficerDetails",authMiddleware,mobileController.getFieldOfficerDetails);
routes.get("/getProjectByStatus",authMiddleware,mobileController.getProjectsByStatus);
routes.get("/getProjectNotVisited",authMiddleware,mobileController.projectsNotVisitedFor3Months);
routes.get("/getAllAssignedProjects",authMiddleware,mobileController.getAllAssignedProjects);
routes.get("/getAllAssignedProjects",authMiddleware,mobileController.getAllAssignedProjects);
routes.post("/uploadMilestoneFiles", getMulterUpload(), authMiddleware,mobileController.uploadMilestoneFiles);
routes.post("/updateLatLng", authMiddleware, mobileController.updateLatLng);

module.exports = routes;
