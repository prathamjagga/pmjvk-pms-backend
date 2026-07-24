"use strict";

const db = require("../models");
const { Op } = db.Sequelize;

const APP_NAME = "PMJVK-PMS";
const APP_VERSION = "1.0.0";
const DEFAULT_PAGE = 1;
const DEFAULT_SIZE = 10;
const MAX_SIZE = 100;

const UNIT_LIST_WHERE = {
  isDeleted: 0,
};

const PROJECT_INCLUDE = {
  model: db.projects,
  as: "project",
  required: false,
  attributes: [
    "Id",
    "projectName",
    "stateId",
    "districtId",
    "blockId",
    "sectorId",
    "projectTypeId",
  ],
  include: [
    { model: db.states, as: "state", attributes: ["name"], required: false },
    { model: db.districts, as: "district", attributes: ["name"], required: false },
    { model: db.blocks, as: "block", attributes: ["name"], required: false },
    { model: db.sectors, as: "sector", attributes: ["name"], required: false },
    {
      model: db.projectTypes,
      as: "projectType",
      attributes: ["name"],
      required: false,
    },
  ],
};

const PHOTO_ATTACHMENTS_INCLUDE = {
  model: db.attachments,
  as: "attachments",
  required: false,
  where: {
    entityType: {
      [Op.in]: ["PHOTO1", "PHOTO2", "image", "PROJECT_UNIT_IMAGE"],
    },
  },
  attributes: ["Id", "entityType", "name", "lat", "lng", "createdAt"],
};

const hasAttachmentCoords = (attachment) =>
  attachment?.lat != null &&
  attachment.lat !== "" &&
  attachment?.lng != null &&
  attachment.lng !== "";

const buildPhotoLoc = (attachment) => {
  if (!hasAttachmentCoords(attachment)) return null;
  return JSON.stringify({
    mocked: false,
    coords: {
      longitude: attachment.lng,
      latitude: attachment.lat,
    },
  });
};

const pickPhotos = (attachments = []) => {
  const sorted = [...attachments].sort((a, b) => {
    const aHasCoords = hasAttachmentCoords(a) ? 1 : 0;
    const bHasCoords = hasAttachmentCoords(b) ? 1 : 0;
    if (bHasCoords !== aHasCoords) return bHasCoords - aHasCoords;

    const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return bTime - aTime;
  });

  const photo1 = sorted[0] || null;
  const photo2 = sorted[1] || null;

  return {
    photo1Name: photo1?.name ?? null,
    photo2Name: photo2?.name ?? null,
    photo1Loc: buildPhotoLoc(photo1),
    photo2Loc: buildPhotoLoc(photo2),
  };
};

const mapUnitToGatishaktiPayload = (plainUnit) => {
  const project = plainUnit.project || {};
  const { photo1Name, photo2Name, photo1Loc, photo2Loc } = pickPhotos(
    plainUnit.attachments || []
  );

  return {
    app_name: APP_NAME,
    app_version: APP_VERSION,
    project_id: plainUnit.unitCode,
    photo1_name: photo1Name,
    photo2_name: photo2Name,
    photo1_loc: photo1Loc,
    photo2_loc: photo2Loc,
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

const getUnitDataByUnitCode = async (unitCode) => {
  const trimmedCode = String(unitCode || "").trim();
  if (!trimmedCode) return null;

  const unit = await db.projectUnitDetails.findOne({
    where: {
      unitCode: trimmedCode,
      isDeleted: 0,
    },
    attributes: ["Id", "unitCode", "titleOrProjectName", "lat", "lng", "projectId"],
    include: [PROJECT_INCLUDE, PHOTO_ATTACHMENTS_INCLUDE],
  });

  if (!unit) return null;
  return mapUnitToGatishaktiPayload(unit.get({ plain: true }));
};

const getUnitList = async ({ page, size } = {}) => {
  const pageNum = Math.max(1, parseInt(page, 10) || DEFAULT_PAGE);
  const sizeNum = Math.min(
    MAX_SIZE,
    Math.max(1, parseInt(size, 10) || DEFAULT_SIZE)
  );
  const offset = (pageNum - 1) * sizeNum;

  const { rows, count } = await db.projectUnitDetails.findAndCountAll({
    where: UNIT_LIST_WHERE,
    attributes: [
      "Id",
      "unitCode",
      "titleOrProjectName",
      "lat",
      "lng",
      "projectId",
      "createdAt",
    ],
    include: [PROJECT_INCLUDE, PHOTO_ATTACHMENTS_INCLUDE],
    order: [
      ["createdAt", "ASC"],
      ["Id", "ASC"],
    ],
    limit: sizeNum,
    offset,
    distinct: true,
    col: "Id",
  });

  const data = rows.map((row) =>
    mapUnitToGatishaktiPayload(row.get({ plain: true }))
  );

  return {
    data,
    paginate: {
      page: pageNum,
      size: sizeNum,
      total: count,
      totalPages: Math.ceil(count / sizeNum) || 0,
    },
  };
};

module.exports = {
  getUnitDataByUnitCode,
  getUnitList,
};
