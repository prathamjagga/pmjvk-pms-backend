"use strict";

/**
 * User soft-delete (single migration):
 * 1) users.isDeleted (default 0)
 * 2) Drop full unique on username/email/phone; optional partial unique WHERE isDeleted = 0
 * 3) delete_user permission — Admin only
 */

const { Op } = require("sequelize");
const { genrateUUI } = require("../utils/generateUniqueId");

const CREDENTIAL_FIELDS = ["username", "email", "phoneNumber"];
const KNOWN_UNIQUE_NAMES = [
  "users_username_unique",
  "users_username_key",
  "users_username_key1",
  "users_email_key",
  "users_email_key1",
  "users_email_unique",
  "users_phoneNumber_key",
  "users_phoneNumber_key1",
  "users_phoneNumber_key2",
  "users_phoneNumber_unique",
  "users_username_unique_active",
  "users_email_unique_active",
  "users_phoneNumber_unique_active",
];
const PARTIAL_UNIQUES = [
  { name: "users_username_unique_active", fields: ["username"] },
  { name: "users_email_unique_active", fields: ["email"] },
  { name: "users_phoneNumber_unique_active", fields: ["phoneNumber"] },
];

const MODULE_SLUG = "user-management";
const DELETE_SLUG = "delete_user";
const DELETE_NAME = "Delete User";
const ADMIN_ROLE_NAME = "Admin";

const indexFieldName = (field) =>
  typeof field === "string"
    ? field
    : field?.attribute || field?.name || field?.column || null;

const dropByName = async (queryInterface, name) => {
  try {
    await queryInterface.removeConstraint("users", name);
  } catch {
    /* not a constraint */
  }
  try {
    await queryInterface.removeIndex("users", name);
  } catch {
    /* already gone */
  }
};

const ensureIsDeletedColumn = async (queryInterface, Sequelize) => {
  const table = await queryInterface.describeTable("users");
  if (!table.isDeleted) {
    await queryInterface.addColumn("users", "isDeleted", {
      type: Sequelize.SMALLINT,
      allowNull: false,
      defaultValue: 0,
    });
    return;
  }

  await queryInterface.bulkUpdate("users", { isDeleted: 0 }, { isDeleted: null });
  if (table.isDeleted.allowNull !== false) {
    await queryInterface.changeColumn("users", "isDeleted", {
      type: Sequelize.SMALLINT,
      allowNull: false,
      defaultValue: 0,
    });
  }
};

const replaceCredentialUniques = async (queryInterface) => {
  const indexes = await queryInterface.showIndex("users");
  for (const index of indexes) {
    if (!index.unique || index.primary || index.name === "users_pkey") continue;
    const covers = (index.fields || []).some((f) =>
      CREDENTIAL_FIELDS.includes(indexFieldName(f))
    );
    if (covers) await dropByName(queryInterface, index.name);
  }

  for (const name of KNOWN_UNIQUE_NAMES) {
    await dropByName(queryInterface, name);
  }

  const remaining = new Set(
    (await queryInterface.showIndex("users")).map((i) => i.name)
  );

  for (const { name, fields } of PARTIAL_UNIQUES) {
    if (remaining.has(name)) continue;
    const column = fields[0];
    const [dups] = await queryInterface.sequelize.query(
      `SELECT 1 FROM "users"
       WHERE "isDeleted" = 0 AND "${column}" IS NOT NULL
       GROUP BY "${column}" HAVING COUNT(*) > 1 LIMIT 1`
    );
    if (dups.length) {
      console.warn(
        `[skip] ${name}: active duplicate "${column}" values; app-level uniqueness only`
      );
      continue;
    }
    await queryInterface.addIndex("users", fields, {
      name,
      unique: true,
      where: { isDeleted: 0 },
    });
  }
};

const ensureDeletePermissionAdminOnly = async (queryInterface) => {
  const {
    appModules,
    appPermissions,
    rolePermissions,
    permissionMappings,
    roles,
  } = require("../models");

  const module = await appModules.findOne({ where: { slug: MODULE_SLUG } });
  if (!module) {
    throw new Error(`Module "${MODULE_SLUG}" not found.`);
  }

  const adminRole = await roles.findOne({
    where: { name: ADMIN_ROLE_NAME },
    attributes: ["Id"],
  });
  if (!adminRole) {
    throw new Error(`Role "${ADMIN_ROLE_NAME}" not found.`);
  }

  const [permission] = await appPermissions.findOrCreate({
    where: { moduleId: module.Id, slug: DELETE_SLUG },
    defaults: { Id: genrateUUI(), name: DELETE_NAME, isActive: true },
  });

  if (permission.name !== DELETE_NAME) {
    await permission.update({ name: DELETE_NAME });
  }

  await rolePermissions.destroy({
    where: {
      permissionId: permission.Id,
      roleId: { [Op.ne]: adminRole.Id },
    },
  });

  await rolePermissions.findOrCreate({
    where: {
      roleId: adminRole.Id,
      moduleId: module.Id,
      permissionId: permission.Id,
    },
    defaults: { Id: genrateUUI() },
  });

  await permissionMappings.destroy({
    where: { permissionId: permission.Id },
  });
};

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await ensureIsDeletedColumn(queryInterface, Sequelize);
    await replaceCredentialUniques(queryInterface);
    await ensureDeletePermissionAdminOnly(queryInterface);
  },

  async down(queryInterface) {
    const {
      appModules,
      appPermissions,
      rolePermissions,
      permissionMappings,
    } = require("../models");

    const module = await appModules.findOne({ where: { slug: MODULE_SLUG } });
    if (module) {
      const permission = await appPermissions.findOne({
        where: { moduleId: module.Id, slug: DELETE_SLUG },
        attributes: ["Id"],
      });
      if (permission) {
        await permissionMappings.destroy({ where: { permissionId: permission.Id } });
        await rolePermissions.destroy({ where: { permissionId: permission.Id } });
        await appPermissions.destroy({ where: { Id: permission.Id } });
      }
    }

    for (const { name } of PARTIAL_UNIQUES) {
      await dropByName(queryInterface, name);
    }

    const table = await queryInterface.describeTable("users");
    if (table.isDeleted) {
      await queryInterface.removeColumn("users", "isDeleted");
    }
  },
};
