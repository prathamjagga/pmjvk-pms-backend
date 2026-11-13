// Page lives at .../api/v1/pms/modules-permissions (optionally behind a proxy
// prefix). Derive API root from the current path so CSS/JS/API calls keep working
// on QA/prod when absolute "/api/v1/pms/..." would miss the prefix.
const API_ROOT = (() => {
  const pathname = window.location.pathname.replace(/\/+$/, "") || "/";
  const idx = pathname.lastIndexOf("/");
  return idx > 0 ? pathname.slice(0, idx) : "/api/v1/pms";
})();
const LOGIN_URL = `${API_ROOT}/login/token`;
const API_BASE = `${API_ROOT}/roles`;
const TOKEN_KEY = "pmjvk_modules_permissions_admin_token";
const USER_KEY = "pmjvk_modules_permissions_admin_user";

const usernameInput = document.getElementById("username");
const passwordInput = document.getElementById("password");
const loginRow = document.getElementById("loginRow");
const sessionRow = document.getElementById("sessionRow");
const sessionUser = document.getElementById("sessionUser");
const workspace = document.getElementById("workspace");
const statusEl = document.getElementById("status");
const modulesWrap = document.getElementById("modulesWrap");
const permissionsWrap = document.getElementById("permissionsWrap");
const permTitle = document.getElementById("permTitle");
const moduleForm = document.getElementById("moduleForm");
const permissionForm = document.getElementById("permissionForm");
const newPermissionBtn = document.getElementById("newPermissionBtn");

let token = localStorage.getItem(TOKEN_KEY) || "";
let modules = [];
let permissionsByModule = {};
let selectedModuleId = null;
let editingModuleId = null;
let editingPermissionId = null;

const setStatus = (message, type = "") => {
  statusEl.textContent = message || "";
  statusEl.className = `status${type ? ` ${type}` : ""}`;
};

const slugify = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

const api = async (path, options = {}) => {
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

const setAuthedUi = (authed, username = "admin") => {
  loginRow.hidden = authed;
  sessionRow.hidden = !authed;
  workspace.hidden = !authed;
  sessionUser.textContent = username || "admin";
  if (!authed) {
    modules = [];
    permissionsByModule = {};
    selectedModuleId = null;
    modulesWrap.innerHTML = '<div class="empty">Sign in to load modules.</div>';
    permissionsWrap.innerHTML =
      '<div class="empty">Select a module to view its permissions.</div>';
    permTitle.textContent = "Permissions";
    newPermissionBtn.disabled = true;
    hideModuleForm();
    hidePermissionForm();
  }
};

const selectedModule = () =>
  modules.find((mod) => mod.Id === selectedModuleId) || null;

const selectedPermissions = () =>
  permissionsByModule[selectedModuleId] || [];

const hideModuleForm = () => {
  editingModuleId = null;
  moduleForm.hidden = true;
  document.getElementById("moduleName").value = "";
  document.getElementById("moduleSlug").value = "";
  document.getElementById("moduleIcon").value = "";
  document.getElementById("moduleOrder").value = "";
  document.getElementById("moduleActive").checked = true;
};

const hidePermissionForm = () => {
  editingPermissionId = null;
  permissionForm.hidden = true;
  document.getElementById("permName").value = "";
  document.getElementById("permSlug").value = "";
  document.getElementById("permActive").checked = true;
};

const showModuleForm = (module = null) => {
  hidePermissionForm();
  editingModuleId = module?.Id || null;
  document.getElementById("moduleName").value = module?.name || "";
  document.getElementById("moduleSlug").value = module?.slug || "";
  document.getElementById("moduleIcon").value = module?.icon || "";
  document.getElementById("moduleOrder").value =
    module?.order !== undefined && module?.order !== null ? module.order : "";
  document.getElementById("moduleActive").checked =
    module ? module.isActive !== false : true;
  moduleForm.hidden = false;
  document.getElementById("moduleName").focus();
};

const showPermissionForm = (permission = null) => {
  if (!selectedModuleId) return;
  hideModuleForm();
  editingPermissionId = permission?.Id || null;
  document.getElementById("permName").value = permission?.name || "";
  document.getElementById("permSlug").value = permission?.slug || "";
  document.getElementById("permActive").checked =
    permission ? permission.isActive !== false : true;
  permissionForm.hidden = false;
  document.getElementById("permName").focus();
};

const renderModules = () => {
  if (!modules.length) {
    modulesWrap.innerHTML = '<div class="empty">No modules yet. Click “Add module”.</div>';
    return;
  }

  const table = document.createElement("table");
  table.innerHTML = `
    <thead>
      <tr>
        <th>Name</th>
        <th>Order</th>
        <th>Status</th>
        <th class="col-actions">Actions</th>
      </tr>
    </thead>
  `;
  const tbody = document.createElement("tbody");

  modules.forEach((mod) => {
    const tr = document.createElement("tr");
    tr.className = `clickable${mod.Id === selectedModuleId ? " selected" : ""}`;
    tr.addEventListener("click", async (event) => {
      if (event.target.closest("button")) return;
      selectedModuleId = mod.Id;
      hidePermissionForm();
      renderModules();
      try {
        await loadPermissionsForModule(mod.Id);
        renderPermissions();
      } catch (error) {
        setStatus(error.message, "error");
      }
    });

    const nameTd = document.createElement("td");
    nameTd.innerHTML = `<div>${mod.name || ""}</div><div class="muted">${mod.slug || ""}</div>`;
    tr.appendChild(nameTd);

    const orderTd = document.createElement("td");
    orderTd.textContent = mod.order ?? 0;
    tr.appendChild(orderTd);

    const statusTd = document.createElement("td");
    statusTd.innerHTML = `<span class="badge${mod.isActive === false ? " off" : ""}">${
      mod.isActive === false ? "Inactive" : "Active"
    }</span>`;
    tr.appendChild(statusTd);

    const actionsTd = document.createElement("td");
    actionsTd.className = "col-actions";
    const actions = document.createElement("div");
    actions.className = "actions";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "linkish";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => showModuleForm(mod));

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "linkish danger";
    deleteBtn.textContent = "Delete";
    deleteBtn.addEventListener("click", () => deleteModule(mod));

    actions.appendChild(editBtn);
    actions.appendChild(deleteBtn);
    actionsTd.appendChild(actions);
    tr.appendChild(actionsTd);
    tbody.appendChild(tr);
  });

  table.appendChild(tbody);
  modulesWrap.innerHTML = "";
  modulesWrap.appendChild(table);
};

