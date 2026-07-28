"use strict";

const routes = require("express").Router();
const authMiddleware = require("../middlewares/authMiddleware");
const { getDocumentUpload } = require("../middlewares/uploadFiles");
const financeAdminController = require("../controllers/financeAdminController");

const documentUpload = getDocumentUpload("document");

// Mother Sanction
routes.post(
  "/finance-admin/motherSanction",
  authMiddleware,
  documentUpload,
  financeAdminController.createMotherSanction
);
routes.patch(
  "/finance-admin/motherSanction/:id",
  authMiddleware,
  documentUpload,
  financeAdminController.updateMotherSanction
);
routes.get(
  "/finance-admin/motherSanction/list",
  authMiddleware,
  financeAdminController.listMotherSanctions
);
routes.get(
  "/motherSanction/list",
  authMiddleware,
  financeAdminController.listMotherSanctions
);

// CFI Returns
routes.post(
  "/finance-admin/cfiReturns",
  authMiddleware,
  documentUpload,
  financeAdminController.createCfiReturn
);
routes.patch(
  "/finance-admin/cfiReturns/:id",
  authMiddleware,
  documentUpload,
  financeAdminController.updateCfiReturn
);
routes.get(
  "/finance-admin/cfiReturns/list",
  authMiddleware,
  financeAdminController.listCfiReturns
);
routes.get(
  "/cfiReturns/list",
  authMiddleware,
  financeAdminController.listCfiReturns
);

// CGO Central Release
routes.post(
  "/finance-admin/cgoCentralRelease",
  authMiddleware,
  documentUpload,
  financeAdminController.createCgoCentralRelease
);
routes.patch(
  "/finance-admin/cgoCentralRelease/:id",
  authMiddleware,
  documentUpload,
  financeAdminController.updateCgoCentralRelease
);
routes.get(
  "/finance-admin/cgoCentralRelease/list",
  authMiddleware,
  financeAdminController.listCgoCentralReleases
);
routes.get(
  "/cgoCentralRelease/list",
  authMiddleware,
  financeAdminController.listCgoCentralReleases
);

// Interest Remit
routes.post(
  "/finance-admin/interestRemit",
  authMiddleware,
  documentUpload,
  financeAdminController.createInterestRemit
);
routes.patch(
  "/finance-admin/interestRemit/:id",
  authMiddleware,
  documentUpload,
  financeAdminController.updateInterestRemit
);
routes.get(
  "/finance-admin/interestRemit/list",
  authMiddleware,
  financeAdminController.listInterestRemits
);
routes.get(
  "/interestRemit/list",
  authMiddleware,
  financeAdminController.listInterestRemits
);

module.exports = routes;
