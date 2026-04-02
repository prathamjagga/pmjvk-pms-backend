"use strict";

const utils = require("../utils/generateUniqueId");
const randomId = () => utils.genrateUUI();

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const now = new Date();

    // 1. Ensure target roles exist
    const rolesToEnsure = [
      { Id: "bjbxsjd8e8dh", name: "State Agency", label: "SA", createdAt: now, updatedAt: now },
      { Id: "kjoeuf8r04fvgf", name: "Ministry Admin", label: "MA", createdAt: now, updatedAt: now },
      { Id: "cdkiur94f4jf04", name: "Cubastion Admin", label: "CA", createdAt: now, updatedAt: now },
      { Id: "adminrole00001", name: "Admin", label: "Ad", createdAt: now, updatedAt: now },
    ];

    for (const role of rolesToEnsure) {
      const [existing] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "roles" WHERE "label" = '${role.label}'`
      );
      if (existing.length === 0) {
        await queryInterface.bulkInsert("roles", [role]);
      }
    }

    // 2. Define Missing Modules and Permissions
    const modulesToEnsure = [
       { name: "Announcements", slug: "announcements", icon: "announcement", order: 13 }
    ];

    for (const mod of modulesToEnsure) {
       const [existing] = await queryInterface.sequelize.query(`SELECT "Id" FROM "appModules" WHERE "slug" = '${mod.slug}'`);
       if (existing.length === 0) {
          await queryInterface.bulkInsert("appModules", [{ Id: randomId(), ...mod, isActive: true, createdAt: now, updatedAt: now }]);
       }
    }

    const [allModules] = await queryInterface.sequelize.query(`SELECT "Id", "slug" FROM "appModules"`);
    const getModIdBySlug = (slug) => allModules.find(m => m.slug === slug).Id;

    const permsToEnsure = [
      // Vouchers
      { moduleId: getModIdBySlug("vouchers"), name: "Edit Voucher", slug: "edit_voucher" },
      { moduleId: getModIdBySlug("vouchers"), name: "Delete Vouchers", slug: "delete_vouchers" },
      // PFMS / Monitoring
      { moduleId: getModIdBySlug("monitoring-evaluation"), name: "PFMS Upload", slug: "pfms_upload" },
      { moduleId: getModIdBySlug("monitoring-evaluation"), name: "PFMS Upload Summary", slug: "pfms_upload_summary" },
      { moduleId: getModIdBySlug("monitoring-evaluation"), name: "PFMS Link Project", slug: "pfms_link_project" },
      { moduleId: getModIdBySlug("monitoring-evaluation"), name: "PFMS Download Summary", slug: "pfms_download_summary" },
      // Announcements
      { moduleId: getModIdBySlug("announcements"), name: "View Announcements", slug: "view_announcements" },
      { moduleId: getModIdBySlug("announcements"), name: "Manage Announcements", slug: "manage_announcements" }
    ];

    for (const perm of permsToEnsure) {
       const [existing] = await queryInterface.sequelize.query(`SELECT "Id" FROM "appPermissions" WHERE "slug" = '${perm.slug}'`);
       if (existing.length === 0) {
          await queryInterface.bulkInsert("appPermissions", [{ Id: randomId(), ...perm, isActive: true, createdAt: now, updatedAt: now }]);
       }
    }

    // 3. Fetch all target roles IDs
    const [targetRoles] = await queryInterface.sequelize.query(
      `SELECT "Id", "label" FROM "roles" WHERE "label" IN ('Ad', 'SA', 'MA', 'CA')`
    );

    // 4. Fetch all modules and permissions
    const [modules] = await queryInterface.sequelize.query(`SELECT "Id" FROM "appModules"`);
    const [permissions] = await queryInterface.sequelize.query(`SELECT "Id", "moduleId" FROM "appPermissions"`);

    const rolePermissionsRecords = [];

    console.log(`Granting full access to roles: ${targetRoles.map(r => r.label).join(", ")}`);

    for (const role of targetRoles) {
      for (const module of modules) {
        const modulePerms = permissions.filter(p => p.moduleId === module.Id);
        
        if (modulePerms.length > 0) {
          for (const perm of modulePerms) {
            // Check if this specific permission is already assigned to this role
            const [existing] = await queryInterface.sequelize.query(
              `SELECT "Id" FROM "rolePermissions" WHERE "roleId" = '${role.Id}' AND "moduleId" = '${module.Id}' AND "permissionId" = '${perm.Id}'`
            );
            
            if (existing.length === 0) {
              rolePermissionsRecords.push({
                Id: randomId(),
                roleId: role.Id,
                moduleId: module.Id,
                permissionId: perm.Id,
                createdAt: now,
                updatedAt: now
              });
            }
          }
        } else {
          // If no specific permissions are defined for a module, ensure the role has at least module/screen access (view only)
          const [existing] = await queryInterface.sequelize.query(
            `SELECT "Id" FROM "rolePermissions" WHERE "roleId" = '${role.Id}' AND "moduleId" = '${module.Id}' AND "permissionId" IS NULL`
          );
          
          if (existing.length === 0) {
            rolePermissionsRecords.push({
              Id: randomId(),
              roleId: role.Id,
              moduleId: module.Id,
              permissionId: null,
              createdAt: now,
              updatedAt: now
            });
          }
        }
      }
    }

    if (rolePermissionsRecords.length > 0) {
      console.log(`Inserting ${rolePermissionsRecords.length} new role-permission mappings...`);
      await queryInterface.bulkInsert("rolePermissions", rolePermissionsRecords);
    } else {
      console.log("All target roles already have full access permissions.");
    }

    // 5. Update specific users to their correct roles based on server analysis
    console.log("Updating 'admin' user to 'Ad' role...");
    await queryInterface.sequelize.query(
      `UPDATE "users" SET "roleId" = 'adminrole00001' WHERE "username" = 'admin'`
    );
  },

  async down(queryInterface, Sequelize) {
    // Safe down: Only remove permissions for these roles if necessary, 
    // but typically we don't want to accidentally remove manually assigned perms.
    // For this seeder, we leave down as no-op or specific deletion.
  }
};
