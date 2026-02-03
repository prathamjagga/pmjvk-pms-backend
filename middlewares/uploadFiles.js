const multer = require("multer");
const path = require("path");
const fs = require("fs");
const db = require("../models");

function getMulterUpload() {
  const storage = multer.diskStorage({
    destination: async function (req, file, cb) {
      try {
        const { projectId } = req.body;
        console.log("projectId------", projectId);

        if (!projectId) {
          return cb(new Error("projectId is required"));
        }

        const project = await db.projects.findByPk(projectId);
        if (!project) {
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
          project.projectUniqueId,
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
  return multer({ storage }).fields([
    { name: "image", maxCount: 10 },
    { name: "audio", maxCount: 1 },
    { name: "video", maxCount: 1 },
  ]);
}

module.exports = getMulterUpload;
