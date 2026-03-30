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

### 6. Sparsh Dashboard Counts
**Endpoint:** `GET /sparsh-dashboard-counts`

**Description:** Returns aggregated bill counts for Sparsh dashboard.

**Authentication:** Bearer token required.

**cURL Example:**
```bash
curl --location 'http://localhost:3000/api/v1/voucher/sparsh-dashboard-counts' \
--header 'Authorization: Bearer <your_token>'
```

**Response (Success):**
```json
{
  "status": "success",
  "data": {
    "totalBills": 23,
    "totalBillsAtMinistry": 21,
    "totalBillsPendingAtState": 1,
    "totalApprovedBillsAtMinistry": 0,
    "totalRejectedBillsAtMinistry": 0,
    "totalPendingBillsAtMinistry": 21
  }
}
```

### 7. Sparsh Dashboard Records
**Endpoint:** `GET /sparsh-dashboard-records`

**Description:** Returns paginated bill records for Sparsh dashboard with filters.

**Authentication:** Bearer token required.

**Query Parameters:**
- `page` (Optional): Page number (default: `1`).
- `size` (Optional): Page size (default: `10`).
- `stateId` (Optional): Filter by state ID.
- `districtId` (Optional): Filter by district ID.
- `currentBillStatus` (Optional): One of `"Approved by Ministry"`, `"Rejected by Ministry"`, `"Pending"`.
- `billDateFrom` (Optional): Filter start date in `YYYY-MM-DD` (applied on `voucherDate`).
- `billDateTo` (Optional): Filter end date in `YYYY-MM-DD` (applied on `voucherDate`).

**cURL Example:**
```bash
curl --location 'http://localhost:3000/api/v1/voucher/sparsh-dashboard-records?page=1&size=10&stateId=STATE_ID&districtId=DISTRICT_ID&currentBillStatus=Pending&billDateFrom=2026-03-01&billDateTo=2026-03-31' \
--header 'Authorization: Bearer <your_token>'
```

**Response (Success):**
```json
{
  "status": "success",
  "data": {
    "page": 1,
    "size": 10,
    "totalRecords": 2,
    "totalPages": 1,
    "data": [
      {
        "projectId": "PRJ123",
        "projectUniqueId": "PROJ-UNIQ-001",
        "stateId": "ST001",
        "stateName": "Assam",
        "districtId": "DIST001",
        "districtName": "Kamrup",
        "totalCostApproved": "15000000.0000",
        "centralShareApproved": "9000000.0000",
        "totalCentralUcReceived": 1200000,
        "centralUcPercent": 13.3333333333,
        "pfmsBillSubmnDate": "2026-03-12",
        "pfmsId": "PFMS-123",
        "centralShare": 9000000,
        "stateShare": 6000000,
        "billAmount": "250000.0000",
        "voucherDate": "2026-03-10",
        "totalExpenditure": null,
        "utilization": null,
        "voucherApprovalRemarks": [
          { "level": "L1", "status": "NA", "remarks": "Not applicable: created by State" },
          { "level": "L2", "status": "NA", "remarks": "Not applicable: created by State" },
          { "level": "L3", "status": "Pending", "remarks": "Awaiting action" }
        ],
        "currentBillStatus": "Pending"
      }
    ]
  }
}
```
