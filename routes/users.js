const userController = require("../controllers/userController");
const routes = require("express").Router();
const authMiddleware = require("../middlewares/authMiddleware");
const { getProfileUpload } = require("../middlewares/uploadFiles");
const { validate } = require("../validations");
const {
  createUserSchema,
  updateUserSchema,
  changeUserActiveStatusSchema,
} = require("../validations/users");

routes.post("/updateProfile", authMiddleware, getProfileUpload(), userController.updateProfile);

routes.post(
  "/",
  authMiddleware,
  validate(createUserSchema),
  userController.createUser
);

routes.put(
  "/:id",
  authMiddleware,
  validate(updateUserSchema),
  userController.updateUser
);

routes.post(
  "/changeActiveStatus",
  authMiddleware,
  validate(changeUserActiveStatusSchema),
  userController.changeUserActiveStatus
);

routes.get(
  "/countsByRole",
  authMiddleware,
  userController.getCountsByRole
);

routes.get(
  "/getAllUsers",
  authMiddleware,
  userController.getAllUsers
);

// Must be after more specific GET routes
routes.get(
  "/:id",
  authMiddleware,
  userController.getUserById
);

module.exports = routes;
