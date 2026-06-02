Project Creation API Request:
```sh
curl --location 'http://localhost:3000/api/v1/project/create' \
--header 'Content-Type: application/json' \
--data-raw '{
    "projectName": "Smart City Infrastructure Development",
    "districtId": "340ez5doe4l1v5o",
    "sectorId": "j21lirazc0kml3q",
    "projectTypeId": "x5gw73tyy8dokio",
    "projectSchemeId": "fxb9q4dga9vhn55",
    "projectTenureFromFYID": "cqf53qtgs5xcxvc",
    "projectTenureTillFY": "cqf53qtgs5xcxvc",
    "status": "In Progress",
    "projectClassification": "Infrastructure",
    "howManyLocations": "5",
    "lat": 28.6139,
    "lng": 77.2090,
    "address": "123 Main Street, New Delhi",
    "pincode": 110001,
    "nUnits": 100.5,
    "projectStartDate": "2024-01-15",
    "expectedCompletionDate": "2026-12-31",
    "hasActiveTenders": true,
    "isProposal": false,
    "year": "2024",
    "proposingDeptName": "Urban Development Department",
    "projectDescription": "Comprehensive infrastructure development project for smart city initiatives",
    "beneficiaryDetail": "Residents of urban areas",
    "likelyNumberOfBeneficaries": 50000,
    "likelyNumberOfEmployeementGenerated": 5000,
    "monthlyProgressJson": [{"month": "Jan", "progress": 10}, {"month": "Feb", "progress": 25}],
    "unitDetails": [
      {
        "areaTypeId": "plsozgn0yfmzlxk",
        "blockId": "abrr1a9sn77q85t",
        "pincode": 110001,
        "titleOrProjectName": "Smart City Infrastructure Development - Unit 1",
        "departmentName": "Urban Development Department",
        "address": "123 Main Street, New Delhi",
        "unitCost": 5000000,
        "projectDurationMonths": 36
      }
    ],
    "createdBy": 1,
    "updatedBy": 1,
    "landDetails": {
      "isLandAvailable": true,
      "isLandInPossession": true,
      "requiredLandFullyAcquired": "Yes",
      "landArea": 50.5,
      "landAreaUnitId": "erk8ozsu4r6trqq",
      "landRemAcqPercent": 95.5,
      "likelyDatePendingLandAcq": "2024-06-30",
      "isRightOfWayApplicable": true,
      "rightOfWayAvl": 10.2,
      "scheduledStartDate": "2024-02-01",
      "actualStartDate": "2024-02-05"
    },
    "contactDetails": {
      "organizationTypeId": "6gxcd100j6f3vc5",
      "promoterTypeId": "yk4tmbpjjs77sei",
      "promoterName": "Government of India",
      "implementingLineMinistryId": "qz4wgu3nqnf0s53",
      "websiteURL": "https://example.com",
      "divisionName": "Urban Development Division",
      "userAccountEmail": "admin@example.com",
      "userAccountName": "Admin User",
      "contactPersonName": "John Doe",
      "contactPersonEmail": "john.doe@example.com",
      "contactPhone": "+91-9876543210",
      "contactPersonDesignation": "Project Manager"
    },
    "tenderDetails": {
      "tenderReferenceNumber": "TEN-2024-001",
      "tenderTypeId": "58vldgbtcn20v4j",
      "estimatedCost": 500000000,
      "emdAmt": 5000000,
      "bidSubmnDate": "2024-03-15",
      "bidOpeningData": "2024-03-20",
      "tenderStatusId": "4nxm17xdrzhgjwe",
      "remarks": "Tender process completed successfully"
    },
    "financialDetails": {
      "totalProjectCost": 1000000000,
      "baseFinancialYearId": "cqf53qtgs5xcxvc",
      "isProjCostInclLandCost": true,
      "landCostValue": 100000000,
      "isOtherProjPartOfProjCost": false,
      "asOnDate": "2024-01-31",
      "totalCapOutlay": 800000000,
      "projCostIncrd": 20000000,
      "totalActExpAsOnDate": 150000000,
      "projCostBeyond": 50000000,
      "centralSupport": 600000000,
      "stateSupport": 300000000,
      "isExtAidedProj": false,
      "debtSupport": 50000000,
      "internalAccurals": 20000000,
      "externalAid": 0,
      "hasOtherSourcesFunding": false,
      "otherCostDescription": "Electricity and O&M costs",
      "otherCostTargetValue": 5000000,
      "otherCostActualExpenditure": 2500000
    },
    "contractor": {
      "name": "ABC Infra Pvt Ltd",
      "bankName": "State Bank of India",
      "ifscCode": "SBIN0001234",
      "panNumber": "ABCDE1234F",
      "accountNumber": "1919219"
    },
    "fundingPartners": [
      {
        "name": "World Bank",
        "fundingValue": 200000000
      },
      {
        "name": "Asian Development Bank",
        "fundingValue": 150000000
      }
    ],
    "projectMilestones": [
      {
        "milestoneName": "Land Acquisition",
        "milestoneDescription": "Complete acquisition of all required land",
        "milestoneStartDate": "2024-01-01",
        "milestoneTargetDate": "2024-06-30",
        "status": "Completed",
        "progress": 100
      },
      {
        "milestoneName": "Foundation Work",
        "milestoneDescription": "Complete foundation work for all structures",
        "milestoneStartDate": "2024-07-01",
        "milestoneTargetDate": "2024-12-31",
        "status": "In Progress",
        "progress": 45
      },
      {
        "milestoneName": "Infrastructure Setup",
        "milestoneDescription": "Set up basic infrastructure facilities",
        "milestoneStartDate": "2025-01-01",
        "milestoneTargetDate": "2025-06-30",
        "status": "Pending",
        "progress": 0
      }
    ],
    "attachments": [
      {
        "name": "DPR Document",
        "path": "http://localhost:3000/uploads/files/2026/02/1771484115190-dpr.pdf",
        "attachmentType": "document"
      },
      {
        "name": "Site Image",
        "path": "http://localhost:3000/uploads/files/2026/02/1771484115191-site.jpg",
        "attachmentType": "image"
      }
    ]
  }'
```

