"use strict";

const { Op } = require("sequelize");
const { genrateUUI } = require("../utils/generateUniqueId");
const { cgos, projects, users } = require("../models");

/**
 * Ensure CGO master rows exist, then map projects.cgoId / users.cgoId from
 * creator username (with optional aliases).
 *
 * Projects: only cgoId IS NULL, isDeleted = 0, infrastructureType = central.
 * Users: only when that user's cgoId is null.
 *
 * username → CGO name. Default: exact match. Aliases override when the
 * login username differs from the canonical CGO master name.
 */
const USERNAME_TO_CGO_NAME = {
  "Navodaya Vidayala Samiti": "Navodaya Vidayala Samiti",
  "North Eastern Hill University ( NEHU )":
    "North Eastern Hill University ( NEHU )",
  NITJalandhar: "NITJalandhar",
  "Kerala Central Univesity": "Kerala Central Univesity",
  "Mizoram University": "Mizoram University",
  "NIT Puducherry": "NIT Puducherry",
  "NIT Srinagar": "NIT Srinagar",
  "Indira Gandhi National Tribal University":
    "Indira Gandhi National Tribal University",
  "Jamia Hamdard University": "Jamia Hamdard University",
  "Ministrv of Fisheries, Animal Husbandry & Dairying":
    "Ministrv of Fisheries, Animal Husbandry & Dairying",
  // alias: duplicate/test login → existing CGO master
  "Central University of Kashmir__967": "Central University of Kashmir",
};

/**
 * Only CGOs missing in current DB (checked against pmjvk_22_10).
 * Already present — do not create: NIT Puducherry, Indira Gandhi National
 * Tribal University, Jamia Hamdard University, Ministrv of Fisheries…,
 * and all exact-match / Kashmir masters.
 */
const CGOS_TO_ENSURE = ["NIT Srinagar"];

/** Only these may be deleted / unmapped on down (never touch pre-existing CGOs). */
const CGOS_CREATED_BY_THIS_MIGRATION = [...CGOS_TO_ENSURE];

const USERNAMES = Object.keys(USERNAME_TO_CGO_NAME);
const REQUIRED_CGO_NAMES = [...new Set(Object.values(USERNAME_TO_CGO_NAME))];

/**
 * @param {import('sequelize').Transaction} transaction
 * @returns {Promise<Map<string, string>>} cgo name → Id
 */
async function ensureCgos(transaction) {
  const existing = await cgos.findAll({
    where: { name: { [Op.in]: REQUIRED_CGO_NAMES } },
    attributes: ["Id", "name"],
    transaction,
  });

  const nameToId = new Map(existing.map((row) => [row.name, row.Id]));
  const missing = CGOS_TO_ENSURE.filter((name) => !nameToId.has(name));

  if (missing.length === 0) return nameToId;

  const rows = missing.map((name) => ({
    Id: genrateUUI(),
    name,
  }));

  await cgos.bulkCreate(rows, { transaction });

  for (const row of rows) {
    nameToId.set(row.name, row.Id);
    console.log(`cgos created: ${row.name}`);
  }

  return nameToId;
}

/**
 * @param {Map<string, string>} nameToId
 * @param {import('sequelize').Transaction} transaction
 */
async function mapProjectsAndUsers(nameToId, transaction) {
  const creatorUsers = await users.findAll({
    where: { username: { [Op.in]: USERNAMES } },
    attributes: ["Id", "username", "cgoId"],
    transaction,
  });

  let projectsMapped = 0;
  let usersMapped = 0;

  for (const user of creatorUsers) {
    const cgoName = USERNAME_TO_CGO_NAME[user.username];
    const cgoId = nameToId.get(cgoName);
    if (!cgoId) {
      console.warn(
        `skip ${user.username}: no CGO master for "${cgoName}"`
      );
      continue;
    }

    const [projectCount] = await projects.update(
      { cgoId },
      {
        where: {
          createdBy: user.Id,
          cgoId: null,
          isDeleted: 0,
          infrastructureType: "central",
        },
        transaction,
      }
    );
    projectsMapped += projectCount;

    if (user.cgoId == null) {
      const [userCount] = await users.update(
        { cgoId },
        {
          where: { Id: user.Id, cgoId: null },
          transaction,
        }
      );
      usersMapped += userCount;
    }
  }

  console.log(`projects.cgoId mapped: ${projectsMapped}`);
  console.log(`users.cgoId mapped: ${usersMapped}`);
}

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up() {
    const transaction = await cgos.sequelize.transaction();

    try {
      const nameToId = await ensureCgos(transaction);
      await mapProjectsAndUsers(nameToId, transaction);
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down() {
    const transaction = await cgos.sequelize.transaction();

    try {
      const createdCgos = await cgos.findAll({
        where: { name: { [Op.in]: CGOS_CREATED_BY_THIS_MIGRATION } },
        attributes: ["Id", "name"],
        transaction,
      });
      const createdIds = createdCgos.map((row) => row.Id);

      if (createdIds.length > 0) {
        await projects.update(
          { cgoId: null },
          {
            where: { cgoId: { [Op.in]: createdIds } },
            transaction,
          }
        );

        await users.update(
          { cgoId: null },
          {
            where: { cgoId: { [Op.in]: createdIds } },
            transaction,
          }
        );

        await cgos.destroy({
          where: { Id: { [Op.in]: createdIds } },
          transaction,
        });
      }

      // Undo alias mapping only (CGO master is pre-existing — do not delete it)
      const kashmirCgo = await cgos.findOne({
        where: { name: "Central University of Kashmir" },
        attributes: ["Id"],
        transaction,
      });
      if (kashmirCgo) {
        const aliasUser = await users.findOne({
          where: { username: "Central University of Kashmir__967" },
          attributes: ["Id"],
          transaction,
        });
        if (aliasUser) {
          await projects.update(
            { cgoId: null },
            {
              where: {
                createdBy: aliasUser.Id,
                cgoId: kashmirCgo.Id,
              },
              transaction,
            }
          );
          await users.update(
            { cgoId: null },
            {
              where: {
                Id: aliasUser.Id,
                cgoId: kashmirCgo.Id,
              },
              transaction,
            }
          );
        }
      }

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
