require("dotenv").config();
const fs = require("fs");
const path = require("path");

const BASE = "http://127.0.0.1:3000/api/v1/pms";
const ADMIN = fs.readFileSync(path.join(__dirname, "TOKEN_ADMIN.txt"), "utf8").trim();
const SA = fs.readFileSync(path.join(__dirname, "TOKEN_STATE_AGENCY.txt"), "utf8").trim();

const FO_EXPLICIT = "qbpqgd56i2ug40n";
const FO_MAP = "0inxsl4qlb30uoc";
const FO_AUTO = "i188yzgmk89y70q";
const P1 = "47e57d3ec44041a";
const P2 = "41e6cfae91dd453";
const U1 = "6b5987cb79c742a";
const U2 = "856c76a1361c49c";
const DISTRICT = "c6f588499cba43c";
const STATE = "0ca16feeb329493";
const FO_ROLE = "dbp0oigty4gkyfi";
const DO_ROLE = "n0247wepptbza2k";
const stamp = Date.now().toString().slice(-6);

const results = [];

async function call(name, { method = "GET", url, token, body }) {
  const headers = {
    Authorization: `Bearer ${token}`,
    "x-client": "mobile",
    "Content-Type": "application/json",
  };
  const curlParts = [
    `curl -sS -X ${method}`,
    `-H "Authorization: Bearer <${token === ADMIN ? "ADMIN" : "STATE_AGENCY"}_TOKEN>"`,
    `-H "x-client: mobile"`,
    `-H "Content-Type: application/json"`,
  ];
  if (body !== undefined) {
    curlParts.push(`-d '${JSON.stringify(body)}'`);
  }
  curlParts.push(`"${url}"`);

  let responseText = "";
  let status = 0;
  try {
    const res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    status = res.status;
    responseText = await res.text();
  } catch (e) {
    status = 0;
    responseText = `${e}\nCause: ${e.cause || ""}`;
  }

  let parsed = responseText;
  try {
    parsed = JSON.parse(responseText);
  } catch {
    /* keep raw */
  }

  // Trim huge assignment arrays in responses for readability
  if (parsed && typeof parsed === "object" && parsed.data) {
    const d = parsed.data;
    if (Array.isArray(d.assignments) && d.assignments.length > 5) {
      d.assignments = {
        _truncated: true,
        length: d.assignments.length,
        sample: d.assignments.slice(0, 3),
      };
    }
    if (Array.isArray(d.projectIds) && d.projectIds.length > 20) {
      d.projectIds = {
        _truncated: true,
        length: d.projectIds.length,
        sample: d.projectIds.slice(0, 5),
      };
    }
    if (Array.isArray(d.data) && name.includes("assignable-units")) {
      parsed.data = {
        projectId: d.projectId,
        count: d.data.length,
        sample: d.data.slice(0, 3),
      };
    }
  }

  const entry = {
    name,
    curl: curlParts.join(" \\\n  "),
    httpStatus: status,
    response: parsed,
  };
  results.push(entry);
  console.log(`\n===== ${name} =====`);
  console.log("HTTP", status);
  console.log(JSON.stringify(parsed, null, 2).slice(0, 4000));
}

