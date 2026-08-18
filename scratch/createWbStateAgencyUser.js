require("dotenv").config();
const bcrypt = require("bcryptjs");
const db = require("../models");
const { encryptStringWithPublicKey } = require("../utils/crypto");

const USERNAME = "wb_state_agency";
const EMAIL = "wb.stateagency@pmjvk.local";
const PHONE = "9898989843";
const PASSWORD = "Admin@123";

const encryptIfPossible = async (value) => {
  const publicKey = process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY;
  if (!publicKey) return value;
  return encryptStringWithPublicKey(value, publicKey);
};

(async () => {
  const role = await db.roles.findOne({
    where: { name: "State Agency" },
    attributes: ["Id", "name", "label"],
    raw: true,
  });
  if (!role) throw new Error('Role "State Agency" not found');

  const state = await db.states.findOne({
    where: db.sequelize.where(
      db.sequelize.fn("LOWER", db.sequelize.col("name")),
      "west bengal"
    ),
    attributes: ["Id", "name"],
    raw: true,
  });
  if (!state) throw new Error('State "West Bengal" not found');

  const existing = await db.users.findOne({
    where: { username: USERNAME },
    attributes: ["Id", "username", "roleId", "stateId"],
  });
  if (existing) {
    console.log(
      JSON.stringify(
        {
          alreadyExists: true,
          Id: existing.Id,
          username: USERNAME,
          role: role.name,
          state: state.name,
          password: PASSWORD,
        },
        null,
        2
      )
    );
    await db.sequelize.close();
    return;
  }

  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const user = await db.users.create({
    firstName: "West Bengal",
    lastName: "State Agency",
    name: "West Bengal State Agency",
    username: await encryptIfPossible(USERNAME),
    email: await encryptIfPossible(EMAIL),
    phoneNumber: await encryptIfPossible(PHONE),
    passwordHash,
    roleId: role.Id,
    stateId: state.Id,
    districtId: null,
    blockId: null,
    isActive: true,
  });

  console.log(
    JSON.stringify(
      {
        created: true,
        Id: user.Id,
        username: USERNAME,
        email: EMAIL,
        phoneNumber: PHONE,
        password: PASSWORD,
        role: role.name,
        state: state.name,
        stateId: state.Id,
        roleId: role.Id,
      },
      null,
      2
    )
  );
  await db.sequelize.close();
})().catch(async (error) => {
  console.error(error);
  try {
    await db.sequelize.close();
  } catch {}
  process.exit(1);
});
