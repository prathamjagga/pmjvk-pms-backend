# DMWO Asset Field Verification API

These authenticated endpoints add the PMJVK asset field-verification workflow
without changing the existing `/dmwo/response` API. All endpoints are under
`/api/v1/pms/dmwo`.

The questionnaire is available only for active units whose `unitCost` is at
least `500` (₹5 crore; unit cost is stored in lakh units). Lower-cost units
receive a `403` response and cannot load, save, preview, or submit the
questionnaire.

## Workflow

1. Fetch `/asset-verification?unitId=<unitId>` to load the questionnaire and
   resume a saved draft.
2. Fetch `/asset-verification/questions?unitId=<unitId>` for the question
   definitions. The response follows the standard question shape and omits
   `applicableRole`.
3. Save a parent answer together with its currently visible child answers
   (including date/evidence) using `POST /asset-verification/draft?unitId=<unitId>`.
   The response contains the saved answers and the next required question.
   Previously answered questions can be edited while status is `DRAFT`.
4. A Yes/No parent answer reveals separate child questions for its remarks,
   date, image, or record. Questions 5–12 and their children are visible only
   when `functional` is answered `YES`.
5. Fetch `/asset-verification/preview?unitId=<unitId>` to show the answers
   currently saved for every applicable question.
6. Submit with `POST /asset-verification/submit?unitId=<unitId>`. Submission
   requires all applicable required questions and the declaration confirmation.
   A submitted record cannot be edited or submitted again.

### Save one answer

```http
POST /api/v1/pms/dmwo/asset-verification/draft?unitId=UNIT_ID
Authorization: Bearer <token>
Content-Type: multipart/form-data
```

Send the parent question first in `assessment`, followed by any visible child
answers to submit together. The `unitId` query parameter identifies the unit;
`projectId` is not required. If `assetId` is also sent, it must match `unitId`.
Use the named question IDs from the GET response. When a Yes answer reveals an
image/evidence field, show its upload control with the parent question and send
the file in the same request using the multipart field `file`. The API saves
the file under the corresponding child question ID.

| Field | Example |
| --- | --- |
| `assessment` | `[{"questionId":"handover","answer":"YES"}]` |
| `file` | Evidence file revealed by a Yes answer, or a standalone media question |

For answers without an immediate media field, omit `file`. Uploaded files are
stored as part of this request, and the returned draft answers contain the
stored `/uploads/...` path under the child question ID.

With `NODE_ENV=local`, `development`, or `test`, files are saved under
`UPLOAD_PATH` (default `./uploads`) in
`dmwo-asset-verification/<year>/<month>/`. Other environments upload them to
the configured file server under the same location.

Example: submit Yes, the handover photo, and date together:

```text
assessment: [
  {"questionId":"handover","answer":"YES"},
  {"questionId":"handover_yes_date","answer":"2026-12-01"}
]
file: <handover photo file>
```

The photo is saved as `handover_yes_photo`; the date is saved as
`handover_yes_date`. The next required question is `assetMatches`.

For a No handover, submit the parent and remarks together:

```text
assessment: [
  {"questionId":"handover","answer":"NO"},
  {"questionId":"handover_no_remarks","answer":"Handover is pending"}
]
```

| Parent question ID | On YES | On NO |
| --- | --- | --- |
| `handover` | `handover_yes_photo`, `handover_yes_date` | `handover_no_remarks` |
| `assetMatches`, `functional`, `safeUsable` | `<id>_yes_photo` | `<id>_no_remarks` |
| `electricity`, `water`, `sanitation`, `furnitureEquipment`, `accessibility`, `safety`, `signage` | `<id>_yes_photo` | `<id>_no_remarks` |
| `inaugurated` | `inaugurated_yes_photo`, `inaugurated_yes_date` | `inaugurated_no_remarks`; optional `inaugurated_no_tentativeDate` |
| `serviceUse` | `serviceUse_yes_photo`, `serviceUse_yes_record` | `serviceUse_no_remarks` |
| `staffAvailable`, `maintenance` | `<id>_yes_evidence` | `<id>_no_remarks` |
| `assetPhotograph` | Upload image as its own question answer | — |
| `dmwoVoiceNote` | Optional audio as its own question answer | — |

Dates use `yyyy-MM-dd`. Image, file, and audio child questions use a multipart
field named `file`; there is no separate upload API.

The draft response includes `nextQuestion`, `previewReady`, and the applicable
`questions` with their saved answers in each question's `answer` field.
`nextQuestion` is `null` when all applicable required questions have been
answered.

### Question definitions

```http
GET /api/v1/pms/dmwo/asset-verification/questions?unitId=UNIT_ID
Authorization: Bearer <token>
```

The response's `data` is an ordered array containing named `id` and
`questionId`, `questionText`, `questionType`, `isMandatory`, `answer`,
`displayOrder`, `maxLength`, `visibleWhen`, `dateFormat`, and `options`. It
does not include `applicableRole`. Child questions use conditions such as
`[{"key":"handover","value":"YES"}]`; facility questions also depend on
`functional` being `"YES"`.

### Preview

```http
GET /api/v1/pms/dmwo/asset-verification/preview?unitId=UNIT_ID
Authorization: Bearer <token>
```

The response contains the ordered applicable questions with saved answers and
the declaration text/confirmation state.

### Final submit

```http
POST /api/v1/pms/dmwo/asset-verification/submit?unitId=UNIT_ID
Authorization: Bearer <token>
Content-Type: application/json
```

```json
{ "declarationConfirmed": true }
```

Successful submission changes status to `SUBMITTED` and records the user and
timestamp. An incomplete draft returns `400`; attempts to modify or resubmit a
submitted verification return `409`.
