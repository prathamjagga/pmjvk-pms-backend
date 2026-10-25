const db = require("../models");
const MEDIA_TYPES = ["image", "video"];
const EXCLUDED_HOST = "103.39.134.234";
const PER_STATE = 5;
const MAX_ITEMS = 50;


// Absolute media links only when APP_BASE_URL is set. Otherwise links stay relative
// ("/uploads/..."), so the browser resolves them against the site it is on
// (https://pmjvk.minorityaffairs.gov.in, the dev server, ...) — the old fallback,
// http://localhost:3000, sent every visitor to their own machine.
const BASE_URL = (process.env.APP_BASE_URL || "").replace(/\/+$/, "");

// Locally the downloaded media files are not on disk, so serve each item from its
// original remote URL (attachments.sourceUrl) instead of the local path
const USE_SOURCE_URL = process.env.NODE_ENV === "local";

function buildImageUrl(path, sourceUrl) {
  if (sourceUrl) return sourceUrl;
  if (!path) return null;
  if (path.startsWith("http")) return path;
  return `${BASE_URL}${path.startsWith("/") ? "" : "/"}${path}`;
}

// Fisher-Yates shuffle (in-place)
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// const getPublicGallery = async () => {
//   const { Op } = db.Sequelize;

//   // Query 1 — all Nigrani units with state, district, and sector context
//   const units = await db.projectUnitDetails.findAll({
//     where: {
//       isNigrani: 1,
//       stateId: { [Op.ne]: null },
//       districtId: { [Op.ne]: null },
//     },
//     attributes: ["Id", "stateId", "districtId", "titleOrProjectName"],
//     include: [
//       {
//         model: db.states,
//         as: "state",
//         required: true,
//         attributes: ["name"],
//       },
//       {
//         model: db.districts,
//         as: "district",
//         required: true,
//         attributes: ["name"],
//       },
//       {
//         model: db.projects,
//         as: "project",
//         required: false,
//         attributes: ["sectorId"],
//         include: [
//           {
//             model: db.sectors,
//             as: "sector",
//             required: false,
//             attributes: ["name"],
//           },
//         ],
//       },
//     ],
//   });

//   if (!units.length) return [];

//   const unitIds = units.map((u) => u.Id);
//   const unitMap = new Map(units.map((u) => [u.Id, u]));

//   // Query 2 — qualifying Nigrani images for those units, newest first
//   const attachments = await db.attachments.findAll({
//     where: {
//       entityId: { [Op.in]: unitIds },
//       entityType: "PROJECT_UNIT_IMAGE",
//       attachmentType: "image",
//       sourceUrl: { [Op.ne]: null },
//       lat: { [Op.ne]: null },
//       lng: { [Op.ne]: null },
//     },
//     attributes: ["Id", "entityId", "path", "sourceUrl", "lat", "lng", "name", "createdAt"],
//     order: [["createdAt", "DESC"]],
//   });

//   // Group by state; attachments are already sorted newest-first so .slice(0,5) gives the latest
//   const byState = new Map();
//   for (const att of attachments) {
//     const unit = unitMap.get(att.entityId);
//     if (!unit) continue;

//     const { stateId } = unit;
//     if (!byState.has(stateId)) byState.set(stateId, []);
//     byState.get(stateId).push({
//       id: att.Id,
//       imageUrl: buildImageUrl(att.path, att.sourceUrl),
//       title: unit.titleOrProjectName || null,
//       stateName: unit.state?.name || null,
//       districtName: unit.district?.name || null,
//       sectorName: unit.project?.sector?.name || null,
//       capturedAt: att.createdAt,
//       lat: parseFloat(att.lat),
//       lng: parseFloat(att.lng),
//     });
//   }

//   // Pick 5 most recent per state → shuffle → return 50
//   const candidates = [];
//   for (const images of byState.values()) {
//     candidates.push(...images.slice(0, 5));
//   }

//   return shuffle(candidates).slice(0, 50);
// };

