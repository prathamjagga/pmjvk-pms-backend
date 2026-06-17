"use strict";

const db = require("../models");
const bcrypt = require("bcryptjs");
const { Op } = db.Sequelize;
const {
  encryptStringWithPublicKey,
  decryptStringWithPrivateKey,
} = require("../utils/crypto");
const {
  isValidEmail,
  normalize,
} = require("../utils/userSensitiveFields");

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

const assertUserManagementPermissionMapping = async (
  actorId,
  targetRoleId,
  permissionSlug
) => {
  if (!actorId || !targetRoleId) {
    throw makeForbiddenError("You do not have permission to perform this action.");
  }

  const actor = await db.users.findByPk(actorId, {
    attributes: ["roleId"],
  });

  if (!actor?.roleId) {
    throw makeForbiddenError("You do not have permission to perform this action.");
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
    attributes: ["Id"],
  });

  if (!mapping) {
    throw makeForbiddenError(
      "You do not have permission to perform this action on this user role."
    );
  }
};

const getViewableTargetRoleIds = async (actorId) => {
  if (!actorId) {
    return [];
  }

  const actor = await db.users.findByPk(actorId, {
    attributes: ["roleId"],
  });

  if (!actor?.roleId) {
    return [];
  }

  const module = await db.appModules.findOne({
    where: { slug: USER_MANAGEMENT_MODULE_SLUG, isActive: true },
    attributes: ["Id"],
  });

  if (!module) {
    return [];
  }

  const permission = await db.appPermissions.findOne({
    where: { slug: "view_users", moduleId: module.Id, isActive: true },
    attributes: ["Id"],
  });

  if (!permission) {
    return [];
  }

  const mappings = await db.permissionMappings.findAll({
    where: {
      actorRoleId: actor.roleId,
      permissionId: permission.Id,
    },
    attributes: ["targetRoleId"],
  });

  return [...new Set(mappings.map((mapping) => mapping.targetRoleId))];
};

const OFFICER_ROLE_NAMES = ["District Officer", "Field Officer", "State Officer"];
const STATE_OFFICER_ROLE_NAME = "State Officer";
const DISTRICT_OFFICER_ROLE_NAME = "District Officer";
const FIELD_OFFICER_ROLE_NAME = "Field Officer";

const isOfficerRole = (role) =>
  !!role && OFFICER_ROLE_NAMES.includes(role.name);

const getEligibleProjectIds = async ({ stateId, districtId }, transaction) => {
  const where = {
    refStatusId: 1,
    [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }],
  };

  if (stateId) {
    where.stateId = stateId;
  } else if (districtId) {
    where.districtId = districtId;
  } else {
    return [];
  }

  const projects = await db.projects.findAll({
    where,
    attributes: ["Id"],
    transaction,
  });

  return projects.map((project) => project.Id);
};

const getEligibleUnitIdsForProjects = async (projectIds, transaction) => {
  if (!projectIds.length) {
    return [];
  }

  const units = await db.projectUnitDetails.findAll({
    where: {
      projectId: { [Op.in]: projectIds },
      refStatusId: 1,
      [Op.and]: [
        { [Op.or]: [{ droppedUnit: null }, { droppedUnit: { [Op.lte]: 0 } }] },
        { [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }] },
      ],
    },
    attributes: ["Id"],
    transaction,
  });

  return units.map((unit) => unit.Id);
};

const createUserProjectAssignments = async (userId, unitIds, transaction) => {
  if (!unitIds.length) {
    return;
  }

  await db.userProjects.bulkCreate(
    unitIds.map((unitId) => ({
      userId,
      projectId: unitId,
      status: "ASSIGNED",
      isActive: true,
      remarks: null,
    })),
    { transaction }
  );
};

const deactivateActiveUnitAssignments = async (unitIds, transaction) => {
  if (!unitIds.length) {
    return;
  }

  await db.userProjects.update(
    { isActive: false },
    {
      where: {
        projectId: { [Op.in]: unitIds },
        isActive: true,
      },
      transaction,
    }
  );
};

