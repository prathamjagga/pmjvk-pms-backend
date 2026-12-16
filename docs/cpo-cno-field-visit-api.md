# CPO/CNO Field Visit API

This is a standalone field-visit questionnaire module. It uses its own questions,
project assignments, inspections, and photo records. It does not use or modify
TPQC questionnaires, assignments, assessments, or responses.

Base path: `/api/v1/pms/cpo-cno`

All endpoints except the public CPO dashboard users endpoint require the
existing authenticated login. The migration creates the `CPO` and `CNO` roles
if they do not already exist. Administrators assign projects to active users
with either role.

The officer questionnaire is the fixed question set shipped with the CPO/CNO
field-visit migrations. The admin question endpoints remain available, but
questions added, edited, or deactivated there do not change the questionnaire
shown to CPO/CNO officers.

## Admin endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/admin/questions?includeInactive=true` | List questionnaire fields (including inactive fields when requested) |
| POST | `/admin/questions` | Add a field |
| POST | `/admin/questions/update?id=:questionId` | Update a field |
| POST | `/admin/questions/deactivate?id=:questionId` | Deactivate a field without deleting historical answer data |
| GET | `/admin/projects?search=&limit=50` | Search projects to assign |
| GET | `/admin/officers?search=` | List active CPO/CNO users with location and assigned project details |
| GET | `/admin/cpo-users?search=` | Public CPO dashboard summary and officer rows (state, district, name, designation, department) |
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

The public CPO dashboard endpoint requires no login and returns only dashboard
fields; it does not expose user IDs or role identifiers. It returns a `summary` with distinct district and state
counts and the active CPO user count, plus an `officers` array with each user's
name, designation, state, and district. Its optional `search` query filters
those fields. Department is not included. Other CPO/CNO admin endpoints remain
protected by their existing permissions.

Each project returned by `/my-projects` includes its stored `lat`, `lng`,
`address`, and existing location names, plus `block`, `district`, and `state`
aliases. `images` and `videos` are arrays of attached media records containing
the file `path` and available attachment metadata; unit media is grouped under
its project.

## SOP file endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/admin/sop` | Upload/replace the SOP PDF (Admin or Ministry Admin only) |
| GET | `/sop/path` | Fetch the stored `/uploads/...` path (any authenticated user) |

Upload the SOP as `multipart/form-data` with a PDF file in the `file` field.
In `local`, `development`, and `test`, the PDF is saved under `UPLOAD_PATH`
(default: `./uploads`); in `production`, it is uploaded to the configured file
server. Both modes save only the canonical `/uploads/...` path in the database.
Production requires `FILE_SERVER_URL`. View and download remain available at
the app-specific endpoints below, and use the latest uploaded file, falling
back to the bundled SOP until the first upload.

```powershell
curl.exe --location "http://localhost:3000/api/v1/pms/cpo-cno/admin/sop" --header "Authorization: Bearer <ADMIN_TOKEN>" --form "file=@C:\path\to\PMJVK_CPO_SOP_v01_261215_141330.pdf;type=application/pdf"
curl.exe --location "http://localhost:3000/api/v1/pms/cpo-cno/sop/path" --header "Authorization: Bearer <TOKEN>"
```

Create a question:

```json
{
  "questionKey": "additional_observation",
  "section": "REMARKS",
  "sectionLabel": "G. Remarks",
  "questionText": "Additional observation",
  "inputType": "TEXTAREA",
  "isRequired": false,
  "sectionOrder": 7,
  "displayOrder": 3
}
```

Supported `inputType` values: `TEXT`, `TEXTAREA`, `NUMBER`, `DATE`, `YES_NO`,
`SELECT`, `RADIO`, `MULTI_SELECT`, `PHOTO`, and `VIDEO`. The app's prefilled
inspecting-officer type uses `TEXT`. `SELECT` and `MULTI_SELECT`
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
| GET | `/assignments/questionnaire?id=:assignmentId&current=1` | Create/resume the assigned inspection draft and read one questionnaire section |
| POST | `/assignments/inspections?id=:assignmentId` | Create/resume a draft and save answers and question-linked media |
| POST | `/inspections/submit?id=:inspectionId` | Validate and submit the fixed CPO/CNO questionnaire |
| POST | `/inspections/save` | Save or update a UI-owned static questionnaire draft |
| POST | `/inspections/submit` | Finalize a static questionnaire draft |

