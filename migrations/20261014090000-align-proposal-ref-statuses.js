"use strict";

/**
 * Aligns the shared "refStatuses" master with the proposal workflow vocabulary.
 *
 * Legacy rows are renamed in place: "Id" and "legacyId" are untouched, so
 * projects."refStatusId" (stores Id) and "projectUnitDetails"."refStatusId"
 * (stores legacyId) keep pointing at the right row without any data update.
 *
 * Every statement matches on the pre-change value, so running UP_SQL again
 * (manually or via the migration) is a no-op.
 */
const UP_SQL = `
BEGIN;

-- 1. Old status -> new status (renamed in place).
UPDATE "refStatuses" AS rs
SET "name" = m.new_name,
    "label" = m.new_name,
    "updatedAt" = NOW()
FROM (VALUES
  (8,  'PENDING/ RETURNED BY STATE',  'RETURNED BY STATE'),
  (6,  'APPROVED BY SLC',             'SUBMITTED TO MINISTRY'),
  (17, 'NOT RECOMMENDED FOR SC [17]', 'NOT RECOMMENDED BY SC'),
  (18, 'PENDING/ RETURNED BY SC',     'RETURNED BY SC'),
  (9,  'NOT RECOMMENDED BY MINISTRY', 'NOT RECOMMENDED BY EC')
) AS m("legacyId", old_name, new_name)
WHERE rs."legacyId" = m."legacyId"
  AND UPPER(rs."name") = m.old_name;

-- 2. Statuses with no legacy equivalent.
INSERT INTO "refStatuses" ("Id", "name", "label", "legacyId", "createdAt", "updatedAt")
SELECT v."Id", v."name", v."name", v."legacyId", NOW(), NOW()
FROM (VALUES
  ('prpsts_notrslc', 'NOT RECOMMENDED FOR SLC', 52),
  ('prpsts_sentlm',  'SENT TO LINE MINISTRY',   47),
  ('prpsts_retec',   'RETURNED BY EC',          53)
) AS v("Id", "name", "legacyId")
WHERE NOT EXISTS (SELECT 1 FROM "refStatuses" rs WHERE UPPER(rs."name") = v."name")
  AND NOT EXISTS (SELECT 1 FROM "refStatuses" rs WHERE rs."Id" = v."Id");

UPDATE "refStatuses"
SET "label" = "name", "updatedAt" = NOW()
WHERE "Id" = 'prpsts_sentlm' AND "label" IS DISTINCT FROM "name";

-- 3. Retire the interim "ADMINISTRATIVE SANCTION GENERATED" row (superseded
--    by APPROVED) while nothing references it.
DELETE FROM "refStatuses" AS rs
WHERE rs."Id" = 'prpsts_asgen'
  AND NOT EXISTS (SELECT 1 FROM "projects" p WHERE p."refStatusId" = rs."Id")
  AND NOT EXISTS (SELECT 1 FROM "projectUnitDetails" pud WHERE pud."refStatusId" = rs."legacyId");

COMMIT;
`;

const DOWN_SQL = `
BEGIN;

UPDATE "refStatuses" AS rs
SET "name" = m.old_name,
    "label" = m.old_name,
    "updatedAt" = NOW()
FROM (VALUES
  (8,  'PENDING/ RETURNED BY STATE',  'RETURNED BY STATE'),
  (6,  'APPROVED BY SLC',             'SUBMITTED TO MINISTRY'),
  (17, 'NOT RECOMMENDED FOR SC [17]', 'NOT RECOMMENDED BY SC'),
  (18, 'PENDING/ RETURNED BY SC',     'RETURNED BY SC'),
  (9,  'NOT RECOMMENDED BY MINISTRY', 'NOT RECOMMENDED BY EC')
) AS m("legacyId", old_name, new_name)
WHERE rs."legacyId" = m."legacyId"
  AND UPPER(rs."name") = m.new_name;

DELETE FROM "refStatuses" AS rs
WHERE rs."Id" IN ('prpsts_notrslc', 'prpsts_sentlm', 'prpsts_retec')
  AND NOT EXISTS (SELECT 1 FROM "projects" p WHERE p."refStatusId" = rs."Id");

COMMIT;
`;

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(UP_SQL);
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(DOWN_SQL);
  },
};
