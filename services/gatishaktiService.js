"use strict";

const db = require("../models");
const { Op } = db.Sequelize;
const userService = require("./userService");

const APP_NAME = "PMJVK-PMS";
const APP_VERSION = "1.0.0";
const DEFAULT_PAGE = 1;
const DEFAULT_SIZE = 10;
const MAX_SIZE = 100;

const PHOTO_ATTACHMENT_TYPES = ["image", "PHOTO1", "PHOTO2"];
const PHOTO_ENTITY_TYPE = "PROJECT_UNIT_IMAGE";

const UNIT_LIST_WHERE = {
  isDeleted: 0,
  [Op.and]: [
    {
      [Op.or]: [
        { gatishaktifetch: null },
        { gatishaktifetch: { [Op.ne]: 1 } },
      ],
    },
    db.sequelize.literal(`EXISTS (
      SELECT 1
      FROM "attachments" AS a
      WHERE a."entityId" = "projectUnitDetails"."Id"
        AND a."entityType" = 'PROJECT_UNIT_IMAGE'
        AND a."attachmentType" IN ('image', 'PHOTO1', 'PHOTO2')
        AND a."lat" IS NOT NULL
        AND a."lng" IS NOT NULL
    )`),
  ],
};

const isEligibleGatishaktiProject = (project) => {
  if (!project) return false;
  if (Number(project.isPmjvk) !== 1) return false;
  return String(project.infrastructureType || "").toLowerCase() === "infra";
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
    "isPmjvk",
    "infrastructureType",
    "yearApproval",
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
    {
      model: db.financialYears,
      as: "approvalFinancialYear",
      attributes: ["value"],
      required: false,
    },
    {
      model: db.projectFinancialDetails,
      as: "financialDetails",
      attributes: ["totalProjectCost"],
      required: false,
    },
  ],
};

const PHOTO_ATTACHMENTS_INCLUDE = {
  model: db.attachments,
  as: "attachments",
  required: false,
  where: {
    entityType: PHOTO_ENTITY_TYPE,
    attachmentType: { [Op.in]: PHOTO_ATTACHMENT_TYPES },
    lat: { [Op.ne]: null },
    lng: { [Op.ne]: null },
  },
  attributes: ["Id", "attachmentType", "name", "path", "lat", "lng", "createdAt", "createdBy"],
  include: [
    {
      model: db.users,
      as: "uploadedBy",
      required: false,
      attributes: [
        "Id",
        "name",
        "firstName",
        "lastName",
        "designation",
        "phoneNumber",
        "email",
      ],
      include: [
        { model: db.states, as: "state", attributes: ["name"], required: false },
        {
          model: db.districts,
          as: "district",
          attributes: ["name"],
          required: false,
        },
        { model: db.blocks, as: "block", attributes: ["name"], required: false },
      ],
    },
  ],
};

const hasAttachmentCoords = (attachment) =>
  attachment?.lat != null &&
  attachment.lat !== "" &&
  attachment?.lng != null &&
  attachment.lng !== "";

const toTimestampMs = (value) => {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
};

