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
const NOT_DELETED = { isDeleted: 0 };
const ADMIN_ONLY_ROLE_NAME = "Admin";
const ENCRYPTED_SEARCH_FIELDS = ["username", "email", "phoneNumber"];
const PLAIN_SEARCH_FIELDS = ["name", "firstName", "lastName", "nodelOfficerName"];
const FIELD_OFFICER_ROLE_NAME = "Field Officer";
const DISTRICT_OFFICER_ROLE_NAME = "District Officer";
const STATE_OFFICER_ROLE_NAME = "State Officer";
const CGO_FIELD_OFFICER_ROLE_NAME = "CGO Field Officer";
const CGO_DISTRICT_OFFICER_ROLE_NAME = "CGO District Officer";
const CGO_STATE_OFFICER_ROLE_NAME = "CGO State Officer";
const CGO_OFFICER_ROLE_NAMES = [
  CGO_FIELD_OFFICER_ROLE_NAME,
  CGO_DISTRICT_OFFICER_ROLE_NAME,
  CGO_STATE_OFFICER_ROLE_NAME,
];
const OFFICER_ROLE_NAMES = [
  DISTRICT_OFFICER_ROLE_NAME,
  FIELD_OFFICER_ROLE_NAME,
  STATE_OFFICER_ROLE_NAME,
  ...CGO_OFFICER_ROLE_NAMES,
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

let cachedOfficerRoleIds = null;
let cachedOfficerRoleIdsAt = 0;
let cachedCgoOfficerRoleIds = null;
let cachedCgoOfficerRoleIdsAt = 0;
const OFFICER_ROLE_IDS_TTL_MS = 5 * 60 * 1000;

const getOfficerRoleIds = async () => {
  const now = Date.now();
  if (
    cachedOfficerRoleIds &&
    now - cachedOfficerRoleIdsAt < OFFICER_ROLE_IDS_TTL_MS
  ) {
    return cachedOfficerRoleIds;
  }

  const officerRoles = await db.roles.findAll({
    where: { name: { [Op.in]: OFFICER_ROLE_NAMES } },
    attributes: ["Id"],
  });

  cachedOfficerRoleIds = officerRoles.map((role) => role.Id);
  cachedOfficerRoleIdsAt = now;
  return cachedOfficerRoleIds;
};

const getCgoOfficerRoleIds = async () => {
  const now = Date.now();
  if (
    cachedCgoOfficerRoleIds &&
    now - cachedCgoOfficerRoleIdsAt < OFFICER_ROLE_IDS_TTL_MS
  ) {
    return cachedCgoOfficerRoleIds;
  }

  const cgoRoles = await db.roles.findAll({
    where: { name: { [Op.in]: CGO_OFFICER_ROLE_NAMES } },
    attributes: ["Id"],
  });

  cachedCgoOfficerRoleIds = cgoRoles.map((role) => role.Id);
  cachedCgoOfficerRoleIdsAt = now;
  return cachedCgoOfficerRoleIds;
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

/** Same unit eligibility as assignOfficer eligibleUnitIds. */
const ASSIGNMENT_ELIGIBLE_UNIT_WHERE = {
  isNigrani: 1,
  [Op.and]: [
    { [Op.or]: [{ droppedUnit: null }, { droppedUnit: { [Op.lte]: 0 } }] },
    { [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }] },
  ],
};

/** Same project eligibility as assignOfficer getEligibleProjectIdsByScope. */
const buildAssignmentEligibleProjectWhere = ({
  requireCgo = false,
  cgoIds = null,
} = {}) => {
  const andConditions = [
    { [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }] },
  ];

  if (requireCgo) {
    const uniqueCgoIds = [...new Set((cgoIds || []).filter(Boolean))];
    if (uniqueCgoIds.length) {
      andConditions.push({ cgoId: { [Op.in]: uniqueCgoIds } });
    } else {
      andConditions.push({ cgoId: { [Op.ne]: null } });
    }
  } else {
    andConditions.push({ cgoId: null });
  }

  return { [Op.and]: andConditions };
};

const buildCgoGeoTotalsKey = (geoId, cgoId) => `${geoId}::${cgoId}`;

