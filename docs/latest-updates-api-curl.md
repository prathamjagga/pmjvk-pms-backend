# Latest Updates API Documentation

## Base URL
`http://localhost:3000/api/v1/latest-update`

## 1) Get Latest Updates (Paginated)

Returns latest updates with pagination.

### Endpoint
`GET /`

### Query Parameters
- `page` (optional, default: `1`)
- `limit` (optional, default: `20`)

### cURL
```sh
curl --location 'http://localhost:3000/api/v1/latest-update?page=1&limit=20'
```

### Sample Success Response
```json
{
  "statusCode": "200",
  "statusMessage": "Found",
  "data": [
    {
      "Id": "ltupdt000000001",
      "heading": "Workshop on project implementation scheduled for State Nodal Officers",
      "url": "https://pmjvk.minorityaffairs.gov.in/assets/site/main/frontend/pdf/PMJVK_Guidelines.pdf",
      "date": "2026-04-07",
      "createdBy": null,
      "updatedBy": null,
      "createdAt": "2026-04-07T00:00:00.000Z",
      "updatedAt": "2026-04-07T00:00:00.000Z"
    }
  ],
  "pagination": {
    "total": 4,
    "page": 1,
    "limit": 20,
    "totalPages": 1
  }
}
```

### Notes
- Results are ordered by `date DESC`, then `createdAt DESC`.
- When `page`/`limit` are not provided, defaults are used.
