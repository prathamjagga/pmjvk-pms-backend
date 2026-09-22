# Finance Admin & Valid States – cURL

Base: `http://localhost:3002/api/v1/pms`  
Auth: `Authorization: Bearer <TOKEN>` on all finance-admin routes  
Optional file field on create/patch: `document` (multipart)

---

## Master – Get All Valid States

States list excluding UT/excluded names.

| Param | — |
|---|---|
| (none) | |

```bash
curl -X GET "http://localhost:3002/api/v1/pms/master/getAllValidStates"
```

---

## Mother Sanction

### Create
Creates a mother sanction (`status` = DRAFT). Required: `stateId`, `sanctionNumber`, `financialYear`.

| Param | Meaning |
|---|---|
| amountAllocated | Allocated amount |
| releaseDate | Release date (YYYY-MM-DD) |
| stateId | State id |
| sanctionNumber | Sanction number |
| remarks | Remarks |
| financialYear | Financial year id |
| document | Optional file |

```bash
curl -X POST "http://localhost:3002/api/v1/pms/finance-admin/motherSanction" \
  -H "Authorization: Bearer <TOKEN>" \
  -F "amountAllocated=1000000" \
  -F "releaseDate=2026-04-01" \
  -F "stateId=<STATE_ID>" \
  -F "sanctionNumber=MS-2026-001" \
  -F "remarks=remarks" \
  -F "financialYear=<FY_ID>" \
  -F "document=@/path/to/file.pdf"
```

### Update
Patch mother sanction. Uploading `document` marks status APPROVED.

| Param | Meaning |
|---|---|
| id | Path – record id |
| amountAllocated / releaseDate / stateId / sanctionNumber / remarks / financialYear | Optional fields to update |
| document | Optional file (approves) |

```bash
curl -X PATCH "http://localhost:3002/api/v1/pms/finance-admin/motherSanction/<ID>" \
  -H "Authorization: Bearer <TOKEN>" \
  -F "amountAllocated=1200000" \
  -F "releaseDate=2026-04-15" \
  -F "stateId=<STATE_ID>" \
  -F "sanctionNumber=MS-2026-001" \
  -F "remarks=updated" \
  -F "financialYear=<FY_ID>" \
  -F "document=@/path/to/file.pdf"
```

### List
List / Excel export mother sanctions.

| Param | Meaning |
|---|---|
| page | Page number (default 1) |
| size | Page size (default 10) |
| stateId | Filter by state |
| financialYear | Filter by FY id |
| status | Filter by status name (`DRAFT` / `APPROVED`) |
| search | ILIKE on `sanctionNumber` |
| excel | `true` → Excel download |

```bash
curl -X GET "http://localhost:3002/api/v1/pms/finance-admin/motherSanction/list?page=1&size=10&stateId=<STATE_ID>&financialYear=<FY_ID>&status=DRAFT&search=MS-2026&excel=false" \
  -H "Authorization: Bearer <TOKEN>"
```

Alias: `GET /motherSanction/list` (same filters)

---

## CFI Returns

### Create
Required: `financialYear`, and exactly one of `stateId` or `cgoId`.

| Param | Meaning |
|---|---|
| amount | Amount |
| returnDate | Return date |
| stateId | State id (xor with cgoId) |
| cgoId | CGO id (xor with stateId) |
| sanctionNo | UTR/Challan |
| remarks | Remarks |
| financialYear | FY id |
| document | Optional file |

```bash
curl -X POST "http://localhost:3002/api/v1/pms/finance-admin/cfiReturns" \
  -H "Authorization: Bearer <TOKEN>" \
  -F "amount=50000" \
  -F "returnDate=2026-05-01" \
  -F "stateId=<STATE_ID>" \
  -F "sanctionNo=UTR123" \
  -F "remarks=remarks" \
  -F "financialYear=<FY_ID>" \
  -F "document=@/path/to/file.pdf"
```

CGO-scoped create (use `cgoId` instead of `stateId`):

```bash
curl -X POST "http://localhost:3002/api/v1/pms/finance-admin/cfiReturns" \
  -H "Authorization: Bearer <TOKEN>" \
  -F "amount=50000" \
  -F "returnDate=2026-05-01" \
  -F "cgoId=<CGO_ID>" \
  -F "sanctionNo=UTR123" \
  -F "remarks=remarks" \
  -F "financialYear=<FY_ID>"
```

### Update