Project Creation API Response:

```js
{
    "statusCode": "200",
    "statusMessage": "Document created successfully",
    "data": {
        "Id": "wfy1bo8ch29hllo",
        "projectUniqueId": null,
        "districtId": "340ez5doe4l1v5o",
        "sectorId": "j21lirazc0kml3q",
        "projectTypeId": "x5gw73tyy8dokio",
        "projectSchemeId": "fxb9q4dga9vhn55",
        "areaTypeId": "plsozgn0yfmzlxk",
        "blockId": "abrr1a9sn77q85t",
        "projectTenureFromFYID": "cqf53qtgs5xcxvc",
        "projectTenureTillFY": "cqf53qtgs5xcxvc",
        "status": "In Progress",
        "projectClassification": "Infrastructure",
        "howManyLocations": "5",
        "projectName": "Smart City Infrastructure Development",
        "lat": "28.613900",
        "lng": "77.209000",
        "address": "123 Main Street, New Delhi",
        "pincode": 110001,
        "unitCount": null,
        "nUnits": 100.5,
        "unitCost": 5000000,
        "projectStartDate": "2024-01-15T00:00:00.000Z",
        "expectedCompletionDate": "2026-12-31T00:00:00.000Z",
        "projectDurationMonths": 36,
        "hasActiveTenders": true,
        "isProposal": false,
        "year": "2024",
        "visitCount": 0,
        "proposingDeptName": "Urban Development Department",
        "projectDescription": "Comprehensive infrastructure development project for smart city initiatives",
        "beneficiaryDetail": "Residents of urban areas",
        "likelyNumberOfBeneficaries": 50000,
        "likelyNumberOfEmployeementGenerated": 5000,
        "monthlyProgressJson": [
            {
                "month": "Jan",
                "progress": 10
            },
            {
                "month": "Feb",
                "progress": 25
            }
        ],
        "createdBy": "1",
        "updatedBy": "1",
        "createdAt": "2026-02-19T05:56:49.560Z",
        "updatedAt": "2026-02-19T05:56:49.560Z",
        "attachments": [
            {
                "Id": "att1abcdefghijk",
                "entityId": "wfy1bo8ch29hllo",
                "entityType": "Project",
                "attachmentType": "document",
                "name": "DPR Document",
                "path": "http://localhost:3000/uploads/files/2026/02/1771484115190-dpr.pdf",
                "createdBy": "1",
                "updatedBy": "1",
                "createdAt": "2026-02-19T05:56:49.700Z",
                "updatedAt": "2026-02-19T05:56:49.700Z"
            },
            {
                "Id": "att2lmnopqrstuv",
                "entityId": "wfy1bo8ch29hllo",
                "entityType": "Project",
                "attachmentType": "image",
                "name": "Site Image",
                "path": "http://localhost:3000/uploads/files/2026/02/1771484115191-site.jpg",
                "createdBy": "1",
                "updatedBy": "1",
                "createdAt": "2026-02-19T05:56:49.710Z",
                "updatedAt": "2026-02-19T05:56:49.710Z"
            }
        ],
        "landDetails": {
            "Id": "ywby9nxjoppyp2k",
            "projectId": "wfy1bo8ch29hllo",
            "isLandAvailable": true,
            "isLandInPossession": true,
            "requiredLandFullyAcquired": "Yes",
            "landArea": 50.5,
            "landAreaUnitId": "erk8ozsu4r6trqq",
            "landRemAcqPercent": 95.5,
            "likelyDatePendingLandAcq": "2024-06-30T00:00:00.000Z",
            "isRightOfWayApplicable": true,
            "rightOfWayAvl": 10.2,
            "scheduledStartDate": "2024-02-01T00:00:00.000Z",
            "actualStartDate": "2024-02-05T00:00:00.000Z",
            "createdBy": "1",
            "updatedBy": "1",
            "createdAt": "2026-02-19T05:56:49.644Z",
            "updatedAt": "2026-02-19T05:56:49.644Z"
        },
        "contactDetails": {
            "Id": "taacjnhq3qgxptb",
            "projectId": "wfy1bo8ch29hllo",
            "organizationTypeId": "6gxcd100j6f3vc5",
            "promoterTypeId": "yk4tmbpjjs77sei",
            "implementingLineMinistryId": "qz4wgu3nqnf0s53",
            "promoterName": "Government of India",
            "websiteURL": "https://example.com",
            "divisionName": "Urban Development Division",
            "userAccountEmail": "admin@example.com",
            "userAccountName": "Admin User",
            "contactPersonName": "John Doe",
            "contactPersonEmail": "john.doe@example.com",
            "contactPhone": "+91-9876543210",
            "contactPersonDesignation": "Project Manager",
            "createdBy": "1",
            "updatedBy": "1",
            "createdAt": "2026-02-19T05:56:49.652Z",
            "updatedAt": "2026-02-19T05:56:49.652Z"
        },
        "tenderDetails": {
            "Id": "0o04xmd3suue10y",
            "projectId": "wfy1bo8ch29hllo",
            "tenderReferenceNumber": "TEN-2024-001",
            "tenderTypeId": "58vldgbtcn20v4j",
            "estimatedCost": 500000000,
            "emdAmt": 5000000,
            "bidSubmnDate": "2024-03-15T00:00:00.000Z",
            "bidOpeningData": "2024-03-20T00:00:00.000Z",
            "tenderStatusId": "4nxm17xdrzhgjwe",
            "remarks": "Tender process completed successfully",
            "createdBy": "1",
            "updatedBy": "1",
            "createdAt": "2026-02-19T05:56:49.670Z",
            "updatedAt": "2026-02-19T05:56:49.670Z"
        },
        "financialDetails": {
            "Id": "c6v8wru3ip55fqh",
            "projectId": "wfy1bo8ch29hllo",
            "totalProjectCost": 1000000000,
            "baseFinancialYearId": "cqf53qtgs5xcxvc",
            "isProjCostInclLandCost": true,
            "landCostValue": 100000000,
            "isOtherProjPartOfProjCost": false,
            "asOnDate": "2024-01-31T00:00:00.000Z",
            "totalCapOutlay": 800000000,
            "projCostIncrd": 20000000,
            "totalActExpAsOnDate": 150000000,
            "projCostBeyond": 50000000,
            "centralSupport": 600000000,
            "stateSupport": 300000000,
            "isExtAidedProj": false,
            "debtSupport": 50000000,
            "internalAccurals": 20000000,
            "externalAid": 0,
            "hasOtherSourcesFunding": false,
            "createdBy": "1",
            "updatedBy": "1",
            "createdAt": "2026-02-19T05:56:49.684Z",
            "updatedAt": "2026-02-19T05:56:49.684Z"
        },
        "contractor": {
            "Id": "ctr123456789ab",
            "name": "ABC Infra Pvt Ltd",
            "accountNumber": "",
            "bankName": "State Bank of India",
            "ifscCode": "SBIN0001234",
            "panNumber": "ABCDE1234F",
            "accountNumber": "1919219",
            "isActive": true,
            "createdAt": "2026-02-19T05:56:49.688Z",
            "updatedAt": "2026-02-19T05:56:49.688Z"
        },
        "fundingPartners": [
            {
                "Id": "hx4ef9v94jrsh49",
                "projectId": "wfy1bo8ch29hllo",
                "name": "World Bank",
                "fundingValue": 200000000,
                "createdBy": "1",
                "updatedBy": "1",
                "createdAt": "2026-02-19T05:56:49.692Z",
                "updatedAt": "2026-02-19T05:56:49.692Z"
            },
            {
                "Id": "x20g2xtfxpv3bmk",
                "projectId": "wfy1bo8ch29hllo",
                "name": "Asian Development Bank",
                "fundingValue": 150000000,
                "createdBy": "1",
                "updatedBy": "1",
                "createdAt": "2026-02-19T05:56:49.692Z",
                "updatedAt": "2026-02-19T05:56:49.692Z"
            }
        ],
        "projectMilestones": [
            {
                "Id": "r45ildalvv51tr3",
                "projectId": "wfy1bo8ch29hllo",
                "milestoneName": "Land Acquisition",
                "milestoneDescription": "Complete acquisition of all required land",
                "milestoneStartDate": "2024-01-01T00:00:00.000Z",
                "milestoneTargetDate": "2024-06-30T00:00:00.000Z",
                "status": "Completed",
                "progress": 100,
                "createdBy": "1",
                "updatedBy": "1",
                "createdAt": "2026-02-19T05:56:49.700Z",
                "updatedAt": "2026-02-19T05:56:49.700Z"
            },
            {
                "Id": "qfp8xk7740jigvt",
                "projectId": "wfy1bo8ch29hllo",
                "milestoneName": "Foundation Work",
                "milestoneDescription": "Complete foundation work for all structures",
                "milestoneStartDate": "2024-07-01T00:00:00.000Z",
                "milestoneTargetDate": "2024-12-31T00:00:00.000Z",
                "status": "In Progress",
                "progress": 45,
                "createdBy": "1",
                "updatedBy": "1",
                "createdAt": "2026-02-19T05:56:49.700Z",
                "updatedAt": "2026-02-19T05:56:49.700Z"
            },
            {
                "Id": "7xsinbeb0aotdb1",
                "projectId": "wfy1bo8ch29hllo",
                "milestoneName": "Infrastructure Setup",
                "milestoneDescription": "Set up basic infrastructure facilities",
                "milestoneStartDate": "2025-01-01T00:00:00.000Z",
                "milestoneTargetDate": "2025-06-30T00:00:00.000Z",
                "status": "Pending",
                "progress": 0,
                "createdBy": "1",
                "updatedBy": "1",
                "createdAt": "2026-02-19T05:56:49.700Z",
                "updatedAt": "2026-02-19T05:56:49.700Z"
            }
        ]
    }
}
```

