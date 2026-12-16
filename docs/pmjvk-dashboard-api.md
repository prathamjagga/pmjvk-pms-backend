# PMJVK Dashboard API Documentation

Base path: `/api/v1/pms/dashboard`

All endpoints below are **GET** requests. Responses use the standard envelope:

```json
{
  "statusCode": "200",
  "statusMessage": "Document Found",
  "data": { }
}
```

Validation errors return HTTP **203** with:

```json
{
  "statusCode": "203",
  "statusMessage": "Invalid status. Allowed values: ...",
  "error": []
}
```

---

## Data model notes

These APIs aggregate **project units** (`projectUnitDetails`), not parent projects. Field names such as `totalProjects` and `completedProjects` are kept for backward compatibility, but the values represent **unit counts**.

The `pmjvk-dashboard` response also includes `totalProjectRecords`, the number
of distinct parent project records after the requested filters are applied.
In CPO mode, this can be compared with
`/api/v1/pms/cpo-cno/my-projects.totalCount`;
`totalProjects` and `totalUnits` retain their existing unit-count meanings. In CPO mode,
`data.counts.totalProjectRecords` carries the same distinct-project count.

| Rule | Description |
|------|-------------|
| Base entity | `projectUnitDetails` (one row = one unit) |
| Soft delete | Units with `isDeleted = 1` are excluded |
| Approved only | Parent project must have `refStatusId = 1` |
| MSDP split | Controlled by `isMsdp` (see below) |
| Overdue | Returned as `0` in all responses; not computed yet |

### Unit status logic

| Status | Condition |
|--------|-----------|
| **Functional** | `noOfUnitsFunctional > 0` |
| **Completed** | `noOfUnitsCompleted > 0` or `noOfUnitsCompletedNotFunctional > 0`, excluding Functional units |
| **WIP** | Not Functional/Completed **and** `noOfUnitsWorkInProgress > 0` |
| **Not Started** | Neither Functional, Completed, nor WIP (`total - other statuses`) |
| **Overdue** | Always `0` (placeholder in API) |

PMJVK unit-list and project status drill-down endpoints support `status=Functional`;
those units are not included in the Completed bucket.

### Infra vs non-infra

Split uses parent project `pqProjectTypeId`:

- **Infra:** `pqProjectTypeId` is set and not `'22'`
- **Non-infra:** `pqProjectTypeId = '22'`

### Backend-only unit-detail exclusions

For non-CPO requests, the following parent projects are excluded until UI filters exist:

- IAY (`msdpItemsName` or `refSubItemsName` = `IAY`)
- Drinking water (`pqProjectTypeId = '17'`)
- Hand pump (`pqProjectTypeId = '29'`)
- Sanitation (`pqProjectTypeId = '20'`)
- Cybergram (`refSubItemsName = 'Cybergram'`)

CPO responses include Drinking Water, HandPump, and Sanitation project types in nested unit details. IAY and Cybergram remain excluded.

### Caching

Responses are cached in Redis for **600 seconds** when Redis is available. Cache keys include all query parameters.

---

## Common query parameters

Used by most filtered endpoints unless noted otherwise.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `stateId` | string | No | Filter units by `projectUnitDetails.stateId` |
| `districtId` | string | No | Filter units by `projectUnitDetails.districtId` |
| `year` | number | No | Financial year **start year** of project approval (e.g. `2023`) |
| `status` | string | No | Unit status filter. Allowed: `Completed`, `WIP`, `Not Started`, `Overdue`, `All` |
| `aspirationalBlock` | string | No | `"true"` — only units in aspirational blocks |
| `isMsdp` | string | No | `"true"` = MSDP (approval year ≤ 2017), `"false"` or omitted = PMJVK (approval year ≥ 2018). **Default: PMJVK** |
| `greaterThan150Cr` | string | No | `"true"` — only projects with `totalProjectCost > 1500000000` |
| `specialStatus` | string | No | `BDP`, `100 Days`, `PMO Monitored`, `Greater than 150cr` |
| `isCPO` | string | No | `"true"` — scope supported dashboard and `/project/units-list-by-role` requests to active PMJVK projects assigned to active CPO users |

