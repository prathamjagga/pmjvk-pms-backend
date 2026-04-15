const router = require("express").Router();
const authMiddleware = require("../middlewares/authMiddleware");
const contractorController = require("../controllers/contractorController");

router.post("/", authMiddleware, contractorController.createContractor);
router.get("/", authMiddleware, contractorController.getAllContractors);
router.get("/:id", authMiddleware, contractorController.getContractorById);
router.put("/:id", authMiddleware, contractorController.updateContractor);
router.delete("/soft-delete", authMiddleware, contractorController.deleteContractor);

module.exports = router;
