require("dotenv").config();
const db = require("../models");

(async () => {
  const user = await db.users.findByPk("fiwnplo28evuqzn", {
    attributes: ["Id", "username", "stateId", "districtId", "roleId", "isActive"],
    include: [{ model: db.roles, as: "role", attributes: ["name"] }],
    raw: true,
    nest: true,
  });

  const p = await db.projects.findOne({
    where: { projectUniqueId: "WBDW20132881" },
    attributes: [
      "Id",
      "projectUniqueId",
      "projectName",
      "stateId",
      "districtId",
      "typeString",
      "legacyId",
      "isDeleted",
      "hasActivePostSnaUc",
      "hasActiveUcReconciliation",
      "hasActiveTenderReconciliation",
      "hasActiveQprDrops",
      "hasActiveSparshBills",
    ],
    include: [
      {
        model: db.projectFinancialDetails,
        as: "financialDetails",
        attributes: [
          "centralSupport",
          "totalCentralUcReceived",
          "total_billed_amount",
          "held_amount",
        ],
      },
    ],
    raw: true,
    nest: true,
  });

  const projectState = p?.stateId
    ? await db.states.findByPk(p.stateId, { attributes: ["Id", "name"], raw: true })
    : null;
  const userState = user?.stateId
    ? await db.states.findByPk(user.stateId, { attributes: ["Id", "name"], raw: true })
    : null;

  const [elig] = await db.sequelize.query(
    `
    SELECT
      CAST(COALESCE(fd."centralSupport", 0) AS NUMERIC) AS central_support,
      CAST(COALESCE(cert.cert_uc, 0) AS NUMERIC) AS cert_uc,
      CAST(COALESCE(pfms.pfms_uc, 0) AS NUMERIC) AS pfms_uc,
      CAST(COALESCE(fd."centralSupport", 0) AS NUMERIC)
        - CAST(COALESCE(cert.cert_uc, 0) AS NUMERIC)
        - CAST(COALESCE(pfms.pfms_uc, 0) AS NUMERIC) AS remaining_uc,
      (CAST(COALESCE(fd."centralSupport", 0) AS NUMERIC)
        > CAST(COALESCE(cert.cert_uc, 0) AS NUMERIC)
          + CAST(COALESCE(pfms.pfms_uc, 0) AS NUMERIC)) AS post_sna_eligible
    FROM "projects" p
    INNER JOIN "projectFinancialDetails" fd ON fd."projectId" = p."Id"
    LEFT JOIN (
      SELECT cert.pmjvk_uc_legacy_id AS legacy_id,
             COALESCE(SUM(CAST(cert.total_uc_received AS NUMERIC)), 0) AS cert_uc
      FROM msdp_uc_certificate cert
      WHERE cert.is_deleted = 0
      GROUP BY cert.pmjvk_uc_legacy_id
    ) cert ON cert.legacy_id = p."legacyId"
    LEFT JOIN (
      SELECT combined.project_unique_id, SUM(CAST(combined.pfms_uc AS NUMERIC)) AS pfms_uc
      FROM (
        SELECT pf."projectId" AS project_unique_id,
               COALESCE(SUM(CAST(pf."centerShareBill" AS NUMERIC)), 0) / 100000 AS pfms_uc
        FROM pmjvkfms."fmsSparshBill" pf
        WHERE pf.status = 3
        GROUP BY pf."projectId"
        UNION ALL
        SELECT p2."projectUniqueId" AS project_unique_id,
               COALESCE(SUM(CAST(pfd.center_share_bill AS NUMERIC)), 0) / 100000 AS pfms_uc
        FROM "pfmsData" pfd
        JOIN "projects" p2 ON p2."Id" = pfd."projectId"
        WHERE pfd.status IN (3,10) AND pfd.old_approved_status IS DISTINCT FROM 3
          AND NOT EXISTS (
            SELECT 1 FROM pmjvkfms."fmsSparshBill" pf2 WHERE pf2."projectId" = p2."projectUniqueId"
          )
        GROUP BY p2."projectUniqueId"
      ) combined
      GROUP BY combined.project_unique_id
    ) pfms ON pfms.project_unique_id = p."projectUniqueId"
    WHERE p."projectUniqueId" = 'WBDW20132881'
    `,
    { type: db.Sequelize.QueryTypes.SELECT }
  );

  const searchHits = await db.projects.count({
    where: {
      [db.Sequelize.Op.or]: [
        { projectName: { [db.Sequelize.Op.iLike]: "%WBDW201328%" } },
        { projectUniqueId: { [db.Sequelize.Op.iLike]: "%WBDW201328%" } },
      ],
    },
  });

  console.log(
    JSON.stringify(
      {
        user: {
          id: user?.Id,
          role: user?.role?.name,
          stateId: user?.stateId,
          userState: userState?.name,
          districtId: user?.districtId,
          isActive: user?.isActive,
        },
        project: {
          id: p?.Id,
          uniqueId: p?.projectUniqueId,
          stateId: p?.stateId,
          state: projectState?.name,
          typeString: p?.typeString,
          isDeleted: p?.isDeleted,
          flags: {
            hasActivePostSnaUc: p?.hasActivePostSnaUc,
            hasActiveUcReconciliation: p?.hasActiveUcReconciliation,
            hasActiveTenderReconciliation: p?.hasActiveTenderReconciliation,
            hasActiveQprDrops: p?.hasActiveQprDrops,
            hasActiveSparshBills: p?.hasActiveSparshBills,
          },
          financial: p?.financialDetails,
        },
        eligibility: elig,
        searchHits,
      },
      null,
      2
    )
  );
  await db.sequelize.close();
})().catch(async (e) => {
  console.error(e);
  try {
    await db.sequelize.close();
  } catch {}
  process.exit(1);
});
