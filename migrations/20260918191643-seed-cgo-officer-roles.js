"use strict";

const { Op } = require("sequelize");
const { genrateUUI } = require("../utils/generateUniqueId");
const { roles } = require("../models");

/**
 * Seed CGO officer roles. name and label are kept identical.
 * Existing roles (by name) are skipped.
 */
const ROLE_NAMES = [
  "CGO Field Officer",
  "CGO State Officer",
  "CGO District Officer",
];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();

    try {
      for (const roleName of ROLE_NAMES) {
        const existing = await roles.findOne({
          where: { name: roleName },
          attributes: ["Id", "name", "label"],
          transaction,
        });

        if (existing) {
          console.log(`Skipping existing role: ${roleName}`);
          continue;
        }

        await roles.create(
          {
            Id: genrateUUI(),
            name: roleName,
            label: roleName,
          },
          { transaction }
        );
        console.log(`Created role: ${roleName}`);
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
        where: { name: { [Op.in]: ROLE_NAMES } },
        transaction,
      });

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
