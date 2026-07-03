const db = require("../models");
//const db = require("../db/index2");
const { Op ,QueryTypes} = require("sequelize");
const { resFound, resNotFound, resErrorOccured } = require("../utils/response");
const {
  encryptStringWithPublicKey,
  decryptStringWithPrivateKey,
} = require("../utils/crypto");
const userService = require("./userService");
const path = require("path");
const { invalidateProjectCaches } = require("../utils/cacheInvalidation");

// const getDashboardData = async (req,userId) => {

//   const baseUrl = `${req.protocol}://${req.get("host")}`;
//     // Total Assigned (All records of user)
//     const totalAssigned = await db.userProjects.count({
//         where: { userId },
//     });

//     const totalAssignedProposals = await db.userProjects.count({
//     where: { userId },
//     include: [
//         {
//             model: db.projects,
//             required: true,
//             where: { isProposal: true }
//         }
//     ]
// });

//     const inProgress = await db.userProjects.count({
//         where: { userId, status: "In Progress" },
//     });

//     const notStarted = await db.userProjects.count({
//         where: { userId, status: "Assigned" },
//     });

//     const totalCompleted = await db.userProjects.count({
//         where: { userId, status: "Completed" },
//     });

//     const geoTagged = await db.userProjects.count({
//         where: { userId },
//         include: [
//             {
//                 model: db.projects,
//                 required: true,
//                 where: {
//                     lat: { [Op.ne]: null },
//                     lng: { [Op.ne]: null },
//                 },
//             },
//         ],
//     });

//     const nonGeoTagged = await db.userProjects.count({
//         where: { userId },
//         include: [
//             {
//                 model: db.projects,
//                 required: true,
//                 where: {
//                     [Op.or]: [{ lat: null }, { lng: null }],
//                 },
//             },
//         ],
//     });

//     // Fetch user object
//     const userData = await db.users.findOne({
//         where: { Id: userId },
//         attributes: { exclude: ["passwordHash"] }, // optional security
//     });

//     const profilePath = userData.profilePath
//     ? userData.profilePath.replace(
//         "/home/sadmin/pmjvk-pms-backend",
//         baseUrl
//       )
//     : null;
    
//      const user = await decryptUserFieldsForResponse({
//             Id: userData.Id,
//             firstName: userData.firstName,
//             lastName: userData.lastName,
//             name: userData.name,
//             username: userData.username,
//             email: userData.email,
//             phoneNumber: userData.phoneNumber,
//             isActive: userData.isActive,
//             roleId: userData.roleId,
//             stateId: userData.stateId,
//             districtId: userData.districtId,
//             blockId: userData.blockId,
//             profilePath,
//           });
//     return {
//         user,
//         totalAssigned,
//         totalAssignedProposals,
//         inProgress,
//         notStarted,
//         totalCompleted,
//         geoTagged,
//         nonGeoTagged,
//     };
// };