When `isCPO=true`, a non-CPO authenticated user can request this mode; the caller
does not need a CPO/CNO role. Results use the global set of active PMJVK
projects assigned to active CPO users, located in districts marked `isCPO=true`,
and having eligible Nigrani units.

An authenticated CPO account is always restricted to its own active CPO project
assignments on the supported dashboard endpoints, even if `isCPO` is omitted or
set to `false`. The account's assigned projects are intersected with the
eligible set above (including PMJVK, non-deleted projects in CPO-marked
districts with eligible Nigrani units); CPO dashboard responses also exclude
CGO projects and dropped/to-be-dropped units. Assignments may cover more than
one district; the dashboard and map include only eligible assigned projects.
`stateId` and `districtId` filters can narrow this set but cannot widen it. For
accounts whose eligible assigned projects are in one district, the server
enforces that project location. For other roles, optional `stateId` and
`districtId` filters narrow the requested global CPO set. Requests without
`isCPO=true` retain the regular dashboard behavior for other roles. The
paginated project-units endpoint is an exception: without `isCPO=true`, it
returns the regular project set plus active CPO-assigned projects.

For `pmjvk-dashboard`, CPO mode keeps the existing dashboard metrics and adds
an India → state → district hierarchy under `data.state`, following the
`program-locations` response structure. `data.level` is `india`, `state`, or
`district` according to the supplied location filters. `totalUnits` at the
dashboard, state, and district levels is the unit total for the assigned
projects (net of dropped units); it includes all units in those projects, not
only Nigrani-eligible units. In CPO mode, to-be-dropped units are also excluded
from dashboard unit totals and nested `unitDetails`, and CGO projects are
excluded.
Each district includes its page of unit records in `unitDetails`. In CPO mode,
`page` and `size` apply independently to each project district (defaults: page
`1`, size `1000`; maximum size: `100000`), so one district's records do not
push another district's records onto a later page. Per-district state and CGO
pagination metadata is in `data.unitDetailsPagination.byDistrict`.

```json
{
  "level": "india",
  "counts": {
    "states": 1,
    "districts": 1,
    "totalProjectRecords": 8,
    "totalUnits": 120
  },
  "state": [
    {
      "Id": "state001",
      "name": "State Y",
      "counts": { "districts": 1, "projects": 8, "totalUnits": 120 },
      "totalUnits": 120,
      "districts": [
        {
          "Id": "district001",
          "name": "District X",
          "stateId": "state001",
          "stateName": "State Y",
          "totalUnits": 120,
          "projectCount": 8,
          "counts": { "projects": 8, "totalUnits": 120 }
        }
      ]
    }
  ]
}
```

For CPO dashboard responses, the unit records are nested under their project
district:

```json
{
  "unitDetailsPagination": {
    "paginationMode": "perDistrict",
    "unitsList": {
      "total": 6799,
      "page": 1,
      "size": 1000,
      "totalPages": 1,
      "returned": 6799
    },
    "cgoUnitsList": {
      "total": 4,
      "page": 1,
      "size": 1000,
      "totalPages": 1,
      "returned": 4
    },
    "byDistrict": [
      {
        "stateId": "state001",
        "districtId": "district001",
        "stateName": "State Y",
        "districtName": "District X",
        "unitsList": {
          "total": 12,
          "page": 1,
          "size": 1000,
          "totalPages": 1,
          "returned": 12
        },
        "cgoUnitsList": null
      }
    ]
  },
  "state": [
    {
      "name": "State Y",
      "districts": [
        {
          "name": "District X",
          "unitDetails": [
            {
              "Id": "unit001",
              "unitId": "U-001",
              "lat": 28.6139,
              "lng": 77.209,
              "district": { "name": "District X" },
              "state": { "name": "State Y" },
              "status": "WIP"
            }
          ]
        }
      ]
    }
  ]
}
```

### Example request (common filters)

```http
GET /api/v1/pms/dashboard/pmjvk-dashboard?stateId=abc123&year=2023&status=WIP&isMsdp=false
```

