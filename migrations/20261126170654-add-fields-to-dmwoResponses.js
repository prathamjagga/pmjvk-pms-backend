"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable("dmwoResponses");

    const columns = {
      sanctionedPurpose: { type: Sequelize.TEXT, allowNull: true },
      responsibleDepartment: { type: Sequelize.TEXT, allowNull: true },
      locationSourceDocumentsChecked: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      handoverDate: { type: Sequelize.DATEONLY, allowNull: true },
      operationalStatus: { type: Sequelize.STRING(100), allowNull: true },
      structureServiceSpaceUsable: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      structureServiceSpaceUsableRemarks: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      structureServciceSpaceUsablePhotoPath: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      electricityAvailable: { type: Sequelize.STRING(100), allowNull: true },
      electricityAvailableRemarks: { type: Sequelize.TEXT, allowNull: true },
      electricityAvailablePhotoPath: { type: Sequelize.TEXT, allowNull: true },
      requiredFurniture: { type: Sequelize.STRING(100), allowNull: true },
      requiredFurnitureRemarks: { type: Sequelize.TEXT, allowNull: true },
      requiredFurniturePhotoPath: { type: Sequelize.TEXT, allowNull: true },
      safeBarrierFree: { type: Sequelize.STRING(100), allowNull: true },
      safeBarrierFreeRemarks: { type: Sequelize.TEXT, allowNull: true },
      safeBarrierFreePhotoPath: { type: Sequelize.TEXT, allowNull: true },
      permanentBilingual: { type: Sequelize.STRING(100), allowNull: true },
      permanentBilingualRemarks: { type: Sequelize.TEXT, allowNull: true },
      permanentBilingualPhotoPath: { type: Sequelize.TEXT, allowNull: true },
      enroachmentUnauthorizedUse: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      enroachmentUnauthorizedUseRemarks: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      enroachmentUnauthorizedUsePhotoPath: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      observedQuality: { type: Sequelize.STRING(100), allowNull: true },
      observedQualityRemarks: { type: Sequelize.TEXT, allowNull: true },
      latitude: { type: Sequelize.DECIMAL(9, 6), allowNull: true },
      longitude: { type: Sequelize.DECIMAL(9, 6), allowNull: true },
      currentStatus: { type: Sequelize.STRING(200), allowNull: true },
      responseOrEvidence: { type: Sequelize.TEXT, allowNull: true },
      actualUseValue: { type: Sequelize.TEXT, allowNull: true },
      actualUseSource: { type: Sequelize.TEXT, allowNull: true },
      actualUsePhotoPath: { type: Sequelize.TEXT, allowNull: true },
      overallUtilisation: { type: Sequelize.STRING(100), allowNull: true },
      gapsArray: { type: Sequelize.JSONB, allowNull: true },
    };

    for (const [name, definition] of Object.entries(columns)) {
      if (!table[name]) {
        await queryInterface.addColumn("dmwoResponses", name, definition);
      }
    }
  },

  async down(queryInterface) {
    const table = await queryInterface.describeTable("dmwoResponses");
    const columnNames = [
      "sanctionedPurpose",
      "responsibleDepartment",
      "locationSourceDocumentsChecked",
      "handoverDate",
      "operationalStatus",
      "structureServiceSpaceUsable",
      "structureServiceSpaceUsableRemarks",
      "structureServciceSpaceUsablePhotoPath",
      "electricityAvailable",
      "electricityAvailableRemarks",
      "electricityAvailablePhotoPath",
      "requiredFurniture",
      "requiredFurnitureRemarks",
      "requiredFurniturePhotoPath",
      "safeBarrierFree",
      "safeBarrierFreeRemarks",
      "safeBarrierFreePhotoPath",
      "permanentBilingual",
      "permanentBilingualRemarks",
      "permanentBilingualPhotoPath",
      "enroachmentUnauthorizedUse",
      "enroachmentUnauthorizedUseRemarks",
      "enroachmentUnauthorizedUsePhotoPath",
      "observedQuality",
      "observedQualityRemarks",
      "latitude",
      "longitude",
      "currentStatus",
      "responseOrEvidence",
      "actualUseValue",
      "actualUseSource",
      "actualUsePhotoPath",
      "overallUtilisation",
      "gapsArray",
    ];

    for (const name of columnNames) {
      if (table[name]) {
        await queryInterface.removeColumn("dmwoResponses", name);
      }
    }
  },
};
