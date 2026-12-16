"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const db = require("../models");
const service = require("../services/cpoCnoFieldVisitService");
const controller = require("../controllers/cpoCnoFieldVisitController");
const dashboardService = require("../services/dashboardService");
const cpoCnoRoutes = require("../routes/cpoCnoFieldVisit.routes");
const authMiddleware = require("../middlewares/authMiddleware");

const makeResponse = () => ({
    statusCode: null,
    body: null,
    status(code) {
        this.statusCode = code;
        return this;
    },
    json(body) {
        this.body = body;
        return this;
    },
});

test("my-projects access is limited to CPO/CNO, Admin, and Ministry Agency roles", async () => {
    const originalUserFindByPk = db.users.findByPk;
    let activeRole = "Ministry Agency";
    db.users.findByPk = async () => ({
        Id: "dashboard-user",
        isActive: true,
        role: { name: activeRole },
    });

    try {
        for (const role of [
            "Admin",
            "Ministry Admin",
            "Ministry Agency",
            "CPO",
            "CNO",
        ]) {
            activeRole = role;
            const user = await service.requireMyProjectsAccess("dashboard-user");
            assert.equal(user.role.name, role);
        }

        activeRole = "State Agency";
        await assert.rejects(
            service.requireMyProjectsAccess("dashboard-user"),
            (error) =>
                error.statusCode === 403 &&
                /CPO\/CNO, Admin, or Ministry Agency/.test(error.message)
        );
    } finally {
        db.users.findByPk = originalUserFindByPk;
    }
});

test("CPO my-projects counts submitted, draft, and untouched assignments", () => {
    assert.equal(
        service.getMyProjectFormStatus({ inspection: { status: "SUBMITTED" } }),
        "COMPLETED"
    );
    assert.equal(
        service.getMyProjectFormStatus({ inspection: { status: "DRAFT" } }),
        "IN_PROGRESS"
    );
    assert.equal(service.getMyProjectFormStatus({}), "NOT_STARTED");
    assert.deepEqual(
        service.getMyProjectsStatusCounts([
            { inspection: { status: "SUBMITTED" } },
            { inspection: { status: "DRAFT" } },
            { inspection: null },
            {},
        ]),
        {
            totalCount: 4,
            completedCount: 1,
            inProgressCount: 1,
            notStartedCount: 2,
        }
    );
});

test("CPO my-projects response keeps the assignments array and adds summary details", async () => {
    const originalGetMyProjects = service.getMyProjects;
    const queryFilters = {
        isMsdp: "false",
        excludeUtProjects: "true",
        excludeCgoProjects: "true",
        excludeToBeDroppedUnits: "true",
        isCPO: "true",
    };
    const projects = [{ Id: "assignment-1" }];
    service.getMyProjects = async (userId, filters) => {
        assert.equal(userId, "officer-1");
        assert.equal(filters, queryFilters);
        return {
            projects,
            userDetails: {
                userId: "officer-1",
                name: "Officer",
                email: "officer@example.gov",
                designation: "Director",
                state: "State",
                district: "District",
            },
            totalCount: 1,
            completedCount: 0,
            inProgressCount: 1,
            notStartedCount: 0,
        };
    };

    try {
        const response = makeResponse();
        await controller.getMyProjects(
            { user: { userId: "officer-1" }, query: queryFilters },
            response
        );

        assert.equal(response.statusCode, 200);
        assert.equal(response.body.data, projects);
        assert.equal(response.body.userDetails.userId, "officer-1");
        assert.equal(response.body.totalCount, 1);
        assert.equal(response.body.inProgressCount, 1);
    } finally {
        service.getMyProjects = originalGetMyProjects;
    }
});

