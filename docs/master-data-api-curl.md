# Master Data API – cURL Request & Response

Base URL: `http://localhost:3000/api/v1/master`

All endpoints are **GET** and require no request body. Response format is consistent: `{ statusCode, statusMessage, data }`.

---

## 1. GetAll Sectors

**cURL:**

```bash
curl -X GET "http://localhost:3000/api/v1/master/getAllSectors"
```

**Response (200 OK):**

```json
{
  "statusCode": "200",
  "statusMessage": "Document Found",
  "data": [
    {
      "Id": "8xw17v87us3hjgi",
      "name": "EDUCATION",
      "label": "EDU",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    },
    {
      "Id": "zo36vnecn5b884h",
      "name": "HEALTHCARE",
      "label": "HEALTH",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    },
    {
      "Id": "dxjeam4pygv769j",
      "name": "HOUSING",
      "label": "HOUSE",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    },
    {
      "Id": "j21lirazc0kml3q",
      "name": "INFRASTRUCTURE",
      "label": "INFRA",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    },
    {
      "Id": "lg7ze5lmm78o7sj",
      "name": "SANITATION",
      "label": "SANIT",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    },
    {
      "Id": "8zoz9djjdptmeu1",
      "name": "WATER_SUPPLY",
      "label": "WATER",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    }
  ]
}
```

---

## 2. GetAll Project Schemes

**cURL:**

```bash
curl -X GET "http://localhost:3000/api/v1/master/getAllProjectSchemes"
```

**Response (200 OK):**

```json
{
  "statusCode": "200",
  "statusMessage": "Document Found",
  "data": [
    {
      "Id": "ahxuaj1skehv38y",
      "name": "AMRUT",
      "label": "Atal Mission for Rejuvenation",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    },
    {
      "Id": "1qjmwl2j5wzs5v9",
      "name": "PMGSY",
      "label": "Pradhan Mantri Gram Sadak Yojana",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    },
    {
      "Id": "fxb9q4dga9vhn55",
      "name": "PMJVK",
      "label": "Pradhan Mantri Jan Vikas Karyakram",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    },
    {
      "Id": "ihnd42wooqmbv6t",
      "name": "SMART_CITY",
      "label": "Smart Cities Mission",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    }
  ]
}
```

---

## 3. GetAll Project Types

**cURL:**

```bash
curl -X GET "http://localhost:3000/api/v1/master/getAllProjectTypes"
```

**Response (200 OK):**

```json
{
  "statusCode": "200",
  "statusMessage": "Document Found",
  "data": [
    {
      "Id": "sil2w1zyaasihiv",
      "name": "EDUCATION",
      "label": "Education",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    },
    {
      "Id": "ta800orh5mpbj6n",
      "name": "HEALTHCARE",
      "label": "Healthcare",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    },
    {
      "Id": "hcw2pxk0zghy31b",
      "name": "HOUSING",
      "label": "Housing",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    },
    {
      "Id": "x5gw73tyy8dokio",
      "name": "INFRASTRUCTURE",
      "label": "Infrastructure",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    },
    {
      "Id": "xprc7oce5ldsad7",
      "name": "SANITATION",
      "label": "Sanitation",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    },
    {
      "Id": "hox8vfd2ga2dozq",
      "name": "WATER_SUPPLY",
      "label": "Water Supply",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    }
  ]
}
```

---

## 4. GetAll Promoter Types

**cURL:**

```bash
curl -X GET "http://localhost:3000/api/v1/master/getAllPromoterTypes"
```

**Response (200 OK):**

```json
{
  "statusCode": "200",
  "statusMessage": "Document Found",
  "data": [
    {
      "Id": "sij1nx8yvkdz3x6",
      "name": "CENTRAL_GOVT",
      "label": "Central Government",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    },
    {
      "Id": "zfhz54ykgp9sec2",
      "name": "LOCAL_BODY",
      "label": "Local Body",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    },
    {
      "Id": "e0d6ssbdr0la9xz",
      "name": "PRIVATE_ENTITY",
      "label": "Private Entity",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    },
    {
      "Id": "yk4tmbpjjs77sei",
      "name": "STATE_GOVT",
      "label": "State Government",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    }
  ]
}
```

---

## 5. GetAll Tender Types

**cURL:**

```bash
curl -X GET "http://localhost:3000/api/v1/master/getAllTenderTypes"
```

**Response (200 OK):**

```json
{
  "statusCode": "200",
  "statusMessage": "Document Found",
  "data": [
    {
      "Id": "5hywtqx3sxc1i9o",
      "name": "E_TENDER",
      "label": "E-Tender",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    },
    {
      "Id": "cgjtv54xqc9vksh",
      "name": "LIMITED_TENDER",
      "label": "Limited Tender",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    },
    {
      "Id": "58vldgbtcn20v4j",
      "name": "OPEN_TENDER",
      "label": "Open Tender",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    },
    {
      "Id": "5jexxi5y32rj81q",
      "name": "SINGLE_TENDER",
      "label": "Single Tender",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    }
  ]
}
```

