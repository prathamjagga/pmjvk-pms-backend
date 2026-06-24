require("dotenv").config();

const { Op } = require("sequelize");
const db = require("../models");

const USER_ID = "ynkb3gqnxz5i6im";
const STATUS = "ASSIGNED";
const BATCH_SIZE = 500;

const run = async () => {
  const transaction = await db.sequelize.transaction();

  try {
    const user = await db.users.findByPk(USER_ID, {
      attributes: ["Id"],
      transaction,
    });

    if (!user) {
      throw new Error(`User not found for Id: ${USER_ID}`);
    }

    const unitDetails = await db.projectUnitDetails.findAll({
      attributes: ["Id"],
      order: [["Id", "ASC"]],
      transaction,
    });

    const unitIds = unitDetails.map((row) => row.Id);

    if (unitIds.length === 0) {
      console.log("No projectUnitDetails rows found.");
      await transaction.commit();
      return;
    }

    const existingAssignments = await db.userProjects.findAll({
      where: {
        userId: USER_ID,
        projectId: { [Op.in]: unitIds },
      },
      attributes: ["projectId"],
      transaction,
    });

    const existingUnitIds = new Set(
      existingAssignments.map((row) => row.projectId)
    );

    const unitIdsToAssign = unitIds.filter((id) => !existingUnitIds.has(id));
    let createdCount = 0;

    for (let i = 0; i < unitIdsToAssign.length; i += BATCH_SIZE) {
      const batch = unitIdsToAssign.slice(i, i + BATCH_SIZE);

      await db.userProjects.bulkCreate(
        batch.map((unitId) => ({
          userId: USER_ID,
          projectId: unitId,
          status: STATUS,
          remarks: null,
          isActive: true,
        })),
        { transaction }
      );

      createdCount += batch.length;
      console.log(
        `Inserted ${createdCount}/${unitIdsToAssign.length} assignments...`
      );
    }

    await transaction.commit();

    console.log(`\nTotal projectUnitDetails rows: ${unitIds.length}`);
    console.log(`Already assigned (skipped): ${existingUnitIds.size}`);
    console.log(`New assignments created: ${createdCount}`);
  } catch (error) {
    await transaction.rollback();
    console.error("Failed to assign units to user:", error);
    process.exitCode = 1;
  } finally {
    await db.sequelize.close();
  }
};

run();