test("CPO my-projects applies the dashboard project filters", async () => {
    const originalUserFindByPk = db.users.findByPk;
    const originalAssignmentFindAll = db.cpoCnoProjectAssignments.findAll;
    const originalUnitFindAll = db.projectUnitDetails.findAll;
    const originalAttachmentFindAll = db.attachments.findAll;
    const originalFinancialYearFindAll = db.financialYears.findAll;
    const originalSequelizeQuery = db.sequelize.query;
    let assignmentOptions;
    const assignment = {
        projectId: "assigned-project",
        inspection: null,
        setDataValue(key, value) {
            this[key] = value;
        },
        project: {
            setDataValue(key, value) {
                this[key] = value;
            },
        },
    };

    db.users.findByPk = async () => ({
        Id: "cpo-user",
        name: "Officer",
        email: "officer@example.gov",
        designation: "Director",
        isActive: true,
        role: { name: "CPO" },
        district: { name: "District" },
        state: { name: "State" },
    });
    db.cpoCnoProjectAssignments.findAll = async (options) => {
        assignmentOptions = options;
        return [assignment];
    };
    db.projectUnitDetails.findAll = async () => [];
    db.attachments.findAll = async () => [];
    db.financialYears.findAll = async () => [{ Id: "fy-2018" }];
    db.sequelize.query = async () => [{ Id: "assigned-project" }];

    try {
        await service.getMyProjects("cpo-user", {
            isMsdp: "false",
            excludeUtProjects: "true",
            excludeCgoProjects: "false",
            excludeToBeDroppedUnits: "false",
            isCPO: "true",
        });

        const projectInclude = assignmentOptions.include.find(
            (include) => include.as === "project"
        );
        assert.equal(projectInclude.where.isPmjvk, 1);
        assert.deepEqual(
            projectInclude.where.Id[db.Sequelize.Op.in],
            ["assigned-project"]
        );
        assert.equal(projectInclude.where.cgoId, null);
        assert.deepEqual(
            projectInclude.where.yearApproval[db.Sequelize.Op.in],
            ["fy-2018"]
        );
        assert.ok(
            projectInclude.where[db.Sequelize.Op.and].some((condition) =>
                String(condition.val || condition).includes("s_ut.name")
            )
        );
        assert.ok(
            projectInclude.where[db.Sequelize.Op.and].some((condition) =>
                String(condition.val || condition).includes('"project"."isDeleted"')
            )
        );
        assert.ok(
            projectInclude.where[db.Sequelize.Op.and].every(
                (condition) =>
                    !String(condition.val || condition).includes('"projects".')
            )
        );
        const approvedStatusInclude = projectInclude.include.find(
            (include) => include.as === "refStatus"
        );
        assert.equal(approvedStatusInclude.required, true);
        assert.equal(approvedStatusInclude.where.name, "APPROVED");
    } finally {
        db.users.findByPk = originalUserFindByPk;
        db.cpoCnoProjectAssignments.findAll = originalAssignmentFindAll;
        db.projectUnitDetails.findAll = originalUnitFindAll;
        db.attachments.findAll = originalAttachmentFindAll;
        db.financialYears.findAll = originalFinancialYearFindAll;
        db.sequelize.query = originalSequelizeQuery;
    }
});

test("admin my-projects keeps assignments and userDetails at the response top level", async () => {
    const originalGetMyProjects = service.getMyProjects;
    const projects = [
        {
            Id: "assignment-1",
            user: {
                Id: "cpo-1",
                assignedProjectCount: 2,
            },
        },
    ];
    service.getMyProjects = async () => ({
        projects,
        userDetails: { userId: "admin-1", name: "Admin" },
        totalCount: 1,
        totalCpoCnoUsers: 4,
        totalAssignedProjects: 1,
        totalActiveAssignments: 1,
        officersWithAssignments: 1,
        officersWithoutAssignments: 3,
    });

    try {
        const response = makeResponse();
        await controller.getMyProjects(
            { user: { userId: "admin-1" } },
            response
        );

        assert.equal(response.body.data, projects);
        assert.deepEqual(response.body.userDetails, {
            userId: "admin-1",
            name: "Admin",
        });
        assert.equal(response.body.totalCpoCnoUsers, 4);
        assert.equal(response.body.totalAssignedProjects, 1);
        assert.equal(response.body.data[0].user.assignedProjectCount, 2);
        assert.equal(
            Object.prototype.hasOwnProperty.call(
                response.body,
                "userProjectSummary"
            ),
            false
        );
    } finally {
        service.getMyProjects = originalGetMyProjects;
    }
});

