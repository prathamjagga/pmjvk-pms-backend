"use strict";

const { genrateUUI } = require("../utils/generateUniqueId");

const NIRDP_MONITORED_PROJECT_UNIQUE_IDS = [
  "RJED20180217",
  "TSED20180086",
  "TSED20190120",
  "UPSK20191677",
  "UPSK20191682",
  "UPSK20191684",
  "UPSK20191517",
  "UPSK20191687",
  "BRED20190818",
  "KAED20180764",
  "TSED20180089",
  "TSED20180090",
  "TSED20190119",
  "TSED20190121",
  "UPED20191619",
  "UPSK20191679",
  "UPSK20191676",
  "UPSK20191516",
  "UPSK20191675",
  "UPSK20191672",
  "UPED20191827",
  "ASOT20193030",
  "ASOT20193029",
  "ASOT20193037",
  "ASOT20193023",
  "BRED20190842",
  "BRED20190844",
  "BRED20190847",
  "BRED20190839",
  "BRED20190817",
  "KAED20180756",
  "KAOT20180769",
  "MHOT20190101",
  "MNED20180399",
  "RJED20180284",
  "SKSK20190036",
  "SKED20190050",
  "TSED20180091",
  "UPOT20191506",
  "UPED20191789",
  "UPOT20191610",
  "UPED20191772",
  "MZED20200086",
  "MZED20200087",
  "MZSP20200093",
  "MZSP20200094",
  "RJED20200253",
  "RJED20200250",
  "TSED20190113",
  "UPSK20202031",
  "UPED20201966",
  "UPHL20201920",
  "UKSK20190132",
  "ARED20200510",
  "MNWC20190434",
  "MNWC20190435",
  "MZED20200095",
  "TSED20190116",
  "UPSK20201913",
  "UKED20190125",
  "UKSK20190126",
  "AROT20200512",
  "BRHL20200915",
  "BROT20200901",
  "BROT20200903",
  "BRED20200900",
  "BRED20200911",
  "BRED20200912",
  "KAED20190819",
  "KAED20190806",
  "KAED20190804",
  "KAED20190820",
  "MHOT20200109",
  "MNHL20190562",
  "MNHL20190563",
  "RJHL20190323",
  "RJED20200233",
  "RJED20200238",
  "RJED20200242",
  "RJED20200231",
  "RJHL20190322",
  "TNOT20200053",
  "TNHL20200023",
  "TNHL20200027",
  "TSED20190103",
  "TSIN20190092",
  "TSED20190117",
  "TSED20200145",
  "UPOT20201906",
  "UPOT20201901",
  "UKHL20190133",
  "MZSP20210118",
  "RJED20200352",
  "RJED20200364",
  "UPED20212296",
  "UPSK20212292",
  "UPSK20212293",
  "UKED20200151",
  "UKHL20200153",
  "UKHL20200154",
  "MLSP20200052",
  "MZSP20210104",
  "UPOT20212259",
  "UKHL20200152",
  "ARED20211080",
  "MHHL20210248",
  "MHSK20200108",
  "MNHL20200581",
  "MNHL20200582",
  "MZED20210101",
  "MZED20210102",
  "MZED20210106",
  "MZSP20210112",
  "MZSP20210116",
  "MZSP20210119",
  "MZSP20210126",
  "MZSP20210151",
  "MZSP20210154",
  "MZSP20210164",
  "MZSP20210166",
  "RJED20200347",
  "RJHL20200356",
  "RJHL20200355",
  "RJED20200349",
  "RJED20200350",
  "RJED20200344",
  "RJED20200346",
  "RJED20200371",
  "RJHL20200358",
  "SKOT20210060",
  "TNHL20210059",
  "UKHL20200155",
  "RJSP20210389",
  "RJSP20210390",
  "RJSP20210392",
  "SKHL20220247",
  "TNHL20220118",
  "UPSK20222319",
  "UPWC20222329",
  "ARED20221093",
  "MHHL20210247",
  "RJSP20210391",
  "SKED20220232",
  "SKOT20220250",
  "TNHL20220072",
  "AROC202533483",
];

