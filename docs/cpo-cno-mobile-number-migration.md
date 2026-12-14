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

Run the new migration:

```powershell
npx sequelize-cli db:migrate --to 20261211170000-sync-cpo-user-mobile-numbers.js
```

The migration validates the CPO role, the 82 marked district accounts, and
unique district matches. If a mapped mobile number belongs to another active
user, all CPO accounts using that number are skipped to avoid a login collision;
the skipped count is logged without exposing phone numbers. Those accounts
remain null until the conflict is resolved. The migration is intentionally
irreversible; restore the prior user fields from the database backup if
rollback is required.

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