test("CPO my-projects does not auto-assign all projects from the officer's district", async () => {
    const originalUserFindByPk = db.users.findByPk;
    const originalAssignmentFindAll = db.cpoCnoProjectAssignments.findAll;
    const originalAssignmentFindOne = db.cpoCnoProjectAssignments.findOne;
    const originalAssignmentCreate = db.cpoCnoProjectAssignments.create;
    const originalProjectFindAll = db.projects.findAll;
    const originalUnitFindAll = db.projectUnitDetails.findAll;
    const originalAttachmentFindAll = db.attachments.findAll;
    const assignment = {
        projectId: "assigned-project",
        inspection: { status: "DRAFT" },
        setDataValue(key, value) {
            this[key] = value;
        },
        project: {
            setDataValue(key, value) {
                this[key] = value;
            },
        },
    };
    let autoAssignmentLookups = 0;
    let autoAssignmentCreates = 0;

    db.users.findByPk = async () => ({
        Id: "cpo-user",
        name: "Officer",
        email: "officer@example.gov",
        designation: "Director",
        isActive: true,
        role: { name: "CPO" },
        districtId: "district-1",
        stateId: "state-1",
        district: { name: "District" },
        state: { name: "State" },
    });
    db.cpoCnoProjectAssignments.findAll = async () => [assignment];
    db.cpoCnoProjectAssignments.findOne = async () => {
        autoAssignmentLookups += 1;
        return null;
    };
    db.cpoCnoProjectAssignments.create = async () => {
        autoAssignmentCreates += 1;
    };
    db.projects.findAll = async () => {
        throw new Error("CPO my-projects must not enumerate district projects");
    };
    db.projectUnitDetails.findAll = async () => [];
    db.attachments.findAll = async () => [];

    try {
        const result = await service.getMyProjects("cpo-user");

        assert.equal(result.projects.length, 1);
        assert.equal(result.projects[0].formStatus, "IN_PROGRESS");
        assert.equal(result.projects[0].project.formStatus, "IN_PROGRESS");
        assert.equal(result.totalCount, 1);
        assert.equal(autoAssignmentLookups, 0);
        assert.equal(autoAssignmentCreates, 0);
    } finally {
        db.users.findByPk = originalUserFindByPk;
        db.cpoCnoProjectAssignments.findAll = originalAssignmentFindAll;
        db.cpoCnoProjectAssignments.findOne = originalAssignmentFindOne;
        db.cpoCnoProjectAssignments.create = originalAssignmentCreate;
        db.projects.findAll = originalProjectFindAll;
        db.projectUnitDetails.findAll = originalUnitFindAll;
        db.attachments.findAll = originalAttachmentFindAll;
    }
});

