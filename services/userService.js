"use strict";

const db = require("../models");
const bcrypt = require("bcryptjs");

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

    // Uniqueness checks
    const existingUsername = await db.users.findOne({ where: { username } });
    if (existingUsername) {
      throw makeValidationError("Username already exists");
    }

    if (email) {
      const existingEmail = await db.users.findOne({ where: { email } });
      if (existingEmail) {
        throw makeValidationError("Email already exists");
      }
    }

    const existingPhone = await db.users.findOne({ where: { phoneNumber } });
    if (existingPhone) {
      throw makeValidationError("Phone number already exists");
    }

    const passwordHash = await hashPassword(password);

    const user = await db.users.create({
      firstName,
      lastName,
      name: `${firstName || ""} ${lastName || ""}`.trim() || null,
      email,
      phoneNumber,
      passwordHash,
      roleId,
      stateId,
      districtId,
      blockId,
      username,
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

    // If username is being changed, check uniqueness
    if (username && username !== user.username) {
      const existingUsername = await db.users.findOne({ where: { username } });
      if (existingUsername) {
        throw makeValidationError("Username already exists");
      }
    }

    // If email is being changed, check uniqueness
    if (email && email !== user.email) {
      const existingEmail = await db.users.findOne({ where: { email } });
      if (existingEmail) {
        throw makeValidationError("Email already exists");
      }
    }

    // If phone is being changed, check uniqueness
    if (phoneNumber && phoneNumber !== user.phoneNumber) {
      const existingPhone = await db.users.findOne({ where: { phoneNumber } });
      if (existingPhone) {
        throw makeValidationError("Phone number already exists");
      }
    }

    user.firstName = firstName;
    user.lastName = lastName;
    user.name = `${firstName || ""} ${lastName || ""}`.trim() || null;
    user.email = email;
    user.phoneNumber = phoneNumber;
    user.roleId = roleId;
    user.stateId = stateId;
    user.districtId = districtId;
    user.blockId = blockId;
    user.username = username;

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

