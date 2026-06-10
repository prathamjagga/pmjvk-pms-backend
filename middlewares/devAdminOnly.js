const ALLOWED_ADMIN_ENVS = new Set([
  "staging",
  "dev",
  "development",
  "local",
  "qa",
]);

const isDevAdminEnabled = () =>
  ALLOWED_ADMIN_ENVS.has((process.env.NODE_ENV || "development").toLowerCase());

const devAdminOnly = (req, res, next) => {
  if (!isDevAdminEnabled()) {
    return res.status(404).send("Not found");
  }
  next();
};

module.exports = { devAdminOnly, isDevAdminEnabled };
