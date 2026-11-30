"use strict";

const { DataTypes } = require("sequelize");

/**
 * Recalculate projects.hasActiveSparshBills from pmjvkfms.fmsSparshBill.
 *
 * Rule: true if the project has any bill that is NOT Closed and NOT Rejected
 * (case-insensitive). Matches bill.projectId against projects.Id (current FMS
 * storage) and projectUniqueId (legacy rows), and projectAllocations.projectId
 * when that optional column exists.
 *
 * Down resets the flag to false for all projects (cannot restore prior values).
 */

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("projects");

    if (!tableDefinition.hasActiveSparshBills) {
      await queryInterface.addColumn("projects", "hasActiveSparshBills", {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }

    const [allocationColumnRows] = await queryInterface.sequelize.query(`
      SELECT EXISTS (
        SELECT 1
          FROM information_schema.columns
         WHERE table_schema = 'pmjvkfms'
           AND table_name = 'fmsSparshBill'
           AND column_name = 'projectAllocations'
      ) AS "exists"
    `);
    const allocationMatch = allocationColumnRows[0]?.exists
      ? `
                    OR (
                      b."projectAllocations" IS NOT NULL
                      AND jsonb_typeof(b."projectAllocations") = 'array'
                      AND EXISTS (
                        SELECT 1
                          FROM jsonb_array_elements(b."projectAllocations") a
                         WHERE btrim(COALESCE(a->>'projectId', '')) IN (p."Id", p."projectUniqueId")
                      )
                    )`
      : "";

    await queryInterface.sequelize.query(`
      UPDATE projects p
         SET "hasActiveSparshBills" = EXISTS (
               SELECT 1
                 FROM pmjvkfms."fmsSparshBill" b
                WHERE lower(btrim(COALESCE(b."billStatus", ''))) NOT IN ('closed', 'rejected')
                  AND (
                    btrim(COALESCE(b."projectId", '')) = p."Id"
                    OR btrim(COALESCE(b."projectId", '')) = p."projectUniqueId"
                    OR b."projectId" LIKE p."Id" || ',%'
                    OR b."projectId" LIKE '%,' || p."Id" || ',%'
                    OR b."projectId" LIKE '%,' || p."Id"
                    OR b."projectId" LIKE p."projectUniqueId" || ',%'
                    OR b."projectId" LIKE '%,' || p."projectUniqueId" || ',%'
                    OR b."projectId" LIKE '%,' || p."projectUniqueId"
                    ${allocationMatch}
                  )
             ),
             "updatedAt" = NOW()
    `);
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("projects");
    if (!tableDefinition.hasActiveSparshBills) return;

    await queryInterface.sequelize.query(`
      UPDATE projects
         SET "hasActiveSparshBills" = false,
             "updatedAt" = NOW()
    `);
  },
};
