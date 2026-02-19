const {
  resServerError,
  resFound,
  resReqError,
} = require("../utils/response");

// Generic file upload handler used by files route
const uploadFile = async (req, res) => {
  try {
    if (!req.file) {
      return resReqError(res, "No file uploaded");
    }

    const protocol = req.protocol;
    const host = req.get("host");

    const relativePath = req.file.path.split("uploads")[1];
    const url = `${protocol}://${host}/uploads${relativePath}`;

    return resFound(res, { path: url });
  } catch (error) {
    return resServerError(res, error);
  }
};

module.exports = { uploadFile };