const getPublicGallery = async () => {
  const { Op } = db.Sequelize;

  // Query 1 — all Nigrani units with state, district, and sector context
  const units = await db.projectUnitDetails.findAll({
    where: {
      isNigrani: 1,
      stateId: { [Op.ne]: null },
      districtId: { [Op.ne]: null },
    },
    attributes: ["Id", "stateId", "districtId", "titleOrProjectName", "lat", "lng"],
    include: [
      {
        model: db.states,
        as: "state",
        required: true,
        attributes: ["name"],
      },
      {
        model: db.districts,
        as: "district",
        required: true,
        attributes: ["name"],
      },
      {
        model: db.projects,
        as: "project",
        required: false,
        attributes: ["sectorId"],
        include: [
          {
            model: db.sectors,
            as: "sector",
            required: false,
            attributes: ["name"],
          },
        ],
      },
    ],
  });

  if (!units.length) return [];

  const unitIds = units.map((u) => u.Id);
  const unitMap = new Map(units.map((u) => [u.Id, u]));

  // Media must have a usable URL: a local path (not the excluded legacy host) everywhere;
  // locally, a sourceUrl also qualifies. Mobile-uploaded videos have no sourceUrl, so
  // they come through the path condition.
  const pathWhere = {
    path: {
      [Op.and]: [
        { [Op.ne]: null },
        { [Op.ne]: "" },
        { [Op.notLike]: `%${EXCLUDED_HOST}%` },
      ],
    },
  };
  const mediaUrlWhere = USE_SOURCE_URL
    ? {
        [Op.or]: [
          { sourceUrl: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: "" }] } },
          pathWhere,
        ],
      }
    : pathWhere;

  // Query 2 — qualifying Nigrani images and videos for those units, newest first
  const attachments = await db.attachments.findAll({
    where: {
      entityId: { [Op.in]: unitIds },
      entityType: { [Op.in]: ['PROJECT_UNIT_IMAGE','PROJECT_UNIT_VIDEO'] },
      attachmentType: { [Op.in]: MEDIA_TYPES },
      [Op.and]: [
        mediaUrlWhere,
        // Images carry their own GPS (from EXIF); video uploads have none, so a video
        // is placed at its unit's location instead (checked below)
        {
          [Op.or]: [
            { attachmentType: "video" },
            { lat: { [Op.ne]: null }, lng: { [Op.ne]: null } },
          ],
        },
      ],
    },
    attributes: ["Id", "entityId", "attachmentType", "path", "sourceUrl", "lat", "lng", "name", "createdAt"],
    order: [["createdAt", "DESC"]],
  });

  // Group by state; attachments are already sorted newest-first
  const byState = new Map();
  for (const att of attachments) {
    const unit = unitMap.get(att.entityId);
    if (!unit) continue;

    // Videos fall back to the unit's location; almost none have one, so a video may
    // come back with lat/lng null. Images always need their own coordinates.
    const isVideo = att.attachmentType === "video";
    let lat = parseFloat(att.lat ?? unit.lat);
    let lng = parseFloat(att.lng ?? unit.lng);
    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      if (!isVideo) continue;
      lat = null;
      lng = null;
    }

    const { stateId } = unit;
    if (!byState.has(stateId)) byState.set(stateId, []);
    const mediaUrl = USE_SOURCE_URL ? buildImageUrl(att.path, att.sourceUrl) : buildImageUrl(att.path);
    // Same item shape as the earlier image-only gallery; videos add videoUrl (imageUrl null)
    byState.get(stateId).push({
      id: att.Id,
      imageUrl: isVideo ? null : mediaUrl,
      ...(isVideo ? { videoUrl: mediaUrl } : {}),
      title: unit.titleOrProjectName || null,
      stateName: unit.state?.name || null,
      districtName: unit.district?.name || null,
      sectorName: unit.project?.sector?.name || null,
      capturedAt: att.createdAt,
      lat,
      lng,
    });
  }

  // Pick the most recent per state → shuffle → cap the total
  const candidates = [];
  for (const items of byState.values()) {
    candidates.push(...items.slice(0, PER_STATE));
  }

  return shuffle(candidates).slice(0, MAX_ITEMS);
};

module.exports = { getPublicGallery };
