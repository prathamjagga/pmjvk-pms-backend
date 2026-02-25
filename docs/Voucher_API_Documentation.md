# Voucher Management API Documentation

This document outlines the API endpoints and data structures for the Voucher Management System. It is intended for the frontend development team to integrate dynamic voucher functionality.

## Base URL
`http://localhost:3000/api/v1/voucher` (Adjust host and port as necessary)

## Authentication
All endpoints require a Bearer Token in the Authorization header:
`Authorization: Bearer <your_jwt_token>`

## Data Models

### Voucher Object
| Field | Type | Description |
|---|---|---|
| `id` | String | Unique identifier for the voucher |
| `voucherNumber` | String | Auto-generated unique voucher number (e.g., "PROJ-01") |
| `projectId` | String | ID of the associated project |
| `expenseType` | String | Type of expense (e.g., "Travel", "Material") |
| `amount` | Decimal | Amount of the voucher |
| `status` | String | Current status of the voucher ("Pending", "Approved", "Rejected") |
| `currentStage` | String | Current approval stage ("L1", "L2", "L3", "Completed") |
| `description` | String | Description of the expense |
| `voucherDate` | Date | Date of the voucher |
| `attachmentUrl` | String | URL to the uploaded attachment |
| `createdBy` | String | ID of the user who created the voucher |

### Approval Object
| Field | Type | Description |
|---|---|---|
| `level` | String | Approval level ("L1", "L2", "L3") |
| `status` | String | Status of this approval step ("Pending", "Approved", "Rejected", "Waiting") |
| `approver` | String | Name of the approver (if actioned) |
| `date` | Date | Date of the action |
| `note` | String | Remarks or comments from the approver |

---

## Endpoints

### 1. Create a New Voucher
**Endpoint:** `POST /`
**Content-Type:** `multipart/form-data`

**Description:** Creates a new voucher. Supports file upload for attachments.

**Form Data Parameters:**
- `projectId` (Required): ID of the project.
- `expenseType` (Required): Type of expense.
- `amount` (Required): Amount.
- `description` (Optional): Description.
- `voucherDate` (Optional): Date of voucher (YYYY-MM-DD).
- `attachment` (Optional): File object.

**cURL Example:**
```bash
curl --location 'http://localhost:3000/api/v1/voucher' \
--header 'Authorization: Bearer <your_token>' \
--form 'projectId="PROJ123"' \
--form 'expenseType="Travel"' \
--form 'amount="5000"' \
--form 'description="Site visit expenses"' \
--form 'voucherDate="2023-10-27"' \
--form 'attachment=@"/path/to/invoice.pdf"'
```

**Response (Success):**
```json
{
  "status": "success",
  "data": {
    "Id": "unique_id",
    "voucherNumber": "PROJ-01",
    "status": "Pending",
    ...
  }
}
```

### 2. Get All Vouchers
**Endpoint:** `GET /`

**Description:** Retrieves a paginated list of vouchers.

**Query Parameters:**
- `page` (Optional): Page number (default: 1).
- `limit` (Optional): Items per page (default: 10).
- `search` (Optional): Search by voucher number.
- `status` (Optional): Filter by status.
- `projectId` (Optional): Filter by project.

**cURL Example:**
```bash
curl --location 'http://localhost:3000/api/v1/voucher?page=1&limit=10&status=Pending' \
--header 'Authorization: Bearer <your_token>'
```

**Response (Success):**
```json
{
  "status": "success",
  "data": {
    "data": [
      {
        "id": "unique_id",
        "voucherNumber": "PROJ-01",
        "project": { "name": "Project Name" },
        "amount": 1000.00,
        "expenseType": "Travel",
        "createdBy": "User Name",
        "status": "Pending",
        "approvals": {
          "L1": "Pending",
          "L2": "Waiting",
          "L3": "Waiting"
        }
      },
      ...
    ],
    "total": 100,
    "page": 1
  }
}
```

### 3. Get Voucher by ID
**Endpoint:** `GET /:id`

**Description:** Retrieves detailed information about a specific voucher, including its approval timeline.

**cURL Example:**
```bash
curl --location 'http://localhost:3000/api/v1/voucher/VOUCHER_ID_123' \
--header 'Authorization: Bearer <your_token>'
```

**Response (Success):**
```json
{
  "status": "success",
  "data": {
    "id": "unique_id",
    "number": "PROJ-01",
    "project": "Project Name",
    "amount": 1000.00,
    "expenseType": "Travel",
    "description": "Trip to site",
    "attachment_url": "path/to/file.pdf",
    "timeline": [
      {
        "level": "L1",
        "status": "Approved",
        "approver": "Manager Name",
        "date": "2023-10-27T10:00:00Z",
        "note": "Approved"
      },
      {
        "level": "L2",
        "status": "Pending",
        "approver": null,
        "date": null,
        "note": null
      },
      ...
    ]
  }
}
```

### 4. Update Approval Status
**Endpoint:** `PUT /:id/action`

**Description:** Updates the status of a specific approval step (Approve/Reject).

**Body Parameters:**
- `level` (Required): The approval level being acted upon (e.g., "L1").
- `action` (Required): Action to take ("APPROVE" or "REJECT").
- `remarks` (Optional): Comments regarding the action.

**cURL Example:**
```bash
curl --location --request PUT 'http://localhost:3000/api/v1/voucher/VOUCHER_ID_123/action' \
--header 'Authorization: Bearer <your_token>' \
--header 'Content-Type: application/json' \
--data '{
    "level": "L1",
    "action": "APPROVE",
    "remarks": "Approved for processing"
}'
```

**Response (Success):**
```json
{
  "status": "success",
  "data": {
    "status": "Approved",
    "remarks": "Looks good",
    ...
  }
}
```

### 5. Send to IFMIS
**Endpoint:** `POST /send-to-ifmis`

**Description:** Sends selected vouchers to the IFMIS system.

**Body Parameters:**
- `voucherIds` (Required): Array of voucher IDs to send.

**cURL Example:**
```bash
curl --location 'http://localhost:3000/api/v1/voucher/send-to-ifmis' \
--header 'Authorization: Bearer <your_token>' \
--header 'Content-Type: application/json' \
--data '{
    "voucherIds": ["voucher_id_1", "voucher_id_2"]
}'
```

**Response (Success):**
```json
{
  "status": "success",
  "data": {
    "message": "Sent to IFMIS",
    "voucherIds": ["id1", "id2"]
  }
}
```
