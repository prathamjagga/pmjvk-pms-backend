const publicGalleryService = require("../services/publicGalleryService");
const { resFound, resServerError } = require("../utils/response");

const getGallery = async (req, res) => {
  try {
    const images = await publicGalleryService.getPublicGallery();
    return resFound(res, images);
  } catch (error) {
    return resServerError(res, error);
  }
};

module.exports = { getGallery };