const renderPermissions = () => {
  const mod = selectedModule();
  if (!mod) {
    permTitle.textContent = "Permissions";
    newPermissionBtn.disabled = true;
    permissionsWrap.innerHTML =
      '<div class="empty">Select a module to view its permissions.</div>';
    return;
  }

  permTitle.textContent = `Permissions · ${mod.name}`;
  newPermissionBtn.disabled = false;

  const permissions = selectedPermissions();
  if (!permissions.length) {
    permissionsWrap.innerHTML =
      '<div class="empty">No permissions yet. Click “Add permission”.</div>';
    return;
  }

  const table = document.createElement("table");
  table.innerHTML = `
    <thead>
      <tr>
        <th>Name</th>
        <th>Status</th>
        <th class="col-actions">Actions</th>
      </tr>
    </thead>
  `;
  const tbody = document.createElement("tbody");

  permissions.forEach((perm) => {
    const tr = document.createElement("tr");

    const nameTd = document.createElement("td");
    nameTd.innerHTML = `<div>${perm.name || ""}</div><div class="muted">${perm.slug || ""}</div>`;
    tr.appendChild(nameTd);

    const statusTd = document.createElement("td");
    statusTd.innerHTML = `<span class="badge${perm.isActive === false ? " off" : ""}">${
      perm.isActive === false ? "Inactive" : "Active"
    }</span>`;
    tr.appendChild(statusTd);

    const actionsTd = document.createElement("td");
    actionsTd.className = "col-actions";
    const actions = document.createElement("div");
    actions.className = "actions";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "linkish";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => showPermissionForm(perm));

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "linkish danger";
    deleteBtn.textContent = "Delete";
    deleteBtn.addEventListener("click", () => deletePermission(perm));

    actions.appendChild(editBtn);
    actions.appendChild(deleteBtn);
    actionsTd.appendChild(actions);
    tr.appendChild(actionsTd);
    tbody.appendChild(tr);
  });

  table.appendChild(tbody);
  permissionsWrap.innerHTML = "";
  permissionsWrap.appendChild(table);
};

const loadPermissionsForModule = async (moduleId) => {
  if (!moduleId) return [];
  const permissions = await api(
    `/permissions-list?moduleId=${encodeURIComponent(moduleId)}`
  );
  permissionsByModule[moduleId] = permissions || [];
  return permissionsByModule[moduleId];
};

const loadConfig = async () => {
  setStatus("Loading modules…");
  modules = (await api("/modules-list")) || [];
  if (selectedModuleId && !modules.some((mod) => mod.Id === selectedModuleId)) {
    selectedModuleId = null;
  }
  if (selectedModuleId) {
    await loadPermissionsForModule(selectedModuleId);
  }
  renderModules();
  renderPermissions();
  setStatus(`Loaded ${modules.length} module(s)`, "ok");
};

const login = async () => {
  const username = (usernameInput.value || "").trim();
  const password = passwordInput.value || "";
  if (!username || !password) {
    setStatus("Username and password are required", "error");
    return;
  }

  setStatus("Signing in…");
  document.getElementById("loginBtn").disabled = true;

  try {
    const response = await fetch(LOGIN_URL, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message =
        body?.statusMessage ||
        body?.message ||
        body?.error ||
        `Login failed (${response.status})`;
      throw new Error(typeof message === "string" ? message : JSON.stringify(message));
    }

    const data = body?.data ?? body;
    if (!data?.token) {
      throw new Error("Login succeeded but no token was returned");
    }

    token = data.token;
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, username);
    passwordInput.value = "";
    setAuthedUi(true, username);
    await loadConfig();
  } catch (error) {
    setStatus(error.message, "error");
  } finally {
    document.getElementById("loginBtn").disabled = false;
  }
};

