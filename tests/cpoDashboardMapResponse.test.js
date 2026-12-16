"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  attachCpoUnitDetails,
  buildCpoMapLocationHierarchy,
} = require("../services/dashboard/cpoMapLocations");

const projectRows = [
  {
    stateId: "state-1",
    stateName: "Alpha",
    districtId: "district-1",
    districtName: "North",
    totalUnits: 12,
  },
  {
    stateId: "state-1",
    stateName: "Alpha",
    districtId: "district-1",
    districtName: "North",
    totalUnits: 8,
  },
  {
    stateId: "state-1",
    stateName: "Alpha",
    districtId: "district-2",
    districtName: "South",
    totalUnits: 5,
  },
  {
    stateId: "state-2",
    stateName: "Beta",
    districtId: "district-3",
    districtName: "East",
    totalUnits: 9,
  },
];

test("CPO map response groups assigned-project units India to state to district", () => {
  const response = buildCpoMapLocationHierarchy(projectRows);

  assert.equal(response.level, "india");
  assert.deepEqual(response.counts, {
    states: 2,
    districts: 3,
    totalProjectRecords: 4,
    totalUnits: 34,
  });
  assert.equal(response.state[0].name, "Alpha");
  assert.equal(response.state[0].totalUnits, 25);
  assert.equal(response.state[0].counts.districts, 2);
  assert.equal(response.state[0].districts[0].name, "North");
  assert.equal(response.state[0].districts[0].totalUnits, 20);
  assert.equal(response.state[0].districts[0].projectCount, 2);
});

test("CPO map response reports the selected geographic level", () => {
  const stateResponse = buildCpoMapLocationHierarchy(projectRows.slice(0, 3), {
    stateId: "state-1",
  });
  const districtResponse = buildCpoMapLocationHierarchy(projectRows.slice(0, 2), {
    districtId: "district-1",
  });

  assert.equal(stateResponse.level, "state");
  assert.equal(stateResponse.districts.length, 2);
  assert.equal(districtResponse.level, "district");
  assert.equal(districtResponse.district.Id, "district-1");
  assert.equal(districtResponse.district.totalUnits, 20);
});

test("CPO unit details are nested under their project district", () => {
  const hierarchy = buildCpoMapLocationHierarchy(projectRows);
  const response = attachCpoUnitDetails(hierarchy, {
    unitsList: [
      {
        Id: "unit-1",
        project: { projectStateId: "state-1", projectDistrictId: "district-1" },
      },
    ],
    pagination: {
      total: 1,
      page: 1,
      size: 5,
      totalPages: 1,
      returned: 1,
      byDistrict: [
        {
          stateId: "state-1",
          districtId: "district-1",
          stateName: "Alpha",
          districtName: "North",
          total: 1,
          page: 1,
          size: 5,
          totalPages: 1,
          returned: 1,
        },
      ],
    },
    cgoUnitsList: [
      {
        Id: "unit-2",
        project: { projectStateId: "state-1", projectDistrictId: "district-1" },
      },
    ],
    cgoUnitsPagination: {
      total: 1,
      page: 1,
      size: 5,
      totalPages: 1,
      returned: 1,
      byDistrict: [
        {
          stateId: "state-1",
          districtId: "district-1",
          stateName: "Alpha",
          districtName: "North",
          total: 1,
          page: 1,
          size: 5,
          totalPages: 1,
          returned: 1,
        },
      ],
    },
  });

  const northDistrict = response.state[0].districts[0];
  assert.deepEqual(
    northDistrict.unitDetails.map((unit) => unit.Id),
    ["unit-1", "unit-2"]
  );
  assert.equal(Object.hasOwn(response, "unitDetails"), false);
  assert.equal(response.unitDetailsPagination.unitsList.total, 1);
  assert.equal(response.unitDetailsPagination.paginationMode, "perDistrict");
  assert.deepEqual(response.unitDetailsPagination.byDistrict[0], {
    stateId: "state-1",
    districtId: "district-1",
    stateName: "Alpha",
    districtName: "North",
    unitsList: {
      total: 1,
      page: 1,
      size: 5,
      totalPages: 1,
      returned: 1,
    },
    cgoUnitsList: {
      total: 1,
      page: 1,
      size: 5,
      totalPages: 1,
      returned: 1,
    },
  });
});
