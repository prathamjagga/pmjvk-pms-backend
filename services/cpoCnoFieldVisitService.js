"use strict";

const db = require("../models");
const { Op } = require("sequelize");
const { genrateUUI } = require("../utils/generateUniqueId");
const {
    isEmptyAnswer,
    isQuestionVisible,
    normalizeQuestionPayload,
    validateAnswer,
} = require("../utils/cpoCnoQuestionValidation");
const {
    DISABLED_QUESTION_KEYS,
    attachQuestionAnswers,
    paginateQuestionSections,
} = require("../utils/cpoCnoQuestionnairePagination");
const {
    getFixedQuestionSet,
    getFixedQuestions,
} = require("../utils/cpoCnoQuestionnaireDefinition");
const {
    validateStaticInspectionSubmission,
} = require("../utils/cpoCnoStaticSubmission");
const dashboardService = require("./dashboardService");
const {
    addLegacyYearFilter,
    buildPmjvkOrmFilters,
    getApprovedRefStatusInclude,
    getCpoAssignedProjectIdsForUser,
    parseIsMsdp,
} = require("./dashboard/filterUtils");

const REQUIRED_PHOTO_TYPES = [
    "ASSET_EXTERIOR",
    "FRONT_BOARD",
    "INTERIOR",
];
const PHOTO_QUESTION_TYPES = {
    photo_asset_exterior: "ASSET_EXTERIOR",
    photo_front_board: "FRONT_BOARD",
    photo_interior: "INTERIOR",
    photo_utility_block: "UTILITY_BLOCK",
    photo_interaction: "INTERACTION",
    photo_quality_defect: "QUALITY_DEFECT",
};
const MEDIA_INPUT_TYPES = new Set(["PHOTO", "VIDEO", "PDF"]);
const CURRENT_QUESTIONNAIRE_VERSION = 9;
const VIDEO_QUESTIONNAIRE_VERSION = 8;
const RETIRED_QUESTION_KEYS = new Set([
    "asset_id",
    "asset_name_type",
    "state_ut_district_block_town",
    "inspecting_officer_type",
    "inspecting_officer_name",
    "inspecting_officer_designation",
    "accompanying_officer_name",
    "implementing_agency_officer_present",
    "implementing_officer_name",
    "implementing_officer_designation",
    "cpo_name_designation",
    "asset_category",
    "sanction_year",
    "approved_cost",
    "asset_identifiable",
    "actual_start_date",
    "actual_completion_date",
    "physical_progress_percentage",
    "scope_matches_sanction",
    "scope_variance_details",
    "project_delayed",
    "delay_reasons",
    "stipulated_completion_date",
    "sanctioned_start_date",
    "actual_revised_completion_date",
    "milestone_progress",
    "bottleneck_causes",
    "inspection_mode",
    "desk_inspection_reason",
    "asset_details_match",
    "asset_discrepancy_details",
    "inspecting_officer_department",
    "inspecting_officer_contact",
    "accompanying_officer_present",
    "accompanying_officer_designation",
    "accompanying_officer_department",
    "accompanying_officer_contact",
    "inspection_latitude",
    "inspection_longitude",
    "inspection_accuracy_m",
    "inspection_captured_at",
    "quality_defect_present",
    "quality_defect_location",
    "quality_defect_severity",
    "quality_defect_details",
    "quality_responsible_agency",
    "quality_corrective_action",
    "safety_measures_adequate",
    "safety_findings",
    "quality_certificates_available",
    "quality_certificate_gap",
    "reported_expenditure",
    "unspent_balance",
    "financial_data_as_of",
    "financial_figures_verified",
    "financial_discrepancy_present",
    "financial_discrepancy_details",
    "geotagged_photos_taken",
    "photo_asset_exterior",
    "register_based_footfall_available",
    "local_grievances",
    "actual_beneficiaries_served",
    "beneficiary_reporting_period",
    "women_girls_accessible",
    "divyangjan_accessible",
    "low_utilisation_reason",
    "beneficiary_improvement_action",
    "issue_reported",
    "issue_category",
    "issue_severity",
    "issue_responsible_agency",
    "issue_corrective_action",
    "issue_evidence_reference",
    "operational_days_per_week",
    "equipment_furniture_operational",
    "asset_adequately_staffed",
    "permanent_bilingual_board",
    "handover_date",
    "handover_document_available",
    "handover_pending_reason",
    "maintenance_funding_available",
    "maintenance_responsible_agency",
    "operational_constraints",
]);
const VERSION_4_CONDITIONAL_QUESTION_KEYS = new Set([
    "implementing_agency_officer_present",
    "implementing_officer_name",
    "implementing_officer_designation",
]);
const OFFICER_ROLE_NAMES = new Set([
    "cpo",
    "central prabhari officer",
    "cno",
    "central nodal officer",
]);
const MY_PROJECTS_FULL_ACCESS_ROLE_NAMES = new Set([
    "admin",
    "ministry admin",
    "ministry agency",
]);
const MY_PROJECTS_USER_COUNTS_ROLE_NAMES = new Set([
    "admin",
    "ministry admin",
]);

const createError = (message, statusCode = 400) =>
    Object.assign(new Error(message), { statusCode });

const getQuestionsForVersion = (questions, questionnaireVersion) => {
    const version = Number(questionnaireVersion);
    const availableQuestions = questions.filter(
        (question) =>
            Number(question.introducedInVersion || 1) <= version
    );
    if (version >= VIDEO_QUESTIONNAIRE_VERSION) {
        return availableQuestions;
    }

    return availableQuestions.map((question) => {
        if (question.questionKey === "community_feedback_video") {
            const {
                maxFiles: _maxFiles,
                multiple: _multiple,
                ...legacyQuestion
            } = question;
            return { ...legacyQuestion, isRequired: true };
        }
        if (question.questionKey === "community_feedback_video_count") {
            const { maxValue: _maxValue, ...legacyQuestion } = question;
            return legacyQuestion;
        }
        return question;
    });
};

const normalizeRoleName = (value) =>
    String(value || "")
        .trim()
        .toLowerCase()
        .replace(/[-_]+/g, " ")
        .replace(/\s+/g, " ");

const isOfficerRole = (role) =>
    role &&
    (OFFICER_ROLE_NAMES.has(normalizeRoleName(role.name)) ||
        OFFICER_ROLE_NAMES.has(normalizeRoleName(role.label)));

const isCpoRole = (role) =>
    role &&
    ["cpo", "central prabhari officer"].some(
        (name) =>
            normalizeRoleName(role.name) === normalizeRoleName(name) ||
            normalizeRoleName(role.label) === normalizeRoleName(name)
    );

const hasMyProjectsFullAccess = (role) =>
    role &&
    [role.name, role.label].some((name) =>
        MY_PROJECTS_FULL_ACCESS_ROLE_NAMES.has(normalizeRoleName(name))
    );

const hasMyProjectsUserCountAccess = (role) =>
    role &&
    [role.name, role.label].some((name) =>
        MY_PROJECTS_USER_COUNTS_ROLE_NAMES.has(normalizeRoleName(name))
    );

const requireOfficer = async (userId, { includeDetails = false } = {}) => {
    if (!userId) {
        throw createError("Authenticated user ID is missing", 401);
    }

    const user = await db.users.findByPk(userId, {
        attributes: [
            "Id",
            "name",
            "username",
            "email",
            "roleId",
            "isActive",
            ...(includeDetails
                ? ["designation"]
                : []),
        ],
        include: [
            {
                model: db.roles,
                as: "role",
                attributes: ["Id", "name", "label"],
                required: true,
            },
        ],
    });

    if (!user || user.isActive === false) {
        throw createError("User account is not active", 403);
    }
    if (!isOfficerRole(user.role)) {
        throw createError("Only CPO/CNO users can access assigned field visits", 403);
    }
    return user;
};

const requireMyProjectsAccess = async (userId) => {
    if (!userId) {
        throw createError("Authenticated user ID is missing", 401);
    }

    const user = await db.users.findByPk(userId, {
        attributes: ["Id", "isActive"],
        include: [
            {
                model: db.roles,
                as: "role",
                attributes: ["Id", "name", "label"],
                required: true,
            },
        ],
    });

    if (!user || user.isActive === false) {
        throw createError("User account is not active", 403);
    }
    if (!isOfficerRole(user.role) && !hasMyProjectsFullAccess(user.role)) {
        throw createError(
            "CPO/CNO, Admin, or Ministry Agency access is required",
            403
        );
    }
    return user;
};

const getQuestionByKey = async (questionKey, transaction = null) =>
    db.cpoCnoQuestions.findOne({
        where: { questionKey, isActive: true },
        transaction,
    });

const validateVisibleWhen = async (
    visibleWhen,
    ownQuestionKey,
    transaction = null
) => {
    if (!visibleWhen) {
        return;
    }
    if (visibleWhen.questionKey === ownQuestionKey) {
        throw createError("A question cannot depend on itself");
    }
    const parentQuestion = await getQuestionByKey(
        visibleWhen.questionKey,
        transaction
    );
    if (!parentQuestion) {
        throw createError("visibleWhen.questionKey must reference an active question");
    }
};

const mapQuestion = (question) =>
    typeof question.toJSON === "function" ? question.toJSON() : question;

const getQuestionSet = async ({
    includeInactive = false,
    current,
} = {}) => {
    const questions = await db.cpoCnoQuestions.findAll({
        where: includeInactive ? {} : { isActive: true },
        order: [
            ["sectionOrder", "ASC"],
            ["displayOrder", "ASC"],
            ["createdAt", "ASC"],
        ],
    });
    const groups = new Map();
    for (const question of questions.map(mapQuestion)) {
        if (!groups.has(question.section)) {
            groups.set(question.section, {
                section: question.section,
                sectionLabel: question.sectionLabel,
                sectionOrder: question.sectionOrder,
                questions: [],
            });
        }
        groups.get(question.section).questions.push(question);
    }
    const sections = [...groups.values()];
    if (current === undefined) {
        return {
            sections,
            questions: questions.map(mapQuestion),
        };
    }

    const currentPage = Number(current);
    if (!Number.isInteger(currentPage) || currentPage < 1) {
        throw createError("current must be a positive page number");
    }
    const page = paginateQuestionSections(sections, currentPage);
    if (sections.length > 0 && currentPage > sections.length) {
        throw createError("current is beyond the last questionnaire page");
    }

    return {
        questions: page.questions,
        sectionName: page.sectionName,
        current: page.current,
        nextpage: page.nextpage,
        isnextlast: page.isnextlast,
        hasNextPage: page.hasNextPage,
        isLastPage: page.isLastPage,
        totalPages: page.totalPages,
    };
};