---

## Get Project Milestones (with attachments)

Returns all milestones for a given `projectId`. Each milestone includes its attachments where `entityType = "PROJECT_MILESTONE"`.

```sh
curl --location 'http://localhost:3000/api/v1/project/milestones?projectId=PROJECT_ID' \
--header 'Authorization: Bearer <your_token>'
```

Sample Response:
```json
{
  "statusCode": "200",
  "statusMessage": "Found",
  "data": [
    {
      "Id": "mstone12345abcde",
      "projectId": "proj12345abcde",
      "milestoneName": "Site survey & layout finalization",
      "milestoneDescription": "Site survey completed and layout drawings finalized with stakeholder sign-off.",
      "milestoneStartDate": "2026-03-10",
      "milestoneTargetDate": "2026-03-25",
      "status": "Completed",
      "progress": 100,
      "createdBy": null,
      "updatedBy": null,
      "createdAt": "2026-04-02T10:00:00.000Z",
      "updatedAt": "2026-04-02T10:00:00.000Z",
      "attachments": [
        {
          "Id": "attch12345abcde",
          "entityId": "mstone12345abcde",
          "entityType": "PROJECT_MILESTONE",
          "attachmentType": "PROJECT_MILESTONE_PHOTO",
          "name": "Photo1",
          "path": "",
          "createdBy": null,
          "updatedBy": null,
          "createdAt": "2026-04-02T10:00:00.000Z",
          "updatedAt": "2026-04-02T10:00:00.000Z"
        }
      ]
    }
  ]
}
```

