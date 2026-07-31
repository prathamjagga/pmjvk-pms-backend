

## 1. List by role — projects

`GET /list-by-role`

```bash
curl -G "http://localhost:3000/api/v1/pms/project/list-by-role" \
  --header "Authorization: Bearer <JWT_TOKEN>" \
  --data-urlencode "search=" \
  --data-urlencode "page=1" \
  --data-urlencode "limit=100" \
  --data-urlencode "onlyIncludeEligibleAmtProjects=false" \
  --data-urlencode "stateName=" \
  --data-urlencode "stateId=" \
  --data-urlencode "districtId=" \
  --data-urlencode "billDate=" \
  --data-urlencode "amount=" \
  --data-urlencode "bypassCache=false" \
  --data-urlencode "fieldOfficerAssigned=" \
  --data-urlencode "includeProjectAssignments=false" \
  --data-urlencode "stateOfficerAssigned=" \
  --data-urlencode "districtOfficerAssigned=" \
  --data-urlencode "onlyIncludeGeoTagEligibleProjects=false" \
  --data-urlencode "sectorId=" \
  --data-urlencode "projectId=" \
  --data-urlencode "minCost=" \
  --data-urlencode "maxCost=" \
  --data-urlencode "centralUcPending=" \
  --data-urlencode "stateUcPending=" \
  --data-urlencode "whetherGirlsCentric=" \
  --data-urlencode "isPmjvk=" \
  --data-urlencode "pqProjectTypeId=" \
  --data-urlencode "approvalYear=" \
  --data-urlencode "sortKey=projectName" \
  --data-urlencode "sortOrder=ASC" \
  --data-urlencode "export=false" \
  --data-urlencode "onlySelectIds=false" \
  --data-urlencode "fetchAllMatchingIds=false"
```

| Param | Type | Notes |
|---|---|---|
| `search` | string | Matches `projectName` or `projectUniqueId` |
| `page` | number | Default `1` |
| `limit` | number | Default `100` |
| `onlyIncludeEligibleAmtProjects` | `true`/`false` | Only projects with pending central eligibility |
| `stateName` | string | Partial match on state name |
| `stateId` | string | State ID filter |
| `districtId` | string | District ID filter |
| `billDate` | date string | If year ≥ 2026, restricts to PMJVK scheme projects |
| `amount` | number | Min pending central amount; values > 1000 treated as lakhs (÷ 100000) |
| `bypassCache` | `true`/`false` | Skip Redis cache |
| `fieldOfficerAssigned` | `1`/`0` | `1` = assigned, `0` = unassigned |
| `includeProjectAssignments` | `true`/`false` | Include assignment details in response |
| `stateOfficerAssigned` | `1`/`0` | Same as above for state officer |
| `districtOfficerAssigned` | `1`/`0` | Same as above for district officer |
| `onlyIncludeGeoTagEligibleProjects` | `true`/`false` | Only projects with geo-tag-eligible units |
| `sectorId` | string | Sector filter |
| `projectId` | string | Single project filter |
| `minCost` / `maxCost` | number | Total project cost range; > 1000 treated as lakhs |
| `centralUcPending` | `true`/`false` | Filter by pending central UC |
| `stateUcPending` | `true`/`false` | Filter by pending state UC |
| `whetherGirlsCentric` | `true`/`false` | `true` = girls-centric only |
| `isPmjvk` | `true`/`false` or `1`/`0` | PMJVK project filter |
| `pqProjectTypeId` | string / string[] | One or more PQ project type IDs (`IN` filter). Comma-separated (`22,33`) or repeated (`pqProjectTypeId=22&pqProjectTypeId=33`) |
| `approvalYear` | string | Maps to `yearApproval` |
| `sortKey` | string | `updatedAt`, `projectName`, `totalProjectCost` (default: `projectName`) |
| `sortOrder` | string | `ASC` or `DESC` (default: `ASC`) |
| `export` | `true`/`false` | `true` returns Excel file instead of JSON |
| `onlySelectIds` | `true`/`false` | Return only project IDs |
| `fetchAllMatchingIds` | `true`/`false` | With `onlySelectIds=true`, return all matching IDs (no pagination) |

---

## 2. List by role — units

`GET /units-list-by-role`

```bash
curl -G "http://localhost:3000/api/v1/pms/project/units-list-by-role" \
  --header "Authorization: Bearer <JWT_TOKEN>" \
  --data-urlencode "search=" \
  --data-urlencode "page=1" \
  --data-urlencode "limit=100" \
  --data-urlencode "onlyIncludeEligibleAmtProjects=false" \
  --data-urlencode "stateName=" \
  --data-urlencode "stateId=" \
  --data-urlencode "districtId=" \
  --data-urlencode "billDate=" \
  --data-urlencode "amount=" \
  --data-urlencode "bypassCache=false" \
  --data-urlencode "onlyIncludeGeoTagEligibleProjects=false" \
  --data-urlencode "sectorId=" \
  --data-urlencode "projectId=" \
  --data-urlencode "minCost=" \
  --data-urlencode "maxCost=" \
  --data-urlencode "minUnitCost=" \
  --data-urlencode "maxUnitCost=" \
  --data-urlencode "centralUcPending=" \
  --data-urlencode "stateUcPending=" \
  --data-urlencode "whetherGirlsCentric=" \
  --data-urlencode "isPmjvk=" \
  --data-urlencode "isEligibleForGeotagging=" \
  --data-urlencode "pqProjectTypeId=" \
  --data-urlencode "approvalYear=" \
  --data-urlencode "sortKey=titleOrProjectName" \
  --data-urlencode "sortOrder=ASC" \
  --data-urlencode "onlySelectIds=false" \
  --data-urlencode "fetchAllMatchingIds=false"
```

