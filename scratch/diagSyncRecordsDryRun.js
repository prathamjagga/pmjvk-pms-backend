const db = require("../models");
const svc = require("../services/nigraniGeotagSyncService");

async function main() {
  try {
    const unit = await db.projectUnitDetails.findOne({
      attributes: ["Id", "unitId", "projectId", "lat", "lng"],
      raw: true,
    });
    const project = await db.projects.findOne({
      where: { Id: unit.projectId },
      attributes: ["Id", "projectUniqueId"],
      raw: true,
    });

    console.log("Using existing unit:", unit, "project:", project);

    const fakeRecord = {
      [svc.PROJECT_ID_FIELD]: project.projectUniqueId,
      [svc.UNIT_ID_FIELD]: unit.unitId || "",
      [svc.LAT_FIELD]: "12.345678",
      [svc.LNG_FIELD]: "77.987654",
      CurrentStatus: "Completed",
      // Deliberately include attachment-shaped data to prove it's ignored now.
      lstCDS_PPL: [
        {
          Remarks: "test",
          MobileNo: "9999999999",
          EmployeeName: "Test Officer",
          lstImageFiles: [
            { VtlSnapimage: "http://example.com/fake.jpg", Latitude: "12.34", Longitude: "77.98" },
          ],
        },
      ],
    };

    const stats = await svc.syncRecords([fakeRecord], { dryRun: true });
    console.log("dryRun stats:", stats);
  } catch (err) {
    console.error("Error:", err);
  } finally {
    await db.sequelize.close();
  }
}

main();