For CPO users, `/my-projects` applies the dashboard's active assigned-project
scope and the supplied dashboard filters, including approval year, UT, CGO,
and approved-status filtering. Its `totalCount` is the number of assigned
project records. Compare it with the PMJVK dashboard's `totalProjectRecords`,
which counts distinct parent projects. Dashboard `totalProjects` and
`totalUnits` remain unit totals.

For the fixed officer workflow, start with `/my-projects` and use its
`assignmentId`. Fetch each section from `/assignments/questionnaire`; this
creates or resumes the draft and returns its `inspectionId`. Save answers and
media through `/assignments/inspections?id=:assignmentId`; then submit with
`/inspections/submit?id=:inspectionId`. If the client only has the assignment
ID, `/inspections/submit?assignmentId=:assignmentId` resolves the current
officer's active assignment to its draft. Admin question changes do not affect
this flow.

Example requests (replace `<TOKEN>`, `<ASSIGNMENT_ID>`, and
`<INSPECTION_ID>` with values from the responses):

```powershell
curl.exe --location "http://localhost:3000/api/v1/pms/cpo-cno/assignments/questionnaire?id=<ASSIGNMENT_ID>&current=1" --header "Authorization: Bearer <TOKEN>"
```

Save or update answers as the officer proceeds. Each request merges its answers
into the existing draft:

```powershell
curl.exe --location "http://localhost:3000/api/v1/pms/cpo-cno/assignments/inspections?id=<ASSIGNMENT_ID>" --header "Authorization: Bearer <TOKEN>" --header "Content-Type: application/json" --data-raw '{"answers":{"asset_present":"YES","construction_completed":"NO","work_in_progress":"YES","tentative_completion_date":"2026-12-31","current_milestone":"Foundation","bottleneck_identification":"No Delay"}}'
```

After the final page is completed, submit the inspection ID returned by the
draft response. Save the final page's answers through the same draft endpoint
before submitting:

```powershell
curl.exe --location "http://localhost:3000/api/v1/pms/cpo-cno/assignments/inspections?id=<ASSIGNMENT_ID>" --header "Authorization: Bearer <TOKEN>" --header "Content-Type: application/json" --data-raw '{"answers":{"brief_remarks":"Visit completed.","issue_requiring_attention":"No issues requiring attention."}}'
```

```powershell
curl.exe --location "http://localhost:3000/api/v1/pms/cpo-cno/inspections/submit?id=<INSPECTION_ID>" --header "Authorization: Bearer <TOKEN>" --header "Content-Type: application/json" --data-raw '{}'
```

The questionnaire response includes `isLastPage` and `hasNextPage`. On the
final page, `isLastPage` is `true`, `hasNextPage` is `false`, and `nextpage` is
`null`; show Submit instead of Next. `isnextlast` is retained for compatibility
and means that the *next* page is the final page.

The UI-owned static questionnaire endpoints below are retained for existing
clients, but are not the fixed officer questionnaire flow. They accept
frontend-defined answer keys, do not fetch or validate the fixed question set,
and support JSON answers only. Use `/assignments/inspections` for the fixed
questionnaire, including question-linked media and required-answer validation.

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

## CPO/CNO app questionnaire

The mobile app uses a separate four-page presentation backed by the existing
CPO/CNO inspection and photo tables. App submissions therefore appear in the
existing web/admin inspection records and use the same draft/submission state.