---

## Get Project Milestones (with attachments)

Returns all milestones for a given `projectId`. Each milestone includes its `attachments` (filtered to `entityType = "PROJECT_MILESTONE"`).

```sh
curl --location 'http://localhost:3000/api/v1/project/milestones?projectId=PROJECT_ID'
```


Project updation API Request:
```sh
curl --location --request PUT 'http://localhost:3000/api/v1/project/update/wdbxljrcephzc67' \
--header 'Content-Type: application/json' \
--data-raw '{
    "Id": "wdbxljrcephzc67",
    "projectUniqueId": null,
    "districtId": "ccedzmde6scsmw9",
    "sectorId": "j21lirazc0kml3q",
    "projectTypeId": "x5gw73tyy8dokio",
    "projectSchemeId": "fxb9q4dga9vhn55",
    "projectTenureFromFYID": "cqf53qtgs5xcxvc",
    "projectTenureTillFY": "cqf53qtgs5xcxvc",
    "status": "In Progress updated",
    "projectClassification": "Infrastructure",
    "howManyLocations": "5",
    "projectName": "Smart City Infrastructure Development updated",
    "lat": "28.613900",
    "lng": "77.209000",
    "address": "123 Main Street, New Delhi",
    "pincode": 110001,
    "unitCount": null,
    "nUnits": 100.5,
    "projectStartDate": "2024-01-15T00:00:00.000Z",
    "expectedCompletionDate": "2026-12-31T00:00:00.000Z",
    "hasActiveTenders": true,
    "isProposal": false,
    "year": "2024",
    "visitCount": 0,
    "proposingDeptName": "Urban Development Department",
    "projectDescription": "Comprehensive infrastructure development project for smart city initiatives",
    "beneficiaryDetail": "Residents of urban areas",
    "likelyNumberOfBeneficaries": 50000,
    "likelyNumberOfEmployeementGenerated": 5000,
    "monthlyProgressJson": [
        {
            "month": "Jan",
            "progress": 10
        },
        {
            "month": "Feb",
            "progress": 25
        }
    ],
    "unitDetails": [
        {
            "Id": "unit1abcdefghijk",
            "projectId": "wdbxljrcephzc67",
            "areaTypeId": "plsozgn0yfmzlxk",
            "blockId": "abrr1a9sn77q85t",
            "pincode": 110001,
            "titleOrProjectName": "Smart City Infrastructure Development - Unit 1",
            "departmentName": "Urban Development Department",
            "address": "123 Main Street, New Delhi",
            "unitCost": 5000000,
            "projectDurationMonths": 36
        }
    ],
    "createdBy": "1",
    "updatedBy": "1",
    "createdAt": "2026-02-18T13:13:17.610Z",
    "updatedAt": "2026-02-18T13:13:17.610Z",
    "attachments": [
        {
            "Id": "att1abcdefghijk",
            "name": "Updated DPR Document",
            "path": "http://localhost:3000/uploads/files/2026/02/1771484115190-dpr-v2.pdf",
            "attachmentType": "document"
        },
        {
            "name": "New Site Image",
            "path": "http://localhost:3000/uploads/files/2026/02/1771484115192-site-new.jpg",
            "attachmentType": "image"
        }
    ],
    "landDetails": {
        "projectId": "wdbxljrcephzc67",
        "isLandAvailable": true,
        "isLandInPossession": true,
        "requiredLandFullyAcquired": "Yes",
        "landArea": 50.7,
        "landAreaUnitId": "erk8ozsu4r6trqq",
        "landRemAcqPercent": 95.5,
        "likelyDatePendingLandAcq": "2024-06-30T00:00:00.000Z",
        "isRightOfWayApplicable": true,
        "rightOfWayAvl": 10.2,
        "scheduledStartDate": "2024-02-01T00:00:00.000Z",
        "actualStartDate": "2024-02-05T00:00:00.000Z",
        "createdBy": "1",
        "updatedBy": "1",
        "createdAt": "2026-02-18T13:13:17.660Z",
        "updatedAt": "2026-02-18T13:13:17.660Z"
    },
    "contactDetails": {
        "Id": "4vzwmpzp9n925r0",
        "projectId": "wdbxljrcephzc67",
        "organizationTypeId": "6gxcd100j6f3vc5",
        "promoterTypeId": "yk4tmbpjjs77sei",
        "implementingLineMinistryId": "qz4wgu3nqnf0s53",
        "promoterName": "Government of India",
        "websiteURL": "https://example.com",
        "divisionName": "Urban Development Division",
        "userAccountEmail": "admin@example.com",
        "userAccountName": "Admin User",
        "contactPersonName": "John Doe",
        "contactPersonEmail": "john.doe@example.com",
        "contactPhone": "+91-9876543210",
        "contactPersonDesignation": "Project Manager",
        "createdBy": "1",
        "updatedBy": "1",
        "createdAt": "2026-02-18T13:13:17.674Z",
        "updatedAt": "2026-02-18T13:13:17.674Z"
    },
    "tenderDetails": {
        "Id": "719jsp6i6y849wx",
        "projectId": "wdbxljrcephzc67",
        "tenderReferenceNumber": "TEN-2024-001",
        "tenderTypeId": "58vldgbtcn20v4j",
        "estimatedCost": 500000000,
        "emdAmt": 5000000,
        "bidSubmnDate": "2024-03-15T00:00:00.000Z",
        "bidOpeningData": "2024-03-20T00:00:00.000Z",
        "tenderStatusId": "4nxm17xdrzhgjwe",
        "remarks": "Tender process completed successfully",
        "createdBy": "1",
        "updatedBy": "1",
        "createdAt": "2026-02-18T13:13:17.693Z",
        "updatedAt": "2026-02-18T13:13:17.693Z"
    },
    "financialDetails": {
        "Id": "a5arey3er3bv9zl",
        "projectId": "wdbxljrcephzc67",
        "totalProjectCost": 1000000000,
        "baseFinancialYearId": "cqf53qtgs5xcxvc",
        "isProjCostInclLandCost": true,
        "landCostValue": 100000000,
        "isOtherProjPartOfProjCost": false,
        "asOnDate": "2024-01-31T00:00:00.000Z",
        "totalCapOutlay": 800000000,
        "projCostIncrd": 20000000,
        "totalActExpAsOnDate": 150000000,
        "projCostBeyond": 50000000,
        "centralSupport": 600000000,
        "stateSupport": 300000000,
        "isExtAidedProj": false,
        "debtSupport": 50000000,
        "internalAccurals": 20000000,
        "externalAid": 0,
        "hasOtherSourcesFunding": false,
        "createdBy": "1",
        "updatedBy": "1",
        "createdAt": "2026-02-18T13:13:17.707Z",
        "updatedAt": "2026-02-18T13:13:17.707Z"
    },
    "contractor": {
        "name": "ABC Infra Pvt Ltd",
        "bankName": "State Bank of India",
        "ifscCode": "SBIN0001234",
        "panNumber": "ABCDE1234F",
        "accountNumber": "1919219"
    },
    "fundingPartners": [
        {
            "Id": "ju0uxa4vanik8jr",
            "projectId": "wdbxljrcephzc67",
            "name": "World Bank",
            "fundingValue": 200000000,
            "createdBy": "1",
            "updatedBy": "1",
            "createdAt": "2026-02-18T13:13:17.715Z",
            "updatedAt": "2026-02-18T13:13:17.715Z"
        },
        {
            "Id": "hivbyt2z5m5i1jf",
            "projectId": "wdbxljrcephzc67",
            "name": "Asian Development Bank",
            "fundingValue": 150000000,
            "createdBy": "1",
            "updatedBy": "1",
            "createdAt": "2026-02-18T13:13:17.715Z",
            "updatedAt": "2026-02-18T13:13:17.715Z"
        }
    ],
    "projectMilestones": [
        {
            "Id": "skhx9o90slnx0mi",
            "projectId": "wdbxljrcephzc67",
            "milestoneName": "Land Acquisition",
            "milestoneDescription": "Complete acquisition of all required land",
            "milestoneStartDate": "2024-01-01T00:00:00.000Z",
            "milestoneTargetDate": "2024-06-30T00:00:00.000Z",
            "status": "Completed",
            "progress": 100,
            "createdBy": "1",
            "updatedBy": "1",
            "createdAt": "2026-02-18T13:13:17.726Z",
            "updatedAt": "2026-02-18T13:13:17.726Z"
        },
        {
            "Id": "418i3c2rkypbunu",
            "projectId": "wdbxljrcephzc67",
            "milestoneName": "Foundation Work",
            "milestoneDescription": "Complete foundation work for all structures",
            "milestoneStartDate": "2024-07-01T00:00:00.000Z",
            "milestoneTargetDate": "2024-12-31T00:00:00.000Z",
            "status": "In Progress",
            "progress": 45,
            "createdBy": "1",
            "updatedBy": "1",
            "createdAt": "2026-02-18T13:13:17.726Z",
            "updatedAt": "2026-02-18T13:13:17.726Z"
        },
        {
            "Id": "5c5kl5epyq3gd08",
            "projectId": "wdbxljrcephzc67",
            "milestoneName": "Infrastructure Setup",
            "milestoneDescription": "Set up basic infrastructure facilities",
            "milestoneStartDate": "2025-01-01T00:00:00.000Z",
            "milestoneTargetDate": "2025-06-30T00:00:00.000Z",
            "status": "Pending",
            "progress": 0,
            "createdBy": "1",
            "updatedBy": "1",
            "createdAt": "2026-02-18T13:13:17.726Z",
            "updatedAt": "2026-02-18T13:13:17.726Z"
        }
    ],
    "attachments": [
        {
            "Id": "att1abcdefghijk",
            "entityId": "wdbxljrcephzc67",
            "entityType": "Project",
            "attachmentType": "document",
            "name": "Updated DPR Document",
            "path": "http://localhost:3000/uploads/files/2026/02/1771484115190-dpr-v2.pdf",
            "createdBy": "1",
            "updatedBy": "1",
            "createdAt": "2026-02-18T13:20:00.000Z",
            "updatedAt": "2026-02-18T13:25:00.000Z"
        },
        {
            "Id": "att3xyz12345678",
            "entityId": "wdbxljrcephzc67",
            "entityType": "Project",
            "attachmentType": "image",
            "name": "New Site Image",
            "path": "http://localhost:3000/uploads/files/2026/02/1771484115192-site-new.jpg",
            "createdBy": "1",
            "updatedBy": "1",
            "createdAt": "2026-02-18T13:20:00.000Z",
            "updatedAt": "2026-02-18T13:20:00.000Z"
        }
    ]
}'
```