const getAssignedUnitCountsByUserId = async (
  userIds,
  { requireCgo = false } = {}
) => {
  if (!userIds.length) {
    return new Map();
  }

  const projectWhereAnd = [
    { [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }] },
  ];
  if (requireCgo) {
    // Only count units on the officer's own CGO (project.cgoId = user.cgoId).
    projectWhereAnd.push(
      db.sequelize.where(
        db.sequelize.col("unitDetails.project.cgoId"),
        Op.eq,
        db.sequelize.col("user.cgoId")
      )
    );
  } else {
    projectWhereAnd.push({ cgoId: null });
  }

  const rows = await db.userProjects.findAll({
    attributes: [
      "userId",
      [
        db.sequelize.fn(
          "COUNT",
          db.sequelize.fn("DISTINCT", db.sequelize.col("userProjects.projectId"))
        ),
        "totalAssignedUnits",
      ],
    ],
    where: {
      userId: { [Op.in]: userIds },
      isActive: true,
    },
    include: [
      ...(requireCgo
        ? [
            {
              model: db.users,
              attributes: [],
              required: true,
            },
          ]
        : []),
      {
        model: db.projectUnitDetails,
        as: "unitDetails",
        attributes: [],
        required: true,
        where: ASSIGNMENT_ELIGIBLE_UNIT_WHERE,
        include: [
          {
            model: db.projects,
            as: "project",
            attributes: [],
            required: true,
            where: { [Op.and]: projectWhereAnd },
          },
        ],
      },
    ],
    group: ["userProjects.userId"],
    subQuery: false,
    raw: true,
  });

  return new Map(
    rows.map((row) => {
      const key =
        userIds.find((id) => String(id) === String(row.userId)) ?? row.userId;
      return [key, Number(row.totalAssignedUnits || 0)];
    })
  );
};

const buildFieldOfficerAssignedUnitCountAttr = (requireCgo = false) => {
  const roleName = requireCgo
    ? CGO_FIELD_OFFICER_ROLE_NAME
    : FIELD_OFFICER_ROLE_NAME;
  return [
    db.sequelize.literal(`
    COUNT(DISTINCT CASE
      WHEN EXISTS (
        SELECT 1
        FROM "userProjects" up
        INNER JOIN "users" u ON u."Id" = up."userId"
        INNER JOIN "roles" r ON r."Id" = u."roleId"
        WHERE up."projectId" = "projectUnitDetails"."Id"
          AND up."isActive" = true
          AND r."name" = '${roleName.replace(/'/g, "''")}'
      ) THEN "projectUnitDetails"."Id"
    END)
  `),
    "totalFieldOfficerAssignedUnits",
  ];
};

/**
 * Unit totals matching assignOfficer eligibility, by project districtId/stateId.
 * For CGO officers, pass cgoIds so totals are scoped to those CGOs and keyed as
 * `${geoId}::${cgoId}` (not "any CGO in the geo").
 * Optionally include Field Officer assignment count (only needed for FO card unassigned).
 */
