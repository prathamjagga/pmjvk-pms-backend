const db = require("../models");
const MEDIA_TYPES = ["image", "video"];
const EXCLUDED_HOST = "103.39.134.234";
const PER_STATE = 5;
const MAX_ITEMS = 50;


const BASE_URL =
  process.env.APP_BASE_URL || `http://localhost:${process.env.PORT || 3000}`;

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
    attributes: ["Id", "stateId", "districtId", "titleOrProjectName"],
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

  // Query 2 — qualifying Nigrani images and videos for those units, newest first
  const attachments = await db.attachments.findAll({
    where: {
      entityId: { [Op.in]: unitIds },
      entityType: { [Op.in]: ['PROJECT_UNIT_IMAGE','PROJECT_UNIT_VIDEO'] },
      attachmentType: { [Op.in]: MEDIA_TYPES },
      path: {
        [Op.and]: [
          { [Op.ne]: null },
          { [Op.ne]: "" },
          { [Op.notLike]: `%${EXCLUDED_HOST}%` },
        ],
      },
      lat: { [Op.ne]: null },
      lng: { [Op.ne]: null },
    },
    attributes: ["Id", "entityId", "attachmentType", "path", "lat", "lng", "name", "createdAt"],
    order: [["createdAt", "DESC"]],
  });

  // Group by state; attachments are already sorted newest-first
  const byState = new Map();
  for (const att of attachments) {
    const unit = unitMap.get(att.entityId);
    if (!unit) continue;

    const lat = parseFloat(att.lat);
    const lng = parseFloat(att.lng);
    if (Number.isNaN(lat) || Number.isNaN(lng)) continue;

    const { stateId } = unit;
    if (!byState.has(stateId)) byState.set(stateId, []);
    byState.get(stateId).push({
      id: att.Id,
      mediaType: att.attachmentType, // "image" | "video"
      url: buildImageUrl(att.path),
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
