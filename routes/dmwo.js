"use strict";

const routes = require("express").Router();
const authMiddleware = require("../middlewares/authMiddleware");
const dmwoController = require("../controllers/dmwoController");
const assetVerificationController = require("../controllers/dmwoAssetVerificationController");
const assetVerificationService = require("../services/dmwoAssetVerificationService");
const {
  getDmwoAssetVerificationUpload,
} = require("../middlewares/uploadFiles");
const { errorResponse } = require("../utils/cpoCnoResponse");

const requireEligibleAssetUnit = async (req, res, next) => {
  try {
    await assetVerificationService.assertAssetVerificationEligible(
      req.query.unitId || req.body?.assetId
    );
    return next();
  } catch (error) {
    return errorResponse(res, error);
  }
};

routes.get("/response", authMiddleware, dmwoController.getResponse);

// Partial save. POST rather than PATCH because the deployment environment
// blocks PATCH. Creates the row for unitId when one does not exist yet.
routes.post("/response", authMiddleware, dmwoController.saveResponse);

routes.get(
  "/asset-verification",
  authMiddleware,
  assetVerificationController.getVerification
);
routes.get(
  "/asset-verification/questions",
  authMiddleware,
  assetVerificationController.getQuestions
);
routes.post(
  "/asset-verification/draft",
  authMiddleware,
  requireEligibleAssetUnit,
  getDmwoAssetVerificationUpload(),
  assetVerificationController.saveAnswer
);
routes.get(
  "/asset-verification/preview",
  authMiddleware,
  assetVerificationController.getPreview
);
routes.post(
  "/asset-verification/submit",
  authMiddleware,
  assetVerificationController.submitVerification
);

module.exports = routes;
