"use strict";

const db = require("../models");
const bcrypt = require("bcryptjs");
const { Op } = db.Sequelize;
const redisService = require("../utils/redisService");
const {
  encryptStringWithPublicKey,
  decryptStringWithPrivateKey,
} = require("../utils/crypto");
const {
  isValidEmail,
  normalize,
} = require("../utils/userSensitiveFields");
const USER_MANAGEMENT_COUNT_PERMISSIONS = ["view_users", "create_user", "edit_user"];
const FIELD_OFFICER_ROLE_NAME = "Field Officer";
const DISTRICT_OFFICER_ROLE_NAME = "District Officer";
const STATE_OFFICER_ROLE_NAME = "State Officer";
const OFFICER_ROLE_NAMES = [
  DISTRICT_OFFICER_ROLE_NAME,
  FIELD_OFFICER_ROLE_NAME,
  STATE_OFFICER_ROLE_NAME,
];

const parseIsActiveFilter = (value) => {
  if (value === undefined || value === null || String(value).trim() === "") {
    return undefined;
  }

  const normalized = String(value).toLowerCase().trim();
  if (normalized === "true") return true;
  if (normalized === "false") return false;
  return undefined;
};

const parseOfficerFilter = parseIsActiveFilter;

const getOfficerRoleIds = async () => {
  const officerRoles = await db.roles.findAll({
    where: { name: { [Op.in]: OFFICER_ROLE_NAMES } },
    attributes: ["Id"],
  });

  return officerRoles.map((role) => role.Id);
};

const buildOfficerRoleIdFilter = async (officer) => {
  const officerFilter = parseOfficerFilter(officer);
  if (officerFilter === undefined) {
    return null;
  }

  const officerRoleIds = await getOfficerRoleIds();
  if (officerFilter) {
    return { roleId: { [Op.in]: officerRoleIds.length ? officerRoleIds : [""] } };
  }

  if (!officerRoleIds.length) {
    return null;
  }

  return { roleId: { [Op.notIn]: officerRoleIds } };
};

// const ELIGIBLE_PROJECT_WHERE = {
//   refStatusId: 1,
//   [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }],
// };

const ELIGIBLE_PROJECT_WHERE = {
  [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }],
  // refStatusId: 1
};

const getAssignedProjectCountsByUserId = async (userIds) => {
  if (!userIds.length) {
    return new Map();
  }

  const rows = await db.sequelize.query(
    `
    SELECT
      up."userId",
      COUNT(DISTINCT pud."projectId")::int AS "totalAssignedProjects"
    FROM "userProjects" up
    INNER JOIN "projectUnitDetails" pud ON up."projectId" = pud."Id"
    WHERE up."userId" IN (:userIds)
      AND up."isActive" = true
    GROUP BY up."userId"
    `,
    {
      replacements: { userIds },
      type: db.Sequelize.QueryTypes.SELECT,
    }
  );

  return new Map(
    rows.map((row) => [row.userId, Number(row.totalAssignedProjects || 0)])
  );
};

const EMPTY_GEO_PROJECT_STATS = {
  totalProjects: 0,
  totalFieldOfficerAssignedProjects: 0,
  totalDistrictOfficerAssignedProjects: 0,
  totalStateOfficerAssignedProjects: 0,
  totalFieldOfficerUnassignedProjects: 0,
  totalDistrictOfficerUnassignedProjects: 0,
  totalStateOfficerUnassignedProjects: 0,
};

/** Projects with at least one active Nigrani unit (isNigrani = 1). */
const GEO_TAG_ELIGIBLE_UNIT_EXISTS_SQL = `
  EXISTS (
    SELECT 1
    FROM "projectUnitDetails" pud
    WHERE pud."projectId" = "projects"."Id"
      AND COALESCE(pud."isNigrani", 0) = 1
      AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
  )
`;

const buildOfficerAssignedProjectCountAttribute = (roleName, alias) => [
  db.sequelize.literal(`
    COUNT(DISTINCT CASE
      WHEN EXISTS (
        SELECT 1
        FROM "userProjects" up
        INNER JOIN "users" u ON u."Id" = up."userId"
        INNER JOIN "roles" r ON r."Id" = u."roleId"
        INNER JOIN "projectUnitDetails" pud ON up."projectId" = pud."Id"
        WHERE pud."projectId" = "projects"."Id"
          AND up."isActive" = true
          AND COALESCE(pud."isNigrani", 0) = 1
          AND r."name" = '${roleName.replace(/'/g, "''")}'
      ) THEN "projects"."Id"
    END)
  `),
  alias,
];

