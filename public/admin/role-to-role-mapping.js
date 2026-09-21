const API_BASE = "/api/v1/pms/roles";
const TOKEN_KEY = "pmjvk_role_mapping_admin_token";
const USER_MANAGEMENT_SLUG = "user-management";
const ROLES_ADMIN_SLUG = "roles-admin";
const MAPPABLE_MODULE_SLUGS = [USER_MANAGEMENT_SLUG, ROLES_ADMIN_SLUG];
const SCOPE_TYPES = [
  "all",
  "same_state",
  "same_district",
  "same_cgo",
  "same_state_same_cgo",
  "same_district_same_cgo",
];

const tokenInput = document.getElementById("token");
const actorRoleSelect = document.getElementById("actorRoleSelect");
const permissionSelect = document.getElementById("permissionSelect");
const mappingWrap = document.getElementById("mappingWrap");
const mappingTitle = document.getElementById("mappingTitle");
const statusEl = document.getElementById("status");
const addRowBtn = document.getElementById("addRowBtn");
const updateBtn = document.getElementById("updateBtn");

let allRoles = [];
let mappablePermissions = [];
let mappingRows = [];

const setStatus = (message, type = "") => {
  statusEl.textContent = message || "";
  statusEl.className = `status${type ? ` ${type}` : ""}`;
};

const getToken = () => (tokenInput.value || localStorage.getItem(TOKEN_KEY) || "").trim();

const api = async (path, options = {}) => {
  const token = getToken();
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: "include",
    headers,
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      body?.message ||
      body?.statusMessage ||
      body?.error ||
      `Request failed (${response.status})`;
    throw new Error(typeof message === "string" ? message : JSON.stringify(message));
  }
  return body?.data ?? body;
};

const roleLabel = (role) => role?.name || role?.label || role?.Id || "";

const fillSelect = (select, items, getValue, getLabel, placeholder) => {
  select.innerHTML = `<option value="">${placeholder}</option>`;
  items.forEach((item) => {
    const option = document.createElement("option");
    option.value = getValue(item);
    option.textContent = getLabel(item);
    select.appendChild(option);
  });
};

const loadRoles = async () => {
  allRoles = await api("/all-roles");
  fillSelect(
    actorRoleSelect,
    allRoles,
    (role) => role.Id,
    (role) => roleLabel(role),
    "Select actor role…"
  );
};

const loadPermissions = async () => {
  const config = await api("/permissions-config");
  mappablePermissions = [];

  for (const mod of config || []) {
    if (!MAPPABLE_MODULE_SLUGS.includes(mod.slug)) continue;
    for (const perm of mod.permissions || []) {
      mappablePermissions.push({
        ...perm,
        moduleSlug: mod.slug,
        moduleName: mod.name || mod.slug,
      });
    }
  }

  fillSelect(
    permissionSelect,
    mappablePermissions,
    (perm) => perm.Id,
    (perm) => `[${perm.moduleSlug}] ${perm.name || perm.slug} (${perm.slug})`,
    "Select permission…"
  );
};

const canEdit = () => actorRoleSelect.value && permissionSelect.value;

const getSelectedPermission = () =>
  mappablePermissions.find((perm) => perm.Id === permissionSelect.value) || null;

const usesScopeType = () => {
  const permission = getSelectedPermission();
  return permission?.moduleSlug !== ROLES_ADMIN_SLUG;
};

const updateToolbar = () => {
  const actorRole = allRoles.find((role) => role.Id === actorRoleSelect.value);
  const permission = getSelectedPermission();

  if (actorRole && permission) {
    mappingTitle.textContent = `${roleLabel(actorRole)} → [${permission.moduleSlug}] ${permission.slug}`;
    addRowBtn.disabled = false;
    updateBtn.disabled = false;
  } else {
    mappingTitle.textContent = "No actor role / permission selected";
    addRowBtn.disabled = true;
    updateBtn.disabled = true;
  }
};

