"use strict";

/** Speeds MIN(createdAt) for attachmentType = 'image' grouped by unit. */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS attachments_image_entity_created_at
      ON attachments ("entityId", "createdAt")
      WHERE "attachmentType" = 'image'
    `);
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(`
      DROP INDEX IF EXISTS attachments_image_entity_created_at
    `);
  },
};
