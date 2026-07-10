"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("projects");

    if (!tableDefinition.derivedProjectPhysicalStatus) {
      await queryInterface.addColumn("projects", "derivedProjectPhysicalStatus", {
        type: Sequelize.STRING(25),
        allowNull: true,
      });
    }

    await queryInterface.sequelize.query(`
      WITH unit_stats AS (
        SELECT
          pud."projectId",
          COALESCE(SUM(COALESCE(pud."droppedUnit", 0)), 0) AS dropped_units,
          COALESCE(SUM(
            COALESCE(pud."noOfUnitsCompleted", 0)
            + COALESCE(pud."noOfUnitsCompletedNotFunctional", 0)
            + COALESCE(pud."noOfUnitsFunctional", 0)
          ), 0) AS completed_units,
          COALESCE(SUM(COALESCE(pud."noOfUnitsWorkInProgress", 0)), 0) AS wip_units
        FROM "projectUnitDetails" pud
        WHERE pud."isDeleted" IS NULL OR pud."isDeleted" = 0
        GROUP BY pud."projectId"
      ),
      project_metrics AS (
        SELECT
          p."Id" AS project_id,
          COALESCE(p."nUnits", 0) AS n_units,
          COALESCE(us.dropped_units, 0) AS dropped_units,
          COALESCE(us.completed_units, 0) AS completed_units,
          COALESCE(us.wip_units, 0) AS wip_units
        FROM "projects" p
        LEFT JOIN unit_stats us ON us."projectId" = p."Id"
      )
      UPDATE "projects" p
      SET "derivedProjectPhysicalStatus" = CASE
        WHEN (pm.n_units - pm.dropped_units) <= pm.completed_units THEN 'Completed'
        WHEN pm.wip_units > 0 THEN 'Work In Progress'
        ELSE 'Not Started'
      END
      FROM project_metrics pm
      WHERE p."Id" = pm.project_id
    `);
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("projects");

    if (tableDefinition.derivedProjectPhysicalStatus) {
      await queryInterface.removeColumn("projects", "derivedProjectPhysicalStatus");
    }
  },
};
