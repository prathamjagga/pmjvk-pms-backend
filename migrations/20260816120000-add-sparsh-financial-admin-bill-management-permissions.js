"use strict";

const { Op } = require("sequelize");
const {
  sequelize,
  appModules,
  appPermissions,
  rolePermissions,
} = require("../models");

const SPARSH = {
  slug: "sparsh",
  permissions: [
    { name: "Dashboard Overall Summary", slug: "sparsh_dashboard_overall_summary" },
    {
      name: "Dashboard Payment Files Status",
      slug: "sparsh_dashboard_payment_files_status",
    },
    { name: "New Mother Sanction Entry", slug: "sparsh_new_mother_sanction_entry" },
    { name: "Mother Sanction Records", slug: "sparsh_mother_sanction_records" },
  ],
};

const FINANCIAL_ADMIN = {
  slug: "financial_admin",
  permissions: [
    {
      name: "Approve Reject Interest Remit",
      slug: "approve_reject_interest_remit",
    },
    { name: "Approve Reject Central", slug: "approve_reject_central" },
    {
      name: "Approve Reject Amount Returned to CFI",
      slug: "approve_reject_amount_returned_to_cfi",
    },
  ],
};

const BILL_MANAGEMENT_SPARSH = {
  name: "Bill Management Sparsh",
  slug: "bill_management_sparsh",
  icon: "file",
  permissions: [
    { name: "Summary", slug: "bill_management_sparsh_summary" },
    { name: "Download Excel", slug: "bill_management_sparsh_download_excel" },
    { name: "Send to Ministry", slug: "bill_management_sparsh_send_to_ministry" },
    { name: "Send to Section", slug: "bill_management_sparsh_send_to_section" },
    { name: "Send to PAO", slug: "bill_management_sparsh_send_to_pao" },
    { name: "Reject", slug: "bill_management_sparsh_reject" },
    { name: "Return", slug: "bill_management_sparsh_return" },
    { name: "Generate PAO Letter", slug: "bill_management_sparsh_generate_pao_letter" },
  ],
};

const requireModule = async (slug, transaction) => {
  const module = await appModules.findOne({ where: { slug }, transaction });
  if (!module) {
    throw new Error(`Module "${slug}" not found.`);
  }
  return module;
};

const ensurePermissions = async (moduleId, permissions, transaction) => {
  for (const perm of permissions) {
    const [permission, created] = await appPermissions.findOrCreate({
      where: { slug: perm.slug },
      defaults: {
        moduleId,
        name: perm.name,
        isActive: true,
      },
      transaction,
    });

    if (!created) {
      await permission.update(
        { moduleId, name: perm.name, isActive: true },
        { transaction }
      );
    }
  }
};

const removePermissions = async (moduleId, permissions, transaction) => {
  const slugs = permissions.map((p) => p.slug);
  const rows = await appPermissions.findAll({
    where: { moduleId, slug: { [Op.in]: slugs } },
    attributes: ["Id"],
    transaction,
  });
  const permissionIds = rows.map((row) => row.Id);
  if (!permissionIds.length) return;

  await rolePermissions.destroy({
    where: { permissionId: { [Op.in]: permissionIds } },
    transaction,
  });
  await appPermissions.destroy({
    where: { Id: { [Op.in]: permissionIds } },
    transaction,
  });
};

module.exports = {
  async up() {
    await sequelize.transaction(async (transaction) => {
      const sparsh = await requireModule(SPARSH.slug, transaction);
      await ensurePermissions(sparsh.Id, SPARSH.permissions, transaction);

      const financialAdmin = await requireModule(
        FINANCIAL_ADMIN.slug,
        transaction
      );
      await ensurePermissions(
        financialAdmin.Id,
        FINANCIAL_ADMIN.permissions,
        transaction
      );

      let billManagement = await appModules.findOne({
        where: { slug: BILL_MANAGEMENT_SPARSH.slug },
        transaction,
      });

      if (!billManagement) {
        const maxOrder = (await appModules.max("order", { transaction })) || 0;
        billManagement = await appModules.create(
          {
            name: BILL_MANAGEMENT_SPARSH.name,
            slug: BILL_MANAGEMENT_SPARSH.slug,
            icon: BILL_MANAGEMENT_SPARSH.icon,
            order: maxOrder + 1,
            isActive: true,
          },
          { transaction }
        );
      }

      await ensurePermissions(
        billManagement.Id,
        BILL_MANAGEMENT_SPARSH.permissions,
        transaction
      );
    });
  },

  async down() {
    await sequelize.transaction(async (transaction) => {
      const sparsh = await appModules.findOne({
        where: { slug: SPARSH.slug },
        transaction,
      });
      if (sparsh) {
        await removePermissions(sparsh.Id, SPARSH.permissions, transaction);
      }

      const financialAdmin = await appModules.findOne({
        where: { slug: FINANCIAL_ADMIN.slug },
        transaction,
      });
      if (financialAdmin) {
        await removePermissions(
          financialAdmin.Id,
          FINANCIAL_ADMIN.permissions,
          transaction
        );
      }

      const billManagement = await appModules.findOne({
        where: { slug: BILL_MANAGEMENT_SPARSH.slug },
        transaction,
      });
      if (billManagement) {
        await rolePermissions.destroy({
          where: { moduleId: billManagement.Id },
          transaction,
        });
        await appPermissions.destroy({
          where: { moduleId: billManagement.Id },
          transaction,
        });
        await billManagement.destroy({ transaction });
      }
    });
  },
};