| Param | Meaning |
|---|---|
| id | Path – record id |
| amount / returnDate / stateId / cgoId / sanctionNo / remarks / financialYear | Optional fields |
| document | Optional file |

Setting `stateId` clears `cgoId` (and vice versa). Exactly one must remain.

```bash
curl -X PATCH "http://localhost:3002/api/v1/pms/finance-admin/cfiReturns/<ID>" \
  -H "Authorization: Bearer <TOKEN>" \
  -F "amount=55000" \
  -F "returnDate=2026-05-02" \
  -F "stateId=<STATE_ID>" \
  -F "sanctionNo=UTR123" \
  -F "remarks=updated" \
  -F "financialYear=<FY_ID>" \
  -F "document=@/path/to/file.pdf"
```

### List

| Param | Meaning |
|---|---|
| page / size | Pagination |
| stateId | Filter by state (list-all; ignored on scoped `/list`) |
| cgoId | Filter by CGO (list-all; ignored on scoped `/list`) |
| financialYear | Filter by FY |
| search | ILIKE on `sanctionNo` |
| excel | `true` → Excel (same scope/filters as list) |

Scoped `/list` (`listing:state`): state users are filtered by actor `stateId`; CGO org / field / district / state officer roles are filtered by actor `cgoId`.

```bash
curl -X GET "http://localhost:3002/api/v1/pms/finance-admin/cfiReturns/list?page=1&size=10&financialYear=<FY_ID>&search=UTR&excel=false" \
  -H "Authorization: Bearer <TOKEN>"
```

```bash
curl -X GET "http://localhost:3002/api/v1/pms/finance-admin/cfiReturns/list-all?page=1&size=10&stateId=<STATE_ID>&cgoId=<CGO_ID>&financialYear=<FY_ID>&excel=false" \
  -H "Authorization: Bearer <TOKEN>"
```

Alias: `GET /cfiReturns/list`, `GET /cfiReturns/list-all`

---

## CGO Central Release

### Create
Required: `financialYear`, and exactly one of `stateId` or `cgoId`.  
`cgoType` is retained on the table but is no longer required.

| Param | Meaning |
|---|---|
| amount | Amount |
| releaseDate | Release date |
| stateId | State id (xor with cgoId) |
| cgoId | CGO id (xor with stateId) |
| cgoType | Legacy optional field |
| sanctionNo | Sanction number |
| remarks | Remarks |
| financialYear | FY id |
| document | Optional file |

```bash
curl -X POST "http://localhost:3002/api/v1/pms/finance-admin/cgoCentralRelease" \
  -H "Authorization: Bearer <TOKEN>" \
  -F "amount=75000" \
  -F "releaseDate=2026-05-10" \
  -F "stateId=<STATE_ID>" \
  -F "sanctionNo=CGO-001" \
  -F "remarks=remarks" \
  -F "financialYear=<FY_ID>" \
  -F "document=@/path/to/file.pdf"
```

```bash
curl -X POST "http://localhost:3002/api/v1/pms/finance-admin/cgoCentralRelease" \
  -H "Authorization: Bearer <TOKEN>" \
  -F "amount=75000" \
  -F "releaseDate=2026-05-10" \
  -F "cgoId=<CGO_ID>" \
  -F "sanctionNo=CGO-001" \
  -F "remarks=remarks" \
  -F "financialYear=<FY_ID>"
```

### Update

| Param | Meaning |
|---|---|
| id | Path – record id |
| amount / releaseDate / stateId / cgoId / cgoType / sanctionNo / remarks / financialYear | Optional fields |
| document | Optional file |

```bash
curl -X PATCH "http://localhost:3002/api/v1/pms/finance-admin/cgoCentralRelease/<ID>" \
  -H "Authorization: Bearer <TOKEN>" \
  -F "amount=80000" \
  -F "releaseDate=2026-05-11" \
  -F "cgoId=<CGO_ID>" \
  -F "sanctionNo=CGO-001" \
  -F "remarks=updated" \
  -F "financialYear=<FY_ID>" \
  -F "document=@/path/to/file.pdf"
```

### List

| Param | Meaning |
|---|---|
| page / size | Pagination |
| stateId | Filter by state (list-all) |
| cgoId | Filter by CGO (list-all) |
| financialYear | Filter by FY |
| search | ILIKE on `sanctionNo` |
| excel | `true` → Excel |