const buildGeoProjectStats = (row) => {
  const totalProjects = Number(row.totalProjects || 0);
  const totalFieldOfficerAssignedProjects = Number(
    row.totalFieldOfficerAssignedProjects || 0
  );
  const totalDistrictOfficerAssignedProjects = Number(
    row.totalDistrictOfficerAssignedProjects || 0
  );
  const totalStateOfficerAssignedProjects = Number(
    row.totalStateOfficerAssignedProjects || 0
  );

  return {
    totalProjects,
    totalFieldOfficerAssignedProjects,
    totalDistrictOfficerAssignedProjects,
    totalStateOfficerAssignedProjects,
    totalFieldOfficerUnassignedProjects: Math.max(
      0,
      totalProjects - totalFieldOfficerAssignedProjects
    ),
    totalDistrictOfficerUnassignedProjects: Math.max(
      0,
      totalProjects - totalDistrictOfficerAssignedProjects
    ),
    totalStateOfficerUnassignedProjects: Math.max(
      0,
      totalProjects - totalStateOfficerAssignedProjects
    ),
  };
};

const mapGeoOfficerStatsToUserFields = (stats, scope) => ({
  [`totalProjectsIn${scope}FieldOfficerAssigned`]:
    stats.totalFieldOfficerAssignedProjects,
  [`totalProjectsIn${scope}FieldOfficerUnassigned`]:
    stats.totalFieldOfficerUnassignedProjects,
  [`totalProjectsIn${scope}DistrictOfficerAssigned`]:
    stats.totalDistrictOfficerAssignedProjects,
  [`totalProjectsIn${scope}DistrictOfficerUnassigned`]:
    stats.totalDistrictOfficerUnassignedProjects,
  [`totalProjectsIn${scope}StateOfficerAssigned`]:
    stats.totalStateOfficerAssignedProjects,
  [`totalProjectsIn${scope}StateOfficerUnassigned`]:
    stats.totalStateOfficerUnassignedProjects,
});

const getEligibleProjectCountsByGeoIds = async (fieldName, geoIds) => {
  const uniqueIds = [...new Set(geoIds.filter(Boolean))];
  if (!uniqueIds.length) {
    return new Map();
  }

  const where = {
    [fieldName]: { [Op.in]: uniqueIds },
    ...ELIGIBLE_PROJECT_WHERE,
    [Op.and]: [db.sequelize.literal(GEO_TAG_ELIGIBLE_UNIT_EXISTS_SQL)],
  };

  const rows = await db.projects.findAll({
    attributes: [
      fieldName,
      [db.sequelize.fn("COUNT", db.sequelize.col("projects.Id")), "totalProjects"],
      buildOfficerAssignedProjectCountAttribute(
        FIELD_OFFICER_ROLE_NAME,
        "totalFieldOfficerAssignedProjects"
      ),
      buildOfficerAssignedProjectCountAttribute(
        DISTRICT_OFFICER_ROLE_NAME,
        "totalDistrictOfficerAssignedProjects"
      ),
      buildOfficerAssignedProjectCountAttribute(
        STATE_OFFICER_ROLE_NAME,
        "totalStateOfficerAssignedProjects"
      ),
    ],
    where,
    include: [
      {
        model: db.refStatuses,
        as: "refStatus",
        attributes: [],
        required: true,
        where: {
          name: "APPROVED",
        },
      },
    ],
    group: [fieldName],
    raw: true,
  });

  const counts = new Map(
    uniqueIds.map((id) => [id, { ...EMPTY_GEO_PROJECT_STATS }])
  );
  for (const row of rows) {
    counts.set(row[fieldName], buildGeoProjectStats(row));
  }

  return counts;
};

const hashPassword = async (password) => {
  if (!password) return null;
  const saltRounds = 10;
  return bcrypt.hash(password, saltRounds);
};

const makeValidationError = (message) => {
  const err = new Error(message);
  err.isValidation = true;
  return err;
};

