Assign Officer to Project Units API Request:
```sh
curl --location 'http://localhost:3000/api/v1/project/unit-officers/assign' \
--header 'Authorization: Bearer <your_token>' \
--header 'Content-Type: application/json' \
--data-raw '{
  "projectUnitDetailIds": [
    "unit_detail_id_1",
    "unit_detail_id_2"
  ],
  "officerId": "user_id_123",
  "officerType": "DISTRICT_OFFICER",
  "remarks": "Assigned for on-ground verification"
}'
```

Allowed officerType values:
```txt
DISTRICT_OFFICER
FIELD_OFFICER
```

Assign Officer to Project Units API Response:
```js
{
  "statusCode": "200",
  "statusMessage": "Document created successfully",
  "data": [
    {
      "Id": "puo_assignment_1",
      "projectUnitId": "unit_detail_id_1",
      "officerId": "user_id_123",
      "officerType": "DISTRICT_OFFICER",
      "remarks": "Assigned for on-ground verification",
      "isActive": true,
      "createdBy": "actor_user_id",
      "updatedBy": "actor_user_id",
      "createdAt": "2026-06-02T08:00:00.000Z",
      "updatedAt": "2026-06-02T08:00:00.000Z"
    },
    {
      "Id": "puo_assignment_2",
      "projectUnitId": "unit_detail_id_2",
      "officerId": "user_id_123",
      "officerType": "DISTRICT_OFFICER",
      "remarks": "Assigned for on-ground verification",
      "isActive": true,
      "createdBy": "actor_user_id",
      "updatedBy": "actor_user_id",
      "createdAt": "2026-06-02T08:00:00.000Z",
      "updatedAt": "2026-06-02T08:00:00.000Z"
    }
  ]
}
```

---

Get Project Units with Active Officers API Request:
```sh
curl --location 'http://localhost:3000/api/v1/project/units-with-officers?projectId=project_id_123&page=1&limit=20&search=U-101&assignFilter=ALL' \
--header 'Authorization: Bearer <your_token>'
```

Get Project Units with Active Officers API Response:
```js
{
  "statusCode": "200",
  "statusMessage": "Found",
  "data": [
    {
      "Id": "unit_detail_id_1",
      "projectId": "project_id_123",
      "unitId": "U-101",
      "unitName": "Primary Health Unit - 1",
      "lat": "25.123456",
      "lng": "81.987654",
      "unitCost": "1500000.0000",
      "noOfUnitsCompleted": 1,
      "noOfUnitsWorkInProgress": 0,
      "noOfUnitsNotStarted": 0,
      "noOfUnitsFunctional": 1,
      "noOfUnitsCompletedNotFunctional": 0,
      "unitCode": "UNIT-CODE-101",
      "createdAt": "2026-06-01T10:00:00.000Z",
      "updatedAt": "2026-06-02T09:00:00.000Z",
      "officers": [
        {
          "Id": "puo_assignment_1",
          "projectUnitId": "unit_detail_id_1",
          "officerId": "user_id_123",
          "officerType": "DISTRICT_OFFICER",
          "remarks": "Assigned for on-ground verification",
          "isActive": true,
          "createdAt": "2026-06-02T08:00:00.000Z",
          "updatedAt": "2026-06-02T08:00:00.000Z",
          "officer": {
            "Id": "user_id_123",
            "name": "Rahul Kumar",
            "firstName": "Rahul",
            "lastName": "Kumar",
            "email": "rahul@example.com",
            "phoneNumber": "9876543210",
            "designation": "District Officer",
            "createdAt": "2026-05-01T10:00:00.000Z",
            "updatedAt": "2026-06-01T10:00:00.000Z",
            "roleId": "role_1",
            "username": "rahul.kumar",
            "stateId": "state_1",
            "districtId": "district_1",
            "alternateEmailId": "rahul.alt@example.com",
            "isActive": true,
            "role": {
              "Id": "role_1",
              "name": "DISTRICT_OFFICER",
              "label": "District Officer",
              "description": "District-level assignment officer"
            }
          }
        }
      ]
    }
  ],
  "pagination": {
    "total": 1,
    "page": 1,
    "limit": 20,
    "totalPages": 1
  }
}
```

Supported `assignFilter` values:
```txt
ALL
DISTRICT_OFFICER_UNASSIGNED
DISTRICT_OFFICER_ASSIGNED
FIELD_OFFICER_ASSIGNED
FIELD_OFFICER_UNASSIGNED
BOTH_OFFICER_ASSIGNED
BOTH_OFFICER_UNASSIGNED
```

---

Project Units Assignment Groups API Request:
```sh
curl --location 'http://localhost:3000/api/v1/project/project-units-assignment-groups?projectId=project_id_123' \
--header 'Authorization: Bearer <your_token>'
```

Project Units Assignment Groups API Response:
```js
{
  "statusCode": "200",
  "statusMessage": "Found",
  "data": [
    {
      "officerId": "user_id_123",
      "officerType": "DISTRICT_OFFICER",
      "officer": {
        "Id": "user_id_123",
        "name": "Rahul Kumar",
        "username": "rahul.kumar",
        "email": "rahul@example.com",
        "phoneNumber": "9876543210",
        "firstName": "Rahul",
        "lastName": "Kumar"
      },
      "assignments": [
        {
          "Id": "puo_assignment_1",
          "projectUnitId": "unit_detail_id_1",
          "officerId": "user_id_123",
          "officerType": "DISTRICT_OFFICER",
          "remarks": "Assigned for on-ground verification",
          "isActive": true,
          "createdBy": "actor_user_id",
          "updatedBy": "actor_user_id",
          "createdAt": "2026-06-02T08:00:00.000Z",
          "updatedAt": "2026-06-02T08:00:00.000Z",
          "projectUnit": {
            "Id": "unit_detail_id_1",
            "projectId": "project_id_123",
            "unitId": "U-101",
            "unitCode": "UNIT-CODE-101",
            "titleOrProjectName": "Primary Health Unit - 1"
          }
        }
      ]
    }
  ]
}
```