test("Ministry Agency and Ministry Admin assignment views apply role-specific counts", async () => {
    const originalUserFindByPk = db.users.findByPk;
    const originalUserFindAll = db.users.findAll;
    const originalAssignmentFindAll = db.cpoCnoProjectAssignments.findAll;
    const originalProjectFindAll = db.projects.findAll;
    const originalUnitFindAll = db.projectUnitDetails.findAll;
    const originalAttachmentFindAll = db.attachments.findAll;
    const assignments = [
        {
            Id: "assignment-1",
            userId: "cpo-1",
            projectId: "project-1",
            inspectionStatus: "SUBMITTED",
        },
        {
            Id: "assignment-2",
            userId: "cpo-1",
            projectId: "project-2",
            inspectionStatus: "DRAFT",
        },
        {
            Id: "assignment-3",
            userId: "cpo-2",
            projectId: "project-3",
            inspectionStatus: null,
        },
    ].map((details) => ({
            ...details,
            user: {
                Id: details.userId,
                name: details.userId === "cpo-1" ? "Officer 1" : "Officer 2",
                role:
                    details.userId === "cpo-1"
                        ? { name: "CPO", label: "Central Prabhari Officer" }
                        : { name: "CNO", label: "Central Nodal Officer" },
            },
            inspection: details.inspectionStatus
                ? { status: details.inspectionStatus }
                : null,
            setDataValue(key, value) {
                this[key] = value;
            },
            project: {
                Id: details.projectId,
                projectName: details.projectId,
                blockTownName: "Block",
                districtName: "District",
                stateName: "State",
                setDataValue(key, value) {
                    this[key] = value;
                },
            },
        }));
    let assignmentQuery;
    let viewerRole = "Ministry Agency";
    db.users.findByPk = async () => ({
        Id: "ministry-user",
        name: "Ministry User",
        email: "ministry@example.gov",
        designation: "Officer",
        isActive: true,
        role: { name: viewerRole, label: viewerRole },
        districtId: null,
        stateId: null,
        district: null,
        state: null,
    });
    db.users.findAll = async () => [
        {
            Id: "cpo-1",
            name: "Officer 1",
            email: "officer1@example.gov",
            role: { name: "CPO", label: "Central Prabhari Officer" },
        },
        {
            Id: "cpo-2",
            name: "Officer 2",
            email: "officer2@example.gov",
            role: { name: "CNO", label: "Central Nodal Officer" },
        },
        {
            Id: "cpo-3",
            name: "Officer 3",
            email: "officer3@example.gov",
            role: { name: "CPO", label: "Central Prabhari Officer" },
        },
    ];
    db.cpoCnoProjectAssignments.findAll = async (options) => {
        assignmentQuery = options;
        return assignments;
    };
    db.projects.findAll = async () => {
        throw new Error("Ministry Agency reads assignments without auto-assigning");
    };
    db.projectUnitDetails.findAll = async () => [];
    db.attachments.findAll = async () => [];

    try {
        const result = await service.getMyProjects("ministry-user");

        assert.deepEqual(assignmentQuery.where, {
            isActive: true,
            status: "ASSIGNED",
        });
        assert.ok(
            assignmentQuery.include.some((include) => include.as === "user")
        );
        assert.equal(result.projects.length, 3);
        assert.equal(result.completedCount, 1);
        assert.equal(result.inProgressCount, 1);
        assert.equal(result.projects[0].user.name, "Officer 1");
        assert.deepEqual(
            {
                totalCpoCnoUsers: result.totalCpoCnoUsers,
                totalAssignedProjects: result.totalAssignedProjects,
                totalActiveAssignments: result.totalActiveAssignments,
                officersWithAssignments: result.officersWithAssignments,
                officersWithoutAssignments: result.officersWithoutAssignments,
                completedCount: result.completedCount,
                inProgressCount: result.inProgressCount,
                notStartedCount: result.notStartedCount,
            },
            {
                totalCpoCnoUsers: 3,
                totalAssignedProjects: 3,
                totalActiveAssignments: 3,
                officersWithAssignments: 2,
                officersWithoutAssignments: 1,
                completedCount: 1,
                inProgressCount: 1,
                notStartedCount: 1,
            }
        );
        assert.equal(
            Object.prototype.hasOwnProperty.call(result, "officerProjectCounts"),
            false
        );
        assert.equal(
            Object.prototype.hasOwnProperty.call(result, "userProjectSummary"),
            false
        );
        assert.equal(
            Object.prototype.hasOwnProperty.call(
                result.projects[0].user,
                "assignedProjectCount"
            ),
            false
        );
        assert.equal(
            Object.prototype.hasOwnProperty.call(
                result.projects[1].user,
                "assignedProjectCount"
            ),
            false
        );
        assert.equal(result.userDetails.userId, "ministry-user");

        viewerRole = "Ministry Admin";
        const ministryAdminResult = await service.getMyProjects(
            "ministry-user"
        );
        assert.equal(ministryAdminResult.projects.length, 3);
        assert.equal(
            ministryAdminResult.projects[0].user.assignedProjectCount,
            2
        );
        assert.equal(
            ministryAdminResult.projects[0].user.completedCount,
            1
        );
        assert.equal(
            ministryAdminResult.projects[0].user.inProgressCount,
            1
        );
        assert.equal(
            Object.prototype.hasOwnProperty.call(
                ministryAdminResult.projects[1].user,
                "assignedProjectCount"
            ),
            false
        );
        assert.equal(
            ministryAdminResult.projects[2].user.assignedProjectCount,
            1
        );
        assert.equal(
            Object.prototype.hasOwnProperty.call(
                ministryAdminResult,
                "userProjectSummary"
            ),
            false
        );
    } finally {
        db.users.findByPk = originalUserFindByPk;
        db.users.findAll = originalUserFindAll;
        db.cpoCnoProjectAssignments.findAll = originalAssignmentFindAll;
        db.projects.findAll = originalProjectFindAll;
        db.projectUnitDetails.findAll = originalUnitFindAll;
        db.attachments.findAll = originalAttachmentFindAll;
    }
});

