const db = require("../models");
const { Op, QueryTypes } = require("sequelize");
const { resFound, resNotFound, resErrorOccured } = require("../utils/response");
const ExcelJS = require("exceljs");
const {
  encryptStringWithPublicKey,
  decryptStringWithPrivateKey,
} = require("../utils/crypto");
const userService = require("./userService");
const path = require("path");
const axios = require("axios");
const FormData = require("form-data");
const exifr = require("exifr");
const fs = require("fs");
const os = require("os");

const FILE_SERVER_URL = process.env.FILE_SERVER_URL;
const FILE_FETCH_URL = process.env.FILE_FETCH_URL;
const { invalidateProjectCaches } = require("../utils/cacheInvalidation");

const CGO_PROJECT_ROLE_NAMES = ["CGO State Officer", "CGO Field Officer", "CGO District Officer"];

// Whose field officers a State / District officer manages in the app. A State or District
// Officer sees the Field Officers of their state / district (unchanged); a CGO State or
// CGO District Officer sees the CGO Field Officers of their own CGO in their state /
// district (same scoping as the portal's role-based listing). level is null for other roles.
const getOfficerTeamScope = (userData) => {
  const roleName = userData?.role?.name;
  const isCgo = CGO_PROJECT_ROLE_NAMES.includes(roleName);
  let level = null;
  if (roleName === "State Officer" || roleName === "CGO State Officer") level = "state";
  if (roleName === "District Officer" || roleName === "CGO District Officer") level = "district";
  return {
    level,
    fieldOfficerRole: isCgo ? "CGO Field Officer" : "Field Officer",
    extraWhere: isCgo && userData?.cgoId ? { cgoId: userData.cgoId } : {},
  };
};

// The mobile app only deals with PMJVK projects; MSDP projects (isPmjvk = 0) are always excluded.
const PMJVK_PROJECT_WHERE = { isPmjvk: 1 };
const PMJVK_PROJECT_SQL = `p."isPmjvk" = 1`;

// Dropped units (droppedUnit > 0) and units marked to be dropped (noOfUnitsTobedropped > 0)
// are excluded everywhere in the mobile app.
const NOT_DROPPED_UNIT_WHERE = {
  [Op.and]: [
    { [Op.or]: [{ droppedUnit: null }, { droppedUnit: { [Op.lte]: 0 } }] },
    { [Op.or]: [{ noOfUnitsTobedropped: null }, { noOfUnitsTobedropped: { [Op.lte]: 0 } }] },
  ],
};
const NOT_DROPPED_UNIT_SQL = `COALESCE(pud."droppedUnit", 0) <= 0 AND COALESCE(pud."noOfUnitsTobedropped", 0) <= 0`;
const withNotDroppedUnit = (unitWhere) => ({
  [Op.and]: [NOT_DROPPED_UNIT_WHERE, ...(unitWhere ? [unitWhere] : [])],
});

// CGO officers see only their own CGO's projects; every other role sees only non-CGO projects.
// Both are further restricted to PMJVK projects.
// Returns a `projects` where-clause plus the equivalent raw SQL condition on alias "p".
const getCgoProjectScope = async (userId) => {
  const user = await db.users.findOne({
    where: { Id: userId },
    attributes: ["Id", "cgoId"],
    include: [{ model: db.roles, as: "role", attributes: ["name"] }],
  });

  if (CGO_PROJECT_ROLE_NAMES.includes(user?.role?.name)) {
    if (user.cgoId) {
      return {
        where: { ...PMJVK_PROJECT_WHERE, cgoId: user.cgoId },
        sql: `${PMJVK_PROJECT_SQL} AND p."cgoId" = :cgoScopeId`,
        replacements: { cgoScopeId: user.cgoId },
      };
    }
    return {
      where: { ...PMJVK_PROJECT_WHERE, cgoId: { [Op.ne]: null } },
      sql: `${PMJVK_PROJECT_SQL} AND p."cgoId" IS NOT NULL`,
      replacements: {},
    };
  }

  return {
    where: { ...PMJVK_PROJECT_WHERE, cgoId: null },
    sql: `${PMJVK_PROJECT_SQL} AND p."cgoId" IS NULL`,
    replacements: {},
  };
};

// userProjects -> unitDetails -> project join, restricted to the given project scope.
const scopedUnitInclude = (projectWhere, unitWhere) => ({
  model: db.projectUnitDetails,
  as: "unitDetails",
  required: true,
  attributes: [],
  where: withNotDroppedUnit(unitWhere),
  include: [
    {
      model: db.projects,
      as: "project",
      required: true,
      attributes: [],
      where: projectWhere,
    },
  ],
});

const getDashboardData = async (req, userId, res) => {
  const baseUrl = `${req.protocol}://${req.get("host")}`;
  const cgoScope = await getCgoProjectScope(userId);
  const scopedInclude = (unitWhere) => [scopedUnitInclude(cgoScope.where, unitWhere)];

  const totalAssigned = await db.userProjects.count({
    where: { userId, isActive:true },
    include: scopedInclude(),
  });
  const totalAssignedProposals = await db.userProjects.count({
    where: { userId },
    include: [scopedUnitInclude({ ...cgoScope.where, isProposal: true })],
  });

  const inProgress = await db.userProjects.count({
    where: { userId, status: "In Progress",isActive:true },
    include: scopedInclude(),
  });

  const notStarted = await db.userProjects.count({
    where: { userId, status: "Not Started",isActive:true },
    include: scopedInclude(),
  });

  const totalCompleted = await db.userProjects.count({
    where: { userId, status: "Completed",isActive:true },
    include: scopedInclude(),
  });

  const totalFunctional = await db.userProjects.count({
    where: { userId, status: "Completed", isFunctional: true,isActive:true },
    include: scopedInclude(),
  });

  const totalNonFunctional = await db.userProjects.count({
    where: { userId, status: "Completed", isFunctional: false,isActive:true },
    include: scopedInclude(),
  });

  const geoTagged = await db.userProjects.count({
    where: { userId,isActive:true },
    include: scopedInclude({ isGeotagged: 1 }),
  });

  const nonGeoTagged = await db.userProjects.count({
    where: { userId,isActive:true },
    include: scopedInclude({ isGeotagged: 0 }),
  });

  // Projects not visited for more than 3 months
  const notVisitedResult = await db.sequelize.query(
    `
  SELECT COUNT(DISTINCT up."projectId") AS count
  FROM "userProjects" up
  INNER JOIN "projectUnitDetails" pud ON pud."Id" = up."projectId" AND ${NOT_DROPPED_UNIT_SQL}
  INNER JOIN "projects" p ON p."Id" = pud."projectId" AND ${cgoScope.sql}
  LEFT JOIN (
      SELECT
          a."entityId" AS "projectUnitDetailsId",
          MAX(a."createdAt") AS "lastVisit"
      FROM attachments a
      WHERE a."entityType" = 'PROJECT_UNIT_IMAGE'
      GROUP BY a."entityId"
  ) visits
    ON visits."projectUnitDetailsId" = up."projectId"
  WHERE up."userId" = :userId
  AND up."isActive" = true
    AND (
      visits."lastVisit" IS NULL
      OR visits."lastVisit" < NOW() - INTERVAL '3 months'
    )
  `,
    {
      replacements: { userId, ...cgoScope.replacements },
      type: QueryTypes.SELECT,
    }
  );

  const projectsNotVisitedFor3Months = Number(
    notVisitedResult[0]?.count || 0
  );

  const userData = await db.users.findOne({
    where: { Id: userId },
    attributes: { exclude: ["passwordHash"] },
    include: [
      {
        model: db.states,
        as: "state"
      },
      {
        model: db.districts,
        as: "district"
      },
      {
        model: db.roles,
        as: "role",
        attributes: ["Id", "name"]
      }
    ]
  });
  const team = getOfficerTeamScope(userData);
  let totalAssignedFieldOfficers = 0;
  if (team.level === 'state') {
    totalAssignedFieldOfficers = await db.users.count({
      where: {
        stateId: userData?.state?.Id,
        ...team.extraWhere
      },
      include: {
        model: db.roles,
        as: "role",
        where: {
          name: team.fieldOfficerRole
        },
        required: true
      }
    });
  }
  if (team.level === 'district') {
    if (!userData?.district?.Id) return resNotFound(res, "Distrct is Missing")
    totalAssignedFieldOfficers = await db.users.count({
      where: {
        districtId: userData?.district?.Id,
        ...team.extraWhere
      },
      include: {
        model: db.roles,
        as: "role",
        where: {
          name: team.fieldOfficerRole
        },
        required: true
      }
    });
  }
  let fieldOfficersNotVisited = [];

  if (team.level === 'state') {
    const activeOfficerIds = await db.attachments.findAll({
      attributes: [[db.Sequelize.fn('DISTINCT', db.Sequelize.col('createdBy')), 'createdBy']],
      where: {
        entityType: 'PROJECT_UNIT_IMAGE',
        createdAt: {
          [Op.gte]: new Date(new Date() - 30 * 24 * 60 * 60 * 1000)
        },
        createdBy: {
          [Op.ne]: null
        }
      },
      raw: true
    });

    const activeIds = activeOfficerIds.map(a => a.createdBy);

    const rawOfficers = await db.users.findAll({
      where: {
        stateId: userData?.state?.Id,
        ...team.extraWhere,
        Id: {
          [Op.notIn]: activeIds.length > 0 ? activeIds : ['']
        }
      },
      attributes: ['Id', 'firstName', 'lastName', 'name', 'username', 'email', 'phoneNumber'],
      include: {
        model: db.roles,
        as: 'role',
        where: {
          name: team.fieldOfficerRole
        },
        required: true,
        attributes: []
      }
    });

    fieldOfficersNotVisited = await Promise.all(
      rawOfficers.map((officer) => decryptUserFieldsForResponse(officer.toJSON()))
    );
  }
  // FILE_FETCH_URL is not set on every deployment (production crashed here with
  // "Cannot read properties of undefined (reading 'replace')"), so fall back to
  // APP_BASE_URL, then to the host this request came in on — the app needs a full URL.
  const fileBaseUrl = String(
    FILE_FETCH_URL || process.env.APP_BASE_URL || `${req.protocol}://${req.get("host")}`
  ).replace(/\/+$/, "");
  const profilePath = userData?.profilePath
  ? `${fileBaseUrl}/${String(userData.profilePath).replace(/^\/+/, "")}`
  : null;

  const user = await decryptUserFieldsForResponse({
    Id: userData?.Id,
    firstName: userData?.firstName,
    lastName: userData?.lastName,
    name: userData?.name,
    username: userData?.username,
    email: userData?.email,
    phoneNumber: userData?.phoneNumber,
    isActive: userData?.isActive,
    roleId: userData?.roleId,
    stateId: userData?.stateId,
    state: userData?.state?.name,
    districtId: userData?.districtId,
    blockId: userData?.blockId,
    profilePath,
  });

  return {
    user,
    totalAssigned,
    totalFunctional,
    totalNonFunctional,
    totalAssignedProposals,
    totalAssignedFieldOfficers,
    inProgress,
    notStarted,
    totalCompleted,
    geoTagged,
    nonGeoTagged,
    projectsNotVisitedFor3Months,
    fieldOfficersNotVisited,
  };
};

