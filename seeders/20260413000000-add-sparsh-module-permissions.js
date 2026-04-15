"use strict";

const utils = require("../utils/generateUniqueId");
const randomId = () => utils.genrateUUI();

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const now = new Date();

    // 1. Add SPARSH module if not exists
    const [existingMod] = await queryInterface.sequelize.query(
      `SELECT "Id" FROM "appModules" WHERE slug = 'sparsh'`
    );

    let sparshModuleId;
    if (existingMod.length > 0) {
      sparshModuleId = existingMod[0].Id;
      console.log(`SPARSH module already exists (Id: ${sparshModuleId}), skipping insert.`);
    } else {
      const [[{ maxorder }]] = await queryInterface.sequelize.query(
        `SELECT MAX("order") AS maxorder FROM "appModules"`
      );
      const newOrder = (maxorder || 13) + 1;
      sparshModuleId = randomId();
      await queryInterface.bulkInsert("appModules", [{
        Id: sparshModuleId,
        name: "SPARSH",
        slug: "sparsh",
        icon: "sparsh",
        order: newOrder,
        isActive: true,
        createdAt: now,
        updatedAt: now
      }]);
      console.log(`✅ SPARSH module inserted (Id: ${sparshModuleId}, order: ${newOrder})`);
    }

    // 2. Add SPARSH permissions
    const sparshPermissions = [
      { name: "View SPARSH",             slug: "view_sparsh" },
      { name: "SPARSH Dashboard",        slug: "sparsh_dashboard" },
      { name: "SPARSH Bill Report",      slug: "sparsh_bill_report" },
      { name: "SPARSH Upload",           slug: "sparsh_upload" },
      { name: "SPARSH Upload Summary",   slug: "sparsh_upload_summary" },
      { name: "SPARSH Download Summary", slug: "sparsh_download_summary" },
      { name: "SPARSH Link Project",     slug: "sparsh_link_project" },
      { name: "SPARSH Approve/Reject",   slug: "sparsh_approve_reject" },
    ];

    const insertedPerms = [];
    for (const p of sparshPermissions) {
      const [ex] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appPermissions" WHERE slug = '${p.slug}'`
      );
      if (ex.length > 0) {
        console.log(`  Permission "${p.slug}" already exists, skipping.`);
        insertedPerms.push({ Id: ex[0].Id, ...p });
      } else {
        const permId = randomId();
        await queryInterface.bulkInsert("appPermissions", [{
          Id: permId,
          moduleId: sparshModuleId,
          name: p.name,
          slug: p.slug,
          isActive: true,
          createdAt: now,
          updatedAt: now
        }]);
        insertedPerms.push({ Id: permId, ...p });
        console.log(`  ✅ Permission inserted: ${p.slug}`);
      }
    }

    // 3. Grant all SPARSH permissions to core roles (Ad, SA, MA, CA)
    const [coreRoles] = await queryInterface.sequelize.query(
      `SELECT "Id", name, label FROM roles WHERE label IN ('Ad', 'SA', 'MA', 'CA')`
    );

    const rolePermRecords = [];
    for (const role of coreRoles) {
      for (const perm of insertedPerms) {
        const [ex] = await queryInterface.sequelize.query(
          `SELECT "Id" FROM "rolePermissions" 
           WHERE "roleId" = '${role.Id}' AND "moduleId" = '${sparshModuleId}' AND "permissionId" = '${perm.Id}'`
        );
        if (ex.length === 0) {
          rolePermRecords.push({
            Id: randomId(),
            roleId: role.Id,
            moduleId: sparshModuleId,
            permissionId: perm.Id,
            createdAt: now,
            updatedAt: now
          });
        }
      }
    }

    if (rolePermRecords.length > 0) {
      await queryInterface.bulkInsert("rolePermissions", rolePermRecords);
      console.log(`✅ Inserted ${rolePermRecords.length} role-permission grants for SPARSH`);
    } else {
      console.log("All SPARSH role-permissions already exist.");
    }
  },

  async down(queryInterface, Sequelize) {
    // Remove rolePermissions for SPARSH module
    const [mod] = await queryInterface.sequelize.query(
      `SELECT "Id" FROM "appModules" WHERE slug = 'sparsh'`
    );
    if (mod.length > 0) {
      const moduleId = mod[0].Id;
      await queryInterface.sequelize.query(
        `DELETE FROM "rolePermissions" WHERE "moduleId" = '${moduleId}'`
      );
      await queryInterface.sequelize.query(
        `DELETE FROM "appPermissions" WHERE "moduleId" = '${moduleId}'`
      );
      await queryInterface.sequelize.query(
        `DELETE FROM "appModules" WHERE "Id" = '${moduleId}'`
      );
      console.log("✅ SPARSH module, permissions, and role-permissions removed.");
    }
  }
};
