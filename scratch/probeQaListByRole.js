const token = process.env.QA_TOKEN;
if (!token) {
  console.error("QA_TOKEN missing");
  process.exit(1);
}

const base = "http://49.249.23.234/api/v1/pms/project/list-by-role";
const queries = [
  "page=1&search=WBDW20132881",
  "page=1&search=WBDW20132881&hideActivePostSnaUcProjects=true",
  "page=1&search=WBDW20132881&hideActiveUcReconciliationProjects=true",
  "page=1&search=WBDW20132881&hideActiveTenderReconciliationProjects=true",
  "page=1&search=WBDW20132881&hideActiveQprDropsProjects=true",
  "page=1&search=WBDW20132881&hideActiveSparshBillsProjects=true",
];

const pick = (status, json) => {
  const payload = json?.data;
  const rows = payload?.data || payload?.projects || payload?.rows || (Array.isArray(payload) ? payload : []);
  const arr = Array.isArray(rows) ? rows : [];
  return {
    http: status,
    apiStatus: json?.status,
    message: json?.statusMessage || json?.message,
    total: payload?.total ?? payload?.pagination?.total ?? arr.length,
    ids: arr.slice(0, 25).map((r) => r.projectUniqueId || r.Id),
    hasTarget: arr.some((r) => String(r.projectUniqueId || "") === "WBDW20132881"),
  };
};

(async () => {
  for (const q of queries) {
    const res = await fetch(`${base}?${q}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
    });
    const json = await res.json();
    console.log(q.replace(/page=1&/, ""));
    console.log(JSON.stringify(pick(res.status, json)));
    console.log("---");
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
