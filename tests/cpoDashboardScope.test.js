"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const db = require("../models");
const cpoDashboardScope = require("../middlewares/cpoDashboardScope");
const { mergeCpoDashboardFilters } = cpoDashboardScope;
const {
    CPO_ASSIGNED_PROJECT_IDS_SQL,
    buildPmjvkOrmFilters,
    applyCpoPmjvkExclusions,
} = require("../services/dashboard/filterUtils");
const { buildPmjvkUcProjectScope } = require("../services/dashboard/ucBucketSums");

const withUserLookup = async (
    { user, assignedProjectIds = [], projects = [] },
    callback
) => {
    const originalFindByPk = db.users.findByPk;
    const originalQuery = db.sequelize.query;
    const originalProjectFindAll = db.projects.findAll;
    db.users.findByPk = async () => user;
    db.sequelize.query = async () =>
        assignedProjectIds.map((Id) => ({ Id }));
    db.projects.findAll = async () => projects;
    try {
        await callback();
    } finally {
        db.users.findByPk = originalFindByPk;
        db.sequelize.query = originalQuery;
        db.projects.findAll = originalProjectFindAll;
    }
};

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

test("CPO scope middleware leaves non-CPO requests unchanged unless isCPO=true", async () => {
    const req = { query: { isCPO: "false" }, user: { userId: "user-1" } };
    const user = { isActive: true, isDeleted: 0, role: { name: "District Officer" } };
    let nextCalled = false;

    await withUserLookup({ user }, async () => {
        await cpoDashboardScope(req, makeResponse(), () => {
            nextCalled = true;
        });
    });

    assert.equal(nextCalled, true);
    assert.equal(req.cpoDashboardScope, undefined);
});

test("non-CPO users can request CPO dashboard mode and preserve requested filters", async () => {
    const req = {
        query: { isCPO: "true", stateId: "state-1", districtId: "district-1" },
        user: { userId: "user-1", role: { name: "District Officer" } },
    };
    const user = { isActive: true, isDeleted: 0, role: { name: "District Officer" } };
    let nextCalled = false;

    await withUserLookup({ user }, async () => {
        await cpoDashboardScope(req, makeResponse(), () => {
            nextCalled = true;
        });
    });

    assert.equal(nextCalled, true);
    assert.deepEqual(req.cpoDashboardScope, { isCPO: true });
    assert.deepEqual(
        mergeCpoDashboardFilters(
            { stateId: "state-1", districtId: "district-1", year: "2025" },
            req.cpoDashboardScope
        ),
        {
            stateId: "state-1",
            districtId: "district-1",
            year: "2025",
            isCPO: true,
        }
    );
});

test("CPO users are restricted to their assigned projects across mapped districts", async () => {
    const req = {
        query: {
            isCPO: "false",
            stateId: "attacker-state",
            districtId: "attacker-district",
        },
        user: { userId: "cpo-user-multi-scope" },
    };
    const user = {
        Id: "cpo-user-multi-scope",
        stateId: "cpo-state",
        districtId: "cpo-district",
        isActive: true,
        isDeleted: 0,
        role: { name: "CPO" },
        district: { stateId: "cpo-state", isCPO: true },
    };
    const assignedProjectIds = ["project-1", "project-2"];
    const projects = [
        { stateId: "state-1", districtId: "district-1" },
        { stateId: "state-2", districtId: "district-2" },
    ];
    let nextCalled = false;

    await withUserLookup({ user, assignedProjectIds, projects }, async () => {
        await cpoDashboardScope(req, makeResponse(), () => {
            nextCalled = true;
        });
    });

    assert.equal(nextCalled, true);
    assert.deepEqual(req.cpoDashboardScope, {
        isCPO: true,
        cpoProjectIds: assignedProjectIds,
    });
    assert.deepEqual(
        mergeCpoDashboardFilters(
            { stateId: "attacker-state", districtId: "attacker-district" },
            req.cpoDashboardScope
        ),
        {
            stateId: "attacker-state",
            districtId: "attacker-district",
            isCPO: true,
            cpoProjectIds: assignedProjectIds,
        }
    );
});

