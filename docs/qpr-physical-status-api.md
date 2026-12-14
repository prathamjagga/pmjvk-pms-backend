# QPR Physical Status API

All endpoints require the existing PMS authentication token.

Base path: `/api/v1/pms/qpr`

## Project-wise summary

`GET /projects`

Optional query parameters:

- `page` (default `1`)
- `limit` (default `20`, maximum `100`)
- `search` (project name/code, unit code, or location)
- `projectId`
- `stateId`
- `districtId`
- `physicalStatus` (`Not Started`, `WIP`, `Completed`, or `Functional`)
- `pagination` (default `true`; set to `false` to return all matching projects)

Returns project name/code, infrastructure type, location, approval year,
sector, project type, sanctioned unit count, total cost (`totalCost`) and central share
(`centralShare`) in Rupees, QPR-updatable unit count (`units` and
`updateableUnits`), per-status unit counts,
and project stage (`Not Started`, `WIP`, `Completed`, `Functional`, `Mixed`, or
`Dropped / To Be Dropped`). Projects whose units are all dropped are excluded
from the response and summary; projects with units marked To Be Dropped remain
included. The response `meta.summary` contains totals for the selected
state/search/project filters. With
`pagination=false`, all matching projects are returned in `data` and the
`paginate` property is omitted. Status counts use the legacy per-unit status
counters, with QPR history transitions applied on top, and exclude Dropped and
To Be Dropped units. Non-infra project rows also include `progress`
status-bucket counts and update audit details.
Use `GET /units?projectId=...` to load individual Infra units for unit-wise
status updates.

The PMJVK dashboard aggregate APIs use the latest Non-infra QPR progress
snapshot for status counts only; project financial and other dashboard fields
remain unchanged.

## Update non-infra project progress

`POST /projects/:projectId/progress`

```json
{
  "notStarted": 4,
  "workStarted": 5,
  "completed": 4,
  "functional": 5
}
```

These are separate status-bucket counts as shown in the Non-infra progress
screen:

- `notStarted` = units yet to begin
- `workStarted` = WIP units
- `completed` = Completed units, excluding Functional
- `functional` = Functional

All four counts must add up to `updateableUnits` from the project list response.
Status progress is validated cumulatively to prevent backward movement. Every
accepted update is saved to progress history with timestamp and user details.

## List MSDP units

`GET /units`

Optional query parameters:

- `page` (default `1`)
- `limit` (default `20`, maximum `100`)
- `search` (unit name/code/ID or project name/ID)
- `projectId`
- `stateId`
- `districtId`

The list includes Dropped and To Be Dropped units with `isUpdatable: false`.
When no QPR status history exists, physical status is derived from the legacy
status counters. Each unit's project includes `yearOfApproval` from its
approval financial year. Each unit also includes `unitCost` and
`centralShareCost` in Rupees; the central share cost is calculated using the
project's central-support-to-total-cost ratio.

## Update multiple Infra unit statuses

`POST /units/physical-status/bulk`

```json
{
  "unitIds": ["UNIT_ID_1", "UNIT_ID_2"],
  "status": "Completed"
}
```

Accepts up to 100 unique unit IDs from Infra MSDP projects. The operation is
atomic: every unit must be eligible and make a valid forward-only status
transition, or none are updated. Dropped and To Be Dropped units are rejected.

## Update one Infra unit's physical status

`POST /units/:unitId/physical-status`

```json
{
  "status": "WIP"
}
```

Allowed values: `Not Started`, `WIP`, `Completed`, `Functional`.
The new status must rank later than the current status. Forward skips are
accepted; repeated or backward transitions are rejected. Dropped and To Be
Dropped units are rejected. The authenticated user ID/name and update time are
saved with every accepted change. Infra unit status counters are updated in the
same transaction, so project details and progress summaries reflect the latest
QPR status. Run the standard database migrations during deployment to backfill
statuses saved before this behavior was added.

## Get a unit's status history

`GET /units/:unitId/history`

Returns the current physical status and chronological status changes with the
date/time and user details for each change.
