"use strict";

require("dotenv").config();
const jwt = require("jsonwebtoken");
const db = require("../models");

const BASE = process.env.SMOKE_BASE_URL || "http://localhost:3000/api/v1/pms";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const makeToken = (user) =>
  jwt.sign(
    {
      userId: user.Id,
      tokenVersion: user.tokenVersion ?? 1,
    },
    process.env.JWT_SECRET,
    { expiresIn: "1h" }
  );

const request = async (method, path, { token, form, query } = {}) => {
  const url = new URL(`${BASE}${path}`);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v != null && v !== "") url.searchParams.set(k, String(v));
    }
  }

  const headers = { Authorization: `Bearer ${token}` };
  let body;
  if (form) {
    body = new FormData();
    for (const [k, v] of Object.entries(form)) {
      if (v != null) body.append(k, String(v));
    }
  }

  const res = await fetch(url, { method, headers, body });
  const contentType = res.headers.get("content-type") || "";
  const payload = contentType.includes("application/json")
    ? await res.json()
    : { raw: await res.text(), contentType };
  return { status: res.status, payload };
};

(async () => {
  const created = [];

  try {
    const [state, cgo, fy, ministryUser, cgoUser] = await Promise.all([
      db.states.findOne({ attributes: ["Id", "name"], order: [["createdAt", "ASC"]] }),
      db.cgos.findOne({ attributes: ["Id", "name"], order: [["createdAt", "ASC"]] }),
      db.financialYears.findOne({ attributes: ["Id", "value"], order: [["createdAt", "ASC"]] }),
      db.users.findOne({
        attributes: ["Id", "tokenVersion", "stateId", "cgoId"],
        include: [
          {
            model: db.roles,
            as: "role",
            attributes: ["name"],
            where: { name: ["Ministry Admin", "Ministry Agency", "Admin"] },
            required: true,
          },
        ],
      }),
      db.users.findOne({
        attributes: ["Id", "tokenVersion", "stateId", "cgoId"],
        include: [
          {
            model: db.roles,
            as: "role",
            attributes: ["name"],
            where: {
              name: [
                "CGO( Central Government Organization)",
                "CGO Field Officer",
                "CGO District Officer",
                "CGO State Officer",
              ],
            },
            required: true,
          },
        ],
        where: { cgoId: { [db.Sequelize.Op.ne]: null } },
      }),
    ]);

    assert(state && cgo && fy, "missing fixtures");
    assert(ministryUser, "need a ministry/admin user for list-all");
    assert(cgoUser?.cgoId, "need a CGO-role user with cgoId");

    const ministryToken = makeToken(ministryUser);
    const cgoToken = makeToken(cgoUser);

    console.log("actors", {
      ministry: { Id: ministryUser.Id, role: ministryUser.role?.name },
      cgo: {
        Id: cgoUser.Id,
        role: cgoUser.role?.name,
        cgoId: cgoUser.cgoId,
      },
      stateId: state.Id,
      cgoId: cgo.Id,
      actorCgoId: cgoUser.cgoId,
      fy: fy.Id,
    });

    const entities = [
      {
        key: "cfiReturns",
        createPath: "/finance-admin/cfiReturns",
        patchPath: (id) => `/finance-admin/cfiReturns/${id}`,
        listPath: "/finance-admin/cfiReturns/list",
        listAllPath: "/finance-admin/cfiReturns/list-all",
        dateField: "returnDate",
      },
      {
        key: "cgoCentralRelease",
        createPath: "/finance-admin/cgoCentralRelease",
        patchPath: (id) => `/finance-admin/cgoCentralRelease/${id}`,
        listPath: "/finance-admin/cgoCentralRelease/list",
        listAllPath: "/finance-admin/cgoCentralRelease/list-all",
        dateField: "releaseDate",
      },
      {
        key: "interestRemit",
        createPath: "/finance-admin/interestRemit",
        patchPath: (id) => `/finance-admin/interestRemit/${id}`,
        listPath: "/finance-admin/interestRemit/list",
        listAllPath: "/finance-admin/interestRemit/list-all",
        dateField: "remittanceDate",
      },
    ];

    for (const entity of entities) {
      const stamp = `HTTP-SMOKE-${entity.key}-${Date.now()}`;

      // reject both
      const both = await request("POST", entity.createPath, {
        token: ministryToken,
        form: {
          amount: "10",
          [entity.dateField]: "2026-09-22",
          stateId: state.Id,
          cgoId: cgo.Id,
          sanctionNo: stamp,
          financialYear: fy.Id,
        },
      });
      assert(both.status === 400, `${entity.key} both should 400, got ${both.status}`);

      // create state-scoped
      const createState = await request("POST", entity.createPath, {
        token: ministryToken,
        form: {
          amount: "101",
          [entity.dateField]: "2026-09-22",
          stateId: state.Id,
          sanctionNo: `${stamp}-STATE`,
          financialYear: fy.Id,
          remarks: "http smoke state",
        },
      });
      assert(
        createState.status === 200 || createState.status === 201,
        `${entity.key} create state failed: ${createState.status} ${JSON.stringify(createState.payload)}`
      );
      const stateRow =
        createState.payload?.data || createState.payload?.doc || createState.payload;
      const stateId = stateRow?.Id || stateRow?.id;
      assert(stateId, `${entity.key} missing created state id`);
      created.push({ entity: entity.key, id: stateId });
      assert(stateRow.stateId === state.Id, `${entity.key} create stateId`);
      assert(!stateRow.cgoId, `${entity.key} create state should clear cgoId`);

      // create cgo-scoped (use actor cgo for scoped list testing)
      const targetCgoId = cgoUser.cgoId;
      const createCgo = await request("POST", entity.createPath, {
        token: ministryToken,
        form: {
          amount: "202",
          [entity.dateField]: "2026-09-22",
          cgoId: targetCgoId,
          sanctionNo: `${stamp}-CGO`,
          financialYear: fy.Id,
          remarks: "http smoke cgo",
        },
      });
      assert(
        createCgo.status === 200 || createCgo.status === 201,
        `${entity.key} create cgo failed: ${createCgo.status} ${JSON.stringify(createCgo.payload)}`
      );
      const cgoRow = createCgo.payload?.data || createCgo.payload?.doc || createCgo.payload;
      const cgoRowId = cgoRow?.Id || cgoRow?.id;
      assert(cgoRowId, `${entity.key} missing created cgo id`);
      created.push({ entity: entity.key, id: cgoRowId });
      assert(cgoRow.cgoId === targetCgoId, `${entity.key} create cgoId`);
      assert(!cgoRow.stateId, `${entity.key} create cgo should clear stateId`);

      // patch
      const patch = await request("PATCH", entity.patchPath(cgoRowId), {
        token: ministryToken,
        form: { amount: "203", remarks: "http smoke patched" },
      });
      assert(
        patch.status === 200 || patch.status === 201,
        `${entity.key} patch failed: ${patch.status} ${JSON.stringify(patch.payload)}`
      );

      // list-all filter by cgoId
      const listAllCgo = await request("GET", entity.listAllPath, {
        token: ministryToken,
        query: { page: 1, size: 50, cgoId: targetCgoId, search: `${stamp}-CGO` },
      });
      assert(listAllCgo.status === 200, `${entity.key} list-all cgo filter ${listAllCgo.status}`);
      const allRows =
        listAllCgo.payload?.data ||
        listAllCgo.payload?.docs ||
        listAllCgo.payload?.result ||
        [];
      assert(Array.isArray(allRows), `${entity.key} list-all should return array`);
      assert(
        allRows.every((r) => r.cgoId === targetCgoId),
        `${entity.key} list-all cgo filter applied`
      );
      assert(
        allRows.some((r) => r.Id === cgoRowId && r.cgo?.Id === targetCgoId),
        `${entity.key} list-all joins cgo`
      );

      // list-all filter by stateId
      const listAllState = await request("GET", entity.listAllPath, {
        token: ministryToken,
        query: { page: 1, size: 50, stateId: state.Id, search: `${stamp}-STATE` },
      });
      assert(listAllState.status === 200, `${entity.key} list-all state filter`);
      const stateRows =
        listAllState.payload?.data ||
        listAllState.payload?.docs ||
        listAllState.payload?.result ||
        [];
      assert(
        stateRows.every((r) => r.stateId === state.Id),
        `${entity.key} list-all state filter applied`
      );

      // scoped list as CGO actor — should only see own cgoId rows
      const scoped = await request("GET", entity.listPath, {
        token: cgoToken,
        query: { page: 1, size: 50, search: stamp },
      });
      assert(
        scoped.status === 200,
        `${entity.key} scoped list failed: ${scoped.status} ${JSON.stringify(scoped.payload)}`
      );
      const scopedRows =
        scoped.payload?.data || scoped.payload?.docs || scoped.payload?.result || [];
      assert(
        scopedRows.every((r) => r.cgoId === targetCgoId),
        `${entity.key} scoped list uses actor cgoId`
      );
      assert(
        scopedRows.some((r) => r.Id === cgoRowId),
        `${entity.key} scoped list includes created cgo row`
      );
      assert(
        !scopedRows.some((r) => r.Id === stateId),
        `${entity.key} scoped list excludes state row`
      );

      console.log(`OK ${entity.key}`, {
        stateId,
        cgoRowId,
        listAllCgoCount: allRows.length,
        scopedCount: scopedRows.length,
      });
    }

    console.log("HTTP ALL CHECKS PASSED");
  } catch (err) {
    console.error("HTTP SMOKE FAILED:", err.message);
    console.error(err);
    process.exitCode = 1;
  } finally {
    for (const row of created) {
      if (row.entity === "cfiReturns") {
        await db.cfiReturns.destroy({ where: { Id: row.id } }).catch(() => {});
        await db.attachments
          .destroy({ where: { entityId: row.id, entityType: "CFI_RETURNS" } })
          .catch(() => {});
      } else if (row.entity === "cgoCentralRelease") {
        await db.cgoCentralRelease.destroy({ where: { Id: row.id } }).catch(() => {});
        await db.attachments
          .destroy({ where: { entityId: row.id, entityType: "CGO_CENTRAL_RELEASE" } })
          .catch(() => {});
      } else if (row.entity === "interestRemit") {
        await db.interestRemit.destroy({ where: { Id: row.id } }).catch(() => {});
        await db.attachments
          .destroy({ where: { entityId: row.id, entityType: "INTEREST_REMIT" } })
          .catch(() => {});
      }
    }
    await db.sequelize.close();
  }
})();
