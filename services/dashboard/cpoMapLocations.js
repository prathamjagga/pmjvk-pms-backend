"use strict";

const buildCpoMapLocationHierarchy = (projects, filters = {}) => {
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

module.exports = { buildCpoMapLocationHierarchy };
