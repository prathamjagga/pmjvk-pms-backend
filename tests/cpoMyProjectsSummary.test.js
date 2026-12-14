"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const service = require("../services/cpoCnoFieldVisitService");
const controller = require("../controllers/cpoCnoFieldVisitController");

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

test("CPO my-projects counts submitted, draft, and untouched assignments", () => {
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
    const projects = [{ Id: "assignment-1" }];
    service.getMyProjects = async () => ({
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
    });

    try {
        const response = makeResponse();
        await controller.getMyProjects(
            { user: { userId: "officer-1" } },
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