```bash
curl -X GET "http://localhost:3002/api/v1/pms/finance-admin/cgoCentralRelease/list?page=1&size=10&financialYear=<FY_ID>&search=CGO&excel=false" \
  -H "Authorization: Bearer <TOKEN>"
```

```bash
curl -X GET "http://localhost:3002/api/v1/pms/finance-admin/cgoCentralRelease/list-all?page=1&size=10&cgoId=<CGO_ID>&financialYear=<FY_ID>&excel=false" \
  -H "Authorization: Bearer <TOKEN>"
```

Alias: `GET /cgoCentralRelease/list`

---

## Interest Remit

### Create
Required: `financialYear`, and exactly one of `stateId` or `cgoId`.  
Status: `APPROVED` if actor is Ministry Agency / Ministry Admin / PMU Ministry Agency; else `DRAFT`.

| Param | Meaning |
|---|---|
| amount | Amount |
| remittanceDate | Remittance date |
| stateId | State id (xor with cgoId) |
| cgoId | CGO id (xor with stateId) |
| sanctionNo | UTR/Challan |
| remarks | Remarks |
| financialYear | FY id |
| document | Optional file |

```bash
curl -X POST "http://localhost:3002/api/v1/pms/finance-admin/interestRemit" \
  -H "Authorization: Bearer <TOKEN>" \
  -F "amount=25000" \
  -F "remittanceDate=2026-06-01" \
  -F "stateId=<STATE_ID>" \
  -F "sanctionNo=UTR456" \
  -F "remarks=remarks" \
  -F "financialYear=<FY_ID>" \
  -F "document=@/path/to/file.pdf"
```

```bash
curl -X POST "http://localhost:3002/api/v1/pms/finance-admin/interestRemit" \
  -H "Authorization: Bearer <TOKEN>" \
  -F "amount=25000" \
  -F "remittanceDate=2026-06-01" \
  -F "cgoId=<CGO_ID>" \
  -F "sanctionNo=UTR456" \
  -F "remarks=remarks" \
  -F "financialYear=<FY_ID>"
```

### Update

| Param | Meaning |
|---|---|
| id | Path – record id |
| amount / remittanceDate / stateId / cgoId / sanctionNo / remarks / financialYear | Optional fields |
| document | Optional file |

```bash
curl -X PATCH "http://localhost:3002/api/v1/pms/finance-admin/interestRemit/<ID>" \
  -H "Authorization: Bearer <TOKEN>" \
  -F "amount=26000" \
  -F "remittanceDate=2026-06-02" \
  -F "cgoId=<CGO_ID>" \
  -F "sanctionNo=UTR456" \
  -F "remarks=updated" \
  -F "financialYear=<FY_ID>" \
  -F "document=@/path/to/file.pdf"
```

### Action (approve / reject)
Ministry Agency / Ministry Admin / PMU Ministry Agency only (else 403).

| Param | Meaning |
|---|---|
| id | Path – record id |
| type | Query – `approve` or `reject` |

```bash
curl -X POST "http://localhost:3002/api/v1/pms/finance-admin/interestRemit/<ID>/action?type=approve" \
  -H "Authorization: Bearer <TOKEN>"

curl -X POST "http://localhost:3002/api/v1/pms/finance-admin/interestRemit/<ID>/action?type=reject" \
  -H "Authorization: Bearer <TOKEN>"
```

### List

| Param | Meaning |
|---|---|
| page / size | Pagination |
| stateId | Filter by state (list-all) |
| cgoId | Filter by CGO (list-all) |
| financialYear | Filter by FY |
| search | ILIKE on `sanctionNo` |
| excel | `true` → Excel |

```bash
curl -X GET "http://localhost:3002/api/v1/pms/finance-admin/interestRemit/list?page=1&size=10&financialYear=<FY_ID>&search=UTR&excel=false" \
  -H "Authorization: Bearer <TOKEN>"
```

```bash
curl -X GET "http://localhost:3002/api/v1/pms/finance-admin/interestRemit/list-all?page=1&size=10&cgoId=<CGO_ID>&financialYear=<FY_ID>&excel=false" \
  -H "Authorization: Bearer <TOKEN>"
```

Alias: `GET /interestRemit/list`

---

## Interest Deposit To CFI

### Create
Required: `financialYear`. `stateId` taken from logged-in user.

| Param | Meaning |
|---|---|
| amount | Amount |
| date | Deposit date |
| financialYear | FY id |
| challanNo | Challan number |
| remarks | Remarks |
| document | Optional file |