const createQuestion = async (payload, actorId) => {
    const question = normalizeQuestionPayload(payload, { create: true });
    await validateVisibleWhen(question.visibleWhen, question.questionKey);
    try {
        return await db.cpoCnoQuestions.create({
            Id: genrateUUI(),
            ...question,
            createdBy: actorId,
            updatedBy: actorId,
        });
    } catch (error) {
        if (error.name === "SequelizeUniqueConstraintError") {
            throw createError("questionKey is already in use", 409);
        }
        throw error;
    }
};

const updateQuestion = async (questionId, payload, actorId) => {
    const question = await db.cpoCnoQuestions.findByPk(questionId);
    if (!question) {
        throw createError("Question not found", 404);
    }

    const patch = normalizeQuestionPayload(payload);
    const updated = normalizeQuestionPayload(
        {
            section: question.section,
            sectionLabel: question.sectionLabel,
            questionText: question.questionText,
            inputType: question.inputType,
            options: question.options,
            isRequired: question.isRequired,
            visibleWhen: question.visibleWhen,
            sectionOrder: question.sectionOrder,
            displayOrder: question.displayOrder,
            isActive: question.isActive,
            ...patch,
        }
    );
    await validateVisibleWhen(updated.visibleWhen, question.questionKey);
    await question.update({
        ...updated,
        updatedBy: actorId,
    });
    return question;
};

const deleteQuestion = async (questionId, actorId) => {
    const question = await db.cpoCnoQuestions.findByPk(questionId);
    if (!question) {
        throw createError("Question not found", 404);
    }
    await question.update({
        isActive: false,
        updatedBy: actorId,
    });
    return question;
};

const findProject = async (projectIdentifier) => {
    const project = await db.projects.findOne({
        where: {
            [Op.or]: [
                { Id: projectIdentifier },
                { projectUniqueId: projectIdentifier },
            ],
        },
        attributes: [
            "Id",
            "projectUniqueId",
            "projectName",
            "stateName",
            "districtName",
            "blockTownName",
            "status",
            "unitCount",
            "isPmjvk",
        ],
    });
    if (!project) {
        throw createError("Project not found", 404);
    }
    if (Number(project.isPmjvk) !== 1) {
        throw createError("Only PMJVK projects can be assigned to CPO/CNO", 400);
    }
    const eligibleUnit = await db.projectUnitDetails.findOne({
        where: {
            projectId: project.Id,
            isNigrani: 1,
            [Op.and]: [
                {
                    [Op.or]: [
                        { droppedUnit: null },
                        { droppedUnit: { [Op.lte]: 0 } },
                    ],
                },
                {
                    [Op.or]: [
                        { noOfUnitsTobedropped: null },
                        { noOfUnitsTobedropped: { [Op.lte]: 0 } },
                    ],
                },
                {
                    [Op.or]: [
                        { isDeleted: null },
                        { isDeleted: 0 },
                    ],
                },
            ],
        },
        attributes: ["Id"],
    });
    if (!eligibleUnit) {
        throw createError("Project or its units are dropped and cannot be assigned", 400);
    }
    return project;
};

const listProjects = async ({ search = "", limit = 50 } = {}) => {
    const parsedLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 50, 1), 100);
    const where = {};
    if (String(search).trim()) {
        const pattern = `%${String(search).trim()}%`;
        where[Op.or] = [
            { projectUniqueId: { [Op.iLike]: pattern } },
            { projectName: { [Op.iLike]: pattern } },
        ];
    }
    return db.projects.findAll({
        where,
        attributes: [
            "Id",
            "projectUniqueId",
            "projectName",
            "stateName",
            "districtName",
            "blockTownName",
            "status",
            "unitCount",
        ],
        order: [["projectName", "ASC"]],
        limit: parsedLimit,
    });
};

const listOfficers = async ({ search = "" } = {}) => {
    const roleNames = [
        "CPO",
        "CNO",
        "Central Prabhari Officer",
        "Central Nodal Officer",
    ];
    const where = { isActive: true };
    const normalizedSearch = String(search).trim();
    if (normalizedSearch) {
        where[Op.or] = [
            { name: { [Op.iLike]: `%${normalizedSearch}%` } },
            { firstName: { [Op.iLike]: `%${normalizedSearch}%` } },
            { lastName: { [Op.iLike]: `%${normalizedSearch}%` } },
        ];
    }

    const officers = await db.users.findAll({
        where,
        attributes: [
            "Id",
            "name",
            "firstName",
            "lastName",
            "username",
            "email",
            "roleId",
            "stateId",
            "districtId",
        ],
        include: [
            {
                model: db.roles,
                as: "role",
                required: true,
                attributes: ["name", "label"],
                where: {
                    [Op.or]: [
                        { name: { [Op.in]: roleNames } },
                        { label: { [Op.in]: roleNames } },
                    ],
                },
            },
            {
                model: db.states,
                as: "state",
                attributes: ["Id", "name"],
                required: false,
            },
            {
                model: db.districts,
                as: "district",
                attributes: ["Id", "name"],
                required: false,
            },
        ],
        order: [["name", "ASC"]],
    });

    if (officers.length === 0) {
        return [];
    }

    const officerIds = officers.map((officer) => officer.Id);
    const assignments = await db.cpoCnoProjectAssignments.findAll({
        where: {
            userId: { [Op.in]: officerIds },
            isActive: true,
            status: "ASSIGNED",
        },
        attributes: ["Id", "userId", "projectId", "status", "assignedAt"],
        include: [
            {
                model: db.projects,
                as: "project",
                required: true,
                where: {
                    isPmjvk: 1,
                    [Op.and]: [
                        db.sequelize.literal(`EXISTS (
                            SELECT 1
                            FROM "projectUnitDetails" AS pud
                            WHERE pud."projectId" = "project"."Id"
                              AND COALESCE(pud."isDeleted", 0) = 0
                              AND COALESCE(pud."droppedUnit", 0) <= 0
                              AND COALESCE(pud."noOfUnitsTobedropped", 0) <= 0
                              AND pud."isNigrani" = 1
                        )`),
                    ],
                },
                attributes: [
                    "Id",
                    "projectUniqueId",
                    "projectName",
                    "stateName",
                    "districtName",
                    "blockTownName",
                    "status",
                ],
                required: true,
            },
        ],
        order: [["assignedAt", "DESC"]],
    });

    const assignedProjectIds = [
        ...new Set(assignments.map((assignment) => assignment.projectId)),
    ];
    const unitCountsByProject = new Map();
    if (assignedProjectIds.length > 0) {
        const unitCounts = await db.projectUnitDetails.findAll({
            attributes: [
                "projectId",
                [
                    db.sequelize.fn(
                        "COUNT",
                        db.sequelize.col("projectUnitDetails.Id")
                    ),
                    "unitCount",
                ],
            ],
            where: {
                projectId: { [Op.in]: assignedProjectIds },
                isNigrani: 1,
                [Op.and]: [
                    {
                        [Op.or]: [
                            { droppedUnit: null },
                            { droppedUnit: { [Op.lte]: 0 } },
                        ],
                    },
                    {
                        [Op.or]: [
                            { isDeleted: null },
                            { isDeleted: 0 },
                        ],
                    },
                ],
            },
            group: ["projectId"],
            raw: true,
        });
        for (const row of unitCounts) {
            unitCountsByProject.set(row.projectId, Number(row.unitCount) || 0);
        }
    }

    const assignmentsByOfficer = new Map();
    for (const assignment of assignments) {
        const officerAssignments =
            assignmentsByOfficer.get(assignment.userId) || [];
        officerAssignments.push({
            assignmentId: assignment.Id,
            projectId: assignment.projectId,
            project: assignment.project,
            unitCount: unitCountsByProject.get(assignment.projectId) || 0,
            status: assignment.status,
            assignedAt: assignment.assignedAt,
        });
        assignmentsByOfficer.set(assignment.userId, officerAssignments);
    }

    return officers.map((officer) => {
        const data = officer.toJSON();
        const assignedProjects = assignmentsByOfficer.get(officer.Id) || [];
        const totalInScope = assignedProjects.reduce(
            (total, assignment) => total + assignment.unitCount,
            0
        );
        return {
            ...data,
            location: [data.district?.name, data.state?.name]
                .filter(Boolean)
                .join(", "),
            assignedProjectCount: assignedProjects.length,
            assignedProjects,
            unitsAssigned: totalInScope,
            totalInScope,
            unassigned: 0,
        };
    });
};

const listCpoDashboardUsers = async ({ search = "" } = {}) => {
    const roleNames = ["CPO", "Central Prabhari Officer"];
    const officers = await db.users.findAll({
        where: { isActive: true },
        attributes: [
            "Id",
            "name",
            "firstName",
            "lastName",
            "designation",
            "department",
            "roleId",
            "stateId",
            "districtId",
        ],
        include: [
            {
                model: db.roles,
                as: "role",
                required: true,
                attributes: ["name", "label"],
                where: {
                    [Op.or]: [
                        { name: { [Op.in]: roleNames } },
                        { label: { [Op.in]: roleNames } },
                    ],
                },
            },
            {
                model: db.states,
                as: "state",
                attributes: ["Id", "name"],
                required: false,
            },
            {
                model: db.districts,
                as: "district",
                attributes: ["Id", "name"],
                required: false,
            },
        ],
        order: [["name", "ASC"]],
    });

    const rows = officers.map((officer) => {
        const data = officer.toJSON();
        return {
            name:
                data.name ||
                [data.firstName, data.lastName].filter(Boolean).join(" ") ||
                null,
            designation: data.designation || null,
            department: data.department || null,
            stateId: data.stateId || null,
            state: data.state?.name || null,
            districtId: data.districtId || null,
            district: data.district?.name || null,
        };
    });
    const normalizedSearch = String(search).trim().toLowerCase();
    const filteredRows = normalizedSearch
        ? rows.filter((officer) =>
              [
                  officer.name,
                  officer.designation,
                  officer.department,
                  officer.state,
                  officer.district,
              ].some((value) =>
                  String(value || "").toLowerCase().includes(normalizedSearch)
              )
          )
        : rows;

    return {
        summary: {
            districtsCovered: new Set(
                rows.map((officer) => officer.districtId || officer.district).filter(Boolean)
            ).size,
            statesCovered: new Set(
                rows.map((officer) => officer.stateId || officer.state).filter(Boolean)
            ).size,
            officersDeployed: rows.length,
        },
        officers: filteredRows.map(({ stateId, districtId, ...officer }) => officer),
    };
};