const getDashboardData = async (req, userId) => {
  const baseUrl = `${req.protocol}://${req.get("host")}`;

  const totalAssigned = await db.userProjects.count({
    where: { userId },
  });
console.log("totla----------",totalAssigned)
  // const totalAssignedProposals = await db.userProjects.count({
  //   where: { userId },
  //   include: [
  //     {
  //       model: db.projectUnitDetails,
  //       required: true,
  //       where: { isProposal: true },
  //     },
  //   ],
  // });

  const totalAssignedProposals = await db.userProjects.count({
  where: { userId },
  include: [
    {
      model: db.projectUnitDetails,
      as:"unitDetails",
      required: true,
      include: [
        {
          model: db.projects,
          as:"project",
          required: true,
          where: {
            isProposal: true,
          },
        },
      ],
    },
  ],
});

  const inProgress = await db.userProjects.count({
    where: { userId, status: "In Progress" },
  });

  const notStarted = await db.userProjects.count({
    where: { userId, status: "Not Started" },
  });

  const totalCompleted = await db.userProjects.count({
    where: { userId, status: "Completed" },
  });

  const geoTagged = await db.userProjects.count({
    where: { userId },
    include: [
      {
        model: db.projectUnitDetails,
        as:"unitDetails",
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
       model: db.projectUnitDetails,
        as:"unitDetails",
        required: true,
        where: {
          [Op.or]: [{ lat: null }, { lng: null }],
        },
      },
    ],
  });

  // Projects not visited for more than 3 months
 const notVisitedResult = await db.sequelize.query(
  `
  SELECT COUNT(DISTINCT up."projectId") AS count
  FROM "userProjects" up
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
    AND (
      visits."lastVisit" IS NULL
      OR visits."lastVisit" < NOW() - INTERVAL '3 months'
    )
  `,
  {
    replacements: { userId },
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
      attributes:["Id","name"]
    }
  ]
});
let totalAssignedFieldOfficers = 0;
if(userData?.role.name == 'State Officer'){
 totalAssignedFieldOfficers = await db.users.count({
  where: {
    stateId: userData?.state?.Id
  },
  include: {
    model: db.roles,
    as: "role",
    where: {
      name: "Field Officer"
    },
    required: true
  }
});
}
if(userData?.role.name == 'District Officer'){
 totalAssignedFieldOfficers = await db.users.count({
  where: {
    districtId: userData?.district?.Id
  },
  include: {
    model: db.roles,
    as: "role",
    where: {
      name: "Field Officer"
    },
    required: true
  }
});
}
let fieldOfficersNotVisited = [];

