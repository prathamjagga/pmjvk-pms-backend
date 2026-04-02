const userController = require("../controllers/userController");
const routes = require("express").Router();
const authMiddleware = require("../middlewares/authMiddleware");
const checkPermission = require("../middlewares/permissionMiddleware");
const { getProfileUpload } = require("../middlewares/uploadFiles");
const { validate } = require("../validations");
const {
  createUserSchema,
  updateUserSchema,
  changeUserActiveStatusSchema,
} = require("../validations/users");

// Global auth for user routes
routes.use(authMiddleware);

routes.post("/updateProfile", getProfileUpload(), userController.updateProfile);

routes.post(
  "/",
  checkPermission("user-management", "create_user"),
  validate(createUserSchema),
  userController.createUser
);

routes.put(
  "/:id",
  checkPermission("user-management", "edit_user"),
  validate(updateUserSchema),
  userController.updateUser
);

routes.post(
  "/changeActiveStatus",
  checkPermission("user-management", "activate_deactivate_user"),
  validate(changeUserActiveStatusSchema),
  userController.changeUserActiveStatus
);

routes.get(
  "/countsByRole",
  checkPermission("user-management", "view_users"),
  userController.getCountsByRole
);

routes.get(
  "/getAllUsers",
  checkPermission("user-management", "view_users"),
  userController.getAllUsers
);

// Must be after more specific GET routes
routes.get(
  "/:id",
  checkPermission("user-management", "view_users"),
  userController.getUserById
);

module.exports = routes;