const getStateDashboardData = async (req, userId, res) => {
  const baseUrl = `${req.protocol}://${req.get("host")}`;
  const cgoScope = await getCgoProjectScope(userId);
  const scopedInclude = (unitWhere) => [scopedUnitInclude(cgoScope.where, unitWhere)];

  const totalAssigned = await db.userProjects.count({
    where: { userId,isActive:true },
    include: scopedInclude(),
  });

  const inProgress = await db.userProjects.count({
    where: { userId, status: "In Progress",isActive:true },
    include: scopedInclude(),
  });

  const notStarted = await db.userProjects.count({
    where: { userId, status: "Not Started",isActive:true },
    include: scopedInclude(),
  });

  const totalCompleted = await db.userProjects.count({
    where: { userId, status: "Completed",isActive:true },
    include: scopedInclude(),
  });
  const totalFunctional = await db.userProjects.count({
    where: { userId, status: "Completed", isFunctional: true,isActive:true },
    include: scopedInclude(),
  });

  const totalNonFunctional = await db.userProjects.count({
    where: { userId, status: "Completed", isFunctional: false,isActive:true },
    include: scopedInclude(),
  });
  const geoTagged = await db.userProjects.count({
    where: { userId,isActive:true },
    include: scopedInclude({ isGeotagged: 1 }),
  });

  const nonGeoTagged = await db.userProjects.count({
    where: { userId,isActive:true },
    include: scopedInclude({ isGeotagged: 0 }),
  });

  const userData = await db.users.findOne({
    where: { Id: userId },
    attributes: { exclude: ["passwordHash"] },
    include: [
      {
        model: db.states,
        as: "state",
      },
      {
        model: db.districts,
        as: "district"
      },
      {
        model: db.roles,
        as: "role",
        attributes: ["Id", "name"],
      },
    ],
  });

  const team = getOfficerTeamScope(userData);
  let totalAssignedFieldOfficers = 0;

  if (team.level === "state") {
    totalAssignedFieldOfficers = await db.users.count({
      where: {
        stateId: userData?.state?.Id,
        ...team.extraWhere,
      },
      include: {
        model: db.roles,
        as: "role",
        where: {
          name: team.fieldOfficerRole,
        },
        required: true,
      },
    });
  }
  if (team.level === 'district') {
    if (!userData?.district?.Id) return resNotFound(res, "Distrct is Missing")
    totalAssignedFieldOfficers = await db.users.count({
      where: {
        districtId: userData?.district?.Id,
        ...team.extraWhere
      },
      include: {
        model: db.roles,
        as: "role",
        where: {
          name: team.fieldOfficerRole
        },
        required: true
      }
    });
  }
  let fieldOfficersNotVisited = [];

  if (team.level === "state") {
    const activeOfficerIds = await db.attachments.findAll({
      attributes: [
        [
          db.Sequelize.fn(
            "DISTINCT",
            db.Sequelize.col("createdBy")
          ),
          "createdBy",
        ],
      ],
      where: {
        entityType: "PROJECT_UNIT_IMAGE",
        createdAt: {
          [Op.gte]: new Date(
            new Date() - 30 * 24 * 60 * 60 * 1000
          ),
        },
        createdBy: {
          [Op.ne]: null,
        },
      },
      raw: true,
    });

    const activeIds = activeOfficerIds.map((a) => a.createdBy);

    const rawOfficers = await db.users.findAll({
      where: {
        stateId: userData?.state?.Id,
        ...team.extraWhere,
        Id: {
          [Op.notIn]: activeIds.length > 0 ? activeIds : [""],
        },
      },
      attributes: [
        "Id",
        "firstName",
        "lastName",
        "name",
        "username",
        "email",
        "phoneNumber",
        "profilePath",
        "stateId",
        "districtId",
        "blockId",
      ],
      include: [
        {
          model: db.roles,
          as: "role",
          where: { name: team.fieldOfficerRole },
          required: true,
          attributes: [],
        },
        {
          model: db.states,
          as: "state",
          attributes: ["name"],
          required: false,
        },
        {
          model: db.districts,
          as: "district",
          attributes: ["name"],
          required: false,
        },
        {
          model: db.blocks,
          as: "block",
          attributes: ["name"],
          required: false,
        },
      ],
    });

    fieldOfficersNotVisited = await Promise.all(
      rawOfficers.map(async (officer) => {
        const officerJson = officer.toJSON();

        if (officerJson.profilePath) {
          officerJson.profilePath = officerJson.profilePath.replace(
            "/home/sadmin/pmjvk-pms-backend",
            baseUrl
          );
        }

        const decrypted =
          await decryptUserFieldsForResponse({
            Id: officerJson.Id,
            firstName: officerJson.firstName,
            lastName: officerJson.lastName,
            name: officerJson.name,
            username: officerJson.username,
            email: officerJson.email,
            phoneNumber: officerJson.phoneNumber,
            profilePath: officerJson.profilePath,
            stateId: officerJson.stateId,
            districtId: officerJson.districtId,
            blockId: officerJson.blockId,
          });

        return {
          ...decrypted,
          stateName: officerJson.state?.name || null,
          districtName: officerJson.district?.name || null,
          blockName: officerJson.block?.name || null,
        };
      })
    );
  }

  const profilePath = userData?.profilePath
    ? userData.profilePath.replace(
      "/home/sadmin/pmjvk-pms-backend",
      baseUrl
    )
    : null;

  const user = await decryptUserFieldsForResponse({
    Id: userData?.Id,
    firstName: userData?.firstName,
    lastName: userData?.lastName,
    name: userData?.name,
    username: userData?.username,
    email: userData?.email,
    phoneNumber: userData?.phoneNumber,
    isActive: userData?.isActive,
    roleId: userData?.roleId,
    stateId: userData?.stateId,
    state: userData?.state?.name,
    districtId: userData?.districtId,
    blockId: userData?.blockId,
    profilePath,
  });

  return {
    user,
    totalAssigned,
    totalFunctional,
    totalNonFunctional,
    totalAssignedFieldOfficers,
    inProgress,
    notStarted,
    totalCompleted,
    geoTagged,
    nonGeoTagged,
    fieldOfficersNotVisited,
  };
};

