const masterController = require("../controllers/masterDataController");
const authMiddleware = require("../middlewares/authMiddleware");
const routes = require("express").Router();

// Logged-in UI sends a JWT; internal services send x-service-key.
// Either credential is enough.
routes.use(authMiddleware.authOrServiceKey);

routes.get("/getAllSectors", masterController.getAllSectors);
routes.get("/getAllProjectSchemes", masterController.getAllProjectSchemes);
routes.get("/getAllProjectTypes", masterController.getAllProjectTypes);
routes.get("/getAllProjectSubTypes", masterController.getAllProjectSubTypes);
routes.get("/getAllPromoterTypes", masterController.getAllPromoterTypes);
routes.get("/getAllTenderTypes", masterController.getAllTenderTypes);
routes.get("/getAllTenderStatuses", masterController.getAllTenderStatuses);
routes.get("/getAllAreaTypes", masterController.getAllAreaTypes);
routes.get("/getAllStates", masterController.getAllStates);
routes.get("/getAllValidStates", masterController.getAllValidStates);
routes.get("/states/:id/pmjvk-details", masterController.getStatePmjvkDetails);
routes.patch("/states/:id/pmjvk-details", masterController.updateStatePmjvkDetails);
routes.get("/getAllDistricts", masterController.getAllDistricts);
routes.get("/getAllBlocks", masterController.getAllBlocks);
routes.get("/program-locations", masterController.getProgramLocations);
routes.get("/program-locations/flat", masterController.getProgramLocationsFlat);
routes.get(
  "/program-locations/hierarchy",
  masterController.getProgramLocationHierarchy
);
routes.get("/getAllFinancialYears", masterController.getAllFinancialYears);
routes.get("/getAllOrganizationTypes", masterController.getAllOrganizationTypes);
routes.get("/getAllLineMinisteries", masterController.getAllLineMinisteries);
routes.get("/getAllLandAreaUnits", masterController.getAllLandAreaUnits);
routes.get("/getAllRoles", masterController.getAllRoles);
routes.get("/getAllCgos", masterController.getAllCgos);
routes.get("/getAllCGOs", masterController.getAllCgos);
routes.get("/getAllPqProjectTypes", masterController.getAllPqProjectTypes);
routes.get("/getAllMajorInitiativeTypes", masterController.getAllMajorInitiativeTypes);

module.exports = routes;