test("CNO my-projects retains its existing district auto-assignment behavior", async () => {
    const originalUserFindByPk = db.users.findByPk;
    const originalAssignmentFindAll = db.cpoCnoProjectAssignments.findAll;
    const originalAssignmentFindOne = db.cpoCnoProjectAssignments.findOne;
    const originalAssignmentCreate = db.cpoCnoProjectAssignments.create;
    const originalProjectFindAll = db.projects.findAll;
    const originalUnitFindAll = db.projectUnitDetails.findAll;
    const originalAttachmentFindAll = db.attachments.findAll;
    let autoAssignmentCreates = 0;

    db.users.findByPk = async () => ({
        Id: "cno-user",
        name: "Officer",
        isActive: true,
        role: { name: "CNO" },
        districtId: "district-1",
        stateId: "state-1",
        district: { name: "District" },
        state: { name: "State" },
    });
    db.projects.findAll = async () => [{ Id: "district-project" }];
    db.cpoCnoProjectAssignments.findOne = async () => null;
    db.cpoCnoProjectAssignments.create = async () => {
        autoAssignmentCreates += 1;
    };
    db.cpoCnoProjectAssignments.findAll = async () => [];
    db.projectUnitDetails.findAll = async () => [];
    db.attachments.findAll = async () => [];

    try {
        await service.getMyProjects("cno-user");
        assert.equal(autoAssignmentCreates, 1);
    } finally {
        db.users.findByPk = originalUserFindByPk;
        db.cpoCnoProjectAssignments.findAll = originalAssignmentFindAll;
        db.cpoCnoProjectAssignments.findOne = originalAssignmentFindOne;
        db.cpoCnoProjectAssignments.create = originalAssignmentCreate;
        db.projects.findAll = originalProjectFindAll;
        db.projectUnitDetails.findAll = originalUnitFindAll;
        db.attachments.findAll = originalAttachmentFindAll;
    }
});

