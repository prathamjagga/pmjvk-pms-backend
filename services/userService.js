"use strict";

const db = require("../models");
const bcrypt = require("bcryptjs");
const {
  hashSensitiveValue,
  compareSensitiveValue,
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

class UserService {
  async findUserBySensitiveField(fieldName, plainValue, excludeUserId = null) {
    const normalized = normalize(plainValue);
    if (!normalized) return null;
    const users = await db.users.findAll();
    for (const user of users) {
      if (excludeUserId && user.Id === excludeUserId) continue;
      if (await compareSensitiveValue(normalized, user[fieldName])) {
        return user;
      }
    }
    return null;
  }

  async createUser(payload) {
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

    if (!isValidEmail(email)) {
      throw makeValidationError("Invalid email format");
    }

    // Uniqueness checks
    const existingUsername = await this.findUserBySensitiveField(
      "username",
      username
    );
    if (existingUsername) {
      throw makeValidationError("Username already exists");
    }

    const existingEmail = await this.findUserBySensitiveField("email", email);
    if (existingEmail) {
      throw makeValidationError("Email already exists");
    }

    const existingPhone = await this.findUserBySensitiveField(
      "phoneNumber",
      phoneNumber
    );
    if (existingPhone) {
      throw makeValidationError("Phone number already exists");
    }

    const passwordHash = await hashPassword(password);
    const hashedFirstName = await hashSensitiveValue(firstName);
    const hashedLastName = await hashSensitiveValue(lastName);
    const hashedEmail = await hashSensitiveValue(email);
    const hashedPhoneNumber = await hashSensitiveValue(phoneNumber);
    const hashedUsername = await hashSensitiveValue(username);
    const fullName = `${firstName || ""} ${lastName || ""}`.trim() || null;
    const hashedName = await hashSensitiveValue(fullName);

    const user = await db.users.create({
      firstName: hashedFirstName,
      lastName: hashedLastName,
      name: hashedName,
      email: hashedEmail,
      phoneNumber: hashedPhoneNumber,
      passwordHash,
      roleId,
      stateId,
      districtId,
      blockId,
      username: hashedUsername,
    });

    return user;
  }

  async updateUser(id, payload) {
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

    if (!isValidEmail(email)) {
      throw makeValidationError("Invalid email format");
    }

    // If username is being changed, check uniqueness
    if (username) {
      const existingUsername = await this.findUserBySensitiveField(
        "username",
        username,
        user.Id
      );
      if (existingUsername) {
        throw makeValidationError("Username already exists");
      }
    }

    // If email is being changed, check uniqueness
    if (email) {
      const existingEmail = await this.findUserBySensitiveField(
        "email",
        email,
        user.Id
      );
      if (existingEmail) {
        throw makeValidationError("Email already exists");
      }
    }

    // If phone is being changed, check uniqueness
    if (phoneNumber) {
      const existingPhone = await this.findUserBySensitiveField(
        "phoneNumber",
        phoneNumber,
        user.Id
      );
      if (existingPhone) {
        throw makeValidationError("Phone number already exists");
      }
    }

    const fullName = `${firstName || ""} ${lastName || ""}`.trim() || null;
    user.firstName = await hashSensitiveValue(firstName);
    user.lastName = await hashSensitiveValue(lastName);
    user.name = await hashSensitiveValue(fullName);
    user.email = await hashSensitiveValue(email);
    user.phoneNumber = await hashSensitiveValue(phoneNumber);
    user.roleId = roleId;
    user.stateId = stateId;
    user.districtId = districtId;
    user.blockId = blockId;
    user.username = await hashSensitiveValue(username);

    if (password) {
      user.passwordHash = await hashPassword(password);
    }

    await user.save();
    return user;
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

    return rows.map((row) => ({
      roleId: row.roleId,
      roleName: row.role ? row.role.name : null,
      count: Number(row.get("count")),
    }));
  }

  async getAllUsers({ page = 1, size = 10, search, roleId }) {
    const { Op } = db.Sequelize;

    const where = {};

    if (roleId) {
      where.roleId = roleId;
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

    const limit = parseInt(size, 10) || 10;
    const currentPage = parseInt(page, 10) || 1;
    const offset = (currentPage - 1) * limit;

    const { count, rows } = await db.users.findAndCountAll({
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
    });

    const data = rows.map((user) => ({
      firstName: user.firstName,
      lastName: user.lastName,
      name: user.name,
      isActive: user.isActive,
      roleName: user.role ? user.role.name : null,
      email: user.email,
      state: user.state ? user.state.name : null,
      district: user.district ? user.district.name : null,
      block: user.block ? user.block.name : null,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      Id: user.Id
    }));

    return {
      data,
      total: count,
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

    return {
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
    };
  }
}

module.exports = new UserService();

