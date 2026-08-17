require("dotenv").config();
const db = require("../models");

(async () => {
  const roles = await db.roles.findAll({ attributes: ["Id", "name"], raw: true });
  const ministry = roles.filter((r) => /minist|admin|pmjvk/i.test(r.name || ""));
  console.log("matching roles", ministry);
  if (!ministry.length) {
    console.log("all roles", roles.map((r) => r.name));
  }
  const roleIds = ministry.map((r) => r.Id);
  const users = await db.users.findAll({
    where: roleIds.length ? { roleId: roleIds, isActive: true } : { isActive: true },
    attributes: ["Id", "username", "roleId"],
    limit: 20,
    raw: true,
  });
  for (const u of users) {
    const uname = String(u.username || "");
    console.log(u.Id, uname.slice(0, 40), uname.startsWith("eyJ") ? "jwe" : "plain");
  }
  await db.sequelize.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
