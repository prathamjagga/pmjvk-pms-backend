# CPO/CNO Field Visit API

This is a standalone field-visit questionnaire module. It uses its own questions,
project assignments, inspections, and photo records. It does not use or modify
TPQC questionnaires, assignments, assessments, or responses.

Base path: `/api/v1/pms/cpo-cno`

All endpoints require the existing authenticated login. The migration creates
the `CPO` and `CNO` roles if they do not already exist. Administrators assign
projects to active users with either role.

## Admin endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/admin/questions?includeInactive=true` | List questionnaire fields (including inactive fields when requested) |
| POST | `/admin/questions` | Add a field |
| POST | `/admin/questions/update?id=:questionId` | Update a field |
| POST | `/admin/questions/deactivate?id=:questionId` | Deactivate a field without deleting historical answer data |
| GET | `/admin/projects?search=&limit=50` | Search projects to assign |
| GET | `/admin/officers?search=` | List active CPO/CNO users with location and assigned project details |
| GET | `/admin/assignments?userId=&projectId=&status=` | List project assignments |
| POST | `/admin/assignments` | Assign a project |
| POST | `/admin/assignments/deallocate?id=:assignmentId` | Deactivate an assignment |
| GET | `/admin/inspections?status=&projectId=&userId=` | List submitted/draft reports |
| GET | `/admin/inspections/:inspectionId` | Read a report and its attached media |

Admin permissions are `CPO_CNO_QUESTION_MANAGE`,
`CPO_CNO_PROJECT_ASSIGN`, and `CPO_CNO_INSPECTION_VIEW`, registered under the
`cpo-cno-field-visit` module.

The officer response includes each user's `location`, `assignedProjectCount`,
and `assignedProjects` (active assignments with project details and eligible
unit counts). It also includes `unitsAssigned`, `totalInScope`, and `unassigned`.
For CPO/CNO, scope is the set of eligible units in their active assigned
projects, so `unitsAssigned` and `totalInScope` match and `unassigned` is zero.
Eligible units are Nigrani units that are not deleted or dropped. The optional
`search` query filters officers by name.

Each project returned by `/my-projects` includes its stored `lat`, `lng`,
`address`, and existing location names, plus `block`, `district`, and `state`
aliases. `images` and `videos` are arrays of attached media records containing
the file `path` and available attachment metadata; unit media is grouped under
its project.

Create a question:

```json
{
  "questionKey": "additional_observation",
  "section": "REMARKS",
  "sectionLabel": "C. Remarks",
  "questionText": "Additional observation",
  "inputType": "TEXTAREA",
  "isRequired": false,
  "sectionOrder": 8,
  "displayOrder": 3
}
```

Supported `inputType` values: `TEXT`, `TEXTAREA`, `NUMBER`, `DATE`, `YES_NO`,
`SELECT`, `MULTI_SELECT`, `PHOTO`, and `VIDEO`. `SELECT` and `MULTI_SELECT`
require a non-empty `options` array. `PHOTO` and `VIDEO` files are submitted
with the draft request, not as JSON answers. Question keys are immutable after
creation so saved answers remain associated with their original field.

Assign a project:

```json
{
  "userId": "CPO_OR_CNO_USER_ID",
  "projectId": "PROJECT_ID_OR_PROJECT_UNIQUE_ID",
  "remarks": "Visit within the current quarter"
}
```

## CPO/CNO endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/my-projects` | List assigned projects with location and attached image/video paths |
| GET | `/dashboard` | CPO/CNO dashboard summary, unit status, project map, and district heatmap |
| GET | `/assignments/questionnaire?id=:assignmentId&current=1` | Read one complete questionnaire section and its questions |
| POST | `/assignments/inspections?id=:assignmentId` | Create/resume a draft and save answers and question-linked media |
| POST | `/inspections/submit?id=:inspectionId` | Validate and submit a database-questionnaire inspection |
| POST | `/inspections/save` | Save or update a UI-owned static questionnaire draft |
| POST | `/inspections/submit` | Finalize a static questionnaire draft |

For the database-configured officer workflow, the assignment or inspection ID
is passed as the `id` query parameter; IDs are not path parameters. Start with
`/my-projects`, fetch each questionnaire section with the assignment ID, save
the draft through `/assignments/inspections`, then submit using the inspection
ID returned in the draft response.

The static questionnaire endpoints are an alternative for a UI that defines
its questions itself. They do not read or validate against `/admin/questions`
and accept JSON answers keyed by the UI's question IDs. Save each step through
`/inspections/save`; saves merge into the assignment's draft so previously
saved steps remain editable. Final submission through `/inspections/submit`
requires an existing draft and makes it read-only. The final request may
include the last step's answers, or omit `answers` to submit the previously
saved draft. The backend checks that the assignment belongs to the authenticated
CPO/CNO and is active; the UI remains responsible for validating required
static questions. This endpoint accepts JSON answers only; use the existing
draft endpoint for question-linked media uploads.

```http
POST /api/v1/pms/cpo-cno/inspections/save
Authorization: Bearer <access-token>
Content-Type: application/json
```

```json
{
  "assignmentId": "ASSIGNMENT_ID_FROM_MY_PROJECTS",
  "answers": {
    "asset_condition": "GOOD",
    "construction_complete": true,
    "observations": "The facility is operational.",
    "available_services": ["OPD", "MATERNITY"]
  }
}
```

The response returns the inspection with `status: "DRAFT"`. Repeat this request
as the user advances through the form; send only changed answers in each step.

To finalize after saving the draft:

```http
POST /api/v1/pms/cpo-cno/inspections/submit
Authorization: Bearer <access-token>
Content-Type: application/json
```

