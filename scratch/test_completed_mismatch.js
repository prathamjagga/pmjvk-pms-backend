const db = require('../models');

// Replicate the query options from getPmjvkBaseStatsData
async function getPmjvkBaseStatsData(filters = {}) {
  const projects = await db.projects.findAll({
    attributes: [
      "Id",
      "nUnits",
      "stateId",
      "districtId",
      "yearApproval",
      "sectorId",
      "projectName",
      "majorInitiativeType",
      "majorInitiativeTypeIds",
      "legacyId",
      "msdpItemsName",
      "refSubItemsName",
      "pqProjectTypeId",
      "blockTownName",
      "districtName",
      "stateName",
      [db.Sequelize.col("financialDetails.totalProjectCost"), "totalProjectCost"],
      [db.Sequelize.col("financialDetails.centralSupport"), "centralSupport"],
      [db.Sequelize.col("financialDetails.stateSupport"), "stateSupport"],
      [db.Sequelize.col("financialDetails.totalCentralUcReceived"), "totalCentralUcReceived"],
      [db.Sequelize.col("financialDetails.totalStateUcReceived"), "totalStateUcReceived"],
      [db.Sequelize.col("financialDetails.total_central_release"), "totalCentralRelease"],
      [db.Sequelize.col("financialDetails.total_state_release"), "totalStateRelease"],
      [db.Sequelize.col("financialDetails.total_central_expenditure"), "totalCentralExpenditure"],
      [db.Sequelize.col("pqProjectType.name"), "pqProjectTypeName"],
      [db.Sequelize.col("sector.name"), "sectorName"],
      [db.Sequelize.col("approvalFinancialYear.startYear"), "approvalFyStartYear"],
      [db.Sequelize.col("approvalFinancialYear.value"), "approvalFyValue"],
      [db.Sequelize.fn("SUM", db.Sequelize.literal('COALESCE("unitDetails"."noOfUnitsCompleted", 0) + COALESCE("unitDetails"."noOfUnitsCompletedNotFunctional", 0) + COALESCE("unitDetails"."noOfUnitsFunctional", 0)')), "unitsCompleted"],
      [db.Sequelize.fn("SUM", db.Sequelize.col("unitDetails.noOfUnitsWorkInProgress")), "wipUnits"],
      [db.Sequelize.fn("SUM", db.Sequelize.col("unitDetails.noOfUnitsNotStarted")), "notStartedUnits"],
      [db.Sequelize.fn("SUM", db.Sequelize.col("unitDetails.noOfUnitsTobedropped")), "tbdUnits"],
      [db.Sequelize.fn("SUM", db.Sequelize.col("unitDetails.droppedUnit")), "droppedUnits"],
      [db.Sequelize.fn("SUM", db.Sequelize.literal('CASE WHEN "unitDetails".lat IS NOT NULL AND "unitDetails".lng IS NOT NULL AND COALESCE("unitDetails"."droppedUnit", 0) = 0 THEN 1 ELSE 0 END')), "geotaggedUnits"],
      [db.Sequelize.fn("SUM", db.Sequelize.literal('CASE WHEN ("unitDetails".lat IS NULL OR "unitDetails".lng IS NULL) AND COALESCE("unitDetails"."droppedUnit", 0) = 0 THEN 1 ELSE 0 END')), "nonGeotaggedUnits"],
      [db.Sequelize.fn("SUM", db.Sequelize.literal('CASE WHEN "unitDetails->userProjects->user->role"."name" = \'Field Officer\' THEN 1 ELSE 0 END')), "fieldOfficerAssigned"]
    ],
    include: [
      {
        model: db.projectFinancialDetails,
        as: "financialDetails",
        attributes: [],
        required: false,
      },
      {
        model: db.pqProjectTypes,
        as: "pqProjectType",
        attributes: [],
        required: false,
      },
      {
        model: db.sectors,
        as: "sector",
        attributes: [],
        required: false,
      },
      {
        model: db.financialYears,
        as: "approvalFinancialYear",
        attributes: [],
        required: false
      },
      {
        model: db.projectUnitDetails,
        as: "unitDetails",
        attributes: [],
        required: false,
        where: { isDeleted: 0 },
        include: [
          {
            model: db.userProjects,
            as: "userProjects",
            attributes: [],
            required: false,
            include: [
              {
                model: db.users,
                as: "user",
                attributes: [],
                required: false,
                include: [
                  {
                    model: db.roles,
                    as: "role",
                    attributes: [],
                    required: false
                  }
                ]
              }
            ]
          }
        ]
      }
    ],
    where: { refStatusId: 1, isDeleted: 0 },
    group: [
      "projects.Id",
      "financialDetails.Id",
      "pqProjectType.Id",
      "sector.Id",
      "approvalFinancialYear.Id"
    ],
    subQuery: false,
    raw: true,
  });
  return projects;
}