const makeForbiddenError = (message) => {
  const err = new Error(message);
  err.statusCode = 403;
  return err;
};

const USER_MANAGEMENT_MODULE_SLUG = "user-management";
const ADMIN_ROLE_NAMES = ["Admin", "Ministry Admin"];

const SCOPE_ALL = "all";
const SCOPE_SAME_STATE = "same_state";
const SCOPE_SAME_DISTRICT = "same_district";

const isScopedIdDifferent = (left, right) =>
  String(left ?? "") !== String(right ?? "");

const isGeoAllowedByScope = (scopeType, actor, { stateId, districtId } = {}) => {
  if (scopeType === SCOPE_ALL) {
    return true;
  }

  if (scopeType === SCOPE_SAME_STATE) {
    if (!actor?.stateId || stateId == null) {
      return false;
    }
    return !isScopedIdDifferent(stateId, actor.stateId);
  }

  if (scopeType === SCOPE_SAME_DISTRICT) {
    if (!actor?.districtId || districtId == null) {
      return false;
    }
    return !isScopedIdDifferent(districtId, actor.districtId);
  }

  return false;
};

const getActorRoleName = async (roleId) => {
  if (!roleId) return null;
  const role = await db.roles.findByPk(roleId, { attributes: ["name"] });
  return role?.name ?? null;
};

/**
 * Admin bypasses permissionMappings and can manage every role
 * (including roles added later) for create/edit/view/activate.
 */
const isAdminActor = async (actorRoleId) =>
  ADMIN_ROLE_NAMES.includes(await getActorRoleName(actorRoleId));

const assertUserManagementPermissionMapping = async (
  actorId,
  targetRoleId,
  permissionSlug,
  { stateId, districtId } = {}
) => {
  if (!actorId || !targetRoleId) {
    throw makeForbiddenError("You do not have permission to perform this action.");
  }

  const actor = await db.users.findByPk(actorId, {
    attributes: ["roleId", "stateId", "districtId"],
  });

  if (!actor?.roleId) {
    throw makeForbiddenError("You do not have permission to perform this action.");
  }

  // Admin: full user-management on any role; no mapping rows required
  if (await isAdminActor(actor.roleId)) {
    return;
  }

  const module = await db.appModules.findOne({
    where: { slug: USER_MANAGEMENT_MODULE_SLUG, isActive: true },
    attributes: ["Id"],
  });

  if (!module) {
    throw makeForbiddenError("You do not have permission to perform this action.");
  }

  const permission = await db.appPermissions.findOne({
    where: { slug: permissionSlug, moduleId: module.Id, isActive: true },
    attributes: ["Id"],
  });

  if (!permission) {
    throw makeForbiddenError("You do not have permission to perform this action.");
  }

  const mapping = await db.permissionMappings.findOne({
    where: {
      actorRoleId: actor.roleId,
      targetRoleId,
      permissionId: permission.Id,
    },
    attributes: ["scopeType"],
  });

  if (!mapping) {
    throw makeForbiddenError(
      "You do not have permission to perform this action on this user role."
    );
  }

  const geoAllowed = isGeoAllowedByScope(mapping.scopeType, actor, {
    stateId,
    districtId,
  });

  if (!geoAllowed) {
    if (mapping.scopeType === SCOPE_SAME_DISTRICT) {
      throw makeForbiddenError(
        "You are not allowed to manage users outside your district."
      );
    }

    if (mapping.scopeType === SCOPE_SAME_STATE) {
      throw makeForbiddenError(
        "You are not allowed to manage users outside your state."
      );
    }

    throw makeForbiddenError(
      "You do not have permission to perform this action on this user role."
    );
  }
};