To view the global CPO-assigned project set, a non-CPO user can send
`isCPO=true` with an authenticated Bearer token:

```http
GET /api/v1/pms/dashboard/pmjvk-dashboard?isCPO=true&isMsdp=false
```

The existing project-unit list also accepts the same scope flag:
```http
GET /api/v1/pms/project/units-list-by-role?isCPO=true&page=1&limit=20&minUnitCost=500&excludeToBeDroppedUnits=true
```

---

## 1. Main dashboard

**`GET /pmjvk-dashboard`**

Summary metrics, status breakdown, sector progress, and block-level unit counts.

### Query parameters

All [common query parameters](#common-query-parameters).

### Sample request

```http
GET /api/v1/pms/dashboard/pmjvk-dashboard?stateId=state001&status=All&isMsdp=false
```

### Sample response

```json
{
  "statusCode": "200",
  "statusMessage": "Document Found",
  "data": {
    "totalProjects": 1250,
    "totalUnits": 1250,
    "totalDroppedUnits": 0,
    "infraUnits": 980,
    "nonInfraUnits": 270,
    "totalProjectCostSum": 4500000000,
    "totalInfraProjectCostSum": 3800000000,
    "totalNonInfraProjectCostSum": 700000000,
    "totalCentralSupport": 2000000000,
    "totalStateSupport": 500000000,
    "total_central_uc_received": 1200000000,
    "total_state_uc_received": 300000000,
    "total_central_uc_pending": 800000000,
    "total_state_uc_pending": 200000000,
    "central_share_utilization_percentage": 60,
    "state_share_utilization_percentage": 60,
    "statusCounts": {
      "totalProjects": 1250,
      "Completed": 400,
      "WIP": 350,
      "Not Started": 500,
      "Overdue": 0
    },
    "specialStatusCounts": {
      "totalProjects": 1250,
      "BDP": 120,
      "100 Days": 45,
      "PMO Monitored": 30,
      "Greater than 150cr": 5
    },
    "sectorWiseProgress": [
      {
        "sectorId": "sector001",
        "sectorName": "Education",
        "totalProjects": 200,
        "totalProjectsPercentage": 16,
        "centralSupportSum": 500000000,
        "totalUnitsCompleted": 80,
        "totalEffectiveUnits": 200,
        "financialProgressPercent": 55.5,
        "physicalProgressPercent": 40
      }
    ],
    "blocksList": [
      {
        "blockId": "block001",
        "blockName": "Block A",
        "districtName": "District X",
        "stateName": "State Y",
        "totalProjects": 15,
        "totalCompletedProjects": 6,
        "blockLat": 28.6139,
        "blockLong": 77.2090
      }
    ]
  }
}
```

---

## 2. Paginated project units list

**`GET /pmjvk-dashboard-project-units-paginated`**

Returns parent projects grouped with their unit details. Pagination `total` counts **units**, but the list is grouped by parent project.

Without `isCPO=true`, this endpoint includes the regular PMJVK unit results
plus units from active CPO-assigned projects. Drinking Water, HandPump, and
Sanitation projects are included in this endpoint regardless of CPO assignment.
The existing IAY and Cybergram exclusions remain. With `isCPO=true`, the
endpoint returns only active CPO-assigned non-CGO projects and excludes
dropped and to-be-dropped units.

### Query parameters

All [common query parameters](#common-query-parameters), plus:

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `page` | number | `1` | Page number (1-based) |
| `size` | number | `1000` | Page size (max `100000`) |
| `minCost` | number | - | Minimum `projectFinancialDetails.totalProjectCost` (non-Nigrani only; applied as-is) |
| `maxCost` | number | - | Maximum `projectFinancialDetails.totalProjectCost` (non-Nigrani only; applied as-is) |

### Sample request

```http
GET /api/v1/pms/dashboard/pmjvk-dashboard-project-units-paginated?stateId=state001&page=1&size=50
```

### Sample response

```json
{
  "statusCode": "200",
  "statusMessage": "Document Found",
  "data": {
    "projectsList": [
      {
        "projectId": "proj001",
        "projectName": "School Building Project",
        "projectBlockName": "Block A",
        "projectDistrictName": "District X",
        "projectStateName": "State Y",
        "totalProjectCost": 5000000,
        "projectUnits": [
          {
            "Id": "unit001",
            "unitId": "U-001",
            "titleOrProjectName": "School Building - Unit 1",
            "lat": 28.6139,
            "lng": 77.2090,
            "pincode": 110001,
            "block": { "Id": "block001", "name": "Block A" },
            "district": { "Id": "dist001", "name": "District X" },
            "state": { "Id": "state001", "name": "State Y" },
            "departmentName": "Education Dept",
            "address": "123 Main St",
            "projectDurationMonths": 24,
            "attachments": [
              {
                "Id": "att001",
                "entityId": "unit001",
                "entityType": "PROJECT_UNIT_IMAGE",
                "attachmentType": "image",
                "name": "site-photo.jpg",
                "path": "/uploads/..."
              }
            ]
          }
        ]
      }
    ],
    "pagination": {
      "total": 1250,
      "page": 1,
      "size": 50,
      "totalPages": 25
    }
  }
}
```

---

## 3. Header data

**`GET /pmjvk-dashboard-header-data`**

High-level counts for dashboard header widgets.

### Query parameters

All [common query parameters](#common-query-parameters).

### Sample request

```http
GET /api/v1/pms/dashboard/pmjvk-dashboard-header-data?stateId=state001&isMsdp=false
```

### Sample response

```json
{
  "statusCode": "200",
  "statusMessage": "Document Found",
  "data": {
    "numberOfAspirationalBlocks": 42,
    "numberOfCompletedProjects": 400,
    "totalProjects": 1250,
    "totalBeneficiaries": 85000
  }
}
```

> `totalProjects` and `numberOfCompletedProjects` are unit counts.

---

## 4. State-wise status counts

**`GET /pmjvk-dashboard-statewise-status-counts`**

Per-state unit status breakdown with UC/financial aggregates.

### Query parameters

All [common query parameters](#common-query-parameters).

### Sample request

```http
GET /api/v1/pms/dashboard/pmjvk-dashboard-statewise-status-counts?year=2023&isMsdp=false
```

### Sample response

```json
{
  "statusCode": "200",
  "statusMessage": "Document Found",
  "data": {
    "overall": {
      "totalProjects": 1250,
      "completedProjects": 400,
      "wipProjects": 350,
      "notStartedProjects": 500,
      "overdueProjects": 0,
      "totalCentralSupport": 2000000000,
      "totalStateSupport": 500000000,
      "total_central_uc_received": 1200000000,
      "total_state_uc_received": 300000000,
      "total_central_uc_pending": 800000000,
      "total_state_uc_pending": 200000000,
      "central_share_utilization_percentage": 60,
      "state_share_utilization_percentage": 60
    },
    "stateWise": [
      {
        "stateName": "State Y",
        "stateId": "state001",
        "totalProjects": 300,
        "completedProjects": 100,
        "wipProjects": 80,
        "notStartedProjects": 120,
        "overdueProjects": 0,
        "totalCentralSupport": 500000000,
        "totalStateSupport": 120000000,
        "total_central_uc_received": 300000000,
        "total_state_uc_received": 70000000,
        "total_central_uc_pending": 200000000,
        "total_state_uc_pending": 50000000,
        "central_share_utilization_percentage": 60,
        "state_share_utilization_percentage": 58.33
      }
    ]
  }
}
```

---

## 5. District-wise status counts

**`GET /pmjvk-dashboard-districtwise-status-counts`**

Same shape as state-wise, grouped by district.

### Query parameters

All [common query parameters](#common-query-parameters). `stateId` is commonly used to scope districts.

### Sample request

```http
GET /api/v1/pms/dashboard/pmjvk-dashboard-districtwise-status-counts?stateId=state001&status=Completed
```

### Sample response

```json
{
  "statusCode": "200",
  "statusMessage": "Document Found",
  "data": {
    "overall": {
      "totalProjects": 300,
      "completedProjects": 100,
      "wipProjects": 80,
      "notStartedProjects": 120,
      "overdueProjects": 0,
      "totalCentralSupport": 500000000,
      "totalStateSupport": 120000000,
      "total_central_uc_received": 300000000,
      "total_state_uc_received": 70000000,
      "total_central_uc_pending": 200000000,
      "total_state_uc_pending": 50000000,
      "central_share_utilization_percentage": 60,
      "state_share_utilization_percentage": 58.33
    },
    "districtWise": [
      {
        "districtName": "District X",
        "districtId": "dist001",
        "totalProjects": 150,
        "completedProjects": 50,
        "wipProjects": 40,
        "notStartedProjects": 60,
        "overdueProjects": 0,
        "totalCentralSupport": 250000000,
        "totalStateSupport": 60000000,
        "total_central_uc_received": 150000000,
        "total_state_uc_received": 35000000,
        "total_central_uc_pending": 100000000,
        "total_state_uc_pending": 25000000,
        "central_share_utilization_percentage": 60,
        "state_share_utilization_percentage": 58.33
      }
    ]
  }
}
```

---

## 6. Year-wise status counts

**`GET /pmjvk-dashboard-yearwise-status-counts`**

Unit counts grouped by project approval financial year.

### Query parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `stateId` | string | No | Filter units by state |
| `year` | number | No | Filter by approval year start |
| `isMsdp` | string | No | MSDP / PMJVK split (default PMJVK) |

Does **not** accept `status`, `districtId`, `specialStatus`, etc.

### Sample request

```http
GET /api/v1/pms/dashboard/pmjvk-dashboard-yearwise-status-counts?stateId=state001&isMsdp=false
```

### Sample response

```json
{
  "statusCode": "200",
  "statusMessage": "Document Found",
  "data": {
    "overall": {
      "totalProjects": 1250,
      "completedProjects": 400,
      "wipProjects": 350,
      "notStartedProjects": 500,
      "overdueProjects": 0
    },
    "yearWise": [
      {
        "year": "2024",
        "totalProjects": 400,
        "completedProjects": 120,
        "wipProjects": 150,
        "notStartedProjects": 130,
        "overdueProjects": 0
      },
      {
        "year": "2023",
        "totalProjects": 350,
        "completedProjects": 100,
        "wipProjects": 100,
        "notStartedProjects": 150,
        "overdueProjects": 0
      }
    ]
  }
}
```

---

## 7. State-wise aspirational block counts

**`GET /pmjvk-dashboard-statewise-aspirational-block-counts`**

Count of aspirational blocks per state (geography only; no unit/project filters).

### Query parameters

None.

### Sample request

```http
GET /api/v1/pms/dashboard/pmjvk-dashboard-statewise-aspirational-block-counts
```

### Sample response

```json
{
  "statusCode": "200",
  "statusMessage": "Document Found",
  "data": [
    {
      "stateName": "State Y",
      "stateId": "state001",
      "aspirationalBlockCount": 25
    },
    {
      "stateName": "State Z",
      "stateId": "state002",
      "aspirationalBlockCount": 18
    }
  ]
}
```

---

## 8. State-wise central release

**`GET /pmjvk-dashboard-statewise-central-release`**

Total central fund release per state (project-level financial data; only projects with at least one non-deleted unit).

### Query parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `year` | number | No | Approval year filter |
| `isMsdp` | string | No | MSDP / PMJVK split (default PMJVK) |

### Sample request

```http
GET /api/v1/pms/dashboard/pmjvk-dashboard-statewise-central-release?year=2023&isMsdp=false
```

### Sample response

```json
{
  "statusCode": "200",
  "statusMessage": "Document Found",
  "data": [
    {
      "stateName": "State Y",
      "stateId": "state001",
      "totalCentralRelease": 750000000
    },
    {
      "stateName": "State Z",
      "stateId": "state002",
      "totalCentralRelease": 620000000
    }
  ]
}
```

Results are ordered by `totalCentralRelease` descending.

---

## 9. State-wise utilization

**`GET /pmjvk-dashboard-statewise-utilization`**

Per-state central/state support, UC received, pending amounts, and utilization percentages.

### Query parameters

All [common query parameters](#common-query-parameters).

### Sample request

```http
GET /api/v1/pms/dashboard/pmjvk-dashboard-statewise-utilization?stateId=state001&isMsdp=false
```

### Sample response

```json
{
  "statusCode": "200",
  "statusMessage": "Document Found",
  "data": [
    {
      "stateId": "state001",
      "stateName": "State Y",
      "totalCentralSupport": 500000000,
      "totalStateSupport": 120000000,
      "total_central_uc_received": 300000000,
      "total_state_uc_received": 70000000,
      "total_central_uc_pending": 200000000,
      "total_state_uc_pending": 50000000,
      "central_share_utilization_percentage": 60,
      "state_share_utilization_percentage": 58.33
    }
  ]
}
```

---

## 10. Block counts

**`GET /pmjvk-dashboard-block-counts`**

Block-level unit counts. Uses approved-project filter only (does not apply full dashboard filters like `status`, `year`, etc.).

### Query parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `stateId` | string | No | Filter blocks by state |
| `districtId` | string | No | Filter blocks by district (takes precedence over `stateId`) |

### Sample request

```http
GET /api/v1/pms/dashboard/pmjvk-dashboard-block-counts?stateId=state001
```

### Sample response

```json
{
  "statusCode": "200",
  "statusMessage": "Document Found",
  "data": {
    "totalBlocks": 120,
    "totalAspirationalBlocks": 25,
    "blocksList": [
      {
        "blockId": "block001",
        "name": "Block A",
        "blockCode": "BLK001",
        "abpCode": "ABP001",
        "lat": 28.6139,
        "lng": 77.2090,
        "blockDistrictName": "District X",
        "blockStateName": "State Y",
        "totalProjects": 15,
        "totalCompletedProjects": 6
      }
    ],
    "aspirationalBlocksList": [
      {
        "blockId": "block002",
        "name": "Aspirational Block B",
        "blockCode": "BLK002",
        "abpCode": "ABP002",
        "lat": 28.7041,
        "lng": 77.1025,
        "blockDistrictName": "District X",
        "blockStateName": "State Y",
        "totalProjects": 8,
        "totalCompletedProjects": 3
      }
    ]
  }
}
```

> `totalProjects` and `totalCompletedProjects` on each block are unit counts.

---

## Endpoint summary

| Endpoint | Filters | Primary use |
|----------|---------|-------------|
| `GET /pmjvk-dashboard` | Common | Main dashboard summary |
| `GET /pmjvk-dashboard-project-units-paginated` | Common + `page`, `size` | Map / list of units |
| `GET /pmjvk-dashboard-header-data` | Common | Header KPIs |
| `GET /pmjvk-dashboard-statewise-status-counts` | Common | State breakdown |
| `GET /pmjvk-dashboard-districtwise-status-counts` | Common | District breakdown |
| `GET /pmjvk-dashboard-yearwise-status-counts` | `stateId`, `year`, `isMsdp` | Year trend |
| `GET /pmjvk-dashboard-project-status-units` | `projectId`, `status` | Project unit status drill-down (`Functional` supported) |
| `GET /pmjvk-dashboard-statewise-aspirational-block-counts` | None | Aspirational blocks map |
| `GET /pmjvk-dashboard-statewise-central-release` | `year`, `isMsdp` | Central release chart |
| `GET /pmjvk-dashboard-statewise-utilization` | Common | UC utilization chart |
| `GET /pmjvk-dashboard-block-counts` | `stateId`, `districtId` | Block-level counts |

---

## cURL examples

```sh
# Main dashboard
curl "http://localhost:3000/api/v1/pms/dashboard/pmjvk-dashboard?isMsdp=false"

# State-wise with filters
curl "http://localhost:3000/api/v1/pms/dashboard/pmjvk-dashboard-statewise-status-counts?stateId=state001&year=2023&status=WIP"

# Paginated units
curl "http://localhost:3000/api/v1/pms/dashboard/pmjvk-dashboard-project-units-paginated?page=1&size=20&districtId=dist001"

# Block counts
curl "http://localhost:3000/api/v1/pms/dashboard/pmjvk-dashboard-block-counts?stateId=state001"
```