if (userData?.role?.name === 'State Officer') {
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
      Id: {
        [Op.notIn]: activeIds.length > 0 ? activeIds : ['']
      }
    },
    attributes: ['Id', 'firstName', 'lastName', 'name', 'username', 'email', 'phoneNumber'],
    include: {
      model: db.roles,
      as: 'role',
      where: {
        name: 'Field Officer'
      },
      required: true,
      attributes: []
    }
  });

  fieldOfficersNotVisited = await Promise.all(
    rawOfficers.map((officer) => decryptUserFieldsForResponse(officer.toJSON()))
  );
}

  console.log("userData---------",userData)

  const profilePath = userData?.profilePath
    ? userData?.profilePath.replace(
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
    state:userData?.state?.name,
    districtId: userData?.districtId,
    blockId: userData?.blockId,
    profilePath,
  });

  return {
    user,
    totalAssigned,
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

const getStateDashboardData = async (req, userId) => {
  const baseUrl = `${req.protocol}://${req.get("host")}`;

  const totalAssigned = await db.userProjects.count({
    where: { userId },
  });

  const inProgress = await db.userProjects.count({
    where: { userId, status: "In Progress" },
  });

  const notStarted = await db.userProjects.count({
    where: { userId, status: "Not Started" },
  });

  const totalCompleted = await db.userProjects.count({
    where: { userId, status: "Completed" },
  });

  const geoTagged = await db.userProjects.count({
    where: { userId },
    include: [
      {
        model: db.projectUnitDetails,
        as: "unitDetails",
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
        model: db.projectUnitDetails,
        as: "unitDetails",
        required: true,
        where: {
          [Op.or]: [{ lat: null }, { lng: null }],
        },
      },
    ],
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

  let totalAssignedFieldOfficers = 0;

  if (userData?.role?.name === "State Officer") {
    totalAssignedFieldOfficers = await db.users.count({
      where: {
        stateId: userData?.state?.Id,
      },
      include: {
        model: db.roles,
        as: "role",
        where: {
          name: "Field Officer",
        },
        required: true,
      },
    });
  }
if(userData?.role.name == 'District Officer'){
 totalAssignedFieldOfficers = await db.users.count({
  where: {
    districtId: userData?.district?.Id
  },
  include: {
    model: db.roles,
    as: "role",
    where: {
      name: "Field Officer"
    },
    required: true
  }
});
}
  let fieldOfficersNotVisited = [];

  if (userData?.role?.name === "State Officer") {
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
          where: { name: "Field Officer" },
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
            model: db.attachments,
            as: "attachments",
            where: {
              entityType: "PROJECT_UNIT_IMAGE",
            },
            required: false,
            attributes: [
              "Id",
              "path",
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

    const attachments = upJson?.unitDetails?.attachments || [];

    const lastVisitedDate =
      attachments.length > 0
        ? attachments.reduce((latest, current) => {
            return new Date(current.createdAt) >
              new Date(latest)
              ? current.createdAt
              : latest;
          }, attachments[0].createdAt)
        : "";

    const attachmentsWithUploader = attachments.map(
      (attachment) => ({
        ...attachment,
        uploadedBy:
          attachment.uploadedBy?.name || null,
      })
    );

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

// const getProjectsByStatus = async (userId, query, protocol, host) => {
    
//     const { status, geoTagged, sectorId, projectUniqueId, yearId } = query;

//     if (!userId) return resReqError(res, "User not authenticated");

//     const BASE_URL = `${protocol}://${host}`;

//     const userProjectWhere = { userId };
//     const projectWhere = {};

//     // -----------------------------
//     // Status Filter
//     // -----------------------------
//     if (status && status.toLowerCase() !== "all") {
//       if (status.toLowerCase() === "proposal") {
//         projectWhere.isProposal = true; // filter on project, not userProject
//       } else {
//         userProjectWhere.status = status;
//       }
//     }

//     // -----------------------------
//     // GeoTagged Filter
//     // -----------------------------
//     if (geoTagged === "true") {
//       projectWhere.lat = { [Op.ne]: null };
//       projectWhere.lng = { [Op.ne]: null };
//     } else if (geoTagged === "false") {
//       projectWhere[Op.or] = [{ lat: null }, { lng: null }];
//     }

//     // -----------------------------
//     // Sector Filter (ONLY FILTER, NOT INCLUDE)
//     // -----------------------------
//     if (sectorId) {
//       projectWhere.sectorId = sectorId;
//     }
//     // -----------------------------
//     // year Filter (ONLY FILTER, NOT INCLUDE)
//     // -----------------------------
//     if (yearId) {
//       projectWhere.yearApproval = yearId;
//     }

//     // -----------------------------
//     // Project Unique ID Filter
//     // -----------------------------
//     if (projectUniqueId) {
//       projectWhere.projectUniqueId = projectUniqueId;
//     }
//     const projects = await db.userProjects.findAll({
//       where: userProjectWhere,
//       include: [
//         {
//           model: db.projects,
//           required: true,
//           where: projectWhere,
//           include: [
//             {
//               model: db.projectMilestones,
//               as: "projectMilestones",
//               include: [
//                 {
//                   model: db.attachments,
//                   as: "attachments",
//                 },
//               ],
//             },
//             {
//               model:db.attachments,
//               as:"attachment"
//             }
//           ],
//         },
//       ],
//       order: [["createdAt", "DESC"]],
//     });
// console.log("projects------>",JSON.stringify(projects,null,4))
  
// projects.forEach((userProject) => {
//   const project = userProject.project;
//    if (project?.attachment?.path) {
//     const uploadIndex = project.attachment.path.indexOf("uploads");
//     if (uploadIndex !== -1) {
//       const publicUrl = `${BASE_URL}/${project.attachment.path
//         .substring(uploadIndex)
//         .replace(/\\/g, "/")}`;

//       project.setDataValue("videoAtt", publicUrl);
//     }
//   } else {
//     project.setDataValue("videoAtt", null);
//   }

//   delete project.dataValues.attachment;
//   if (!project?.projectMilestones?.length) return;

//   project.projectMilestones.forEach((milestone) => {
//     const imageMap = {};
//     const audioMap = {};
//     //let videoAtt = null; // keep simple (NOT grouped)

//     milestone.attachments?.forEach((att) => {
//       if (!att?.path) return;

//       const uploadIndex = att.path.indexOf("uploads");
//       if (uploadIndex === -1) return;

//       const publicUrl = `${BASE_URL}/${att.path
//         .substring(uploadIndex)
//         .replace(/\\/g, "/")}`;

//       // 👉 format date
//       const date = new Date(att.createdAt)
//         .toLocaleDateString("en-GB")
//         .replace(/\//g, "-");

//       // ---------------- IMAGE (GROUPED) ----------------
//       if (att.attachmentType === "image") {
//         if (!imageMap[date]) imageMap[date] = [];
//         imageMap[date].push(publicUrl);
//       }

//       // ---------------- AUDIO (GROUPED) ----------------
//       if (att.attachmentType === "audio") {
//         if (!audioMap[date]) audioMap[date] = [];
//         audioMap[date].push(publicUrl);
//       }

//       // ---------------- VIDEO (SIMPLE) ----------------
//       // if (att.attachmentType === "video" && !videoAtt) {
//       //   videoAtt = publicUrl; // only first video
//       // }
//     });

//     // 👉 convert maps to array format
//     const imageAtt = Object.keys(imageMap).map((date) => ({
//       date,
//       images: imageMap[date],
//     }));

//     const audioAtt = Object.keys(audioMap).map((date) => ({
//       date,
//       audios: audioMap[date],
//     }));

//     milestone.setDataValue("imageAtt", imageAtt);
//     milestone.setDataValue("audioAtt", audioAtt);
//     //milestone.setDataValue("videoAtt", videoAtt);

//     delete milestone.dataValues.attachments;
//   });
// });

//     return  {
//       geoTagged:
//         geoTagged === "true"
//           ? true
//           : geoTagged === "false"
//           ? false
//           : null,
//       status: status || "All",
//       sectorId: sectorId || null,
//       projectUniqueId: projectUniqueId || null,
//       projects,
//     };
// };

const getProjectsByStatus = async (userId, query, protocol, host) => {
  const { status, geoTagged, sectorId, projectUniqueId, yearId } = query;

  if (!userId) {
    throw new Error("User not authenticated");
  }

  const BASE_URL = `${protocol}://${host}`;

  const userProjectWhere = { userId };
  const projectWhere = {};
  const unitWhere = {};

  // -----------------------------
  // Status Filter
  // -----------------------------
  if (status && status.toLowerCase() !== "all") {
    if (status.toLowerCase() === "proposal") {
      projectWhere.isProposal = true;
    } else {
      userProjectWhere.status = status;
    }
  }

  console.log("userProjectWhere------------", userProjectWhere);

  // -----------------------------
  // GeoTagged Filter
  // -----------------------------
  if (geoTagged === "true") {
    unitWhere.lat = { [Op.ne]: null };
    unitWhere.lng = { [Op.ne]: null };
  } else if (geoTagged === "false") {
    unitWhere[Op.or] = [
      { lat: null },
      { lng: null },
    ];
  }

  // -----------------------------
  // Project Filters
  // -----------------------------
  if (sectorId) {
    projectWhere.sectorId = sectorId;
  }

  if (yearId) {
    projectWhere.yearApproval = yearId;
  }

  if (projectUniqueId) {
    projectWhere.projectUniqueId = projectUniqueId;
  }

  // Variable to store generated SQL
  let generatedSQL = "";

  const projects = await db.userProjects.findAll({
    logging: (sql) => {
      generatedSQL = sql;
    },

    where: userProjectWhere,

    include: [
      {
        model: db.projectUnitDetails,
        as: "unitDetails",
        required: true,
        where: unitWhere,
        include: [
          {
            model: db.projects,
            as: "project",
            required: true,
            where: projectWhere,
          },
          {
            model: db.attachments,
            as: "attachments",
            where: {
              entityType: "PROJECT_UNIT_IMAGE",
            },
            required: false,
          },
        ],
      },
    ],

    order: [["createdAt", "DESC"]],
  });

  projects.forEach((userProject) => {
    const unit = userProject.projectUnitDetail;

    if (!unit) return;

    const imageMap = {};
    const audioMap = {};
    const videoAtt = [];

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
        videoAtt.push(publicUrl);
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

    unit.setDataValue("imageAtt", imageAtt);
    unit.setDataValue("audioAtt", audioAtt);
    unit.setDataValue("videoAtt", videoAtt);

    delete unit.dataValues.attachments;
  });

  // Print generated SQL at the end
  console.log("\n================ GENERATED SQL ================\n");
  console.log(generatedSQL);
  console.log("\n===============================================\n");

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
    let fieldOfficers;

    if (userData?.role?.name === "State Officer") {
     fieldOfficers = await db.users.findAll({
      where: {
        stateId: userData?.state?.Id,
      },
      attributes: { exclude: ["passwordHash"] },
      include: [
        {
          model: db.roles,
          as: "role",
          where: {
            name: "Field Officer",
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
  if (userData?.role?.name === "District Officer") {
      fieldOfficers = await db.users.findAll({
      where: {
        districtId: userData?.district?.Id,
      },
      attributes: { exclude: ["passwordHash"] },
      include: [
        {
          model: db.roles,
          as: "role",
          where: {
            name: "Field Officer",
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
        include: [
          {
            model: db.attachments,
            as: "attachments",
            where:{
            entityType:"PROJECT_UNIT_IMAGE"
            },
            required: false,
          },
          {
            model: db.projects,
            as: "project", // update alias if needed
            required: false,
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

// const uploadMilestoneFiles = async (files, body,res) => {
//     const { projectId,milestoneStatus, lat, lng, progress /* milestoneId */ } = body;

//     if (!projectId)
//       return resNotFound(res, { message: "projectId is required" });

//     if (!files || Object.keys(files).length === 0)
//       return resNotFound(res, { message: "No files uploaded" });

//     const milestone = await db.projectMilestones.findOne({
//       where:{
//       projectId:projectId,
//       status: "In Progress"
//       }
//     })
//     const attachments = [];

//     // -----------------------------
//     // Prepare Attachments
//     // -----------------------------
//     if (files.image) {
//       if (!milestone.Id)
//       return resNotFound(res, { message: "MilestoneId is required" });
//       files.image.forEach((file) => {
//         attachments.push({
//           entityId:milestoneId,
//           entityType: "image",
//           attachmentType: "image",
//           path: file.path,
//           createdAt: new Date(),
//           updatedAt: new Date(),
//         });
//       });
//     }

//     if (files.audio?.[0]) {
//       if (!milestone.Id)
//       return resNotFound(res, { message: "MilestoneId is required" });
//       attachments.push({
//           entityId:milestoneId,
//           entityType: "audio",
//           attachmentType: "audio",
//           path: files.audio?.[0].path,
//           createdAt: new Date(),
//           updatedAt: new Date(),
//       });
//     }

//     if (files.video?.[0]) {
//       attachments.push({
//           entityId:projectId,
//           entityType: "video",
//           attachmentType: "video",
//           path: files.video?.[0].path,
//           createdAt: new Date(),
//           updatedAt: new Date(),
//       });
//     }

//     // -----------------------------
//     // Save Attachments
//     // -----------------------------
//     let savedAttachments = [];

//     if (attachments.length > 0) {
//       savedAttachments = await db.attachments.bulkCreate(attachments, {
//         returning: true,
//       });
//     }

//     // -----------------------------
//     // Update Project (status, lat, lng)
//     // -----------------------------
//     const projectUpdateData = {};

//     if (lat) projectUpdateData.lat = lat;
//     if (lng) projectUpdateData.lng = lng;
//     // if (projectStatus) projectUpdateData.status = projectStatus;

//     if (Object.keys(projectUpdateData).length > 0) {
//       await db.projects.update(projectUpdateData, {
//         where: { Id: projectId },
//       });
//     }

//     // -----------------------------
//     // Update Milestone Progress
//     // -----------------------------
//     if (progress !== undefined || milestoneStatus !== undefined) {
//       await db.projectMilestones.update(
//         { progress , status:milestoneStatus },
//         { where: { Id: milestone.Id, projectId } }
//       );
//     }

//     // -----------------------------
//     // Increment Project Visit Count
//     // -----------------------------
//     await db.projects.increment("visitCount", {
//       by: 1,
//       where: { Id: projectId },
//     });

//     return savedAttachments;
// }

const uploadMilestoneFiles = async (files, req) => {
   const { projectId, projectStatus, lat, lng, progress, remarks } = req.body;
   console.log("user00----------",req?.user);
  const userId = req.user?.userId;

  if (!userId) throw new Error("User is required");
  if (!projectId) throw new Error("projectId is required");
  if (!files || Object.keys(files).length === 0) throw new Error("No files uploaded");

  const attachments = [];

  // Helper to convert absolute path to relative path
 const getRelativePath = (filePath) => {
  const normalizedPath = filePath.replace(/\\/g, "/");

  const uploadsIndex = normalizedPath.indexOf("/uploads");

  if (uploadsIndex === -1) {
    return normalizedPath;
  }

  let relativePath = normalizedPath.substring(uploadsIndex);

  // Ensure path starts with /uploads/pms
  if (!relativePath.startsWith("/uploads/pms")) {
    relativePath = relativePath.replace(
      "/uploads",
      "/uploads/pms"
    );
  }

  return relativePath;
};

  // -----------------------------
  // Prepare Image Attachments
  // -----------------------------
  if (files.image) {
    files.image.forEach((file) => {
      attachments.push({
        entityId: projectId,
        entityType: "PROJECT_UNIT_IMAGE",
        attachmentType: "image",
        path: getRelativePath(file.path),
        createdBy:userId,
        updatedBy:userId,
        remarks:remarks,
        status:projectStatus,
        progress:progress,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    });
  }

  // -----------------------------
  // Prepare Audio Attachment
  // -----------------------------
  if (files.audio?.[0]) {
    attachments.push({
      entityId: projectId,
      entityType: "PROJECT_UNIT_AUDIO",
      attachmentType: "audio",
      path: getRelativePath(files.audio[0].path),
      createdBy:userId,
        updatedBy:userId,
        remarks:remarks,
        status:projectStatus,
        progress:progress,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  // -----------------------------
  // Prepare Video Attachment
  // -----------------------------
  if (files.video?.[0]) {
    attachments.push({
      entityId: projectId,
      entityType: "PROJECT_UNIT_VIDEO",
      attachmentType: "video",
      path: getRelativePath(files.video[0].path),
      createdBy:userId,
        updatedBy:userId,
        remarks:remarks,
        status:projectStatus,
        progress:progress,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  // -----------------------------
  // Save Attachments
  // -----------------------------
  let savedAttachments = [];

  if (attachments.length > 0) {
    savedAttachments = await db.attachments.bulkCreate(attachments, {
      returning: true,
    });
  }

  // -----------------------------
  // Update Project Details
  // -----------------------------
  const projectUpdateData = {};

  if (lat) projectUpdateData.lat = lat;
  if (lng) projectUpdateData.lng = lng;
  // if (projectStatus) projectUpdateData.milestoneStatus = milestoneStatus;
  // if (progress) projectUpdateData.progress = progress;

  if (Object.keys(projectUpdateData).length > 0) {
  await db.projectUnitDetails.update(
    {
      ...projectUpdateData,
      isNigrani: 1,
      isGeotagged: 1,
    },
    {
      where: { Id: projectId },
    }
  );
}
const allowedStatuses = ["In Progress", "Completed", "Not Started"]; 

if (projectStatus && allowedStatuses.includes(projectStatus)) {
  await db.userProjects.update(
    { status: projectStatus },
    { where: { projectId: projectId } }
  );
}


  await invalidateProjectCaches();

  return savedAttachments;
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

const projectsNotVisited = async (userId) => {
  const query = `
  SELECT DISTINCT pud."Id"
  FROM "userProjects" up
  INNER JOIN "projectUnitDetails" pud
    ON pud."Id" = up."projectId"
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
    AND (
        visits."lastVisit" IS NULL
        OR visits."lastVisit" < NOW() - INTERVAL '3 months'
    )
`;

const projectIds = await db.sequelize.query(query, {
  replacements: { userId },
  type: db.Sequelize.QueryTypes.SELECT,
});

const projects = await db.projectUnitDetails.findAll({
  where: {
    Id: projectIds.map((p) => p.Id),
  },
  include: [
    {
      model: db.projects,
      as:"project"
    },
    {
      model: db.attachments,
      as:"attachments",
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

module.exports = {
    getDashboardData,
    getProjectsByStatus,
    getAllAssignedProjects,
    uploadMilestoneFiles,
    updateProposalLatLng,
    projectsNotVisited,
    getFieldOfficerDetails,
    getStateDashboardData,
    getStateProjectsByStatus
};
