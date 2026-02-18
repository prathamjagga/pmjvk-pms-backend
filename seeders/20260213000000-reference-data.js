"use strict";

module.exports = {
  async up(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    
    try {
      const now = new Date();

    /* =========================
       Helper Functions
    ========================= */
    const genId = () =>
      [...Array(15)].map(() => Math.random().toString(36)[2]).join("");

    /* =========================
       1. Area Types
    ========================= */
    const areaTypes = [
      {
        Id: genId(),
        name: "RURAL",
        label: "Rural",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "URBAN",
        label: "Urban",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "SEMI_URBAN",
        label: "Semi-Urban",
        createdAt: now,
        updatedAt: now,
      },
    ];

    await queryInterface.bulkInsert("areaTypes", areaTypes, { transaction });

    /* =========================
       2. States
    ========================= */
    const states = [
      {
        Id: genId(),
        name: "Delhi",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Uttar Pradesh",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Maharashtra",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Bihar",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "West Bengal",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Madhya Pradesh",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Rajasthan",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Gujarat",
        createdAt: now,
        updatedAt: now,
      },
    ];

    await queryInterface.bulkInsert("states", states, { transaction });

    // Store state IDs for districts
    const stateMap = {};
    states.forEach((state, index) => {
      stateMap[state.name] = state.Id;
    });

    /* =========================
       3. Districts (depends on states)
    ========================= */
    const districts = [
      {
        Id: genId(),
        name: "New Delhi",
        stateId: stateMap["Delhi"],
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "North Delhi",
        stateId: stateMap["Delhi"],
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "South Delhi",
        stateId: stateMap["Delhi"],
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Lucknow",
        stateId: stateMap["Uttar Pradesh"],
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Kanpur",
        stateId: stateMap["Uttar Pradesh"],
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Mumbai",
        stateId: stateMap["Maharashtra"],
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Pune",
        stateId: stateMap["Maharashtra"],
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Patna",
        stateId: stateMap["Bihar"],
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Kolkata",
        stateId: stateMap["West Bengal"],
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Bhopal",
        stateId: stateMap["Madhya Pradesh"],
        createdAt: now,
        updatedAt: now,
      },
    ];

    await queryInterface.bulkInsert("districts", districts, { transaction });

    // Store district IDs for blocks
    const districtMap = {};
    districts.forEach((district) => {
      districtMap[district.name] = district.Id;
    });

    /* =========================
       4. Blocks (depends on districts)
    ========================= */
    const blocks = [
      {
        Id: genId(),
        name: "Central Delhi Block",
        label: "CDB",
        districtId: districtMap["New Delhi"],
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "North Delhi Block",
        label: "NDB",
        districtId: districtMap["North Delhi"],
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "South Delhi Block",
        label: "SDB",
        districtId: districtMap["South Delhi"],
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Lucknow Block A",
        label: "LBA",
        districtId: districtMap["Lucknow"],
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Mumbai Block 1",
        label: "MB1",
        districtId: districtMap["Mumbai"],
        createdAt: now,
        updatedAt: now,
      },
    ];

    await queryInterface.bulkInsert("blocks", blocks, { transaction });

    /* =========================
       5. Financial Years
    ========================= */
    const financialYears = [
      {
        Id: genId(),
        value: "2022-23",
        startYear: 2022,
        endYear: 2023,
        isActive: false,
        sortOrder: 1,
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        value: "2023-24",
        startYear: 2023,
        endYear: 2024,
        isActive: false,
        sortOrder: 2,
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        value: "2024-25",
        startYear: 2024,
        endYear: 2025,
        isActive: true,
        sortOrder: 3,
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        value: "2025-26",
        startYear: 2025,
        endYear: 2026,
        isActive: false,
        sortOrder: 4,
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        value: "2026-27",
        startYear: 2026,
        endYear: 2027,
        isActive: false,
        sortOrder: 5,
        createdAt: now,
        updatedAt: now,
      },
    ];

    await queryInterface.bulkInsert("financialYears", financialYears, { transaction });

    /* =========================
       6. Organization Types
    ========================= */
    const organizationTypes = [
      {
        Id: genId(),
        name: "GOVERNMENT",
        label: "Government",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "PRIVATE",
        label: "Private",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "NGO",
        label: "NGO",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "PUBLIC_PRIVATE",
        label: "Public-Private Partnership",
        createdAt: now,
        updatedAt: now,
      },
    ];

    await queryInterface.bulkInsert("organizationTypes", organizationTypes, { transaction });

    /* =========================
       7. Project Schemes
    ========================= */
    const projectSchemes = [
      {
        Id: genId(),
        name: "PMJVK",
        label: "Pradhan Mantri Jan Vikas Karyakram",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "AMRUT",
        label: "Atal Mission for Rejuvenation",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "SMART_CITY",
        label: "Smart Cities Mission",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "PMGSY",
        label: "Pradhan Mantri Gram Sadak Yojana",
        createdAt: now,
        updatedAt: now,
      },
    ];

    await queryInterface.bulkInsert("projectSchemes", projectSchemes, { transaction });

    /* =========================
       8. Project Types
    ========================= */
    const projectTypes = [
      {
        Id: genId(),
        name: "INFRASTRUCTURE",
        label: "Infrastructure",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "EDUCATION",
        label: "Education",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "HEALTHCARE",
        label: "Healthcare",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "HOUSING",
        label: "Housing",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "WATER_SUPPLY",
        label: "Water Supply",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "SANITATION",
        label: "Sanitation",
        createdAt: now,
        updatedAt: now,
      },
    ];

    await queryInterface.bulkInsert("projectTypes", projectTypes, { transaction });

    /* =========================
       9. Promoter Types
    ========================= */
    const promoterTypes = [
      {
        Id: genId(),
        name: "CENTRAL_GOVT",
        label: "Central Government",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "STATE_GOVT",
        label: "State Government",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "LOCAL_BODY",
        label: "Local Body",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "PRIVATE_ENTITY",
        label: "Private Entity",
        createdAt: now,
        updatedAt: now,
      },
    ];

    await queryInterface.bulkInsert("promoterTypes", promoterTypes, { transaction });

    /* =========================
       10. Tender Types
    ========================= */
    const tenderTypes = [
      {
        Id: genId(),
        name: "OPEN_TENDER",
        label: "Open Tender",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "LIMITED_TENDER",
        label: "Limited Tender",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "SINGLE_TENDER",
        label: "Single Tender",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "E_TENDER",
        label: "E-Tender",
        createdAt: now,
        updatedAt: now,
      },
    ];

    await queryInterface.bulkInsert("tenderTypes", tenderTypes, { transaction });

    /* =========================
       11. Tender Statuses
    ========================= */
    const tenderStatuses = [
      {
        Id: genId(),
        name: "DRAFT",
        label: "Draft",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "PUBLISHED",
        label: "Published",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "BID_RECEIVED",
        label: "Bid Received",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "UNDER_EVALUATION",
        label: "Under Evaluation",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "AWARDED",
        label: "Awarded",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "CANCELLED",
        label: "Cancelled",
        createdAt: now,
        updatedAt: now,
      },
    ];

    await queryInterface.bulkInsert("tenderStatuses", tenderStatuses, { transaction });

    /* =========================
       12. Line Ministries
    ========================= */
    const lineMinisteries = [
      {
        Id: genId(),
        name: "Ministry of Housing and Urban Affairs",
        label: "MoHUA",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Ministry of Rural Development",
        label: "MoRD",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Ministry of Education",
        label: "MoE",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Ministry of Health and Family Welfare",
        label: "MoHFW",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Ministry of Water Resources",
        label: "MoWR",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Ministry of Road Transport and Highways",
        label: "MoRTH",
        createdAt: now,
        updatedAt: now,
      },
    ];

    await queryInterface.bulkInsert("lineMinisteries", lineMinisteries, { transaction });

    /* =========================
       13. Sectors
    ========================= */
    const sectors = [
      {
        Id: genId(),
        name: "INFRASTRUCTURE",
        label: "INFRA",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "EDUCATION",
        label: "EDU",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "HEALTHCARE",
        label: "HEALTH",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "HOUSING",
        label: "HOUSE",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "WATER_SUPPLY",
        label: "WATER",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "SANITATION",
        label: "SANIT",
        createdAt: now,
        updatedAt: now,
      },
    ];

    await queryInterface.bulkInsert("sectors", sectors, { transaction });

    /* =========================
       14. Land Area Units
    ========================= */
    const landAreaUnits = [
      {
        Id: genId(),
        name: "ACRE",
        label: "Acre",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "HECTARE",
        label: "Hectare",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "SQUARE_METER",
        label: "Square Meter",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "SQUARE_FEET",
        label: "Square Feet",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "BIGHA",
        label: "Bigha",
        createdAt: now,
        updatedAt: now,
      },
    ];

    await queryInterface.bulkInsert("landAreaUnits", landAreaUnits, { transaction });

    // Commit transaction if all inserts succeed
    await transaction.commit();
    } catch (error) {
    // Rollback transaction on any error
    await transaction.rollback();
    throw error;
    }
  },

  async down(queryInterface) {
    // Delete in reverse order (respecting foreign key dependencies)
    await queryInterface.bulkDelete("landAreaUnits", null, {});
    await queryInterface.bulkDelete("sectors", null, {});
    await queryInterface.bulkDelete("lineMinisteries", null, {});
    await queryInterface.bulkDelete("tenderStatuses", null, {});
    await queryInterface.bulkDelete("tenderTypes", null, {});
    await queryInterface.bulkDelete("promoterTypes", null, {});
    await queryInterface.bulkDelete("projectTypes", null, {});
    await queryInterface.bulkDelete("projectSchemes", null, {});
    await queryInterface.bulkDelete("organizationTypes", null, {});
    await queryInterface.bulkDelete("financialYears", null, {});
    await queryInterface.bulkDelete("blocks", null, {});
    await queryInterface.bulkDelete("districts", null, {});
    await queryInterface.bulkDelete("states", null, {});
    await queryInterface.bulkDelete("areaTypes", null, {});
  },
};