test("CPO dashboard summary is scoped to the logged-in officer's active projects", async () => {
    const originalUserFindByPk = db.users.findByPk;
    const originalAssignmentFindAll = db.cpoCnoProjectAssignments.findAll;
    const originalGetSummary = dashboardService.getPmjvkDashboardSummary;
    let summaryFilters;
    db.users.findByPk = async () => ({
        Id: "cpo-user",
        name: "Officer",
        isActive: true,
        role: { name: "CPO" },
        stateId: "state-1",
        districtId: "district-1",
        state: { name: "State" },
        district: { name: "District" },
    });
    db.cpoCnoProjectAssignments.findAll = async () => [
        {
            projectId: "assigned-project",
            project: {
                Id: "assigned-project",
                projectUniqueId: "TEST-1",
                projectName: "Assigned project",
                districtName: "District",
                nUnits: 2,
                unitDetails: [],
                financialDetails: {},
            },
        },
    ];
    dashboardService.getPmjvkDashboardSummary = async (filters) => {
        summaryFilters = filters;
        return {
            totalProjectCostCr: 0,
            centralShareCr: 0,
            totalUcApproved: 0,
            ucStatus: {},
        };
    };

    try {
        const result = await service.getCpoDashboard("cpo-user");

        assert.equal(summaryFilters.isCPO, true);
        assert.deepEqual(summaryFilters.cpoProjectIds, ["assigned-project"]);
        assert.equal(result.unitsApproved, 2);
        assert.equal(result.unitStatus.all, 2);
    } finally {
        db.users.findByPk = originalUserFindByPk;
        db.cpoCnoProjectAssignments.findAll = originalAssignmentFindAll;
        dashboardService.getPmjvkDashboardSummary = originalGetSummary;
    }
});

test("CPO users dashboard returns department and searches by officer department", async () => {
    const originalUserFindAll = db.users.findAll;
    let queryOptions;
    db.users.findAll = async (options) => {
        queryOptions = options;
        return [
            {
                toJSON: () => ({
                    Id: "cpo-1",
                    name: "Officer One",
                    designation: "Director",
                    department: "Earth Sciences",
                    stateId: "state-1",
                    districtId: "district-1",
                    state: { Id: "state-1", name: "State One" },
                    district: { Id: "district-1", name: "District One" },
                    role: { name: "CPO", label: "Central Prabhari Officer" },
                }),
            },
            {
                toJSON: () => ({
                    Id: "cpo-2",
                    name: "Officer Two",
                    designation: "Joint Secretary",
                    department: "Consumer Affairs",
                    stateId: "state-1",
                    districtId: "district-2",
                    state: { Id: "state-1", name: "State One" },
                    district: { Id: "district-2", name: "District Two" },
                    role: { name: "CPO", label: "Central Prabhari Officer" },
                }),
            },
        ];
    };

    try {
        const result = await service.listCpoDashboardUsers({ search: "earth sciences" });

        assert.deepEqual(result.summary, {
            districtsCovered: 2,
            statesCovered: 1,
            officersDeployed: 2,
        });
        assert.deepEqual(result.officers, [
            {
                name: "Officer One",
                designation: "Director",
                department: "Earth Sciences",
                state: "State One",
                district: "District One",
            },
        ]);
        assert.ok(queryOptions.attributes.includes("designation"));
        assert.ok(queryOptions.attributes.includes("department"));
        assert.equal(
            queryOptions.include.find((include) => include.as === "role").required,
            true
        );
        for (const field of ["Id", "role", "stateId", "districtId"]) {
            assert.equal(
                Object.prototype.hasOwnProperty.call(result.officers[0], field),
                false
            );
        }
    } finally {
        db.users.findAll = originalUserFindAll;
    }
});

test("CPO users dashboard route is public while following admin routes stay protected", () => {
    const publicRouteIndex = cpoCnoRoutes.stack.findIndex(
        (layer) => layer.route?.path === "/admin/cpo-users"
    );
    const authMiddlewareIndex = cpoCnoRoutes.stack.findIndex(
        (layer) => layer.handle === authMiddleware
    );
    const publicRoute = cpoCnoRoutes.stack[publicRouteIndex]?.route;

    assert.ok(publicRouteIndex >= 0);
    assert.ok(authMiddlewareIndex > publicRouteIndex);
    assert.equal(publicRoute.stack.length, 1);
});