const SENSITIVE_USER_FIELDS = [
  "email",
  "phoneNumber",
  "username"
];
const getFieldOfficerDetails = async (userId) => {
  const userData = await db.users.findOne({
    where: { Id: userId },
    attributes: { exclude: ["passwordHash"] },
    include: [
      {
        model: db.states,
        as: "state",
      },
      {
        model: db.roles,
        as: "role",
        attributes: ["Id", "name"],
      },
    ],
  });

  const user = await decryptUserFieldsForResponse({
    Id: userData?.Id,
    firstName: userData?.firstName,
    lastName: userData?.lastName,
    name: userData?.name,
    username: userData?.username,
    email: userData?.email,
    phoneNumber: userData?.phoneNumber,
    isActive: userData?.isActive,
    roleId: userData?.roleId,
    stateId: userData?.stateId,
    state: userData?.state?.name,
    districtId: userData?.districtId,
    blockId: userData?.blockId,
    role: userData?.role,
  });

  const userProjects = await db.userProjects.findAll({
    where: { userId },
    include: [
      {
        model: db.projectUnitDetails,
        as: "unitDetails",
        required: true,
        where: NOT_DROPPED_UNIT_WHERE,
        include: [
          {
            model: db.projects,
            as: "project",
            required: true,
            attributes: [],
            where: PMJVK_PROJECT_WHERE,
          },
          {
            model: db.states,
            as: "state",
            attributes: ["name"],
            required: false,
          },
          {
            model: db.districts,
            as: "district",
            attributes: ["name"],
            required: false,
          },
          {
            model: db.blocks,
            as: "block",
            attributes: ["name"],
            required: false,
          },
          {
            model: db.attachments,
            as: "attachments",
            where: {
              entityType: {
                [Op.in]: ["PROJECT_UNIT_IMAGE", "PROJECT_UNIT_VIDEO"],
              },
            },
            required: false,
            attributes: [
              "Id",
              "path",
              "entityType",
              "createdAt",
              "createdBy",
            ],
            include: [
              {
                model: db.users,
                as: "uploadedBy",
                attributes: ["Id", "name"],
                required: false,
              },
            ],
          },
        ],
      },
    ],
  });

  const projectsWithLastVisit = userProjects.map((up) => {
    const upJson = up.toJSON();

    const allAttachments = upJson?.unitDetails?.attachments || [];
    // Images stay in "attachments" (and drive lastVisitedDate) as before; videos go in "videos"
    const attachments = allAttachments.filter((a) => a.entityType !== "PROJECT_UNIT_VIDEO");
    const videos = allAttachments.filter((a) => a.entityType === "PROJECT_UNIT_VIDEO");

    const lastVisitedDate =
      attachments.length > 0
        ? attachments.reduce((latest, current) => {
          return new Date(current.createdAt) >
            new Date(latest)
            ? current.createdAt
            : latest;
        }, attachments[0].createdAt)
        : "";

    const withUploader = (attachment) => ({
      ...attachment,
      uploadedBy:
        attachment.uploadedBy?.name || null,
    });
    const attachmentsWithUploader = attachments.map(withUploader);
    const videosWithUploader = videos.map(withUploader);

    return {
      ...upJson,
      lastVisitedDate,
      unitDetails: {
        ...upJson.unitDetails,

        stateName:
          upJson.unitDetails?.state?.name || null,
        districtName:
          upJson.unitDetails?.district?.name || null,
        blockName:
          upJson.unitDetails?.block?.name || null,

        attachments: attachmentsWithUploader,
        videos: videosWithUploader,
      },
    };
  });

  return {
    user,
    projects: projectsWithLastVisit,
  };
};
const decryptUserFieldsForResponse = async (userRecord) => {
  const userData = userRecord?.toJSON ? userRecord.toJSON() : { ...userRecord };

  for (const field of SENSITIVE_USER_FIELDS) {
    const encryptedValue = userData[field];
    if (!encryptedValue) {
      continue;
    }

    if (typeof encryptedValue === "string" && encryptedValue.startsWith("eyJ")) {
      try {
        userData[field] = await decryptStringWithPrivateKey(
          encryptedValue,
          process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
        );
      } catch (error) {
        throw error;
      }
    }
  }

  return userData;
};