Project updation API response:
```js
{
    "statusCode": "200",
    "statusMessage": "Document updated successfully",
    "data": {
        "Id": "wdbxljrcephzc67",
        "projectUniqueId": null,
        "districtId": "ccedzmde6scsmw9",
        "sectorId": "j21lirazc0kml3q",
        "projectTypeId": "x5gw73tyy8dokio",
        "projectSchemeId": "fxb9q4dga9vhn55",
        "areaTypeId": "plsozgn0yfmzlxk",
        "blockId": "abrr1a9sn77q85t",
        "projectTenureFromFYID": "cqf53qtgs5xcxvc",
        "projectTenureTillFY": "cqf53qtgs5xcxvc",
        "status": "In Progress updated",
        "projectClassification": "Infrastructure",
        "howManyLocations": "5",
        "projectName": "Smart City Infrastructure Development updated",
        "lat": "28.613900",
        "lng": "77.209000",
        "address": "123 Main Street, New Delhi",
        "pincode": 110001,
        "unitCount": null,
        "nUnits": 100.5,
        "unitCost": 5000000,
        "projectStartDate": "2024-01-15T00:00:00.000Z",
        "expectedCompletionDate": "2026-12-31T00:00:00.000Z",
        "projectDurationMonths": 36,
        "hasActiveTenders": true,
        "isProposal": false,
        "year": "2024",
        "visitCount": 0,
        "proposingDeptName": "Urban Development Department",
        "projectDescription": "Comprehensive infrastructure development project for smart city initiatives",
        "beneficiaryDetail": "Residents of urban areas",
        "likelyNumberOfBeneficaries": 50000,
        "likelyNumberOfEmployeementGenerated": 5000,
        "monthlyProgressJson": [
            {
                "month": "Jan",
                "progress": 10
            },
            {
                "month": "Feb",
                "progress": 25
            }
        ],
        "createdBy": "1",
        "updatedBy": "1",
        "createdAt": "2026-02-18T13:13:17.610Z",
        "updatedAt": "2026-02-19T05:59:40.094Z",
        "landDetails": {
            "Id": "8bgt6vo66wvxcd7",
            "projectId": "wdbxljrcephzc67",
            "isLandAvailable": true,
            "isLandInPossession": true,
            "requiredLandFullyAcquired": "Yes",
            "landArea": 50.7,
            "landAreaUnitId": "erk8ozsu4r6trqq",
            "landRemAcqPercent": 95.5,
            "likelyDatePendingLandAcq": "2024-06-30T00:00:00.000Z",
            "isRightOfWayApplicable": true,
            "rightOfWayAvl": 10.2,
            "scheduledStartDate": "2024-02-01T00:00:00.000Z",
            "actualStartDate": "2024-02-05T00:00:00.000Z",
            "createdBy": "1",
            "updatedBy": "1",
            "createdAt": "2026-02-18T13:13:17.660Z",
            "updatedAt": "2026-02-18T13:13:17.660Z"
        },
        "contactDetails": {
            "Id": "4vzwmpzp9n925r0",
            "projectId": "wdbxljrcephzc67",
            "organizationTypeId": "6gxcd100j6f3vc5",
            "promoterTypeId": "yk4tmbpjjs77sei",
            "implementingLineMinistryId": "qz4wgu3nqnf0s53",
            "promoterName": "Government of India",
            "websiteURL": "https://example.com",
            "divisionName": "Urban Development Division",
            "userAccountEmail": "admin@example.com",
            "userAccountName": "Admin User",
            "contactPersonName": "John Doe",
            "contactPersonEmail": "john.doe@example.com",
            "contactPhone": "+91-9876543210",
            "contactPersonDesignation": "Project Manager",
            "createdBy": "1",
            "updatedBy": "1",
            "createdAt": "2026-02-18T13:13:17.674Z",
            "updatedAt": "2026-02-18T13:13:17.674Z"
        },
        "tenderDetails": {
            "Id": "719jsp6i6y849wx",
            "projectId": "wdbxljrcephzc67",
            "tenderReferenceNumber": "TEN-2024-001",
            "tenderTypeId": "58vldgbtcn20v4j",
            "estimatedCost": 500000000,
            "emdAmt": 5000000,
            "bidSubmnDate": "2024-03-15T00:00:00.000Z",
            "bidOpeningData": "2024-03-20T00:00:00.000Z",
            "tenderStatusId": "4nxm17xdrzhgjwe",
            "remarks": "Tender process completed successfully",
            "createdBy": "1",
            "updatedBy": "1",
            "createdAt": "2026-02-18T13:13:17.693Z",
            "updatedAt": "2026-02-18T13:13:17.693Z"
        },
        "financialDetails": {
            "Id": "a5arey3er3bv9zl",
            "projectId": "wdbxljrcephzc67",
            "totalProjectCost": 1000000000,
            "baseFinancialYearId": "cqf53qtgs5xcxvc",
            "isProjCostInclLandCost": true,
            "landCostValue": 100000000,
            "isOtherProjPartOfProjCost": false,
            "asOnDate": "2024-01-31T00:00:00.000Z",
            "totalCapOutlay": 800000000,
            "projCostIncrd": 20000000,
            "totalActExpAsOnDate": 150000000,
            "projCostBeyond": 50000000,
            "centralSupport": 600000000,
            "stateSupport": 300000000,
            "isExtAidedProj": false,
            "debtSupport": 50000000,
            "internalAccurals": 20000000,
            "externalAid": 0,
            "hasOtherSourcesFunding": false,
            "createdBy": "1",
            "updatedBy": "1",
            "createdAt": "2026-02-18T13:13:17.707Z",
            "updatedAt": "2026-02-18T13:13:17.707Z"
        },
        "contractor": {
            "Id": "ctr123456789ab",
            "name": "ABC Infra Pvt Ltd",
            "accountNumber": "",
            "bankName": "State Bank of India",
            "ifscCode": "SBIN0001234",
            "panNumber": "ABCDE1234F",
            "accountNumber": "1919219",
            "isActive": true,
            "createdAt": "2026-02-18T13:13:17.711Z",
            "updatedAt": "2026-02-19T05:59:40.100Z"
        },
        "fundingPartners": [
            {
                "Id": "ju0uxa4vanik8jr",
                "projectId": "wdbxljrcephzc67",
                "name": "World Bank",
                "fundingValue": 200000000,
                "createdBy": "1",
                "updatedBy": "1",
                "createdAt": "2026-02-18T13:13:17.715Z",
                "updatedAt": "2026-02-19T05:59:40.121Z"
            },
            {
                "Id": "hivbyt2z5m5i1jf",
                "projectId": "wdbxljrcephzc67",
                "name": "Asian Development Bank",
                "fundingValue": 150000000,
                "createdBy": "1",
                "updatedBy": "1",
                "createdAt": "2026-02-18T13:13:17.715Z",
                "updatedAt": "2026-02-19T05:59:40.124Z"
            }
        ],
        "projectMilestones": [
            {
                "Id": "skhx9o90slnx0mi",
                "projectId": "wdbxljrcephzc67",
                "milestoneName": "Land Acquisition",
                "milestoneDescription": "Complete acquisition of all required land",
                "milestoneDate": "2024-06-30T00:00:00.000Z",
                "status": "Completed",
                "progress": 100,
                "createdBy": "1",
                "updatedBy": "1",
                "createdAt": "2026-02-18T13:13:17.726Z",
                "updatedAt": "2026-02-19T05:59:40.130Z"
            },
            {
                "Id": "418i3c2rkypbunu",
                "projectId": "wdbxljrcephzc67",
                "milestoneName": "Foundation Work",
                "milestoneDescription": "Complete foundation work for all structures",
                "milestoneDate": "2024-12-31T00:00:00.000Z",
                "status": "In Progress",
                "progress": 45,
                "createdBy": "1",
                "updatedBy": "1",
                "createdAt": "2026-02-18T13:13:17.726Z",
                "updatedAt": "2026-02-19T05:59:40.134Z"
            },
            {
                "Id": "5c5kl5epyq3gd08",
                "projectId": "wdbxljrcephzc67",
                "milestoneName": "Infrastructure Setup",
                "milestoneDescription": "Set up basic infrastructure facilities",
                "milestoneDate": "2025-06-30T00:00:00.000Z",
                "status": "Pending",
                "progress": 0,
                "createdBy": "1",
                "updatedBy": "1",
                "createdAt": "2026-02-18T13:13:17.726Z",
                "updatedAt": "2026-02-19T05:59:40.136Z"
            }
        ]
    }
}
```

