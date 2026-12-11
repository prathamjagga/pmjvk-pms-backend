# CPO mobile-number migration

The district-officer provisioning migration creates CPO users but does not
contain client mobile numbers. This forward migration uses the client workbook
to update matched CPO users' encrypted `phoneNumber` and `username` fields.
When a phone number changes, it also increments `tokenVersion` to invalidate
existing login tokens. It does not change account status or project assignments.

Do not commit the workbook or its phone-number data. Back up the live database
and run the dry-run sync first from the repository root in an environment
configured for the intended database:

```powershell
$env:CPO_CLIENT_WORKBOOK_PATH = "D:\secure-data\CPO-client-workbook.xlsx"
node scripts\syncCpoClientWorkbook.js $env:CPO_CLIENT_WORKBOOK_PATH
```

Check that the summary reports the expected phone-number updates and only the
known accounts without a valid workbook number. The sync requires the database
configuration, `LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY`, and
`LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY`.

Then run the forward migration:

```powershell
npx sequelize-cli db:migrate --to 20261211170000-sync-cpo-user-mobile-numbers.js
```

The migration reuses the workbook sync's strict CPO cohort validation and
updates only matched phone/username fields (plus `tokenVersion` when needed).
The migration is intentionally irreversible; restore from the database backup
if a rollback is required. Remove the workbook path from the shell afterward:

```powershell
Remove-Item Env:CPO_CLIENT_WORKBOOK_PATH
```

Verify non-null values for the client cohort. The fields are encrypted at rest,
so SQL should be used to check nullness/counts, not to read plaintext numbers:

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

Accounts without a valid mobile number in the workbook remain null; do not
invent or infer phone numbers for them.
