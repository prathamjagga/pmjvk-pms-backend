"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();

    const tableExists = tables.some(
      (table) =>
        String(table).toLowerCase() ===
        "tpqc_project_allocations"
    );

    if (!tableExists) {
      await queryInterface.createTable(
        "tpqc_project_allocations",
        {
          Id: {
            type: Sequelize.STRING(15),
            allowNull: false,
            primaryKey: true,
          },

          userId: {
            type: Sequelize.STRING(15),
            allowNull: false,
            references: {
              model: "users",
              key: "Id",
            },
            onUpdate: "CASCADE",
            onDelete: "RESTRICT",
          },

          projectId: {
            type: Sequelize.STRING(15),
            allowNull: false,
            references: {
              model: "projects",
              key: "Id",
            },
            onUpdate: "CASCADE",
            onDelete: "RESTRICT",
          },

          role: {
            type: Sequelize.STRING(100),
            allowNull: false,
          },

          status: {
            type: Sequelize.STRING(25),
            allowNull: false,
            defaultValue: "ASSIGNED",
          },

          isActive: {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: true,
          },

          assignedBy: {
            type: Sequelize.STRING(15),
            allowNull: true,
            references: {
              model: "users",
              key: "Id",
            },
            onUpdate: "CASCADE",
            onDelete: "SET NULL",
          },

          assignedAt: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: Sequelize.fn(
              "NOW"
            ),
          },

          remarks: {
            type: Sequelize.TEXT,
            allowNull: true,
          },

          createdAt: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: Sequelize.fn(
              "NOW"
            ),
          },

          updatedAt: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: Sequelize.fn(
              "NOW"
            ),
          },
        }
      );
    }

    // Prevent duplicate active allocation
    try {
      await queryInterface.addIndex(
        "tpqc_project_allocations",
        ["userId", "projectId"],
        {
          unique: true,
          name:
            "idxTpqcProjectAllocationsUserProject",
        }
      );
    } catch (error) {
      if (
        !error.message
          .toLowerCase()
          .includes("already exists")
      ) {
        throw error;
      }
    }

    // Project lookup
    try {
      await queryInterface.addIndex(
        "tpqc_project_allocations",
        ["projectId"],
        {
          name:
            "idxTpqcProjectAllocationsProjectId",
        }
      );
    } catch (error) {
      if (
        !error.message
          .toLowerCase()
          .includes("already exists")
      ) {
        throw error;
      }
    }

    // User lookup
    try {
      await queryInterface.addIndex(
        "tpqc_project_allocations",
        ["userId"],
        {
          name:
            "idxTpqcProjectAllocationsUserId",
        }
      );
    } catch (error) {
      if (
        !error.message
          .toLowerCase()
          .includes("already exists")
      ) {
        throw error;
      }
    }
  },

  async down(queryInterface) {
    await queryInterface.dropTable(
      "tpqc_project_allocations"
    );
  },
};