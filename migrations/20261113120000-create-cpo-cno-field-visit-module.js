"use strict";

const { genrateUUI } = require("../utils/generateUniqueId");

const ROLE_DESCRIPTION =
    "Created by 20261113120000-create-cpo-cno-field-visit-module";
const MODULE_SLUG = "cpo-cno-field-visit";

const ADMIN_ROLE_NAMES = new Set([
    "admin",
    "ministry admin",
]);

const PERMISSIONS = [
    ["Manage CPO/CNO Questions", "CPO_CNO_QUESTION_MANAGE"],
    ["Assign CPO/CNO Projects", "CPO_CNO_PROJECT_ASSIGN"],
    ["View CPO/CNO Inspections", "CPO_CNO_INSPECTION_VIEW"],
];

const QUESTIONS = [
    {
        questionKey: "asset_id",
        section: "ASSET_DETAILS",
        sectionLabel: "A. Asset Details",
        questionText: "PMJVK Project/Asset ID",
        inputType: "TEXT",
        isRequired: true,
        sectionOrder: 1,
        displayOrder: 1,
    },
    {
        questionKey: "asset_name_type",
        section: "ASSET_DETAILS",
        sectionLabel: "A. Asset Details",
        questionText: "Name and type of asset",
        inputType: "TEXT",
        isRequired: true,
        sectionOrder: 1,
        displayOrder: 2,
    },
    {
        questionKey: "state_ut_district_block_town",
        section: "ASSET_DETAILS",
        sectionLabel: "A. Asset Details",
        questionText: "State/UT, District, Block/Town",
        inputType: "TEXT",
        isRequired: true,
        sectionOrder: 1,
        displayOrder: 3,
    },
    {
        questionKey: "visit_date",
        section: "ASSET_DETAILS",
        sectionLabel: "A. Asset Details",
        questionText: "Date of visit",
        inputType: "DATE",
        isRequired: true,
        sectionOrder: 1,
        displayOrder: 4,
    },
    {
        questionKey: "cpo_name_designation",
        section: "ASSET_DETAILS",
        sectionLabel: "A. Asset Details",
        questionText: "Name and designation of CPO/CNO",
        inputType: "TEXT",
        isRequired: true,
        sectionOrder: 1,
        displayOrder: 5,
    },
    {
        questionKey: "implementing_agency_officer_present",
        section: "ASSET_DETAILS",
        sectionLabel: "A. Asset Details",
        questionText: "Officer of implementing agency present (if any)",
        inputType: "TEXT",
        isRequired: false,
        sectionOrder: 1,
        displayOrder: 6,
    },
    {
        questionKey: "asset_present",
        section: "PHYSICAL_PROGRESS",
        sectionLabel: "B. Questionnaire - Physical Progress",
        questionText:
            "1. Is the asset present at the sanctioned location and identifiable as a PMJVK asset?",
        inputType: "YES_NO",
        isRequired: true,
        sectionOrder: 2,
        displayOrder: 1,
    },
    {
        questionKey: "construction_completed",
        section: "PHYSICAL_PROGRESS",
        sectionLabel: "B. Questionnaire - Physical Progress",
        questionText: "2. Is construction of the asset completed?",
        inputType: "YES_NO",
        isRequired: true,
        sectionOrder: 2,
        displayOrder: 2,
    },
    {
        questionKey: "work_in_progress",
        section: "PHYSICAL_PROGRESS",
        sectionLabel: "B. Questionnaire - Physical Progress",
        questionText: "3(b). If not completed, is work in progress at the site?",
        inputType: "YES_NO",
        isRequired: true,
        visibleWhen: {
            questionKey: "construction_completed",
            equals: "NO",
        },
        sectionOrder: 2,
        displayOrder: 3,
    },
    {
        questionKey: "stipulated_completion_date",
        section: "PHYSICAL_PROGRESS",
        sectionLabel: "B. Questionnaire - Physical Progress",
        questionText: "Stipulated date of completion as per DPR",
        inputType: "DATE",
        isRequired: false,
        sectionOrder: 2,
        displayOrder: 4,
    },
    {
        questionKey: "actual_revised_completion_date",
        section: "PHYSICAL_PROGRESS",
        sectionLabel: "B. Questionnaire - Physical Progress",
        questionText: "Actual/revised date of completion",
        inputType: "DATE",
        isRequired: false,
        sectionOrder: 2,
        displayOrder: 5,
    },
    {
        questionKey: "milestone_progress",
        section: "PHYSICAL_PROGRESS",
        sectionLabel: "B. Questionnaire - Physical Progress",
        questionText:
            "Milestone-based progress tracking for in-progress works (tick all applicable levels)",
        inputType: "MULTI_SELECT",
        options: [
            "Foundation / Plinth Level",
            "Superstructure",
            "Roofing",
            "Finishing & MEP (Mechanical, Electrical, Plumbing)",
        ],
        isRequired: true,
        visibleWhen: {
            questionKey: "construction_completed",
            equals: "NO",
        },
        sectionOrder: 2,
        displayOrder: 6,
    },
    {
        questionKey: "bottleneck_causes",
        section: "PHYSICAL_PROGRESS",
        sectionLabel: "B. Questionnaire - Physical Progress",
        questionText:
            "Bottleneck identification for delayed or stalled work (tick all applicable causes)",
        inputType: "MULTI_SELECT",
        options: [
            "Land dispute",
            "Forest clearance",
            "Delay in State Share release",
            "Agency cash flow",
            "Contractor dispute",
            "Scope revision",
        ],
        isRequired: false,
        sectionOrder: 2,
        displayOrder: 7,
    },
    {
        questionKey: "quality_civil_work",
        section: "QUALITY_AND_SAFETY",
        sectionLabel: "B. Questionnaire - Quality & Safety Assessment",
        questionText: "4(b). Quality of the civil work",
        inputType: "SELECT",
        options: ["Satisfactory", "Marginal", "Unsatisfactory"],
        isRequired: true,
        sectionOrder: 3,
        displayOrder: 1,
    },
    {
        questionKey: "quality_finishes_fixtures",
        section: "QUALITY_AND_SAFETY",
        sectionLabel: "B. Questionnaire - Quality & Safety Assessment",
        questionText: "Quality of finishes, fixtures, and fittings",
        inputType: "SELECT",
        options: ["Satisfactory", "Marginal", "Unsatisfactory"],
        isRequired: true,
        sectionOrder: 3,
        displayOrder: 2,
    },
    {
        questionKey: "quality_basic_utilities_accessibility",
        section: "QUALITY_AND_SAFETY",
        sectionLabel: "B. Questionnaire - Quality & Safety Assessment",
        questionText:
            "4(d). Provision of basic utilities and accessibility: electricity connection, tap water, functional separate toilets for women/girls, and ramp/barrier-free access for Divyangjan",
        inputType: "SELECT",
        options: ["Satisfactory", "Marginal", "Unsatisfactory"],
        isRequired: true,
        sectionOrder: 3,
        displayOrder: 3,
    },
    {
        questionKey: "permanent_bilingual_board",
        section: "QUALITY_AND_SAFETY",
        sectionLabel: "B. Questionnaire - Quality & Safety Assessment",
        questionText:
            "Does the site have a permanent bilingual PMJVK display board showing scheme name, project cost, sanction year, and implementing agency?",
        inputType: "YES_NO",
        isRequired: true,
        sectionOrder: 3,
        displayOrder: 4,
    },
    {
        questionKey: "sanctioned_cost",
        section: "FINANCIAL_PROGRESS",
        sectionLabel: "B. Questionnaire - Financial Progress",
        questionText: "5. Sanctioned cost",
        inputType: "NUMBER",
        isRequired: true,
        sectionOrder: 4,
        displayOrder: 1,
    },
    {
        questionKey: "total_funds_released_to_agency",
        section: "FINANCIAL_PROGRESS",
        sectionLabel: "B. Questionnaire - Financial Progress",
        questionText: "5. Total funds released to the agency so far",
        inputType: "NUMBER",
        isRequired: true,
        sectionOrder: 4,
        displayOrder: 2,
    },
    {
        questionKey: "expenditure_in_line_with_work",
        section: "FINANCIAL_PROGRESS",
        sectionLabel: "B. Questionnaire - Financial Progress",
        questionText:
            "6. As per records shown, is expenditure broadly in line with the work done at the site?",
        inputType: "YES_NO",
        isRequired: true,
        sectionOrder: 4,
        displayOrder: 3,
    },
    {
        questionKey: "idle_machinery_material_or_unspent_balance",
        section: "FINANCIAL_PROGRESS",
        sectionLabel: "B. Questionnaire - Financial Progress",
        questionText:
            "7. Is there idle machinery, material dumping, or unspent balance reported on-site?",
        inputType: "YES_NO",
        isRequired: true,
        sectionOrder: 4,
        displayOrder: 4,
    },
    {
        questionKey: "formally_handed_over",
        section: "UTILISATION_AND_HANDOVER",
        sectionLabel: "B. Questionnaire - Utilization vs. Handover Status",
        questionText:
            "8. Has the asset been formally handed over to the line department (e.g., Education, Health, Skill)?",
        inputType: "YES_NO",
        isRequired: true,
        sectionOrder: 5,
        displayOrder: 1,
    },
    {
        questionKey: "utility_functional",
        section: "UTILISATION_AND_HANDOVER",
        sectionLabel: "B. Questionnaire - Utilization vs. Handover Status",
        questionText: "9(b). Is the utility functional?",
        inputType: "YES_NO",
        isRequired: true,
        sectionOrder: 5,
        displayOrder: 2,
    },
    {
        questionKey: "operational_days_per_week",
        section: "UTILISATION_AND_HANDOVER",
        sectionLabel: "B. Questionnaire - Utilization vs. Handover Status",
        questionText: "If functional, how many days per week is it operational?",
        inputType: "NUMBER",
        isRequired: true,
        visibleWhen: {
            questionKey: "utility_functional",
            equals: "YES",
        },
        sectionOrder: 5,
        displayOrder: 3,
    },
    {
        questionKey: "equipment_furniture_operational",
        section: "UTILISATION_AND_HANDOVER",
        sectionLabel: "B. Questionnaire - Utilization vs. Handover Status",
        questionText:
            "9(c). Is necessary equipment/furniture installed and operational?",
        inputType: "YES_NO",
        isRequired: true,
        sectionOrder: 5,
        displayOrder: 4,
    },
    {
        questionKey: "asset_adequately_staffed",
        section: "UTILISATION_AND_HANDOVER",
        sectionLabel: "B. Questionnaire - Utilization vs. Handover Status",
        questionText:
            "9(d). Is the asset adequately staffed (e.g., teachers in schools, doctors/nurses in PHCs, trainers in ITIs)?",
        inputType: "YES_NO",
        isRequired: true,
        sectionOrder: 5,
        displayOrder: 5,
    },
    {
        questionKey: "used_for_sanctioned_purpose",
        section: "UTILISATION_AND_HANDOVER",
        sectionLabel: "B. Questionnaire - Utilization vs. Handover Status",
        questionText:
            "9(e). Is the asset being utilized for the purpose for which it was sanctioned?",
        inputType: "YES_NO",
        isRequired: true,
        sectionOrder: 5,
        displayOrder: 6,
    },
    {
        questionKey: "workmanship_rating",
        section: "UTILISATION_AND_HANDOVER",
        sectionLabel: "B. Questionnaire - Utilization vs. Handover Status",
        questionText: "9(f). Workmanship rating (1-3)",
        inputType: "SELECT",
        options: ["1 - Excellent", "2 - Good", "3 - Average"],
        isRequired: true,
        sectionOrder: 5,
        displayOrder: 7,
    },
    {
        questionKey: "beneficiary_catchment_matches",
        section: "BENEFICIARY_COVERAGE",
        sectionLabel: "B. Questionnaire - Beneficiary Coverage & Catchment Area",
        questionText:
            "10. Does the beneficiary catchment match the minority concentration area / MCB / MCT parameters under which the asset was originally approved?",
        inputType: "YES_NO",
        isRequired: true,
        sectionOrder: 6,
        displayOrder: 1,
    },
    {
        questionKey: "register_based_footfall_available",
        section: "BENEFICIARY_COVERAGE",
        sectionLabel: "B. Questionnaire - Beneficiary Coverage & Catchment Area",
        questionText: "11. Is register-based footfall available?",
        inputType: "YES_NO",
        isRequired: true,
        sectionOrder: 6,
        displayOrder: 2,
    },
    {
        questionKey: "register_based_footfall_count",
        section: "BENEFICIARY_COVERAGE",
        sectionLabel: "B. Questionnaire - Beneficiary Coverage & Catchment Area",
        questionText: "If yes, record the register-based footfall",
        inputType: "NUMBER",
        isRequired: true,
        visibleWhen: {
            questionKey: "register_based_footfall_available",
            equals: "YES",
        },
        sectionOrder: 6,
        displayOrder: 3,
    },
    {
        questionKey: "local_grievances",
        section: "BENEFICIARY_COVERAGE",
        sectionLabel: "B. Questionnaire - Beneficiary Coverage & Catchment Area",
        questionText: "12. Grievances reported by locals",
        inputType: "TEXTAREA",
        isRequired: false,
        sectionOrder: 6,
        displayOrder: 4,
    },
    {
        questionKey: "community_feedback_video_captured",
        section: "BENEFICIARY_COVERAGE",
        sectionLabel: "B. Questionnaire - Beneficiary Coverage & Catchment Area",
        questionText:
            "Are end-user/community representatives' remarks on utility and accessibility captured in short videos with the end-user's identity established?",
        inputType: "YES_NO",
        isRequired: true,
        sectionOrder: 6,
        displayOrder: 5,
    },
    {
        questionKey: "community_feedback_video_count",
        section: "BENEFICIARY_COVERAGE",
        sectionLabel: "B. Questionnaire - Beneficiary Coverage & Catchment Area",
        questionText: "Number of end-user videos captured",
        inputType: "NUMBER",
        isRequired: true,
        visibleWhen: {
            questionKey: "community_feedback_video_captured",
            equals: "YES",
        },
        sectionOrder: 6,
        displayOrder: 6,
    },
    {
        questionKey: "geotagged_photos_taken",
        section: "GEO_TAGGING",
        sectionLabel: "B. Questionnaire - Geo-tagging",
        questionText:
            "13. Have geo-tagged photographs of the asset been taken during the visit?",
        inputType: "YES_NO",
        isRequired: true,
        sectionOrder: 7,
        displayOrder: 1,
    },
    {
        questionKey: "brief_remarks",
        section: "REMARKS",
        sectionLabel: "C. Remarks",
        questionText: "Brief remarks, if any",
        inputType: "TEXTAREA",
        isRequired: false,
        sectionOrder: 8,
        displayOrder: 1,
    },
    {
        questionKey: "issue_requiring_attention",
        section: "REMARKS",
        sectionLabel: "C. Remarks",
        questionText:
            "Issue requiring attention of the Ministry/State Government, if any",
        inputType: "TEXTAREA",
        isRequired: false,
        sectionOrder: 8,
        displayOrder: 2,
    },
];

