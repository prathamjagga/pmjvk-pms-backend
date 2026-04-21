"use strict";

const utils = require("../utils/generateUniqueId");
const randomId = () => utils.genrateUUI();

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const now = new Date();

    // 1. Ensure only one SPARSH module exists and get its ID
    const [matchingModules] = await queryInterface.sequelize.query(
      `SELECT "Id" FROM "appModules" WHERE slug = 'sparsh' ORDER BY "createdAt" ASC`
    );

    let sparshModuleId;
    if (matchingModules.length > 0) {
      sparshModuleId = matchingModules[0].Id;
      console.log(`SPARSH module found (Id: ${sparshModuleId}).`);
      
      // Ensure the module is active
      await queryInterface.sequelize.query(
        `UPDATE "appModules" SET "isActive" = true, name = 'SPARSH', "updatedAt" = NOW() WHERE "Id" = '${sparshModuleId}'`
      );

      // Cleanup duplicate modules if any
      if (matchingModules.length > 1) {
        const extraModuleIds = matchingModules.slice(1).map(m => m.Id);
        console.log(`Cleaning up ${extraModuleIds.length} duplicate SPARSH modules...`);
        
        // Delete role permissions and app permissions for extra modules
        for (const mid of extraModuleIds) {
          await queryInterface.sequelize.query(`DELETE FROM "rolePermissions" WHERE "moduleId" = '${mid}'`);
          await queryInterface.sequelize.query(`DELETE FROM "appPermissions" WHERE "moduleId" = '${mid}'`);
          await queryInterface.sequelize.query(`DELETE FROM "appModules" WHERE "Id" = '${mid}'`);
        }
      }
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
      console.log(`✅ SPARSH module created (Id: ${sparshModuleId}, order: ${newOrder})`);
    }

    // 2. Add SPARSH permissions
    const sparshPermissions = [
      { name: "View Payment File Section", slug: "view_payment_file_section" },
      { name: "View Summary Section",      slug: "view_summary_section" },
      { name: "SPARSH Dashboard",        slug: "sparsh_dashboard" },
      { name: "SPARSH Bill Report",      slug: "sparsh_bill_report" },
      { name: "SPARSH Upload",           slug: "sparsh_upload" },
      { name: "SPARSH Download Excel",   slug: "sparsh_download_excel" },
      { name: "SPARSH Link Project",     slug: "sparsh_link_project" },
      { name: "SPARSH Approve/Reject",   slug: "sparsh_approve_reject" },
    ];

    const insertedPerms = [];
    for (const p of sparshPermissions) {
      // Find permission by slug (any module) to rescue orphan or mislinked permissions
      const [ex] = await queryInterface.sequelize.query(
        `SELECT "Id", "moduleId" FROM "appPermissions" WHERE slug = '${p.slug}'`
      );

      if (ex.length > 0) {
        const permId = ex[0].Id;
        // Update to correct moduleId and ensure isActive: true
        await queryInterface.sequelize.query(
          `UPDATE "appPermissions" SET "moduleId" = '${sparshModuleId}', name = '${p.name}', "isActive" = true, "updatedAt" = NOW() WHERE "Id" = '${permId}'`
        );
        insertedPerms.push({ Id: permId, ...p });
        console.log(`  ✅ Permission updated/verified: ${p.slug}`);

        // Cleanup duplicates for the same slug if any
        if (ex.length > 1) {
            const extraPermIds = ex.slice(1).map(e => e.Id);
            for (const epid of extraPermIds) {
                await queryInterface.sequelize.query(`DELETE FROM "rolePermissions" WHERE "permissionId" = '${epid}'`);
                await queryInterface.sequelize.query(`DELETE FROM "appPermissions" WHERE "Id" = '${epid}'`);
            }
            console.log(`  🧹 Cleaned up duplicate slug entries for: ${p.slug}`);
        }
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

    // Remove deprecated permissions (replaced by new ones).
    const deprecatedSlugs = ['sparsh_upload_summary', 'view_sparsh', 'sparsh_download_summary'];
    for (const slug of deprecatedSlugs) {
      const [deprecatedPermRows] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appPermissions" WHERE "moduleId" = '${sparshModuleId}' AND "slug" = '${slug}'`
      );
      if (deprecatedPermRows.length > 0) {
        const deprecatedPermId = deprecatedPermRows[0].Id;
        await queryInterface.sequelize.query(
          `DELETE FROM "rolePermissions" WHERE "permissionId" = '${deprecatedPermId}'`
        );
        await queryInterface.sequelize.query(
          `DELETE FROM "appPermissions" WHERE "Id" = '${deprecatedPermId}'`
        );
        console.log(`  ✅ Deprecated permission removed: ${slug}`);
      }
    }

    // 3. Grant all SPARSH permissions to core roles (Ad, SA, MA, CA, DA, IA)
    const [coreRoles] = await queryInterface.sequelize.query(
      `SELECT "Id", name, label FROM roles WHERE label IN ('Ad', 'SA', 'MA', 'CA', 'DA', 'IA')`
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

    // 4. Align SPARSH dashboard/bill-report/upload permissions with existing role capabilities
    const [rolePermissionRows] = await queryInterface.sequelize.query(
      `SELECT rp."roleId", ap."slug"
       FROM "rolePermissions" rp
       JOIN "appPermissions" ap ON ap."Id" = rp."permissionId"
       WHERE ap."slug" IN ('view_sparsh', 'sparsh_upload', 'view_vouchers')`
    );

    const permBySlug = insertedPerms.reduce((acc, item) => {
      acc[item.slug] = item.Id;
      return acc;
    }, {});

    const roleFlags = new Map();
    for (const row of rolePermissionRows) {
      if (!roleFlags.has(row.roleId)) {
        roleFlags.set(row.roleId, {
          hasViewPaymentFile: false,
          hasViewSummary: false,
          hasUpload: false,
          hasViewVouchers: false,
        });
      }
      const flags = roleFlags.get(row.roleId);
      if (row.slug === "view_payment_file_section") flags.hasViewPaymentFile = true;
      if (row.slug === "view_summary_section") flags.hasViewSummary = true;
      if (row.slug === "sparsh_upload") flags.hasUpload = true;
      if (row.slug === "view_vouchers") flags.hasViewVouchers = true;
    }

    const mappedRolePermRecords = [];
    for (const [roleId, flags] of roleFlags.entries()) {
      const desiredSlugs = new Set();

      if (flags.hasViewPaymentFile || flags.hasViewSummary || flags.hasViewVouchers) {
        desiredSlugs.add("sparsh_dashboard");
        desiredSlugs.add("sparsh_bill_report");
      }

      if (flags.hasViewPaymentFile || flags.hasViewSummary || flags.hasUpload) {
        desiredSlugs.add("sparsh_upload");
      }

      for (const slug of desiredSlugs) {
        const permissionId = permBySlug[slug];
        if (!permissionId) continue;

        const [existing] = await queryInterface.sequelize.query(
          `SELECT "Id"
           FROM "rolePermissions"
           WHERE "roleId" = '${roleId}' AND "moduleId" = '${sparshModuleId}' AND "permissionId" = '${permissionId}'
           LIMIT 1`
        );

        if (existing.length === 0) {
          mappedRolePermRecords.push({
            Id: randomId(),
            roleId,
            moduleId: sparshModuleId,
            permissionId,
            createdAt: now,
            updatedAt: now,
          });
        }
      }
    }

    if (mappedRolePermRecords.length > 0) {
      await queryInterface.bulkInsert("rolePermissions", mappedRolePermRecords);
      console.log(`✅ Inserted ${mappedRolePermRecords.length} mapped SPARSH role-permission grants`);
    } else {
      console.log("Mapped SPARSH role-permissions already exist.");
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