const renderMappingRows = () => {
  if (!canEdit()) {
    mappingWrap.innerHTML =
      '<div class="empty">Select an actor role and permission to load mappings.</div>';
    mappingRows = [];
    updateToolbar();
    return;
  }

  if (!mappingRows.length) {
    mappingWrap.innerHTML =
      '<div class="empty">No target roles mapped yet. Click “Add target role”.</div>';
    updateToolbar();
    return;
  }

  const showScope = usesScopeType();
  const table = document.createElement("table");
  table.innerHTML = showScope
    ? `
    <thead>
      <tr>
        <th class="col-target">Target role</th>
        <th class="col-scope">Scope</th>
        <th class="col-actions"></th>
      </tr>
    </thead>
    <tbody></tbody>
  `
    : `
    <thead>
      <tr>
        <th class="col-target">Target role</th>
        <th class="col-actions"></th>
      </tr>
    </thead>
    <tbody></tbody>
  `;
  const tbody = table.querySelector("tbody");

  mappingRows.forEach((row, index) => {
    const tr = document.createElement("tr");

    const targetTd = document.createElement("td");
    const targetSelect = document.createElement("select");
    targetSelect.innerHTML = '<option value="">Select target role…</option>';
    allRoles.forEach((role) => {
      const option = document.createElement("option");
      option.value = role.Id;
      option.textContent = roleLabel(role);
      if (role.Id === row.targetRoleId) {
        option.selected = true;
      }
      targetSelect.appendChild(option);
    });
    targetSelect.addEventListener("change", () => {
      mappingRows[index].targetRoleId = targetSelect.value;
    });
    targetTd.appendChild(targetSelect);
    tr.appendChild(targetTd);

    if (showScope) {
      const scopeTd = document.createElement("td");
      const scopeSelect = document.createElement("select");
      SCOPE_TYPES.forEach((scopeType) => {
        const option = document.createElement("option");
        option.value = scopeType;
        option.textContent = scopeType;
        if (scopeType === row.scopeType) {
          option.selected = true;
        }
        scopeSelect.appendChild(option);
      });
      scopeSelect.addEventListener("change", () => {
        mappingRows[index].scopeType = scopeSelect.value;
      });
      scopeTd.appendChild(scopeSelect);
      tr.appendChild(scopeTd);
    } else {
      mappingRows[index].scopeType = "all";
    }

    const actionTd = document.createElement("td");
    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "danger";
    removeBtn.textContent = "Remove";
    removeBtn.addEventListener("click", () => {
      mappingRows.splice(index, 1);
      renderMappingRows();
    });
    actionTd.appendChild(removeBtn);
    tr.appendChild(actionTd);

    tbody.appendChild(tr);
  });

  mappingWrap.innerHTML = "";
  mappingWrap.appendChild(table);
  updateToolbar();
};

const loadMappings = async () => {
  if (!canEdit()) {
    renderMappingRows();
    return;
  }

  setStatus("Loading mappings…");
  const mappings = await api(
    `/permission-mappings?actorRoleId=${encodeURIComponent(actorRoleSelect.value)}&permissionId=${encodeURIComponent(permissionSelect.value)}`
  );

  mappingRows = (mappings || []).map((mapping) => ({
    targetRoleId: mapping.targetRoleId,
    scopeType: mapping.scopeType || "all",
  }));

  renderMappingRows();
  setStatus(`Loaded ${mappingRows.length} mapping(s)`, "ok");
};

const addRow = () => {
  if (!canEdit()) return;
  mappingRows.push({ targetRoleId: "", scopeType: "all" });
  renderMappingRows();
};

const updateMappings = async () => {
  if (!canEdit()) return;

  const showScope = usesScopeType();
  const payload = mappingRows
    .filter((row) => row.targetRoleId)
    .map((row) => ({
      targetRoleId: row.targetRoleId,
      scopeType: showScope ? row.scopeType : "all",
    }));

  const targetIds = payload.map((row) => row.targetRoleId);
  if (new Set(targetIds).size !== targetIds.length) {
    setStatus("Each target role can only appear once", "error");
    return;
  }

  if (showScope) {
    for (const row of payload) {
      if (!SCOPE_TYPES.includes(row.scopeType)) {
        setStatus(`Invalid scopeType: ${row.scopeType}`, "error");
        return;
      }
    }
  }

  setStatus("Updating…");
  updateBtn.disabled = true;

  try {
    const result = await api(
      `/permission-mappings?actorRoleId=${encodeURIComponent(actorRoleSelect.value)}&permissionId=${encodeURIComponent(permissionSelect.value)}`,
      {
        method: "PUT",
        body: JSON.stringify({ mappings: payload }),
      }
    );
    const count = result?.count ?? payload.length;
    setStatus(`Updated (${count} mapping${count === 1 ? "" : "s"})`, "ok");
    await loadMappings();
  } finally {
    updateBtn.disabled = false;
  }
};

document.getElementById("saveTokenBtn").addEventListener("click", () => {
  const token = tokenInput.value.trim();
  if (!token) {
    setStatus("Enter a token first", "error");
    return;
  }
  localStorage.setItem(TOKEN_KEY, token);
  setStatus("Token saved", "ok");
});

document.getElementById("reloadBtn").addEventListener("click", async () => {
  try {
    await Promise.all([loadRoles(), loadPermissions()]);
    await loadMappings();
  } catch (error) {
    setStatus(error.message, "error");
  }
});

actorRoleSelect.addEventListener("change", async () => {
  try {
    await loadMappings();
  } catch (error) {
    setStatus(error.message, "error");
  }
});

permissionSelect.addEventListener("change", async () => {
  try {
    await loadMappings();
  } catch (error) {
    setStatus(error.message, "error");
  }
});

addRowBtn.addEventListener("click", addRow);
updateBtn.addEventListener("click", async () => {
  try {
    await updateMappings();
  } catch (error) {
    setStatus(error.message, "error");
  }
});

(async () => {
  const savedToken = localStorage.getItem(TOKEN_KEY);
  if (savedToken) tokenInput.value = savedToken;

  try {
    await Promise.all([loadRoles(), loadPermissions()]);
    setStatus("Ready", "ok");
  } catch (error) {
    setStatus(error.message, "error");
  }
})();