const normalize = (value) =>
    String(value || "")
        .trim()
        .toLowerCase()
        .replace(/[-_]+/g, " ")
        .replace(/\s+/g, " ");

module.exports = {
    QUESTIONS,
    async up(queryInterface, Sequelize) {
        const transaction = await queryInterface.sequelize.transaction();

        try {
            await queryInterface.createTable(
                "cpo_cno_questions",
                {
                    Id: {
                        type: Sequelize.STRING(15),
                        primaryKey: true,
                        allowNull: false,
                    },
                    questionKey: {
                        type: Sequelize.STRING(100),
                        allowNull: false,
                        unique: true,
                    },
                    section: {
                        type: Sequelize.STRING(50),
                        allowNull: false,
                    },
                    sectionLabel: {
                        type: Sequelize.STRING(100),
                        allowNull: false,
                    },
                    questionText: {
                        type: Sequelize.TEXT,
                        allowNull: false,
                    },
                    inputType: {
                        type: Sequelize.STRING(20),
                        allowNull: false,
                    },
                    options: {
                        type: Sequelize.JSONB,
                        allowNull: false,
                        defaultValue: Sequelize.literal("'[]'::jsonb"),
                    },
                    isRequired: {
                        type: Sequelize.BOOLEAN,
                        allowNull: false,
                        defaultValue: false,
                    },
                    visibleWhen: Sequelize.JSONB,
                    sectionOrder: {
                        type: Sequelize.INTEGER,
                        allowNull: false,
                        defaultValue: 1,
                    },
                    displayOrder: {
                        type: Sequelize.INTEGER,
                        allowNull: false,
                        defaultValue: 1,
                    },
                    isActive: {
                        type: Sequelize.BOOLEAN,
                        allowNull: false,
                        defaultValue: true,
                    },
                    createdBy: {
                        type: Sequelize.STRING(15),
                        allowNull: true,
                        references: { model: "users", key: "Id" },
                        onUpdate: "CASCADE",
                        onDelete: "SET NULL",
                    },
                    updatedBy: {
                        type: Sequelize.STRING(15),
                        allowNull: true,
                        references: { model: "users", key: "Id" },
                        onUpdate: "CASCADE",
                        onDelete: "SET NULL",
                    },
                    createdAt: {
                        type: Sequelize.DATE,
                        allowNull: false,
                        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
                    },
                    updatedAt: {
                        type: Sequelize.DATE,
                        allowNull: false,
                        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
                    },
                },
                { transaction }
            );

            await queryInterface.createTable(
                "cpo_cno_project_assignments",
                {
                    Id: {
                        type: Sequelize.STRING(15),
                        primaryKey: true,
                        allowNull: false,
                    },
                    userId: {
                        type: Sequelize.STRING(15),
                        allowNull: false,
                        references: { model: "users", key: "Id" },
                        onUpdate: "CASCADE",
                        onDelete: "RESTRICT",
                    },
                    projectId: {
                        type: Sequelize.STRING(15),
                        allowNull: false,
                        references: { model: "projects", key: "Id" },
                        onUpdate: "CASCADE",
                        onDelete: "RESTRICT",
                    },
                    assignedBy: {
                        type: Sequelize.STRING(15),
                        allowNull: true,
                        references: { model: "users", key: "Id" },
                        onUpdate: "CASCADE",
                        onDelete: "SET NULL",
                    },
                    status: {
                        type: Sequelize.STRING(20),
                        allowNull: false,
                        defaultValue: "ASSIGNED",
                    },
                    isActive: {
                        type: Sequelize.BOOLEAN,
                        allowNull: false,
                        defaultValue: true,
                    },
                    assignedAt: {
                        type: Sequelize.DATE,
                        allowNull: false,
                        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
                    },
                    remarks: Sequelize.TEXT,
                    createdAt: {
                        type: Sequelize.DATE,
                        allowNull: false,
                        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
                    },
                    updatedAt: {
                        type: Sequelize.DATE,
                        allowNull: false,
                        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
                    },
                },
                { transaction }
            );

            await queryInterface.createTable(
                "cpo_cno_inspections",
                {
                    Id: {
                        type: Sequelize.STRING(15),
                        primaryKey: true,
                        allowNull: false,
                    },
                    assignmentId: {
                        type: Sequelize.STRING(15),
                        allowNull: false,
                        unique: true,
                        references: {
                            model: "cpo_cno_project_assignments",
                            key: "Id",
                        },
                        onUpdate: "CASCADE",
                        onDelete: "RESTRICT",
                    },
                    userId: {
                        type: Sequelize.STRING(15),
                        allowNull: false,
                        references: { model: "users", key: "Id" },
                        onUpdate: "CASCADE",
                        onDelete: "RESTRICT",
                    },
                    projectId: {
                        type: Sequelize.STRING(15),
                        allowNull: false,
                        references: { model: "projects", key: "Id" },
                        onUpdate: "CASCADE",
                        onDelete: "RESTRICT",
                    },
                    answers: {
                        type: Sequelize.JSONB,
                        allowNull: false,
                        defaultValue: Sequelize.literal("'{}'::jsonb"),
                    },
                    questionnaireSnapshot: {
                        type: Sequelize.JSONB,
                        allowNull: true,
                    },
                    status: {
                        type: Sequelize.STRING(20),
                        allowNull: false,
                        defaultValue: "DRAFT",
                    },
                    submittedAt: Sequelize.DATE,
                    createdAt: {
                        type: Sequelize.DATE,
                        allowNull: false,
                        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
                    },
                    updatedAt: {
                        type: Sequelize.DATE,
                        allowNull: false,
                        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
                    },
                },
                { transaction }
            );

            await queryInterface.createTable(
                "cpo_cno_inspection_photos",
                {
                    Id: {
                        type: Sequelize.STRING(15),
                        primaryKey: true,
                        allowNull: false,
                    },
                    inspectionId: {
                        type: Sequelize.STRING(15),
                        allowNull: false,
                        references: { model: "cpo_cno_inspections", key: "Id" },
                        onUpdate: "CASCADE",
                        onDelete: "CASCADE",
                    },
                    photoType: {
                        type: Sequelize.STRING(30),
                        allowNull: false,
                    },
                    filePath: {
                        type: Sequelize.TEXT,
                        allowNull: false,
                    },
                    originalName: Sequelize.TEXT,
                    mimeType: Sequelize.STRING(100),
                    latitude: Sequelize.DECIMAL(10, 7),
                    longitude: Sequelize.DECIMAL(10, 7),
                    capturedAt: Sequelize.DATE,
                    uploadedBy: {
                        type: Sequelize.STRING(15),
                        allowNull: false,
                        references: { model: "users", key: "Id" },
                        onUpdate: "CASCADE",
                        onDelete: "RESTRICT",
                    },
                    createdAt: {
                        type: Sequelize.DATE,
                        allowNull: false,
                        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
                    },
                    updatedAt: {
                        type: Sequelize.DATE,
                        allowNull: false,
                        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
                    },
                },
                { transaction }
            );

            await queryInterface.addIndex(
                "cpo_cno_project_assignments",
                ["userId"],
                { name: "idx_cpo_cno_assignments_user", transaction }
            );
            await queryInterface.addIndex(
                "cpo_cno_project_assignments",
                ["projectId"],
                { name: "idx_cpo_cno_assignments_project", transaction }
            );
            await queryInterface.addIndex(
                "cpo_cno_project_assignments",
                ["userId", "projectId"],
                {
                    unique: true,
                    where: { isActive: true },
                    name: "idx_cpo_cno_assignment_active_user_project",
                    transaction,
                }
            );
            await queryInterface.addIndex(
                "cpo_cno_inspection_photos",
                ["inspectionId"],
                { name: "idx_cpo_cno_photos_inspection", transaction }
            );

            const [existingRoles] = await queryInterface.sequelize.query(
                'SELECT "Id", "name", "label" FROM "roles"',
                { transaction }
            );
            for (const roleDefinition of [
                ["CPO", "Central Prabhari Officer"],
                ["CNO", "Central Nodal Officer"],
            ]) {
                const [name, label] = roleDefinition;
                const existing = existingRoles.find(
                    (role) =>
                        normalize(role.name) === normalize(name) ||
                        normalize(role.label) === normalize(name) ||
                        normalize(role.name) === normalize(label) ||
                        normalize(role.label) === normalize(label)
                );
                if (!existing) {
                    await queryInterface.bulkInsert(
                        "roles",
                        [
                            {
                                Id: genrateUUI(),
                                name,
                                label,
                                description: ROLE_DESCRIPTION,
                                isDefault: false,
                                createdAt: new Date(),
                                updatedAt: new Date(),
                            },
                        ],
                        { transaction }
                    );
                }
            }

            const now = new Date();
            const [moduleRows] = await queryInterface.sequelize.query(
                'SELECT "Id" FROM "appModules" WHERE "slug" = :slug',
                { replacements: { slug: MODULE_SLUG }, transaction }
            );
            const moduleId = moduleRows[0]?.Id || genrateUUI();
            if (moduleRows.length === 0) {
                await queryInterface.bulkInsert(
                    "appModules",
                    [
                        {
                            Id: moduleId,
                            name: "CPO/CNO Field Visit",
                            slug: MODULE_SLUG,
                            isActive: true,
                            createdAt: now,
                            updatedAt: now,
                        },
                    ],
                    { transaction }
                );
            }

            const permissionIds = [];
            for (const [name, slug] of PERMISSIONS) {
                const [rows] = await queryInterface.sequelize.query(
                    'SELECT "Id" FROM "appPermissions" WHERE "moduleId" = :moduleId AND "slug" = :slug',
                    {
                        replacements: { moduleId, slug },
                        transaction,
                    }
                );
                const permissionId = rows[0]?.Id || genrateUUI();
                if (rows.length === 0) {
                    await queryInterface.bulkInsert(
                        "appPermissions",
                        [
                            {
                                Id: permissionId,
                                moduleId,
                                name,
                                slug,
                                isActive: true,
                                createdAt: now,
                                updatedAt: now,
                            },
                        ],
                        { transaction }
                    );
                }
                permissionIds.push(permissionId);
            }

            const [adminRoles] = await queryInterface.sequelize.query(
                'SELECT "Id", "name", "label" FROM "roles"',
                { transaction }
            );
            const [existingRolePermissions] =
                await queryInterface.sequelize.query(
                    'SELECT "roleId", "moduleId", "permissionId" FROM "rolePermissions" WHERE "moduleId" = :moduleId',
                    { replacements: { moduleId }, transaction }
                );
            const existingMappings = new Set(
                existingRolePermissions.map((mapping) =>
                    `${mapping.roleId}:${mapping.permissionId}`
                )
            );
            const mappings = [];
            for (const role of adminRoles) {
                if (
                    !ADMIN_ROLE_NAMES.has(normalize(role.name)) &&
                    !ADMIN_ROLE_NAMES.has(normalize(role.label))
                ) {
                    continue;
                }
                for (const permissionId of permissionIds) {
                    const key = `${role.Id}:${permissionId}`;
                    if (existingMappings.has(key)) {
                        continue;
                    }
                    mappings.push({
                        Id: genrateUUI(),
                        roleId: role.Id,
                        moduleId,
                        permissionId,
                        createdAt: now,
                        updatedAt: now,
                    });
                }
            }
            if (mappings.length > 0) {
                await queryInterface.bulkInsert(
                    "rolePermissions",
                    mappings,
                    { transaction }
                );
            }

            const [rolesAdminModules] = await queryInterface.sequelize.query(
                'SELECT "Id" FROM "appModules" WHERE "slug" = :slug',
                { replacements: { slug: "roles-admin" }, transaction }
            );
            const [allRoles] = await queryInterface.sequelize.query(
                'SELECT "Id", "name", "label" FROM "roles"',
                { transaction }
            );
            if (rolesAdminModules.length > 0) {
                const [viewRolesPermissions] =
                    await queryInterface.sequelize.query(
                        'SELECT "Id" FROM "appPermissions" WHERE "moduleId" = :moduleId AND "slug" = :slug',
                        {
                            replacements: {
                                moduleId: rolesAdminModules[0].Id,
                                slug: "view_roles",
                            },
                            transaction,
                        }
                    );
                if (viewRolesPermissions.length > 0) {
                    const viewRolesPermissionId =
                        viewRolesPermissions[0].Id;
                    const actorNames = new Set([
                        "admin",
                        "ministry admin",
                    ]);
                    const targetNames = new Set([
                        "cpo",
                        "central prabhari officer",
                        "cno",
                        "central nodal officer",
                    ]);
                    const actorRoleIds = allRoles
                        .filter(
                            (role) =>
                                actorNames.has(normalize(role.name)) ||
                                actorNames.has(normalize(role.label))
                        )
                        .map((role) => role.Id);
                    const targetRoleIds = allRoles
                        .filter(
                            (role) =>
                                targetNames.has(normalize(role.name)) ||
                                targetNames.has(normalize(role.label))
                        )
                        .map((role) => role.Id);

                    if (actorRoleIds.length && targetRoleIds.length) {
                        const [existingViewMappings] =
                            await queryInterface.sequelize.query(
                                'SELECT "actorRoleId", "targetRoleId" FROM "permissionMappings" WHERE "permissionId" = :permissionId AND "actorRoleId" IN (:actorRoleIds) AND "targetRoleId" IN (:targetRoleIds)',
                                {
                                    replacements: {
                                        permissionId: viewRolesPermissionId,
                                        actorRoleIds,
                                        targetRoleIds,
                                    },
                                    transaction,
                                }
                            );
                        const existingViewMappingKeys = new Set(
                            existingViewMappings.map(
                                (mapping) =>
                                    `${mapping.actorRoleId}:${mapping.targetRoleId}`
                            )
                        );
                        const viewMappings = [];
                        for (const actorRoleId of actorRoleIds) {
                            for (const targetRoleId of targetRoleIds) {
                                const key = `${actorRoleId}:${targetRoleId}`;
                                if (existingViewMappingKeys.has(key)) {
                                    continue;
                                }
                                viewMappings.push({
                                    Id: genrateUUI(),
                                    permissionId: viewRolesPermissionId,
                                    actorRoleId,
                                    targetRoleId,
                                    scopeType: "all",
                                    createdAt: now,
                                    updatedAt: now,
                                });
                            }
                        }
                        if (viewMappings.length > 0) {
                            await queryInterface.bulkInsert(
                                "permissionMappings",
                                viewMappings,
                                { transaction }
                            );
                        }
                    }
                }
            }

            await queryInterface.bulkInsert(
                "cpo_cno_questions",
                QUESTIONS.map((question) => ({
                    Id: genrateUUI(),
                    options: JSON.stringify([]),
                    isRequired: false,
                    visibleWhen: null,
                    isActive: true,
                    createdBy: null,
                    updatedBy: null,
                    createdAt: now,
                    updatedAt: now,
                    ...question,
                    options: JSON.stringify(question.options || []),
                    visibleWhen: question.visibleWhen
                        ? JSON.stringify(question.visibleWhen)
                        : null,
                })),
                { transaction }
            );

            await transaction.commit();
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    },

    async down(queryInterface) {
        const transaction = await queryInterface.sequelize.transaction();

        try {
            const [moduleRows] = await queryInterface.sequelize.query(
                'SELECT "Id" FROM "appModules" WHERE "slug" = :slug',
                { replacements: { slug: MODULE_SLUG }, transaction }
            );
            const moduleId = moduleRows[0]?.Id;
            if (moduleId) {
                await queryInterface.bulkDelete(
                    "rolePermissions",
                    { moduleId },
                    { transaction }
                );
                await queryInterface.bulkDelete(
                    "appPermissions",
                    { moduleId },
                    { transaction }
                );
                await queryInterface.bulkDelete(
                    "appModules",
                    { Id: moduleId },
                    { transaction }
                );
            }

            await queryInterface.dropTable(
                "cpo_cno_inspection_photos",
                { transaction }
            );
            await queryInterface.dropTable(
                "cpo_cno_inspections",
                { transaction }
            );
            await queryInterface.dropTable(
                "cpo_cno_project_assignments",
                { transaction }
            );
            await queryInterface.dropTable(
                "cpo_cno_questions",
                { transaction }
            );

            const [createdRoles] = await queryInterface.sequelize.query(
                'SELECT "Id" FROM "roles" WHERE "description" = :description',
                { replacements: { description: ROLE_DESCRIPTION }, transaction }
            );
            for (const role of createdRoles) {
                const [users] = await queryInterface.sequelize.query(
                    'SELECT 1 FROM "users" WHERE "roleId" = :roleId LIMIT 1',
                    { replacements: { roleId: role.Id }, transaction }
                );
                if (users.length === 0) {
                    await queryInterface.bulkDelete(
                        "permissionMappings",
                        {
                            targetRoleId: role.Id,
                        },
                        { transaction }
                    );
                    await queryInterface.bulkDelete(
                        "permissionMappings",
                        {
                            actorRoleId: role.Id,
                        },
                        { transaction }
                    );
                    await queryInterface.bulkDelete(
                        "roles",
                        { Id: role.Id },
                        { transaction }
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
