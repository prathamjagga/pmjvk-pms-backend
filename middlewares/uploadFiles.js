const multer = require("multer");
const path = require("path");
const fs = require("fs");
const db = require("../models");
const { includes } = require("zod");
//const db2 = require("../db/index2"); 

function getMulterUpload() {
  const storage = multer.diskStorage({
    destination: async function (req, file, cb) {
      try {
        const { projectId } = req.body;
        console.log("projectId------", projectId);

        if (!projectId) {
          return cb(new Error("projectId is required"));
        }

        const projectUnitDetail = await db.projectUnitDetails.findOne({
          where:{
            Id:projectId
          },
          include:{
            model:db.projects,
            as:"project"
          }
        })
        if (!projectUnitDetail) {
          return cb(new Error("Project not found"));
        }

        let folder = "Others";
        if (file.fieldname === "image") folder = "Image";
        else if (file.fieldname === "audio") folder = "Audio";
        else if (file.fieldname === "video") folder = "Video";

        const dir = path.join(
          __dirname,
          "..",
          "uploads",
          projectUnitDetail.project.projectUniqueId,
          folder
        );

        fs.mkdirSync(dir, { recursive: true });

        cb(null, dir);
      } catch (err) {
        cb(err);
      }
    },

    filename: function (req, file, cb) {
      const uniqueName =
        Date.now() +
        "-" +
        Math.round(Math.random() * 1e9) +
        path.extname(file.originalname);

      cb(null, uniqueName);
    },
  });

  // 🔥 THIS LINE WAS WRONG EARLIER
  return multer({
    storage,
    limits: { fileSize: 20 * 1024 * 1024, } // 20MB limit
  }).fields([
    { name: "image", maxCount: 10 },
    { name: "audio", maxCount: 1 },
    { name: "video", maxCount: 1 },
  ]);
}
function getProfileUpload() {
  const storage = multer.diskStorage({
    destination: async function (req, file, cb) {
      try {
        const userId = req.user?.userId; 
        if (!userId) {
          return cb(new Error("User not authenticated"));
        }

        const user = await db.users.findByPk(userId);
        if (!user) {
          return cb(new Error("User not found"));
        }

        const year = new Date().getFullYear();

        const dir = path.join(
          __dirname,
          "..",
          "uploads",
          year.toString(),
          userId.toString(),
          "Profile"
        );

        fs.mkdirSync(dir, { recursive: true });

        cb(null, dir);
      } catch (err) {
        cb(err);
      }
    },

    filename: function (req, file, cb) {
      const ext = path.extname(file.originalname);
      const fileName = "profile-" + Date.now() + ext;
      cb(null, fileName);
    },
  });

  return multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 } // 5MB limit
  }).single("profilePic");
}

function getGenericFileUpload() {
  const storage = multer.diskStorage({
    destination: function (req, file, cb) {
      const year = new Date().getFullYear();
      const month = String(new Date().getMonth() + 1).padStart(2, "0");
      const dir = path.join(
        __dirname,
        "..",
        "uploads",
        "files",
        year.toString(),
        month
      );

      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },

    filename: function (req, file, cb) {
      const uniqueName =
        Date.now() +
        "-" +
        Math.round(Math.random() * 1e9) +
        path.extname(file.originalname);

      cb(null, uniqueName);
    },
  });

  return multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 } // 5MB limit
  }).single("file");
}

module.exports = {getMulterUpload,getProfileUpload,getGenericFileUpload};