```bash
curl -X POST "http://localhost:3002/api/v1/pms/finance-admin/interestDepositToCfi" \
  -H "Authorization: Bearer <TOKEN>" \
  -F "amount=15000" \
  -F "date=2026-06-10" \
  -F "financialYear=<FY_ID>" \
  -F "challanNo=CH-001" \
  -F "remarks=remarks" \
  -F "document=@/path/to/file.pdf"
```

### Update
Own-state records only.

| Param | Meaning |
|---|---|
| id | Path – record id |
| amount / date / financialYear / challanNo / remarks | Optional fields |
| document | Optional file |

```bash
curl -X PATCH "http://localhost:3002/api/v1/pms/finance-admin/interestDepositToCfi/<ID>" \
  -H "Authorization: Bearer <TOKEN>" \
  -F "amount=16000" \
  -F "date=2026-06-11" \
  -F "financialYear=<FY_ID>" \
  -F "challanNo=CH-001" \
  -F "remarks=updated" \
  -F "document=@/path/to/file.pdf"
```

### List (state-scoped)
Uses actor’s `stateId` automatically.

| Param | Meaning |
|---|---|
| page / size | Pagination |
| financialYear | Filter by FY |
| excel | `true` → Excel |

```bash
curl -X GET "http://localhost:3002/api/v1/pms/finance-admin/interestDepositToCfi/list?page=1&size=10&financialYear=<FY_ID>&excel=false" \
  -H "Authorization: Bearer <TOKEN>"
```

Alias: `GET /interestDepositToCfi/list`

### List all states

| Param | Meaning |
|---|---|
| page / size | Pagination |
| stateId | Filter by state |
| financialYear | Filter by FY |
| excel | `true` → Excel |

```bash
curl -X GET "http://localhost:3002/api/v1/pms/finance-admin/interestDepositToCfi/list-all?page=1&size=10&stateId=<STATE_ID>&financialYear=<FY_ID>&excel=false" \
  -H "Authorization: Bearer <TOKEN>"
```

Alias: `GET /interestDepositToCfi/list-all`

---

## State Release

### Create
Required: `financialYear`. `stateId` taken from logged-in user.

| Param | Meaning |
|---|---|
| financialYear | FY id |
| amount | Amount |
| releaseNo | Release number |
| sanctionNo | Sanction number |
| remarks | Remarks |
| document | Optional file |

```bash
curl -X POST "http://localhost:3002/api/v1/pms/finance-admin/stateRelease" \
  -H "Authorization: Bearer <TOKEN>" \
  -F "financialYear=<FY_ID>" \
  -F "amount=90000" \
  -F "releaseNo=REL-001" \
  -F "sanctionNo=SAN-001" \
  -F "remarks=remarks" \
  -F "document=@/path/to/file.pdf"
```

### Update
Own-state records only.

| Param | Meaning |
|---|---|
| id | Path – record id |
| financialYear / amount / releaseNo / sanctionNo / remarks | Optional fields |
| document | Optional file |

```bash
curl -X PATCH "http://localhost:3002/api/v1/pms/finance-admin/stateRelease/<ID>" \
  -H "Authorization: Bearer <TOKEN>" \
  -F "financialYear=<FY_ID>" \
  -F "amount=95000" \
  -F "releaseNo=REL-001" \
  -F "sanctionNo=SAN-001" \
  -F "remarks=updated" \
  -F "document=@/path/to/file.pdf"
```

### List (state-scoped)
Uses actor’s `stateId` automatically.

| Param | Meaning |
|---|---|
| page / size | Pagination |
| financialYear | Filter by FY |
| excel | `true` → Excel |

```bash
curl -X GET "http://localhost:3002/api/v1/pms/finance-admin/stateRelease/list?page=1&size=10&financialYear=<FY_ID>&excel=false" \
  -H "Authorization: Bearer <TOKEN>"
```

Alias: `GET /stateRelease/list`

### List all states

| Param | Meaning |
|---|---|
| page / size | Pagination |
| stateId | Filter by state |
| financialYear | Filter by FY |
| excel | `true` → Excel |

```bash
curl -X GET "http://localhost:3002/api/v1/pms/finance-admin/stateRelease/list-all?page=1&size=10&stateId=<STATE_ID>&financialYear=<FY_ID>&excel=false" \
  -H "Authorization: Bearer <TOKEN>"
```

Alias: `GET /stateRelease/list-all`