const exportAssignedProjects = async (userId, res) => {
  const BATCH_SIZE = 2000;

  const fileName = `Assigned_Projects_${userId}_${Date.now()}.xlsx`;
  const filePath = path.join(os.tmpdir(), fileName);

  try {
    console.log("========================================");
    console.log("Starting Assigned Projects Export");
    console.log("User ID:", userId);
    console.log("File:", filePath);
    console.log("========================================");

    // ----------------------------------------------------
    // Create Excel workbook
    // ----------------------------------------------------

    const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
      filename: filePath,
      useStyles: true,
    });

    const worksheet = workbook.addWorksheet("Assigned Projects");

    // ----------------------------------------------------
    // Excel columns
    // ----------------------------------------------------

    worksheet.columns = [
      {
        header: "Project ID",
        key: "unitCode",
        width: 25,
      },
      {
        header: "Project Name",
        key: "projectName",
        width: 40,
      },
      {
        header: "Status",
        key: "status",
        width: 20,
      },
      {
        header: "Is Functional",
        key: "isFunctional",
        width: 20,
      },
      {
        header: "Latitude",
        key: "lat",
        width: 20,
      },
      {
        header: "Longitude",
        key: "lng",
        width: 20,
      },
    ];

    // Header styling
    const headerRow = worksheet.getRow(1);

    headerRow.font = {
      bold: true,
    };

    headerRow.alignment = {
      vertical: "middle",
      horizontal: "center",
    };

    // ----------------------------------------------------
    // Batch processing
    // ----------------------------------------------------

    let offset = 0;
    let totalExported = 0;
    const cgoScope = await getCgoProjectScope(userId);

    while (true) {
      console.log(
        `Fetching records: offset=${offset}, limit=${BATCH_SIZE}`
      );

      const rows = await db.userProjects.findAll({
        where: {
          userId: userId,
          isActive:true
        },

        attributes: [
          "Id",
          "projectId",
          "status",
          "isFunctional",
        ],

        include: [
          {
            model: db.projectUnitDetails,
            as: "unitDetails",
            required: true,
            where: NOT_DROPPED_UNIT_WHERE,

            attributes: [
              "Id",
              "unitId",
              "unitCode",
              "lat",
              "lng",
            ],

            include: [
              {
                model: db.projects,
                as: "project",
                required: true,
                where: cgoScope.where,

                attributes: [
                  "Id",
                  "projectName",
                ],
              },
            ],
          },
        ],

        // ID is random alphanumeric.
        // It is only used for deterministic ordering.
        order: [["Id", "ASC"]],

        limit: BATCH_SIZE,
        offset: offset,

        // Important for large exports
        subQuery: false,
      });

      console.log(
        `Fetched ${rows.length} records`
      );

      // No more records
      if (rows.length === 0) {
        break;
      }

      // ----------------------------------------------------
      // Write batch to Excel
      // ----------------------------------------------------

      for (const row of rows) {
        const unitDetails = row.unitDetails;
        const project = unitDetails?.project;
        worksheet.addRow({
          unitCode: unitDetails.unitCode || "",

          projectName:
            project?.projectName || "",

          status:
            row.status || "",

          isFunctional:
            row.isFunctional === true
              ? "Yes"
              : row.isFunctional === false
                ? "No"
                : "",

          lat:
            unitDetails?.lat ?? "",

          lng:
            unitDetails?.lng ?? "",
        }).commit();
      }

      totalExported += rows.length;

      offset += rows.length;

      console.log(
        `Total records exported: ${totalExported}`
      );

      // ----------------------------------------------------
      // Last batch
      // ----------------------------------------------------

      if (rows.length < BATCH_SIZE) {
        break;
      }
    }

    // ----------------------------------------------------
    // Finish Excel
    // ----------------------------------------------------

    worksheet.commit();

    await workbook.commit();

    console.log(
      "Excel generation completed"
    );

    console.log(
      "Total records:",
      totalExported
    );

    // ----------------------------------------------------
    // Verify file
    // ----------------------------------------------------

    if (!fs.existsSync(filePath)) {
      throw new Error(
        "Excel file was not generated"
      );
    }

    const stats = fs.statSync(filePath);

    console.log(
      "Excel file size:",
      stats.size,
      "bytes"
    );

    // ----------------------------------------------------
    // Send file to browser
    // ----------------------------------------------------

    return res.download(
      filePath,
      `Assigned_Projects_${userId}.xlsx`,
      (error) => {
        // Delete temporary file after download
        fs.unlink(filePath, (unlinkError) => {
          if (unlinkError) {
            console.error(
              "Temporary file deletion error:",
              unlinkError
            );
          }
        });

        if (error) {
          console.error(
            "Excel download error:",
            error
          );
        } else {
          console.log(
            "Excel downloaded successfully"
          );
        }
      }
    );
  } catch (error) {
    console.error(
      "========================================"
    );

    console.error(
      "Assigned Projects Export Failed"
    );

    console.error(error);

    console.error(
      "========================================"
    );

    // Remove temporary file if generated
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch (unlinkError) {
        console.error(
          "Unable to remove temporary file:",
          unlinkError
        );
      }
    }

    throw error;
  }
};

