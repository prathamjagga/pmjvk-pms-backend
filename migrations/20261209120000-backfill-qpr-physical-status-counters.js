"use strict";

module.exports = {
  async up(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.sequelize.query(
        `
          WITH latest_qpr_status AS (
            SELECT DISTINCT ON (history."unitId")
              history."unitId",
              history."toStatus"
            FROM "qprPhysicalStatusHistory" history
            ORDER BY history."unitId", history."changedAt" DESC, history."Id" DESC
          ),
          mapped_status AS (
            SELECT
              unit."Id" AS unit_id,
              CASE WHEN latest."toStatus" = 'Not Started' THEN 1 ELSE 0 END AS not_started,
              CASE WHEN latest."toStatus" = 'WIP' THEN 1 ELSE 0 END AS work_in_progress,
              CASE WHEN latest."toStatus" = 'Completed' THEN 1 ELSE 0 END AS completed,
              0 AS completed_not_functional,
              CASE WHEN latest."toStatus" = 'Functional' THEN 1 ELSE 0 END AS functional
            FROM "projectUnitDetails" unit
            INNER JOIN "projects" project
              ON project."Id" = unit."projectId"
            INNER JOIN latest_qpr_status latest
              ON latest."unitId" = unit."Id"
            WHERE project."isPmjvk" = 0
              AND LOWER(COALESCE(project."infrastructureType", '')) = 'infra'
              AND project."deletedAt" IS NULL
              AND (project."isDeleted" IS NULL OR project."isDeleted" = 0)
              AND unit."deletedAt" IS NULL
              AND (unit."isDeleted" IS NULL OR unit."isDeleted" = 0)
              AND COALESCE(unit."droppedUnit", 0) <= 0
              AND COALESCE(unit."noOfUnitsTobedropped", 0) <= 0
              AND latest."toStatus" IN ('Not Started', 'WIP', 'Completed', 'Functional')
          )
          UPDATE "projectUnitDetails" unit
          SET "noOfUnitsNotStarted" = mapped.not_started,
              "noOfUnitsWorkInProgress" = mapped.work_in_progress,
              "noOfUnitsCompleted" = mapped.completed,
              "noOfUnitsCompletedNotFunctional" = mapped.completed_not_functional,
              "noOfUnitsFunctional" = mapped.functional
          FROM mapped_status mapped
          WHERE unit."Id" = mapped.unit_id
            AND (
              unit."noOfUnitsNotStarted" IS DISTINCT FROM mapped.not_started
              OR unit."noOfUnitsWorkInProgress" IS DISTINCT FROM mapped.work_in_progress
              OR unit."noOfUnitsCompleted" IS DISTINCT FROM mapped.completed
              OR unit."noOfUnitsCompletedNotFunctional" IS DISTINCT FROM mapped.completed_not_functional
              OR unit."noOfUnitsFunctional" IS DISTINCT FROM mapped.functional
            )
        `,
        { transaction }
      );
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down() {
    throw new Error(
      "QPR physical-status counter backfill is irreversible; restore the unit counters from a database backup if needed."
    );
  },
};
