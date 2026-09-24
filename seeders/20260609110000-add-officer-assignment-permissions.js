"use strict";

const randomId = (prefix = "") => {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let result = prefix;
  for (let i = 0; i < 15 - prefix.length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
};

module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      // 1. Insert or get "Officer Assignment" module
      const [existingModules] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appModules" WHERE slug = 'officer-assignment' LIMIT 1`,
        { transaction }
      );

      let moduleId;
      if (existingModules.length > 0) {
        moduleId = existingModules[0].Id;
      } else {
        moduleId = randomId("m_");
        await queryInterface.sequelize.query(
          `INSERT INTO "appModules" ("Id", name, slug, icon, "order", "isActive", "createdAt", "updatedAt")
           VALUES ('${moduleId}', 'Officer Assignment', 'officer-assignment', 'user-check', 14, true, NOW(), NOW())`,
          { transaction }
        );
      }

      // 2. Clear existing permissions for Officer Assignment module to keep it clean and idempotent
      const [existingPerms] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appPermissions" WHERE "moduleId" = '${moduleId}'`,
        { transaction }
      );
      const existingPermIds = existingPerms.map(p => p.Id);

      if (existingPermIds.length > 0) {
        // Delete role assignments
        await queryInterface.sequelize.query(
          `DELETE FROM "rolePermissions" WHERE "permissionId" IN (${existingPermIds.map(id => `'${id}'`).join(',')})`,
          { transaction }
        );
        // Delete permissions themselves
        await queryInterface.sequelize.query(
          `DELETE FROM "appPermissions" WHERE "Id" IN (${existingPermIds.map(id => `'${id}'`).join(',')})`,
          { transaction }
        );
      }

      // 3. Define and Insert new permissions
      const newPerms = [
        { name: "View Project", slug: "view_project_officer_assignment" },
        { name: "View Roles", slug: "view_roles_officer_assignment" },
        { name: "Project Assignment", slug: "project_assignment" },
        { name: "View Users", slug: "view_users_officer_assignment" },
        { name: "View State filter", slug: "view_state_filter_officer_assignment" },
        { name: "View CGO filter", slug: "view_cgo_filter_officer_assignment" },
        { name: "View District Filter", slug: "view_district_filter_officer_assignment" },
        { name: "View CGO Officer", slug: "view_cgo_officer_assignment" },
        { name: "Assign Field Officer", slug: "assign_field_officer" },
        { name: "Create Field Officer", slug: "create_field_officer" },
        { name: "View officers", slug: "view_officers" },
      ];

      const insertedPerms = [];
      for (const p of newPerms) {
        const id = randomId("p_");
        await queryInterface.sequelize.query(
          `INSERT INTO "appPermissions" ("Id", "moduleId", name, slug, "isActive", "createdAt", "updatedAt")
           VALUES ('${id}', '${moduleId}', '${p.name.replace(/'/g, "''")}', '${p.slug}', true, NOW(), NOW())`,
          { transaction }
        );
        insertedPerms.push({ id, ...p });
      }

      // 4. Grant permissions to core roles
      const coreRoleLabels = ['Ad', 'SA', 'MA', 'CA', 'DA', 'IA'];
      const [roles] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM roles WHERE label IN (${coreRoleLabels.map(l => `'${l}'`).join(',')})`,
        { transaction }
      );

      for (const role of roles) {
        // We also want to make sure they have general screen access record (permissionId: null) if it doesn't exist
        const [screenAccessExists] = await queryInterface.sequelize.query(
          `SELECT "Id" FROM "rolePermissions" WHERE "roleId" = '${role.Id}' AND "moduleId" = '${moduleId}' AND "permissionId" IS NULL`,
          { transaction }
        );
        if (screenAccessExists.length === 0) {
          await queryInterface.sequelize.query(
            `INSERT INTO "rolePermissions" ("Id", "roleId", "moduleId", "permissionId", "createdAt", "updatedAt")
             VALUES ('rp_' || SUBSTRING(MD5(RANDOM()::TEXT), 1, 12), '${role.Id}', '${moduleId}', NULL, NOW(), NOW())`,
            { transaction }
          );
        }

        // Add explicit permissions
        for (const perm of insertedPerms) {
          await queryInterface.sequelize.query(
            `INSERT INTO "rolePermissions" ("Id", "roleId", "moduleId", "permissionId", "createdAt", "updatedAt")
             VALUES ('rp_' || SUBSTRING(MD5(RANDOM()::TEXT), 1, 12), '${role.Id}', '${moduleId}', '${perm.id}', NOW(), NOW())`,
            { transaction }
          );
        }
      }

      await transaction.commit();
      console.log("Officer Assignment module and permissions seeded successfully.");
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const [existingModules] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appModules" WHERE slug = 'officer-assignment' LIMIT 1`,
        { transaction }
      );

      if (existingModules.length > 0) {
        const moduleId = existingModules[0].Id;

        // Delete all role permissions for this module
        await queryInterface.sequelize.query(
          `DELETE FROM "rolePermissions" WHERE "moduleId" = '${moduleId}'`,
          { transaction }
        );

        // Delete all permissions for this module
        await queryInterface.sequelize.query(
          `DELETE FROM "appPermissions" WHERE "moduleId" = '${moduleId}'`,
          { transaction }
        );

        // Delete the module itself
        await queryInterface.sequelize.query(
          `DELETE FROM "appModules" WHERE "Id" = '${moduleId}'`,
          { transaction }
        );
      }

      await transaction.commit();
      console.log("Officer Assignment module and permissions rolled back successfully.");
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }
};