---

## contractor support (Create/Update)

`POST /api/v1/project/create` and `PUT /api/v1/project/update/:id` now also accept:

```json
"contractor": {
  "name": "ABC Infra Pvt Ltd",
  "bankName": "State Bank of India",
  "ifscCode": "SBIN0001234",
  "panNumber": "ABCDE1234F",
  "accountNumber": "1919219"
}
```

The same object is also returned in response as:

```json
"contractor": {
  "Id": "some_id",
  "name": "ABC Infra Pvt Ltd",
  "accountNumber": "",
  "bankName": "State Bank of India",
  "ifscCode": "SBIN0001234",
  "panNumber": "ABCDE1234F",
  "accountNumber": "1919219",
  "isActive": true,
  "createdAt": "2026-04-15T00:00:00.000Z",
  "updatedAt": "2026-04-15T00:00:00.000Z"
}
```

---

## Init Project API

Creates an empty project and returns the generated `Id`.

```sh
curl --location 'http://localhost:3000/api/v1/pms/project/init' \
--request POST \
--header 'Authorization: Bearer <your_token>'
```

Sample Response:
```json
{
  "statusCode": "200",
  "statusMessage": "Document created successfully",
  "data": {
    "Id": "proj_abc123xyz"
  }
}
```

---

## Save Project By Section API

