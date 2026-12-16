"use strict";

const buildCpoMapLocationHierarchy = (
  projects,
  filters = {},
  totalProjectRecords = projects.length
) => {
  const statesById = new Map();
  const stateKeyFor = (id) => (id === null || id === undefined ? "__unknown__" : String(id));

  for (const project of projects) {
    const stateKey = stateKeyFor(project.stateId);
    if (!statesById.has(stateKey)) {
      statesById.set(stateKey, {
        Id: project.stateId ?? null,
        name: project.stateName || "Unknown",
        totalUnits: 0,
        projectCount: 0,
        districtsById: new Map(),
      });
    }

    const state = statesById.get(stateKey);
    state.totalUnits += project.totalUnits;
    state.projectCount += 1;

    const districtKey = stateKeyFor(project.districtId);
    if (!state.districtsById.has(districtKey)) {
      state.districtsById.set(districtKey, {
        Id: project.districtId ?? null,
        name: project.districtName || "Unknown",
        stateId: project.stateId ?? null,
        stateName: state.name,
        totalUnits: 0,
        projectCount: 0,
        unitDetails: [],
      });
    }

    const district = state.districtsById.get(districtKey);
    district.totalUnits += project.totalUnits;
    district.projectCount += 1;
  }

  const states = [...statesById.values()]
    .map((state) => {
      const districts = [...state.districtsById.values()]
        .map((district) => ({
          ...district,
          counts: {
            projects: district.projectCount,
            totalUnits: district.totalUnits,
          },
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
      return {
        Id: state.Id,
        name: state.name,
        counts: {
          districts: districts.length,
          projects: state.projectCount,
          totalUnits: state.totalUnits,
        },
        totalUnits: state.totalUnits,
        projectCount: state.projectCount,
        districts,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const districts = states.flatMap((state) => state.districts);
  const response = {
    level: filters.districtId ? "district" : filters.stateId ? "state" : "india",
    counts: {
      states: states.length,
      districts: districts.length,
      totalProjectRecords,
      totalUnits: states.reduce((total, state) => total + state.totalUnits, 0),
    },
    state: states,
  };

  if (filters.stateId) {
    response.districts = states[0]?.districts || [];
  }
  if (filters.districtId) {
    response.district = districts.find(
      (district) => String(district.Id) === String(filters.districtId)
    ) || null;
  }

  return response;
};

const locationKey = (id) =>
  id === null || id === undefined ? "__unknown__" : String(id);

const attachCpoUnitDetails = (hierarchy, paginatedUnitDetails) => {
  const districtsByLocation = new Map();
  for (const state of hierarchy.state || []) {
    for (const district of state.districts || []) {
      districtsByLocation.set(
        `${locationKey(state.Id)}:${locationKey(district.Id)}`,
        district
      );
    }
  }

  const unitRows = [
    ...(paginatedUnitDetails.unitsList || []),
    ...(paginatedUnitDetails.cgoUnitsList || []),
  ];
  for (const unit of unitRows) {
    const stateId = unit.project?.projectStateId;
    const districtId = unit.project?.projectDistrictId;
    const district = districtsByLocation.get(
      `${locationKey(stateId)}:${locationKey(districtId)}`
    );
    if (!district) {
      throw new Error(`Unable to place CPO unit ${unit.Id} in its project district`);
    }
    district.unitDetails.push(unit);
  }

  const paginationByDistrict = new Map();
  const addDistrictPagination = (entries, key) => {
    for (const entry of entries || []) {
      const location = `${locationKey(entry.stateId)}:${locationKey(entry.districtId)}`;
      if (!paginationByDistrict.has(location)) {
        paginationByDistrict.set(location, {
          stateId: entry.stateId,
          districtId: entry.districtId,
          stateName: entry.stateName,
          districtName: entry.districtName,
          unitsList: null,
          cgoUnitsList: null,
        });
      }
      const districtPagination = paginationByDistrict.get(location);
      districtPagination[key] = {
        total: entry.total,
        page: entry.page,
        size: entry.size,
        totalPages: entry.totalPages,
        returned: entry.returned,
      };
    }
  };
  const { byDistrict: unitsByDistrict = [], ...unitsPagination } =
    paginatedUnitDetails.pagination || {};
  const {
    byDistrict: cgoUnitsByDistrict = [],
    ...cgoUnitsPagination
  } = paginatedUnitDetails.cgoUnitsPagination || {};
  addDistrictPagination(unitsByDistrict, "unitsList");
  addDistrictPagination(cgoUnitsByDistrict, "cgoUnitsList");

  return {
    ...hierarchy,
    unitDetailsPagination: {
      paginationMode: "perDistrict",
      unitsList: unitsPagination,
      cgoUnitsList: cgoUnitsPagination,
      byDistrict: [...paginationByDistrict.values()].sort(
        (first, second) =>
          String(first.stateName || "").localeCompare(second.stateName || "") ||
          String(first.districtName || "").localeCompare(second.districtName || "")
      ),
    },
  };
};

module.exports = { buildCpoMapLocationHierarchy, attachCpoUnitDetails };
