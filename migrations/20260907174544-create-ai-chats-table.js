"use strict";

/**
 * AI chatbot conversation history (one row per message).
 * Pair a user question with its assistant reply via the same exchangeId.
 *
 * Run from pmjvk-pms-backend:
 *   npm run migration
 *   # or: npx sequelize-cli db:migrate
 *
 * Rollback this file only:
 *   npx sequelize-cli db:migrate:undo
 */

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("aiChats", {
      id: {
        type: Sequelize.UUID,
        allowNull: false,
        primaryKey: true,
        defaultValue: Sequelize.literal("gen_random_uuid()"),
      },
      sessionId: {
        type: Sequelize.STRING(100),
        allowNull: false,
        comment: "Chat session / conversation id from the chatbot UI",
      },
      userId: {
        type: Sequelize.STRING(15),
        allowNull: true,
        comment: "PMS user Id when known (same style as users.Id)",
      },
      exchangeId: {
        type: Sequelize.UUID,
        allowNull: false,
        comment: "Same value for user + assistant rows of one Q&A pair",
      },
      role: {
        type: Sequelize.STRING(20),
        allowNull: false,
        comment: "user | assistant",
      },
      content: {
        type: Sequelize.TEXT,
        allowNull: false,
        comment: "Full message text",
      },
      route: {
        type: Sequelize.STRING(40),
        allowNull: true,
        comment: "Assistant only: rag | sql | both | analytics | clarify | refuse",
      },
      slots: {
        type: Sequelize.JSONB,
        allowNull: true,
        comment: "Compact understand slots (assistant)",
      },
      subjects: {
        type: Sequelize.JSONB,
        allowNull: true,
        comment: "Project ids / places referenced in the last result",
      },
      sql: {
        type: Sequelize.TEXT,
        allowNull: true,
        comment: "Generated SQL when route used live PMS data",
      },
      vizKind: {
        type: Sequelize.STRING(20),
        allowNull: true,
        comment: "table | bar | line | pie | null (no full viz payload)",
      },
      citations: {
        type: Sequelize.JSONB,
        allowNull: true,
        comment: "RAG source citations",
      },
      meta: {
        type: Sequelize.JSONB,
        allowNull: true,
        comment: "Extra: model, relevance flags, errors, etc.",
      },
      seq: {
        type: Sequelize.INTEGER,
        allowNull: true,
        comment: "Optional order within the session",
      },
      createdAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.fn("NOW"),
      },
      updatedAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.fn("NOW"),
      },
    });

    await queryInterface.addIndex("aiChats", ["sessionId", "createdAt"], {
      name: "aiChats_sessionId_createdAt_idx",
    });
    await queryInterface.addIndex("aiChats", ["sessionId", "exchangeId"], {
      name: "aiChats_sessionId_exchangeId_idx",
    });
    await queryInterface.addIndex("aiChats", ["userId", "createdAt"], {
      name: "aiChats_userId_createdAt_idx",
    });
    await queryInterface.addIndex("aiChats", ["exchangeId"], {
      name: "aiChats_exchangeId_idx",
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("aiChats");
  },
};
