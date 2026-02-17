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
    const { status, geoTagged, sectorId, projectUniqueId, year } = req.query;

    if (!userId) return resReqError(res, "User not authenticated");

    const BASE_URL = `${req.protocol}://${req.get("host")}`;

    const userProjectWhere = { userId };
    const projectWhere = {};

    // -----------------------------
    // Status Filter
    // -----------------------------
    if (status && status.toLowerCase() !== "all") {
      userProjectWhere.status = status;
    }

    // -----------------------------
    // GeoTagged Filter
    // -----------------------------
    if (geoTagged === "true") {
      projectWhere.lat = { [Op.ne]: null };
      projectWhere.lng = { [Op.ne]: null };
    } else if (geoTagged === "false") {
      projectWhere[Op.or] = [{ lat: null }, { lng: null }];
    }

    // -----------------------------
    // Sector Filter (ONLY FILTER, NOT INCLUDE)
    // -----------------------------
    if (sectorId) {
      projectWhere.sectorId = sectorId;
    }

    // -----------------------------
    // Project Unique ID Filter
    // -----------------------------
    if (projectUniqueId) {
      projectWhere.projectUniqueId = projectUniqueId;
    }

    // -----------------------------
    // Year Filter (Direct Column)
    // -----------------------------
    if (year) {
      projectWhere.year = year;
    }

    const projects = await db.userProjects.findAll({
      where: userProjectWhere,
      include: [
        {
          model: db.projects,
          required: true,
          where: projectWhere,
          include: [
            {
              model: db.projectMilestones,
              as: "projectMilestones",
              include: [
                {
                  model: db.milestoneAttachments,
                  as: "attachments",
                },
              ],
            },
          ],
        },
      ],
      order: [["createdAt", "DESC"]],
    });

    // -----------------------------
    // Optimize Attachment Mapping
    // -----------------------------
    projects.forEach((userProject) => {
      const project = userProject.project;
      if (!project?.projectMilestones?.length) return;

      project.projectMilestones.forEach((milestone) => {
        const imageAtt = [];
        let audioAtt = null;
        let videoAtt = null;

        milestone.attachments?.forEach((att) => {
          if (!att?.filePath) return;

          const uploadIndex = att.filePath.indexOf("uploads");
          if (uploadIndex === -1) return;

          const publicUrl = `${BASE_URL}/${att.filePath
            .substring(uploadIndex)
            .replace(/\\/g, "/")}`;

          if (att.type === "image") imageAtt.push(publicUrl);
          if (att.type === "audio" && !audioAtt) audioAtt = publicUrl;
          if (att.type === "video" && !videoAtt) videoAtt = publicUrl;
        });

        milestone.setDataValue("imageAtt", imageAtt);
        milestone.setDataValue("audioAtt", audioAtt);
        milestone.setDataValue("videoAtt", videoAtt);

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
      status: status || "All",
      sectorId: sectorId || null,
      projectUniqueId: projectUniqueId || null,
      year: year || null,
      projects,
    });

  } catch (error) {
    console.error("Error in getProjectsByStatus:", error);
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
    const { projectId, milestoneId, projectStatus, lat, lng, progress } = req.body;

    if (!projectId || !milestoneId)
      return resNotFound(res, { message: "projectId and milestoneId are required" });

    if (!files || Object.keys(files).length === 0)
      return resNotFound(res, { message: "No files uploaded" });

    const attachments = [];

    // -----------------------------
    // Prepare Attachments
    // -----------------------------
    if (files.image) {
      files.image.forEach((file) => {
        attachments.push({
          projectId,
          milestoneId,
          status: projectStatus || null,
          type: "image",
          filePath: file.path,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      });
    }

    if (files.audio?.[0]) {
      attachments.push({
        projectId,
        milestoneId,
        status: projectStatus || null,
        type: "audio",
        filePath: files.audio[0].path,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }

    if (files.video?.[0]) {
      attachments.push({
        projectId,
        milestoneId,
        status: projectStatus || null,
        type: "video",
        filePath: files.video[0].path,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }

    // -----------------------------
    // Save Attachments
    // -----------------------------
    let savedAttachments = [];

    if (attachments.length > 0) {
      savedAttachments = await db.milestoneAttachments.bulkCreate(attachments, {
        returning: true,
      });
    }

    // -----------------------------
    // Update Project (status, lat, lng)
    // -----------------------------
    const projectUpdateData = {};

    if (lat) projectUpdateData.lat = lat;
    if (lng) projectUpdateData.lng = lng;
    if (projectStatus) projectUpdateData.status = projectStatus;

    if (Object.keys(projectUpdateData).length > 0) {
      await db.projects.update(projectUpdateData, {
        where: { Id: projectId },
      });
    }

    // -----------------------------
    // Update Milestone Progress
    // -----------------------------
    if (progress !== undefined) {
      await db.projectMilestones.update(
        { progress },
        { where: { Id: milestoneId, projectId } }
      );
    }

    // -----------------------------
    // Increment Project Visit Count
    // -----------------------------
    await db.projects.increment("visitCount", {
      by: 1,
      where: { Id: projectId },
    });

    return resDocCreated(res, {
      message: "Files uploaded successfully",
      totalFiles: savedAttachments.length,
      data: savedAttachments,
    });

  } catch (error) {
    console.error(error);
    return resServerError(res, "Server Error");
  }
};






module.exports = { getDashboard,getProjectsByStatus,getAllAssignedProjects,uploadMilestoneFiles };