| Param | Type | Notes |
|---|---|---|
| `search` | string | Matches `unitCode`, `titleOrProjectName`, `projectName`, `projectUniqueId` |
| `page` / `limit` | number | Pagination (defaults `1` / `100`) |
| `onlyIncludeEligibleAmtProjects` | `true`/`false` | Same as projects API |
| `stateName` / `stateId` / `districtId` | string | Location filters |
| `billDate` / `amount` | string/number | Same logic as projects API |
| `bypassCache` | `true`/`false` | Skip Redis cache |
| `onlyIncludeGeoTagEligibleProjects` | `true`/`false` | Only units from geo-tag-eligible projects |
| `sectorId` | string / string[] | One or more sector IDs (`IN` filter). Comma-separated or repeated query params |
| `projectId` | string | Single project filter |
| `minCost` / `maxCost` | number | Project total cost range |
| `minUnitCost` / `maxUnitCost` | number | Unit cost range (> 1000 treated as lakhs) |
| `centralUcPending` / `stateUcPending` | `true`/`false` | UC pending filters |
| `whetherGirlsCentric` / `isPmjvk` | `true`/`false` or `1`/`0` | Project attribute filters |
| `isEligibleForGeotagging` | `true`/`false` | Filter by geotagging eligibility flag |
| `pqProjectTypeId` | string / string[] | One or more PQ project type IDs (`IN` filter). Comma-separated or repeated query params |
| `approvalYear` | string | Maps to `yearApproval` |
| `sortKey` | string | `updatedAt`, `titleOrProjectName`, `unitCost`, `unitCode` (default: `titleOrProjectName`) |
| `sortOrder` | string | `ASC` or `DESC` |
| `onlySelectIds` | `true`/`false` | Return only unit IDs |
| `fetchAllMatchingIds` | `true`/`false` | Return all matching unit IDs (no pagination) |

---

## 3. Mark / unmark for geotagging

`POST /mark-unmark-for-geotagging`

### Option A — specific units

```bash
curl -X POST "http://localhost:3000/api/v1/pms/project/mark-unmark-for-geotagging" \
  --header "Authorization: Bearer <JWT_TOKEN>" \
  --header "Content-Type: application/json" \
  --data '{
    "mark": true,
    "unitIds": ["unit-id-1", "unit-id-2"]
  }'
```

### Option B — select all matching filters (bulk)

```bash
curl -X POST "http://localhost:3000/api/v1/pms/project/mark-unmark-for-geotagging" \
  --header "Authorization: Bearer <JWT_TOKEN>" \
  --header "Content-Type: application/json" \
  --data '{
    "mark": false,
    "selectAll": true,
    "excludedUnitIds": ["unit-id-to-skip"],
    "search": "",
    "onlyIncludeEligibleAmtProjects": "false",
    "stateName": "",
    "stateId": "",
    "districtId": "",
    "billDate": "",
    "amount": "",
    "onlyIncludeGeoTagEligibleProjects": "false",
    "sectorId": "",
    "projectId": "",
    "minCost": "",
    "maxCost": "",
    "minUnitCost": "",
    "maxUnitCost": "",
    "centralUcPending": "",
    "stateUcPending": "",
    "whetherGirlsCentric": "",
    "isPmjvk": "",
    "isEligibleForGeotagging": "",
    "pqProjectTypeId": "",
    "approvalYear": "",
    "sortKey": "titleOrProjectName",
    "sortOrder": "ASC"
  }'
```

| Body param | Required | Notes |
|---|---|---|
| `mark` | **Yes** | `true` = set `isNigrani = 1`, `false` = set `isNigrani = 0` |
| `unitIds` | Yes* | Array or comma-separated string of unit IDs |
| `selectAll` | No | `true` = apply to all units matching filters below |
| `excludedUnitIds` | No | Unit IDs to skip when `selectAll=true` |
| Filter fields | No | Same filters as **units-list-by-role** (used when `selectAll=true`) |

\* `unitIds` is required unless `selectAll=true`.

**Response shape:**
```json
{
  "mark": true,
  "updatedCount": 5,
  "unitIds": ["..."]
}
```

---

## 4. GET all PQ Project Types

```
curl -X GET "http://localhost:3000/api/v1/pms/master/getAllPqProjectTypes"
```
---

## 5. Geotagging eligible units summary

`GET /geotagging-eligible-units-summary`

Uses the **same query filters / role scope as `units-list-by-role`**.

Same filter params as **units-list-by-role** (state/district/role/search/cost/UC/`isNigrani`/etc.).

| Response field | Logic |
|---|---|
| `totalGeotaggingEligibleUnits` | Scoped units with `isNigrani = 1` (active, not dropped) |
| `geotaggedUnits` | Scoped eligible + `isGeotagged = 1` |
| `nonGeotaggedUnits` | Scoped eligible + `COALESCE(isGeotagged,0) = 0` |
| `totalGeotaggingEligibleUnitsStates` | Distinct `stateId`s with >=1 eligible unit in scope |
| `totalUnits` | India-wide (no filters/role geo-scope): dashboard KPI. Scoped: unit-row count under same filters as `units-list-by-role` |
| `totalUnitsNotEligibleForGeotagging` | `totalUnits - totalGeotaggingEligibleUnits` |
