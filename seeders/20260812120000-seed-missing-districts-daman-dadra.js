"use strict";

/**
 * Seeds missing districts for two active UTs that had zero districts,
 * causing the District dropdown to appear broken (Case III bug fix).
 *
 * States affected:
 *  - DAMAN AND DIU        (Id: c8ed79a4e9fc497)  → DAMAN, DIU
 *  - DADRA AND NAGAR HAVELI (Id: 1f3b5de74eef401) → DADRA AND NAGAR HAVELI
 */

module.exports = {
  async up(queryInterface) {
    const now = new Date();

    const rows = [
      // ── DAMAN AND DIU ────────────────────────────────────────────────
      {
        Id:           "da4a1c8ed79a001",
        name:         "DAMAN",
        districtName: "DAMAN",
        stateId:      "c8ed79a4e9fc497",
        districtCode: "1",
        distCode:     "1",
        distCodeOld:  null,
        stateCode:    "25",
        isDeleted:    false,
        type:         "5",
        adpCode:      null,
        lat:          null,
        lng:          null,
        totalMinorityPopulation:   null,
        totalMinorityPercentage:   null,
        muslimsPopulation:         null,
        christiansPopulation:      null,
        sikhsPopulation:           null,
        buddhistsPopulation:       null,
        jainsPopulation:           null,
        createdAt: now,
        updatedAt: now,
      },
      {
        Id:           "d14c8ed79a4f002",
        name:         "DIU",
        districtName: "DIU",
        stateId:      "c8ed79a4e9fc497",
        districtCode: "2",
        distCode:     "2",
        distCodeOld:  null,
        stateCode:    "25",
        isDeleted:    false,
        type:         "5",
        adpCode:      null,
        lat:          null,
        lng:          null,
        totalMinorityPopulation:   null,
        totalMinorityPercentage:   null,
        muslimsPopulation:         null,
        christiansPopulation:      null,
        sikhsPopulation:           null,
        buddhistsPopulation:       null,
        jainsPopulation:           null,
        createdAt: now,
        updatedAt: now,
      },

      // ── DADRA AND NAGAR HAVELI ───────────────────────────────────────
      {
        Id:           "dad1f3b5de00001",
        name:         "DADRA AND NAGAR HAVELI",
        districtName: "DADRA AND NAGAR HAVELI",
        stateId:      "1f3b5de74eef401",
        districtCode: "1",
        distCode:     "1",
        distCodeOld:  null,
        stateCode:    "26",
        isDeleted:    false,
        type:         "5",
        adpCode:      null,
        lat:          null,
        lng:          null,
        totalMinorityPopulation:   null,
        totalMinorityPercentage:   null,
        muslimsPopulation:         null,
        christiansPopulation:      null,
        sikhsPopulation:           null,
        buddhistsPopulation:       null,
        jainsPopulation:           null,
        createdAt: now,
        updatedAt: now,
      },
    ];

    // Idempotent: only insert rows whose Id does not already exist
    for (const row of rows) {
      const [, created] = await queryInterface.sequelize.query(
        `INSERT INTO districts ("Id", name, "districtName", "stateId", "districtCode", "distCode",
          "distCodeOld", "stateCode", "isDeleted", type, "adpCode", lat, lng,
          "totalMinorityPopulation", "totalMinorityPercentage",
          "muslimsPopulation", "christiansPopulation", "sikhsPopulation",
          "buddhistsPopulation", "jainsPopulation", "createdAt", "updatedAt")
         VALUES (:Id, :name, :districtName, :stateId, :districtCode, :distCode,
          :distCodeOld, :stateCode, :isDeleted, :type, :adpCode, :lat, :lng,
          :totalMinorityPopulation, :totalMinorityPercentage,
          :muslimsPopulation, :christiansPopulation, :sikhsPopulation,
          :buddhistsPopulation, :jainsPopulation, :createdAt, :updatedAt)
         ON CONFLICT ("Id") DO NOTHING`,
        { replacements: row }
      );
    }

    console.log("Seeded districts: DAMAN, DIU, DADRA AND NAGAR HAVELI");
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(
      `DELETE FROM districts WHERE "Id" IN ('da4a1c8ed79a001', 'd14c8ed79a4f002', 'dad1f3b5de00001')`
    );
  },
};
