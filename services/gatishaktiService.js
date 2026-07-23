"use strict";

const db = require("../models");
const { Op } = db.Sequelize;

const APP_NAME = "PMJVK-PMS";
const APP_VERSION = "1.0.0";

const getUnitDataByUnitCode = async (unitCode) => {
  const trimmedCode = String(unitCode || "").trim();
  if (!trimmedCode) return null;

  const unit = await db.projectUnitDetails.findOne({
    where: {
      unitCode: trimmedCode,
      isDeleted: 0,
    },
    attributes: ["Id", "unitCode", "titleOrProjectName", "lat", "lng", "projectId"],
    include: [
      {
        model: db.projects,
        as: "project",
        required: false,
        attributes: ["Id", "projectName", "stateId", "districtId", "blockId", "sectorId", "projectTypeId"],
        include: [
          { model: db.states, as: "state", attributes: ["name"], required: false },
          { model: db.districts, as: "district", attributes: ["name"], required: false },
          { model: db.blocks, as: "block", attributes: ["name"], required: false },
          { model: db.sectors, as: "sector", attributes: ["name"], required: false },
          { model: db.projectTypes, as: "projectType", attributes: ["name"], required: false },
        ],
      },
    ],
  });

  if (!unit) return null;

  const plainUnit = unit.get({ plain: true });
  const project = plainUnit.project || {};

  const photoAttachments = await db.attachments.findAll({
    where: {
      entityId: plainUnit.Id,
      entityType: { [Op.in]: ["PHOTO1", "PHOTO2"] },
    },
    attributes: ["Id", "entityType", "name", "createdAt"],
    order: [["createdAt", "DESC"]],
  });

  let photo1Name = null;
  let photo2Name = null;
  for (const row of photoAttachments) {
    const plain = row.get ? row.get({ plain: true }) : row;
    if (plain.entityType === "PHOTO1" && photo1Name == null) {
      photo1Name = plain.name ?? null;
    } else if (plain.entityType === "PHOTO2" && photo2Name == null) {
      photo2Name = plain.name ?? null;
    }
  }

  return {
    app_name: APP_NAME,
    app_version: APP_VERSION,
    project_id: plainUnit.unitCode,
    photo1_name: photo1Name,
    photo2_name: photo2Name,
    coords: {
      longitude: plainUnit.lng,
      latitude: plainUnit.lat,
    },
    "Project Name": plainUnit.titleOrProjectName ?? null,
    State: project.state?.name ?? null,
    District: project.district?.name ?? null,
    "Block/Town/Village": project.block?.name ?? null,
    Sector: project.sector?.name ?? null,
    "Project Type": project.projectType?.name ?? null,
  };
};

module.exports = {
  getUnitDataByUnitCode,
};