const assignOfficerUnitsOnUserCreate = async ({
  userId,
  roleName,
  stateId,
  districtId,
  transaction,
}) => {
  if (roleName === STATE_OFFICER_ROLE_NAME) {
    const projectIds = await getEligibleProjectIds({ stateId }, transaction);
    const unitIds = await getEligibleUnitIdsForProjects(projectIds, transaction);
    await createUserProjectAssignments(userId, unitIds, transaction);
    return;
  }

  if (
    roleName === DISTRICT_OFFICER_ROLE_NAME ||
    roleName === FIELD_OFFICER_ROLE_NAME
  ) {
    const projectIds = await getEligibleProjectIds({ districtId }, transaction);
    const unitIds = await getEligibleUnitIdsForProjects(projectIds, transaction);

    if (roleName === FIELD_OFFICER_ROLE_NAME) {
      await deactivateActiveUnitAssignments(unitIds, transaction);
    }

    await createUserProjectAssignments(userId, unitIds, transaction);
  }
};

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
  "firstName",
  "lastName",
  "name",
  "email",
  "phoneNumber",
  "username"
];

const decryptUserFieldsForResponse = async (userRecord) => {
  const userData = userRecord?.toJSON ? userRecord.toJSON() : { ...userRecord };

  for (const field of SENSITIVE_USER_FIELDS) {
    const encryptedValue = userData[field];
    if (!encryptedValue) {
      continue;
    }

    try {
      userData[field] = await decryptStringWithPrivateKey(
        String(encryptedValue),
        process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
      );
    } catch (error) {
      throw error;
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
      try {
        decryptedValue = await decryptStringWithPrivateKey(
          String(encryptedValue),
          process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
        );
      } catch (error) {
        // Skip rows with invalid ciphertext in this field.
        continue;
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
      username,
    } = payload;

    await assertUserManagementPermissionMapping(actorId, roleId, "create_user");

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

    const existingPhone = await this.findUserByUniqueField(
      "phoneNumber",
      phoneNumber
    );
    if (existingPhone) {
      throw makeValidationError("Phone number already exists");
    }

    const passwordHash = await hashPassword(password);
    const fullName = `${firstName || ""} ${lastName || ""}`.trim() || null;
    const normalizedFirstName = normalize(firstName);
    const normalizedLastName = normalize(lastName);
    const normalizedPhoneNumber = normalize(phoneNumber);
    const encryptedFirstName = await encryptUserField(normalizedFirstName);
    const encryptedLastName = await encryptUserField(normalizedLastName);
    const encryptedName = await encryptUserField(fullName);
    const encryptedEmail = normalizedEmail
      ? await encryptUserField(normalizedEmail)
      : null;
    const encryptedPhoneNumber = await encryptUserField(normalizedPhoneNumber);
    const encryptedUsername = await encryptUserField(resolvedUsername);

    const transaction = await db.sequelize.transaction();

    try {
      const user = await db.users.create(
        {
          firstName: encryptedFirstName,
          lastName: encryptedLastName,
          name: encryptedName,
          email: encryptedEmail,
          phoneNumber: encryptedPhoneNumber,
          passwordHash,
          roleId,
          stateId,
          districtId,
          blockId: isOfficer ? blockId ?? null : blockId,
          username: encryptedUsername,
        },
        { transaction }
      );

      await assignOfficerUnitsOnUserCreate({
        userId: user.Id,
        roleName: targetRole?.name,
        stateId,
        districtId,
        transaction,
      });

      await transaction.commit();

      const dec = decryptUserFieldsForResponse(user);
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
      username,
    } = payload;

    const user = await db.users.findByPk(id);
    if (!user) {
      throw makeValidationError("User not found");
    }

    await assertUserManagementPermissionMapping(actorId, user.roleId, "edit_user");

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
      user.firstName = await encryptUserField(firstName);
      user.lastName = await encryptUserField(lastName);
      user.name = await encryptUserField(fullName);
      if (normalizedEmail) {
        user.email = await encryptUserField(normalizedEmail);
      }
      user.phoneNumber = await encryptUserField(phoneNumber);
      user.roleId = roleId;
      user.stateId = stateId;
      user.districtId = districtId;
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

    return { isActive: user.isActive };
  }

  async getCountsByRole() {
    const { Sequelize } = db;

    const rows = await db.users.findAll({
      attributes: [
        "roleId",
        [Sequelize.fn("COUNT", Sequelize.col("users.Id")), "count"],
      ],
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

    return Promise.all(
      rows.map(async (row) => ({
        roleId: row.roleId,
        roleName: await decryptFieldIfEncrypted(row.role ? row.role.name : null),
        count: Number(row.get("count")),
      }))
    );
  }

  async getAllUsers({ page = 1, size = 10, search, roleId, stateId, districtId, actorId }) {
    const { Op } = db.Sequelize;

    const limit = parseInt(size, 10) || 10;
    const currentPage = parseInt(page, 10) || 1;
    const offset = (currentPage - 1) * limit;

    const viewableRoleIds = await getViewableTargetRoleIds(actorId);

    if (!viewableRoleIds.length) {
      return {
        data: [],
        total: 0,
        totalActiveUsers: 0,
        page: currentPage,
        size: limit,
      };
    }

    let effectiveRoleIds = viewableRoleIds;
    if (roleId) {
      if (!viewableRoleIds.includes(roleId)) {
        return {
          data: [],
          total: 0,
          totalActiveUsers: 0,
          page: currentPage,
          size: limit,
        };
      }
      effectiveRoleIds = [roleId];
    }

    const where = {
      roleId: { [Op.in]: effectiveRoleIds },
    };

    if (stateId) {
      where.stateId = stateId;
    }
    if (districtId) {
      where.districtId = districtId;
    }

    if (search) {
      const like = `%${search}%`;
      where[Op.or] = [
        { firstName: { [Op.like]: like } },
        { lastName: { [Op.like]: like } },
        { email: { [Op.like]: like } },
        { username: { [Op.like]: like } },
      ];
    }

    const activeWhere = { ...where, isActive: true };

    const [{ count, rows }, totalActiveUsers] = await Promise.all([
      db.users.findAndCountAll({
        where,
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
        ],
        order: [["createdAt", "DESC"]],
        limit,
        offset,
      }),
      db.users.count({ where: activeWhere }),
    ]);

    const data = await Promise.all(
      rows.map(async (user) => ({
        firstName: await decryptFieldIfEncrypted(user.firstName),
        lastName: await decryptFieldIfEncrypted(user.lastName),
        name: await decryptFieldIfEncrypted(user.name),
        isActive: user.isActive,
        roleName: await decryptFieldIfEncrypted(user.role ? user.role.name : null),
        email: await decryptFieldIfEncrypted(user.email),
        phoneNumber: await decryptFieldIfEncrypted(user.phoneNumber),
        state: await decryptFieldIfEncrypted(user.state ? user.state.name : null),
        district: await decryptFieldIfEncrypted(user.district ? user.district.name : null),
        block: await decryptFieldIfEncrypted(user.block ? user.block.name : null),
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
        Id: user.Id
      }))
    );

    return {
      data,
      total: count,
      totalActiveUsers,
      page: currentPage,
      size: limit,
    };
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
      role: user.role || null,
      state: user.state || null,
      district: user.district || null,
      block: user.block || null,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    });
  }
}

const userService = new UserService();
userService.decryptUserFieldsForResponse = decryptUserFieldsForResponse;
userService.decryptFieldIfEncrypted = decryptFieldIfEncrypted;

module.exports = userService;

