"use strict";

const db = require("../models");
const bcrypt = require("bcryptjs");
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

class UserService {
  async findUserByUniqueField(fieldName, plainValue, excludeUserId = null) {
    const normalized = normalize(plainValue);
    if (!normalized) return null;
    const user = await db.users.findOne({
      where: { [fieldName]: normalized },
    });

    if (!user) return null;
    if (excludeUserId && user.Id === excludeUserId) return null;
    return user;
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
    const existingUsername = await this.findUserByUniqueField(
      "username",
      username
    );
    if (existingUsername) {
      throw makeValidationError("Username already exists");
    }

    const existingEmail = await this.findUserByUniqueField("email", email);
    if (existingEmail) {
      throw makeValidationError("Email already exists");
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
    const normalizedEmail = normalize(email);
    const normalizedPhoneNumber = normalize(phoneNumber);
    const normalizedUsername = normalize(username);

    const user = await db.users.create({
      firstName: normalizedFirstName,
      lastName: normalizedLastName,
      name: fullName,
      email: normalizedEmail,
      phoneNumber: normalizedPhoneNumber,
      passwordHash,
      roleId,
      stateId,
      districtId,
      blockId,
      username: normalizedUsername,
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
      const existingUsername = await this.findUserByUniqueField(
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
      const existingEmail = await this.findUserByUniqueField(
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
    user.firstName = normalize(firstName);
    user.lastName = normalize(lastName);
    user.name = fullName;
    user.email = normalize(email);
    user.phoneNumber = normalize(phoneNumber);
    user.roleId = roleId;
    user.stateId = stateId;
    user.districtId = districtId;
    user.blockId = blockId;
    user.username = normalize(username);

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

