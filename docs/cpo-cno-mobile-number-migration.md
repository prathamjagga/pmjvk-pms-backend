# CPO mobile-number migration

The district-officer provisioning migration did not populate client mobile
numbers. This forward migration contains the approved district-to-mobile
mapping, so the workbook is **not required on the deployment server**.

The migration updates matched CPO users' encrypted `phoneNumber` and `username`
fields. If a phone number changes, it increments `tokenVersion` to invalidate
existing login tokens. It does not change account status or project
assignments. The approved hold for TENKASI remains unchanged; ADILABAD has no
valid workbook mobile and remains null.

The migration contains sensitive contact data. Keep the migration and
repository private; do not publish or copy the mapping into logs. Back up the
live database, then ensure the deployment environment has the database
configuration and both `LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY` and
`LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY`.

The final client workbook supersedes this initial contact sync. Apply
`20261214130000-sync-final-cpo-contacts-and-projects.js` after the older
migrations to update all 82 officer profiles and sync the 175 client project
records. Each officer account is kept in one
district, and its active assignments are restricted to that district's
client-listed projects. The
client-listed JHOT20170271 project is explicitly excluded, and any other
client-listed project not marked PMJVK or mapped to a different district is
also omitted from CPO assignments. These exclusions do not change global
project or district data. The duplicate number in
the final workbook is retained only for Pratapgarh; the Chamba account's phone
and username are left unset to avoid a duplicate mobile login. The Tenkasi
mobile already owned by another active user is also excluded from CPO
phone/username fields; the Tenkasi profile and its project assignments are still
synced. The migration is self-contained and does not need the workbook on the
deployment server.

Run the final client sync migration:

```powershell
npx sequelize-cli db:migrate --to 20261214130000-sync-final-cpo-contacts-and-projects.js
```

The final migration validates the CPO role, all 82 district accounts, unique
district matches, and all 175 project IDs before applying changes in one
transaction. Client project mappings whose database district differs from the
listed CPO district are skipped rather than aborting the sync. If a mapped
mobile number belongs to another active user, only that CPO account's phone and
username are left null; its profile and district project assignments are still
synced. The skipped count is logged without exposing phone numbers. The
migration is intentionally irreversible; restore the prior user fields and
assignments from the database backup if rollback is required.

The follow-up migration
`20261214172000-correct-cpo-project-scope-and-duplicate-account.js` disables
the active Keshav Kumar CPO account with a null phone number only when exactly
one same-district account with a phone number is present. It also deallocates
legacy CPO assignments created automatically from the officer's district.
These assignments are not the client-approved project mapping. Apply the
follow-up after deploying the matching application code:

```powershell
npx sequelize-cli db:migrate --to 20261214172000-correct-cpo-project-scope-and-duplicate-account.js
```

The duplicate account is soft-deleted rather than physically removed so
historical records remain intact. The cleanup is irreversible; back up the
database before applying it.

Verify non-null values for the active client cohort. Fields are encrypted at
rest, so check counts rather than reading plaintext phone numbers in SQL:

```sql
SELECT
    COUNT(*) AS "cpoAccounts",
    COUNT(*) FILTER (WHERE "phoneNumber" IS NOT NULL) AS "phoneNumbersSet",
    COUNT(*) FILTER (WHERE "username" IS NOT NULL) AS "usernamesSet"
FROM public.users
WHERE "nodelOfficerName" = 'CPO Appointment Order 09.12.2026'
  AND COALESCE("isActive", FALSE) = TRUE
  AND COALESCE("isDeleted", 0) = 0;
```