test("single-district CPO accounts cannot override their project location", async () => {
    const req = {
        query: {
            isCPO: "false",
            stateId: "attacker-state",
            districtId: "attacker-district",
        },
        user: { userId: "cpo-user-single-scope" },
    };
    const user = {
        Id: "cpo-user-single-scope",
        stateId: "cpo-state",
        districtId: "cpo-district",
        isActive: true,
        isDeleted: 0,
        role: { name: "CPO" },
        district: { stateId: "cpo-state", isCPO: true },
    };

    await withUserLookup({
        user,
        assignedProjectIds: ["project-1"],
        projects: [{ stateId: "project-state", districtId: "project-district" }],
    }, async () => {
        await cpoDashboardScope(req, makeResponse(), () => {});
    });

    assert.deepEqual(
        mergeCpoDashboardFilters(
            { stateId: "attacker-state", districtId: "attacker-district" },
            req.cpoDashboardScope
        ),
        {
            stateId: "project-state",
            districtId: "project-district",
            isCPO: true,
            cpoProjectIds: ["project-1"],
        }
    );
});

test("CPO users without an active CPO district are denied", async () => {
    const req = { query: {}, user: { userId: "cpo-user" } };
    const user = {
        stateId: "cpo-state",
        districtId: "cpo-district",
        isActive: true,
        isDeleted: 0,
        role: { name: "CPO" },
        district: { stateId: "cpo-state", isCPO: false },
    };
    const res = makeResponse();

    await withUserLookup({ user }, async () => {
        await cpoDashboardScope(req, res, () => {
            assert.fail("next should not be called for an unmapped CPO");
        });
    });

    assert.equal(res.statusCode, 403);
    assert.equal(req.cpoDashboardScope, undefined);
});

test("CPO dashboard filters use active CPO-assigned projects", async () => {
    const filters = applyCpoPmjvkExclusions({
        isCPO: true,
        stateId: "state-1",
        cpoProjectIds: ["project-1"],
    });
    const where = await buildPmjvkOrmFilters(filters);

    assert.deepEqual(where.Id, {
        [db.Sequelize.Op.in]: ["project-1"],
    });
    assert.equal(where.cgoId, null);
    assert.equal(filters.excludeToBeDroppedUnits, true);
    assert.equal(filters.excludeCgoProjects, true);
    assert.match(CPO_ASSIGNED_PROJECT_IDS_SQL, /cpo_assignment\."status" = 'ASSIGNED'/);
    assert.match(CPO_ASSIGNED_PROJECT_IDS_SQL, /cpo_assignment\."isActive" = TRUE/);
    assert.match(CPO_ASSIGNED_PROJECT_IDS_SQL, /cpo_role\."name" = 'CPO'/);
    assert.match(CPO_ASSIGNED_PROJECT_IDS_SQL, /cpo_district\."isCPO" = TRUE/);
    assert.match(CPO_ASSIGNED_PROJECT_IDS_SQL, /cpo_unit\."isNigrani"/);

    const defaultWhere = await buildPmjvkOrmFilters();
    assert.equal(defaultWhere.Id, undefined);
    assert.equal(defaultWhere.cgoId, undefined);
});

test("CPO project exclusions do not alter non-CPO filters", () => {
    const filters = { isCPO: false, stateId: "state-1" };
    assert.equal(applyCpoPmjvkExclusions(filters), filters);
});

test("CPO dashboard UC buckets share the assigned-project scope", async () => {
    const scope = await buildPmjvkUcProjectScope(
        { isCPO: true },
        { cpoProjectIds: ["project-1"] }
    );

    assert.match(scope.whereSql, /p\."Id" IN \(:cpoProjectIds\)/);
    assert.deepEqual(scope.replacements.cpoProjectIds, ["project-1"]);

    const defaultScope = await buildPmjvkUcProjectScope();
    assert.doesNotMatch(defaultScope.whereSql, /cpoProjectIds/);
});
