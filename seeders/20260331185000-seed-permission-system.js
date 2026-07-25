"use strict";

const randomId = () => Math.random().toString(36).substring(2, 17);

module.exports = {
  async up(queryInterface, Sequelize) {
    const now = new Date();

    // 0. CLEANUP (To avoid primary key conflicts on re-run)
    await queryInterface.bulkDelete("rolePermissions", null, {});
    await queryInterface.bulkDelete("appPermissions", null, {});
    await queryInterface.bulkDelete("appModules", null, {});

    // 1. SEED MODULES
    const modulesData = [
      { name: "Dashboard", slug: "dashboard", icon: "dashboard", order: 1 },
      { name: "All Project", slug: "all-projects", icon: "projects", order: 2 },
      { name: "Old PMJVK", slug: "old-pmjvk", icon: "old-pmjvk", order: 4 },
      { name: "Old Nigrani", slug: "old-nigrani", icon: "nigrani", order: 6 },
      { name: "State Analytics", slug: "state-analytics", icon: "analytics", order: 7 },
      { name: "Project Onboarding", slug: "project-onboarding", icon: "onboarding", order: 8 },
      { name: "Proposals", slug: "proposals", icon: "proposals", order: 9 },
      { name: "Sanctioned Projects", slug: "sanctioned-projects", icon: "sanctioned", order: 10 },
      { name: "Monitoring & Evaluation", slug: "monitoring-evaluation", icon: "monitoring", order: 11 },
      { name: "Drop Module", slug: "drop-module", icon: "drop", order: 13 },
      { name: "Assign Project", slug: "assign-project", icon: "assign", order: 14 },
      { name: "Reports", slug: "reports", icon: "reports", order: 15 },
      { name: "UC Reconciliation", slug: "uc_reconciliation", icon: "file", order: 16 },
      { name: "L1 Tender Approval", slug: "l1-tender-approval", icon: "tender", order: 17 },
      { name: "L1 Approval / Rejection", slug: "l1-approval-rejection", icon: "approval", order: 18 },
      { name: "Vouchers", slug: "vouchers", icon: "vouchers", order: 23 },
      { name: "User Management", slug: "user-management", icon: "users", order: 19 },
      { name: "Roles & Admin", slug: "roles-admin", icon: "roles", order: 21 },
      { name: "Settings", slug: "settings", icon: "settings", order: 22 },
    ];

    const modules = modulesData.map(m => ({
      Id: randomId(),
      ...m,
      isActive: true,
      createdAt: now,
      updatedAt: now
    }));

    await queryInterface.bulkInsert("appModules", modules);

    // 2. SEED PERMISSIONS
    const permissions = [];
    const getModuleId = (slug) => modules.find(m => m.slug === slug).Id;

    // Dashboard
    permissions.push({ Id: randomId(), moduleId: getModuleId("dashboard"), name: "View Dashboard", slug: "view_dashboard", isActive: true, createdAt: now, updatedAt: now });

    // Old PMJVK
    permissions.push({ Id: randomId(), moduleId: getModuleId("old-pmjvk"), name: "View Old PMJVK", slug: "view_old_pmjvk", isActive: true, createdAt: now, updatedAt: now });

    // State Analytics
    permissions.push({ Id: randomId(), moduleId: getModuleId("state-analytics"), name: "View Analytics", slug: "view_analytics", isActive: true, createdAt: now, updatedAt: now });
    permissions.push({ Id: randomId(), moduleId: getModuleId("state-analytics"), name: "Export Reports", slug: "export_reports_analytics", isActive: true, createdAt: now, updatedAt: now });

    // All Project
    permissions.push({ Id: randomId(), moduleId: getModuleId("all-projects"), name: "View Projects", slug: "view_all_projects", isActive: true, createdAt: now, updatedAt: now });

    // Old Nigrani
    permissions.push({ Id: randomId(), moduleId: getModuleId("old-nigrani"), name: "View Old Nigrani", slug: "view_old_nigrani", isActive: true, createdAt: now, updatedAt: now });

    // Drop Module
    permissions.push({ Id: randomId(), moduleId: getModuleId("drop-module"), name: "View Drop Module", slug: "view_drop_module", isActive: true, createdAt: now, updatedAt: now });

    // Assign Project
    permissions.push({ Id: randomId(), moduleId: getModuleId("assign-project"), name: "View Assign Project", slug: "view_assign_project", isActive: true, createdAt: now, updatedAt: now });

    // UC Reconciliation
    permissions.push({ Id: randomId(), moduleId: getModuleId("uc_reconciliation"), name: "View UC Reconciliation", slug: "view_uc_reconciliation", isActive: true, createdAt: now, updatedAt: now });

    // L1 Tender Approval
    permissions.push({ Id: randomId(), moduleId: getModuleId("l1-tender-approval"), name: "View L1 Tender Approval", slug: "view_l1_tender_approval", isActive: true, createdAt: now, updatedAt: now });

    // L1 Approval / Rejection
    permissions.push({ Id: randomId(), moduleId: getModuleId("l1-approval-rejection"), name: "View L1 Approval / Rejection", slug: "view_l1_approval_rejection", isActive: true, createdAt: now, updatedAt: now });

    // Project Onboarding
    permissions.push({ Id: randomId(), moduleId: getModuleId("project-onboarding"), name: "View Projects", slug: "view_projects_onboarding", isActive: true, createdAt: now, updatedAt: now });
    permissions.push({ Id: randomId(), moduleId: getModuleId("project-onboarding"), name: "Create Project", slug: "create_project", isActive: true, createdAt: now, updatedAt: now });
    permissions.push({ Id: randomId(), moduleId: getModuleId("project-onboarding"), name: "Edit Project", slug: "edit_project", isActive: true, createdAt: now, updatedAt: now });

    // Proposals
    permissions.push({ Id: randomId(), moduleId: getModuleId("proposals"), name: "View Proposals", slug: "view_proposals", isActive: true, createdAt: now, updatedAt: now });
    permissions.push({ Id: randomId(), moduleId: getModuleId("proposals"), name: "Create Proposal", slug: "create_proposal", isActive: true, createdAt: now, updatedAt: now });
    permissions.push({ Id: randomId(), moduleId: getModuleId("proposals"), name: "Approve Proposal", slug: "approve_proposal", isActive: true, createdAt: now, updatedAt: now });

    // Sanctioned Projects
    permissions.push({ Id: randomId(), moduleId: getModuleId("sanctioned-projects"), name: "View Projects", slug: "view_projects_sanctioned", isActive: true, createdAt: now, updatedAt: now });
    permissions.push({ Id: randomId(), moduleId: getModuleId("sanctioned-projects"), name: "Update Status", slug: "update_status_sanctioned", isActive: true, createdAt: now, updatedAt: now });

    // Monitoring & Evaluation
    permissions.push({ Id: randomId(), moduleId: getModuleId("monitoring-evaluation"), name: "View Monitoring", slug: "view_monitoring", isActive: true, createdAt: now, updatedAt: now });
    permissions.push({ Id: randomId(), moduleId: getModuleId("monitoring-evaluation"), name: "Submit Evaluation", slug: "submit_evaluation", isActive: true, createdAt: now, updatedAt: now });

    // Vouchers
    permissions.push({ Id: randomId(), moduleId: getModuleId("vouchers"), name: "View Vouchers", slug: "view_vouchers", isActive: true, createdAt: now, updatedAt: now });
    permissions.push({ Id: randomId(), moduleId: getModuleId("vouchers"), name: "Add Voucher", slug: "add_voucher", isActive: true, createdAt: now, updatedAt: now });
    permissions.push({ Id: randomId(), moduleId: getModuleId("vouchers"), name: "Approve / Reject", slug: "approve_reject_voucher", isActive: true, createdAt: now, updatedAt: now });
    permissions.push({ Id: randomId(), moduleId: getModuleId("vouchers"), name: "Send to IFMIS", slug: "send_to_ifmis", isActive: true, createdAt: now, updatedAt: now });

    // Reports
    permissions.push({ Id: randomId(), moduleId: getModuleId("reports"), name: "View Reports", slug: "view_reports", isActive: true, createdAt: now, updatedAt: now });
    permissions.push({ Id: randomId(), moduleId: getModuleId("reports"), name: "Generate Report", slug: "generate_report", isActive: true, createdAt: now, updatedAt: now });
    permissions.push({ Id: randomId(), moduleId: getModuleId("reports"), name: "Export Report", slug: "export_report", isActive: true, createdAt: now, updatedAt: now });

    // User Management
    permissions.push({ Id: randomId(), moduleId: getModuleId("user-management"), name: "View Users", slug: "view_users", isActive: true, createdAt: now, updatedAt: now });
    permissions.push({ Id: randomId(), moduleId: getModuleId("user-management"), name: "Create User", slug: "create_user", isActive: true, createdAt: now, updatedAt: now });
    permissions.push({ Id: randomId(), moduleId: getModuleId("user-management"), name: "Edit User", slug: "edit_user", isActive: true, createdAt: now, updatedAt: now });
    permissions.push({ Id: randomId(), moduleId: getModuleId("user-management"), name: "Activate / Deactivate", slug: "activate_deactivate_user", isActive: true, createdAt: now, updatedAt: now });

    // Roles & Admin
    permissions.push({ Id: randomId(), moduleId: getModuleId("roles-admin"), name: "View Roles", slug: "view_roles", isActive: true, createdAt: now, updatedAt: now });
    permissions.push({ Id: randomId(), moduleId: getModuleId("roles-admin"), name: "Manage Roles", slug: "manage_roles", isActive: true, createdAt: now, updatedAt: now });
    permissions.push({ Id: randomId(), moduleId: getModuleId("roles-admin"), name: "Assign Permissions", slug: "assign_permissions", isActive: true, createdAt: now, updatedAt: now });

    // Settings
    permissions.push({ Id: randomId(), moduleId: getModuleId("settings"), name: "View Settings", slug: "view_settings", isActive: true, createdAt: now, updatedAt: now });
    permissions.push({ Id: randomId(), moduleId: getModuleId("settings"), name: "Edit Settings", slug: "edit_settings", isActive: true, createdAt: now, updatedAt: now });

    await queryInterface.bulkInsert("appPermissions", permissions);

    // 3. SEED ROLE PERMISSIONS (Full Access for Admin, State Agency, Ministry Admin)
    const [roles] = await queryInterface.sequelize.query(
      `SELECT "Id", "name", "label" FROM "roles"`
    );

    // Target roles based on names and labels seen in the screenshot
    const targetStrings = ["admin", "state agency", "ministry", "sa", "ma", "ca"];
    const targetRoles = roles.filter(r => {
      const name = (r.name || "").toLowerCase();
      const label = (r.label || "").toLowerCase();
      
      // Specifically exclude District Agency (DA)
      if (name.includes("district") || label === "da") return false;

      return targetStrings.some(str => name.includes(str) || label === str);
    });

    if (targetRoles.length > 0) {
      console.log(`Matching roles found: ${targetRoles.map(r => r.name).join(", ")}`);
      const rolePermissionsRecords = [];
      for (const role of targetRoles) {
        for (const module of modules) {
          const modulePerms = permissions.filter(p => p.moduleId === module.Id);
          if (modulePerms.length > 0) {
            for (const perm of modulePerms) {
              rolePermissionsRecords.push({
                Id: randomId(),
                roleId: role.Id,
                moduleId: module.Id,
                permissionId: perm.Id,
                createdAt: now,
                updatedAt: now
              });
            }
          } else {
            rolePermissionsRecords.push({
              Id: randomId(),
              roleId: role.Id,
              moduleId: module.Id,
              permissionId: null,
              createdAt: now,
              updatedAt: now
            });
          }
        }
      }
      if (rolePermissionsRecords.length > 0) {
        await queryInterface.bulkInsert("rolePermissions", rolePermissionsRecords);
      }
    }
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.bulkDelete("rolePermissions", null, {});
    await queryInterface.bulkDelete("appPermissions", null, {});
    await queryInterface.bulkDelete("appModules", null, {});
  }
};
