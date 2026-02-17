const db = require("../models");
const {
  resServerError,
  resFound,
  resReqError,
} = require("../utils/response");


const updateProfile = async (req, res) => {
  try {
    const userId = req.user?.userId;

    if (!userId) return resReqError(res, "User not authenticated");

    const user = await db.users.findByPk(userId);
    if (!user) return resReqError(res, "User not found");
console.log("user----",user)
    let profilePic = user.profilePath;
console.log("file----",req.file)
    if (req.file) {
      profilePic = req.file.path;
    }

    await user.update({
      profilePath: profilePic,
    });

    return resFound(res,"Profile updated successfully");
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

module.exports = {
  updateProfile,
};
