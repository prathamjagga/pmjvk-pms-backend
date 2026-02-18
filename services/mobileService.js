const db = require("../models");
const { Op } = require("sequelize");

const getDashboardData = async (userId) => {
    // Total Assigned (All records of user)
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

    // Fetch user object
    const user = await db.users.findOne({
        where: { Id: userId },
        attributes: { exclude: ["password"] }, // optional security
    });

    return {
        user,
        totalAssigned,
        inProgress,
        notStarted,
        totalCompleted,
        geoTagged,
        nonGeoTagged,
    };
};

const getProjectsByStatus = async (userId, query, protocol, host) => {
    const { status, geoTagged, sectorId } = query;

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
        /* 
           Note: The original controller returned resReqError when status was missing.
           Throwing error here to be caught by controller.
        */
        if (!status) throw new Error("Status is required");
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

    const BASE_URL = `${protocol}://${host}`;

    // Transform data (moved from Controller)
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

    return {
        geoTagged:
            geoTagged === "true"
                ? true
                : geoTagged === "false"
                    ? false
                    : null,
        status: geoTagged ? "ALL" : status,
        sectorId: sectorId || null,
        projects,
    };
};

const getAllAssignedProjects = async (userId, query, protocol, host) => {
    const { geoTagged, status, sectorId } = query;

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

    const BASE_URL = `${protocol}://${host}`;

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

    return {
        geoTagged:
            geoTagged === "true"
                ? true
                : geoTagged === "false"
                    ? false
                    : null,

        status: status || null,
        sectorId: sectorId || null,
        projects: projects || [],
    };
};

const uploadMilestoneFiles = async (files, body) => {
    const { projectId, milestoneId, status } = body;

    if (!projectId || !milestoneId) throw new Error("projectId and milestoneId are required");
    if (!files || Object.keys(files).length === 0) throw new Error("No files uploaded");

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

    return savedAttachments;
}

module.exports = {
    getDashboardData,
    getProjectsByStatus,
    getAllAssignedProjects,
    uploadMilestoneFiles
};
