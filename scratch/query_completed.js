const db = require('../models');

async function run() {
  const result = await db.projects.findAll({
    attributes: [
      [
        db.Sequelize.fn(
          'SUM',
          db.Sequelize.literal(
            'COALESCE("unitDetails"."noOfUnitsCompleted", 0) + COALESCE("unitDetails"."noOfUnitsCompletedNotFunctional", 0) + COALESCE("unitDetails"."noOfUnitsFunctional", 0)'
          )
        ),
        'completed'
      ]
    ],
    include: [
      {
        model: db.projectUnitDetails,
        as: 'unitDetails',
        attributes: [],
        required: false,
        where: { isDeleted: 0 }
      }
    ],
    where: { refStatusId: 1, isDeleted: 0 },
    raw: true
  });
  console.log(result);
  process.exit(0);
}

run().catch(console.error);
