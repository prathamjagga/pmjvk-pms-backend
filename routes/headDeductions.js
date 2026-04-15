const router = require("express").Router();
const authMiddleware = require("../middlewares/authMiddleware");
const headDeductionController = require("../controllers/headDeductionController");

router.post("/", authMiddleware, headDeductionController.createHeadDeduction);
router.get("/", authMiddleware, headDeductionController.getAllHeadDeductions);
router.get("/:id", authMiddleware, headDeductionController.getHeadDeductionById);
router.put("/:id", authMiddleware, headDeductionController.updateHeadDeduction);
router.delete("/soft-delete", authMiddleware, headDeductionController.deleteHeadDeduction);

module.exports = router;
