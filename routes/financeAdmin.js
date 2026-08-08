"use strict";

const routes = require("express").Router();
const authMiddleware = require("../middlewares/authMiddleware");
const checkPermission = require("../middlewares/permissionMiddleware");
const { getDocumentUpload } = require("../middlewares/uploadFiles");
const financeAdminController = require("../controllers/financeAdminController");

const documentUpload = getDocumentUpload("document");

const FA = "financial_admin";
const FAS = "financial_admin_state";

// Mother Sanction — create auto-generates Word doc from template (no file upload)
routes.post(
  "/finance-admin/motherSanction",
  authMiddleware,
  checkPermission(FA, "add_mother_sanction"),
  financeAdminController.createMotherSanction
);
routes.patch(
  "/finance-admin/motherSanction/:id",
  authMiddleware,
  checkPermission(FA, "update_mother_sanction"),
  documentUpload,
  financeAdminController.updateMotherSanction
);
routes.get(
  "/finance-admin/motherSanction/list",
  authMiddleware,
  checkPermission(FA, "listing:state"),
  financeAdminController.listMotherSanctions
);
routes.get(
  "/motherSanction/list",
  authMiddleware,
  checkPermission(FA, "listing:state"),
  financeAdminController.listMotherSanctions
);
routes.get(
  "/finance-admin/motherSanction/list-all",
  authMiddleware,
  checkPermission(FA, "listing:all"),
  financeAdminController.listAllMotherSanctions
);
routes.get(
  "/motherSanction/list-all",
  authMiddleware,
  checkPermission(FA, "listing:all"),
  financeAdminController.listAllMotherSanctions
);

// CFI Returns
routes.post(
  "/finance-admin/cfiReturns",
  authMiddleware,
  checkPermission(FA, "add_cfi_returns"),
  documentUpload,
  financeAdminController.createCfiReturn
);
routes.patch(
  "/finance-admin/cfiReturns/:id",
  authMiddleware,
  checkPermission(FA, "update_cfi_returns"),
  documentUpload,
  financeAdminController.updateCfiReturn
);
routes.get(
  "/finance-admin/cfiReturns/list",
  authMiddleware,
  checkPermission(FA, "listing:state"),
  financeAdminController.listCfiReturns
);
routes.get(
  "/cfiReturns/list",
  authMiddleware,
  checkPermission(FA, "listing:state"),
  financeAdminController.listCfiReturns
);
routes.get(
  "/finance-admin/cfiReturns/list-all",
  authMiddleware,
  checkPermission(FA, "listing:all"),
  financeAdminController.listAllCfiReturns
);
routes.get(
  "/cfiReturns/list-all",
  authMiddleware,
  checkPermission(FA, "listing:all"),
  financeAdminController.listAllCfiReturns
);

// CGO Central Release
routes.post(
  "/finance-admin/cgoCentralRelease",
  authMiddleware,
  checkPermission(FA, "add_cgo_central_release"),
  documentUpload,
  financeAdminController.createCgoCentralRelease
);
routes.patch(
  "/finance-admin/cgoCentralRelease/:id",
  authMiddleware,
  checkPermission(FA, "update_cgo_central_release"),
  documentUpload,
  financeAdminController.updateCgoCentralRelease
);
routes.get(
  "/finance-admin/cgoCentralRelease/list",
  authMiddleware,
  checkPermission(FA, "listing:state"),
  financeAdminController.listCgoCentralReleases
);
routes.get(
  "/cgoCentralRelease/list",
  authMiddleware,
  checkPermission(FA, "listing:state"),
  financeAdminController.listCgoCentralReleases
);
routes.get(
  "/finance-admin/cgoCentralRelease/list-all",
  authMiddleware,
  checkPermission(FA, "listing:all"),
  financeAdminController.listAllCgoCentralReleases
);
routes.get(
  "/cgoCentralRelease/list-all",
  authMiddleware,
  checkPermission(FA, "listing:all"),
  financeAdminController.listAllCgoCentralReleases
);

