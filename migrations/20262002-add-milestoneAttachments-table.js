"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("milestoneAttachments", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },
      projectId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: {
          model: "projects",
          key: "Id",
        },
        onDelete: "CASCADE",
        onUpdate: "CASCADE",
      },
      milestoneId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: {
          model: "projectMilestones",
          key: "Id",
        },
        onDelete: "CASCADE",
        onUpdate: "CASCADE",
      },
      status: {
        type: Sequelize.STRING(25),
        allowNull: true,
      },
      type: {
        type: Sequelize.STRING(10), // 'audio' | 'image' | 'video'
        allowNull: false,
      },
      filePath: {
        type: Sequelize.TEXT,
        allowNull: false,
      },
      createdAt: { type: Sequelize.DATE, allowNull: false },
      updatedAt: { type: Sequelize.DATE, allowNull: false },
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("milestoneAttachments");
  },
};
