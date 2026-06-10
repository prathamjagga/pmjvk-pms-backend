"use strict";

const randomId = (prefix) => {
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
      // 1. Get proposals and sparsh modules
      const [proposalsModules] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appModules" WHERE slug = 'proposals' LIMIT 1`,
        { transaction }
      );
      if (proposalsModules.length === 0) {
        throw new Error("Proposals module not found.");
      }
      const proposalsModuleId = proposalsModules[0].Id;

      const [sparshModules] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appModules" WHERE slug = 'sparsh' LIMIT 1`,
        { transaction }
      );
      if (sparshModules.length === 0) {
        throw new Error("SPARSH module not found.");
      }
      const sparshModuleId = sparshModules[0].Id;

      // 2. Clear existing permissions for proposals module
      const [existingProposalPerms] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appPermissions" WHERE "moduleId" = '${proposalsModuleId}'`,
        { transaction }
      );
      const existingProposalPermIds = existingProposalPerms.map(p => p.Id);

      if (existingProposalPermIds.length > 0) {
        // Delete role assignments
        await queryInterface.sequelize.query(
          `DELETE FROM "rolePermissions" WHERE "permissionId" IN (${existingProposalPermIds.map(id => `'${id}'`).join(',')})`,
          { transaction }
        );
        // Delete permissions themselves
        await queryInterface.sequelize.query(
          `DELETE FROM "appPermissions" WHERE "Id" IN (${existingProposalPermIds.map(id => `'${id}'`).join(',')})`,
          { transaction }
        );
      }

      // 3. Define and Insert new permissions for proposals
      const newProposalPerms = [
        { name: "View Proposal", slug: "view_proposal" },
        { name: "Add Proposal", slug: "add_proposal" },
        { name: "View District", slug: "view_district" },
        { name: "View Field Officer", slug: "view_field_officer" },
        { name: "Edit Proposal", slug: "edit_proposal" },
        { name: "Approve/ Reject Proposal", slug: "approve_reject_proposal" },
        { name: "Review Proposal", slug: "review_proposal" },
        { name: "Send To Ministry", slug: "send_to_ministry" }
      ];

      const insertedProposalPerms = [];
      for (const p of newProposalPerms) {
        const id = randomId("p_");
        await queryInterface.sequelize.query(
          `INSERT INTO "appPermissions" ("Id", "moduleId", name, slug, "isActive", "createdAt", "updatedAt")
           VALUES ('${id}', '${proposalsModuleId}', '${p.name.replace(/'/g, "''")}', '${p.slug}', true, NOW(), NOW())`,
          { transaction }
        );
        insertedProposalPerms.push({ id, ...p });
      }

      // 4. Define and Insert view_projects_sparsh for sparsh
      const [existingSparshPerm] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appPermissions" WHERE slug = 'view_projects_sparsh' LIMIT 1`,
        { transaction }
      );

      let sparshPermId;
      if (existingSparshPerm.length > 0) {
        sparshPermId = existingSparshPerm[0].Id;
      } else {
        sparshPermId = randomId("p_");
        await queryInterface.sequelize.query(
          `INSERT INTO "appPermissions" ("Id", "moduleId", name, slug, "isActive", "createdAt", "updatedAt")
           VALUES ('${sparshPermId}', '${sparshModuleId}', 'View Projects', 'view_projects_sparsh', true, NOW(), NOW())`,
          { transaction }
        );
      }

      // 5. Grant permissions to core roles
      const coreRoleLabels = ['Ad', 'SA', 'MA', 'CA', 'DA', 'IA'];
      const [roles] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM roles WHERE label IN (${coreRoleLabels.map(l => `'${l}'`).join(',')})`,
        { transaction }
      );

      const allPermsToAssign = [
        ...insertedProposalPerms.map(p => ({ id: p.id, moduleId: proposalsModuleId })),
        { id: sparshPermId, moduleId: sparshModuleId }
      ];

      for (const role of roles) {
        for (const perm of allPermsToAssign) {
          const [exists] = await queryInterface.sequelize.query(
            `SELECT "Id" FROM "rolePermissions" WHERE "roleId" = '${role.Id}' AND "permissionId" = '${perm.id}'`,
            { transaction }
          );
          if (exists.length === 0) {
            await queryInterface.sequelize.query(
              `INSERT INTO "rolePermissions" ("Id", "roleId", "moduleId", "permissionId", "createdAt", "updatedAt")
               VALUES ('rp_' || SUBSTRING(MD5(RANDOM()::TEXT), 1, 12), '${role.Id}', '${perm.moduleId}', '${perm.id}', NOW(), NOW())`,
              { transaction }
            );
          }
        }
      }

      await transaction.commit();
      console.log("Proposal and SPARSH permissions seeded successfully.");
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const [proposalsModules] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appModules" WHERE slug = 'proposals' LIMIT 1`,
        { transaction }
      );
      if (proposalsModules.length === 0) {
        throw new Error("Proposals module not found.");
      }
      const proposalsModuleId = proposalsModules[0].Id;

      // 1. Delete new proposals permissions
      const newProposalSlugs = [
        "view_proposal", "add_proposal", "view_district", "view_field_officer",
        "edit_proposal", "approve_reject_proposal", "review_proposal", "send_to_ministry"
      ];
      
      const [newProposalPerms] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appPermissions" WHERE slug IN (${newProposalSlugs.map(s => `'${s}'`).join(',')})`,
        { transaction }
      );
      const newProposalPermIds = newProposalPerms.map(p => p.Id);

      if (newProposalPermIds.length > 0) {
        await queryInterface.sequelize.query(
          `DELETE FROM "rolePermissions" WHERE "permissionId" IN (${newProposalPermIds.map(id => `'${id}'`).join(',')})`,
          { transaction }
        );
        await queryInterface.sequelize.query(
          `DELETE FROM "appPermissions" WHERE "Id" IN (${newProposalPermIds.map(id => `'${id}'`).join(',')})`,
          { transaction }
        );
      }

      // 2. Delete view_projects_sparsh
      const [sparshPerms] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appPermissions" WHERE slug = 'view_projects_sparsh'`,
        { transaction }
      );
      if (sparshPerms.length > 0) {
        const sparshPermId = sparshPerms[0].Id;
        await queryInterface.sequelize.query(
          `DELETE FROM "rolePermissions" WHERE "permissionId" = '${sparshPermId}'`,
          { transaction }
        );
        await queryInterface.sequelize.query(
          `DELETE FROM "appPermissions" WHERE "Id" = '${sparshPermId}'`,
          { transaction }
        );
      }

      // 3. Restore old proposals permissions
      const oldProposalPerms = [
        { name: "View Proposals", slug: "view_proposals" },
        { name: "Create Proposal", slug: "create_proposal" },
        { name: "Approve Proposal", slug: "approve_proposal" }
      ];

      const restoredProposalPerms = [];
      for (const p of oldProposalPerms) {
        const id = randomId("p_");
        await queryInterface.sequelize.query(
          `INSERT INTO "appPermissions" ("Id", "moduleId", name, slug, "isActive", "createdAt", "updatedAt")
           VALUES ('${id}', '${proposalsModuleId}', '${p.name}', '${p.slug}', true, NOW(), NOW())`,
          { transaction }
        );
        restoredProposalPerms.push({ id, ...p });
      }

      // 4. Grant old permissions to core roles
      const coreRoleLabels = ['Ad', 'SA', 'MA', 'CA', 'DA', 'IA'];
      const [roles] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM roles WHERE label IN (${coreRoleLabels.map(l => `'${l}'`).join(',')})`,
        { transaction }
      );

      for (const role of roles) {
        for (const perm of restoredProposalPerms) {
          await queryInterface.sequelize.query(
            `INSERT INTO "rolePermissions" ("Id", "roleId", "moduleId", "permissionId", "createdAt", "updatedAt")
             VALUES ('rp_' || SUBSTRING(MD5(RANDOM()::TEXT), 1, 12), '${role.Id}', '${proposalsModuleId}', '${perm.id}', NOW(), NOW())`,
            { transaction }
          );
        }
      }

      await transaction.commit();
      console.log("Proposal and SPARSH permissions rolled back successfully.");
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }
};