// Interest Remit
routes.post(
  "/finance-admin/interestRemit",
  authMiddleware,
  checkPermission(FA, "add_interest_remit"),
  documentUpload,
  financeAdminController.createInterestRemit
);
routes.patch(
  "/finance-admin/interestRemit/:id",
  authMiddleware,
  checkPermission(FA, "update_interest_remit"),
  documentUpload,
  financeAdminController.updateInterestRemit
);
routes.post(
  "/finance-admin/interestRemit/:id/action",
  authMiddleware,
  checkPermission(FA, "update_interest_remit"),
  financeAdminController.actionInterestRemit
);
routes.get(
  "/finance-admin/interestRemit/list",
  authMiddleware,
  checkPermission(FA, "listing:state"),
  financeAdminController.listInterestRemits
);
routes.get(
  "/interestRemit/list",
  authMiddleware,
  checkPermission(FA, "listing:state"),
  financeAdminController.listInterestRemits
);
routes.get(
  "/finance-admin/interestRemit/list-all",
  authMiddleware,
  checkPermission(FA, "listing:all"),
  financeAdminController.listAllInterestRemits
);
routes.get(
  "/interestRemit/list-all",
  authMiddleware,
  checkPermission(FA, "listing:all"),
  financeAdminController.listAllInterestRemits
);

// Interest Deposit To CFI
routes.post(
  "/finance-admin/interestDepositToCfi",
  authMiddleware,
  checkPermission(FAS, "add_cfi_interest_deposit"),
  documentUpload,
  financeAdminController.createInterestDepositToCfi
);
routes.patch(
  "/finance-admin/interestDepositToCfi/:id",
  authMiddleware,
  checkPermission(FAS, "update_cfi_interest_deposit"),
  documentUpload,
  financeAdminController.updateInterestDepositToCfi
);
routes.get(
  "/finance-admin/interestDepositToCfi/list",
  authMiddleware,
  checkPermission(FAS, "view_cfi_interest_deposit_state_scoped"),
  financeAdminController.listInterestDepositToCfi
);
routes.get(
  "/interestDepositToCfi/list",
  authMiddleware,
  checkPermission(FAS, "view_cfi_interest_deposit_state_scoped"),
  financeAdminController.listInterestDepositToCfi
);
routes.get(
  "/finance-admin/interestDepositToCfi/list-all",
  authMiddleware,
  checkPermission(FAS, "view_cfi_interest_deposit_for_all_states"),
  financeAdminController.listAllInterestDepositToCfi
);
routes.get(
  "/interestDepositToCfi/list-all",
  authMiddleware,
  checkPermission(FAS, "view_cfi_interest_deposit_for_all_states"),
  financeAdminController.listAllInterestDepositToCfi
);

// State Release
routes.post(
  "/finance-admin/stateRelease",
  authMiddleware,
  checkPermission(FAS, "add_state_release"),
  documentUpload,
  financeAdminController.createStateRelease
);
routes.patch(
  "/finance-admin/stateRelease/:id",
  authMiddleware,
  checkPermission(FAS, "update_state_release"),
  documentUpload,
  financeAdminController.updateStateRelease
);
routes.get(
  "/finance-admin/stateRelease/list",
  authMiddleware,
  checkPermission(FAS, "view_state_release_state_scoped"),
  financeAdminController.listStateReleases
);
routes.get(
  "/stateRelease/list",
  authMiddleware,
  checkPermission(FAS, "view_state_release_state_scoped"),
  financeAdminController.listStateReleases
);
routes.get(
  "/finance-admin/stateRelease/list-all",
  authMiddleware,
  checkPermission(FAS, "view_state_release_for_all_states"),
  financeAdminController.listAllStateReleases
);
routes.get(
  "/stateRelease/list-all",
  authMiddleware,
  checkPermission(FAS, "view_state_release_for_all_states"),
  financeAdminController.listAllStateReleases
);

module.exports = routes;
