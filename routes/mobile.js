const mobileController = require("../controllers/mobileController");
const routes = require("express").Router();
const authMiddleware = require("../middlewares/authMiddleware");
const {getMulterUpload} = require("../middlewares/uploadFiles");
const {
  resPaginationDoc,
  resFound,
  resServerError,
} = require("../utils/response");

routes.post("/createPin", mobileController.createPin);
routes.post("/verifyPin", mobileController.verifyPin);
routes.post("/resetPin", authMiddleware, mobileController.resetPin);
routes.get("/dashboard",authMiddleware,mobileController.getDashboard);
routes.get("/stateDashboard",authMiddleware,mobileController.getStateDashboard);
routes.get("/getOfficerDetails",authMiddleware,mobileController.getFieldOfficerDetails);
routes.get("/exportAssignedProjects",mobileController.exportAssignedProjects);
routes.get("/getProjectByStatus",authMiddleware,mobileController.getProjectsByStatus);
routes.get("/getStateProjectByStatus",authMiddleware,mobileController.getStateProjectsByStatus);
routes.get("/getProjectNotVisited",authMiddleware,mobileController.projectsNotVisitedFor3Months);
// routes.get("/getAllAssignedProjects",authMiddleware,mobileController.getAllAssignedProjects);
// routes.get("/getAllAssignedProjects",authMiddleware,mobileController.getAllAssignedProjects);
routes.post("/uploadMilestoneFiles", getMulterUpload(), authMiddleware,mobileController.uploadMilestoneFiles);
routes.post("/updateLatLng", authMiddleware, mobileController.updateLatLng);
routes.post("/updateFunctionality", getMulterUpload(),authMiddleware, mobileController.updateFunctionality);
routes.post("/questionnaire/:unitId", authMiddleware, mobileController.saveUnitQuestionnaire);
routes.get("/questionnaire/:unitId/export", authMiddleware, mobileController.exportUnitQuestionnaire);
routes.get("/questionnaire/:unitId", authMiddleware, mobileController.getUnitQuestionnaire);
routes.post("/uploadMilestoneFiles1", getMulterUpload(), authMiddleware,mobileController.uploadMilestoneFiles1);

module.exports = routes;