const allocateProject = async ({
    userId,
    projectIdentifier,
    assignedBy,
    remarks,
}) => {
    if (!userId || !projectIdentifier) {
        throw createError("userId and projectId are required");
    }
    const user = await db.users.findByPk(userId, {
        include: [
            {
                model: db.roles,
                as: "role",
                attributes: ["Id", "name", "label"],
                required: true,
            },
        ],
    });
    if (!user || user.isActive === false) {
        throw createError("CPO/CNO user not found or inactive", 404);
    }
    if (!isOfficerRole(user.role)) {
        throw createError("Projects can only be assigned to CPO/CNO users");
    }
    const project = await findProject(projectIdentifier);
    const existing = await db.cpoCnoProjectAssignments.findOne({
        where: {
            userId,
            projectId: project.Id,
            isActive: true,
        },
    });
    if (existing) {
        throw createError("Project is already assigned to this CPO/CNO", 409);
    }
    try {
        return await db.cpoCnoProjectAssignments.create({
            Id: genrateUUI(),
            userId,
            projectId: project.Id,
            assignedBy,
            status: "ASSIGNED",
            isActive: true,
            assignedAt: new Date(),
            remarks: String(remarks || "").trim() || null,
        });
    } catch (error) {
        if (error.name === "SequelizeUniqueConstraintError") {
            throw createError("Project is already assigned to this CPO/CNO", 409);
        }
        throw error;
    }
};

const assignmentIncludes = [
    {
        model: db.users,
        as: "user",
        attributes: ["Id", "name", "username", "email", "roleId"],
        include: [
            {
                model: db.roles,
                as: "role",
                attributes: ["name", "label"],
            },
        ],
    },
    {
        model: db.users,
        as: "assigner",
        attributes: ["Id", "name", "username"],
        required: false,
    },
    {
        model: db.projects,
        as: "project",
        attributes: [
            "Id",
            "projectUniqueId",
            "projectName",
            "stateName",
            "districtName",
            "blockTownName",
            "status",
        ],
    },
    {
        model: db.cpoCnoInspections,
        as: "inspection",
        attributes: ["Id", "status", "submittedAt"],
        required: false,
    },
];

const listAssignments = async ({ userId, projectId, status } = {}) => {
    const where = {};
    if (userId) where.userId = userId;
    if (projectId) where.projectId = projectId;
    if (status) where.status = String(status).toUpperCase();
    return db.cpoCnoProjectAssignments.findAll({
        where,
        include: assignmentIncludes,
        order: [["assignedAt", "DESC"]],
    });
};

const deallocateProject = async (assignmentId) => {
    const assignment = await db.cpoCnoProjectAssignments.findByPk(assignmentId);
    if (!assignment) {
        throw createError("Project assignment not found", 404);
    }
    await assignment.update({
        isActive: false,
        status: "DEALLOCATED",
    });
    return assignment;
};

const getOwnedAssignment = async (userId, assignmentId) => {
    const user = await requireOfficer(userId);
    const assignment = await db.cpoCnoProjectAssignments.findOne({
        where: {
            Id: assignmentId,
            userId: user.Id,
            isActive: true,
            status: "ASSIGNED",
        },
        include: [
            {
                model: db.projects,
                as: "project",
                required: true,
                where: {
                    isPmjvk: 1,
                    [Op.and]: [
                        db.sequelize.literal(`EXISTS (
                            SELECT 1
                            FROM "projectUnitDetails" AS pud
                            WHERE pud."projectId" = "project"."Id"
                              AND COALESCE(pud."isDeleted", 0) = 0
                              AND COALESCE(pud."droppedUnit", 0) <= 0
                              AND COALESCE(pud."noOfUnitsTobedropped", 0) <= 0
                              AND pud."isNigrani" = 1
                        )`),
                    ],
                },
                attributes: [
                    "Id",
                    "projectUniqueId",
                    "projectName",
                    "stateName",
                    "districtName",
                    "blockTownName",
                    "status",
                    "infrastructureType",
                    "lat",
                    "lng",
                    "year",
                    "yearApproval",
                    "projectStartDate",
                    "projectEndDate",
                    "expectedCompletionDate",
                ],
                include: [
                    {
                        model: db.projectTypes,
                        as: "projectType",
                        attributes: ["name", "label"],
                        required: false,
                    },
                    {
                        model: db.financialYears,
                        as: "approvalFinancialYear",
                        attributes: ["value"],
                        required: false,
                    },
                    {
                        model: db.projectFinancialDetails,
                        as: "financialDetails",
                        attributes: [
                            "totalCostApproved",
                            "totalProjectCost",
                            "totalActExpAsOnDate",
                            "total_billed_amount",
                            "total_central_release",
                            "total_state_release",
                            "asOnDate",
                        ],
                        required: false,
                    },
                ],
            },
        ],
    });
    if (!assignment) {
        throw createError("Active project assignment not found", 404);
    }
    return assignment;
};

const getCpoDashboard = async (userId) => {
    const officer = await requireOfficer(userId);
    const officerWithLocation = await db.users.findByPk(officer.Id, {
        attributes: ["Id", "districtId", "stateId"],
        include: [
            {
                model: db.districts,
                as: "district",
                attributes: ["Id", "name"],
                required: false,
            },
            {
                model: db.states,
                as: "state",
                attributes: ["Id", "name"],
                required: false,
            },
        ],
    });

    const assignments = await db.cpoCnoProjectAssignments.findAll({
        where: {
            userId: officer.Id,
            isActive: true,
            status: "ASSIGNED",
        },
        include: [
            {
                model: db.projects,
                as: "project",
                required: true,
                where: {
                    isPmjvk: 1,
                    [Op.and]: [
                        db.sequelize.literal(`EXISTS (
                            SELECT 1
                            FROM "projectUnitDetails" AS pud
                            WHERE pud."projectId" = "project"."Id"
                              AND COALESCE(pud."isDeleted", 0) = 0
                              AND COALESCE(pud."droppedUnit", 0) <= 0
                              AND COALESCE(pud."noOfUnitsTobedropped", 0) <= 0
                              AND pud."isNigrani" = 1
                        )`),
                    ],
                },
                attributes: [
                    "Id",
                    "projectUniqueId",
                    "projectName",
                    "stateName",
                    "districtName",
                    "blockTownName",
                    "nUnits",
                    "droppedUnitsNumber",
                    "lat",
                    "lng",
                    "address",
                    "status",
                ],
                include: [
                    {
                        model: db.projectUnitDetails,
                        as: "unitDetails",
                        required: false,
                        where: {
                            isNigrani: 1,
                            [Op.and]: [
                                {
                                    [Op.or]: [
                                        { isDeleted: null },
                                        { isDeleted: 0 },
                                    ],
                                },
                            ],
                        },
                        attributes: [
                            "Id",
                            "projectId",
                            "titleOrProjectName",
                            "address",
                            "lat",
                            "lng",
                            "droppedUnit",
                            "noOfUnitsTobedropped",
                            "noOfUnitsCompleted",
                            "noOfUnitsWorkInProgress",
                            "noOfUnitsNotStarted",
                            "noOfUnitsCompletedNotFunctional",
                            "nigraniCurrentStatus",
                            "isGeotagged",
                        ],
                    },
                    {
                        model: db.projectFinancialDetails,
                        as: "financialDetails",
                        required: false,
                        attributes: [
                            "totalProjectCost",
                            "centralSupport",
                            "central_share_bill",
                            "state_share_bill",
                            "total_billed_amount",
                            "totalCentralUcReceived",
                        ],
                    },
                ],
            },
        ],
        order: [["assignedAt", "DESC"]],
    });

    const projectRows = assignments
        .map((assignment) => assignment.project)
        .filter(Boolean);
    const projectIds = projectRows.map((project) => project.Id);

    let unitsApproved = 0;
    let totalProjectCost = 0;
    let centralShare = 0;
    let ucApproved = 0;
    const unitStatus = {
        all: 0,
        completed: 0,
        workInProgress: 0,
        notStarted: 0,
        toBeDropped: 0,
        dropped: 0,
    };
    const districtMap = new Map();
    const projectMap = [];

    for (const project of projectRows) {
        const plain = typeof project.toJSON === "function"
            ? project.toJSON()
            : project;
        const units = Array.isArray(plain.unitDetails)
            ? plain.unitDetails
            : [];
        const financial = plain.financialDetails || {};
        let projectDropped = 0;
        let projectToBeDropped = 0;

        for (const unit of units) {
            const dropped = Math.max(Number(unit.droppedUnit || 0), 0);
            const toBeDropped = Math.max(
                Number(unit.noOfUnitsTobedropped || 0),
                0
            );
            projectDropped += dropped;
            projectToBeDropped += toBeDropped;
            unitStatus.dropped += dropped;
            unitStatus.toBeDropped += toBeDropped;

            const status = String(unit.nigraniCurrentStatus || "")
                .trim()
                .toLowerCase();
            const completed =
                Number(unit.noOfUnitsCompleted || 0) +
                Number(unit.noOfUnitsCompletedNotFunctional || 0);
            const wip = Number(unit.noOfUnitsWorkInProgress || 0);
            const notStarted = Number(unit.noOfUnitsNotStarted || 0);
            if (dropped > 0 || toBeDropped > 0) continue;
            if (completed > 0 || status === "completed") {
                unitStatus.completed += completed > 0 ? completed : 1;
            } else if (wip > 0 || status === "wip") {
                unitStatus.workInProgress += wip > 0 ? wip : 1;
            } else if (notStarted > 0 || ["notstarted", "new"].includes(status)) {
                unitStatus.notStarted += notStarted > 0 ? notStarted : 1;
            }
        }

        const projectUnits = Math.max(
            Number(plain.nUnits || 0),
            units.length
        );
        const effectiveUnits = Math.max(
            0,
            projectUnits - projectDropped - projectToBeDropped
        );
        unitsApproved += effectiveUnits;
        totalProjectCost += Number(financial.totalProjectCost || 0);
        centralShare += Number(financial.centralSupport || 0);
        ucApproved += Number(
            financial.totalCentralUcReceived ||
            financial.central_share_bill ||
            0
        );

        const districtName = plain.districtName || "Unknown";
        districtMap.set(
            districtName,
            (districtMap.get(districtName) || 0) + 1
        );

        const unitWithLocation = units.find(
            (unit) => unit.lat !== null && unit.lat !== undefined &&
                unit.lng !== null && unit.lng !== undefined
        );
        const latitude = plain.lat || unitWithLocation?.lat || null;
        const longitude = plain.lng || unitWithLocation?.lng || null;
        if (latitude !== null && longitude !== null) {
            projectMap.push({
                projectId: plain.Id,
                projectUniqueId: plain.projectUniqueId,
                projectName: plain.projectName,
                stateName: plain.stateName,
                districtName: plain.districtName,
                blockTownName: plain.blockTownName,
                latitude: Number(latitude),
                longitude: Number(longitude),
                status: plain.status,
            });
        }
    }

    unitStatus.all = unitsApproved;
    const summary = await dashboardService.getPmjvkDashboardSummary({
        stateId: officerWithLocation?.stateId,
        districtId: officerWithLocation?.districtId,
        isCPO: true,
        cpoProjectIds: projectIds,
        isNigrani: false,
        excludeToBeDroppedUnits: true,
    });

    return {
        officer: {
            Id: officer.Id,
            name: officer.name,
            state: officerWithLocation?.state?.name || null,
            district: officerWithLocation?.district?.name || null,
        },
        assignedProjectCount: projectIds.length,
        unitsApproved,
        totalProjectCostCr: summary.totalProjectCostCr,
        centralShareCr: summary.centralShareCr,
        ucApproved: summary.totalUcApproved,
        ucStatus: summary.ucStatus,
        unitStatus,
        projectMap,
        stateHeatmap: [
            ...districtMap.entries()
        ].map(([districtName, projectCount]) => ({
            stateName: officerWithLocation?.state?.name || null,
            districtName,
            projectCount,
        })),
        dashboard: summary,
    };
};

