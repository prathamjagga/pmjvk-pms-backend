"use strict";

const routes = require("express").Router();
const authMiddleware = require("../middlewares/authMiddleware");
const checkPermission = require("../middlewares/permissionMiddleware");
const nirdprController = require("../controllers/nirdprController");

routes.get(
  "/units",
  authMiddleware,
  checkPermission("inspections", "view_nirdpr_page"),
  nirdprController.listUnits
);

routes.get(
  "/units/assigned",
  authMiddleware,
  checkPermission("inspections", "view_nirdpr_page"),
  nirdprController.listAssignedUnits
);

routes.get(
  "/assignees",
  authMiddleware,
  checkPermission("inspections", "view_nirdpr_page"),
  nirdprController.listAssignees
);

routes.get(
  "/assignments",
  authMiddleware,
  checkPermission("inspections", "view_nirdpr_page"),
  nirdprController.listAssignments
);

routes.put(
  "/assignments",
  authMiddleware,
  checkPermission("inspections", "view_nirdpr_page"),
  nirdprController.saveAssignments
);

routes.delete(
  "/assignments",
  authMiddleware,
  checkPermission("inspections", "view_nirdpr_page"),
  nirdprController.removeAssignments
);

routes.get(
  "/units/:Id",
  authMiddleware,
  checkPermission("inspections", "view_nirdpr_page"),
  nirdprController.getUnit
);

routes.get(
  "/response",
  authMiddleware,
  checkPermission("inspections", "view_nirdpr_page"),
  nirdprController.getResponse
);

routes.put(
  "/response",
  authMiddleware,
  checkPermission("inspections", "view_nirdpr_page"),
  nirdprController.updateResponse
);

module.exports = routes;
