- `POST /api/internal/projects/batch`
- `GET /api/internal/projects/all-financials`
- `GET /api/internal/projects/:projectId`
- `POST /api/v1/pms/internal/projects/:projectId/uc-update`
- `POST /api/internal/projects/:projectId/uc-update`
- `PATCH /api/internal/projects/:projectId/uc-reconciliation`
- `PATCH /api/internal/projects/:projectId/billed-amount`
- `GET /api/internal/projects/:projectId/milestones/:milestoneId`
- `POST /api/internal/users/batch`
- `POST /api/internal/contractors/batch`
- `POST /api/internal/permissions/check`
- `POST /api/internal/permissions/check-any`
- `POST /api/internal/users/by-roles`
- `GET /api/internal/states`
- `GET /api/internal/districts`
- `POST /api/internal/cache/invalidate`
- `GET /api/internal/qpr/units`
- `POST /api/internal/qpr/save-drop`
- `POST /api/internal/qpr/remove-drop`
- `POST /api/internal/qpr/upload-doc`
- `POST /api/internal/qpr/update-dropped-status`
- `GET /api/internal/mother-sanction`
- `GET /api/v1/pms/project/findAllProjects`
- `GET /api/v1/pms/project/filterProject`
- `PATCH /api/v1/pms/project/:id/saveSection`
- `POST /api/v1/pms/project/documents`
- `POST /api/v1/pms/project/init`
- `POST /api/v1/pms/project/submit-batch`
- `POST /api/v1/pms/project/save-financial-planning`
- `POST /api/v1/pms/project/:id/submit`
- `POST /api/v1/pms/project/:id/approve-or-reject`
- `POST /api/v1/pms/project/:id/send-for-financial-planning`
- `GET /api/v1/pms/project/dynamic-fields`
- `GET /api/v1/pms/project/list`
- `GET /api/v1/pms/project/list-by-role`
- `GET /api/v1/pms/project/units-list-by-role`
- `POST /api/v1/pms/project/mark-unmark-for-geotagging`
- `GET /api/v1/pms/project/mark-unmark-activity`
- `GET /api/v1/pms/project/geotagging-eligible-units-summary`
- `GET /api/v1/pms/project/list-v2`
- `GET /api/v1/pms/project/display-statuses`
- `GET /api/v1/pms/project/financial-info`
- `GET /api/v1/pms/project/milestones`
- `GET /api/v1/pms/project/milestones/list`
- `POST /api/v1/pms/project/assign-officer`
- `POST /api/v1/pms/project/remove-officers`
- `POST /api/v1/pms/project/assign-field-officer`
- `POST /api/v1/pms/project/edit-field-officer`
- `GET /api/v1/pms/project/project-assignments`
- `GET /api/v1/pms/project/user-assignments`
- `GET /api/v1/pms/project/getProjectByState`
- `GET /api/v1/pms/project/unit-attachments` — returns units grouped by status, including `Functional.Units`.
- `GET /api/v1/pms/project/unit-details/:id`
- `GET /api/v1/pms/qpr/projects`
- `POST /api/v1/pms/qpr/projects/:projectId/progress`
- `GET /api/v1/pms/qpr/units`
- `POST /api/v1/pms/qpr/units/physical-status/bulk`
- `POST /api/v1/pms/qpr/units/:unitId/physical-status`
- `GET /api/v1/pms/qpr/units/:unitId/history`
- `GET /api/v1/pms/project/get/:id(*)` — includes `unitsFunctional`; when the project-level value is missing, it is derived from non-deleted unit details.
- `POST /api/v1/pms/files/upload`
- `POST /api/v1/pms/login/login`
- `POST /api/v1/pms/login/webLogin`
- `POST /api/v1/pms/login/verifyOtp`
- `POST /api/v1/pms/login/generateCaptcha`
- `GET /api/v1/pms/mobile/dashboard`
- `GET /api/v1/pms/mobile/stateDashboard`
- `GET /api/v1/pms/mobile/getOfficerDetails`
- `GET /api/v1/pms/mobile/getProjectByStatus`
- `GET /api/v1/pms/mobile/getStateProjectByStatus`
- `GET /api/v1/pms/mobile/getProjectNotVisited`
- `POST /api/v1/pms/mobile/uploadMilestoneFiles`
- `POST /api/v1/pms/mobile/updateLatLng`
- `POST /api/v1/pms/mobile/updateFunctionality`
- `GET /api/v1/pms/master/getAllSectors`
- `GET /api/v1/pms/master/getAllProjectSchemes`
- `GET /api/v1/pms/master/getAllProjectTypes`
- `GET /api/v1/pms/master/getAllProjectSubTypes`
- `GET /api/v1/pms/master/getAllPromoterTypes`
- `GET /api/v1/pms/master/getAllTenderTypes`
- `GET /api/v1/pms/master/getAllTenderStatuses`
- `GET /api/v1/pms/master/getAllAreaTypes`
- `GET /api/v1/pms/master/getAllStates`
- `GET /api/v1/pms/master/getAllDistricts`
- `GET /api/v1/pms/master/getAllBlocks`
- `GET /api/v1/pms/master/getAllFinancialYears`
- `GET /api/v1/pms/master/getAllOrganizationTypes`
- `GET /api/v1/pms/master/getAllLineMinisteries`
- `GET /api/v1/pms/master/getAllLandAreaUnits`
- `GET /api/v1/pms/master/getAllRoles`
- `GET /api/v1/pms/master/getAllCGOs`
- `GET /api/v1/pms/master/getAllPqProjectTypes`
- `GET /api/v1/pms/dashboard/dashboard`
- `GET /api/v1/pms/dashboard/financial-summary`
- `GET /api/v1/pms/dashboard/project-type-state-summary`
- `GET /api/v1/pms/dashboard/homepage-data`
- `GET /api/v1/pms/dashboard/pmjvk-dashboard`
- `GET /api/v1/pms/dashboard/pmjvk-dashboard-sector-wise`
- `GET /api/v1/pms/dashboard/pmjvk-dashboard-project-units-paginated`
- `GET /api/v1/pms/dashboard/pmjvk-dashboard-header-data`
- `GET /api/v1/pms/dashboard/pmjvk-dashboard-statewise-status-counts`
- `GET /api/v1/pms/dashboard/pmjvk-dashboard-districtwise-status-counts`
- `GET /api/v1/pms/dashboard/pmjvk-dashboard-yearwise-status-counts`
- `GET /api/v1/pms/dashboard/pmjvk-dashboard-statewise-aspirational-block-counts`
- `GET /api/v1/pms/dashboard/pmjvk-dashboard-statewise-geotagged-breakdown`
- `GET /api/v1/pms/dashboard/pmjvk-dashboard-districtwise-geotagged-breakdown`
- `GET /api/v1/pms/dashboard/pmjvk-dashboard-yearwise-uc-status`
- `GET /api/v1/pms/dashboard/pmjvk-dashboard-mother-sanction`
- `GET /api/v1/pms/dashboard/pfms-data-aggregates`
- `POST /api/v1/pms/dashboard/sync-nigrani-geotag`
- `GET /api/v1/pms/dashboard/sync-nigrani-geotag/status`
- `POST /api/v1/pms/user`
- `PUT /api/v1/pms/user/:id`
- `POST /api/v1/pms/user/updateProfile`
- `POST /api/v1/pms/user/changeActiveStatus`
- `GET /api/v1/pms/user/countsByRole`
- `GET /api/v1/pms/user/getAllUsers`
- `GET /api/v1/pms/user/:id`
- `POST /api/v1/pms/administrative_sanction/submit`
- `GET /api/v1/pms/announcement`
- `GET /api/v1/pms/latest-update`
- `GET /api/v1/pms/roles/all-roles`
- `GET /api/v1/pms/roles/permission-mappings`
- `PUT /api/v1/pms/roles/permission-mappings`
- `GET /api/v1/pms/roles/permissions-config`
- `GET /api/v1/pms/roles/me/permissions`
- `GET /api/v1/pms/roles/role-permissions`
- `POST /api/v1/pms/roles/role-permissions`
- `PUT /api/v1/pms/roles/role-permissions`
- `POST /api/v1/pms/roles`
- `PUT /api/v1/pms/roles/:roleId`
- `DELETE /api/v1/pms/roles/:roleId`
- `GET /api/v1/pms/roles/list`
- `GET /api/v1/pms/roles/modules-list`
- `GET /api/v1/pms/roles/permissions-list`
- `GET /api/v1/pms/roles/full-matrix/:roleId`
- `POST /api/v1/pms/roles/modules`
- `PUT /api/v1/pms/roles/modules/:moduleId`
- `DELETE /api/v1/pms/roles/modules/:moduleId`
- `POST /api/v1/pms/roles/permissions`
- `PUT /api/v1/pms/roles/permissions/:permissionId`
- `DELETE /api/v1/pms/roles/permissions/:permissionId`
- `POST /api/v1/pms/contractor`
- `GET /api/v1/pms/contractor`
- `GET /api/v1/pms/contractor/:id`
- `PUT /api/v1/pms/contractor/:id`
- `DELETE /api/v1/pms/contractor/soft-delete`
- `POST /api/v1/pms/notification`
- `GET /api/v1/pms/notification/me`
- `GET /api/v1/pms/notification/me/unread-count`
- `PUT /api/v1/pms/notification/me/read-all`
- `PUT /api/v1/pms/notification/:id/read`
- `GET /api/v1/pms/gatishakti/unit-list`
- `GET /api/v1/pms/gatishakti/unit-data/:unitCode(*)`
- `GET /api/v1/pms/role-to-role-mapping`
- `GET /dev-admin`