const getMyProjectFormStatus = (assignment) => {
    const inspectionStatus = String(
        assignment.inspection?.status || ""
    ).toUpperCase();
    if (inspectionStatus === "SUBMITTED") return "COMPLETED";
    if (inspectionStatus) return "IN_PROGRESS";
    return "NOT_STARTED";
};

const getMyProjectsStatusCounts = (assignments) =>
    assignments.reduce(
        (counts, assignment) => {
            counts.totalCount += 1;
            const formStatus = getMyProjectFormStatus(assignment);
            if (formStatus === "COMPLETED") {
                counts.completedCount += 1;
            } else if (formStatus === "IN_PROGRESS") {
                counts.inProgressCount += 1;
            } else {
                counts.notStartedCount += 1;
            }
            return counts;
        },
        {
            totalCount: 0,
            completedCount: 0,
            inProgressCount: 0,
            notStartedCount: 0,
        }
    );

const getAdminMyProjectsSummary = async (
    assignments,
    { includeOfficerCounts = false } = {}
) => {
    const roleNames = [
        "CPO",
        "CNO",
        "Central Prabhari Officer",
        "Central Nodal Officer",
    ];
    const officers = await db.users.findAll({
        where: { isActive: true },
        attributes: [
            "Id",
            "name",
            "firstName",
            "lastName",
            "email",
            "designation",
            "department",
        ],
        include: [
            {
                model: db.roles,
                as: "role",
                attributes: ["name", "label"],
                required: true,
                where: {
                    [Op.or]: [
                        { name: { [Op.in]: roleNames } },
                        { label: { [Op.in]: roleNames } },
                    ],
                },
            },
        ],
        order: [["name", "ASC"]],
    });

    const assignmentsByOfficer = new Map();
    for (const assignment of assignments) {
        const officerId = assignment.userId || assignment.user?.Id;
        if (!officerId) continue;
        const officerAssignments = assignmentsByOfficer.get(officerId) || [];
        officerAssignments.push(assignment);
        assignmentsByOfficer.set(officerId, officerAssignments);
    }

    const officerCountsById = new Map();
    for (const [officerId, officerAssignments] of assignmentsByOfficer) {
        const statusCounts = getMyProjectsStatusCounts(officerAssignments);
        officerCountsById.set(officerId, {
            assignedProjectCount: new Set(
                officerAssignments.map((assignment) => assignment.projectId)
            ).size,
            completedCount: statusCounts.completedCount,
            inProgressCount: statusCounts.inProgressCount,
            notStartedCount: statusCounts.notStartedCount,
        });
    }

    const activeOfficerCounts = officers.map((officer) => {
        const data =
            typeof officer.toJSON === "function" ? officer.toJSON() : officer;
        return officerCountsById.get(data.Id) || {
            assignedProjectCount: 0,
            completedCount: 0,
            inProgressCount: 0,
            notStartedCount: 0,
        };
    });

    if (includeOfficerCounts) {
        const officersWithEmbeddedCounts = new Set();
        for (const assignment of assignments) {
            const officerId = assignment.userId || assignment.user?.Id;
            const user = assignment.user;
            const counts = officerCountsById.get(officerId);
            if (
                !user ||
                !counts ||
                officersWithEmbeddedCounts.has(officerId)
            ) {
                continue;
            }
            if (typeof user.setDataValue === "function") {
                for (const [key, value] of Object.entries(counts)) {
                    user.setDataValue(key, value);
                }
            } else {
                Object.assign(user, counts);
            }
            officersWithEmbeddedCounts.add(officerId);
        }
    }

    const totalProjectCount = new Set(
        assignments.map((assignment) => assignment.projectId)
    ).size;
    const assignmentStatusCounts = getMyProjectsStatusCounts(assignments);

    return {
        totalCpoCnoUsers: officers.length,
        totalAssignedProjects: totalProjectCount,
        totalActiveAssignments: assignments.length,
        officersWithAssignments: activeOfficerCounts.filter(
            (officer) => officer.assignedProjectCount > 0
        ).length,
        officersWithoutAssignments: activeOfficerCounts.filter(
            (officer) => officer.assignedProjectCount === 0
        ).length,
        completedCount: assignmentStatusCounts.completedCount,
        inProgressCount: assignmentStatusCounts.inProgressCount,
        notStartedCount: assignmentStatusCounts.notStartedCount,
    };
};

