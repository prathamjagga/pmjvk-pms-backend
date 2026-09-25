"use strict";

require("dotenv").config();
const db = require("../models");
const utils = require("../utils/generateUniqueId");

const CGO_ID = "5dmvchjtnyykmli"; // Kendriya Vidyalay Sangathan
const FY_ID = "f94b86ae962ebbc"; // 2024-25

const pad = (n, w = 3) => String(n).padStart(w, "0");

/** FY 2024-25 dates: Apr 2024 – Mar 2025 */
const dateInFy = (i) => {
  const monthOffset = i % 12;
  const day = (i % 28) + 1;
  const year = monthOffset <= 8 ? 2024 : 2025;
  const month = ((monthOffset + 3) % 12) + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
};

(async () => {
  const cgo = await db.cgos.findByPk(CGO_ID, { attributes: ["Id", "name"] });
  const fy = await db.financialYears.findByPk(FY_ID, { attributes: ["Id", "value"] });
  if (!cgo) throw new Error("CGO not found");
  if (!fy) throw new Error("Financial year not found");

  const t = await db.sequelize.transaction();
  try {
    const cfiRows = [];
    for (let i = 1; i <= 100; i++) {
      cfiRows.push({
        Id: utils.genrateUUI(),
        amount: (1000 + i * 37.5).toFixed(4),
        returnDate: dateInFy(i),
        stateId: null,
        cgoId: CGO_ID,
        sanctionNo: `DUMMY-CFI-KVS-2024-25-${pad(i)}`,
        remarks: `Dummy CFI return #${i} for Kendriya Vidyalay Sangathan (2024-25)`,
        financialYear: FY_ID,
        createdBy: null,
        updatedBy: null,
      });
    }

    const releaseRows = [];
    for (let i = 1; i <= 70; i++) {
      releaseRows.push({
        Id: utils.genrateUUI(),
        amount: (5000 + i * 125.25).toFixed(4),
        releaseDate: dateInFy(i + 3),
        stateId: null,
        cgoId: CGO_ID,
        cgoType: null,
        sanctionNo: `DUMMY-CCR-KVS-2024-25-${pad(i)}`,
        remarks: `Dummy CGO central release #${i} for Kendriya Vidyalay Sangathan (2024-25)`,
        financialYear: FY_ID,
        createdBy: null,
        updatedBy: null,
      });
    }

    await db.cfiReturns.bulkCreate(cfiRows, { transaction: t });
    await db.cgoCentralRelease.bulkCreate(releaseRows, { transaction: t });
    await t.commit();

    const [cfiCount] = await db.sequelize.query(
      `SELECT COUNT(*)::int AS n FROM "cfiReturns"
       WHERE "cgoId" = :cgoId AND "financialYear" = :fy
         AND "sanctionNo" LIKE 'DUMMY-CFI-KVS-2024-25-%'`,
      {
        replacements: { cgoId: CGO_ID, fy: FY_ID },
        type: db.Sequelize.QueryTypes.SELECT,
      }
    );
    const [relCount] = await db.sequelize.query(
      `SELECT COUNT(*)::int AS n FROM "cgoCentralRelease"
       WHERE "cgoId" = :cgoId AND "financialYear" = :fy
         AND "sanctionNo" LIKE 'DUMMY-CCR-KVS-2024-25-%'`,
      {
        replacements: { cgoId: CGO_ID, fy: FY_ID },
        type: db.Sequelize.QueryTypes.SELECT,
      }
    );

    console.log(
      JSON.stringify(
        {
          ok: true,
          cgo: cgo.name,
          cgoId: CGO_ID,
          financialYear: fy.value,
          financialYearId: FY_ID,
          created: {
            cfiReturns: cfiRows.length,
            cgoCentralRelease: releaseRows.length,
          },
          verifiedDummyCounts: {
            cfiReturns: cfiCount.n,
            cgoCentralRelease: relCount.n,
          },
        },
        null,
        2
      )
    );

    await db.sequelize.close();
  } catch (e) {
    await t.rollback();
    throw e;
  }
})().catch(async (e) => {
  console.error("FAILED", e.message || e);
  if (e.stack) console.error(e.stack);
  try {
    await db.sequelize.close();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