const getStatusAndScale = (p, statusFilter) => {
  const nUnits = parseFloat(p.nUnits || 0);
  const unitsCompleted = parseFloat(p.unitsCompleted || 0);
  const droppedUnits = parseFloat(p.droppedUnits || 0);
  const wipUnits = parseFloat(p.wipUnits || 0);
  const notStartedUnits = parseFloat(p.notStartedUnits || 0);
  const tbdUnits = parseFloat(p.tbdUnits || 0);

  const isComplete = (nUnits === (unitsCompleted + droppedUnits));
  const physicalStatus = isComplete ? 'Complete' : 'Not Complete';

  const effectiveUnits = nUnits - droppedUnits;

  let wipUnitsMatched = 0;
  if (physicalStatus === 'Not Complete' && wipUnits > 0) {
    wipUnitsMatched = wipUnits;
  }
  let notStartedUnitsMatched = 0;
  if (physicalStatus === 'Not Complete' && wipUnits === 0 && unitsCompleted === 0 && tbdUnits === 0 && notStartedUnits > 0) {
    notStartedUnitsMatched = notStartedUnits;
  }
  let tbdUnitsMatched = 0;
  if (physicalStatus === 'Not Complete' && wipUnits === 0 && unitsCompleted === 0 && tbdUnits > 0) {
    tbdUnitsMatched = tbdUnits;
  }

  const projectCompletedUnits = Math.max(0, effectiveUnits - wipUnitsMatched - notStartedUnitsMatched - tbdUnitsMatched);

  let matchesFilter = true;
  let statusUnits = effectiveUnits;
  let scale = 1.0;

  if (statusFilter && statusFilter !== 'All') {
    if (statusFilter === 'Completed') {
      matchesFilter = (projectCompletedUnits > 0);
      statusUnits = projectCompletedUnits;
      scale = effectiveUnits > 0 ? (projectCompletedUnits / effectiveUnits) : 0;
    } else if (statusFilter === 'WIP') {
      matchesFilter = (physicalStatus === 'Not Complete' && wipUnits > 0);
      statusUnits = wipUnits;
      scale = effectiveUnits > 0 ? (wipUnits / effectiveUnits) : 0;
    } else if (statusFilter === 'Not Started') {
      matchesFilter = (physicalStatus === 'Not Complete' && unitsCompleted === 0 && wipUnits === 0 && notStartedUnits > 0);
      statusUnits = notStartedUnits;
      scale = effectiveUnits > 0 ? (notStartedUnits / effectiveUnits) : 0;
    } else if (statusFilter === 'TBD') {
      matchesFilter = (physicalStatus === 'Not Complete' && unitsCompleted === 0 && wipUnits === 0 && tbdUnits > 0);
      statusUnits = tbdUnits;
      scale = effectiveUnits > 0 ? (tbdUnits / effectiveUnits) : 0;
    } else if (statusFilter === 'Overdue') {
      matchesFilter = false;
      statusUnits = 0;
      scale = 0;
    }
  }

  return { matchesFilter, statusUnits, scale };
};