const buildViewableUsersScopeFilter = async (
  actorId,
  { roleId: filterRoleId, permissionSlugs = ["view_users"] } = {}
) => {
  if (!actorId) {
    return null;
  }

  const actor = await db.users.findByPk(actorId, {
    attributes: ["roleId", "stateId", "districtId"],
  });

  if (!actor?.roleId) {
    return null;
  }

  // Admin can view users of every role (including future roles)
  if (await isAdminActor(actor.roleId)) {
    return filterRoleId ? { roleId: filterRoleId } : {};
  }

  const module = await db.appModules.findOne({
    where: { slug: USER_MANAGEMENT_MODULE_SLUG, isActive: true },
    attributes: ["Id"],
  });

  if (!module) {
    return null;
  }

  const permissions = await db.appPermissions.findAll({
    where: {
      slug: { [Op.in]: permissionSlugs },
      moduleId: module.Id,
      isActive: true,
    },
    attributes: ["Id"],
  });

  if (!permissions.length) {
    return null;
  }

  let mappings = await db.permissionMappings.findAll({
    where: {
      actorRoleId: actor.roleId,
      permissionId: { [Op.in]: permissions.map((permission) => permission.Id) },
    },
    attributes: ["targetRoleId", "scopeType"],
  });

  if (filterRoleId) {
    mappings = mappings.filter((mapping) => mapping.targetRoleId === filterRoleId);
  }

  if (!mappings.length) {
    return null;
  }

  const rolesByScope = {
    [SCOPE_ALL]: [],
    [SCOPE_SAME_STATE]: [],
    [SCOPE_SAME_DISTRICT]: [],
  };

  for (const mapping of mappings) {
    const scopeRoles = rolesByScope[mapping.scopeType];
    if (!scopeRoles || scopeRoles.includes(mapping.targetRoleId)) {
      continue;
    }
    scopeRoles.push(mapping.targetRoleId);
  }

  const scopeConditions = [];

  if (rolesByScope[SCOPE_ALL].length) {
    scopeConditions.push({
      roleId: { [Op.in]: rolesByScope[SCOPE_ALL] },
    });
  }

  if (rolesByScope[SCOPE_SAME_STATE].length && actor.stateId) {
    scopeConditions.push({
      roleId: { [Op.in]: rolesByScope[SCOPE_SAME_STATE] },
      stateId: actor.stateId,
    });
  }

  if (rolesByScope[SCOPE_SAME_DISTRICT].length && actor.districtId) {
    scopeConditions.push({
      roleId: { [Op.in]: rolesByScope[SCOPE_SAME_DISTRICT] },
      districtId: actor.districtId,
    });
  }

  if (!scopeConditions.length) {
    return null;
  }

  if (scopeConditions.length === 1) {
    return scopeConditions[0];
  }

  return { [Op.or]: scopeConditions };
};

const isOfficerRole = (role) =>
  !!role && OFFICER_ROLE_NAMES.includes(role.name);

const resolveOfficerUsername = (phoneNumber, firstName, lastName) => {
  const phone = normalize(phoneNumber);
  if (phone) {
    return `officer_${phone}`;
  }

  const namePart = `${normalize(firstName) || ""}_${normalize(lastName) || ""}`
    .replace(/^_+|_+$/g, "")
    .replace(/\s+/g, "_")
    .toLowerCase();

  return namePart ? `officer_${namePart}` : null;
};

const encryptUserField = async (value) => {
  const normalized = normalize(value);
  if (normalized === null) return null;

  return encryptStringWithPublicKey(
    normalized,
    process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY
  );
};

const SENSITIVE_USER_FIELDS = [
  "email",
  "phoneNumber",
  "username"
];