```json
{
  "assignmentId": "ASSIGNMENT_ID_FROM_MY_PROJECTS",
  "answers": {
    "last_step_question": "YES"
  }
}
```

`answers` is optional if all answers were saved in earlier steps. The response
returns the inspection with `status: "SUBMITTED"`. The UI should retain
`assignmentId` from `/my-projects`; the endpoint does not accept a project ID
in its place. A second final submission returns `409`.

`GET /dashboard` returns a CPO/CNO-only district dashboard:

```json
{
  "officer": {
    "Id": "USER_ID",
    "name": "Officer Name",
    "state": "State",
    "district": "District"
  },
  "assignedProjectCount": 0,
  "unitsApproved": {
    "total": 0,
    "infrastructure": 0,
    "nonInfrastructure": 0
  },
  "totalProjectCostCr": { "total": 0 },
  "centralShareCr": { "total": 0 },
  "ucApproved": 0,
  "unitStatus": {
    "all": 0,
    "completed": 0,
    "workInProgress": 0,
    "notStarted": 0,
    "toBeDropped": 0,
    "dropped": 0
  },
  "projectMap": [],
  "stateHeatmap": [],
  "dashboard": {}
}
```

`projectMap` contains project coordinates and details for map markers.
`stateHeatmap` contains district/project-count data. `dashboard` contains the
existing detailed PMJVK dashboard tables and UC/financial panels scoped to the
logged-in CPO/CNO district.

`/my-projects` uses the logged-in CPO/CNO user's existing `districtId` and
`stateId`. It only returns projects with `isPmjvk = 1` and at least one eligible
Nigrani unit whose `droppedUnit`, `noOfUnitsTobedropped`, and `isDeleted`
values do not mark it as dropped/deleted. Matching district projects are
automatically created as active CPO project assignments, without changing
existing assignments or TPQC data.

Save a draft using `application/json` when no media is being uploaded:

```json
{
  "answers": {
    "asset_present": "YES",
    "construction_completed": "NO",
    "work_in_progress": "YES"
  },
  "removeMedia": ["community_feedback_video"]
}
```

`removeMedia` is optional and contains media question keys whose saved files
should be removed. It can also be used in a multipart request.

When saving media, send `multipart/form-data` to the same draft endpoint:

| Field | Value |
| --- | --- |
| `answers` | JSON string of question answers, keyed by `questionKey` |
| `mediaMetadata` | JSON string keyed by media question key; each photo needs `latitude`, `longitude`, and ISO `capturedAt`. Use an array when one question has multiple files. |
| `removeMedia` | Optional JSON array of media question keys whose saved files should be removed |
| `media_<questionKey>` | One or more image/video files for the corresponding `PHOTO`/`VIDEO` question |

Supported images are JPEG, PNG, GIF, and WebP (maximum 10 MB each).
Supported videos are MP4, WebM, and MOV (maximum 50 MB each). File names and
content signatures are validated. For example, submit
`media_photo_front_board` with metadata:

```json
{
  "answers": {
    "geotagged_photos_taken": "YES"
  },
  "mediaMetadata": {
    "photo_front_board": {
      "latitude": 28.6139,
      "longitude": 77.209,
      "capturedAt": "2026-11-17T10:00:00.000Z"
    }
  }
}
```

Each draft request merges its answers. New files replace the previously saved
media for the same question; omitted media questions keep their current files.
Use `removeMedia` to remove files without uploading replacements.
The initial questionnaire provides four required geotagged PHOTO questions
(front board, interior, utility block, and interaction) and a conditional VIDEO
question shown when `community_feedback_video_captured` is `YES`. Submission
requires an affirmative geo-tagged-photo answer and all four required photo
views. Submitted reports are read-only and retain a snapshot of the questions
shown at submission time.

The query-based questionnaire endpoint expects the assignment ID in `id`.
`current` is a 1-based page number and defaults to `1`. Each page contains one
complete section/title and all of its questions; a section is never split
between pages. In the response, `data` is directly an array of question
objects; section/group fields are omitted from those objects. The current
section title is returned as top-level `sectionName` without its letter prefix,
with `current`, `nextpage`
(or `null`), `isnextlast` (`true` when the next page is the final page), and
`totalPages` as top-level pagination metadata. Inspection and required-photo
metadata, when present, are also top-level and are not included in `data`.
Assignment and project objects are not included in this response. Use the
returned `nextpage` as `current` in the next GET request.
Each question includes an `answer` property: it is `null` when unanswered,
contains the saved response for regular questions, and contains an array of
uploaded media details for PHOTO/VIDEO questions when files have been saved.

Each question includes a `disabled` boolean. Project-derived fields
(`asset_id`, `asset_name_type`, and `state_ut_district_block_town`) are
auto-populated in the inspection draft and disabled; the API rejects attempts
to change their values. Question visibility remains configured per question
with `visibleWhen` when the question is created or updated.

For example, show a follow-up only when its parent question is answered `YES`:

```json
{
  "questionKey": "follow_up_detail",
  "section": "REMARKS",
  "sectionLabel": "C. Remarks",
  "questionText": "Provide details",
  "inputType": "TEXTAREA",
  "visibleWhen": {
    "questionKey": "some_yes_no_question",
    "equals": "YES"
  }
}
```

## Initial questionnaire

The migration seeds the Annexure fields from the attached letter: asset details;
physical progress, milestone tracking, and bottlenecks; quality and safety;
financial progress; utilization and handover; workmanship; beneficiary coverage
and feedback; geo-tagging; and remarks. Administrators can add, edit, or
deactivate fields through the admin endpoints.