async function run() {
  const projects = await getPmjvkBaseStatsData();

  let totalUnitsAll = 0;
  let wipAll = 0;
  let notStartedAll = 0;
  let tbdAll = 0;

  let totalUnitsFilteredCompleted = 0;
  let totalProjectsFilteredCompleted = 0;

  let countMismatch = 0;

  for (const p of projects) {
    const nUnits = parseFloat(p.nUnits || 0);
    const droppedUnits = parseFloat(p.droppedUnits || 0);
    const effectiveUnits = nUnits - droppedUnits;
    const completedUnits = parseFloat(p.unitsCompleted || 0);
    const wipUnits = parseFloat(p.wipUnits || 0);
    const notStartedUnits = parseFloat(p.notStartedUnits || 0);
    const tbdUnits = parseFloat(p.tbdUnits || 0);

    const isComplete = (nUnits === (completedUnits + droppedUnits));
    const physicalStatus = isComplete ? 'Complete' : 'Not Complete';

    totalUnitsAll += effectiveUnits;

    let wipUnitsMatched = 0;
    if (physicalStatus === 'Not Complete' && wipUnits > 0) {
      wipUnitsMatched = wipUnits;
      wipAll += wipUnits;
    }
    let notStartedUnitsMatched = 0;
    if (physicalStatus === 'Not Complete' && wipUnits === 0 && completedUnits === 0 && tbdUnits === 0 && notStartedUnits > 0) {
      notStartedUnitsMatched = notStartedUnits;
      notStartedAll += notStartedUnits;
    }
    let tbdUnitsMatched = 0;
    if (physicalStatus === 'Not Complete' && wipUnits === 0 && completedUnits === 0 && tbdUnits > 0) {
      tbdUnitsMatched = tbdUnits;
      tbdAll += tbdUnits;
    }

    const { matchesFilter, statusUnits } = getStatusAndScale(p, 'Completed');

    if (matchesFilter) {
      totalUnitsFilteredCompleted += statusUnits;
      totalProjectsFilteredCompleted += effectiveUnits;
    }

    // Let's check where they mismatch!
    // A single project's unfiltered completed contribution:
    let contributionAll = effectiveUnits;
    let pWip = 0;
    let pNotStarted = 0;
    let pTbd = 0;
    if (physicalStatus === 'Not Complete' && wipUnits > 0) {
      pWip = wipUnits;
    }
    if (physicalStatus === 'Not Complete' && wipUnits === 0 && completedUnits === 0 && tbdUnits === 0 && notStartedUnits > 0) {
      pNotStarted = notStartedUnits;
    }
    if (physicalStatus === 'Not Complete' && wipUnits === 0 && completedUnits === 0 && tbdUnits > 0) {
      pTbd = tbdUnits;
    }
    const contributionUnfiltered = effectiveUnits - pWip - pNotStarted - pTbd;

    // Filtered completed contribution is:
    const contributionFiltered = matchesFilter ? statusUnits : 0;

    if (Math.abs(contributionUnfiltered - contributionFiltered) > 0.001) {
      countMismatch++;
      if (countMismatch <= 10) {
        console.log(`Mismatch in project Id: ${p.Id}, projectName: ${p.projectName}`);
        console.log(`  nUnits: ${nUnits}, droppedUnits: ${droppedUnits}, effectiveUnits: ${effectiveUnits}`);
        console.log(`  completedUnits: ${completedUnits}, wipUnits: ${wipUnits}, notStartedUnits: ${notStartedUnits}, tbdUnits: ${tbdUnits}`);
        console.log(`  isComplete: ${isComplete}, physicalStatus: ${physicalStatus}`);
        console.log(`  contributionUnfiltered: ${contributionUnfiltered}`);
        console.log(`  contributionFiltered: ${contributionFiltered}`);
      }
    }
  }

  const completedAllComputed = Math.max(0, totalUnitsAll - wipAll - notStartedAll - tbdAll);

  console.log('Total projects queried:', projects.length);
  console.log('Total mismatching projects:', countMismatch);
  console.log('Unfiltered Completed Count:', completedAllComputed);
  console.log('Filtered Completed totalUnits:', totalUnitsFilteredCompleted);
  console.log('Filtered Completed totalProjects (effective units matched):', totalProjectsFilteredCompleted);
  process.exit(0);
}

run().catch(console.error);