(async () => {
  await call("0) assignable-units", {
    url: `${BASE}/project/assignable-units?projectId=${P1}`,
    token: ADMIN,
  });

  await call("1) assign-officer explicit projectIds", {
    method: "POST",
    url: `${BASE}/project/assign-officer`,
    token: ADMIN,
    body: {
      userId: FO_EXPLICIT,
      projectIds: [P1, P2],
      remarks: "e2e explicit projects all units",
    },
  });

  await call("2) assign-officer with projectsToUnits", {
    method: "POST",
    url: `${BASE}/project/assign-officer`,
    token: ADMIN,
    body: {
      userId: FO_MAP,
      projectIds: [P1, P2],
      projectsToUnits: { [P1]: [U1, U2] },
      remarks: "e2e map: P1 two units only",
    },
  });

  await call("3) assign-officer auto-scope (State Agency)", {
    method: "POST",
    url: `${BASE}/project/assign-officer`,
    token: SA,
    body: {
      userId: FO_AUTO,
      remarks: "e2e auto-scope district FO",
    },
  });

  await call("4) assign-officer no projectIds with Admin (expect skipped)", {
    method: "POST",
    url: `${BASE}/project/assign-officer`,
    token: ADMIN,
    body: {
      userId: FO_AUTO,
      remarks: "should skip for admin actor",
    },
  });

  await call("5) getAllUsers officer=true", {
    url: `${BASE}/user/getAllUsers?officer=true&page=1&size=100&districtId=${DISTRICT}`,
    token: ADMIN,
  });

  // filter getAllUsers response to our users
  const last = results[results.length - 1];
  if (last.response?.data?.data) {
    const ids = new Set([FO_EXPLICIT, FO_MAP, FO_AUTO]);
    last.response = {
      ...last.response,
      data: {
        ...last.response.data,
        data: last.response.data.data
          .filter((u) => ids.has(u.Id))
          .map((u) => ({
            Id: u.Id,
            name: u.name,
            roleName: u.roleName,
            totalAssignedUnits: u.totalAssignedUnits,
            totalUnitsInDistrict: u.totalUnitsInDistrict,
            totalUnitsInState: u.totalUnitsInState,
            totalAssignableUnits: u.totalAssignableUnits,
            totalUnassignedUnits: u.totalUnassignedUnits,
            totalUnitsInDistrictFieldOfficerUnassigned:
              u.totalUnitsInDistrictFieldOfficerUnassigned,
          })),
        _note: "response truncated to the 3 test FO users",
      },
    };
  }

  await call("6) list-by-role fieldOfficerAssigned=0", {
    url: `${BASE}/project/list-by-role?page=1&limit=3&districtId=${DISTRICT}&fieldOfficerAssigned=0&bypassCache=true&onlyIncludeGeoTagEligibleProjects=true`,
    token: ADMIN,
  });

  await call("7) list-by-role fieldOfficerAssigned=1", {
    url: `${BASE}/project/list-by-role?page=1&limit=3&districtId=${DISTRICT}&fieldOfficerAssigned=1&bypassCache=true&onlyIncludeGeoTagEligibleProjects=true`,
    token: ADMIN,
  });

  // slim list responses
  for (const idx of [results.length - 2, results.length - 1]) {
    const r = results[idx];
    const rows = r.response?.data?.data || r.response?.data || [];
    if (Array.isArray(rows)) {
      r.response = {
        statusCode: r.response.statusCode,
        statusMessage: r.response.statusMessage,
        data: {
          total: r.response?.data?.total ?? r.response?.data?.pagination?.total,
          page: r.response?.data?.page ?? r.response?.data?.pagination?.page,
          sample: rows.slice(0, 3).map((p) => ({
            Id: p.Id,
            projectUniqueId: p.projectUniqueId,
            projectName: p.projectName,
          })),
          _note: "sample of first 3 rows",
        },
      };
    }
  }

  const foPhone = `9${stamp}${String(Math.floor(Math.random() * 1000)).padStart(3, "0")}`.slice(0, 10);
  const doPhone = `9${stamp}${String(Math.floor(Math.random() * 1000)).padStart(3, "0")}`.slice(0, 10);

  await call("8) create FO via API (State Agency) — expect no auto-assign", {
    method: "POST",
    url: `${BASE}/user/`,
    token: SA,
    body: {
      firstName: "TestFO",
      lastName: `Api${stamp}`,
      phoneNumber: foPhone,
      roleId: FO_ROLE,
      stateId: STATE,
      districtId: DISTRICT,
    },
  });

  await call("9) create DO via API (State Agency) — expect auto-assign", {
    method: "POST",
    url: `${BASE}/user/`,
    token: SA,
    body: {
      firstName: "TestDO",
      lastName: `Api${stamp}`,
      phoneNumber: doPhone,
      roleId: DO_ROLE,
      stateId: STATE,
      districtId: DISTRICT,
    },
  });

  const createdDoId = results[results.length - 1]?.response?.data?.Id;
  await call("10) getAllUsers for created DO", {
    url: `${BASE}/user/getAllUsers?officer=true&page=1&size=20&search=Api${stamp}`,
    token: ADMIN,
  });
  if (results[results.length - 1].response?.data?.data) {
    results[results.length - 1].response = {
      ...results[results.length - 1].response,
      data: {
        ...results[results.length - 1].response.data,
        data: results[results.length - 1].response.data.data.map((u) => ({
          Id: u.Id,
          name: u.name,
          roleName: u.roleName,
          totalAssignedUnits: u.totalAssignedUnits,
          totalAssignableUnits: u.totalAssignableUnits,
          totalUnassignedUnits: u.totalUnassignedUnits,
        })),
      },
    };
  }

  // also check FO created assignment count via DB-less: getAllUsers filter by phone search won't work encrypted
  if (results[results.length - 3]?.response?.data?.Id) {
    // noop
  }

  const outPath = path.join(__dirname, "officer-assignment-api-run.json");
  fs.writeFileSync(outPath, JSON.stringify({ createdDoId, foPhone, doPhone, results }, null, 2));
  console.log("\nWrote", outPath);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