const EXPECTED_MONITORED_UNITS = 148;

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();

    try {
      const unitTable = await queryInterface.describeTable("projectUnitDetails", {
        transaction,
      });

      if (!unitTable.isNirdprMonitored) {
        await queryInterface.addColumn(
          "projectUnitDetails",
          "isNirdprMonitored",
          {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: false,
          },
          { transaction }
        );
      }

      if (!unitTable.nirdprResponseId) {
        await queryInterface.addColumn(
          "projectUnitDetails",
          "nirdprResponseId",
          {
            type: Sequelize.STRING(15),
            allowNull: true,
            references: {
              model: "nirdprResponses",
              key: "Id",
            },
            onUpdate: "CASCADE",
            onDelete: "SET NULL",
          },
          { transaction }
        );
      }

      // Reset any previously monitored units/responses before applying the new list.
      const [previouslyLinked] = await queryInterface.sequelize.query(
        `
        SELECT "nirdprResponseId"
        FROM "projectUnitDetails"
        WHERE "nirdprResponseId" IS NOT NULL
        `,
        { transaction }
      );
      const previousResponseIds = previouslyLinked
        .map((row) => row.nirdprResponseId)
        .filter(Boolean);

      await queryInterface.sequelize.query(
        `
        UPDATE "projectUnitDetails"
        SET "isNirdprMonitored" = false,
            "nirdprResponseId" = NULL
        WHERE "isNirdprMonitored" = true
           OR "nirdprResponseId" IS NOT NULL
        `,
        { transaction }
      );

      if (previousResponseIds.length) {
        await queryInterface.sequelize.query(
          `
          DELETE FROM "nirdprResponses"
          WHERE "Id" IN (:responseIds)
          `,
          {
            replacements: { responseIds: previousResponseIds },
            transaction,
          }
        );
      }

      const [units] = await queryInterface.sequelize.query(
        `
        SELECT u."Id" AS "unitId", p."projectUniqueId"
        FROM "projectUnitDetails" u
        JOIN "projects" p ON p."Id" = u."projectId"
        WHERE p."projectUniqueId" IN (:projectUniqueIds)
          AND COALESCE(u."isDeleted", 0) = 0
        `,
        {
          replacements: {
            projectUniqueIds: NIRDP_MONITORED_PROJECT_UNIQUE_IDS,
          },
          transaction,
        }
      );

      const projectsWithUnits = new Set(units.map((unit) => unit.projectUniqueId));
      const missingProjects = NIRDP_MONITORED_PROJECT_UNIQUE_IDS.filter(
        (projectUniqueId) => !projectsWithUnits.has(projectUniqueId)
      );
      if (missingProjects.length) {
        throw new Error(
          `No active unit found for projectUniqueId: ${missingProjects.join(", ")}`
        );
      }

      if (units.length !== EXPECTED_MONITORED_UNITS) {
        throw new Error(
          `Expected ${EXPECTED_MONITORED_UNITS} active units for NIRDPR monitoring, found ${units.length}`
        );
      }

      const responsesToInsert = units.map((unit) => ({
        Id: genrateUUI(),
        status: "Not Started",
        unitId: unit.unitId,
      }));

      await queryInterface.bulkInsert(
        "nirdprResponses",
        responsesToInsert.map(({ Id, status }) => ({ Id, status })),
        { transaction }
      );

      for (const response of responsesToInsert) {
        await queryInterface.sequelize.query(
          `
          UPDATE "projectUnitDetails"
          SET "isNirdprMonitored" = true,
              "nirdprResponseId" = :responseId
          WHERE "Id" = :unitId
          `,
          {
            replacements: {
              responseId: response.Id,
              unitId: response.unitId,
            },
            transaction,
          }
        );
      }

      const indexes = await queryInterface.showIndex("projectUnitDetails", {
        transaction,
      });
      if (
        !indexes.some(
          (index) => index.name === "uq_project_unit_details_nirdpr_response"
        )
      ) {
        await queryInterface.addIndex(
          "projectUnitDetails",
          ["nirdprResponseId"],
          {
            name: "uq_project_unit_details_nirdpr_response",
            unique: true,
            transaction,
          }
        );
      }

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();

    try {
      const unitTable = await queryInterface.describeTable("projectUnitDetails", {
        transaction,
      });

      if (unitTable.nirdprResponseId) {
        const [linkedUnits] = await queryInterface.sequelize.query(
          `
          SELECT "nirdprResponseId"
          FROM "projectUnitDetails"
          WHERE "nirdprResponseId" IS NOT NULL
          `,
          { transaction }
        );
        const responseIds = linkedUnits
          .map((unit) => unit.nirdprResponseId)
          .filter(Boolean);

        await queryInterface.sequelize.query(
          `
          UPDATE "projectUnitDetails"
          SET "nirdprResponseId" = NULL,
              "isNirdprMonitored" = false
          WHERE "nirdprResponseId" IS NOT NULL
             OR "isNirdprMonitored" = true
          `,
          { transaction }
        );

        if (responseIds.length) {
          await queryInterface.sequelize.query(
            `
            DELETE FROM "nirdprResponses"
            WHERE "Id" IN (:responseIds)
            `,
            {
              replacements: { responseIds },
              transaction,
            }
          );
        }
      }

      const indexes = await queryInterface.showIndex("projectUnitDetails", {
        transaction,
      });
      if (
        indexes.some(
          (index) => index.name === "uq_project_unit_details_nirdpr_response"
        )
      ) {
        await queryInterface.removeIndex(
          "projectUnitDetails",
          "uq_project_unit_details_nirdpr_response",
          { transaction }
        );
      }

      if (unitTable.nirdprResponseId) {
        await queryInterface.removeColumn(
          "projectUnitDetails",
          "nirdprResponseId",
          { transaction }
        );
      }

      if (unitTable.isNirdprMonitored) {
        await queryInterface.removeColumn(
          "projectUnitDetails",
          "isNirdprMonitored",
          { transaction }
        );
      }

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