const formatCreationTime = (value) => {
  const ms = toTimestampMs(value);
  if (ms == null) return null;
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

const buildPhotoLoc = (attachment) => {
  if (!hasAttachmentCoords(attachment)) return null;
  return JSON.stringify({
    mocked: false,
    timestamp: toTimestampMs(attachment.createdAt),
    coords: {
      longitude: attachment.lng,
      latitude: attachment.lat,
    },
  });
};

// const resolvePhotoPath = (path, baseUrl) => {
//   if (!path) return null;
//   if (String(path).startsWith("http")) return path;
//   if (!baseUrl) return path;
//   const normalizedPath = String(path).startsWith("/") ? path : `/${path}`;
//   return `${baseUrl}${normalizedPath}`;
// };



const resolvePhotoPath = (path, baseUrl) => {
  console.log("[resolvePhotoPath] START");
  console.log("[resolvePhotoPath] NODE_ENV:", process.env.NODE_ENV);
  console.log("[resolvePhotoPath] Original path:", path);
  console.log("[resolvePhotoPath] Base URL:", baseUrl);

  if (!path) {
    console.log("[resolvePhotoPath] Path is empty/null");
    return null;
  }

  const originalPath = String(path);

  console.log(
    "[resolvePhotoPath] Is HTTP URL:",
    originalPath.startsWith("http://")
  );

  console.log(
    "[resolvePhotoPath] Is HTTPS URL:",
    originalPath.startsWith("https://")
  );

  if (process.env.NODE_ENV === "production") {
    console.log("[resolvePhotoPath] Production environment detected");

    if (originalPath.startsWith("http://")) {
      const convertedPath = originalPath.replace(
        /^http:\/\//i,
        "https://"
      );

      console.log(
        "[resolvePhotoPath] Converted HTTP to HTTPS:",
        convertedPath
      );

      return convertedPath;
    }
  } else {
    console.log(
      "[resolvePhotoPath] Production condition NOT matched. NODE_ENV:",
      process.env.NODE_ENV
    );
  }

  if (/^https?:\/\//i.test(originalPath)) {
    console.log("[resolvePhotoPath] Returning absolute URL:", originalPath);
    return originalPath;
  }

  if (!baseUrl) {
    console.log("[resolvePhotoPath] Base URL missing, returning path:", path);
    return path;
  }

  const normalizedPath = originalPath.startsWith("/")
    ? originalPath
    : `/${originalPath}`;

  const finalPath = `${baseUrl}${normalizedPath}`;

  console.log("[resolvePhotoPath] Final generated URL:", finalPath);
  console.log("[resolvePhotoPath] END");

  return finalPath;
};




// const resolvePhotoPath = (path, baseUrl) => {
//   if (!path) return null;

//   // Production environment: HTTP to HTTPS
//   if (process.env.NODE_ENV === "production") {
//     if (String(path).startsWith("http://")) {
//       return String(path).replace(/^http:\/\//i, "https://");
//     }
//   }

//   if (/^https?:\/\//i.test(String(path))) {
//     return path;
//   }

//   if (!baseUrl) return path;

//   const normalizedPath = String(path).startsWith("/")
//     ? path
//     : `/${path}`;

//   return `${baseUrl}${normalizedPath}`;
// };



const pickPhotos = (attachments = []) => {
  const sorted = [...attachments].sort((a, b) => {
    const aHasCoords = hasAttachmentCoords(a) ? 1 : 0;
    const bHasCoords = hasAttachmentCoords(b) ? 1 : 0;
    if (bHasCoords !== aHasCoords) return bHasCoords - aHasCoords;

    const aHasCreatedBy = a?.createdBy != null && a.createdBy !== "" ? 1 : 0;
    const bHasCreatedBy = b?.createdBy != null && b.createdBy !== "" ? 1 : 0;
    if (bHasCreatedBy !== aHasCreatedBy) return bHasCreatedBy - aHasCreatedBy;

    const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return bTime - aTime;
  });

  const photo1 = sorted[0] || null;
  const photo2 = sorted[1] || null;
  const photo1HasCoords = hasAttachmentCoords(photo1);

  return {
    photo1,
    photo2,
    photo1Name: photo1?.name ?? null,
    photo2Name: photo2?.name ?? null,
    photo1Path: photo1?.path ?? null,
    photo2Path: photo2?.path ?? null,
    photo1CreationTime: photo1?.createdAt ?? null,
    photo2CreationTime: photo2?.createdAt ?? null,
    photo1Loc: buildPhotoLoc(photo1),
    photo2Loc: buildPhotoLoc(photo2),
    coordsLongitude: photo1HasCoords ? photo1.lng : null,
    coordsLatitude: photo1HasCoords ? photo1.lat : null,
  };
};

const resolveDisplayName = (user) => {
  if (!user) return null;
  if (user.name) return user.name;
  const parts = [user.firstName, user.lastName].filter(Boolean);
  return parts.length ? parts.join(" ") : null;
};

const buildPhoto1UserDetails = async (photo1) => {
  const user = photo1?.uploadedBy || null;
  const creationTime = formatCreationTime(photo1?.createdAt);
  const timestamp = toTimestampMs(photo1?.createdAt);

  if (!user) {
    return {
      name: null,
      designation: null,
      mobileno: null,
      email: null,
      state: null,
      district: null,
      block: null,
      userdetailscaptured: true,
      creation_time: creationTime,
      timestamp,
    };
  }

  return {
    name: await userService.decryptFieldIfEncrypted(resolveDisplayName(user)),
    designation: await userService.decryptFieldIfEncrypted(user.designation),
    mobileno: await userService.decryptFieldIfEncrypted(user.phoneNumber),
    email: await userService.decryptFieldIfEncrypted(user.email),
    state: await userService.decryptFieldIfEncrypted(user.state?.name ?? null),
    district: await userService.decryptFieldIfEncrypted(
      user.district?.name ?? null
    ),
    block: await userService.decryptFieldIfEncrypted(user.block?.name ?? null),
    userdetailscaptured: true,
    creation_time: creationTime,
    timestamp,
  };
};

const mapUnitToGatishaktiPayload = async (plainUnit, baseUrl) => {
  const project = plainUnit.project || {};
  const {
    photo1,
    photo1Name,
    photo2Name,
    photo1Path,
    photo2Path,
    photo1CreationTime,
    photo2CreationTime,
    photo1Loc,
    photo2Loc,
    coordsLongitude,
    coordsLatitude,
  } = pickPhotos(plainUnit.attachments || []);

  const userDetails = await buildPhoto1UserDetails(photo1);

  return {
    app_name: APP_NAME,
    app_version: APP_VERSION,
    ...userDetails,
    project_id: plainUnit.unitCode,
    photo1_name: photo1Name,
    photo2_name: photo2Name,
    photo1_path: resolvePhotoPath(photo1Path, baseUrl),
    photo2_path: resolvePhotoPath(photo2Path, baseUrl),
    photo1CreationTime,
    photo2CreationTime,
    photo1_loc: photo1Loc,
    photo2_loc: photo2Loc,
    coords: {
      longitude: coordsLongitude,
      latitude: coordsLatitude,
    },
    "Project Name": plainUnit.titleOrProjectName ?? null,
    State: project.state?.name ?? null,
    District: project.district?.name ?? null,
    "Block/Town/Village": project.block?.name ?? null,
    Sector: project.sector?.name ?? null,
    "Project Type": project.projectType?.name ?? null,
    yearApproval: project.approvalFinancialYear?.value ?? null,
    mocked: false,
    "Unit Cost":
      plainUnit.unitCost != null && plainUnit.unitCost !== ""
        ? String(plainUnit.unitCost)
        : null,
    "Total Cost":
      project.financialDetails?.totalProjectCost != null &&
        project.financialDetails.totalProjectCost !== ""
        ? String(project.financialDetails.totalProjectCost)
        : null,
  };
};

const getUnitDataByUnitCode = async (unitCode, { baseUrl } = {}) => {
  const trimmedCode = String(unitCode || "").trim();
  if (!trimmedCode) return null;

  const unit = await db.projectUnitDetails.findOne({
    where: {
      unitCode: trimmedCode,
      isDeleted: 0,
    },
    attributes: [
      "Id",
      "unitCode",
      "titleOrProjectName",
      "unitCost",
      "lat",
      "lng",
      "projectId",
    ],
    include: [PROJECT_INCLUDE, PHOTO_ATTACHMENTS_INCLUDE],
  });

  if (!unit) return { error: "NOT_FOUND" };

  const plainUnit = unit.get({ plain: true });
  if (!isEligibleGatishaktiProject(plainUnit.project)) {
    return { error: "INELIGIBLE" };
  }

  return {
    data: await mapUnitToGatishaktiPayload(plainUnit, baseUrl),
  };
};

const getUnitList = async ({ page, size, baseUrl } = {}) => {
  const hasPagination =
    (page !== undefined && page !== null && String(page).trim() !== "") ||
    (size !== undefined && size !== null && String(size).trim() !== "");
  const pageNum = Math.max(1, parseInt(page, 10) || DEFAULT_PAGE);
  const sizeNum = Math.min(
    MAX_SIZE,
    Math.max(1, parseInt(size, 10) || DEFAULT_SIZE)
  );
  const offset = (pageNum - 1) * sizeNum;

  const queryOptions = {
    where: UNIT_LIST_WHERE,
    attributes: [
      "Id",
      "unitCode",
      "titleOrProjectName",
      "unitCost",
      "lat",
      "lng",
      "projectId",
      "createdAt",
    ],
    include: [
      {
        ...PROJECT_INCLUDE,
        required: true,
        where: {
          isPmjvk: 1,
          infrastructureType: "infra",
        },
      },
      PHOTO_ATTACHMENTS_INCLUDE,
    ],
    order: [
      ["createdAt", "ASC"],
      ["Id", "ASC"],
    ],
    distinct: true,
    col: "Id",
  };

  let rows;
  let count;
  if (hasPagination) {
    ({ rows, count } = await db.projectUnitDetails.findAndCountAll({
      ...queryOptions,
      limit: sizeNum,
      offset,
    }));
  } else {
    rows = await db.projectUnitDetails.findAll(queryOptions);
  }

  const data = await Promise.all(
    rows.map((row) =>
      mapUnitToGatishaktiPayload(row.get({ plain: true }), baseUrl)
    )
  );

  let newRecordsCount = 0;
  const fetchedAt = new Date();
  const unitIds = rows.map((row) => row.Id);
  if (unitIds.length > 0) {
    const transaction = await db.sequelize.transaction();
    try {
      for (let start = 0; start < unitIds.length; start += 1000) {
        const batch = unitIds.slice(start, start + 1000);
        const [updatedCount] = await db.projectUnitDetails.update(
          {
            gatishaktifetch: 1,
            datatime: fetchedAt,
          },
          {
            where: {
              Id: { [Op.in]: batch },
              [Op.or]: [
                { gatishaktifetch: null },
                { gatishaktifetch: { [Op.ne]: 1 } },
              ],
            },
            transaction,
          }
        );
        newRecordsCount += updatedCount;
      }
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  if (!hasPagination) {
    return { data, newRecordsCount };
  }

  return {
    data,
    newRecordsCount,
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