const getMyProjects = async (userId, queryFilters = {}) => {
    const authenticatedOfficer = await requireMyProjectsAccess(userId);
    const isOfficer = isOfficerRole(authenticatedOfficer.role);
    const isCpo = isCpoRole(authenticatedOfficer.role);
    const officer = await db.users.findByPk(userId, {
        attributes: [
            "Id",
            "name",
            "email",
            "designation",
            "districtId",
            "stateId",
        ],
        include: [
            {
                model: db.districts,
                as: "district",
                attributes: ["Id", "name"],
                required: false,
            },
            {
                model: db.states,
                as: "state",
                attributes: ["Id", "name"],
                required: false,
            },
        ],
    });

    if (
        isOfficer &&
        !isCpoRole(authenticatedOfficer.role) &&
        officer?.districtId
    ) {
        const districtProjectWhere = {
            isPmjvk: 1,
            districtId: officer.districtId,
            [Op.and]: [
                db.sequelize.literal(`EXISTS (
                    SELECT 1
                    FROM "projectUnitDetails" AS pud
                    WHERE pud."projectId" = "projects"."Id"
                      AND COALESCE(pud."isDeleted", 0) = 0
                      AND COALESCE(pud."droppedUnit", 0) <= 0
                      AND COALESCE(pud."noOfUnitsTobedropped", 0) <= 0
                      AND pud."isNigrani" = 1
                )`),
            ],
        };
        if (officer.stateId) {
            districtProjectWhere.stateId = officer.stateId;
        }
        const districtProjects = await db.projects.findAll({
            where: districtProjectWhere,
            attributes: ["Id"],
        });

        for (const project of districtProjects) {
            const existing = await db.cpoCnoProjectAssignments.findOne({
                where: {
                    userId,
                    projectId: project.Id,
                    isActive: true,
                    status: "ASSIGNED",
                },
            });
            if (existing) continue;
            try {
                await db.cpoCnoProjectAssignments.create({
                    Id: genrateUUI(),
                    userId,
                    projectId: project.Id,
                    assignedBy: null,
                    status: "ASSIGNED",
                    isActive: true,
                    assignedAt: new Date(),
                    remarks: "Automatically assigned from CPO district",
                });
            } catch (error) {
                if (error.name !== "SequelizeUniqueConstraintError") {
                    throw error;
                }
            }
        }
    }

    const assignmentWhere = {
        isActive: true,
        status: "ASSIGNED",
    };
    if (isOfficer) {
        assignmentWhere.userId = authenticatedOfficer.Id;
    }
    const cpoProjectIds = isCpo
        ? await getCpoAssignedProjectIdsForUser(authenticatedOfficer.Id)
        : null;
    const projectScopeWhere = isCpo
        ?         await buildPmjvkOrmFilters(
              addLegacyYearFilter(
                  {
                      ...queryFilters,
                      isCPO: false,
                      excludeCgoProjects: true,
                      excludeToBeDroppedUnits: true,
                  },
                  parseIsMsdp(queryFilters.isMsdp)
              ),
              '"project"'
          )
        : {};
    const existingProjectAnd = projectScopeWhere[Op.and];
    const projectWhere = {
        ...projectScopeWhere,
        isPmjvk: 1,
        ...(isCpo ? { Id: { [Op.in]: cpoProjectIds } } : {}),
        [Op.and]: [
            ...(Array.isArray(existingProjectAnd)
                ? existingProjectAnd
                : existingProjectAnd
                  ? [existingProjectAnd]
                  : []),
            db.sequelize.literal(`EXISTS (
                    SELECT 1
                    FROM "projectUnitDetails" AS pud
                    WHERE pud."projectId" = "project"."Id"
                      AND COALESCE(pud."isDeleted", 0) = 0
                      AND COALESCE(pud."droppedUnit", 0) <= 0
                      AND COALESCE(pud."noOfUnitsTobedropped", 0) <= 0
                      AND pud."isNigrani" = 1
                )`),
        ],
    };
    const assignmentIncludes = [
        {
            model: db.projects,
            as: "project",
            required: true,
            where: projectWhere,
            ...(isCpo
                ? { include: [getApprovedRefStatusInclude()] }
                : {}),
            attributes: [
                "Id",
                "projectUniqueId",
                "projectName",
                "stateName",
                "districtName",
                "blockTownName",
                "status",
                "lat",
                "lng",
                "address",
            ],
        },
        {
            model: db.cpoCnoInspections,
            as: "inspection",
            attributes: ["Id", "status", "submittedAt"],
            required: false,
        },
    ];
    if (!isOfficer) {
        assignmentIncludes.unshift({
            model: db.users,
            as: "user",
            attributes: ["Id", "name", "email", "designation"],
            required: true,
            include: [
                {
                    model: db.roles,
                    as: "role",
                    attributes: ["name", "label"],
                    where: {
                        [Op.or]: [
                            {
                                name: {
                                    [Op.in]: [
                                        "CPO",
                                        "Central Prabhari Officer",
                                        "CNO",
                                        "Central Nodal Officer",
                                    ],
                                },
                            },
                            {
                                label: {
                                    [Op.in]: [
                                        "CPO",
                                        "Central Prabhari Officer",
                                        "CNO",
                                        "Central Nodal Officer",
                                    ],
                                },
                            },
                        ],
                    },
                    required: true,
                },
            ],
        });
    }
    const assignments = await db.cpoCnoProjectAssignments.findAll({
        where: assignmentWhere,
        include: assignmentIncludes,
        order: [["assignedAt", "DESC"]],
    });
    const projectIds = [
        ...new Set(assignments.map((assignment) => assignment.projectId)),
    ];
    const projectUnits = await db.projectUnitDetails.findAll({
        where: { projectId: { [Op.in]: projectIds } },
        attributes: ["Id", "projectId"],
        raw: true,
    });
    const unitProjectIds = new Map(
        projectUnits.map((unit) => [unit.Id, unit.projectId])
    );
    const unitIds = [...unitProjectIds.keys()];
    const mediaOwnerIds = [...new Set([...projectIds, ...unitIds])];
    const media = mediaOwnerIds.length
        ? await db.attachments.findAll({
              where: {
                  entityId: { [Op.in]: mediaOwnerIds },
                  [Op.or]: [
                      {
                          entityType: {
                              [Op.in]: [
                                  "PROJECT_UNIT_IMAGE",
                                  "PROJECT_UNIT_VIDEO",
                              ],
                          },
                      },
                      {
                          entityType: "PROJECT_UNIT",
                          attachmentType: {
                              [Op.in]: ["PHOTO1", "PHOTO2", "image", "video"],
                          },
                      },
                      {
                          entityType: "PROJECT",
                          attachmentType: {
                              [Op.in]: ["PHOTO1", "PHOTO2", "image", "video"],
                          },
                      },
                  ],
              },
              attributes: [
                  "Id",
                  "entityId",
                  "entityType",
                  "attachmentType",
                  "path",
                  "lat",
                  "lng",
                  "createdAt",
              ],
              order: [["createdAt", "DESC"]],
              raw: true,
          })
        : [];
    const mediaByProject = new Map();
    for (const attachment of media) {
        const projectId =
            unitProjectIds.get(attachment.entityId) ||
            (projectIds.includes(attachment.entityId)
                ? attachment.entityId
                : null);
        if (!projectId) continue;

        const attachmentType = String(
            attachment.attachmentType || ""
        ).toLowerCase();
        const isVideo =
            attachment.entityType === "PROJECT_UNIT_VIDEO" ||
            attachmentType === "video";
        const isImage =
            attachment.entityType === "PROJECT_UNIT_IMAGE" ||
            ["photo1", "photo2", "image"].includes(attachmentType);
        if (!isVideo && !isImage) continue;

        if (!mediaByProject.has(projectId)) {
            mediaByProject.set(projectId, { images: [], videos: [] });
        }
        const mediaGroup = mediaByProject.get(projectId);
        const { entityId, ...mediaItem } = attachment;
        mediaGroup[isVideo ? "videos" : "images"].push({
            ...mediaItem,
            unitId: unitProjectIds.has(entityId) ? entityId : null,
        });
    }

    for (const assignment of assignments) {
        if (!assignment.project) continue;
        const formStatus = getMyProjectFormStatus(assignment);
        const projectMedia = mediaByProject.get(assignment.projectId) || {
            images: [],
            videos: [],
        };
        assignment.setDataValue("formStatus", formStatus);
        assignment.project.setDataValue("formStatus", formStatus);
        assignment.project.setDataValue(
            "block",
            assignment.project.blockTownName
        );
        assignment.project.setDataValue(
            "district",
            assignment.project.districtName
        );
        assignment.project.setDataValue("state", assignment.project.stateName);
        assignment.project.setDataValue("images", projectMedia.images);
        assignment.project.setDataValue("videos", projectMedia.videos);
    }
    const adminSummary = isOfficer
        ? null
        : await getAdminMyProjectsSummary(assignments, {
              includeOfficerCounts: hasMyProjectsUserCountAccess(
                  authenticatedOfficer.role
              ),
          });
    return {
        projects: assignments,
        userDetails: {
            userId: officer.Id,
            name: officer.name,
            email: officer.email,
            designation: officer.designation,
            state: officer.state?.name || null,
            district: officer.district?.name || null,
        },
        ...getMyProjectsStatusCounts(assignments),
        ...(adminSummary || {}),
    };
};

const normalizeLegacyAnswers = (answers = {}, questionnaireVersion = 1) => {
    const normalized = { ...answers };
    if (Number(questionnaireVersion || 1) >= 2) {
        return normalized;
    }

    const completionStatus = String(normalized.construction_completed || "")
        .trim()
        .toUpperCase();
    if (completionStatus === "YES") {
        normalized.construction_completed = "Physically completed";
    } else if (completionStatus === "NO") {
        normalized.construction_completed =
            String(normalized.work_in_progress || "").toUpperCase() === "YES"
                ? "Ongoing"
                : "Not started";
    }
    const qualityRatings = {
        Satisfactory:
            "Satisfactory - Meets approved specifications; no material defect",
        Marginal:
            "Marginal - Minor rectifiable defects; no immediate safety risk",
        Unsatisfactory:
            "Unsatisfactory - Major non-compliance or safety concern",
    };

    for (const questionKey of [
        "quality_civil_work",
        "quality_finishes_fixtures",
        "quality_basic_utilities_accessibility",
    ]) {
        normalized[questionKey] =
            qualityRatings[normalized[questionKey]] ||
            normalized[questionKey];
    }
    const workmanshipRatings = {
        "1 - Excellent": "1 - Excellent: no visible defects",
        "2 - Good": "2 - Good: minor rectifiable defects",
        "3 - Average": "3 - Average: visible defects requiring improvement",
    };
    normalized.workmanship_rating =
        workmanshipRatings[normalized.workmanship_rating] ||
        normalized.workmanship_rating;
    return normalized;
};

const upgradeDraftQuestionnaireVersion = async (inspection) => {
    const questionnaireVersion = Number(
        inspection.questionnaireSnapshot?.version || 1
    );
    if (
        [5, 6, 7, 8].includes(questionnaireVersion) &&
        inspection.status === "DRAFT"
    ) {
        const answers = { ...(inspection.answers || {}) };
        if (questionnaireVersion === 5) {
            const constructionStatus = String(
                answers.construction_completed || ""
            )
                .trim()
                .toUpperCase();
            if (["YES", "NO"].includes(constructionStatus)) {
                answers.construction_completed = constructionStatus;
            } else if (
                ["PHYSICALLY COMPLETED", "OPERATIONAL"].includes(
                    constructionStatus
                )
            ) {
                answers.construction_completed = "YES";
            } else if (
                ["NOT STARTED", "ONGOING", "ABANDONED"].includes(
                    constructionStatus
                )
            ) {
                answers.construction_completed = "NO";
            }
        }
        const qualityRatings = new Map([
            ["SATISFACTORY - MEETS APPROVED SPECIFICATIONS; NO MATERIAL DEFECT", "Satisfactory"],
            ["MARGINAL - MINOR RECTIFIABLE DEFECTS; NO IMMEDIATE SAFETY RISK", "Marginal"],
            ["UNSATISFACTORY - MAJOR NON-COMPLIANCE OR SAFETY CONCERN", "Unsatisfactory"],
        ]);
        for (const questionKey of [
            "quality_civil_work",
            "quality_finishes_fixtures",
            "quality_basic_utilities_accessibility",
        ]) {
            const rating = String(answers[questionKey] || "").trim().toUpperCase();
            if (qualityRatings.has(rating)) {
                answers[questionKey] = qualityRatings.get(rating);
            }
        }
        const workmanshipRatings = new Map([
            ["1 - EXCELLENT: NO VISIBLE DEFECTS", "Excellent"],
            ["2 - GOOD: MINOR RECTIFIABLE DEFECTS", "Good"],
            ["3 - AVERAGE: VISIBLE DEFECTS REQUIRING IMPROVEMENT", "Average"],
        ]);
        const workmanshipRating = String(
            answers.workmanship_rating || ""
        )
            .trim()
            .toUpperCase();
        if (workmanshipRatings.has(workmanshipRating)) {
            answers.workmanship_rating =
                workmanshipRatings.get(workmanshipRating);
        }
        for (const questionKey of RETIRED_QUESTION_KEYS) {
            delete answers[questionKey];
        }
        await inspection.update({
            answers,
            questionnaireSnapshot: {
                ...inspection.questionnaireSnapshot,
                version: CURRENT_QUESTIONNAIRE_VERSION,
            },
        });
        return CURRENT_QUESTIONNAIRE_VERSION;
    }
    return questionnaireVersion;
};

