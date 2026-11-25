"use strict";

const { Op } = require("sequelize");
const { genrateUUI } = require("../utils/generateUniqueId");
const { roles } = require("../models");

/**
 * Seed the NIRDPR Officer role. name and label are kept identical.
 * Skipped when a role with this name or label already exists.
 */
const ROLE_NAME = "NIRDPR Officer";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();

    try {
      const existing = await roles.findOne({
        where: {
          [Op.or]: [{ name: ROLE_NAME }, { label: ROLE_NAME }],
        },
        attributes: ["Id", "name", "label"],
        transaction,
      });

      if (existing) {
        console.log(`Skipping existing role: ${existing.name}`);
      } else {
        await roles.create(
          {
            Id: genrateUUI(),
            name: ROLE_NAME,
            label: ROLE_NAME,
          },
          { transaction }
        );
        console.log(`Created role: ${ROLE_NAME}`);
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
      await roles.destroy({
        where: { name: ROLE_NAME, label: ROLE_NAME },
        transaction,
      });

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
