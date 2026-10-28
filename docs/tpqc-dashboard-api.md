# TPQC Dashboard API

## Endpoint

`GET /api/v1/pms/tpqc/dashboard`

Requires authentication and one of the existing TPQC questionnaire read/manage
permissions.

### Query parameters

| Parameter | Description |
| --- | --- |
| `sectorId` | Optional sector ID. Use `All` or omit it for all sectors. Filters questionnaires and assigned projects. |
| `projectTypeId` | Optional project type ID. Use `All` or omit it for all project types. Filters questionnaires and assignment metrics. |
| `archetypeId` | Optional archetype ID. Use `All` or omit it for all archetypes. Filters questionnaires and assignment metrics. |
| `page` | Optional positive, 1-based page number. When provided, each paginated list returns at most 20 items. Omit it to return all items at once. |

### Response

The response uses the standard `{ success, message, data }` envelope.

`data.summary` contains questionnaire totals by status and the project-assignment
headline metrics. `data.questionnaireBreakdown` provides status counts grouped by
sector, archetype, and project type. `data.publishedAndAssigned` reports the
published questionnaire total and the number of currently mapped published
questionnaires used by the filtered active assignments.

`data.assignmentProgress` contains active assigned-project counts for submitted,
in-progress, and pending work, plus the submitted percentage. A project/user
assignment is considered submitted only when all of its assessment records are
submitted; assignments without assessments are pending, and assignments with at
least one non-submitted assessment are in progress.

`data.assignmentStatus` provides those counts grouped by TPQC role, project
district, and assigned field officer. Each row contains `id`, `label`,
`assigned`, `submitted`, `inProgress`, and `pending`.

`data.recentActivity` contains at most the 8 latest questionnaire creation,
publication, update, activation, deactivation, or clone events. Each item
includes the event label, questionnaire and sector names, actor when available,
and event timestamp.

`data.filters` returns the selected `sectorId`, `projectTypeId`, and
`archetypeId`, along with available sector, project type, and archetype options.
Project type options are scoped by the selected sector; archetype options are
scoped by the selected project type (or by the selected sector when no project
type has been selected). Questionnaire and assignment metrics use the selected
filters. The former `assignedTo` filter has been removed.

The `questionnaireBreakdown` lists (`sector`, `archetype`, `projectType`),
and `assignmentStatus` lists (`role`, `district`, `fieldOfficer`) share the
requested `page`. When `page` is provided, each list is limited to 20 entries
and `data.pagination.paginated` is `true`. When omitted, each list returns all
matching entries and `paginated` is `false`.
`data.pagination` contains per-list `totalItems`, `totalPages`, and navigation
flags. Summary and assignment progress values are computed across all matching
records, not only the current page. Recent activity remains limited to the
latest 8 items.

Questionnaire and assignment breakdown counts are aggregated in the database.
When using pagination, list results are capped at 20. When requesting all data
without `page`, list results grow with the number of groups and assignees; use
the paginated option for large datasets. The endpoint does not return full
assessment, allocation, or audit-history records, and recent activity is
explicitly limited to 8 rows.

### Example

`GET /api/v1/pms/tpqc/dashboard?sectorId=<sector-id>&projectTypeId=<project-type-id>&archetypeId=<archetype-id>`

For a 20-item page, add `&page=1`.

```json
{
  "success": true,
  "message": "TPQC dashboard fetched successfully",
  "data": {
    "filters": {
      "sectorId": "<sector-id>",
      "sectors": [{ "id": "<sector-id>", "name": "Education" }],
      "projectTypeId": "<project-type-id>",
      "projectTypes": [{ "id": "<project-type-id>", "name": "School" }],
      "archetypeId": "<archetype-id>",
      "archetypes": [{ "id": "<archetype-id>", "name": "School Building" }]
    },
    "summary": {
      "total": 21,
      "published": 20,
      "draft": 0,
      "deactivated": 1,
      "other": 0,
      "assignedProjects": 0,
      "submitted": 0,
      "inProgress": 0,
      "pending": 0
    },
    "questionnaireBreakdown": {
      "sector": [],
      "archetype": [],
      "projectType": []
    },
    "publishedAndAssigned": {
      "published": 20,
      "inUse": 0
    },
    "assignmentProgress": {
      "assigned": 0,
      "submitted": 0,
      "inProgress": 0,
      "pending": 0,
      "completionPercent": 0
    },
    "assignmentStatus": {
      "role": [],
      "district": [],
      "fieldOfficer": []
    },
    "recentActivity": [],
    "pagination": {
      "page": null,
      "pageSize": null,
      "paginated": false,
      "questionnaireBreakdown": {
        "sector": {
          "page": null,
          "pageSize": null,
          "totalItems": 0,
          "totalPages": 0,
          "hasNextPage": false,
          "hasPreviousPage": false
        },
        "archetype": {
          "page": null,
          "pageSize": null,
          "totalItems": 0,
          "totalPages": 0,
          "hasNextPage": false,
          "hasPreviousPage": false
        },
        "projectType": {
          "page": null,
          "pageSize": null,
          "totalItems": 0,
          "totalPages": 0,
          "hasNextPage": false,
          "hasPreviousPage": false
        }
      },
      "assignmentStatus": {
        "role": {
          "page": null,
          "pageSize": null,
          "totalItems": 0,
          "totalPages": 0,
          "hasNextPage": false,
          "hasPreviousPage": false
        },
        "district": {
          "page": null,
          "pageSize": null,
          "totalItems": 0,
          "totalPages": 0,
          "hasNextPage": false,
          "hasPreviousPage": false
        },
        "fieldOfficer": {
          "page": null,
          "pageSize": null,
          "totalItems": 0,
          "totalPages": 0,
          "hasNextPage": false,
          "hasPreviousPage": false
        }
      }
    }
  }
}
```