const getProjectsByStatus = async (userId, query, protocol, host) => {
  const { status, geoTagged, sectorId, projectUniqueId, yearId } = query;

  if (!userId) {
    throw new Error("User not authenticated");
  }

  const BASE_URL = `${protocol}://${host}`;

  const userProjectWhere = { userId };
  const projectWhere = { ...(await getCgoProjectScope(userId)).where };
  const unitWhere = {};

  if (status && status.toLowerCase() !== "all") {
    const statusValue = status.toLowerCase();

    switch (statusValue) {
      case "proposal":
        projectWhere.isProposal = true;
        break;

      case "functional":
        userProjectWhere.isFunctional = true;
        userProjectWhere.status = "Completed";
        break;

      case "not functional":
        userProjectWhere.isFunctional = false;
        userProjectWhere.status = "Completed";
        break;

      default:
        userProjectWhere.status = status;
        break;
    }
  }

  if (geoTagged === "true") {
    unitWhere.lat = { [Op.ne]: null };
    unitWhere.lng = { [Op.ne]: null };
  } else if (geoTagged === "false") {
    unitWhere[Op.or] = [
      { lat: null },
      { lng: null },
    ];
  }


  if (sectorId) {
    projectWhere.sectorId = sectorId;
  }

  if (yearId) {
    projectWhere.yearApproval = yearId;
  }

  if (projectUniqueId) {
    projectWhere.projectUniqueId = projectUniqueId;
  }

  const projects = await db.userProjects.findAll({
    where: {
      ...userProjectWhere,
      isActive: true,
    },
    include: [
      {
        model: db.projectUnitDetails,
        as: "unitDetails",
        required: true,
        where: withNotDroppedUnit(unitWhere),
        include: [
          {
            model: db.projects,
            as: "project",
            required: true,
            where: projectWhere,
            include: [
              {
                model: db.projectSubTypes,
                as: "projectSubType",
              },
              // Projects created in the new portal leave the legacy stateName/districtName/
              // blockTownName text columns empty, so the names are read from the masters.
              { model: db.states, as: "state", required: false, attributes: ["name"] },
              { model: db.districts, as: "district", required: false, attributes: ["name"] },
              { model: db.blocks, as: "block", required: false, attributes: ["name"] },
              { model: db.sectors, as: "sector", required: false, attributes: ["name"] },
            ],
          },
          {
            model: db.states,
            as: "state",
            required: false,
            attributes: ["name"],
          },
          {
            model: db.districts,
            as: "district",
            required: false,
            attributes: ["name"],
          },
          {
            model: db.blocks,
            as: "block",
            required: false,
            attributes: ["name"],
          },
          {
            model: db.attachments,
            as: "attachments",
            where: {
              entityType: {
                [Op.in]: ["PROJECT_UNIT_IMAGE","PROJECT_UNIT_VIDEO"],
              },
            },
            required: false,
          }
        ],
      },
    ],

    order: [["createdAt", "DESC"]],
  });

  projects.forEach((userProject) => {
    // Include alias is "unitDetails" (userProjects.belongsTo projectUnitDetails)
    const unit = userProject.unitDetails;

    if (!unit) return;

    // Flat names placed right after blockId/districtId/stateId; drop the nested include objects
    const stateName = unit.state?.name || null;
    const districtName = unit.district?.name || null;
    const blockName = unit.block?.name || null;
    const ordered = {};
    for (const [key, value] of Object.entries(unit.dataValues)) {
      if (key === "state" || key === "district" || key === "block") continue;
      ordered[key] = value;
      if (key === "blockId") ordered.blockName = blockName;
      if (key === "districtId") ordered.districtName = districtName;
      if (key === "stateId") ordered.stateName = stateName;
    }
    unit.dataValues = ordered;

    if (unit.project) {
      const project = unit.project;
      const masterName = (key) => project[key]?.name || null;
      const legacyName = (key) => {
        const v = project.dataValues[key];
        return v && String(v).trim() !== "" ? v : null;
      };
      // Same keys as before; the master name wins, the legacy text column is the fallback.
      project.setDataValue("stateName", masterName("state") || legacyName("stateName"));
      project.setDataValue("districtName", masterName("district") || legacyName("districtName"));
      project.setDataValue("blockTownName", masterName("block") || legacyName("blockTownName"));
      project.setDataValue("sectorName", masterName("sector"));
      for (const key of ["state", "district", "block", "sector"]) {
        delete project.dataValues[key];
      }
    }

    const imageMap = {};
    const audioMap = {};
    const videoMap = {};

    unit.attachments?.forEach((att) => {
      if (!att?.path) return;

      const uploadIndex = att.path.indexOf("uploads");

      if (uploadIndex === -1) return;

      const publicUrl = `${BASE_URL}/${att.path
        .substring(uploadIndex)
        .replace(/\\/g, "/")}`;

      const date = new Date(att.createdAt)
        .toLocaleDateString("en-GB")
        .replace(/\//g, "-");

      if (att.attachmentType === "image") {
        if (!imageMap[date]) {
          imageMap[date] = [];
        }
        imageMap[date].push(publicUrl);
      }

      if (att.attachmentType === "audio") {
        if (!audioMap[date]) {
          audioMap[date] = [];
        }
        audioMap[date].push(publicUrl);
      }

      if (att.attachmentType === "video") {
        if (!videoMap[date]) {
          videoMap[date] = [];
        }
        videoMap[date].push(publicUrl);
      }
    });

    const imageAtt = Object.keys(imageMap).map((date) => ({
      date,
      images: imageMap[date],
    }));

    const audioAtt = Object.keys(audioMap).map((date) => ({
      date,
      audios: audioMap[date],
    }));

    const videoAtt = Object.keys(videoMap).map((date) => ({
      date,
      videos: videoMap[date],
    }));

    unit.setDataValue("imageAtt", imageAtt);
    unit.setDataValue("audioAtt", audioAtt);
    unit.setDataValue("videoAtt", videoAtt);
    // Raw attachments are kept: the app read them while imageAtt/videoAtt were never populated
  });

  return {
    geoTagged:
      geoTagged === "true"
        ? true
        : geoTagged === "false"
          ? false
          : null,
    status: status || "All",
    sectorId: sectorId || null,
    projectUniqueId: projectUniqueId || null,
    yearId: yearId || null,
    projects,
  };
};
const getStateProjectsByStatus = async (userId, query, protocol, host) => {
  const { status } = query;

  if (!userId) {
    throw new Error("User not authenticated");
  }

  const BASE_URL = `${protocol}://${host}`;

  // -----------------------------
  // Field Officers Status
  // -----------------------------
  if (status && status.toLowerCase() === "field officers") {
    const userData = await db.users.findOne({
      where: { Id: userId },
      include: [
        {
          model: db.states,
          as: "state",
        },
        {
          model: db.districts,
          as: "district"
        },
        {
          model: db.roles,
          as: "role",
          attributes: ["Id", "name"],
        },
      ],
    });
    const team = getOfficerTeamScope(userData);
    let fieldOfficers = [];

    if (team.level === "state") {
      fieldOfficers = await db.users.findAll({
        where: {
          stateId: userData?.state?.Id,
          ...team.extraWhere,
        },
        attributes: { exclude: ["passwordHash"] },
        include: [
          {
            model: db.roles,
            as: "role",
            where: {
              name: team.fieldOfficerRole,
            },
            required: true,
            attributes: ["Id", "name"],
          },
          {
            model: db.states,
            as: "state",
            attributes: ["name"],
          },
          {
            model: db.districts,
            as: "district",
            attributes: ["name"],
          },
          {
            model: db.blocks,
            as: "block",
            attributes: ["name"],
          },
        ],
      });
    }
    if (team.level === "district") {
      fieldOfficers = await db.users.findAll({
        where: {
          districtId: userData?.district?.Id,
          ...team.extraWhere,
        },
        attributes: { exclude: ["passwordHash"] },
        include: [
          {
            model: db.roles,
            as: "role",
            where: {
              name: team.fieldOfficerRole,
            },
            required: true,
            attributes: ["Id", "name"],
          },
          {
            model: db.states,
            as: "state",
            attributes: ["name"],
          },
          {
            model: db.districts,
            as: "district",
            attributes: ["name"],
          },
          {
            model: db.blocks,
            as: "block",
            attributes: ["name"],
          },
        ],
      });
    }

    const decryptedOfficers = await Promise.all(
      fieldOfficers.map(async (officer) => {
        const officerJson = officer.toJSON();

        const profilePath = officerJson.profilePath
          ? officerJson.profilePath.replace(
            "/home/sadmin/pmjvk-pms-backend",
            BASE_URL
          )
          : null;

        const decrypted = await decryptUserFieldsForResponse({
          Id: officerJson.Id,
          firstName: officerJson.firstName,
          lastName: officerJson.lastName,
          name: officerJson.name,
          username: officerJson.username,
          email: officerJson.email,
          phoneNumber: officerJson.phoneNumber,
          profilePath,
          isActive: officerJson.isActive,
          roleId: officerJson.roleId,
          stateId: officerJson.stateId,
          districtId: officerJson.districtId,
          blockId: officerJson.blockId,
        });

        return {
          ...decrypted,
          role: officerJson.role,
          stateName: officerJson.state?.name || null,
          districtName: officerJson.district?.name || null,
          blockName: officerJson.block?.name || null,
        };
      })
    );

    return {
      status: "Field Officers",
      fieldOfficers: decryptedOfficers,
    };
  }

  throw new Error("Invalid status");
};

const getAllAssignedProjects = async (
  userId,
  query,
  protocol,
  host
) => {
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
        model: db.projectUnitDetails,
        as: "unitDetails", // update alias if needed
        required: true,
        where: NOT_DROPPED_UNIT_WHERE,
        include: [
          {
            model: db.attachments,
            as: "attachments",
            where: {
              entityType: "PROJECT_UNIT_IMAGE"
            },
            required: false,
          },
          {
            model: db.projects,
            as: "project", // update alias if needed
            required: true,
            where: PMJVK_PROJECT_WHERE,
          },
        ],
      },
    ],
    order: [["createdAt", "DESC"]],
  });

  const BASE_URL = `${protocol}://${host}`;

  projects.forEach((userProject) => {
    const unit = userProject.projectUnitDetail;

    if (!unit) return;

    const imageAtt = [];
    const audioAtt = [];
    const videoAtt = [];

    unit.attachments?.forEach((att) => {
      if (!att?.path) return;

      const uploadIndex = att.path.indexOf("uploads");

      if (uploadIndex === -1) return;

      const publicUrl = `${BASE_URL}/${att.path
        .substring(uploadIndex)
        .replace(/\\/g, "/")}`;

      if (att.attachmentType === "image") {
        imageAtt.push(publicUrl);
      }

      if (att.attachmentType === "audio") {
        audioAtt.push(publicUrl);
      }

      if (att.attachmentType === "video") {
        videoAtt.push(publicUrl);
      }
    });

    unit.setDataValue("imageAtt", imageAtt);
    unit.setDataValue("audioAtt", audioAtt);
    unit.setDataValue("videoAtt", videoAtt);

    delete unit.dataValues.attachments;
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

// Roll a project's unit counts up from its units (deleted and dropped units are ignored).
// Each unit falls in exactly one bucket. The project status is derived from these counts elsewhere.
const classifyUnitStatus = (unit) => {
  const nigrani = String(unit.nigraniCurrentStatus || "").toLowerCase();
  if (Number(unit.noOfUnitsFunctional || 0) > 0 || nigrani === "functional") return "functional";
  if (Number(unit.noOfUnitsCompletedNotFunctional || 0) > 0) return "completedNotFunctional";
  if (Number(unit.noOfUnitsCompleted || 0) > 0 || nigrani === "completed") return "completed";
  if (Number(unit.noOfUnitsWorkInProgress || 0) > 0 || nigrani === "wip") return "wip";
  return "notStarted";
};

const syncParentProjectUnitCounts = async (parentProjectId) => {
  if (!parentProjectId) return null;

  const units = await db.projectUnitDetails.findAll({
    where: {
      projectId: parentProjectId,
      [Op.or]: [{ isDeleted: 0 }, { isDeleted: null }],
    },
    attributes: [
      "Id",
      "droppedUnit",
      "nigraniCurrentStatus",
      "noOfUnitsCompleted",
      "noOfUnitsCompletedNotFunctional",
      "noOfUnitsFunctional",
      "noOfUnitsWorkInProgress",
    ],
    raw: true,
  });

  const activeUnits = units.filter((u) => Number(u.droppedUnit || 0) === 0);
  if (activeUnits.length === 0) return null;

  const statuses = activeUnits.map(classifyUnitStatus);

  // One unit row = one unit (the upload sets the unit flags to 0/1).
  const count = (bucket) => statuses.filter((s) => s === bucket).length;
  const functionalCount = count("functional");
  const projectUpdate = {
    unitsCompleted: count("completed"),
    unitsFunctional: functionalCount,
    completedFunctionalUnits: functionalCount,
    completedNotFunctionalUnits: count("completedNotFunctional"),
    workInProgressUnits: count("wip"),
    unitsNotStarted: count("notStarted"),
  };

  await db.projects.update(projectUpdate, { where: { Id: parentProjectId } });
  return projectUpdate;
};

const uploadMilestoneFiles = async (files, req) => {
  const { projectId, projectStatus, lat, lng, progress, remarks } = req.body;
  const userId = req.user?.userId;

  if (!userId) throw new Error("User is required");
  if (!projectId) throw new Error("projectId is required");
  if (!files || Object.keys(files).length === 0) throw new Error("No files uploaded");

  // Single lookup — used for file-server folder naming AND lat/lng skip check
  const projectUnitDetail = await db.projectUnitDetails.findOne({
    where: { Id: projectId },
    include: { model: db.projects, as: "project" },
  });
  if (!projectUnitDetail) throw new Error("Project not found");
  const projectUniqueId = projectUnitDetail.project.projectUniqueId; // e.g. DLSK20120011

  const extractGps = async (buffer) => {
    try {
      const gps = await exifr.gps(buffer);
      if (gps) return { lat: gps.latitude, lng: gps.longitude };
    } catch (err) {
      console.error("EXIF GPS extraction failed:", err.message);
    }
    return { lat: null, lng: null };
  };

  // -----------------------------
  // Extract EXIF GPS per image (from buffer, before forwarding)
  // -----------------------------
  const imageGpsMap = new Map(); // originalname -> { lat, lng }
  if (files.image) {
    for (const file of files.image) {
      imageGpsMap.set(file.originalname, await extractGps(file.buffer));
    }
  }

  // -----------------------------
  // Forward all files to file-server microservice
  // -----------------------------
  const formData = new FormData();
  formData.append("location", "pms");
  formData.append("keys", JSON.stringify([projectUniqueId])); // must be BEFORE file fields

  const allFiles = [
    ...(files.image || []),
    ...(files.audio || []),
    ...(files.video || []),
  ];

  allFiles.forEach((file) => {
    formData.append(file.fieldname, file.buffer, {
      filename: file.originalname,
      contentType: file.mimetype,
    });
  });

  let uploadedFiles = [];
  try {
    const response = await axios.post(`${FILE_SERVER_URL}/uploadFiles`, formData, {
      headers: formData.getHeaders(),
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
    });
    uploadedFiles = response.data.files; // [{ fieldname, originalname, path }]
  } catch (err) {
    console.error("File server upload failed:", err.message);
    throw new Error("Failed to upload files to file server");
  }

  // -----------------------------
  // Build attachments using returned paths + EXIF gps
  // -----------------------------
  const attachments = uploadedFiles.map((f) => {
    const base = {
      entityId: projectId,
      path: f.path, // e.g. /uploads/pms/DLSK20120011/Image/169...jpg
      createdBy: userId,
      updatedBy: userId,
      remarks,
      status: projectStatus,
      progress,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    if (f.fieldname === "image") {
      const gps = imageGpsMap.get(f.originalname) || { lat: null, lng: null };
      return { ...base, entityType: "PROJECT_UNIT_IMAGE", attachmentType: "image", lat: gps.lat, lng: gps.lng };
    }
    if (f.fieldname === "audio") {
      return { ...base, entityType: "PROJECT_UNIT_AUDIO", attachmentType: "audio" };
    }
    if (f.fieldname === "video") {
      return { ...base, entityType: "PROJECT_UNIT_VIDEO", attachmentType: "video" };
    }
    return base;
  });

  let savedAttachments = [];

  if (attachments.length > 0) {
    savedAttachments = await db.attachments.bulkCreate(attachments, { returning: true });
  }

  // -----------------------------
  // Update Project Details — skip lat/lng if already set
  // -----------------------------
  const projectUpdateData = {
  isNigrani: 1,
  isGeotagged: 1,
    };

    // A unit has exactly one status: clear the other status flags when setting a new one,
    // otherwise the unit is counted twice on the dashboard (e.g. WIP + Not Started).
    const CLEARED_STATUS_FLAGS = {
      noOfUnitsCompleted: 0,
      noOfUnitsFunctional: 0,
      noOfUnitsCompletedNotFunctional: 0,
      noOfUnitsWorkInProgress: 0,
      noOfUnitsNotStarted: 0,
    };

    if (projectStatus === "In Progress") {
      Object.assign(projectUpdateData, CLEARED_STATUS_FLAGS);
      projectUpdateData.nigraniCurrentStatus = "wip";
      projectUpdateData.noOfUnitsWorkInProgress = 1;
    }

    if (projectStatus === "Completed") {
      projectUpdateData.nigraniCurrentStatus = "completed";
      // Already Functional / Completed-Not-Functional is a completed state: keep it.
      const alreadyCompleted =
        Number(projectUnitDetail.noOfUnitsFunctional) === 1 ||
        Number(projectUnitDetail.noOfUnitsCompletedNotFunctional) === 1;
      if (!alreadyCompleted) {
        Object.assign(projectUpdateData, CLEARED_STATUS_FLAGS);
        projectUpdateData.noOfUnitsCompleted = 1;
      } else {
        projectUpdateData.noOfUnitsWorkInProgress = 0;
        projectUpdateData.noOfUnitsNotStarted = 0;
        projectUpdateData.noOfUnitsCompleted = 0;
      }
    }

    if (projectStatus === "Not Started") {
      Object.assign(projectUpdateData, CLEARED_STATUS_FLAGS);
      projectUpdateData.nigraniCurrentStatus = "notStarted";
      projectUpdateData.noOfUnitsNotStarted = 1;
    }
  if (!(projectUnitDetail.lat && projectUnitDetail.lng)) {
    if (lat) projectUpdateData.lat = lat;
    if (lng) projectUpdateData.lng = lng;
  }
  await db.projectUnitDetails.update(projectUpdateData, { where: { Id: projectId } });

  // Unit status changed: recompute the parent project's unit counts from all of its units
  await syncParentProjectUnitCounts(projectUnitDetail.projectId);

  const allowedStatuses = ["In Progress", "Completed", "Not Started"];
  if (projectStatus && allowedStatuses.includes(projectStatus)) {
    await db.userProjects.update({ status: projectStatus }, { where: { projectId: projectId } });
  }

  await invalidateProjectCaches();

  return savedAttachments;
};

const uploadMilestoneFiles1 = async (files, req) => {
  const { projectId, projectStatus, lat, lng, progress, remarks } = req.body;
  const userId = req.user?.userId;

  if (!userId) throw new Error("User is required");
  if (!projectId) throw new Error("projectId is required");
  if (!files || Object.keys(files).length === 0) throw new Error("No files uploaded");

  const projectUnitDetail = await db.projectUnitDetails.findOne({
    where: { Id: projectId },
    include: { model: db.projects, as: "project" },
  });
  if (!projectUnitDetail) throw new Error("Project not found");
  const projectUniqueId = projectUnitDetail.project.projectUniqueId;

  const extractGps = async (buffer) => {
    try {
      const gps = await exifr.gps(buffer);
      if (gps) return { lat: gps.latitude, lng: gps.longitude };
    } catch (err) {
      console.error("EXIF GPS extraction failed:", err.message);
    }
    return { lat: null, lng: null };
  };

  const imageGpsMap = new Map();
  if (files.image) {
    for (const file of files.image) {
      imageGpsMap.set(file.originalname, await extractGps(file.buffer));
    }
  }

  const formData = new FormData();
  formData.append("location", "pms");
  formData.append("keys", JSON.stringify([projectUniqueId]));

  const allFiles = [
    ...(files.image || []),
    ...(files.audio || []),
    ...(files.video || []),
  ];

  allFiles.forEach((file) => {
    formData.append(file.fieldname, file.buffer, {
      filename: file.originalname,
      contentType: file.mimetype,
    });
  });

  let uploadedFiles = [];
  try {
    const response = await axios.post(`${FILE_SERVER_URL}/uploadFiles`, formData, {
      headers: formData.getHeaders(),
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
    });
    uploadedFiles = response.data.files;
  } catch (err) {
    console.error("File server upload failed:", err.message);
    throw new Error("Failed to upload files to file server");
  }

  const attachments = uploadedFiles.map((f) => {
    const base = {
      entityId: projectId,
      path: f.path,
      createdBy: userId,
      updatedBy: userId,
      remarks,
      status: projectStatus,
      progress,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    if (f.fieldname === "image") {
      const gps = imageGpsMap.get(f.originalname) || { lat: null, lng: null };
      return { ...base, entityType: "PROJECT_UNIT_IMAGE", attachmentType: "image", lat: gps.lat, lng: gps.lng };
    }
    if (f.fieldname === "audio") {
      return { ...base, entityType: "PROJECT_UNIT_AUDIO", attachmentType: "audio" };
    }
    if (f.fieldname === "video") {
      return { ...base, entityType: "PROJECT_UNIT_VIDEO", attachmentType: "video" };
    }
    return base;
  });

  let savedAttachments = [];
  if (attachments.length > 0) {
    savedAttachments = await db.attachments.bulkCreate(attachments, { returning: true });
  }

  const projectUpdateData = { isNigrani: 1, isGeotagged: 1 };
  if (!(projectUnitDetail.lat && projectUnitDetail.lng)) {
    if (lat) projectUpdateData.lat = lat;
    if (lng) projectUpdateData.lng = lng;
  }
  await db.projectUnitDetails.update(projectUpdateData, { where: { Id: projectId } });

  const allowedStatuses = ["In Progress", "Completed", "Not Started"];
  if (projectStatus && allowedStatuses.includes(projectStatus)) {
    await db.userProjects.update({ status: projectStatus }, { where: { projectId: projectId } });
  }

  await invalidateProjectCaches();

  // =========================================================
  // Photo validation — with full diagnostic logging
  // =========================================================
  const imageAttachments = savedAttachments.filter(
    (a) => a.attachmentType === "image"
  );

  let validationByAttachmentId = {};

  if (imageAttachments.length > 0) {
    const validateUrl = `${process.env.PHOTO_VALIDATION_URL}/v1/photos/validate`;
    const validatePayload = {
      attachment_ids: imageAttachments.map((a) => String(a.Id)),
      unit_id: projectId || String(projectId),
      unit_code: `${projectUnitDetail.unitCode}`,
      progress_pct: progress !== undefined ? Number(progress) : undefined,
    };

    // TEMP diagnostics — remove once working
    console.log("PHOTO_VALIDATION_URL raw:", JSON.stringify(process.env.PHOTO_VALIDATION_URL));
    console.log("Validate URL:", JSON.stringify(validateUrl));
    console.log("Validate payload:", JSON.stringify(validatePayload));

    try {
      const validateRes = await axios.post(validateUrl, validatePayload, {
        headers: { "Content-Type": "application/json" },
      });

      console.log("Validate API response:", JSON.stringify(validateRes.data));

      const photos = validateRes.data?.photos || [];
      photos.forEach((p) => {
        validationByAttachmentId[p.attachment_id] = {
          attachment_id: p.attachment_id,
          verdict: p.verdict,
          suspicious: p.suspicious,
          reason_messages: p.reason_messages,
        };
      });
    } catch (err) {
      // This is the important part — err.message alone hides the real cause
      console.error("Photo validation API failed:");
      console.error("  code:", err.code);
      console.error("  message:", err.message);
      console.error("  status:", err.response?.status);
      console.error("  response data:", JSON.stringify(err.response?.data));
      console.error("  request URL used:", err.config?.url);
    }
  }

  const savedAttachmentsWithValidation = savedAttachments.map((a) => {
    const plain = a.toJSON ? a.toJSON() : a;
    const validation = validationByAttachmentId[String(plain.Id)];
    return validation ? { ...plain, validation } : plain;
  });

  return savedAttachmentsWithValidation;
};

const updateProposalLatLng = async (body, res) => {
  const { projectId, lat, lng } = body;

  if (!projectId) return resErrorOccured(res, { message: "Project ID is required" });
  if (!lat) return resErrorOccured(res, { message: "Latitude is required" });
  if (!lng) return resErrorOccured(res, { message: "Longitude is required" });

  const project = await db.projectUnitDetails.findOne({ where: { Id: projectId } });
  if (!project) return resErrorOccured(res, { message: "Project not found" });

  await project.update({ lat, lng });
  await invalidateProjectCaches();

  return { success: true }; // ← flag
};

const updateFunctionality = async (req, files, res) => {
  const transaction = await db.sequelize.transaction();

  try {
    const { projectId, lat, lng } = req.body;
    const userId = req.user?.userId;

    let { isFunctional } = req.body;

    if (isFunctional === "true") {
      isFunctional = true;
    } else if (isFunctional === "false") {
      isFunctional = false;
    }

    if (!projectId) {
      await transaction.rollback();
      return resErrorOccured(res, { message: "Project ID is required" });
    }

    if (typeof isFunctional !== "boolean") {
      await transaction.rollback();
      return resErrorOccured(res, {
        message: "Functionality is required",
      });
    }

    const projectUnit = await db.projectUnitDetails.findOne({
      where: { Id: projectId },
      include: {
        model: db.projects,
        as: "project",
        attributes: ["projectUniqueId"],
      },
      transaction,
    });

    if (!projectUnit) {
      await transaction.rollback();
      return resErrorOccured(res, { message: "Project not found" });
    }

    const projectUniqueId = projectUnit.project.projectUniqueId;

    let uploadedVideoPath = null;

    // -----------------------------
    // Upload video to File Server
    // -----------------------------
    if (files?.video?.length) {
      try {
        const formData = new FormData();

        formData.append("location", "pms");
        formData.append("keys", JSON.stringify([projectUniqueId]));

        const video = files.video[0];

        formData.append("video", video.buffer, {
          filename: video.originalname,
          contentType: video.mimetype,
        });

        const response = await axios.post(
          `${FILE_SERVER_URL}/uploadFiles`,
          formData,
          {
            headers: formData.getHeaders(),
            maxBodyLength: Infinity,
            maxContentLength: Infinity,
          }
        );

        uploadedVideoPath = response.data.files[0].path;
      } catch (err) {
        await transaction.rollback();
        console.error("Video upload failed:", err.response?.data || err.message);
        return resErrorOccured(res, {
          message: "Failed to upload video.",
        });
      }
    }

    // -----------------------------
    // Update Project Details — skip lat/lng if already set (same rule as uploadMilestoneFiles)
    // -----------------------------
    const projectUnitUpdateData = {
      isNigrani: 1,
      isGeotagged: 1,
      noOfUnitsFunctional: isFunctional ? 1 : 0,
      noOfUnitsCompletedNotFunctional: isFunctional ? 0 : 1,
      noOfUnitsCompleted: 0,
      // Functional / not-functional is a completed state: clear the other status flags
      // so the unit is not also counted as WIP / Not Started.
      noOfUnitsWorkInProgress: 0,
      noOfUnitsNotStarted: 0,
    };
    if (!(projectUnit.lat && projectUnit.lng)) {
      if (lat) projectUnitUpdateData.lat = lat;
      if (lng) projectUnitUpdateData.lng = lng;
    }
    await projectUnit.update(projectUnitUpdateData, { transaction });

    // -----------------------------
    // Update User Project
    // -----------------------------
    await db.userProjects.update(
      {
        isFunctional,
      },
      {
        where: { projectId },
        transaction,
      }
    );

    // -----------------------------
    // Save Attachment
    // -----------------------------
    if (uploadedVideoPath) {
      await db.attachments.create(
        {
          entityId: projectId,
          entityType: "PROJECT_UNIT_VIDEO",
          attachmentType: "video",
          path: uploadedVideoPath,
          remarks: "",
          lat:lat,
          lng:lng,
          progress: "100",
          status: "Completed",
          createdBy: userId,
          updatedBy: userId,
        },
        { transaction }
      );
    }

    await transaction.commit();

    await invalidateProjectCaches();

    return {
      success: true,
      message: "Project functionality updated successfully.",
    };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};
const projectsNotVisited = async (userId) => {
  // Same project scope as the dashboard's "not visited" count, so list and count agree.
  const cgoScope = await getCgoProjectScope(userId);
  const query = `
  SELECT DISTINCT pud."Id"
  FROM "userProjects" up
  INNER JOIN "projectUnitDetails" pud
    ON pud."Id" = up."projectId" AND ${NOT_DROPPED_UNIT_SQL}
  INNER JOIN "projects" p ON p."Id" = pud."projectId" AND ${cgoScope.sql}
  LEFT JOIN (
      SELECT
          a."entityId" AS "projectUnitDetailsId",
          MAX(a."createdAt") AS "lastVisit"
      FROM attachments a
      WHERE a."entityType" = 'PROJECT_UNIT_IMAGE'
      GROUP BY a."entityId"
  ) visits
      ON visits."projectUnitDetailsId" = up."projectId"
  WHERE up."userId" = :userId
  AND up."isActive" = true
    AND (
        visits."lastVisit" IS NULL
        OR visits."lastVisit" < NOW() - INTERVAL '3 months'
    )
`;

  const projectIds = await db.sequelize.query(query, {
    replacements: { userId, ...cgoScope.replacements },
    type: db.Sequelize.QueryTypes.SELECT,
  });

  const projects = await db.projectUnitDetails.findAll({
    where: {
      Id: projectIds.map((p) => p.Id),
    },
    include: [
      {
        model: db.projects,
        as: "project"
      },
      {
        model: db.attachments,
        as: "attachments",
        required: false,
        where: {
          entityType: "PROJECT_UNIT_IMAGE",
        },
      },
    ],
  });

  return {
    count: projects.length,
    projects,
  };
};

const saveUnitQuestionnaire = async (unitId, body) => {
  const unit = await db.projectUnitDetails.findByPk(unitId, {
    attributes: ["Id"],
  });
  if (!unit) {
    throw new Error("Unit not found");
  }

  const payload = body === undefined ? {} : body;
  await db.projectUnitDetails.update(
    { submittedQuestionnaire: payload },
    { where: { Id: unitId } }
  );
  return payload;
};

const getUnitQuestionnaire = async (unitId) => {
  const unitDetails = await db.projectUnitDetails.findOne({
    where: { Id: unitId },
    include: [
      {
        model: db.states,
        as: "state",
        attributes: ["name"],
        required: false,
      },
      {
        model: db.districts,
        as: "district",
        attributes: ["name"],
        required: false,
      },
      {
        model: db.blocks,
        as: "block",
        attributes: ["name"],
        required: false,
      },
      {
        model: db.projects,
        as: "project",
        attributes: ["projectUniqueId", "projectName"],
        required: false,
        include: [
          {
            model: db.sectors,
            as: "sector",
            attributes: ["name"],
            required: false,
          },
          {
            model: db.projectTypes,
            as: "projectType",
            attributes: ["name"],
            required: false,
          },
          {
            model: db.projectSubTypes,
            as: "projectSubType",
            attributes: ["name"],
            required: false,
          },
        ],
      },
    ],
  });

  if (!unitDetails) {
    throw new Error("Unit not found");
  }

  const stored =
    unitDetails.submittedQuestionnaire &&
      typeof unitDetails.submittedQuestionnaire === "object" &&
      !Array.isArray(unitDetails.submittedQuestionnaire)
      ? unitDetails.submittedQuestionnaire
      : {};

  const [
    state,
    district,
    blockTown,
    sector,
    projectType,
  ] = await Promise.all([
    userService.decryptFieldIfEncrypted(unitDetails?.state?.name || null),
    userService.decryptFieldIfEncrypted(unitDetails?.district?.name || null),
    userService.decryptFieldIfEncrypted(unitDetails?.block?.name || null),
    userService.decryptFieldIfEncrypted(unitDetails?.project?.sector?.name || null),
    userService.decryptFieldIfEncrypted(unitDetails?.project?.projectType?.name || null),
  ]);

  const payload = {
    ...stored,
    state: state || null,
    district: district || null,
    "block/town": blockTown || null,
    projectUniqueId: unitDetails?.project?.projectUniqueId || null,
    unitCode: unitDetails?.unitCode || null,
    projectName: unitDetails?.project?.projectName || null,
    sector: sector || null,
    projectType: projectType || null,
    dateOfCompletion: null,
    responsibleDepartment: null,
    latitude: unitDetails?.lat ?? null,
    longitude: unitDetails?.lng ?? null,
    blockTown: blockTown || null,
    pmjvkProjectId: unitDetails?.project?.projectUniqueId || null,
    subSectorProjectType: unitDetails?.project?.projectSubType?.name || null,
    projectSubType: unitDetails?.project?.projectSubType?.name || null,
    geoCoordinates: unitDetails?.lat && unitDetails?.lng ? `${unitDetails?.lat},${unitDetails?.lng}` : null,
  };

  if (unitDetails?.project?.sector?.name === "Health") {
    payload.bedOccupancyPercentage = null;
  }
  if (unitDetails?.project?.sector?.name === "Education") {
    payload.occupancyPercentage = null;
  }

  return payload;
};

const questionnaireData = require("../data/questionnaireData/questionnaireData.json");

const formatQuestionnaireAnswer = (value) => {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
};

const exportUnitQuestionnaireExcel = async (unitId) => {
  const unitDetails = await db.projectUnitDetails.findOne({
    where: { Id: unitId },
    attributes: ["unitCode", "submittedQuestionnaire"],
    include: [
      {
        model: db.projects,
        as: "project",
        attributes: ["Id"],
        required: false,
        include: [
          {
            model: db.projectSubTypes,
            as: "projectSubType",
            attributes: ["name"],
            required: false,
          },
        ],
      },
    ],
  });

  if (!unitDetails) {
    throw new Error("Unit not found");
  }

  const storedQuestionnaire = unitDetails.submittedQuestionnaire;
  if (
    !storedQuestionnaire ||
    typeof storedQuestionnaire !== "object" ||
    Array.isArray(storedQuestionnaire) ||
    Object.keys(storedQuestionnaire).length === 0
  ) {
    throw new Error("Questionnaire not submitted or questionnaire is empty");
  }

  const submittedQuestionnaire = await getUnitQuestionnaire(unitId);

  const unitCode = unitDetails.unitCode || unitId;
  const subTypeName = unitDetails.project?.projectSubType?.name;
  if (!subTypeName) {
    throw new Error("Project sub type not found");
  }

  const subTypeKey = String(subTypeName).toLowerCase().trim();
  const questionnaireName =
    questionnaireData.subTypeToQuestionnaireName?.[subTypeKey];
  if (!questionnaireName) {
    throw new Error(`No questionnaire mapped for sub type: ${subTypeName}`);
  }

  const questionnaire = questionnaireData.questionnaires.find(
    (entry) => entry.questionnaireName === questionnaireName
  );
  if (!questionnaire) {
    throw new Error(`Questionnaire not found: ${questionnaireName}`);
  }

  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("Questionnaire");
  const title = `${unitCode} - Submitted Questionnaire`;

  worksheet.mergeCells("A1:B1");
  worksheet.getCell("A1").value = title;
  worksheet.getCell("A1").font = { bold: true, size: 14 };
  worksheet.getCell("A1").alignment = { vertical: "middle", horizontal: "left" };

  worksheet.addRow([]);
  worksheet.addRow(["Question", "Answer"]);
  worksheet.getRow(3).font = { bold: true };

  questionnaire.fields.forEach((field) => {
    worksheet.addRow([
      field.label || "",
      formatQuestionnaireAnswer(submittedQuestionnaire[field.name]),
    ]);
  });

  worksheet.columns = [{ width: 55 }, { width: 35 }];

  const buffer = await workbook.xlsx.writeBuffer();
  const safeUnitCode = String(unitCode).replace(/[^\w.-]+/g, "_");

  return {
    buffer,
    fileName: `${safeUnitCode}_Submitted_Questionnaire.xlsx`,
    contentType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  };
};

module.exports = {
    getCgoProjectScope,
    getDashboardData,
    getProjectsByStatus,
    getAllAssignedProjects,
    uploadMilestoneFiles,
    updateProposalLatLng,
    projectsNotVisited,
    getFieldOfficerDetails,
    getStateDashboardData,
    getStateProjectsByStatus,
    updateFunctionality,
    exportAssignedProjects,
    saveUnitQuestionnaire,
    getUnitQuestionnaire,
    exportUnitQuestionnaireExcel,
    uploadMilestoneFiles1
};
