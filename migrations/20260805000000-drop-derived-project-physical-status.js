"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      // Drop the materialized view that depends on derivedProjectPhysicalStatus
      await queryInterface.sequelize.query(
        `DROP MATERIALIZED VIEW IF EXISTS "pmjvk_features" CASCADE;`,
        { transaction }
      );

      const tableDefinition = await queryInterface.describeTable("projects");
      if (tableDefinition.derivedProjectPhysicalStatus) {
        await queryInterface.removeColumn("projects", "derivedProjectPhysicalStatus", { transaction });
      }

      // Recreate materialized view with is_completed computed purely from unit counts
      await queryInterface.sequelize.query(`
        CREATE MATERIALIZED VIEW IF NOT EXISTS "pmjvk_features" AS
        WITH unit_agg AS (
          SELECT pud."projectId",
            min(
              CASE
                WHEN pud."ecMeetingDate" >= '2000-01-01'::date AND pud."ecMeetingDate" <= CURRENT_DATE THEN pud."ecMeetingDate"
                ELSE NULL::date
              END) AS earliest_unit_ec_date,
            min(
              CASE
                WHEN pud."centralRelDate1" >= '2000-01-01'::date AND pud."centralRelDate1" <= CURRENT_DATE THEN pud."centralRelDate1"
                ELSE NULL::date
              END) AS earliest_release_date,
            max(GREATEST(
              CASE
                WHEN pud."centralRelDate1" >= '2000-01-01'::date AND pud."centralRelDate1" <= CURRENT_DATE THEN pud."centralRelDate1"
                ELSE NULL::date
              END,
              CASE
                WHEN pud."centralRelDate2" >= '2000-01-01'::date AND pud."centralRelDate2" <= CURRENT_DATE THEN pud."centralRelDate2"
                ELSE NULL::date
              END,
              CASE
                WHEN pud."centralRelDate3" >= '2000-01-01'::date AND pud."centralRelDate3" <= CURRENT_DATE THEN pud."centralRelDate3"
                ELSE NULL::date
              END)) AS last_release_date,
            sum(COALESCE(pud."expCentralShare1", 0::numeric) + COALESCE(pud."expCentralShare2", 0::numeric) + COALESCE(pud."expCentralShare3", 0::numeric)) AS unit_total_expenditure,
            sum(COALESCE(pud."centralShare", 0::numeric)) AS unit_central_share,
            sum(COALESCE(pud."noOfUnitsCompleted", 0)) AS unit_completed,
            sum(COALESCE(pud."noOfUnitsWorkInProgress", 0)) AS unit_wip,
            sum(COALESCE(pud."noOfUnitsNotStarted", 0)) AS unit_not_started,
            count(*) AS unit_count
          FROM "projectUnitDetails" pud
          WHERE pud."isDeleted" = 0 OR pud."isDeleted" IS NULL
          GROUP BY pud."projectId"
        ), date_resolved AS (
          SELECT p_1."Id" AS project_id,
            COALESCE(
              CASE
                WHEN p_1.ec_meeting_date >= '2000-01-01'::date AND p_1.ec_meeting_date <= CURRENT_DATE THEN p_1.ec_meeting_date
                ELSE NULL::date
              END, ua_1.earliest_release_date, make_date(fy."startYear", 4, 1), p_1."createdAt"::date) AS effective_start_date,
            CASE
              WHEN COALESCE(p_1."unitsCompleted"::numeric, ua_1.unit_completed::numeric, 0::numeric) >= GREATEST(COALESCE(p_1."nUnits", 0::numeric) - GREATEST(COALESCE(p_1."unitDropped", 0))::numeric, 0::numeric) AND COALESCE(p_1."nUnits", 0::numeric) > 0::numeric THEN LEAST(p_1."updatedAt"::date, CURRENT_DATE)
              ELSE CURRENT_DATE
            END AS effective_end_date,
            CASE
              WHEN p_1.ec_meeting_date >= '2000-01-01'::date AND p_1.ec_meeting_date <= CURRENT_DATE THEN 'ec_meeting_date'::text
              WHEN ua_1.earliest_release_date IS NOT NULL THEN 'first_release_date'::text
              WHEN fy."startYear" IS NOT NULL THEN 'financial_year'::text
              ELSE 'created_at'::text
            END AS date_source,
            ua_1.last_release_date
          FROM projects p_1
          LEFT JOIN "financialYears" fy ON fy."Id"::text = p_1."yearApproval"::text
          LEFT JOIN unit_agg ua_1 ON ua_1."projectId"::text = p_1."Id"::text
          WHERE p_1."isDeleted" = 0
        ), financials_resolved AS (
          SELECT p_1."Id" AS project_id,
            CASE
              WHEN COALESCE(f."centralSupport", 0::double precision) > 0::double precision THEN f."centralSupport"
              ELSE COALESCE(ua_1.unit_central_share, 0::numeric)::double precision
            END AS central_share,
            CASE
              WHEN COALESCE(f.total_central_expenditure, 0::double precision) > 0::double precision THEN f.total_central_expenditure
              WHEN COALESCE(f.total_central_release, 0::double precision) > 0::double precision THEN f.total_central_release
              ELSE COALESCE(ua_1.unit_total_expenditure, 0::numeric)::double precision
            END AS total_expenditure,
            CASE
              WHEN COALESCE(f.total_central_expenditure, 0::double precision) > 0::double precision THEN 'central_expenditure'::text
              WHEN COALESCE(f.total_central_release, 0::double precision) > 0::double precision THEN 'central_release'::text
              ELSE 'unit_installments'::text
            END AS expenditure_source
          FROM projects p_1
          LEFT JOIN "projectFinancialDetails" f ON f."projectId"::text = p_1."Id"::text
          LEFT JOIN unit_agg ua_1 ON ua_1."projectId"::text = p_1."Id"::text
          WHERE p_1."isDeleted" = 0
        )
        SELECT p."Id" AS project_id,
          dr.effective_start_date,
          dr.effective_end_date,
          dr.date_source,
          dr.last_release_date,
          fr.expenditure_source,
          COALESCE(p."unitsCompleted"::numeric, ua.unit_completed::numeric, 0::numeric) >= GREATEST(COALESCE(p."nUnits", 0::numeric) - GREATEST(COALESCE(p."unitDropped", 0), COALESCE(p."droppedUnitsNumber", 0))::numeric, 0::numeric) AND COALESCE(p."nUnits", 0::numeric) > 0::numeric AS is_completed,
          GREATEST(EXTRACT(epoch FROM age(dr.effective_end_date::timestamp with time zone, dr.effective_start_date::timestamp with time zone)) / 2592000.0, 1.0)::numeric(10,2) AS project_age_months,
          CASE
            WHEN fr.central_share > 0::double precision THEN LEAST(fr.total_expenditure::numeric / NULLIF(fr.central_share, 0::double precision)::numeric, 1.0)
            ELSE 0.0
          END::numeric(8,6) AS fund_utilization,
          GREATEST(fr.central_share - fr.total_expenditure, 0::double precision)::numeric(18,2) AS remaining_fund,
          CASE
            WHEN COALESCE(p."nUnits", 0::numeric) > 0::numeric AND p."unitsCompleted" IS NOT NULL THEN LEAST(p."unitsCompleted"::numeric / NULLIF(GREATEST(COALESCE(p."nUnits", 0::numeric) - GREATEST(COALESCE(p."unitDropped", 0))::numeric, 1::numeric), 0::numeric), 1.0)
            WHEN (COALESCE(ua.unit_completed, 0::bigint) + COALESCE(ua.unit_wip, 0::bigint) + COALESCE(ua.unit_not_started, 0::bigint)) > 0 THEN LEAST(COALESCE(ua.unit_completed, 0::bigint)::numeric / NULLIF(COALESCE(ua.unit_completed, 0::bigint) + COALESCE(ua.unit_wip, 0::bigint) + COALESCE(ua.unit_not_started, 0::bigint), 0)::numeric, 1.0)
            ELSE 0.0
          END::numeric(8,6) AS completion_ratio,
          GREATEST(fr.total_expenditure / NULLIF(GREATEST(EXTRACT(epoch FROM age(dr.effective_end_date::timestamp with time zone, dr.effective_start_date::timestamp with time zone)) / 2592000.0, 1.0), 0::numeric)::double precision, 1.0::double precision)::numeric(18,2) AS monthly_avg_expenditure,
          COALESCE(ua.unit_count, 0::bigint)::integer AS unit_count
        FROM projects p
        LEFT JOIN unit_agg ua ON ua."projectId"::text = p."Id"::text
        LEFT JOIN date_resolved dr ON dr.project_id::text = p."Id"::text
        LEFT JOIN financials_resolved fr ON fr.project_id::text = p."Id"::text
        WHERE p."isDeleted" = 0 AND fr.central_share > 0::double precision AND dr.effective_start_date IS NOT NULL
        WITH DATA;
      `, { transaction });

      await queryInterface.sequelize.query(
        `CREATE UNIQUE INDEX IF NOT EXISTS "idx_pmjvk_features_project_id" ON "pmjvk_features" USING btree (project_id);`,
        { transaction }
      );
      await queryInterface.sequelize.query(
        `CREATE INDEX IF NOT EXISTS "idx_pmjvk_features_completion" ON "pmjvk_features" USING btree (completion_ratio);`,
        { transaction }
      );
      await queryInterface.sequelize.query(
        `CREATE INDEX IF NOT EXISTS "idx_pmjvk_features_date_source" ON "pmjvk_features" USING btree (date_source);`,
        { transaction }
      );
      await queryInterface.sequelize.query(
        `CREATE INDEX IF NOT EXISTS "idx_pmjvk_features_exp_source" ON "pmjvk_features" USING btree (expenditure_source);`,
        { transaction }
      );
      await queryInterface.sequelize.query(
        `CREATE INDEX IF NOT EXISTS "idx_pmjvk_features_fund_util" ON "pmjvk_features" USING btree (fund_utilization);`,
        { transaction }
      );
      await queryInterface.sequelize.query(
        `CREATE INDEX IF NOT EXISTS "idx_pmjvk_features_is_completed" ON "pmjvk_features" USING btree (is_completed);`,
        { transaction }
      );

      await transaction.commit();
    } catch (err) {
      await transaction.rollback();
      throw err;
    }
  },

  async down(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.sequelize.query(
        `DROP MATERIALIZED VIEW IF EXISTS "pmjvk_features" CASCADE;`,
        { transaction }
      );

      const tableDefinition = await queryInterface.describeTable("projects");
      if (!tableDefinition.derivedProjectPhysicalStatus) {
        await queryInterface.addColumn("projects", "derivedProjectPhysicalStatus", {
          type: Sequelize.STRING(25),
          allowNull: true,
        }, { transaction });
      }

      // Restore view with the old derivedProjectPhysicalStatus-based is_completed
      await queryInterface.sequelize.query(`
        CREATE MATERIALIZED VIEW IF NOT EXISTS "pmjvk_features" AS
        WITH unit_agg AS (
          SELECT pud."projectId",
            min(CASE WHEN pud."ecMeetingDate" >= '2000-01-01'::date AND pud."ecMeetingDate" <= CURRENT_DATE THEN pud."ecMeetingDate" ELSE NULL::date END) AS earliest_unit_ec_date,
            min(CASE WHEN pud."centralRelDate1" >= '2000-01-01'::date AND pud."centralRelDate1" <= CURRENT_DATE THEN pud."centralRelDate1" ELSE NULL::date END) AS earliest_release_date,
            max(GREATEST(
              CASE WHEN pud."centralRelDate1" >= '2000-01-01'::date AND pud."centralRelDate1" <= CURRENT_DATE THEN pud."centralRelDate1" ELSE NULL::date END,
              CASE WHEN pud."centralRelDate2" >= '2000-01-01'::date AND pud."centralRelDate2" <= CURRENT_DATE THEN pud."centralRelDate2" ELSE NULL::date END,
              CASE WHEN pud."centralRelDate3" >= '2000-01-01'::date AND pud."centralRelDate3" <= CURRENT_DATE THEN pud."centralRelDate3" ELSE NULL::date END)) AS last_release_date,
            sum(COALESCE(pud."expCentralShare1", 0::numeric) + COALESCE(pud."expCentralShare2", 0::numeric) + COALESCE(pud."expCentralShare3", 0::numeric)) AS unit_total_expenditure,
            sum(COALESCE(pud."centralShare", 0::numeric)) AS unit_central_share,
            sum(COALESCE(pud."noOfUnitsCompleted", 0)) AS unit_completed,
            sum(COALESCE(pud."noOfUnitsWorkInProgress", 0)) AS unit_wip,
            sum(COALESCE(pud."noOfUnitsNotStarted", 0)) AS unit_not_started,
            count(*) AS unit_count
          FROM "projectUnitDetails" pud
          WHERE pud."isDeleted" = 0 OR pud."isDeleted" IS NULL
          GROUP BY pud."projectId"
        ), date_resolved AS (
          SELECT p_1."Id" AS project_id,
            COALESCE(CASE WHEN p_1.ec_meeting_date >= '2000-01-01'::date AND p_1.ec_meeting_date <= CURRENT_DATE THEN p_1.ec_meeting_date ELSE NULL::date END, ua_1.earliest_release_date, make_date(fy."startYear", 4, 1), p_1."createdAt"::date) AS effective_start_date,
            CASE WHEN COALESCE(p_1."unitsCompleted"::numeric, ua_1.unit_completed::numeric, 0::numeric) >= GREATEST(COALESCE(p_1."nUnits", 0::numeric) - GREATEST(COALESCE(p_1."unitDropped", 0))::numeric, 0::numeric) AND COALESCE(p_1."nUnits", 0::numeric) > 0::numeric THEN LEAST(p_1."updatedAt"::date, CURRENT_DATE) ELSE CURRENT_DATE END AS effective_end_date,
            CASE WHEN p_1.ec_meeting_date >= '2000-01-01'::date AND p_1.ec_meeting_date <= CURRENT_DATE THEN 'ec_meeting_date'::text WHEN ua_1.earliest_release_date IS NOT NULL THEN 'first_release_date'::text WHEN fy."startYear" IS NOT NULL THEN 'financial_year'::text ELSE 'created_at'::text END AS date_source,
            ua_1.last_release_date
          FROM projects p_1
          LEFT JOIN "financialYears" fy ON fy."Id"::text = p_1."yearApproval"::text
          LEFT JOIN unit_agg ua_1 ON ua_1."projectId"::text = p_1."Id"::text
          WHERE p_1."isDeleted" = 0
        ), financials_resolved AS (
          SELECT p_1."Id" AS project_id,
            CASE WHEN COALESCE(f."centralSupport", 0::double precision) > 0::double precision THEN f."centralSupport" ELSE COALESCE(ua_1.unit_central_share, 0::numeric)::double precision END AS central_share,
            CASE WHEN COALESCE(f.total_central_expenditure, 0::double precision) > 0::double precision THEN f.total_central_expenditure WHEN COALESCE(f.total_central_release, 0::double precision) > 0::double precision THEN f.total_central_release ELSE COALESCE(ua_1.unit_total_expenditure, 0::numeric)::double precision END AS total_expenditure,
            CASE WHEN COALESCE(f.total_central_expenditure, 0::double precision) > 0::double precision THEN 'central_expenditure'::text WHEN COALESCE(f.total_central_release, 0::double precision) > 0::double precision THEN 'central_release'::text ELSE 'unit_installments'::text END AS expenditure_source
          FROM projects p_1
          LEFT JOIN "projectFinancialDetails" f ON f."projectId"::text = p_1."Id"::text
          LEFT JOIN unit_agg ua_1 ON ua_1."projectId"::text = p_1."Id"::text
          WHERE p_1."isDeleted" = 0
        )
        SELECT p."Id" AS project_id,
          dr.effective_start_date, dr.effective_end_date, dr.date_source, dr.last_release_date, fr.expenditure_source,
          CASE
            WHEN p."derivedProjectPhysicalStatus" IS NOT NULL THEN p."derivedProjectPhysicalStatus"::text = 'Completed'::text
            ELSE COALESCE(p."unitsCompleted"::numeric, ua.unit_completed::numeric, 0::numeric) >= GREATEST(COALESCE(p."nUnits", 0::numeric) - GREATEST(COALESCE(p."unitDropped", 0), COALESCE(p."droppedUnitsNumber", 0))::numeric, 0::numeric) AND COALESCE(p."nUnits", 0::numeric) > 0::numeric
          END AS is_completed,
          GREATEST(EXTRACT(epoch FROM age(dr.effective_end_date::timestamp with time zone, dr.effective_start_date::timestamp with time zone)) / 2592000.0, 1.0)::numeric(10,2) AS project_age_months,
          CASE WHEN fr.central_share > 0::double precision THEN LEAST(fr.total_expenditure::numeric / NULLIF(fr.central_share, 0::double precision)::numeric, 1.0) ELSE 0.0 END::numeric(8,6) AS fund_utilization,
          GREATEST(fr.central_share - fr.total_expenditure, 0::double precision)::numeric(18,2) AS remaining_fund,
          CASE WHEN COALESCE(p."nUnits", 0::numeric) > 0::numeric AND p."unitsCompleted" IS NOT NULL THEN LEAST(p."unitsCompleted"::numeric / NULLIF(GREATEST(COALESCE(p."nUnits", 0::numeric) - GREATEST(COALESCE(p."unitDropped", 0))::numeric, 1::numeric), 0::numeric), 1.0) WHEN (COALESCE(ua.unit_completed, 0::bigint) + COALESCE(ua.unit_wip, 0::bigint) + COALESCE(ua.unit_not_started, 0::bigint)) > 0 THEN LEAST(COALESCE(ua.unit_completed, 0::bigint)::numeric / NULLIF(COALESCE(ua.unit_completed, 0::bigint) + COALESCE(ua.unit_wip, 0::bigint) + COALESCE(ua.unit_not_started, 0::bigint), 0)::numeric, 1.0) ELSE 0.0 END::numeric(8,6) AS completion_ratio,
          GREATEST(fr.total_expenditure / NULLIF(GREATEST(EXTRACT(epoch FROM age(dr.effective_end_date::timestamp with time zone, dr.effective_start_date::timestamp with time zone)) / 2592000.0, 1.0), 0::numeric)::double precision, 1.0::double precision)::numeric(18,2) AS monthly_avg_expenditure,
          COALESCE(ua.unit_count, 0::bigint)::integer AS unit_count
        FROM projects p
        LEFT JOIN unit_agg ua ON ua."projectId"::text = p."Id"::text
        LEFT JOIN date_resolved dr ON dr.project_id::text = p."Id"::text
        LEFT JOIN financials_resolved fr ON fr.project_id::text = p."Id"::text
        WHERE p."isDeleted" = 0 AND fr.central_share > 0::double precision AND dr.effective_start_date IS NOT NULL
        WITH DATA;
      `, { transaction });

      await queryInterface.sequelize.query(`CREATE UNIQUE INDEX IF NOT EXISTS "idx_pmjvk_features_project_id" ON "pmjvk_features" USING btree (project_id);`, { transaction });
      await queryInterface.sequelize.query(`CREATE INDEX IF NOT EXISTS "idx_pmjvk_features_completion" ON "pmjvk_features" USING btree (completion_ratio);`, { transaction });
      await queryInterface.sequelize.query(`CREATE INDEX IF NOT EXISTS "idx_pmjvk_features_date_source" ON "pmjvk_features" USING btree (date_source);`, { transaction });
      await queryInterface.sequelize.query(`CREATE INDEX IF NOT EXISTS "idx_pmjvk_features_exp_source" ON "pmjvk_features" USING btree (expenditure_source);`, { transaction });
      await queryInterface.sequelize.query(`CREATE INDEX IF NOT EXISTS "idx_pmjvk_features_fund_util" ON "pmjvk_features" USING btree (fund_utilization);`, { transaction });
      await queryInterface.sequelize.query(`CREATE INDEX IF NOT EXISTS "idx_pmjvk_features_is_completed" ON "pmjvk_features" USING btree (is_completed);`, { transaction });

      await transaction.commit();
    } catch (err) {
      await transaction.rollback();
      throw err;
    }
  },
};