| Method | App path | Purpose |
| --- | --- | --- |
| GET | `/app/assignments/questionnaire?id=:assignmentId&current=1` | Fetch one of four app pages and the draft `inspectionId` |
| POST | `/app/assignments/inspections?id=:assignmentId` | Save app answers and question-linked photos |
| POST | `/app/inspections/submit?id=:inspectionId` | Submit the app questionnaire (`assignmentId` is also accepted for the current user's active assignment) |
| GET | `/app/sop/view` | View the CPO SOP PDF inline (any authenticated user) |
| GET | `/app/sop/download` | Download the CPO SOP PDF (any authenticated user) |

The app flow always has four pages:

1. Asset Details: answer whether an implementing-agency officer is present.
   Selecting `YES` reveals required name and designation fields. These are the
   only questions in this app step.
2. Physical progress: asks whether construction is complete. `YES` reveals
   utility functionality and completed-construction photos; when the utility
   is functional, the sanctioned-purpose question is also shown. `NO` reveals
   work-in-progress, tentative completion date, current milestone, and
   bottleneck selections.
3. Civil-work and basic-utilities/accessibility ratings, each with
   `Satisfactory`, `Needs Improvement`, or `Unsatisfactory`.
4. Three required geo-tagged photos (front view with board, interior, and
   utility block), plus an optional single Site Visit Video recorded from the
   camera. Each required photo must include valid latitude and longitude.

Save app answers in one `data` object (`answers` remains supported for existing
clients):

```powershell
curl.exe --location "http://localhost:3000/api/v1/pms/cpo-cno/app/assignments/inspections?id=<ASSIGNMENT_ID>" --header "Authorization: Bearer <TOKEN>" --header "Content-Type: application/json" --data-raw '{"data":{"construction_completed":"NO","stipulated_completion_date":"2026-12-31"}}'
```

App photo paths can be included in the same `data` object after files have
been uploaded to the file server. A path may be the server's `/uploads/...`
path or its full URL; the API stores only the canonical `/uploads/...` path.
Use one path for a single-photo question and up to the question's `maxFiles`
for a `MULTI_PHOTO` question:

```json
{
  "data": {
    "photo_front_board": "https://files.example.test/uploads/cpo-cno-field-visit/2026/12/front-board.jpg",
    "construction_completed_photo": [
      "https://files.example.test/uploads/cpo-cno-field-visit/2026/12/completed-1.jpg",
      "https://files.example.test/uploads/cpo-cno-field-visit/2026/12/completed-2.jpg"
    ],
    "construction_completed": "YES",
    "utility_functional": "YES",
    "used_for_sanctioned_purpose": "YES",
    "quality_civil_work": "Needs Improvement",
    "quality_basic_utilities_accessibility": "Satisfactory"
  }
}
```

The API stores one media record per path. `PHOTO` and `VIDEO` answers are
returned as a single path string (or `null` when unanswered); `MULTI_PHOTO`
answers are returned as path arrays (empty when unanswered). Upload media
directly with `multipart/form-data` using a `media_<questionKey>` field, such as
`media_construction_completed_photo` or `media_site_visit_video`. The optional
video accepts at most one video file. For each required geo-tagged photo, pass
coordinates in `mediaMetadata` alongside the upload, for example:

```json
{
  "photo_front_board": {
    "latitude": 12.5,
    "longitude": 77.5,
    "capturedAt": "2026-12-15T10:36:14.031Z"
  }
}
```

In local, development, and test
environments, these files are stored under `UPLOAD_PATH` (default: `./uploads`);
in production, they are sent to the file server. Both modes save only the
`/uploads/...` path in the database. Do not send a photo path in `data` and
files for the same question in one request. Save the final page and submit:

```powershell
curl.exe --location "http://localhost:3000/api/v1/pms/cpo-cno/app/inspections/submit?id=<INSPECTION_ID>" --header "Authorization: Bearer <TOKEN>" --header "Content-Type: application/json" --data-raw '{}'
```

Use the `inspectionId` returned by the page fetch or draft-save response. If the
client sends its own active `assignmentId` instead, the API resolves that
assignment to the same user's draft.

Questions that accept multiple photos are returned with
`inputType: "MULTI_PHOTO"` and `multiple: true`; single-photo questions remain
`inputType: "PHOTO"`. Single-photo answers are strings; multi-photo answers
are arrays of saved paths. `VIDEO` uses one optional video upload and returns
the saved path or `null`. `mediaMetadata` must provide latitude and longitude
for each geo-tagged photo; `capturedAt` is optional.
Conditional questions are returned with `visibleWhen`
metadata before a parent answer is saved; clients should display only the
questions matching the saved answers. The prefilled inspecting-officer type
uses `inputType: "TEXT"`. The top-level `sectionName` omits the
step number, and each question's `sectionLabel` contains only the section name.
Draft answers can be sent as the JSON
`answers` object shown above, as a JSON string in multipart form data, as
`answers[questionKey]` fields, or as a single `questionKey`/`answer` pair.
For photo answers sent as individual multipart fields, provide either a raw
`/uploads/...` path (or full file URL) or a JSON array; a raw path is normalized
to a one-item array.
Requests with no answer, upload, or removal are rejected instead of returning
a successful empty save. Prefilled disabled fields cannot be overwritten by
null values from the app. Unanswered `PHOTO` questions return `null`;
unanswered `MULTI_PHOTO` questions return an empty array.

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
values do not mark it as dropped/deleted. CPO accounts receive only their
existing active project assignments; the endpoint does not assign every
project in the district. Existing CNO district auto-assignment behavior is
unchanged. Each returned assignment includes `formStatus`: `NOT_STARTED`
(no inspection), `IN_PROGRESS` (draft), or `COMPLETED` (submitted). The
response also includes user details and total/completed/in-progress/not-started
assignment counts. Admin, Ministry Admin, and Ministry Agency roles can read
all active CPO/CNO assignments. Their response additionally includes
top-level active CPO/CNO user, distinct assigned project, and active assignment
counts, plus counts for officers with/without assignments. For Admin and
Ministry Admin logins, the first assignment row for each officer includes that
officer's assigned-project and inspection-status counts in its `user` object.
The same counts are omitted from that officer's subsequent assignment rows and
are not returned for Ministry Agency or CPO/CNO logins. No separate per-user
summary array is returned.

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
| `media_<questionKey>` | One or more image/video files for the corresponding `PHOTO`/`VIDEO` question; the web questionnaire also accepts one PDF for `signed_stamped_report` |

Supported images are JPEG, PNG, GIF, and WebP (maximum 10 MB each).
Supported videos are MP4, WebM, and MOV (maximum 50 MB each). Signed and
stamped reports must be PDF files no larger than 20 MB. File names, MIME types,
and content signatures are validated. For example, submit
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
The fixed web questionnaire is presented in seven pages: Physical Progress,
Quality & Safety, Financial Progress, Utilisation & Handover, Beneficiary
Coverage, Remarks, and Geo-tagged Photos. Asset Details is not a separate page.
The first page contains the physical-progress questions: asset presence and
construction completion. If construction is not completed, work-in-progress,
tentative completion date, current milestone, and bottleneck identification are
shown. Milestone and bottleneck choices are single-select radio questions.
Quality ratings and workmanship use the updated radio choices. Sanctioned cost
and total funds released are prefilled in ₹ lakh and read-only.

The basic-utilities and PMJVK display-board photo questions show the available
generic project/unit photos from existing records under both captions. Their
`answer` arrays contain read-only project-record photo details; they are not
inspection uploads and cannot be changed or uploaded against those questions.
Each has `referencePhotoLabel` set to `Photo from existing records (when
available)`. If no image records are available, `answer` is an empty array and
`emptyStateText` is `No photograph available in this offline file`.

The questionnaire response includes `inspectionContext` with project-derived
financial values and sanctioned project map coordinates. Photo evidence
metadata includes capture dates and distances from the project coordinates in
`inspectionContext.photoEvidenceReview`; the UI should flag date mismatches and
present location differences for review. No location-distance tolerance is
configured, so location differences are reported for review and are not used
to reject a submission.

The Beneficiary Coverage page asks whether the catchment matches the approved
minority concentration area / MCB / MCT. Register-based average footfall is
captured as optional Total, Female, and Minority numbers. If end-user/community
remarks are captured on video with identities established, the officer records
the video count (0–5) and uploads the same number of videos. The count is capped
at five and must match the uploaded video count before submission.

The Remarks page has optional text areas for brief remarks and issues requiring
Ministry / State Government attention.

The Geo-tagged Photos page shows Front view with board, Interior, Utility block,
and Interaction photos already associated with the inspection, including
photos uploaded through the Nigrani app. The page returns
`sectionHeading`, `sectionDescription`, and `sectionNotice` to display the
offline synchronization message. The four photo tiles are view-only and are
never required for web submission. If no photo is available for a tile, its
`answer` is an empty array and `emptyStateText` is `No photograph available in
this offline file`.

The final page also requires the officer to confirm the joint-signature
declaration, enter the visit date, and upload the signed and stamped report PDF.
The declaration is a required `CHECKBOX` answer (`true` to confirm), the date
uses `YYYY-MM-DD`, and the report question has `inputType: "PDF"`, `maxFiles: 1`,
and `accept: "application/pdf,.pdf"`. Submit the report in the existing
`/assignments/inspections?id=<ASSIGNMENT_ID>` multipart draft endpoint using the
`media_signed_stamped_report` field. Final submission rejects an unchecked
declaration, a missing/invalid date, or a missing report. `Save as Draft` and
`Final Submission` use the existing draft and submit endpoints; Preview and
Download Form are client-side presentation actions.

Submitted reports are read-only and retain a snapshot of the questions shown
at submission time.

Drafts created before questionnaire version 2 retain the original submit
requirements. Version 2, version 3, and version 4 drafts retain their existing
requirements, while new drafts use questionnaire version 9 and the updated
questions. Version 5, version 6, version 7, and version 8 drafts are upgraded
to version 9 when their draft is read, saved, or submitted.
Retired answers are omitted from web responses and submissions; old answers are
normalized where possible so existing drafts remain submittable.

The query-based questionnaire endpoint expects the assignment ID in `id` and
returns the fixed seeded questionnaire, not admin-created question rows.
`current` is a 1-based page number and defaults to `1`. Each page contains one
complete section/title and all of its questions; a section is never split
between pages. In the response, `data` is directly an array of question
objects; section/group fields are omitted from those objects. The current
section title is returned as top-level `sectionName` without its letter prefix,
with `current`, `nextpage` (or `null`), `hasNextPage`, `isLastPage`,
`isnextlast` (`true` when the next page is the final page), and `totalPages` as
top-level pagination metadata. The Geo-tagged Photos page also returns
`sectionHeading`, `sectionDescription`, and `sectionNotice`.
`questionnaireVersion` is `9` for new forms and
reflects the saved version for existing drafts (version 1 through version 4
drafts retain their respective submit requirements).
`inspectionId`, inspection, and required-photo metadata are also top-level and
are not included in `data`.
Full assignment and project model objects are not included; `inspectionContext`
contains only the project details needed by the questionnaire and location
review. Use the returned `nextpage` as `current` in the next GET request.
Each question includes an `answer` property: it is `null` when unanswered,
contains the saved response for regular questions, and contains an array of
media details for PHOTO/VIDEO questions. The basic-utilities and PMJVK
display-board photo questions return project-record images; the four
Geo-tagged Photos tiles return saved inspection/Nigrani images. These are
read-only references rather than inspection uploads. The signed-report PDF
question returns its saved document details as a media answer.

Each question includes a `disabled` boolean. The sanctioned-cost and total-
funds-released fields and photo previews are read-only; the API rejects
attempts to change or upload against them. Video-count questions include a
`maxValue` of `5`; the upload question includes `multiple: true` and
`maxFiles: 5`. `RADIO` questions include an `options` array and accept exactly
one configured choice. Conditional visibility uses the fixed question
definitions and is not changed by the admin question endpoints.

For example, show a follow-up only when its parent question is answered `YES`:

```json
{
  "questionKey": "follow_up_detail",
  "section": "REMARKS",
  "sectionLabel": "G. Remarks",
  "questionText": "Provide details",
  "inputType": "TEXTAREA",
  "visibleWhen": {
    "questionKey": "some_yes_no_question",
    "equals": "YES"
  }
}
```

## Initial questionnaire

The fixed web questionnaire contains the seven web steps described above.
Admin-managed questions are maintained separately and do not alter this
officer questionnaire.
