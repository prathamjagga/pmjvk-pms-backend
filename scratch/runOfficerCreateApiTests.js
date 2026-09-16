require("dotenv").config();
const fs = require("fs");

const BASE = "http://127.0.0.1:3000/api/v1/pms";
const ADMIN = fs.readFileSync("scripts/TOKEN_ADMIN.txt", "utf8").trim();
const SA = fs.readFileSync("scripts/TOKEN_STATE_AGENCY.txt", "utf8").trim();
const STATE = "0ca16feeb329493";
const DISTRICT = "c6f588499cba43c";
const FO_ROLE = "dbp0oigty4gkyfi";
const DO_ROLE = "n0247wepptbza2k";
const phone = () => "9" + String(Math.floor(Math.random() * 1e9)).padStart(9, "0");

async function call(name, method, url, token, body) {
  const headers = {
    Authorization: "Bearer " + token,
    "x-client": "mobile",
    "Content-Type": "application/json",
  };
  const res = await fetch(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = text;
  }
  const who = token === ADMIN ? "ADMIN" : "STATE_AGENCY";
  const curl = [
    `curl -sS -X ${method}`,
    `-H "Authorization: Bearer <${who}_TOKEN>"`,
    `-H "x-client: mobile"`,
    `-H "Content-Type: application/json"`,
    ...(body ? [`-d '${JSON.stringify(body)}'`] : []),
    `"${url}"`,
  ].join(" \\\n  ");
  return { name, curl, httpStatus: res.status, response: parsed };
}

(async () => {
  const foPhone = phone();
  const doPhone = phone();
  const r8 = await call("8) create FO", "POST", `${BASE}/user/`, SA, {
    firstName: "TestFO",
    lastName: "ApiCreate",
    phoneNumber: foPhone,
    roleId: FO_ROLE,
    stateId: STATE,
    districtId: DISTRICT,
  });
  const r9 = await call("9) create DO", "POST", `${BASE}/user/`, SA, {
    firstName: "TestDO",
    lastName: "ApiCreate",
    phoneNumber: doPhone,
    roleId: DO_ROLE,
    stateId: STATE,
    districtId: DISTRICT,
  });
  const r10 = await call(
    "10) getAllUsers ApiCreate",
    "GET",
    `${BASE}/user/getAllUsers?officer=true&page=1&size=20&search=ApiCreate`,
    ADMIN
  );
  if (r10.response?.data?.data) {
    r10.response.data.data = r10.response.data.data.map((u) => ({
      Id: u.Id,
      name: u.name,
      roleName: u.roleName,
      totalAssignedUnits: u.totalAssignedUnits,
      totalAssignableUnits: u.totalAssignableUnits,
      totalUnassignedUnits: u.totalUnassignedUnits,
      totalUnitsInDistrict: u.totalUnitsInDistrict,
    }));
  }
  const out = {
    foPhone,
    doPhone,
    foId: r8.response?.data?.Id,
    doId: r9.response?.data?.Id,
    results: [r8, r9, r10],
  };
  fs.writeFileSync(
    "scripts/officer-assignment-create-run.json",
    JSON.stringify(out, null, 2)
  );
  console.log(JSON.stringify(out, null, 2));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
