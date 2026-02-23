## Administrative Sanction – Submit API

This API creates an administrative sanction for a project.  
Sanctions can only be created for **non-proposal** projects; if the project has `isProposal: true`, the request is rejected.

---

### Endpoint

- **Method**: `POST`
- **URL**: `http://localhost:3000/api/v1/administrative_sanction/submit`
- **Auth**: _As per your app_ (e.g. bearer token if configured)
- **Content-Type**: `application/json`

---

### Request Body

| Field                   | Type   | Required | Description                          |
|-------------------------|--------|----------|--------------------------------------|
| `projectId`             | string | Yes      | Project ID (must exist and not be a proposal) |
| `sanctionDocumentPdfPath` | string | No       | Path/URL to sanction PDF document    |
| `sanctionDate`          | string | No       | Sanction date (e.g. `YYYY-MM-DD`)    |
| `sanctionAmount`        | number | No       | Sanction amount                      |

---

### Request – Example (Linux/macOS, Git Bash, WSL)

```sh
curl --location 'http://localhost:3000/api/v1/administrative_sanction/submit' \
  --header 'Content-Type: application/json' \
  --data '{
    "projectId": "PROJECT_ID_HERE",
    "sanctionDocumentPdfPath": "http://localhost:3000/uploads/files/2026/02/sanction-doc.pdf",
    "sanctionDate": "2026-02-01",
    "sanctionAmount": 500000
  }'
```

---

### Request – Example (Windows PowerShell)

```powershell
curl.exe --location "http://localhost:3000/api/v1/administrative_sanction/submit" `
  --header "Content-Type: application/json" `
  --data '{\"projectId\": \"PROJECT_ID_HERE\", \"sanctionDocumentPdfPath\": \"http://localhost:3000/uploads/files/2026/02/sanction-doc.pdf\", \"sanctionDate\": \"2026-02-01\", \"sanctionAmount\": 500000}'
```

Or build the body in a variable:

```powershell
$body = @{
  projectId = "PROJECT_ID_HERE"
  sanctionDocumentPdfPath = "http://localhost:3000/uploads/files/2026/02/sanction-doc.pdf"
  sanctionDate = "2026-02-01"
  sanctionAmount = 500000
} | ConvertTo-Json

Invoke-RestMethod -Uri "http://localhost:3000/api/v1/administrative_sanction/submit" -Method Post -Body $body -ContentType "application/json"
```

---

### Successful Response (200)

```json
{
  "statusCode": "200",
  "statusMessage": "Document created successfully",
  "data": {
    "Id": "abc123xyz",
    "sanctionDocumentPdfPath": "http://localhost:3000/uploads/files/2026/02/sanction-doc.pdf",
    "sanctionDate": "2026-02-01",
    "sanctionAmount": 500000,
    "projectId": "PROJECT_ID_HERE",
    "createdBy": "1",
    "updatedBy": "1",
    "createdAt": "2026-02-12T...",
    "updatedAt": "2026-02-12T..."
  }
}
```

- **`data`**: The created administrative sanction record (includes `Id`, dates, and audit fields).

---

### Error Responses

**Missing `projectId` (400):**

```json
{
  "statusCode": "400",
  "statusMessage": "projectId is required",
  "error": "projectId is required"
}
```

**Project not found (400):**

```json
{
  "statusCode": "400",
  "statusMessage": "Project not found",
  "error": "Project not found"
}
```

**Project is a proposal – sanction not allowed (400):**

```json
{
  "statusCode": "400",
  "statusMessage": "Administrative sanction cannot be created for a proposal project",
  "error": "Administrative sanction cannot be created for a proposal project"
}
```

**Internal error (500):**

```json
{
  "statusCode": "500",
  "statusMessage": "Server Error!!",
  "error": { ... }
}
```

---

### Typical Flow

1. Ensure the project exists and is **not** a proposal (`isProposal` must be `false`).
2. Optionally upload a sanction PDF using the File Upload API and use the returned `data.path` as `sanctionDocumentPdfPath`.
3. Call this submit API with `projectId` and any of `sanctionDocumentPdfPath`, `sanctionDate`, `sanctionAmount` as needed.