const decryptUserFieldsForResponse = async (userRecord) => {
  const userData = userRecord?.toJSON ? userRecord.toJSON() : { ...userRecord };

  // Case III: never expose the password hash in any API response
  delete userData.passwordHash;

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

const decryptFieldIfEncrypted = async (value) => {
  if (value === null || value === undefined || value === "") {
    return value;
  }

  try {
    return await decryptStringWithPrivateKey(
      String(value),
      process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
    );
  } catch (error) {
    return value;
  }
};

class UserService {
  async findUserByUniqueField(fieldName, plainValue, excludeUserId = null) {
    const normalized = normalize(plainValue);
    if (!normalized) return null;

    const users = await db.users.findAll({
      attributes: ["Id", fieldName],
      where: {
        [fieldName]: {
          [db.Sequelize.Op.ne]: null,
        },
      },
    });

    for (const user of users) {
      if (excludeUserId && user.Id === excludeUserId) {
        continue;
      }

      const encryptedValue = user[fieldName];
      if (!encryptedValue) {
        continue;
      }

      let decryptedValue = null;
      if (typeof encryptedValue === "string" && encryptedValue.startsWith("eyJ")) {
        try {
          decryptedValue = await decryptStringWithPrivateKey(
            encryptedValue,
            process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
          );
        } catch (error) {
          // Skip rows with invalid ciphertext in this field.
          continue;
        }
      } else {
        decryptedValue = encryptedValue;
      }

      if (normalize(decryptedValue) === normalized) {
        return user;
      }
    }

    return null;
  }

  async createUser(payload, actorId = null) {
    const {
      firstName,
      lastName,
      email,
      phoneNumber,
      password,
      roleId,
      stateId,
      districtId,
      blockId,
      cgoId,
      username,
    } = payload;

    await assertUserManagementPermissionMapping(actorId, roleId, "create_user", {
      stateId,
      districtId,
    });

    const targetRole = await db.roles.findByPk(roleId, {
      attributes: ["name"],
    });
    const isOfficer = isOfficerRole(targetRole);
    const normalizedEmail = normalize(email);

    if (normalizedEmail) {
      if (!isValidEmail(normalizedEmail)) {
        throw makeValidationError("Invalid email format");
      }
    } else if (!isOfficer) {
      throw makeValidationError("Invalid email format");
    }

    let resolvedUsername = normalize(username);
    if (!resolvedUsername) {
      if (!isOfficer) {
        throw makeValidationError("Username is required");
      }

      resolvedUsername = resolveOfficerUsername(phoneNumber, firstName, lastName);
      if (!resolvedUsername) {
        throw makeValidationError("Phone number is required for officer users.");
      }
    }

    const existingPhone = await this.findUserByUniqueField(
      "phoneNumber",
      phoneNumber
    );
    if (existingPhone) {
      throw makeValidationError("Phone number already exists");
    }

    const existingUsername = await this.findUserByUniqueField(
      "username",
      resolvedUsername
    );
    if (existingUsername) {
      throw makeValidationError("Username already exists");
    }

    if (normalizedEmail) {
      const existingEmail = await this.findUserByUniqueField("email", normalizedEmail);
      if (existingEmail) {
        throw makeValidationError("Email already exists");
      }
    }



    const passwordHash = await hashPassword(password);
    const fullName = `${firstName || ""} ${lastName || ""}`.trim() || null;
    const normalizedFirstName = normalize(firstName);
    const normalizedLastName = normalize(lastName);
    const normalizedPhoneNumber = normalize(phoneNumber);
    const encryptedEmail = normalizedEmail
      ? await encryptUserField(normalizedEmail)
      : null;
    const encryptedPhoneNumber = await encryptUserField(normalizedPhoneNumber);
    const encryptedUsername = await encryptUserField(resolvedUsername);

    const transaction = await db.sequelize.transaction();

    try {
      const user = await db.users.create(
        {
          firstName: normalizedFirstName,
          lastName: normalizedLastName,
          name: fullName,
          email: encryptedEmail,
          phoneNumber: encryptedPhoneNumber,
          passwordHash,
          roleId,
          stateId,
          districtId,
          blockId: isOfficer ? blockId ?? null : blockId,
          cgoId: cgoId ?? null,
          username: encryptedUsername,
        },
        { transaction }
      );

      let assignResult = null;
      if (isOfficer) {
        const {
          assignOfficer,
          CREATE_USER_API_TRIGGER,
        } = require("./projectService");
        assignResult = await assignOfficer({
          userId: user.Id,
          actorId,
          transaction,
          trigger: CREATE_USER_API_TRIGGER,
        });
      }

      await transaction.commit();

      await redisService.delPattern("pms:users:*");

      if (assignResult?.projectIds?.length) {
        const { invalidateProjectCaches } = require("../utils/cacheInvalidation");
        await Promise.all(
          assignResult.projectIds.map((projectId) => invalidateProjectCaches(projectId))
        );
      }

      const dec = await decryptUserFieldsForResponse(user);
      return dec;
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  async updateUser(id, payload, actorId = null) {
    const {
      firstName,
      lastName,
      email,
      phoneNumber,
      password,
      roleId,
      stateId,
      districtId,
      blockId,
      cgoId,
      username,
    } = payload;

    const user = await db.users.findByPk(id);
    if (!user) {
      throw makeValidationError("User not found");
    }

    await assertUserManagementPermissionMapping(actorId, user.roleId, "edit_user", {
      stateId: stateId ?? user.stateId,
      districtId: districtId ?? user.districtId,
    });

    const targetRole = await db.roles.findByPk(roleId, {
      attributes: ["name"],
    });
    const isOfficer = isOfficerRole(targetRole);
    const normalizedEmail = normalize(email);

    if (normalizedEmail) {
      if (!isValidEmail(normalizedEmail)) {
        throw makeValidationError("Invalid email format");
      }
    } else if (!isOfficer) {
      throw makeValidationError("Invalid email format");
    }

    const resolvedUsername = normalize(username);
    if (!resolvedUsername && !isOfficer) {
      throw makeValidationError("Username is required");
    }

    if (resolvedUsername) {
      const existingUsername = await this.findUserByUniqueField(
        "username",
        resolvedUsername,
        user.Id
      );
      if (existingUsername) {
        throw makeValidationError("Username already exists");
      }
    }

    if (normalizedEmail) {
      const existingEmail = await this.findUserByUniqueField(
        "email",
        normalizedEmail,
        user.Id
      );
      if (existingEmail) {
        throw makeValidationError("Email already exists");
      }
    }

    if (phoneNumber) {
      const existingPhone = await this.findUserByUniqueField(
        "phoneNumber",
        phoneNumber,
        user.Id
      );
      if (existingPhone) {
        throw makeValidationError("Phone number already exists");
      }
    }

    const fullName = `${firstName || ""} ${lastName || ""}`.trim() || null;

    const transaction = await db.sequelize.transaction();

    try {
      user.firstName = normalize(firstName);
      user.lastName = normalize(lastName);
      user.name = fullName;
      if (normalizedEmail) {
        user.email = await encryptUserField(normalizedEmail);
      }
      user.phoneNumber = await encryptUserField(phoneNumber);
      user.roleId = roleId;
      user.stateId = stateId;
      user.districtId = districtId;
      if (cgoId !== undefined) {
        user.cgoId = cgoId;
      }
      if (isOfficer) {
        user.blockId = blockId ?? null;
      } else {
        user.blockId = blockId;
      }
      if (resolvedUsername) {
        user.username = await encryptUserField(resolvedUsername);
      }

      if (password) {
        user.passwordHash = await hashPassword(password);
      }

      await user.save({ transaction });

      await transaction.commit();

      await redisService.delPattern("pms:users:*");

      const dec = await decryptUserFieldsForResponse(user);
      return dec;
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  async changeUserActiveStatus(userId, isActive) {
    const user = await db.users.findByPk(userId);
    if (!user) {
      throw makeValidationError("User not found");
    }

    user.isActive = isActive;
    await user.save();

    await redisService.delPattern("pms:users:*");

    return { isActive: user.isActive };
  }

  async getCountsByRole(actorId = null, { isActive, officer } = {}) {
    const cacheKey = `pms:users:counts:${actorId || "anon"}:a${isActive || ""}:o${officer || ""}`;
    const cached = await redisService.get(cacheKey);
    if (cached) return cached;

    const { Sequelize } = db;
    const scopeFilter = await buildViewableUsersScopeFilter(actorId, {
      permissionSlugs: USER_MANAGEMENT_COUNT_PERMISSIONS,
    });

    if (!scopeFilter) {
      return [];
    }

    const andConditions = [scopeFilter];
    const isActiveFilter = parseIsActiveFilter(isActive);
    if (isActiveFilter !== undefined) {
      andConditions.push({ isActive: isActiveFilter });
    }

    const officerRoleFilter = await buildOfficerRoleIdFilter(officer);
    if (officerRoleFilter) {
      andConditions.push(officerRoleFilter);
    }

    const where =
      andConditions.length === 1 ? andConditions[0] : { [Op.and]: andConditions };

    const rows = await db.users.findAll({
      attributes: [
        "roleId",
        [Sequelize.fn("COUNT", Sequelize.col("users.Id")), "count"],
      ],
      where,
      include: [
        {
          model: db.roles,
          as: "role",
          attributes: ["name"],
          required: false,
        },
      ],
      group: ["users.roleId", "role.Id", "role.name"],
    });

    const result = await Promise.all(
      rows.map(async (row) => ({
        roleId: row.roleId,
        roleName: await decryptFieldIfEncrypted(row.role ? row.role.name : null),
        count: Number(row.get("count")),
      }))
    );

    await redisService.set(cacheKey, result, 300);
    return result;
  }

  async getAllUsers({ page = 1, size = 10, search, roleId, stateId, districtId, isActive, officer, actorId }) {
    const limit = parseInt(size, 10) || 10;
    const currentPage = parseInt(page, 10) || 1;
    const offset = (currentPage - 1) * limit;

    const cacheKey = `pms:users:list:${actorId || "anon"}:p${currentPage}:sz${limit}:s${(search || "").trim()}:r${roleId || ""}:st${stateId || ""}:d${districtId || ""}:a${isActive || ""}:o${officer || ""}`;
    const cached = await redisService.get(cacheKey);
    if (cached) return cached;

    const scopeFilter = await buildViewableUsersScopeFilter(actorId, { roleId });

    if (!scopeFilter) {
      return {
        data: [],
        total: 0,
        totalActiveUsers: 0,
        page: currentPage,
        size: limit,
      };
    }

    const andConditions = [scopeFilter];

    if (stateId) {
      andConditions.push({ stateId });
    }
    if (districtId) {
      andConditions.push({ districtId });
    }

    if (search) {
      const like = `%${search.trim()}%`;
      const esc = db.sequelize.escape(like);
      andConditions.push({
        [Op.or]: [
          db.sequelize.literal(
            `TRIM(CONCAT(COALESCE("users"."firstName", ''), ' ', COALESCE("users"."lastName", ''))) ILIKE ${esc}`
          ),
          db.sequelize.literal(`COALESCE("users"."email", '')        ILIKE ${esc}`),
          db.sequelize.literal(`COALESCE("users"."username", '')      ILIKE ${esc}`),
          db.sequelize.literal(`COALESCE("users"."phoneNumber", '')   ILIKE ${esc}`),
          db.sequelize.literal(`COALESCE("users"."nodelOfficerName", '') ILIKE ${esc}`),
        ],
      });
    }

    const officerRoleFilter = await buildOfficerRoleIdFilter(officer);
    if (officerRoleFilter) {
      andConditions.push(officerRoleFilter);
    }

    const isActiveFilter = parseIsActiveFilter(isActive);
    const baseConditions = [...andConditions];
    if (isActiveFilter !== undefined) {
      andConditions.push({ isActive: isActiveFilter });
    }

    const where =
      andConditions.length === 1 ? andConditions[0] : { [Op.and]: andConditions };

    const activeWhere = { [Op.and]: [...baseConditions, { isActive: true }] };

    const [rows, total, totalActiveUsers] = await Promise.all([
      db.users.findAll({
        where,
        attributes: [
          "Id",
          "firstName",
          "lastName",
          "name",
          "isActive",
          "email",
          "phoneNumber",
          "stateId",
          "districtId",
          "blockId",
          "cgoId",
          "createdAt",
          "updatedAt",
          [
            db.sequelize.fn(
              "COUNT",
              db.sequelize.fn(
                "DISTINCT",
                db.sequelize.col("userProjects->unitDetails.projectId")
              )
            ),
            "totalAssignedProjects",
          ],
        ],
        include: [
          {
            model: db.roles,
            as: "role",
            attributes: ["name"],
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
          {
            model: db.userProjects,
            as: "userProjects",
            attributes: [],
            where: { isActive: true },
            required: false,
            include: [
              {
                model: db.projectUnitDetails,
                as: "unitDetails",
                attributes: [],
                required: true,
              },
            ],
          },
        ],
        group: [
          "users.Id",
          "users.firstName",
          "users.lastName",
          "users.name",
          "users.isActive",
          "users.email",
          "users.phoneNumber",
          "users.stateId",
          "users.districtId",
          "users.blockId",
          "users.cgoId",
          "users.createdAt",
          "users.updatedAt",
          "role.Id",
          "role.name",
          "state.Id",
          "state.name",
          "district.Id",
          "district.name",
          "block.Id",
          "block.name",
        ],
        order: [["createdAt", "DESC"]],
        limit,
        offset,
        subQuery: false,
      }),
      db.users.count({ where }),
      db.users.count({ where: activeWhere }),
    ]);

    const [districtProjectCounts, stateProjectCounts] =
      await Promise.all([
        getEligibleProjectCountsByGeoIds(
          "districtId",
          rows.map((user) => user.districtId)
        ),
        getEligibleProjectCountsByGeoIds(
          "stateId",
          rows.map((user) => user.stateId)
        ),
      ]);


    const data = await Promise.all(
      rows.map(async (user) => {
        const roleName = await decryptFieldIfEncrypted(user.role ? user.role.name : null);
        const totalAssignedProjects = Number(user.getDataValue("totalAssignedProjects") || 0);
        const districtStats = user.districtId
          ? districtProjectCounts.get(user.districtId) || EMPTY_GEO_PROJECT_STATS
          : EMPTY_GEO_PROJECT_STATS;
        const stateStats = user.stateId
          ? stateProjectCounts.get(user.stateId) || EMPTY_GEO_PROJECT_STATS
          : EMPTY_GEO_PROJECT_STATS;
        const totalProjectsInDistrict = districtStats.totalProjects;
        const totalProjectsInState = stateStats.totalProjects;

        let totalAssignableProjects = 0;
        let totalUnassignedProjects = 0;

        if (roleName === "Field Officer" || roleName === "District Officer") {
          totalAssignableProjects = totalProjectsInDistrict;
          totalUnassignedProjects = Math.max(
            0,
            totalProjectsInDistrict - totalAssignedProjects
          );
        } else if (roleName === "State Officer") {
          totalAssignableProjects = totalProjectsInState;
          totalUnassignedProjects = Math.max(
            0,
            totalProjectsInState - totalAssignedProjects
          );
        }

        return {
          firstName: user.firstName,
          lastName: user.lastName,
          name: user.name,
          isActive: user.isActive,
          roleName,
          email: await decryptFieldIfEncrypted(user.email),
          phoneNumber: await decryptFieldIfEncrypted(user.phoneNumber),
          state: await decryptFieldIfEncrypted(user.state ? user.state.name : null),
          district: await decryptFieldIfEncrypted(user.district ? user.district.name : null),
          block: await decryptFieldIfEncrypted(user.block ? user.block.name : null),
          cgoId: user.cgoId,
          totalAssignedProjects,
          totalProjectsInDistrict,
          totalProjectsInState,
          ...mapGeoOfficerStatsToUserFields(districtStats, "District"),
          ...mapGeoOfficerStatsToUserFields(stateStats, "State"),
          totalAssignableProjects,
          totalUnassignedProjects,
          createdAt: user.createdAt,
          updatedAt: user.updatedAt,
          Id: user.Id,
        };
      })
    );

    const result = {
      data,
      total,
      totalActiveUsers,
      page: currentPage,
      size: limit,
    };

    await redisService.set(cacheKey, result, 60);
    return result;
  }

  async getUserById(id) {
    const user = await db.users.findByPk(id, {
      include: [
        {
          model: db.roles,
          as: "role",
          attributes: ["name", "label"],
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
        {
          model: db.cgos,
          as: "cgo",
          attributes: ["Id", "name"],
        },
      ],
    });

    if (!user) {
      throw makeValidationError("User not found");
    }

    return decryptUserFieldsForResponse({
      Id: user.Id,
      firstName: user.firstName,
      lastName: user.lastName,
      name: user.name,
      username: user.username,
      email: user.email,
      phoneNumber: user.phoneNumber,
      isActive: user.isActive,
      roleId: user.roleId,
      stateId: user.stateId,
      districtId: user.districtId,
      blockId: user.blockId,
      cgoId: user.cgoId,
      role: user.role || null,
      state: user.state || null,
      district: user.district || null,
      block: user.block || null,
      cgo: user.cgo || null,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    });
  }
}

const userService = new UserService();
userService.decryptUserFieldsForResponse = decryptUserFieldsForResponse;
userService.decryptFieldIfEncrypted = decryptFieldIfEncrypted;
userService.parseOfficerFilter = parseOfficerFilter;
userService.OFFICER_ROLE_NAMES = OFFICER_ROLE_NAMES;

module.exports = userService;

