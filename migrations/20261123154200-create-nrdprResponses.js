"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("nirdprResponses", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },
      interviewAgreedConsent: {
        type: Sequelize.BOOLEAN,
        allowNull: true,
      },
      quoteAnonymousConsent: {
        type: Sequelize.BOOLEAN,
        allowNull: true,
      },
      photoVideoTaken: {
        type: Sequelize.STRING(50),
        allowNull: true,
      },
      pmjvkProjectOrAssetId: {
        type: Sequelize.STRING(20),
        allowNull: true,
      },
      typeOfProjectOrAsset: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      nameOfProjectOrAsset: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      locationConfirmedInField: {
        type: Sequelize.BOOLEAN,
        allowNull: true,
      },
      locationDiffersValue: {
        type: Sequelize.STRING(200),
        allowNull: true,
      },
      implementingUserDepartmentOfficial: {
        type: Sequelize.STRING(200),
        allowNull: true,
      },
      implementingUserDepartmentOfficialConfirmed: {
        type: Sequelize.BOOLEAN,
        allowNull: true,
      },
      dateOfVisit: {
        type: Sequelize.DATEONLY,
        allowNull: true,
      },
      timeOfVisit: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      investigator: {
        type: Sequelize.STRING(200),
        allowNull: true,
      },
      sanctionedPurpose: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      matchesSanctionedPurpose: {
        type: Sequelize.STRING(20),
        allowNull: true,
      },
      sanctionedPurposeSourceDocumentsChecked: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      responsibleDepartmentOfficialRecord: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      responsibleDepartmentconfirmedDepartmentOfficialRecord: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      geoCoordinatesSourceDocumentsChecked: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      completionHandoverDateFieldConfirmation: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      completionHandoverDateSourceDocumentsChecked: {
        type: Sequelize.STRING(200),
        allowNull: true,
      },
      operationalFunctionalStatusSourceDocumentsChecked: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      assetExistsAndMatchesPortalDetails: {
        type: Sequelize.STRING(200),
        allowNull: true,
      },
      assetExistsAndMatchesPortalDetailsRemark: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      handover: {
        type: Sequelize.STRING(200),
        allowNull: true,
      },
      handoverRamark: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      handoverEvidenceFilePath: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      completedForSanctionedPurpose: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      completedForSanctionedPurposeRemark: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      structureServiceSpacesUsable: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      structureServiceSpacesUsableRemark: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      structureServiceSpacesUsablePhotoPath: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      electricityWaterSanitationAvailable: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      electricityWaterSanitationAvailableRemark: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      electricityWaterSanitationAvailablePhotoPath: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      requiredFurniture: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      requiredFurnitureRemark: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      requiredFurniturePhotoPath: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      safeBarrierFreeApplicable: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      safeBarrierFreeApplicableRemark: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      safeBarrierFreeApplicablePhotoPath: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      permanentBilingualBoard: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      permanentBilingualRemarks: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      permanentBilingualPhotoPath: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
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
      observedQuality: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      observedQualityMajorVisibleDefect: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      geoCoordinatesLat: {
        type: Sequelize.DECIMAL(9, 6),
        allowNull: true,
      },
      geoCoordinatesLng: {
        type: Sequelize.DECIMAL(9, 6),
        allowNull: true,
      },
      photographExteriorPath: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      photographSignagePath: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      photographFunctionalAreaPath: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      photographUtilitiesPath: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      shortVideoPath: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      functionalityCurrentStatus: {
        type: Sequelize.STRING(200),
        allowNull: true,
      },
      functionalityCurrentStatusResponseOrEvidence: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      actualUseValue: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      actualUseSource: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      actualUseEvidencePhotoPath: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      frequencyUseValue: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      frequencyUseSource: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      frequenceUseEvidencePhotoPath: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      utiliazationAgainstCapacity: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      utilizationAgainstCapacitySource: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      overallUtilization: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      overallUtilizationRemarks: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      gapsArray: {
        type: Sequelize.JSONB,
        allowNull: true,
      },
      beneficiaryFeedback: {
        type: Sequelize.JSONB,
        allowNull: true,
      },
      catchment: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      groupsFacingBarriers: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      overallBeneficiaryCoverage: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      institutionalHead: {
        type: Sequelize.STRING(300),
        allowNull: true,
      },
      implementingOfficial: {
        type: Sequelize.STRING(300),
        allowNull: true,
      },
      localBody: {
        type: Sequelize.STRING(300),
        allowNull: true,
      },
      assetRelevantToLocalNeed: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      workingWell: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      limitsAccess: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      managementAdequate: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      managementAdequateRemark: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      actionTaken: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      actionRequired: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      outcomeContribution: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      stakeholderAssesment: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      portalToGroundMatch: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      sustainability: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      overallFinding: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      investigatorConsent: {
        type: Sequelize.BOOLEAN,
        allowNull: true,
      },
      reviewerName: {
        type: Sequelize.STRING(300),
        allowNull: true,
      },
      reviewerDate: {
        type: Sequelize.DATEONLY,
        allowNull: true,
      },
      fgdAsset: {
        type: Sequelize.STRING(300),
        allowNull: true,
      },
      fgdDate: {
        type: Sequelize.DATEONLY,
        allowNull: true,
      },
      fgdPlace: {
        type: Sequelize.STRING(300),
        allowNull: true,
      },
      fgdFacilitator: {
        type: Sequelize.STRING(300),
        allowNull: true,
      },
      participantsTotal: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      participantsWomen: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      participantsMen: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      participantsMinority: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      participantsNonMinority: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      groupsRepresented: {
        type: Sequelize.STRING(500),
        allowNull: true,
      },
      consent: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      assetRelevantAccessibleToCommunity: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      whoUsesRegularly: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      functionalAndUsedIntendedPurpose: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      changeMadeToAccessQualityTimeOrCost: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      managementOrMaintainenceGaps: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      correctiveActions: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      fgdMainAreaAgreement: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      differentOrOpposingViews: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      mostImportantReportedOutcome: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      mostImportantBarrier: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      priorityAction1: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      priorityAction2: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      fgdConducted: {
        type: Sequelize.BOOLEAN,
        allowNull: true,
      },
      facilitatorSignature: {
        type: Sequelize.BOOLEAN,
        allowNull: true,
      },
      status: {
        type: Sequelize.STRING(50),
        allowNull: false,
        defaultValue: "Not Started",
      },
      tool1Submitted: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      tool2Submitted: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
      },
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("nirdprResponses");
  },
};