const logout = () => {
  token = "";
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  setAuthedUi(false);
  setStatus("Signed out", "ok");
};

const saveModule = async () => {
  const name = document.getElementById("moduleName").value.trim();
  const slug = document.getElementById("moduleSlug").value.trim();
  const icon = document.getElementById("moduleIcon").value.trim();
  const orderRaw = document.getElementById("moduleOrder").value;
  const isActive = document.getElementById("moduleActive").checked;

  if (!name || !slug) {
    setStatus("Module name and slug are required", "error");
    return;
  }

  const payload = {
    name,
    slug,
    icon: icon || null,
    order: orderRaw === "" ? 0 : Number(orderRaw),
    isActive,
  };

  setStatus(editingModuleId ? "Updating module…" : "Creating module…");
  try {
    if (editingModuleId) {
      await api(`/modules/${encodeURIComponent(editingModuleId)}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      setStatus("Module updated", "ok");
    } else {
      const created = await api("/modules", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      selectedModuleId = created?.Id || selectedModuleId;
      setStatus("Module created", "ok");
    }
    hideModuleForm();
    await loadConfig();
  } catch (error) {
    setStatus(error.message, "error");
  }
};

const deleteModule = async (mod) => {
  const ok = window.confirm(
    `Delete module "${mod.name}"?\n\nThis also deletes all of its permissions and role assignments.`
  );
  if (!ok) return;

  setStatus("Deleting module…");
  try {
    await api(`/modules/${encodeURIComponent(mod.Id)}`, { method: "DELETE" });
    delete permissionsByModule[mod.Id];
    if (selectedModuleId === mod.Id) selectedModuleId = null;
    hideModuleForm();
    hidePermissionForm();
    await loadConfig();
    setStatus("Module deleted", "ok");
  } catch (error) {
    setStatus(error.message, "error");
  }
};

const savePermission = async () => {
  if (!selectedModuleId) {
    setStatus("Select a module first", "error");
    return;
  }

  const name = document.getElementById("permName").value.trim();
  const slug = document.getElementById("permSlug").value.trim();
  const isActive = document.getElementById("permActive").checked;

  if (!name || !slug) {
    setStatus("Permission name and slug are required", "error");
    return;
  }

  const payload = {
    moduleId: selectedModuleId,
    name,
    slug,
    isActive,
  };

  setStatus(editingPermissionId ? "Updating permission…" : "Creating permission…");
  try {
    if (editingPermissionId) {
      await api(`/permissions/${encodeURIComponent(editingPermissionId)}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      setStatus("Permission updated", "ok");
    } else {
      await api("/permissions", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setStatus("Permission created", "ok");
    }
    hidePermissionForm();
    await loadConfig();
  } catch (error) {
    setStatus(error.message, "error");
  }
};

const deletePermission = async (perm) => {
  const ok = window.confirm(
    `Delete permission "${perm.name}"?\n\nThis also removes role assignments for this permission.`
  );
  if (!ok) return;

  setStatus("Deleting permission…");
  try {
    await api(`/permissions/${encodeURIComponent(perm.Id)}`, { method: "DELETE" });
    hidePermissionForm();
    await loadConfig();
    setStatus("Permission deleted", "ok");
  } catch (error) {
    setStatus(error.message, "error");
  }
};

document.getElementById("loginBtn").addEventListener("click", login);
passwordInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") login();
});
document.getElementById("logoutBtn").addEventListener("click", logout);
document.getElementById("reloadBtn").addEventListener("click", async () => {
  try {
    await loadConfig();
  } catch (error) {
    setStatus(error.message, "error");
  }
});

document.getElementById("newModuleBtn").addEventListener("click", () => showModuleForm());
document.getElementById("cancelModuleBtn").addEventListener("click", hideModuleForm);
document.getElementById("saveModuleBtn").addEventListener("click", saveModule);

document.getElementById("newPermissionBtn").addEventListener("click", () =>
  showPermissionForm()
);
document.getElementById("cancelPermissionBtn").addEventListener("click", hidePermissionForm);
document.getElementById("savePermissionBtn").addEventListener("click", savePermission);

document.getElementById("moduleName").addEventListener("blur", () => {
  const slugInput = document.getElementById("moduleSlug");
  if (!editingModuleId && !slugInput.value.trim()) {
    slugInput.value = slugify(document.getElementById("moduleName").value);
  }
});

document.getElementById("permName").addEventListener("blur", () => {
  const slugInput = document.getElementById("permSlug");
  if (!editingPermissionId && !slugInput.value.trim()) {
    slugInput.value = slugify(document.getElementById("permName").value);
  }
});

(async () => {
  const savedUser = localStorage.getItem(USER_KEY) || "admin";
  usernameInput.value = savedUser;

  if (!token) {
    setAuthedUi(false);
    setStatus("Sign in with the admin account to continue");
    return;
  }

  setAuthedUi(true, savedUser);
  try {
    await loadConfig();
  } catch (error) {
    logout();
    setStatus(`${error.message}. Please sign in again.`, "error");
  }
})();