### Gatishakti unit-list access and fetch tracking

`GET /api/v1/pms/gatishakti/unit-list` accepts a comma-separated
`GATISHAKTI_ALLOWED_IPS` environment variable. By default, access is allowed
from `164.100.211.94` and `164.100.12.61`. Set the variable to replace that
allowlist; only listed IP addresses are allowed and other requests receive
`403 Forbidden`. An unset or empty variable uses the default IPs. Restart the
API after changing the variable.

No request-log table is used for this endpoint. On a successful fetch, each
returned unit is marked in `projectUnitDetails` with `gatishaktifetch = 1` and
its first-fetch time in `datatime`. Later requests do not overwrite that
unit's original fetch time.

If the API is behind a reverse proxy, set its IP in
`GATISHAKTI_TRUSTED_PROXY_IPS`; the proxy must pass the client address in
`X-Forwarded-For`. Only requests received from a configured trusted proxy use
that header, preventing direct callers from spoofing it.
Before deploying, add the `gatishaktifetch` and `datatime` columns to
`projectUnitDetails` manually; no migration is provided for this change.

### UC reconciliation update

`POST /api/v1/pms/internal/projects/:projectId/uc-update` accepts UC amounts in
lakhs and requires a valid user JWT (send it as `Authorization: Bearer <token>`).
It also requires a multipart file field named `file`. The API saves that file
using the project's existing file-server upload flow and stores the returned
`/uploads/...` path.
`remarks` is optional and limited to 500 characters. JSON callers may instead
provide an already uploaded `ucDocument` URL/path.
Each successful update records the previous and new Central/State UC values in
`project_uc_reconciliation_history` in the same database transaction as the
current-value updates.
Apply pending migrations through
`20261202134500-fix-uc-history-certificate-id-type.js` before using this route.

The authenticated user's ID is saved as `updated_by`; `updatedBy` does not need
to be sent in the request body.

Example multipart request (PowerShell):

```powershell
curl.exe --request POST "http://localhost:3000/api/v1/pms/internal/projects/<projectId>/uc-update" `
  --header "Authorization: Bearer <JWT>" `
  --form "centralUcAmount=5.34" `
  --form "stateUcAmount=0" `
  --form "remarks=Revised UC submission" `
  --form "file=@C:\path\to\revised-certificate.pdf"
```

Existing clients may instead provide an already uploaded `ucDocument` URL/path:

```json
{
  "centralUcAmount": 5.34,
  "stateUcAmount": 0,
  "reconciliationId": "reconciliation-id",
  "updatedBy": "user-id",
  "remarks": "Revised UC submission",
  "ucDocument": "/uploads/uc/revised-certificate.pdf"
}
```

The `/api/internal/projects/:projectId/uc-update` route is also retained for
backward compatibility. The `/api/v1/pms/internal` prefix is exposed only for
this `POST .../uc-update` endpoint; other internal routes are not mounted there.
The existing `PATCH /api/internal/projects/:projectId/uc-reconciliation` endpoint
is retained unchanged for backward compatibility.
