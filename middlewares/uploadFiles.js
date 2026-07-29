const multer = require("multer");
const path = require("path");
const fs = require("fs");
const db = require("../models");
const { includes } = require("zod");
//const db2 = require("../db/index2"); 

function getMulterUpload() {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 20 * 1024 * 1024 }, // 20MB limit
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

function getDocumentUpload(fieldName = "document") {
  const storage = multer.diskStorage({
    destination: function (req, file, cb) {
      const year = new Date().getFullYear();
      const month = String(new Date().getMonth() + 1).padStart(2, "0");
      const dir = path.join(
        __dirname,
        "..",
        "uploads",
        "mother-sanction",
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
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  }).single(fieldName);
}

module.exports = { getMulterUpload, getProfileUpload, getGenericFileUpload, getDocumentUpload };