const getEligibleUnitTotalsByGeoIds = async (
  fieldName,
  geoIds,
  { includeFieldOfficerAssigned = false, requireCgo = false, cgoIds = null } = {}
) => {
  const uniqueIds = [...new Set(geoIds.filter(Boolean))];
  if (!uniqueIds.length) {
    return new Map();
  }

  const uniqueCgoIds = requireCgo
    ? [...new Set((cgoIds || []).filter(Boolean))]
    : [];
  const groupByCgo = requireCgo && uniqueCgoIds.length > 0;

  const attributes = [
    [db.sequelize.col(`project.${fieldName}`), fieldName],
    [
      db.sequelize.fn("COUNT", db.sequelize.col("projectUnitDetails.Id")),
      "totalUnits",
    ],
  ];
  if (groupByCgo) {
    attributes.push([db.sequelize.col("project.cgoId"), "cgoId"]);
  }
  if (includeFieldOfficerAssigned) {
    attributes.push(buildFieldOfficerAssignedUnitCountAttr(requireCgo));
  }

  const group = [db.sequelize.col(`project.${fieldName}`)];
  if (groupByCgo) {
    group.push(db.sequelize.col("project.cgoId"));
  }

  const rows = await db.projectUnitDetails.findAll({
    attributes,
    where: ASSIGNMENT_ELIGIBLE_UNIT_WHERE,
    include: [
      {
        model: db.projects,
        as: "project",
        attributes: [],
        required: true,
        where: {
          [fieldName]: { [Op.in]: uniqueIds },
          ...buildAssignmentEligibleProjectWhere({
            requireCgo,
            cgoIds: groupByCgo ? uniqueCgoIds : null,
          }),
        },
      },
    ],
    group,
    subQuery: false,
    raw: true,
  });

  const counts = new Map();
  if (!groupByCgo) {
    for (const id of uniqueIds) {
      counts.set(id, { totalUnits: 0, totalFieldOfficerAssignedUnits: 0 });
    }
  }

  for (const row of rows) {
    const geoId =
      uniqueIds.find((id) => String(id) === String(row[fieldName])) ??
      row[fieldName];
    const key = groupByCgo
      ? buildCgoGeoTotalsKey(geoId, row.cgoId)
      : geoId;
    counts.set(key, {
      totalUnits: Number(row.totalUnits || 0),
      totalFieldOfficerAssignedUnits: Number(
        row.totalFieldOfficerAssignedUnits || 0
      ),
    });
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
const SCOPE_SAME_CGO = "same_cgo";
const SCOPE_SAME_STATE_SAME_CGO = "same_state_same_cgo";
const SCOPE_SAME_DISTRICT_SAME_CGO = "same_district_same_cgo";

const isScopedIdDifferent = (left, right) =>
  String(left ?? "") !== String(right ?? "");

const isGeoAllowedByScope = (
  scopeType,
  actor,
  { stateId, districtId, cgoId } = {}
) => {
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

  if (scopeType === SCOPE_SAME_CGO) {
    if (!actor?.cgoId || cgoId == null) {
      return false;
    }
    return !isScopedIdDifferent(cgoId, actor.cgoId);
  }

  if (scopeType === SCOPE_SAME_STATE_SAME_CGO) {
    if (
      !actor?.stateId ||
      stateId == null ||
      !actor?.cgoId ||
      cgoId == null
    ) {
      return false;
    }
    return (
      !isScopedIdDifferent(stateId, actor.stateId) &&
      !isScopedIdDifferent(cgoId, actor.cgoId)
    );
  }

  if (scopeType === SCOPE_SAME_DISTRICT_SAME_CGO) {
    if (
      !actor?.districtId ||
      districtId == null ||
      !actor?.cgoId ||
      cgoId == null
    ) {
      return false;
    }
    return (
      !isScopedIdDifferent(districtId, actor.districtId) &&
      !isScopedIdDifferent(cgoId, actor.cgoId)
    );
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
  { stateId, districtId, cgoId } = {}
) => {
  if (!actorId || !targetRoleId) {
    throw makeForbiddenError("You do not have permission to perform this action.");
  }

  const actor = await db.users.findByPk(actorId, {
    attributes: ["roleId", "stateId", "districtId", "cgoId"],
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
    cgoId,
  });

  if (!geoAllowed) {
    if (
      mapping.scopeType === SCOPE_SAME_DISTRICT ||
      mapping.scopeType === SCOPE_SAME_DISTRICT_SAME_CGO
    ) {
      throw makeForbiddenError(
        "You are not allowed to manage users outside your district."
      );
    }

    if (
      mapping.scopeType === SCOPE_SAME_STATE ||
      mapping.scopeType === SCOPE_SAME_STATE_SAME_CGO
    ) {
      throw makeForbiddenError(
        "You are not allowed to manage users outside your state."
      );
    }

    if (mapping.scopeType === SCOPE_SAME_CGO) {
      throw makeForbiddenError(
        "You are not allowed to manage users outside your CGO."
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
    attributes: ["roleId", "stateId", "districtId", "cgoId"],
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
    [SCOPE_SAME_CGO]: [],
    [SCOPE_SAME_STATE_SAME_CGO]: [],
    [SCOPE_SAME_DISTRICT_SAME_CGO]: [],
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

  if (rolesByScope[SCOPE_SAME_CGO].length && actor.cgoId) {
    scopeConditions.push({
      roleId: { [Op.in]: rolesByScope[SCOPE_SAME_CGO] },
      cgoId: actor.cgoId,
    });
  }

  if (
    rolesByScope[SCOPE_SAME_STATE_SAME_CGO].length &&
    actor.stateId &&
    actor.cgoId
  ) {
    scopeConditions.push({
      roleId: { [Op.in]: rolesByScope[SCOPE_SAME_STATE_SAME_CGO] },
      stateId: actor.stateId,
      cgoId: actor.cgoId,
    });
  }

  if (
    rolesByScope[SCOPE_SAME_DISTRICT_SAME_CGO].length &&
    actor.districtId &&
    actor.cgoId
  ) {
    scopeConditions.push({
      roleId: { [Op.in]: rolesByScope[SCOPE_SAME_DISTRICT_SAME_CGO] },
      districtId: actor.districtId,
      cgoId: actor.cgoId,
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

const isFieldOfficerRole = (role) =>
  !!role &&
  (role.name === FIELD_OFFICER_ROLE_NAME ||
    role.name === CGO_FIELD_OFFICER_ROLE_NAME);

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
  "alternateEmailId",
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

const createDecryptMemo = () => {
  const cache = new Map();
  return async (value) => {
    if (value === null || value === undefined || value === "") {
      return value;
    }
    const key = String(value);
    if (cache.has(key)) {
      return cache.get(key);
    }
    const promise = decryptFieldIfEncrypted(value);
    cache.set(key, promise);
    return promise;
  };
};

class UserService {
  async findUserByUniqueField(fieldName, plainValue, excludeUserId = null) {
    const normalized = normalize(plainValue);
    if (!normalized) return null;

    const users = await db.users.findAll({
      attributes: ["Id", fieldName],
      where: {
        ...NOT_DELETED,
        [fieldName]: { [Op.ne]: null },
      },
    });

    const decrypt = createDecryptMemo();

    for (const user of users) {
      if (excludeUserId && user.Id === excludeUserId) continue;

      const plain = await decrypt(user[fieldName]);
      if (normalize(plain) === normalized) return user;
    }

    return null;
  }

  /**
   * Match search against plaintext name fields and decrypted username/email/phone.
   * Scoped by baseWhere (role/state/district/etc.) so we don't scan the full table.
   */
  async findUserIdsMatchingSearch(baseWhere, searchTerm) {
    const needle = String(searchTerm || "").trim().toLowerCase();
    if (!needle) return null;

    const candidates = await db.users.findAll({
      attributes: ["Id", ...PLAIN_SEARCH_FIELDS, ...ENCRYPTED_SEARCH_FIELDS],
      where: baseWhere,
    });

    const decrypt = createDecryptMemo();
    const matchedIds = [];

    for (const user of candidates) {
      const plainHit = PLAIN_SEARCH_FIELDS.some((field) => {
        const value = user[field];
        return value && String(value).toLowerCase().includes(needle);
      });
      if (plainHit) {
        matchedIds.push(user.Id);
        continue;
      }

      for (const field of ENCRYPTED_SEARCH_FIELDS) {
        const plain = await decrypt(user[field]);
        if (plain && String(plain).toLowerCase().includes(needle)) {
          matchedIds.push(user.Id);
          break;
        }
      }
    }

    return matchedIds;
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
      cgoId,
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
      // FO / CGO FO: skip auto-assign on create — assignOfficer soft-deletes
      // other active FO assignments on those units (1 FO per unit).
      if (isOfficer && !isFieldOfficerRole(targetRole)) {
        const { assignOfficer } = require("./projectService");
        assignResult = await assignOfficer({
          userId: user.Id,
          actorId,
          transaction,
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

    const user = await db.users.findOne({ where: { Id: id, ...NOT_DELETED } });
    if (!user) {
      throw makeValidationError("User not found");
    }

    await assertUserManagementPermissionMapping(actorId, user.roleId, "edit_user", {
      stateId: stateId ?? user.stateId,
      districtId: districtId ?? user.districtId,
      cgoId: cgoId ?? user.cgoId,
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

    // State / District / CGO State / CGO District officers are auto-assigned all units in
    // their scope (see createUser). If the scope changes on edit, re-assign them.
    const previousScope = {
      roleId: user.roleId,
      stateId: user.stateId,
      districtId: user.districtId,
      cgoId: user.cgoId ?? null,
    };
    const nextScope = {
      roleId,
      stateId,
      districtId,
      cgoId: cgoId ?? null,
    };
    const scopeChanged = Object.keys(nextScope).some(
      (key) => String(previousScope[key] ?? "") !== String(nextScope[key] ?? "")
    );
    const shouldReassign =
      scopeChanged && isOfficer && !isFieldOfficerRole(targetRole);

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
      user.cgoId = cgoId ?? null;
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

      let assignResult = null;
      if (shouldReassign) {
        // Drop assignments from the old scope, then assign every unit in the new one.
        await db.userProjects.update(
          { isActive: false },
          { where: { userId: user.Id, isActive: true }, transaction }
        );
        const { assignOfficer } = require("./projectService");
        assignResult = await assignOfficer({
          userId: user.Id,
          actorId,
          transaction,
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

  async changeUserActiveStatus(userId, isActive) {
    const user = await db.users.findOne({
      where: { Id: userId, ...NOT_DELETED },
    });
    if (!user) {
      throw makeValidationError("User not found");
    }

    await user.update({ isActive });
    await redisService.delPattern("pms:users:*");

    return { isActive: user.isActive };
  }

  async softDeleteUser(userId, actorId = null) {
    const [user, actor] = await Promise.all([
      db.users.findOne({ where: { Id: userId, ...NOT_DELETED } }),
      actorId
        ? db.users.findByPk(actorId, {
            attributes: ["Id"],
            include: [{ model: db.roles, as: "role", attributes: ["name"] }],
          })
        : null,
    ]);

    if (!user) {
      throw makeValidationError("User not found");
    }
    if (actor?.role?.name !== ADMIN_ONLY_ROLE_NAME) {
      throw makeForbiddenError("Only Admin can delete users.");
    }

    await user.update({
      isDeleted: 1,
      isActive: false,
      tokenVersion: (user.tokenVersion || 1) + 1,
    });
    await redisService.delPattern("pms:users:*");

    return { Id: user.Id, isDeleted: 1, isActive: false };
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

    const andConditions = [scopeFilter, NOT_DELETED];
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
    const officerOnly = parseOfficerFilter(officer) === true;
    const searchTerm = (search || "").trim();

    const cacheKey = `pms:users:list:v12:${actorId || "anon"}:p${currentPage}:sz${limit}:s${searchTerm}:r${roleId || ""}:st${stateId || ""}:d${districtId || ""}:a${isActive || ""}:o${officer || ""}`;
    const cached = await redisService.get(cacheKey);
    if (cached) return cached;

    const emptyResult = {
      data: [],
      total: 0,
      totalActiveUsers: 0,
      page: currentPage,
      size: limit,
    };

    const scopeFilter = await buildViewableUsersScopeFilter(actorId, { roleId });
    if (!scopeFilter) return emptyResult;

    const andConditions = [scopeFilter, NOT_DELETED];

    if (stateId) andConditions.push({ stateId });
    if (districtId) andConditions.push({ districtId });

    const officerRoleFilter = await buildOfficerRoleIdFilter(officer);
    if (officerRoleFilter) andConditions.push(officerRoleFilter);

    // Scope used for encrypted search + active count (before isActive filter)
    const scopedWhere =
      andConditions.length === 1 ? andConditions[0] : { [Op.and]: andConditions };

    if (searchTerm) {
      const matchedIds = await this.findUserIdsMatchingSearch(scopedWhere, searchTerm);
      if (!matchedIds.length) {
        await redisService.set(cacheKey, emptyResult, officerOnly ? 120 : 60);
        return emptyResult;
      }
      andConditions.push({ Id: { [Op.in]: matchedIds } });
    }

    const isActiveFilter = parseIsActiveFilter(isActive);
    const baseConditions = [...andConditions];
    if (isActiveFilter !== undefined) {
      andConditions.push({ isActive: isActiveFilter });
    }

    const where =
      andConditions.length === 1 ? andConditions[0] : { [Op.and]: andConditions };

    const userAttributes = officerOnly
      ? ["Id", "firstName", "lastName", "name", "designation", "department", "isActive", "roleId", "stateId", "districtId", "cgoId", "createdAt", "updatedAt"]
      : [
          "Id",
          "firstName",
          "lastName",
          "name",
          "designation",
          "department",
          "username",
          "isActive",
          "email",
          "alternateEmailId",
          "phoneNumber",
          "stateId",
          "districtId",
          "blockId",
          "cgoId",
          "createdAt",
          "updatedAt",
        ];

    const includes = [
      { model: db.roles, as: "role", attributes: ["name"] },
      { model: db.states, as: "state", attributes: ["name"] },
      { model: db.districts, as: "district", attributes: ["name"] },
    ];
    if (!officerOnly) {
      includes.push({ model: db.blocks, as: "block", attributes: ["name"] });
    }

    const listPromise = db.users.findAll({
      where,
      attributes: userAttributes,
      include: includes,
      order: [["createdAt", "DESC"]],
      limit,
      offset,
    });

    const totalPromise = db.users.count({ where });
    // Officer assignment UI only needs `total`; skip extra active count.
    const activePromise = officerOnly
      ? Promise.resolve(null)
      : db.users.count({
          where: { [Op.and]: [...baseConditions, { isActive: true }] },
        });

    const [rows, total, totalActiveUsers] = await Promise.all([
      listPromise,
      totalPromise,
      activePromise,
    ]);

    const decrypt = createDecryptMemo();
    let assignedUnitCounts = new Map();
    let nonCgoDistrictTotals = new Map();
    let nonCgoStateTotals = new Map();
    let cgoDistrictTotals = new Map();
    let cgoStateTotals = new Map();
    let cgoOfficerRoleIdSet = new Set();

    if (officerOnly && rows.length) {
      const cgoOfficerRoleIds = await getCgoOfficerRoleIds();
      cgoOfficerRoleIdSet = new Set(cgoOfficerRoleIds.map(String));

      const cgoUsers = rows.filter((user) =>
        cgoOfficerRoleIdSet.has(String(user.roleId))
      );
      const nonCgoUsers = rows.filter(
        (user) => !cgoOfficerRoleIdSet.has(String(user.roleId))
      );
      const cgoUserCgoIds = cgoUsers.map((user) => user.cgoId);

      const [
        nonCgoAssigned,
        cgoAssigned,
        nonCgoDistrict,
        cgoDistrict,
        nonCgoState,
        cgoState,
      ] = await Promise.all([
        getAssignedUnitCountsByUserId(
          nonCgoUsers.map((user) => user.Id),
          { requireCgo: false }
        ),
        getAssignedUnitCountsByUserId(
          cgoUsers.map((user) => user.Id),
          { requireCgo: true }
        ),
        getEligibleUnitTotalsByGeoIds(
          "districtId",
          nonCgoUsers.map((user) => user.districtId),
          { includeFieldOfficerAssigned: true, requireCgo: false }
        ),
        getEligibleUnitTotalsByGeoIds(
          "districtId",
          cgoUsers.map((user) => user.districtId),
          {
            includeFieldOfficerAssigned: true,
            requireCgo: true,
            cgoIds: cgoUserCgoIds,
          }
        ),
        getEligibleUnitTotalsByGeoIds(
          "stateId",
          nonCgoUsers.map((user) => user.stateId),
          { includeFieldOfficerAssigned: false, requireCgo: false }
        ),
        getEligibleUnitTotalsByGeoIds(
          "stateId",
          cgoUsers.map((user) => user.stateId),
          {
            includeFieldOfficerAssigned: false,
            requireCgo: true,
            cgoIds: cgoUserCgoIds,
          }
        ),
      ]);

      assignedUnitCounts = new Map([...nonCgoAssigned, ...cgoAssigned]);
      nonCgoDistrictTotals = nonCgoDistrict;
      cgoDistrictTotals = cgoDistrict;
      nonCgoStateTotals = nonCgoState;
      cgoStateTotals = cgoState;
    }

    const emptyGeoStats = {
      totalUnits: 0,
      totalFieldOfficerAssignedUnits: 0,
    };

    const data = await Promise.all(
      rows.map(async (user) => {
        const roleName = await decrypt(user.role ? user.role.name : null);
        const base = {
          Id: user.Id,
          firstName: user.firstName,
          lastName: user.lastName,
          name: user.name,
          designation: user.designation,
          department: user.department,
          isActive: user.isActive,
          roleName,
          stateId: user.stateId,
          districtId: user.districtId,
          state: await decrypt(user.state ? user.state.name : null),
          district: await decrypt(user.district ? user.district.name : null),
          createdAt: user.createdAt,
          updatedAt: user.updatedAt,
        };

        if (!officerOnly) {
          return {
            ...base,
            username: await decrypt(user.username),
            email: await decrypt(user.email),
            alternateEmailId: await decrypt(user.alternateEmailId),
            phoneNumber: await decrypt(user.phoneNumber),
            block: await decrypt(user.block ? user.block.name : null),
            cgoId: user.cgoId,
          };
        }

        const requireCgo = cgoOfficerRoleIdSet.has(String(user.roleId));
        const totalAssignedUnits = assignedUnitCounts.get(user.Id) || 0;
        const districtTotals = requireCgo
          ? cgoDistrictTotals
          : nonCgoDistrictTotals;
        const stateTotals = requireCgo ? cgoStateTotals : nonCgoStateTotals;
        const districtKey =
          requireCgo && user.districtId && user.cgoId
            ? buildCgoGeoTotalsKey(user.districtId, user.cgoId)
            : user.districtId;
        const stateKey =
          requireCgo && user.stateId && user.cgoId
            ? buildCgoGeoTotalsKey(user.stateId, user.cgoId)
            : user.stateId;
        const districtStats = districtKey
          ? districtTotals.get(districtKey) || emptyGeoStats
          : emptyGeoStats;
        const stateStats = stateKey
          ? stateTotals.get(stateKey) || emptyGeoStats
          : emptyGeoStats;

        const totalUnitsInDistrict = districtStats.totalUnits;
        const totalUnitsInState = stateStats.totalUnits;
        let totalAssignableUnits = 0;
        let totalUnassignedUnits = 0;

        if (
          roleName === FIELD_OFFICER_ROLE_NAME ||
          roleName === DISTRICT_OFFICER_ROLE_NAME ||
          roleName === CGO_FIELD_OFFICER_ROLE_NAME ||
          roleName === CGO_DISTRICT_OFFICER_ROLE_NAME
        ) {
          totalAssignableUnits = totalUnitsInDistrict;
          totalUnassignedUnits = Math.max(
            0,
            totalUnitsInDistrict - totalAssignedUnits
          );
        } else if (
          roleName === STATE_OFFICER_ROLE_NAME ||
          roleName === CGO_STATE_OFFICER_ROLE_NAME
        ) {
          totalAssignableUnits = totalUnitsInState;
          totalUnassignedUnits = Math.max(
            0,
            totalUnitsInState - totalAssignedUnits
          );
        }

        return {
          ...base,
          totalAssignedUnits,
          totalUnitsInDistrict,
          totalUnitsInState,
          totalAssignableUnits,
          totalUnassignedUnits,
          totalUnitsInDistrictFieldOfficerUnassigned: Math.max(
            0,
            totalUnitsInDistrict - districtStats.totalFieldOfficerAssignedUnits
          ),
        };
      })
    );

    const result = {
      data,
      total,
      totalActiveUsers: totalActiveUsers ?? total,
      page: currentPage,
      size: limit,
    };

    await redisService.set(cacheKey, result, officerOnly ? 120 : 60);
    return result;
  }

  async getUserById(id) {
    const user = await db.users.findOne({
      where: { Id: id, ...NOT_DELETED },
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
      designation: user.designation,
      department: user.department,
      username: user.username,
      email: user.email,
      alternateEmailId: user.alternateEmailId,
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

  async getUsernameById(userId) {
    const id = String(userId || "").trim();
    if (!id) return null;

    const user = await db.users.findByPk(id, { attributes: ["username"] });
    if (!user || user.username == null || user.username === "") return null;

    const username = await decryptFieldIfEncrypted(user.username);
    return username == null || username === "" ? null : username;
  }
}

const userService = new UserService();
userService.decryptUserFieldsForResponse = decryptUserFieldsForResponse;
userService.decryptFieldIfEncrypted = decryptFieldIfEncrypted;
userService.parseOfficerFilter = parseOfficerFilter;
userService.OFFICER_ROLE_NAMES = OFFICER_ROLE_NAMES;

module.exports = userService;