Updates a single section of a project.

- Method: `PATCH`
- Path: `/api/v1/pms/project/:id/saveSection`
- Query param: `section` (`PROJECT_OVERVIEW`, `FINANCIAL_AND_PLANNING`, `DOCUMENTS_AND_CONTACT`)
- Behavior for one-to-many arrays (`unitDetails`, `milestoneDetails`, `attachments`):
  - `Id` present and valid -> update
  - no `Id` -> create
  - existing DB rows missing from payload -> delete (sync behavior)

### Example 1: PROJECT_OVERVIEW

```sh
curl --location 'http://localhost:3000/api/v1/pms/project/proj_abc123xyz/saveSection?section=PROJECT_OVERVIEW' \
--request PATCH \
--header 'Authorization: Bearer <your_token>' \
--header 'Content-Type: application/json' \
--data-raw '{
  "projectName": "Urban Roads Redevelopment",
  "districtId": "district_1",
  "sectorId": "sector_1",
  "projectTypeId": "ptype_1",
  "projectSubTypeId": "psub_1",
  "infrastructureType": "ROAD",
  "beneficiaryDetail": "Residents across 12 wards",
  "likelyNumberOfBeneficaries": 85000,
  "likelyNumberOfEmployeementGenerated": 1200,
  "unitDetails": [
    {
      "Id": "unit_existing_1",
      "titleOrProjectName": "Ward 1 Road Package",
      "areaTypeId": "area_urban",
      "blockId": "block_1",
      "address": "Ward 1",
      "pincode": 110001,
      "unitCost": 12000000,
      "projectDurationMonths": 12,
      "departmentName": "PWD"
    },
    {
      "titleOrProjectName": "Ward 2 Road Package",
      "areaTypeId": "area_urban",
      "blockId": "block_2",
      "address": "Ward 2",
      "pincode": 110002,
      "unitCost": 9000000,
      "projectDurationMonths": 10,
      "departmentName": "PWD"
    }
  ]
}'
```