---

## 6. GetAll Tender Statuses

**cURL:**

```bash
curl -X GET "http://localhost:3000/api/v1/master/getAllTenderStatuses"
```

**Response (200 OK):**

```json
{
  "statusCode": "200",
  "statusMessage": "Document Found",
  "data": [
    {
      "Id": "uxyrp1vbcc8hmkz",
      "name": "AWARDED",
      "label": "Awarded",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    },
    {
      "Id": "p0nza2z99omj6p3",
      "name": "BID_RECEIVED",
      "label": "Bid Received",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    },
    {
      "Id": "n3rvvt1st3uyfzb",
      "name": "CANCELLED",
      "label": "Cancelled",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    },
    {
      "Id": "4nxm17xdrzhgjwe",
      "name": "DRAFT",
      "label": "Draft",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    },
    {
      "Id": "6ih4xgt4pd7ajx1",
      "name": "PUBLISHED",
      "label": "Published",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    },
    {
      "Id": "m5vofe1o7p3adlq",
      "name": "UNDER_EVALUATION",
      "label": "Under Evaluation",
      "createdAt": "2026-02-18T06:35:10.342Z",
      "updatedAt": "2026-02-18T06:35:10.342Z"
    }
  ]
}
```

---

## Summary

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/getAllSectors` | GET | List all sectors |
| `/getAllProjectSchemes` | GET | List all project schemes |
| `/getAllProjectTypes` | GET | List all project types |
| `/getAllPromoterTypes` | GET | List all promoter types |
| `/getAllTenderTypes` | GET | List all tender types |
| `/getAllTenderStatuses` | GET | List all tender statuses |
| `/getAllRoles` | GET | List all roles |

## Program Locations

**Endpoint:** `GET /api/v1/pms/master/program-locations`

Select one or more comma-separated values in `programs`: `ABP`, `ADP`, and/or `PMDDKY`. The response drills down from India to state, district, and blocks. By default, pagination is off and the full nested result is returned. Add `pagination=true` to paginate the current level; `page` defaults to 1 and `limit` defaults to 10 (maximum 100). At India level it paginates states, at state level districts, and at district level blocks. Use `pagination=false` to explicitly request the full result.

```bash
# India level: state summaries and counts
curl.exe -X GET "http://localhost:3000/api/v1/pms/master/program-locations?programs=ABP,ADP,PMDDKY"

# State level: districts and counts
curl.exe -X GET "http://localhost:3000/api/v1/pms/master/program-locations?programs=ABP,ADP,PMDDKY&stateId=STATE_ID"

# District level: blocks and counts
curl.exe -X GET "http://localhost:3000/api/v1/pms/master/program-locations?programs=ABP,ADP,PMDDKY&stateId=STATE_ID&districtId=DISTRICT_ID"

# Paginated: next page of India-level states
curl.exe -X GET "http://localhost:3000/api/v1/pms/master/program-locations?programs=ABP,ADP,PMDDKY&pagination=true&page=2&limit=10"

# Disable pagination explicitly
curl.exe -X GET "http://localhost:3000/api/v1/pms/master/program-locations?programs=ABP,ADP,PMDDKY&pagination=false"
```

The standard response wrapper contains `data` directly; there is no `hierarchy` or duplicate `states` property. `data.counts` gives combined selected-program totals. `data.programCounts` gives separate `{ states, districts, blocks }` counts for each selected program (for example `programCounts.ABP`, `programCounts.ADP`, and `programCounts.PMDDKY`). `data.state` is a nested state array; each state contains district and block counts, and each district contains its block count plus block records. With `stateId` or `districtId`, counts and nested data are scoped to that selection. The selected-level `districts`, `district`, and `blocks` properties remain available. When pagination is enabled, paging metadata is returned as `paginate` alongside `data`; counts continue to report full scoped totals. At district level, `counts.blocks` matches the program block list and `counts.totalBlocks` is the total number of blocks in that district. `stateId` and `districtId` use database IDs.

ABP includes only blocks with `isABP = 1`; its state and district counts are based on states/districts containing those blocks. ADP and PMDDKY include districts with their respective flag set to `1` and the blocks in those districts. District objects include `isCPO` to identify districts with a provisioned CPO. In hierarchical block records, the minority population fields are omitted; when ADP or PMDDKY is selected, `isADP` and `isPMDDKY` are included from the block's parent district. Multi-select combines selected program locations and deduplicates blocks and districts.

The previous flat response is still available at `GET /api/v1/pms/master/program-locations/flat`. The previous `/program-locations/hierarchy` route remains as a compatibility alias.

**Note:** On Windows PowerShell, `curl` may be aliased to `Invoke-WebRequest`. Use `curl.exe` or run the commands in Git Bash / WSL for the above syntax to work as-is.
