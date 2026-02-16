const db = require("../models");
const { Op } = require("sequelize");
const {
  resServerError,
  resDocCreated,
  resDocUpdated,
  resFound,
  resNotFound,
  resErrorOccured,
  resReqError,
} = require("../utils/response");

const getDashboard = async (req, res) => {
  try {
    const userId = req?.user?.userId;
    if (!userId) return resReqError(res, "User not authenticated");

    const BASE_URL = `${req.protocol}://${req.get("host")}`;

    const totalAssigned = await db.userProjects.count({
      where: { userId },
    });

    const inProgress = await db.userProjects.count({
      where: { userId, status: "In Progress" },
    });

    const notStarted = await db.userProjects.count({
      where: { userId, status: "Assigned" },
    });

    const totalCompleted = await db.userProjects.count({
      where: { userId, status: "Completed" },
    });

    const geoTagged = await db.userProjects.count({
      where: { userId },
      include: [
        {
          model: db.projects,
          required: true,
          where: {
            lat: { [Op.ne]: null },
            lng: { [Op.ne]: null },
          },
        },
      ],
    });

    const nonGeoTagged = await db.userProjects.count({
      where: { userId },
      include: [
        {
          model: db.projects,
          required: true,
          where: {
            [Op.or]: [{ lat: null }, { lng: null }],
          },
        },
      ],
    });

   const user = await db.users.findOne({
      where: { Id: userId },
      attributes: { exclude: ["password"] },
    });

if (user && user.profilePath) {
  const BASE_URL = `${req.protocol}://${req.get("host")}`;

  // Extract only path after "uploads"
  const uploadIndex = user.profilePath.indexOf("uploads");

  if (uploadIndex !== -1) {
    const relativePath = user.profilePath.substring(uploadIndex);
    user.profilePath = `${BASE_URL}/${relativePath.replace(/\\/g, "/")}`;
  }
}


    return resFound(res, {
      user,
      totalAssigned,
      inProgress,
      notStarted,
      totalCompleted,
      geoTagged,
      nonGeoTagged,
    });

  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};



const getProjectsByStatus = async (req, res) => {
  try {
    const userId = req?.user?.userId;
    const { status, geoTagged, sectorId } = req.query;

    if (!userId) return resReqError(res, "User not authenticated");

    let userProjectWhere = { userId };
    let projectWhere = {};

    // -----------------------------
    // GeoTagged Filter
    // -----------------------------
    if (geoTagged === "true") {
      projectWhere.lat = { [Op.ne]: null };
      projectWhere.lng = { [Op.ne]: null };
    } else if (geoTagged === "false") {
      projectWhere[Op.or] = [{ lat: null }, { lng: null }];
    } else {
      if (!status) return resReqError(res, "Status is required");
      userProjectWhere.status = status;
    }

    // -----------------------------
    // Sector Filter (NEW)
    // -----------------------------
    if (sectorId) {
      projectWhere.sectorId = sectorId;
    }

    const projects = await db.userProjects.findAll({
      where: userProjectWhere,
      include: [
        {
          model: db.projects,
          required: true,
          where: projectWhere,
          include: {
            model: db.projectMilestones,
            as: "projectMilestones",
            include: {
              model: db.milestoneAttachments,
              as: "attachments",
            },
          },
        },
      ],
      order: [["createdAt", "DESC"]],
    });

    const BASE_URL = `${req.protocol}://${req.get("host")}`;

    projects.forEach((userProject) => {
      userProject.project.projectMilestones.forEach((milestone) => {
        const imageAtt = [];
        let audioAtt = null;
        let videoAtt = null;

        milestone.attachments.forEach((att) => {
          const relativePath = att.filePath.split("uploads")[1];
          const publicUrl = `${BASE_URL}/uploads${relativePath}`;

          if (att.type === "image") imageAtt.push(publicUrl);
          if (att.type === "audio" && !audioAtt) audioAtt = publicUrl;
          if (att.type === "video" && !videoAtt) videoAtt = publicUrl;
        });

        milestone.dataValues.imageAtt = imageAtt;
        milestone.dataValues.audioAtt = audioAtt;
        milestone.dataValues.videoAtt = videoAtt;

        delete milestone.dataValues.attachments;
      });
    });

    return resFound(res, {
      geoTagged:
        geoTagged === "true"
          ? true
          : geoTagged === "false"
          ? false
          : null,
      status: geoTagged ? "ALL" : status,
      sectorId: sectorId || null, // optional to return in response
      projects,
    });

  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};



const getAllAssignedProjects = async (req, res) => {
  try {
    const userId = req?.user?.userId;
    const { geoTagged, status, sectorId } = req.query; // optional (if passed)

    if (!userId) return resReqError(res, "User not authenticated");

    const projects = await db.userProjects.findAll({
      where: {
        userId,
        status: {
          [Op.ne]: "Completed",
        },
      },
      include: [
        {
          model: db.projects,
          required: true,
          include: [
            {
              model: db.projectMilestones,
              as: "projectMilestones",
              include: {
                model: db.milestoneAttachments,
                as: "attachments",
              },
            },
          ],
        },
      ],
      order: [["createdAt", "DESC"]],
    });

    const BASE_URL = `${req.protocol}://${req.get("host")}`;

    projects.forEach((userProject) => {
      userProject.project.projectMilestones.forEach((milestone) => {
        const imageAtt = [];
        let audioAtt = null;
        let videoAtt = null;

        if (milestone.attachments?.length) {
          milestone.attachments.forEach((att) => {
            if (!att.filePath) return;

            const relativePath = att.filePath.split("uploads")[1];
            const publicUrl = `${BASE_URL}/uploads${relativePath}`;

            if (att.type === "image") imageAtt.push(publicUrl);
            if (att.type === "audio" && !audioAtt) audioAtt = publicUrl;
            if (att.type === "video" && !videoAtt) videoAtt = publicUrl;
          });
        }

        milestone.dataValues.imageAtt = imageAtt;
        milestone.dataValues.audioAtt = audioAtt;
        milestone.dataValues.videoAtt = videoAtt;

        delete milestone.dataValues.attachments;
      });
    });

    return resFound(res, {
      geoTagged:
        geoTagged === "true"
          ? true
          : geoTagged === "false"
          ? false
          : null,

      status: status || null,
      sectorId: sectorId || null,
      projects: projects || [],
    });

  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};



const uploadMilestoneFiles = async (req, res) => {
  try {
    const files = req.files;
    console.log("files------------",files)
    const { projectId, milestoneId, status,lat,lng } = req.body;

    if (!projectId || !milestoneId) return res.status(400).json({ message: "projectId and milestoneId are required" });
    if (!files || Object.keys(files).length === 0) return res.status(400).json({ message: "No files uploaded" });

    const attachments = [];

    // Images (multiple)
    if (files.image) {
      files.image.forEach((file) => {
        attachments.push({
          projectId,
          milestoneId,
          status: status || null,
          type: "image",
          filePath: file.path,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      });
    }

    // Audio (single)
    if (files.audio && files.audio[0]) {
      attachments.push({
        projectId,
        milestoneId,
        status: status || null,
        type: "audio",
        filePath: files.audio[0].path,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }

    // Video (single)
    if (files.video && files.video[0]) {
      attachments.push({
        projectId,
        milestoneId,
        status: status || null,
        type: "video",
        filePath: files.video[0].path,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
    
    let savedAttachments = [];

if (attachments.length > 0) {
  savedAttachments = await db.milestoneAttachments.bulkCreate(attachments, {
    returning: true, 
  });
}

if(lat && lng){
  let project = await db.projects.findOne({
    where:{
      Id:projectId
    }
  })
  await project.update({
lat:lat,
lng:lng
  })
}
return resDocCreated(res, {
  message: "Files uploaded successfully",
  totalFiles: savedAttachments.length,
  data: savedAttachments
});
  } catch (error) {
    console.error(error);
    return resServerError(res,"Server Error")
  }
};



module.exports = { getDashboard,getProjectsByStatus,getAllAssignedProjects,uploadMilestoneFiles };