### Example 2: FINANCIAL_AND_PLANNING

```sh
curl --location 'http://localhost:3000/api/v1/pms/project/proj_abc123xyz/saveSection?section=FINANCIAL_AND_PLANNING' \
--request PATCH \
--header 'Authorization: Bearer <your_token>' \
--header 'Content-Type: application/json' \
--data-raw '{
  "totalProjectCost": 250000000,
  "baseFinancialYearId": "fy_2026_27",
  "centralSupport": 150000000,
  "stateSupport": 100000000,
  "isLandAvailable": true,
  "isLandInPossession": true,
  "landArea": 24.5,
  "landAreaUnitId": "area_unit_hectare",
  "landRemAcqPercent": 0,
  "likelyDatePendingLandAcq": null,
  "projectStartDate": "2026-06-01",
  "milestoneDetails": [
    {
      "Id": "mile_existing_1",
      "milestoneName": "Tender Finalization",
      "milestoneStartDate": "2026-06-10",
      "milestoneTargetDate": "2026-07-20",
      "cost": 2500000,
      "milestoneDescription": "Award package tenders"
    },
    {
      "milestoneName": "Execution Kickoff",
      "milestoneStartDate": "2026-07-25",
      "milestoneTargetDate": "2026-08-10",
      "cost": 500000,
      "milestoneDescription": "Mobilization and kickoff"
    }
  ],
  "attachments": [
    {
      "Id": "att_existing_1",
      "attachmentType": "DPR",
      "name": "Updated DPR",
      "path": "/uploads/dpr-v2.pdf"
    },
    {
      "attachmentType": "APPROVAL_NOTE",
      "name": "Finance Approval",
      "path": "/uploads/finance-approval.pdf"
    }
  ]
}'
```

### Example 3: DOCUMENTS_AND_CONTACT

```sh
curl --location 'http://localhost:3000/api/v1/pms/project/proj_abc123xyz/saveSection?section=DOCUMENTS_AND_CONTACT' \
--request PATCH \
--header 'Authorization: Bearer <your_token>' \
--header 'Content-Type: application/json' \
--data-raw '{
  "contactPersonName": "Rohit Singh",
  "contactPersonEmail": "rohit.singh@gov.in",
  "contactPhone": "9876543210",
  "contactPersonDesignation": "Executive Engineer"
}'
```

Sample Response:
```json
{
  "statusCode": "200",
  "statusMessage": "Document updated successfully",
  "data": {
    "Id": "proj_abc123xyz",
    "section": "PROJECT_OVERVIEW"
  }
}
```

---

## List Projects V2 API

Role-scoped project list API with pagination and optional filters.

```sh
curl --location 'http://localhost:3000/api/v1/pms/project/list-v2?page=1&limit=20&search=&onlyIncludeEligibleAmtProjects=false&stateName=&stateId=' \
--header 'Authorization: Bearer <your_token>'
```

Supported query params:
- `search` (optional)
- `page` (optional, default `1`)
- `limit` (optional, default `100`)
- `onlyIncludeEligibleAmtProjects` (optional, `true|false`)
- `stateName` (optional)
- `stateId` (optional)

Sample Response:
```json
{
  "statusCode": "200",
  "statusMessage": "Found",
  "data": {
    "data": [
      {
        "Id": "proj_abc123xyz",
        "projectName": "Urban Roads Redevelopment",
        "stateName": "Uttar Pradesh",
        "districtName": "Lucknow",
        "yearOfApproval": "2026-27",
        "blockName": "Aliganj",
        "projectUniqueId": "UP-LKO-ROAD-0001",
        "maxEligibleAmt": "120000000"
      }
    ],
    "page": 1,
    "limit": 20,
    "total": 1,
    "totalPages": 1
  }
}
```