const { QueryTypes } = require("sequelize");
const db = require("../models");

const BASE_URL =
  process.env.APP_BASE_URL || `http://localhost:${process.env.PORT || 3000}`;

function buildImageUrl(path, sourceUrl) {
  if (sourceUrl) return sourceUrl;
  if (!path) return null;
  if (path.startsWith("http")) return path;
  return `${BASE_URL}${path.startsWith("/") ? "" : "/"}${path}`;
}

// Returns up to 50 geotagged project images distributed across states.
// Uses a two-step random shuffle so we get geographic variety:
//   1. Shuffle all candidate rows randomly (ORDER BY RANDOM() in CTE)
//   2. Keep at most 5 per state via ROW_NUMBER window
//   3. Pick 50 from those and shuffle again for the response
const getPublicGallery = async () => {
  const rows = await db.sequelize.query(
    `
    WITH shuffled AS (
      SELECT
        a."Id",
        a."path",
        a."sourceUrl",
        a."lat",
        a."lng",
        a."name",
        a."entityType",
        a."attachmentType",
        a."createdAt",
        pud."titleOrProjectName",
        pud."stateId",
        s."name"  AS "stateName",
        d."name"  AS "districtName"
      FROM attachments a
      JOIN "projectUnitDetails" pud ON pud."Id" = a."entityId"
      JOIN states s ON s."Id" = pud."stateId"
      JOIN districts d ON d."Id" = pud."districtId"
      WHERE a."entityType" IN ('PROJECT_UNIT_IMAGE', 'PROJECT_UNIT')
        AND COALESCE(a."attachmentType", '') NOT IN ('audio', 'video')
        AND (a."path" IS NOT NULL OR a."sourceUrl" IS NOT NULL)
      ORDER BY RANDOM()
    ),
    ranked AS (
      SELECT *,
        ROW_NUMBER() OVER (PARTITION BY "stateId") AS rn
      FROM shuffled
    )
    SELECT
      "Id", "path", "sourceUrl", "lat", "lng", "name",
      "entityType", "attachmentType", "createdAt",
      "titleOrProjectName", "stateName", "districtName"
    FROM ranked
    WHERE rn <= 5
    ORDER BY RANDOM()
    LIMIT 50
    `,
    { type: QueryTypes.SELECT }
  );

  return rows.map((row) => ({
    id: row.Id,
    imageUrl: buildImageUrl(row.path, row.sourceUrl),
    title: row.titleOrProjectName || row.name || null,
    stateName: row.stateName,
    districtName: row.districtName,
    capturedAt: row.createdAt,
    lat: row.lat !== null ? parseFloat(row.lat) : null,
    lng: row.lng !== null ? parseFloat(row.lng) : null,
  }));
};

module.exports = { getPublicGallery };
