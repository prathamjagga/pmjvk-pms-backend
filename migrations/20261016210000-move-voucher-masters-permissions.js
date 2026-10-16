"use strict";

// The IFMIS masters screen now lives in the Vouchers area together with the other voucher masters,
// so its permissions move from Financial Admin to the vouchers module under new names.
const MOVES = [
  { from: "view_ifmis_masters", to: "view_voucher_masters", name: "View Voucher Masters" },
  { from: "manage_ifmis_masters", to: "manage_voucher_masters", name: "Manage Voucher Masters" },
];

const randomId = (prefix = "") => {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let result = prefix;
  for (let i = 0; i < 15 - prefix.length; i++) result += chars.charAt(Math.floor(Math.random() * chars.length));
  return result;
};

const moduleId = async (qi, slug, transaction) => {
  const [rows] = await qi.sequelize.query(`SELECT "Id" FROM "appModules" WHERE slug = :slug LIMIT 1`, { replacements: { slug }, transaction });
  if (rows.length === 0) throw new Error(`Module ${slug} not found`);
  return rows[0].Id;
};

const relocate = async (qi, fromSlug, toSlug, toName, toModuleSlug) => {
  const transaction = await qi.sequelize.transaction();
  try {
    const target = await moduleId(qi, toModuleSlug, transaction);
    const [present] = await qi.sequelize.query(`SELECT "Id" FROM "appPermissions" WHERE slug = :slug LIMIT 1`, { replacements: { slug: toSlug }, transaction });
    if (present.length === 0) {
      const [old] = await qi.sequelize.query(`SELECT "Id" FROM "appPermissions" WHERE slug = :slug LIMIT 1`, { replacements: { slug: fromSlug }, transaction });
      if (old.length > 0) {
        await qi.sequelize.query(
          `UPDATE "appPermissions" SET "moduleId" = :target, slug = :toSlug, name = :toName, "updatedAt" = NOW() WHERE slug = :fromSlug`,
          { replacements: { target, toSlug, toName, fromSlug }, transaction }
        );
      } else {
        await qi.sequelize.query(
          `INSERT INTO "appPermissions" ("Id", "moduleId", name, slug, "isActive", "createdAt", "updatedAt") VALUES (:id, :target, :toName, :toSlug, true, NOW(), NOW())`,
          { replacements: { id: randomId("p_"), target, toName, toSlug }, transaction }
        );
      }
    }
    await qi.sequelize.query(
      `UPDATE "rolePermissions" SET "moduleId" = :target WHERE "permissionId" IN (SELECT "Id" FROM "appPermissions" WHERE slug = :toSlug)`,
      { replacements: { target, toSlug }, transaction }
    );
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

module.exports = {
  async up(queryInterface) {
    for (const m of MOVES) await relocate(queryInterface, m.from, m.to, m.name, "vouchers");
  },
  async down(queryInterface) {
    for (const m of MOVES) {
      await relocate(queryInterface, m.to, m.from, m.from === "view_ifmis_masters" ? "View IFMIS Masters" : "Manage IFMIS Masters", "financial_admin");
    }
  },
};
