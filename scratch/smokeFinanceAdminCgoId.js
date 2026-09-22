"use strict";

require("dotenv").config();
const db = require("../models");
const financeAdminService = require("../services/financeAdminService");

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const summarize = (row) => ({
  Id: row.Id,
  stateId: row.stateId || null,
  cgoId: row.cgoId || null,
  state: row.state?.name || null,
  cgo: row.cgo?.name || null,
  amount: row.amount,
  sanctionNo: row.sanctionNo || null,
});

(async () => {
  const createdIds = {
    cfiReturns: [],
    cgoCentralRelease: [],
    interestRemit: [],
  };

  try {
    const [state, cgo, fy, actor] = await Promise.all([
      db.states.findOne({ attributes: ["Id", "name"], order: [["createdAt", "ASC"]] }),
      db.cgos.findOne({ attributes: ["Id", "name"], order: [["createdAt", "ASC"]] }),
      db.financialYears.findOne({ attributes: ["Id", "value"], order: [["createdAt", "ASC"]] }),
      db.users.findOne({ attributes: ["Id"], order: [["createdAt", "ASC"]] }),
    ]);

    assert(state, "Need at least one state");
    assert(cgo, "Need at least one cgo");
    assert(fy, "Need at least one financial year");
    assert(actor, "Need at least one user");

    console.log("fixtures", {
      stateId: state.Id,
      stateName: state.name,
      cgoId: cgo.Id,
      cgoName: cgo.name,
      financialYear: fy.Id,
      actorId: actor.Id,
    });

    // ── validation: both / neither ─────────────────────────────────
    let failed = false;
    try {
      await financeAdminService.createCfiReturn({
        payload: {
          amount: 1,
          financialYear: fy.Id,
          stateId: state.Id,
          cgoId: cgo.Id,
        },
        actorId: actor.Id,
      });
    } catch (e) {
      failed = e.statusCode === 400;
    }
    assert(failed, "createCfiReturn should reject both stateId and cgoId");

    failed = false;
    try {
      await financeAdminService.createCfiReturn({
        payload: { amount: 1, financialYear: fy.Id },
        actorId: actor.Id,
      });
    } catch (e) {
      failed = e.statusCode === 400;
    }
    assert(failed, "createCfiReturn should reject neither stateId nor cgoId");

    // ── CFI Returns ────────────────────────────────────────────────
    const cfiState = await financeAdminService.createCfiReturn({
      payload: {
        amount: 1111,
        returnDate: "2026-09-22",
        stateId: state.Id,
        sanctionNo: "SMOKE-CFI-STATE",
        remarks: "smoke state",
        financialYear: fy.Id,
      },
      actorId: actor.Id,
    });
    createdIds.cfiReturns.push(cfiState.Id);
    assert(cfiState.stateId === state.Id && !cfiState.cgoId, "cfi state create");

    const cfiCgo = await financeAdminService.createCfiReturn({
      payload: {
        amount: 2222,
        returnDate: "2026-09-22",
        cgoId: cgo.Id,
        sanctionNo: "SMOKE-CFI-CGO",
        remarks: "smoke cgo",
        financialYear: fy.Id,
      },
      actorId: actor.Id,
    });
    createdIds.cfiReturns.push(cfiCgo.Id);
    assert(cfiCgo.cgoId === cgo.Id && !cfiCgo.stateId, "cfi cgo create");

    const cfiPatched = await financeAdminService.updateCfiReturn({
      id: cfiCgo.Id,
      payload: { amount: 2223, remarks: "smoke cgo patched" },
      actorId: actor.Id,
    });
    assert(Number(cfiPatched.amount) === 2223, "cfi patch amount");
    assert(cfiPatched.cgoId === cgo.Id && !cfiPatched.stateId, "cfi patch keeps cgo");

    const cfiSwitched = await financeAdminService.updateCfiReturn({
      id: cfiCgo.Id,
      payload: { stateId: state.Id },
      actorId: actor.Id,
    });
    assert(cfiSwitched.stateId === state.Id && !cfiSwitched.cgoId, "cfi switch to state");

    await financeAdminService.updateCfiReturn({
      id: cfiCgo.Id,
      payload: { cgoId: cgo.Id },
      actorId: actor.Id,
    });

    const cfiByState = await financeAdminService.listCfiReturns({
      page: 1,
      size: 50,
      stateId: state.Id,
      search: "SMOKE-CFI",
    });
    assert(
      cfiByState.data.every((r) => r.stateId === state.Id),
      "cfi list stateId filter"
    );
    assert(
      cfiByState.data.some((r) => r.Id === cfiState.Id),
      "cfi list includes state row"
    );
    assert(
      cfiByState.data.every((r) => r.state || r.stateId),
      "cfi list has state join"
    );

    const cfiByCgo = await financeAdminService.listCfiReturns({
      page: 1,
      size: 50,
      cgoId: cgo.Id,
      search: "SMOKE-CFI",
    });
    assert(
      cfiByCgo.data.every((r) => r.cgoId === cgo.Id),
      "cfi list cgoId filter"
    );
    assert(
      cfiByCgo.data.some((r) => r.Id === cfiCgo.Id && r.cgo?.name),
      "cfi list joins cgo"
    );

    // ── CGO Central Release ────────────────────────────────────────
    const cgoState = await financeAdminService.createCgoCentralRelease({
      payload: {
        amount: 3333,
        releaseDate: "2026-09-22",
        stateId: state.Id,
        sanctionNo: "SMOKE-CGO-STATE",
        remarks: "smoke state",
        financialYear: fy.Id,
      },
      actorId: actor.Id,
    });
    createdIds.cgoCentralRelease.push(cgoState.Id);

    const cgoCgo = await financeAdminService.createCgoCentralRelease({
      payload: {
        amount: 4444,
        releaseDate: "2026-09-22",
        cgoId: cgo.Id,
        sanctionNo: "SMOKE-CGO-CGO",
        remarks: "smoke cgo",
        financialYear: fy.Id,
      },
      actorId: actor.Id,
    });
    createdIds.cgoCentralRelease.push(cgoCgo.Id);
    assert(cgoCgo.cgoId === cgo.Id && !cgoCgo.stateId, "cgo central cgo create");

    const cgoPatched = await financeAdminService.updateCgoCentralRelease({
      id: cgoCgo.Id,
      payload: { amount: 4445 },
      actorId: actor.Id,
    });
    assert(Number(cgoPatched.amount) === 4445, "cgo central patch");

    const cgoByCgo = await financeAdminService.listCgoCentralReleases({
      page: 1,
      size: 50,
      cgoId: cgo.Id,
      search: "SMOKE-CGO",
    });
    assert(
      cgoByCgo.data.every((r) => r.cgoId === cgo.Id),
      "cgo central cgoId filter"
    );
    assert(
      cgoByCgo.data.some((r) => r.Id === cgoCgo.Id && r.cgo?.Id === cgo.Id),
      "cgo central joins cgo"
    );

    // ── Interest Remit ─────────────────────────────────────────────
    const irState = await financeAdminService.createInterestRemit({
      payload: {
        amount: 5555,
        remittanceDate: "2026-09-22",
        stateId: state.Id,
        sanctionNo: "SMOKE-IR-STATE",
        remarks: "smoke state",
        financialYear: fy.Id,
      },
      actorId: actor.Id,
    });
    createdIds.interestRemit.push(irState.Id);
    assert(irState.state?.Id === state.Id || irState.stateId === state.Id, "ir state create+join");
    assert(!irState.cgoId, "ir state has no cgoId");

    const irCgo = await financeAdminService.createInterestRemit({
      payload: {
        amount: 6666,
        remittanceDate: "2026-09-22",
        cgoId: cgo.Id,
        sanctionNo: "SMOKE-IR-CGO",
        remarks: "smoke cgo",
        financialYear: fy.Id,
      },
      actorId: actor.Id,
    });
    createdIds.interestRemit.push(irCgo.Id);
    assert(irCgo.cgo?.Id === cgo.Id || irCgo.cgoId === cgo.Id, "ir cgo create+join");
    assert(!irCgo.stateId, "ir cgo has no stateId");

    const irPatched = await financeAdminService.updateInterestRemit({
      id: irCgo.Id,
      payload: { remarks: "smoke cgo patched" },
      actorId: actor.Id,
    });
    assert(irPatched.remarks === "smoke cgo patched", "ir patch");
    assert(irPatched.cgoId === cgo.Id, "ir patch keeps cgo");

    const irByCgo = await financeAdminService.listInterestRemits({
      page: 1,
      size: 50,
      cgoId: cgo.Id,
      search: "SMOKE-IR",
    });
    assert(
      irByCgo.data.every((r) => r.cgoId === cgo.Id),
      "ir cgoId filter"
    );
    assert(
      irByCgo.data.some((r) => r.Id === irCgo.Id && r.cgo?.name),
      "ir list joins cgo"
    );

    console.log("OK samples", {
      cfiState: summarize(cfiState),
      cfiCgo: summarize(await db.cfiReturns.findByPk(cfiCgo.Id, {
        include: [
          { model: db.states, as: "state", attributes: ["Id", "name"] },
          { model: db.cgos, as: "cgo", attributes: ["Id", "name"] },
        ],
      }).then((r) => r.toJSON())),
      cgoCgo: summarize(cgoCgo),
      irCgo: summarize(irCgo),
      listCounts: {
        cfiByState: cfiByState.data.length,
        cfiByCgo: cfiByCgo.data.length,
        cgoByCgo: cgoByCgo.data.length,
        irByCgo: irByCgo.data.length,
      },
    });

    console.log("ALL CHECKS PASSED");
  } catch (err) {
    console.error("SMOKE FAILED:", err.message);
    console.error(err);
    process.exitCode = 1;
  } finally {
    // cleanup smoke rows
    for (const id of createdIds.cfiReturns) {
      await db.cfiReturns.destroy({ where: { Id: id } }).catch(() => {});
      await db.attachments.destroy({
        where: { entityId: id, entityType: "CFI_RETURNS" },
      }).catch(() => {});
    }
    for (const id of createdIds.cgoCentralRelease) {
      await db.cgoCentralRelease.destroy({ where: { Id: id } }).catch(() => {});
      await db.attachments.destroy({
        where: { entityId: id, entityType: "CGO_CENTRAL_RELEASE" },
      }).catch(() => {});
    }
    for (const id of createdIds.interestRemit) {
      await db.interestRemit.destroy({ where: { Id: id } }).catch(() => {});
      await db.attachments.destroy({
        where: { entityId: id, entityType: "INTEREST_REMIT" },
      }).catch(() => {});
    }
    await db.sequelize.close();
  }
})();
