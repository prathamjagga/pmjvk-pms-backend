"use strict";

const { genrateUUI } = require("../utils/generateUniqueId");

const ORGANIZATION_FILTER = `
  organization IS NOT NULL
  AND organization NOT ILIKE '%state%'
`;

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();

    try {
      await queryInterface.createTable(
        "cgos",
        {
          Id: {
            type: Sequelize.STRING(15),
            allowNull: false,
            primaryKey: true,
          },
          name: {
            type: Sequelize.TEXT,
            allowNull: false,
            unique: true,
          },
          createdAt: {
            allowNull: false,
            type: Sequelize.DATE,
            defaultValue: Sequelize.literal("NOW()"),
          },
          updatedAt: {
            allowNull: false,
            type: Sequelize.DATE,
            defaultValue: Sequelize.literal("NOW()"),
          },
        },
        { transaction }
      );

      await queryInterface.addColumn(
        "projects",
        "cgoId",
        {
          type: Sequelize.STRING(15),
          allowNull: true,
          references: {
            model: "cgos",
            key: "Id",
          },
          onUpdate: "CASCADE",
          onDelete: "SET NULL",
        },
        { transaction }
      );

      await queryInterface.addColumn(
        "users",
        "cgoId",
        {
          type: Sequelize.STRING(15),
          allowNull: true,
          references: {
            model: "cgos",
            key: "Id",
          },
          onUpdate: "CASCADE",
          onDelete: "SET NULL",
        },
        { transaction }
      );

      const [organizations] = await queryInterface.sequelize.query(
        `
        SELECT DISTINCT organization AS name
        FROM "projectUnitDetails"
        WHERE ${ORGANIZATION_FILTER}
        ORDER BY organization
        `,
        { transaction }
      );

      const nameToId = new Map();
      const now = new Date();

      for (const row of organizations) {
        const name = row.name?.trim();
        if (!name || nameToId.has(name)) continue;

        const id = genrateUUI();
        nameToId.set(name, id);

        await queryInterface.sequelize.query(
          `
          INSERT INTO cgos ("Id", name, "createdAt", "updatedAt")
          VALUES (:id, :name, :createdAt, :updatedAt)
          `,
          {
            transaction,
            replacements: {
              id,
              name,
              createdAt: now,
              updatedAt: now,
            },
          }
        );
      }

      const [projectOrganizations] = await queryInterface.sequelize.query(
        `
        SELECT "projectId", MAX(organization) AS organization
        FROM "projectUnitDetails"
        WHERE ${ORGANIZATION_FILTER}
        GROUP BY "projectId"
        `,
        { transaction }
      );

      for (const row of projectOrganizations) {
        const organization = row.organization?.trim();
        const cgoId = organization ? nameToId.get(organization) : null;
        if (!cgoId) continue;

        await queryInterface.sequelize.query(
          `
          UPDATE projects
          SET "cgoId" = :cgoId, "updatedAt" = NOW()
          WHERE "Id" = :projectId
          `,
          {
            transaction,
            replacements: {
              cgoId,
              projectId: row.projectId,
            },
          }
        );
      }

      await transaction.commit();
      console.log(
        `Created ${nameToId.size} CGO records and backfilled cgoId on ${projectOrganizations.length} projects.`
      );
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();

    try {
      const projectsTable = await queryInterface.describeTable("projects");
      if (projectsTable.cgoId) {
        await queryInterface.removeColumn("projects", "cgoId", { transaction });
      }

      const usersTable = await queryInterface.describeTable("users");
      if (usersTable.cgoId) {
        await queryInterface.removeColumn("users", "cgoId", { transaction });
      }

      const cgosExists = await queryInterface.tableExists("cgos");
      if (cgosExists) {
        await queryInterface.dropTable("cgos", { transaction });
      }

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
