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

Provide one or more comma-separated values in the `programs` query parameter. Values are case-insensitive: `ABP`, `ADP`, and `PMDDKY`.

```bash
curl.exe -X GET "http://localhost:3000/api/v1/pms/master/program-locations?programs=ABP,ADP"
```

The response contains all blocks with `isABP = 1` when ABP is selected and all districts with the selected district flags set to `1`. Multiple selections use OR behavior; blocks and districts are returned separately. `counts` gives the number of records in each returned array.

Use the optional `stateId` parameter for state-level results, or `districtId` for district-level results. Omitting both returns India-wide results. `districtId` can be used without `stateId`; if both are provided, the district must belong to that state.

```bash
# State level
curl.exe -X GET "http://localhost:3000/api/v1/pms/master/program-locations?programs=ABP,ADP&stateId=STATE_ID"

# District level
curl.exe -X GET "http://localhost:3000/api/v1/pms/master/program-locations?programs=ABP,ADP&districtId=DISTRICT_ID"
```

```json
{
  "statusCode": "200",
  "statusMessage": "Document Found",
  "data": {
    "programs": ["ABP", "ADP"],
    "counts": {
      "blocks": 0,
      "districts": 0
    },
    "blocks": [],
    "districts": []
  }
}
```

For a single selection, use for example `?programs=PMDDKY`. For all three, use `?programs=ABP,ADP,PMDDKY`. The endpoint uses the existing master-route authentication (JWT or service key).

**Note:** On Windows PowerShell, `curl` may be aliased to `Invoke-WebRequest`. Use `curl.exe` or run the commands in Git Bash / WSL for the above syntax to work as-is.
