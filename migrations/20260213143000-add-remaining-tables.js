"use strict";

module.exports = {
    async up(queryInterface, Sequelize) {
        // 1. sectors (no dependencies)
        await queryInterface.createTable("sectors", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            name: { type: Sequelize.STRING(30), allowNull: false, unique: true },
            label: { type: Sequelize.STRING(10), allowNull: false },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });

        // 2. landAreaUnits (no dependencies)
        await queryInterface.createTable("landAreaUnits", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            name: { type: Sequelize.STRING(30), allowNull: false, unique: true },
            label: { type: Sequelize.STRING(30), allowNull: false },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });

        // 3. users (no dependencies)
        await queryInterface.createTable("users", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            phoneNumber: { type: Sequelize.STRING(15), allowNull: false, unique: true },
            name: { type: Sequelize.STRING(150), allowNull: true },
            isActive: { type: Sequelize.BOOLEAN, defaultValue: true },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });

        // 4. otps (no dependencies)
        await queryInterface.createTable("otps", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            phoneNumber: { type: Sequelize.STRING(15), allowNull: false },
            otp: { type: Sequelize.STRING(6), allowNull: false },
            isUsed: { type: Sequelize.BOOLEAN, defaultValue: false },
            expiresAt: { type: Sequelize.DATE, allowNull: true },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });

        // 5. projects (depends on: districts, sectors, projectTypes, projectSchemes, areaTypes, blocks, financialYears)
        await queryInterface.createTable("projects", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            projectUniqueId: { type: Sequelize.STRING(12), allowNull: true },
            // Foreign keys
            districtId: {
                type: Sequelize.STRING(15),
                allowNull: true,
                references: {
                    model: "districts",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "SET NULL",
            },
            sectorId: {
                type: Sequelize.STRING(15),
                allowNull: true,
                references: {
                    model: "sectors",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "SET NULL",
            },
            projectTypeId: {
                type: Sequelize.STRING(15),
                allowNull: true,
                references: {
                    model: "projectTypes",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "SET NULL",
            },
            projectSchemeId: {
                type: Sequelize.STRING(15),
                allowNull: true,
                references: {
                    model: "projectSchemes",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "SET NULL",
            },
            areaTypeId: {
                type: Sequelize.STRING(15),
                allowNull: true,
                references: {
                    model: "areaTypes",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "SET NULL",
            },
            blockId: {
                type: Sequelize.STRING(15),
                allowNull: true,
                references: {
                    model: "blocks",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "SET NULL",
            },
            projectTenureFromFYID: {
                type: Sequelize.STRING(15),
                allowNull: true,
                references: {
                    model: "financialYears",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "SET NULL",
            },
            projectTenureTillFY: {
                type: Sequelize.STRING(15),
                allowNull: true,
                references: {
                    model: "financialYears",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "SET NULL",
            },
            // Core project details
            status: { type: Sequelize.STRING(25), allowNull: true },
            projectClassification: { type: Sequelize.STRING, allowNull: true },
            howManyLocations: { type: Sequelize.STRING, allowNull: true },
            projectName: { type: Sequelize.STRING(255), allowNull: true },
            // Location
            lat: { type: Sequelize.DECIMAL(9, 6), allowNull: true },
            lng: { type: Sequelize.DECIMAL(9, 6), allowNull: true },
            address: { type: Sequelize.TEXT, allowNull: true },
            pincode: { type: Sequelize.INTEGER, allowNull: true },
            // Units and costs
            unitCount: { type: Sequelize.INTEGER, allowNull: true },
            nUnits: { type: Sequelize.FLOAT, allowNull: true },
            unitCost: { type: Sequelize.FLOAT, allowNull: true },
            // Dates and duration
            projectStartDate: { type: Sequelize.DATE, allowNull: true },
            expectedCompletionDate: { type: Sequelize.DATE, allowNull: true },
            projectDurationMonths: { type: Sequelize.INTEGER, allowNull: true },
            // Booleans / flags
            hasActiveTenders: { type: Sequelize.BOOLEAN, allowNull: true },
            isProposal: { type: Sequelize.BOOLEAN, defaultValue: true },
            // Misc details
            proposingDeptName: { type: Sequelize.STRING, allowNull: true },
            projectDescription: { type: Sequelize.TEXT, allowNull: true },
            beneficiaryDetail: { type: Sequelize.TEXT, allowNull: true },
            likelyNumberOfBeneficaries: { type: Sequelize.FLOAT, allowNull: true },
            likelyNumberOfEmployeementGenerated: { type: Sequelize.FLOAT, allowNull: true },
            // JSON data
            monthlyProgressJson: { type: Sequelize.JSON, allowNull: true },
            // Audit
            createdBy: { type: Sequelize.STRING(15), allowNull: true },
            updatedBy: { type: Sequelize.STRING(15), allowNull: true },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });

        // 6. projectMilestones (depends on: projects)
        await queryInterface.createTable("projectMilestones", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            projectId: {
                type: Sequelize.STRING(15),
                allowNull: false,
                references: {
                    model: "projects",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "CASCADE",
            },
            milestoneName: { type: Sequelize.STRING(150), allowNull: true },
            milestoneDescription: { type: Sequelize.TEXT, allowNull: true },
            milestoneDate: { type: Sequelize.DATE, allowNull: true },
            status: { type: Sequelize.STRING(20), allowNull: true },
            createdBy: { type: Sequelize.STRING(15), allowNull: true },
            updatedBy: { type: Sequelize.STRING(15), allowNull: true },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });

        // 7. projectLandDetails (depends on: projects, landAreaUnits)
        await queryInterface.createTable("projectLandDetails", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            projectId: {
                type: Sequelize.STRING(15),
                allowNull: false,
                unique: true,
                references: {
                    model: "projects",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "CASCADE",
            },
            isLandAvailable: { type: Sequelize.BOOLEAN, allowNull: true },
            isLandInPossession: { type: Sequelize.BOOLEAN, allowNull: true },
            requiredLandFullyAcquired: { type: Sequelize.STRING, allowNull: true },
            landArea: { type: Sequelize.FLOAT, allowNull: true },
            landAreaUnitId: {
                type: Sequelize.STRING(15),
                allowNull: true,
                references: {
                    model: "landAreaUnits",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "SET NULL",
            },
            landRemAcqPercent: { type: Sequelize.FLOAT, allowNull: true },
            likelyDatePendingLandAcq: { type: Sequelize.DATE, allowNull: true },
            isRightOfWayApplicable: { type: Sequelize.BOOLEAN, allowNull: true },
            rightOfWayAvl: { type: Sequelize.FLOAT, allowNull: true },
            scheduledStartDate: { type: Sequelize.DATE, allowNull: true },
            actualStartDate: { type: Sequelize.DATE, allowNull: true },
            createdBy: { type: Sequelize.STRING(15), allowNull: true },
            updatedBy: { type: Sequelize.STRING(15), allowNull: true },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });

        // 8. projectContactDetails (depends on: projects, organizationTypes, promoterTypes, lineMinisteries)
        await queryInterface.createTable("projectContactDetails", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            projectId: {
                type: Sequelize.STRING(15),
                allowNull: false,
                unique: true,
                references: {
                    model: "projects",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "CASCADE",
            },
            organizationTypeId: {
                type: Sequelize.STRING(15),
                allowNull: true,
                references: {
                    model: "organizationTypes",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "SET NULL",
            },
            promoterTypeId: {
                type: Sequelize.STRING(15),
                allowNull: true,
                references: {
                    model: "promoterTypes",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "SET NULL",
            },
            implementingLineMinistryId: {
                type: Sequelize.STRING(15),
                allowNull: true,
                references: {
                    model: "lineMinisteries",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "SET NULL",
            },
            promoterName: { type: Sequelize.STRING, allowNull: true },
            websiteURL: { type: Sequelize.STRING, allowNull: true },
            divisionName: { type: Sequelize.STRING, allowNull: true },
            userAccountEmail: { type: Sequelize.STRING, allowNull: true },
            userAccountName: { type: Sequelize.STRING, allowNull: true },
            contactPersonName: { type: Sequelize.STRING, allowNull: true },
            contactPersonEmail: { type: Sequelize.STRING, allowNull: true },
            contactPhone: { type: Sequelize.STRING, allowNull: true },
            contactPersonDesignation: { type: Sequelize.STRING, allowNull: true },
            createdBy: { type: Sequelize.STRING(15), allowNull: true },
            updatedBy: { type: Sequelize.STRING(15), allowNull: true },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });

        // 9. projectTenderDetails (depends on: projects, tenderTypes, tenderStatuses)
        await queryInterface.createTable("projectTenderDetails", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            projectId: {
                type: Sequelize.STRING(15),
                allowNull: false,
                unique: true,
                references: {
                    model: "projects",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "CASCADE",
            },
            tenderReferenceNumber: { type: Sequelize.STRING, allowNull: true },
            tenderTypeId: {
                type: Sequelize.STRING(15),
                allowNull: true,
                references: {
                    model: "tenderTypes",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "SET NULL",
            },
            estimatedCost: { type: Sequelize.FLOAT, allowNull: true },
            emdAmt: { type: Sequelize.FLOAT, allowNull: true },
            bidSubmnDate: { type: Sequelize.DATE, allowNull: true },
            bidOpeningData: { type: Sequelize.DATE, allowNull: true },
            tenderStatusId: {
                type: Sequelize.STRING(15),
                allowNull: true,
                references: {
                    model: "tenderStatuses",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "SET NULL",
            },
            remarks: { type: Sequelize.TEXT, allowNull: true },
            createdBy: { type: Sequelize.STRING(15), allowNull: true },
            updatedBy: { type: Sequelize.STRING(15), allowNull: true },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });

        // 10. projectFinancialDetails (depends on: projects, financialYears)
        await queryInterface.createTable("projectFinancialDetails", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            projectId: {
                type: Sequelize.STRING(15),
                allowNull: false,
                unique: true,
                references: {
                    model: "projects",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "CASCADE",
            },
            totalProjectCost: { type: Sequelize.FLOAT, allowNull: true },
            baseFinancialYearId: {
                type: Sequelize.STRING(15),
                allowNull: true,
                references: {
                    model: "financialYears",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "SET NULL",
            },
            isProjCostInclLandCost: { type: Sequelize.BOOLEAN, allowNull: true },
            landCostValue: { type: Sequelize.FLOAT, allowNull: true },
            isOtherProjPartOfProjCost: { type: Sequelize.BOOLEAN, allowNull: true },
            asOnDate: { type: Sequelize.DATE, allowNull: true },
            totalCapOutlay: { type: Sequelize.FLOAT, allowNull: true },
            projCostIncrd: { type: Sequelize.FLOAT, allowNull: true },
            totalActExpAsOnDate: { type: Sequelize.FLOAT, allowNull: true },
            projCostBeyond: { type: Sequelize.FLOAT, allowNull: true },
            centralSupport: { type: Sequelize.FLOAT, allowNull: true },
            stateSupport: { type: Sequelize.FLOAT, allowNull: true },
            isExtAidedProj: { type: Sequelize.BOOLEAN, allowNull: true },
            debtSupport: { type: Sequelize.FLOAT, allowNull: true },
            internalAccurals: { type: Sequelize.FLOAT, allowNull: true },
            externalAid: { type: Sequelize.FLOAT, allowNull: true },
            hasOtherSourcesFunding: { type: Sequelize.BOOLEAN, allowNull: true },
            createdBy: { type: Sequelize.STRING(15), allowNull: true },
            updatedBy: { type: Sequelize.STRING(15), allowNull: true },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });

        // 11. projectFundingPartners (depends on: projects)
        await queryInterface.createTable("projectFundingPartners", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            projectId: {
                type: Sequelize.STRING(15),
                allowNull: false,
                references: {
                    model: "projects",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "CASCADE",
            },
            name: { type: Sequelize.STRING, allowNull: true },
            fundingValue: { type: Sequelize.FLOAT, allowNull: true },
            createdBy: { type: Sequelize.STRING(15), allowNull: true },
            updatedBy: { type: Sequelize.STRING(15), allowNull: true },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });

        // 12. userProjects (depends on: users, projects)
        await queryInterface.createTable("userProjects", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            userId: {
                type: Sequelize.STRING(15),
                allowNull: false,
                references: {
                    model: "users",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "CASCADE",
            },
            projectId: {
                type: Sequelize.STRING(15),
                allowNull: false,
                references: {
                    model: "projects",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "CASCADE",
            },
            status: { type: Sequelize.STRING(25), defaultValue: "ASSIGNED" },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });

        // 13. vouchers (depends on: projects)
        await queryInterface.createTable("vouchers", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            voucherNumber: { type: Sequelize.STRING(15), allowNull: true },
            projectId: {
                type: Sequelize.STRING(15),
                allowNull: true,
                references: {
                    model: "projects",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "SET NULL",
            },
            status: { type: Sequelize.STRING(25), allowNull: true },
            createdBy: { type: Sequelize.STRING(15), allowNull: true },
            updatedBy: { type: Sequelize.STRING(15), allowNull: true },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });
    },

    async down(queryInterface, Sequelize) {
        // Drop tables in reverse order (respecting foreign key dependencies)
        await queryInterface.dropTable("vouchers");
        await queryInterface.dropTable("userProjects");
        await queryInterface.dropTable("projectFundingPartners");
        await queryInterface.dropTable("projectFinancialDetails");
        await queryInterface.dropTable("projectTenderDetails");
        await queryInterface.dropTable("projectContactDetails");
        await queryInterface.dropTable("projectLandDetails");
        await queryInterface.dropTable("projectMilestones");
        await queryInterface.dropTable("projects");
        await queryInterface.dropTable("otps");
        await queryInterface.dropTable("users");
        await queryInterface.dropTable("landAreaUnits");
        await queryInterface.dropTable("sectors");
    }
};
