"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // projects: unitCount to DECIMAL(11,3)
    await queryInterface.changeColumn("projects", "unitCount", {
      type: Sequelize.DECIMAL(11, 3),
      allowNull: true,
    });

    // projects: other float fields to DECIMAL(20,4)
    await queryInterface.changeColumn("projects", "nUnits", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });
    await queryInterface.changeColumn("projects", "unit_cost", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });
    await queryInterface.changeColumn("projects", "likelyNumberOfBeneficaries", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });
    await queryInterface.changeColumn(
      "projects",
      "likelyNumberOfEmployeementGenerated",
      {
        type: Sequelize.DECIMAL(20, 4),
        allowNull: true,
      }
    );

    // projectLandDetails
    await queryInterface.changeColumn("projectLandDetails", "landArea", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });
    await queryInterface.changeColumn("projectLandDetails", "landRemAcqPercent", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });
    await queryInterface.changeColumn("projectLandDetails", "rightOfWayAvl", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });

    // projectTenderDetails
    await queryInterface.changeColumn("projectTenderDetails", "estimatedCost", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });
    await queryInterface.changeColumn("projectTenderDetails", "emdAmt", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });

    // projectFinancialDetails
    await queryInterface.changeColumn("projectFinancialDetails", "totalProjectCost", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });
    await queryInterface.changeColumn("projectFinancialDetails", "landCostValue", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });
    await queryInterface.changeColumn("projectFinancialDetails", "totalCapOutlay", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });
    await queryInterface.changeColumn("projectFinancialDetails", "projCostIncrd", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });
    await queryInterface.changeColumn(
      "projectFinancialDetails",
      "totalActExpAsOnDate",
      {
        type: Sequelize.DECIMAL(20, 4),
        allowNull: true,
      }
    );
    await queryInterface.changeColumn("projectFinancialDetails", "projCostBeyond", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });
    await queryInterface.changeColumn("projectFinancialDetails", "centralSupport", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });
    await queryInterface.changeColumn("projectFinancialDetails", "stateSupport", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });
    await queryInterface.changeColumn("projectFinancialDetails", "debtSupport", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });
    await queryInterface.changeColumn(
      "projectFinancialDetails",
      "internalAccurals",
      {
        type: Sequelize.DECIMAL(20, 4),
        allowNull: true,
      }
    );
    await queryInterface.changeColumn("projectFinancialDetails", "externalAid", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });

    // Other cost fields in projectFinancialDetails
    await queryInterface.changeColumn(
      "projectFinancialDetails",
      "otherCostTargetValue",
      {
        type: Sequelize.DECIMAL(20, 4),
        allowNull: true,
      }
    );
    await queryInterface.changeColumn(
      "projectFinancialDetails",
      "otherCostActualExpenditure",
      {
        type: Sequelize.DECIMAL(20, 4),
        allowNull: true,
      }
    );

    // projectFundingPartners
    await queryInterface.changeColumn(
      "projectFundingPartners",
      "fundingValue",
      {
        type: Sequelize.DECIMAL(20, 4),
        allowNull: true,
      }
    );

    // projectUnitDetails: unitCost to DECIMAL(20,4)
    await queryInterface.changeColumn("projectUnitDetails", "unitCost", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });

    // ===== Master name/label lengths to 300 =====
    // blocks
    await queryInterface.changeColumn("blocks", "name", {
      type: Sequelize.STRING(300),
      allowNull: false,
    });
    await queryInterface.changeColumn("blocks", "label", {
      type: Sequelize.STRING(300),
      allowNull: false,
    });

    // districts
    await queryInterface.changeColumn("districts", "name", {
      type: Sequelize.STRING(300),
      allowNull: false,
    });
    // await queryInterface.changeColumn("districts", "label", {
    //   type: Sequelize.STRING(300),
    //   allowNull: false,
    // });

    // pqProjectTypes
    await queryInterface.changeColumn("pqProjectTypes", "name", {
      type: Sequelize.STRING(300),
      allowNull: false,
    });
    await queryInterface.changeColumn("pqProjectTypes", "label", {
      type: Sequelize.STRING(300),
      allowNull: false,
    });

    // projectSubTypes
    await queryInterface.changeColumn("projectSubTypes", "name", {
      type: Sequelize.STRING(300),
      allowNull: false,
    });
    await queryInterface.changeColumn("projectSubTypes", "label", {
      type: Sequelize.STRING(300),
      allowNull: false,
    });

    // projectTypes
    await queryInterface.changeColumn("projectTypes", "name", {
      type: Sequelize.STRING(300),
      allowNull: false,
    });
    await queryInterface.changeColumn("projectTypes", "label", {
      type: Sequelize.STRING(300),
      allowNull: false,
    });

    // sectors
    await queryInterface.changeColumn("sectors", "name", {
      type: Sequelize.STRING(300),
      allowNull: false,
    });
    await queryInterface.changeColumn("sectors", "label", {
      type: Sequelize.STRING(300),
      allowNull: false,
    });

    // projectUnitDetails: increase titleOrProjectName to 500
    await queryInterface.changeColumn("projectUnitDetails", "titleOrProjectName", {
      type: Sequelize.STRING(500),
      allowNull: false,
    });
  },

  async down(queryInterface, Sequelize) {
    // Revert projects.unitCount back to INTEGER
    await queryInterface.changeColumn("projects", "unitCount", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });

    // Revert other projects fields back to FLOAT
    await queryInterface.changeColumn("projects", "nUnits", {
      type: Sequelize.FLOAT,
      allowNull: true,
    });
    await queryInterface.changeColumn("projects", "unit_cost", {
      type: Sequelize.FLOAT,
      allowNull: true,
    });
    await queryInterface.changeColumn("projects", "likelyNumberOfBeneficaries", {
      type: Sequelize.FLOAT,
      allowNull: true,
    });
    await queryInterface.changeColumn(
      "projects",
      "likelyNumberOfEmployeementGenerated",
      {
        type: Sequelize.FLOAT,
        allowNull: true,
      }
    );

    // projectLandDetails
    await queryInterface.changeColumn("projectLandDetails", "landArea", {
      type: Sequelize.FLOAT,
      allowNull: true,
    });
    await queryInterface.changeColumn("projectLandDetails", "landRemAcqPercent", {
      type: Sequelize.FLOAT,
      allowNull: true,
    });
    await queryInterface.changeColumn("projectLandDetails", "rightOfWayAvl", {
      type: Sequelize.FLOAT,
      allowNull: true,
    });

    // projectTenderDetails
    await queryInterface.changeColumn("projectTenderDetails", "estimatedCost", {
      type: Sequelize.FLOAT,
      allowNull: true,
    });
    await queryInterface.changeColumn("projectTenderDetails", "emdAmt", {
      type: Sequelize.FLOAT,
      allowNull: true,
    });

    // projectFinancialDetails
    await queryInterface.changeColumn("projectFinancialDetails", "totalProjectCost", {
      type: Sequelize.FLOAT,
      allowNull: true,
    });
    await queryInterface.changeColumn("projectFinancialDetails", "landCostValue", {
      type: Sequelize.FLOAT,
      allowNull: true,
    });
    await queryInterface.changeColumn("projectFinancialDetails", "totalCapOutlay", {
      type: Sequelize.FLOAT,
      allowNull: true,
    });
    await queryInterface.changeColumn("projectFinancialDetails", "projCostIncrd", {
      type: Sequelize.FLOAT,
      allowNull: true,
    });
    await queryInterface.changeColumn(
      "projectFinancialDetails",
      "totalActExpAsOnDate",
      {
        type: Sequelize.FLOAT,
        allowNull: true,
      }
    );
    await queryInterface.changeColumn("projectFinancialDetails", "projCostBeyond", {
      type: Sequelize.FLOAT,
      allowNull: true,
    });
    await queryInterface.changeColumn("projectFinancialDetails", "centralSupport", {
      type: Sequelize.FLOAT,
      allowNull: true,
    });
    await queryInterface.changeColumn("projectFinancialDetails", "stateSupport", {
      type: Sequelize.FLOAT,
      allowNull: true,
    });
    await queryInterface.changeColumn("projectFinancialDetails", "debtSupport", {
      type: Sequelize.FLOAT,
      allowNull: true,
    });
    await queryInterface.changeColumn(
      "projectFinancialDetails",
      "internalAccurals",
      {
        type: Sequelize.FLOAT,
        allowNull: true,
      }
    );
    await queryInterface.changeColumn("projectFinancialDetails", "externalAid", {
      type: Sequelize.FLOAT,
      allowNull: true,
    });

    // Other cost fields in projectFinancialDetails
    await queryInterface.changeColumn(
      "projectFinancialDetails",
      "otherCostTargetValue",
      {
        type: Sequelize.FLOAT,
        allowNull: true,
      }
    );
    await queryInterface.changeColumn(
      "projectFinancialDetails",
      "otherCostActualExpenditure",
      {
        type: Sequelize.FLOAT,
        allowNull: true,
      }
    );

    // projectFundingPartners
    await queryInterface.changeColumn(
      "projectFundingPartners",
      "fundingValue",
      {
        type: Sequelize.FLOAT,
        allowNull: true,
      }
    );

    // projectUnitDetails: revert unitCost back to FLOAT
    await queryInterface.changeColumn("projectUnitDetails", "unitCost", {
      type: Sequelize.FLOAT,
      allowNull: true,
    });

    // ===== Revert master name/label lengths =====
    // blocks
    await queryInterface.changeColumn("blocks", "name", {
      type: Sequelize.STRING(100),
      allowNull: false,
    });
    await queryInterface.changeColumn("blocks", "label", {
      type: Sequelize.STRING(100),
      allowNull: false,
    });

    // districts
    await queryInterface.changeColumn("districts", "name", {
      type: Sequelize.STRING(100),
      allowNull: false,
    });
    await queryInterface.changeColumn("districts", "label", {
      type: Sequelize.STRING(100),
      allowNull: false,
    });

    // pqProjectTypes
    await queryInterface.changeColumn("pqProjectTypes", "name", {
      type: Sequelize.STRING(50),
      allowNull: false,
    });
    await queryInterface.changeColumn("pqProjectTypes", "label", {
      type: Sequelize.STRING(50),
      allowNull: false,
    });

    // projectSubTypes
    await queryInterface.changeColumn("projectSubTypes", "name", {
      type: Sequelize.STRING(50),
      allowNull: false,
    });
    await queryInterface.changeColumn("projectSubTypes", "label", {
      type: Sequelize.STRING(50),
      allowNull: false,
    });

    // projectTypes
    await queryInterface.changeColumn("projectTypes", "name", {
      type: Sequelize.STRING(50),
      allowNull: false,
    });
    await queryInterface.changeColumn("projectTypes", "label", {
      type: Sequelize.STRING(50),
      allowNull: false,
    });

    // sectors
    await queryInterface.changeColumn("sectors", "name", {
      type: Sequelize.STRING(30),
      allowNull: false,
    });
    await queryInterface.changeColumn("sectors", "label", {
      type: Sequelize.STRING(10),
      allowNull: false,
    });

    // projectUnitDetails: revert titleOrProjectName length
    await queryInterface.changeColumn("projectUnitDetails", "titleOrProjectName", {
      type: Sequelize.STRING(255),
      allowNull: false,
    });
  },
};