const numericValueOrNull = (value) => {
    if (value === null || value === undefined || value === "") {
        return null;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
};

const matchesPrefilledAnswer = (question, answer, expected) => {
    if (isEmptyAnswer(answer) && isEmptyAnswer(expected)) {
        return true;
    }
    if (isEmptyAnswer(expected)) {
        return false;
    }
    if (question.inputType === "NUMBER") {
        return Number.isFinite(Number(answer)) && Number(answer) === Number(expected);
    }
    return String(answer) === String(expected);
};

const distanceBetweenCoordinates = (first, second) => {
    if (
        first.latitude === null ||
        first.longitude === null ||
        second.latitude === null ||
        second.longitude === null
    ) {
        return null;
    }
    const radians = (degrees) => (degrees * Math.PI) / 180;
    const latitudeDelta = radians(second.latitude - first.latitude);
    const longitudeDelta = radians(second.longitude - first.longitude);
    const haversine =
        Math.sin(latitudeDelta / 2) ** 2 +
        Math.cos(radians(first.latitude)) *
            Math.cos(radians(second.latitude)) *
            Math.sin(longitudeDelta / 2) ** 2;
    const boundedHaversine = Math.min(1, Math.max(0, haversine));
    return Math.round(
        6371000 *
            2 *
            Math.atan2(
                Math.sqrt(boundedHaversine),
                Math.sqrt(1 - boundedHaversine)
            )
    );
};

const buildQuestionnaireContext = async (project, officer) => {
    const financial = project?.financialDetails || {};
    const centralRelease = numericValueOrNull(financial.total_central_release);
    const stateRelease = numericValueOrNull(financial.total_state_release);
    const rupeesToLakhs = (amount) =>
        amount === null ? null : Math.round((amount / 100000) * 100) / 100;
    const totalReleased =
        centralRelease === null && stateRelease === null
            ? null
            : (centralRelease || 0) + (stateRelease || 0);
    const reportedExpenditure =
        numericValueOrNull(financial.totalActExpAsOnDate) ??
        numericValueOrNull(financial.total_billed_amount);
    const reportedExpenditureInLakhs = rupeesToLakhs(reportedExpenditure);
    // Voucher-approved cost is in rupees; project cost and releases are already
    // in lakhs.
    const totalCostApproved = numericValueOrNull(financial.totalCostApproved);
    const approvedCost =
        totalCostApproved === null
            ? numericValueOrNull(financial.totalProjectCost)
            : rupeesToLakhs(totalCostApproved);
    const year =
        project?.approvalFinancialYear?.value || project?.year || null;
    const location = [
        project?.stateName,
        project?.districtName,
        project?.blockTownName,
    ]
        .filter(Boolean)
        .join(", ");
    const projectCategory =
        project?.projectType?.label ||
        project?.projectType?.name ||
        project?.infrastructureType ||
        null;

    const prefilledAnswers = {
        asset_id: project?.projectUniqueId || project?.Id || "",
        asset_name_type: project?.projectName || "",
        state_ut_district_block_town: location,
        sanctioned_cost: approvedCost,
        total_funds_released_to_agency: totalReleased,
        reported_expenditure: reportedExpenditureInLakhs,
        unspent_balance:
            totalReleased === null || reportedExpenditureInLakhs === null
                ? null
                : Math.max(0, totalReleased - reportedExpenditureInLakhs),
        financial_data_as_of: financial.asOnDate || null,
        sanctioned_start_date: project?.projectStartDate || null,
        stipulated_completion_date:
            project?.expectedCompletionDate || project?.projectEndDate || null,
        inspecting_officer_type: isCpoRole(officer?.role)
            ? "CPO - Central Prabhari Officer"
            : "CNO - Central Nodal Officer",
        inspecting_officer_name: officer?.name || null,
        inspecting_officer_designation: officer?.designation || null,
    };

    return {
        prefilledAnswers,
        context: {
            project: {
                id: project?.Id || null,
                projectId: project?.projectUniqueId || project?.Id || null,
                name: project?.projectName || null,
                category: projectCategory,
                location,
                sanctionedYear: year,
                sanctionedStartDate: project?.projectStartDate || null,
                sanctionedCompletionDate:
                    project?.expectedCompletionDate ||
                    project?.projectEndDate ||
                    null,
                approvedCost,
                coordinates: {
                    latitude: numericValueOrNull(project?.lat),
                    longitude: numericValueOrNull(project?.lng),
                },
            },
            financialSummary: {
                totalReleased,
                reportedExpenditure: reportedExpenditureInLakhs,
                unspentBalance: prefilledAnswers.unspent_balance,
                asOfDate: financial.asOnDate || null,
                source: "projectFinancialDetails",
                discrepancy:
                    totalReleased !== null &&
                    reportedExpenditureInLakhs !== null &&
                    reportedExpenditureInLakhs > totalReleased,
            },
            locationVerification: {
                toleranceMeters: null,
                status: "REVIEW_REQUIRED",
                note: "Compare the captured visit coordinates with the project location; no distance tolerance is configured.",
            },
        },
    };
};

const getExistingProjectReferencePhotos = async (projectId) => {
    const units = await db.projectUnitDetails.findAll({
        where: { projectId },
        attributes: ["Id"],
        raw: true,
    });
    const entityIds = [...new Set([projectId, ...units.map((unit) => unit.Id)])];
    const attachments = await db.attachments.findAll({
        where: {
            entityId: { [Op.in]: entityIds },
            [Op.or]: [
                { entityType: "PROJECT_UNIT_IMAGE" },
                {
                    entityType: { [Op.in]: ["PROJECT_UNIT", "PROJECT"] },
                    attachmentType: { [Op.in]: ["PHOTO1", "PHOTO2", "image"] },
                },
            ],
        },
        attributes: [
            "Id",
            "entityId",
            "entityType",
            "attachmentType",
            "path",
            "lat",
            "lng",
            "createdAt",
        ],
        order: [["createdAt", "DESC"]],
        raw: true,
    });
    return attachments
        .filter((attachment) => attachment.path)
        .map((attachment) => ({
            Id: attachment.Id,
            filePath: attachment.path,
            mediaType: "PHOTO",
            source: "PROJECT_RECORD",
            entityType: attachment.entityType,
            attachmentType: attachment.attachmentType,
            latitude: attachment.lat,
            longitude: attachment.lng,
            createdAt: attachment.createdAt,
        }));
};

const getAssignmentQuestionnaire = async (
    userId,
    assignmentId,
    { current = 1 } = {}
) => {
    const assignment = await getOwnedAssignment(userId, assignmentId);
    const officer = await requireOfficer(userId, { includeDetails: true });
    const [questionnaire, contextResult] = await Promise.all([
        getFixedQuestionSet({ current }),
        buildQuestionnaireContext(assignment.project, officer),
    ]);
    const draft = await createInspection(userId, assignmentId);
    const inspection = await db.cpoCnoInspections.findOne({
        where: { Id: draft.Id },
        include: [
            {
                model: db.cpoCnoInspectionPhotos,
                as: "photos",
                required: false,
            },
        ],
    });
    const questionnaireVersion = inspection
        ? await upgradeDraftQuestionnaireVersion(inspection)
        : CURRENT_QUESTIONNAIRE_VERSION;
    questionnaire.questions = questionnaire.questions.filter(
        (question) =>
            Number(question.introducedInVersion || 1) <=
            Number(questionnaireVersion)
    );
    questionnaire.questions = getQuestionsForVersion(
        questionnaire.questions,
        questionnaireVersion
    );
    const referencePhotoQuestions = new Set([
        "quality_basic_utilities_photo",
        "display_board_photo",
    ]);
    const geoPhotoQuestions = new Set([
        "photo_front_board",
        "photo_interior",
        "photo_utility_block",
        "photo_interaction",
    ]);
    const needsReferencePhotos = questionnaire.questions.some((question) =>
        referencePhotoQuestions.has(question.questionKey)
    );
    const referencePhotos = needsReferencePhotos
        ? await getExistingProjectReferencePhotos(assignment.projectId)
        : [];
    const answers = normalizeLegacyAnswers(
        inspection?.answers || {},
        questionnaireVersion
    );
    const displayAnswers = {
        ...answers,
        ...contextResult.prefilledAnswers,
    };
    for (const questionKey of RETIRED_QUESTION_KEYS) {
        delete displayAnswers[questionKey];
    }
    const expectedCoordinates =
        contextResult.context.project.coordinates;
    const visitCoordinates = {
        latitude: numericValueOrNull(displayAnswers.inspection_latitude),
        longitude: numericValueOrNull(displayAnswers.inspection_longitude),
    };
    const distanceFromProjectMeters = distanceBetweenCoordinates(
        visitCoordinates,
        expectedCoordinates
    );
    contextResult.context.locationVerification = {
        ...contextResult.context.locationVerification,
        expectedCoordinates,
        visitCoordinates,
        distanceFromProjectMeters,
        status:
            distanceFromProjectMeters === null ? "PENDING" : "REVIEW_REQUIRED",
    };
    contextResult.context.photoEvidenceReview = (inspection?.photos || []).map(
        (photo) => {
            const row = typeof photo.toJSON === "function" ? photo.toJSON() : photo;
            const capturedAt = row.capturedAt
                ? new Date(row.capturedAt).toISOString()
                : null;
            const photoCoordinates = {
                latitude: numericValueOrNull(row.latitude),
                longitude: numericValueOrNull(row.longitude),
            };
            const distanceFromVisitMeters = distanceBetweenCoordinates(
                photoCoordinates,
                visitCoordinates
            );
            const visitDate = displayAnswers.visit_date || null;
            const photoDate = capturedAt ? capturedAt.slice(0, 10) : null;
            return {
                questionKey: row.questionKey,
                capturedAt,
                visitDate,
                distanceFromVisitMeters,
                distanceFromProjectMeters: distanceBetweenCoordinates(
                    photoCoordinates,
                    expectedCoordinates
                ),
                dateMismatch:
                    Boolean(visitDate && photoDate) && visitDate !== photoDate,
                locationReviewRequired: true,
            };
        }
    );
    if (inspection) {
        inspection.setDataValue("answers", displayAnswers);
    }
    const legacyQuestionKeysByPhotoType = {
        FRONT_BOARD: "photo_front_board",
        INTERIOR: "photo_interior",
        UTILITY_BLOCK: "photo_utility_block",
        INTERACTION: "photo_interaction",
    };
    const inspectionMedia = (inspection?.photos || []).map((photo) => {
        const row = typeof photo.toJSON === "function" ? photo.toJSON() : photo;
        const questionKey =
            row.questionKey || legacyQuestionKeysByPhotoType[row.photoType];
        return questionKey ? { ...row, questionKey } : row;
    });
    const savedMediaQuestionKeys = new Set(
        inspectionMedia
            .filter((media) => media.filePath)
            .map((media) => media.questionKey)
    );
    return {
        ...questionnaire,
        questionnaireVersion: Number(questionnaireVersion),
        inspectionId: inspection?.Id || null,
        questions: attachQuestionAnswers(
            questionnaire.questions.map((question) =>
                referencePhotoQuestions.has(question.questionKey)
                    ? {
                          ...question,
                          referencePhotoLabel:
                              "Photo from existing records (when available)",
                          emptyStateText: referencePhotos.length
                              ? null
                              : "No photograph available in this offline file",
                          referencePhotos,
                      }
                    : geoPhotoQuestions.has(question.questionKey)
                      ? {
                            ...question,
                            readOnlySource: "NIGRANI_APP",
                            referencePhotoLabel:
                                "Nigrani mobile app photos (view-only)",
                            emptyStateText: savedMediaQuestionKeys.has(
                                question.questionKey
                            )
                                ? null
                                : "No photograph available in this offline file",
                            referencePhotos: [],
                        }
                    : question
            ),
            displayAnswers,
            inspectionMedia
        ),
        inspection,
        inspectionContext: contextResult.context,
        requiredPhotoTypes: [],
    };
};

const createInspection = async (userId, assignmentId) => {
    const officer = await requireOfficer(userId, { includeDetails: true });
    const assignment = await getOwnedAssignment(userId, assignmentId);
    let inspection = await db.cpoCnoInspections.findOne({
        where: { assignmentId: assignment.Id },
    });
    if (inspection) {
        return inspection;
    }
    const contextResult = await buildQuestionnaireContext(
        assignment.project,
        officer
    );
    try {
        inspection = await db.cpoCnoInspections.create({
            Id: genrateUUI(),
            assignmentId: assignment.Id,
            userId,
            projectId: assignment.projectId,
            answers: contextResult.prefilledAnswers,
            questionnaireSnapshot: {
                version: CURRENT_QUESTIONNAIRE_VERSION,
            },
            status: "DRAFT",
        });
        return inspection;
    } catch (error) {
        if (error.name === "SequelizeUniqueConstraintError") {
            return db.cpoCnoInspections.findOne({
                where: { assignmentId: assignment.Id },
            });
        }
        throw error;
    }
};

const getOwnedInspection = async (
    userId,
    inspectionId,
    { requireDraft = true } = {}
) => {
    const user = await requireOfficer(userId);
    const inspection = await db.cpoCnoInspections.findOne({
        where: { Id: inspectionId, userId: user.Id },
        include: [
            {
                model: db.cpoCnoProjectAssignments,
                as: "assignment",
                required: true,
                where: { isActive: true, status: "ASSIGNED" },
            },
            {
                model: db.cpoCnoInspectionPhotos,
                as: "photos",
                required: false,
            },
        ],
    });
    if (!inspection) {
        throw createError("Inspection not found for this CPO/CNO", 404);
    }
    if (requireDraft && inspection.status !== "DRAFT") {
        throw createError("Submitted inspections cannot be changed", 409);
    }
    return inspection;
};

const getUserInspection = (userId, inspectionId) =>
    getOwnedInspection(userId, inspectionId, { requireDraft: false });

const saveAnswers = async (userId, inspectionId, newAnswers) => {
    if (
        !newAnswers ||
        typeof newAnswers !== "object" ||
        Array.isArray(newAnswers)
    ) {
        throw createError("answers must be an object keyed by questionKey");
    }
    const inspection = await getOwnedInspection(userId, inspectionId);
    const storedAnswers = inspection.answers || {};
    const questionnaireVersion =
        await upgradeDraftQuestionnaireVersion(inspection);
    const isLegacyQuestionnaire = Number(questionnaireVersion) < 2;
    const assignment = await getOwnedAssignment(
        userId,
        inspection.assignmentId
    );
    const officer = await requireOfficer(userId, { includeDetails: true });
    const contextResult = await buildQuestionnaireContext(
        assignment.project,
        officer
    );
    const normalizedCandidate = normalizeLegacyAnswers(
        { ...storedAnswers, ...newAnswers },
        questionnaireVersion
    );
    const answerUpdates = { ...newAnswers };
    if (isLegacyQuestionnaire) {
        for (const questionKey of Object.keys(newAnswers)) {
            if (normalizedCandidate[questionKey] !== newAnswers[questionKey]) {
                answerUpdates[questionKey] = normalizedCandidate[questionKey];
            }
        }
    }
    const questions = getFixedQuestions();
    const questionsByKey = new Map(
        questions.map((question) => [question.questionKey, question])
    );
    for (const [questionKey, answer] of Object.entries(answerUpdates)) {
        const question = questionsByKey.get(questionKey);
        if (!question) {
            if (RETIRED_QUESTION_KEYS.has(questionKey)) {
                delete answerUpdates[questionKey];
                continue;
            }
            throw createError(`Unknown or inactive questionKey: ${questionKey}`);
        }
        if (
            Number(question.introducedInVersion || 1) > questionnaireVersion &&
            !(
                Number(questionnaireVersion) >= 3 &&
                VERSION_4_CONDITIONAL_QUESTION_KEYS.has(questionKey)
            )
        ) {
            delete answerUpdates[questionKey];
            continue;
        }
        if (DISABLED_QUESTION_KEYS.has(questionKey)) {
            const expected = contextResult.prefilledAnswers[questionKey];
            if (!matchesPrefilledAnswer(question, answer, expected)) {
                if (!isLegacyQuestionnaire) {
                    throw createError(
                        `${question.questionText}: This answer is populated automatically and cannot be changed`
                    );
                }
            }
            delete answerUpdates[questionKey];
            continue;
        }
        if (MEDIA_INPUT_TYPES.has(question.inputType)) {
            if (isEmptyAnswer(answer)) {
                continue;
            }
            throw createError(
                `${question.questionText}: Upload the file using the media_${questionKey} field`
            );
        }
        const validationError = validateAnswer(question, answer);
        if (validationError) {
            throw createError(`${question.questionText}: ${validationError}`);
        }
        if (
            questionnaireVersion >= CURRENT_QUESTIONNAIRE_VERSION &&
            questionKey === "community_feedback_video_count" &&
            Number(answer) > 5
        ) {
            throw createError(
                `${question.questionText}: The number cannot exceed 5`
            );
        }
    }

    const answers = normalizeLegacyAnswers(
        {
            ...storedAnswers,
            ...contextResult.prefilledAnswers,
            ...answerUpdates,
        },
        questionnaireVersion
    );
    for (const questionKey of RETIRED_QUESTION_KEYS) {
        delete answers[questionKey];
    }
    await inspection.update({ answers });
    return inspection;
};

const normalizeMediaMetadata = (metadata, questionKey, index, inputType) => {
    const raw = metadata[questionKey];
    const value = Array.isArray(raw) ? raw[index] : raw;
    if (value === undefined || value === null) {
        if (inputType === "PHOTO") {
            throw createError(
                `mediaMetadata for ${questionKey} must include latitude, longitude, and capturedAt`
            );
        }
        return {};
    }
    if (typeof value !== "object" || Array.isArray(value)) {
        throw createError(`mediaMetadata for ${questionKey} must be an object`);
    }

    const latitudeValue = value.latitude;
    const longitudeValue = value.longitude;
    const hasLatitude =
        latitudeValue !== undefined &&
        latitudeValue !== null &&
        String(latitudeValue).trim() !== "";
    const hasLongitude =
        longitudeValue !== undefined &&
        longitudeValue !== null &&
        String(longitudeValue).trim() !== "";
    if (hasLatitude !== hasLongitude) {
        throw createError(
            `mediaMetadata for ${questionKey} must include both latitude and longitude`
        );
    }
    if (inputType === "PHOTO" && (!hasLatitude || !value.capturedAt)) {
        throw createError(
            `mediaMetadata for ${questionKey} must include latitude, longitude, and capturedAt`
        );
    }

    let latitude = null;
    let longitude = null;
    if (hasLatitude) {
        latitude = Number(latitudeValue);
        longitude = Number(longitudeValue);
        if (
            !Number.isFinite(latitude) ||
            latitude < -90 ||
            latitude > 90 ||
            !Number.isFinite(longitude) ||
            longitude < -180 ||
            longitude > 180
        ) {
            throw createError(
                `mediaMetadata for ${questionKey} has invalid coordinates`
            );
        }
    }
    let capturedAt = null;
    if (value.capturedAt) {
        capturedAt = new Date(value.capturedAt);
        if (Number.isNaN(capturedAt.getTime())) {
            throw createError(
                `mediaMetadata for ${questionKey} has an invalid capturedAt`
            );
        }
    }
    return { latitude, longitude, capturedAt };
};

const saveDraft = async (
    userId,
    assignmentId,
    { answers, mediaFiles = [], mediaMetadata = {}, removeMedia = [] } = {}
) => {
    let inspection = await createInspection(userId, assignmentId);
    inspection = await getOwnedInspection(userId, inspection.Id);
    if (answers !== undefined) {
        if (
            !answers ||
            typeof answers !== "object" ||
            Array.isArray(answers)
        ) {
            throw createError("answers must be an object keyed by questionKey");
        }
        inspection = await saveAnswers(userId, inspection.Id, answers);
    }
    if (!Array.isArray(mediaFiles)) {
        throw createError("mediaFiles must be a list of uploaded files");
    }
    if (
        !mediaMetadata ||
        typeof mediaMetadata !== "object" ||
        Array.isArray(mediaMetadata)
    ) {
        throw createError("mediaMetadata must be an object keyed by questionKey");
    }
    if (
        !Array.isArray(removeMedia) ||
        removeMedia.some(
            (questionKey) =>
                typeof questionKey !== "string" ||
                !/^[a-z][a-z0-9_]{0,99}$/.test(questionKey)
        )
    ) {
        throw createError("removeMedia must be an array of media question keys");
    }

    const uploadedByQuestion = new Map();
    for (const file of mediaFiles) {
        const files = uploadedByQuestion.get(file.questionKey) || [];
        files.push(file);
        uploadedByQuestion.set(file.questionKey, files);
    }
    const uploadedQuestionKeys = [...uploadedByQuestion.keys()];
    const removeQuestionKeys = [...new Set(removeMedia)];
    if (removeQuestionKeys.some((key) => uploadedByQuestion.has(key))) {
        throw createError(
            "A media question cannot be uploaded and removed in the same draft request"
        );
    }
    const questionKeys = [
        ...new Set([...uploadedQuestionKeys, ...removeQuestionKeys]),
    ];
    if (questionKeys.length === 0) {
        return { inspection, replacedFilePaths: [] };
    }

    const questionnaireVersion =
        await upgradeDraftQuestionnaireVersion(inspection);
    const questions = getQuestionsForVersion(
        getFixedQuestions(),
        questionnaireVersion
    ).filter((question) => questionKeys.includes(question.questionKey));
    const questionsByKey = new Map(
        questions.map((question) => [question.questionKey, question])
    );
    const answersToCheck = inspection.answers || {};
    const rows = [];

    for (const [questionKey, files] of uploadedByQuestion) {
        const question = questionsByKey.get(questionKey);
        if (
            !question ||
            !question.isActive ||
            !MEDIA_INPUT_TYPES.has(question.inputType)
        ) {
            throw createError(
                `Question ${questionKey} is not an active media question`
            );
        }
        if (DISABLED_QUESTION_KEYS.has(questionKey)) {
            throw createError(
                `Question ${questionKey} is read-only and cannot accept uploaded media`
            );
        }
        if (
            Number.isInteger(question.maxFiles) &&
            files.length > question.maxFiles
        ) {
            throw createError(
                `${question.questionText}: Upload no more than ${question.maxFiles} files`
            );
        }
        if (!isQuestionVisible(question, answersToCheck)) {
            throw createError(
                `${question.questionText}: This question is not visible for the saved answers`
            );
        }
        files.forEach((file, index) => {
            const detectedType = String(file.mimetype || "").startsWith("image/")
                ? "PHOTO"
                : String(file.mimetype || "").startsWith("video/")
                    ? "VIDEO"
                    : file.mimetype === "application/pdf"
                      ? "PDF"
                    : null;
            if (detectedType !== question.inputType) {
                throw createError(
                    `${question.questionText}: Uploaded file type does not match the question`
                );
            }
            if (!file.path || !file.filePath) {
                throw createError(`${question.questionText}: Uploaded file is missing`);
            }
            const metadata = normalizeMediaMetadata(
                mediaMetadata,
                questionKey,
                index,
                question.inputType
            );
            rows.push({
                Id: genrateUUI(),
                inspectionId: inspection.Id,
                photoType: PHOTO_QUESTION_TYPES[questionKey] || "OTHER",
                questionKey,
                mediaType: question.inputType,
                filePath: file.filePath,
                originalName: file.originalname || null,
                mimeType: file.mimetype || null,
                latitude: metadata.latitude,
                longitude: metadata.longitude,
                capturedAt: metadata.capturedAt,
                uploadedBy: userId,
            });
        });
    }
    for (const questionKey of removeQuestionKeys) {
        const question = questionsByKey.get(questionKey);
        if (!question || !MEDIA_INPUT_TYPES.has(question.inputType)) {
            throw createError(
                `Question ${questionKey} is not a media question`
            );
        }
        if (DISABLED_QUESTION_KEYS.has(questionKey)) {
            throw createError(
                `Question ${questionKey} is read-only and cannot have media removed`
            );
        }
    }

    const transaction = await db.sequelize.transaction();
    let replacedMedia = [];
    let insertedMedia = [];
    try {
        replacedMedia = await db.cpoCnoInspectionPhotos.findAll({
            where: {
                inspectionId: inspection.Id,
                questionKey: { [Op.in]: questionKeys },
            },
            transaction,
        });
        if (rows.length) {
            insertedMedia = await db.cpoCnoInspectionPhotos.bulkCreate(rows, {
                transaction,
            });
        }
        if (replacedMedia.length) {
            await db.cpoCnoInspectionPhotos.destroy({
                where: {
                    Id: {
                        [Op.in]: replacedMedia.map((media) => media.Id),
                    },
                },
                transaction,
            });
        }
        await transaction.commit();
    } catch (error) {
        await transaction.rollback();
        throw error;
    }
    const unchangedMedia = (inspection.photos || []).filter(
        (media) => !questionKeys.includes(media.questionKey)
    );
    inspection.setDataValue("photos", [...unchangedMedia, ...insertedMedia]);
    return {
        inspection,
        replacedFilePaths: replacedMedia.map((media) => media.filePath),
    };
};

const submitInspection = async (userId, inspectionId) => {
    const inspection = await getOwnedInspection(userId, inspectionId);
    const questionnaireVersion =
        await upgradeDraftQuestionnaireVersion(inspection);
    const questions = getQuestionsForVersion(
        getFixedQuestions(),
        questionnaireVersion
    );
    const answers = normalizeLegacyAnswers(
        inspection.answers || {},
        questionnaireVersion
    );
    for (const questionKey of RETIRED_QUESTION_KEYS) {
        delete answers[questionKey];
    }
    for (const question of questions) {
        if (
            questionnaireVersion <
            Number(question.introducedInVersion || 1)
        ) {
            continue;
        }
        if (!isQuestionVisible(question, answers)) {
            continue;
        }
        if (MEDIA_INPUT_TYPES.has(question.inputType)) {
            const matchingMedia = (inspection.photos || []).filter(
                (media) =>
                    media.questionKey === question.questionKey ||
                    (!media.questionKey &&
                        PHOTO_QUESTION_TYPES[question.questionKey] &&
                        media.photoType ===
                            PHOTO_QUESTION_TYPES[question.questionKey])
            );
            if (question.isRequired && matchingMedia.length === 0) {
                throw createError(
                    `${question.questionText}: Upload a file for this question`
                );
            }
            if (
                matchingMedia.some(
                    (media) => media.mediaType !== question.inputType
                )
            ) {
                throw createError(
                    `${question.questionText}: Uploaded file type does not match the question`
                );
            }
            continue;
        }
        if (!question.isRequired) continue;
        const validationError = validateAnswer(
            question,
            answers[question.questionKey],
            { enforceRequired: true }
        );
        if (validationError) {
            throw createError(`${question.questionText}: ${validationError}`);
        }
        if (
            questionnaireVersion >= CURRENT_QUESTIONNAIRE_VERSION &&
            question.questionKey === "community_feedback_video_count" &&
            Number(answers[question.questionKey]) > 5
        ) {
            throw createError(
                `${question.questionText}: The number cannot exceed 5`
            );
        }
    }

    if (
        answers.actual_start_date &&
        answers.actual_completion_date &&
        answers.actual_completion_date < answers.actual_start_date
    ) {
        throw createError(
            "Actual completion date cannot be before the actual start date"
        );
    }

    if (
        questionnaireVersion >= CURRENT_QUESTIONNAIRE_VERSION &&
        String(answers.community_feedback_video_captured).toUpperCase() ===
            "YES"
    ) {
        const expectedVideoCount = Number(
            answers.community_feedback_video_count
        );
        const uploadedVideoCount = (inspection.photos || []).filter(
            (media) =>
                media.questionKey === "community_feedback_video" &&
                media.mediaType === "VIDEO"
        ).length;
        if (uploadedVideoCount !== expectedVideoCount) {
            throw createError(
                `Upload exactly ${expectedVideoCount} end-user videos to match the reported count`
            );
        }
    }

    const allQuestions = getQuestionsForVersion(
        getFixedQuestions(),
        questionnaireVersion
    );
    await inspection.update({
        answers,
        status: "SUBMITTED",
        submittedAt: new Date(),
        questionnaireSnapshot: allQuestions.map(mapQuestion),
    });
    return inspection;
};

const submitInspectionByAssignment = async (userId, assignmentId) => {
    if (typeof assignmentId !== "string" || !assignmentId.trim()) {
        throw createError("assignmentId is required");
    }
    const assignment = await getOwnedAssignment(userId, assignmentId.trim());
    const inspection = await db.cpoCnoInspections.findOne({
        where: {
            assignmentId: assignment.Id,
            userId,
        },
        attributes: ["Id"],
    });
    if (!inspection) {
        throw createError("Draft inspection not found for this assignment", 404);
    }
    return submitInspection(userId, inspection.Id);
};

const persistStaticInspection = async (
    userId,
    submission,
    { submit = false } = {}
) => {
    const { assignmentId, answers: answerUpdates } =
        validateStaticInspectionSubmission(submission, {
            allowMissingAnswers: submit,
        });
    const assignment = await getOwnedAssignment(userId, assignmentId);

    return db.sequelize.transaction(async (transaction) => {
        const lockedAssignment = await db.cpoCnoProjectAssignments.findOne({
            where: {
                Id: assignment.Id,
                userId,
                isActive: true,
                status: "ASSIGNED",
            },
            transaction,
            lock: transaction.LOCK.UPDATE,
        });
        if (!lockedAssignment) {
            throw createError("Active project assignment not found", 404);
        }

        let inspection = await db.cpoCnoInspections.findOne({
            where: { assignmentId: lockedAssignment.Id },
            transaction,
            lock: transaction.LOCK.UPDATE,
        });
        if (submit && !inspection) {
            throw createError("Save the questionnaire as a draft before submitting");
        }
        if (inspection && inspection.status !== "DRAFT") {
            throw createError("Submitted inspections cannot be changed", 409);
        }

        const answers = {
            ...(inspection?.answers || {}),
            ...(answerUpdates || {}),
        };
        if (Object.keys(answers).length === 0) {
            throw createError("Save questionnaire answers before submitting");
        }

        if (inspection) {
            await inspection.update(
                {
                    answers,
                    questionnaireSnapshot: null,
                    status: submit ? "SUBMITTED" : "DRAFT",
                    submittedAt: submit ? new Date() : null,
                },
                { transaction }
            );
        } else {
            inspection = await db.cpoCnoInspections.create(
                {
                    Id: genrateUUI(),
                    assignmentId: lockedAssignment.Id,
                    userId,
                    projectId: assignment.projectId,
                    answers,
                    questionnaireSnapshot: null,
                    status: "DRAFT",
                    submittedAt: null,
                },
                { transaction }
            );
        }
        return inspection;
    });
};

const saveStaticInspectionDraft = (userId, submission) =>
    persistStaticInspection(userId, submission);

const submitStaticInspection = (userId, submission) =>
    persistStaticInspection(userId, submission, { submit: true });

const adminInspectionIncludes = [
    {
        model: db.cpoCnoProjectAssignments,
        as: "assignment",
        include: assignmentIncludes.filter(
            (include) => include.as !== "inspection"
        ),
    },
    {
        model: db.cpoCnoInspectionPhotos,
        as: "photos",
        required: false,
    },
];

const listInspections = async ({ status, projectId, userId } = {}) => {
    const where = {};
    if (status) where.status = String(status).toUpperCase();
    if (projectId) where.projectId = projectId;
    if (userId) where.userId = userId;
    return db.cpoCnoInspections.findAll({
        where,
        include: adminInspectionIncludes,
        order: [["updatedAt", "DESC"]],
    });
};

const getAdminInspection = async (inspectionId) => {
    const inspection = await db.cpoCnoInspections.findByPk(inspectionId, {
        include: adminInspectionIncludes,
    });
    if (!inspection) {
        throw createError("Inspection not found", 404);
    }
    return inspection;
};

module.exports = {
    REQUIRED_PHOTO_TYPES,
    allocateProject,
    createInspection,
    createQuestion,
    deallocateProject,
    deleteQuestion,
    getAdminInspection,
    getAssignmentQuestionnaire,
    getCpoDashboard,
    getMyProjects,
    getMyProjectFormStatus,
    getMyProjectsStatusCounts,
    getQuestionSet,
    getUserInspection,
    listCpoDashboardUsers,
    listAssignments,
    listInspections,
    listOfficers,
    listProjects,
    requireMyProjectsAccess,
    requireOfficer,
    saveDraft,
    saveStaticInspectionDraft,
    saveAnswers,
    submitStaticInspection,
    submitInspection,
    submitInspectionByAssignment,
    updateQuestion,
};
