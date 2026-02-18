"use strict";

module.exports = {
  async up(queryInterface) {
    const now = new Date();

    /* =========================
       Helpers
    ========================= */
    const genId = () =>
      [...Array(15)].map(() => Math.random().toString(36)[2]).join("");
 
    const projectUID = (state, sector) =>
      `${state}${sector}2024${Math.floor(1000 + Math.random() * 9000)}`;

    /* =========================
       Users
    ========================= */
    const users = [
      {
        Id: genId(),
        phoneNumber: "9000000001",
        name: "User One",
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        phoneNumber: "9000000002",
        name: "User Two",
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
    ];

    await queryInterface.bulkInsert("users", users);

    /* =========================
       Project Schemes
    ========================= */
    const projectSchemes = [
      {
        Id: genId(),
        name: "PMAY",
        label: "Pradhan Mantri Awas Yojana",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "AMRUT",
        label: "Atal Mission for Rejuvenation and Urban Transformation",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "SMART",
        label: "Smart Cities Mission",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "RURBAN",
        label: "RURBAN Scheme",
        createdAt: now,
        updatedAt: now,
      },
    ];

    /* =========================
       Project Types
    ========================= */
    const projectTypes = [
      {
        Id: genId(),
        name: "Infrastructure",
        label: "Infrastructure Development",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Social",
        label: "Social Welfare",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "HousingHousing",
        label: "Housing Development",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Educational",
        label: "Educational Institutions",
        createdAt: now,
        updatedAt: now,
      },
    ];

    /* =========================
       Promoter Types
    ========================= */
    const promoterTypes = [
      {
        Id: genId(),
        name: "Government",
        label: "Government Agency",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Private",
        label: "Private Developer",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "NGO",
        label: "Non-Government Organization",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Public",
        label: "Public Sector",
        createdAt: now,
        updatedAt: now,
      },
    ];

    /* =========================
       Tender Types
    ========================= */
    const tenderTypes = [
      {
        Id: genId(),
        name: "Open",
        label: "Open Tender",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Limited",
        label: "Limited Tender",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "PWD",
        label: "PWD Tender",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "e-Tender",
        label: "Electronic Tender",
        createdAt: now,
        updatedAt: now,
      },
    ];

    /* =========================
       Tender Statuses
    ========================= */
    const tenderStatuses = [
      {
        Id: genId(),
        name: "Draft",
        label: "Draft",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Published",
        label: "Published",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Closed",
        label: "Tender Closed",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Awarded",
        label: "Awarded",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: genId(),
        name: "Cancelled",
        label: "Cancelled",
        createdAt: now,
        updatedAt: now,
      },
    ];

    /* =========================
       Project Templates per user
    ========================= */
    const projectTemplates = [
      {
        name: "Road Development",
        state: "DL",
        sector: "IR",
        status: "Assigned",
        geo: true,
      },
      {
        name: "Water Supply",
        state: "UP",
        sector: "PW",
        status: "Completed",
        geo: false,
      },
      {
        name: "School Renovation",
        state: "MH",
        sector: "ED",
        status: "In Progress",
        geo: true,
      },
    ];

    /* =========================
       Create Projects and Assign to Users
    ========================= */
    const projects = [];
    const userProjects = [];
    const milestones = [];

    users.forEach((user) => {
      projectTemplates.forEach((template) => {
        const projectId = genId();
        const completed =
          template.status === "Completed" ? true : false;

        // Project object
        const project = {
          Id: projectId,
          projectUniqueId: projectUID(template.state, template.sector),
          districtId: "D01",
          sectorId: template.sector,
          projectTypeId: template.sector,
          unitCount: 5,
          projectName: template.name,
          address: `${template.state} Address`,
          lat: template.geo ? 28.6139 : null,
          lng: template.geo ? 77.209 : null,
          status: template.status,
          createdBy: user.Id,
          updatedBy: user.Id,
          createdAt: now,
          updatedAt: now,
          _completed: completed, // internal flag for milestone logic
        };
        projects.push(project);

        // User project mapping
        userProjects.push({
          Id: genId(),
          userId: user.Id,
          projectId: projectId,
          status: project.status,
          createdAt: now,
          updatedAt: now,
        });

        // Two milestones per project
        milestones.push(
          {
            Id: genId(),
            projectId,
            milestoneName: "Milestone 1",
            milestoneDescription: "Initial Phase",
            milestoneDate: now,
            status: "Completed",
            createdBy: user.Id,
            updatedBy: user.Id,
            createdAt: now,
            updatedAt: now,
          },
          {
            Id: genId(),
            projectId,
            milestoneName: "Milestone 2",
            milestoneDescription: "Final Phase",
            milestoneDate: now,
            status: completed ? "Completed" : "In Progress",
            createdBy: user.Id,
            updatedBy: user.Id,
            createdAt: now,
            updatedAt: now,
          }
        );
      });
    });

    /* =========================
       Bulk Insert
    ========================= */
    await queryInterface.bulkInsert("projectSchemes", projectSchemes);
    await queryInterface.bulkInsert("projectTypes", projectTypes);
    await queryInterface.bulkInsert("promoterTypes", promoterTypes);
    await queryInterface.bulkInsert("tenderTypes", tenderTypes);
    await queryInterface.bulkInsert("tenderStatuses", tenderStatuses);
    await queryInterface.bulkInsert("projects", projects.map(({ _completed, ...p }) => p));
    await queryInterface.bulkInsert("userProjects", userProjects);
    await queryInterface.bulkInsert("projectMilestones", milestones);
  },

  async down(queryInterface) {
    await queryInterface.bulkDelete("projectMilestones", null, {});
    await queryInterface.bulkDelete("userProjects", null, {});
    await queryInterface.bulkDelete("projects", null, {});
    await queryInterface.bulkDelete("users", null, {});
    await queryInterface.bulkDelete("projectSchemes", null, {});
    await queryInterface.bulkDelete("projectTypes", null, {});
    await queryInterface.bulkDelete("promoterTypes", null, {});
    await queryInterface.bulkDelete("tenderTypes", null, {});
    await queryInterface.bulkDelete("tenderStatuses", null, {});
  },
};
