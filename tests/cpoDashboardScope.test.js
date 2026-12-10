"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const db = require("../models");
const cpoDashboardScope = require("../middlewares/cpoDashboardScope");
const { mergeCpoDashboardFilters } = cpoDashboardScope;
const {
    CPO_ASSIGNED_PROJECT_IDS_SQL,
    buildPmjvkOrmFilters,
} = require("../services/dashboard/filterUtils");
const { buildPmjvkUcProjectScope } = require("../services/dashboard/ucBucketSums");

test("CPO scope middleware leaves requests unchanged unless isCPO=true", () => {
    let nextCalled = false;
    const req = { query: { isCPO: "false" }, user: { userId: "user-1" } };

    cpoDashboardScope(req, {}, () => {
        nextCalled = true;
    });

    assert.equal(nextCalled, true);
    assert.equal(req.cpoDashboardScope, undefined);
});

test("CPO dashboard mode is available without a CPO/CNO role and preserves requested filters", () => {
    let nextCalled = false;
    const req = {
        query: { isCPO: "true", stateId: "state-1", districtId: "district-1" },
        user: { userId: "user-1", role: { name: "District Officer" } },
    };

    cpoDashboardScope(req, {}, () => {
        nextCalled = true;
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

test("CPO dashboard filters use active CPO-assigned projects", async () => {
    const where = await buildPmjvkOrmFilters({
        isCPO: true,
        cpoProjectIds: ["project-1"],
    });

    assert.deepEqual(where.Id, {
        [db.Sequelize.Op.in]: ["project-1"],
    });
    assert.match(CPO_ASSIGNED_PROJECT_IDS_SQL, /cpo_assignment\."status" = 'ASSIGNED'/);
    assert.match(CPO_ASSIGNED_PROJECT_IDS_SQL, /cpo_assignment\."isActive" = TRUE/);
    assert.match(CPO_ASSIGNED_PROJECT_IDS_SQL, /cpo_role\."name" = 'CPO'/);
    assert.match(CPO_ASSIGNED_PROJECT_IDS_SQL, /cpo_unit\."isNigrani"/);

    const defaultWhere = await buildPmjvkOrmFilters();
    assert.equal(defaultWhere.Id, undefined);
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
