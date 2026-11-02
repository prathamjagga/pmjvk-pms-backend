const userController = require("../controllers/userController");
const routes = require("express").Router();
const authMiddleware = require("../middlewares/authMiddleware");
const checkPermission = require("../middlewares/permissionMiddleware");
const { decryptObjectMiddleware } = require("../middlewares/crypto");
const { getProfileUpload } = require("../middlewares/uploadFiles");
const { validate } = require("../validations");
const {
  changeUserActiveStatusSchema,
  validateUserCreateOrUpdate,
  createUserSchema,
  updateUserSchema
} = require("../validations/users");

routes.post(
  "/",
  authMiddleware,
  checkPermission.any([["user-management", "create_user"], ["officer-assignment", "create_user_officer_assignment"]]),
  validateUserCreateOrUpdate(createUserSchema),
  userController.createUser
);

// Must be BEFORE /:id so Express doesn't treat these as id params
routes.put("/changePassword", authMiddleware, userController.changePassword);

// First-time profile completion for migrated legacy users (no permission check — any
// authenticated legacy user whose firstName is still null may call this once)
routes.put("/completeProfile", authMiddleware, userController.completeProfile);

routes.put(
  "/:id",
  authMiddleware,
  checkPermission("user-management", "edit_user"),
  validateUserCreateOrUpdate(updateUserSchema),
  userController.updateUser
);

// Global auth for remaining user routes
routes.use(authMiddleware);

routes.post("/updateProfile", getProfileUpload(), userController.updateProfile);

routes.post(
  "/changeActiveStatus",
  checkPermission("user-management", "activate_deactivate_user"),
  validate(changeUserActiveStatusSchema),
  userController.changeUserActiveStatus
);

routes.delete(
  "/:id",
  checkPermission("user-management", "delete_user"),
  userController.softDeleteUser
);

routes.get(
  "/countsByRole",
  checkPermission("user-management", "view_users"),
  userController.getCountsByRole
);

routes.get(
  "/getAllUsers",
  checkPermission.any([["user-management", "view_users"], ["officer-assignment", "view_users_officer_assignment"]]),
  userController.getAllUsers
);

// Must be after more specific GET routes
routes.get(
  "/:id",
  checkPermission("user-management", "view_users"),
  userController.getUserById
);

module.exports = routes;
