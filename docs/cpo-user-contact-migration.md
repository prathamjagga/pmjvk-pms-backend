# CPO user contact and password migration

The initial migration `20261216110000-sync-cpo-user-contact-profiles-and-passwords.js` updates the 82 existing CPO district accounts and resets their passwords. Since deployed migrations are not rerun when their source is edited, `20261216130000-refresh-cpo-user-contact-profiles.js` is the forward-only profile correction for deployments that already recorded the initial migration. It updates existing accounts from the latest client-provided contact list without resetting passwords or creating users. It also synchronizes profile fields on any additional active CPO account in the same district, so an older duplicate cannot keep displaying stale contact details; only the marked canonical account is eligible for the workbook phone number. Both migrations maintain name, designation, department/ministry, mobile number (when not owned by another account), email, state, and district. The initial migration adds the nullable `users.department` column; the refresh migration ensures it exists. Contact credentials use the existing encryption format. When a row contains multiple email addresses, the first is stored in `email` and the remainder in `alternateEmailId`. User-management list/detail responses and `GET /api/v1/pms/cpo-cno/admin/cpo-users` include department.

Password history is serialized as JSON and explicitly cast to PostgreSQL `JSONB` when written, avoiding PostgreSQL array-to-JSON type ambiguity.

The migration soft-deactivates duplicate Keshav Kumar CPO accounts while preserving their linked records. It retains the account mapped to the workbook district; if that district has multiple possible keepers, the migration fails rather than guessing.

If a workbook phone number is already assigned to another non-deleted account, the migrations preserve that CPO account's current phone/username and continue the other profile updates. The completion log reports the number of skipped phone updates so those conflicts can be resolved separately. The profile-refresh migration does not write `passwordHistory` JSONB, so it avoids the prior JSON input parsing failure.

Before running migrations in each environment:

1. Take a database backup and confirm the target environment.
2. Provide `CPO_USERS_RESET_PASSWORD` through the deployment secret manager. Do not commit the password or place it in migration source.
3. Ensure `LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY` and `LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY` are configured.
4. Run the normal migration command (`npm run migration`).
5. Remove the one-time password secret from the migration environment after it completes.

All matched CPO accounts receive the configured password as a bcrypt hash, their prior bcrypt hash is retained in password history, and `tokenVersion` is incremented to invalidate existing sessions. Because this applies a shared password, treat it as temporary and rotate it individually after rollout. This data migration is irreversible; restore the backup to undo it.
