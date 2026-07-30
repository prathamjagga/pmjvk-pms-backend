"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const { sequelize } = queryInterface;

    const indexes = [
      // Single-column indexes
      {
        name: "idx_users_role_id",
        sql: `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_role_id ON users ("roleId")`,
      },
      {
        name: "idx_users_state_id",
        sql: `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_state_id ON users ("stateId")`,
      },
      {
        name: "idx_users_district_id",
        sql: `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_district_id ON users ("districtId")`,
      },
      {
        name: "idx_users_is_active",
        sql: `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_is_active ON users ("isActive")`,
      },
      {
        name: "idx_users_created_at",
        sql: `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_created_at ON users ("createdAt" DESC)`,
      },

      // Composite indexes — match the WHERE patterns in getAllUsers scope filters
      {
        name: "idx_users_role_active",
        sql: `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_role_active ON users ("roleId", "isActive")`,
      },
      {
        name: "idx_users_role_state_active",
        sql: `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_role_state_active ON users ("roleId", "stateId", "isActive")`,
      },
      {
        name: "idx_users_role_district_active",
        sql: `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_role_district_active ON users ("roleId", "districtId", "isActive")`,
      },

      // userProjects — used in getAssignedProjectCountsByUserId
      {
        name: "idx_user_projects_user_active",
        sql: `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_user_projects_user_active ON "userProjects" ("userId", "isActive")`,
      },
    ];

    for (const idx of indexes) {
      try {
        console.log(`Creating index ${idx.name}...`);
        await sequelize.query(idx.sql);
        console.log(`Successfully created index ${idx.name}.`);
      } catch (err) {
        console.warn(`Could not create index ${idx.name}: ${err.message}`);
      }
    }
  },

  async down(queryInterface) {
    const { sequelize } = queryInterface;

    const names = [
      "idx_users_role_id",
      "idx_users_state_id",
      "idx_users_district_id",
      "idx_users_is_active",
      "idx_users_created_at",
      "idx_users_role_active",
      "idx_users_role_state_active",
      "idx_users_role_district_active",
      "idx_user_projects_user_active",
    ];

    for (const name of names) {
      try {
        await sequelize.query(`DROP INDEX CONCURRENTLY IF EXISTS ${name}`);
        console.log(`Dropped index ${name}.`);
      } catch (err) {
        console.warn(`Could not drop index ${name}: ${err.message}`);
      }
    }
  },
};
