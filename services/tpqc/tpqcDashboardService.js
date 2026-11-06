"use strict";

const db = require("../../models");
const { Op, QueryTypes, col, fn } = require("sequelize");

const RECENT_ACTIVITY_LIMIT = 8;
const DASHBOARD_PAGE_SIZE = 20;

const parsePage = (page) => {
    if (page === undefined || page === null || page === "") {
        return null;
    }

    const parsedPage = Number(page);
    if (!Number.isSafeInteger(parsedPage) || parsedPage < 1) {
        const error = new Error("page must be a positive integer");
        error.statusCode = 400;
        throw error;
    }

    return parsedPage;
};

const paginate = (items, page) => {
    const totalItems = items.length;
    const totalPages = Math.ceil(totalItems / DASHBOARD_PAGE_SIZE);

    if (page === null) {
        return {
            items,
            pagination: {
                page: null,
                pageSize: null,
                totalItems,
                totalPages: totalItems > 0 ? 1 : 0,
                hasNextPage: false,
                hasPreviousPage: false,
            },
        };
    }

    const startIndex = (page - 1) * DASHBOARD_PAGE_SIZE;

    return {
        items: items.slice(startIndex, startIndex + DASHBOARD_PAGE_SIZE),
        pagination: {
            page,
            pageSize: DASHBOARD_PAGE_SIZE,
            totalItems,
            totalPages,
            hasNextPage: page < totalPages,
            hasPreviousPage: page > 1 && totalPages > 0,
        },
    };
};

const getStatusBucket = (status) => {
    const normalizedStatus = String(status || "").toUpperCase();

    if (normalizedStatus === "PUBLISHED") {
        return "published";
    }
    if (normalizedStatus === "DRAFT") {
        return "draft";
    }
    if (["INACTIVE", "DEACTIVATED"].includes(normalizedStatus)) {
        return "deactivated";
    }
    return "other";
};

const createQuestionnaireCounts = () => ({
    total: 0,
    published: 0,
    draft: 0,
    deactivated: 0,
    other: 0,
});

const getQuestionnaireMetrics = async ({
    sectorId,
    projectTypeId,
    archetypeId,
}) => {
    const questionnaireWhere = {};
    if (sectorId) {
        questionnaireWhere.sectorId = sectorId;
    }
    if (projectTypeId) {
        questionnaireWhere.projectTypeId = projectTypeId;
    }
    if (archetypeId) {
        questionnaireWhere.archetypeId = archetypeId;
    }

    const rows = await db.tpqcQuestionnaires.findAll({
        attributes: [
            "sectorId",
            "projectTypeId",
            "archetypeId",
            "status",
            [fn("COUNT", col("Id")), "count"],
        ],
        where: questionnaireWhere,
        group: ["sectorId", "projectTypeId", "archetypeId", "status"],
        raw: true,
    });

    const [sectors, projectTypes, archetypes] = await Promise.all([
        db.sectors.findAll({
            attributes: ["Id", "name", "label"],
            raw: true,
        }),
        db.projectTypes.findAll({
            where: sectorId ? { sectorId } : {},
            attributes: ["Id", "name", "label"],
            raw: true,
        }),
        db.projectSubTypes.findAll({
            where: projectTypeId
                ? { projectTypeId }
                : sectorId
                    ? {
                        projectTypeId: {
                            [Op.in]: (
                                await db.projectTypes.findAll({
                                    where: { sectorId },
                                    attributes: ["Id"],
                                    raw: true,
                                })
                            ).map((projectType) => projectType.Id),
                        },
                    }
                    : {},
            attributes: ["Id", "name", "label"],
            raw: true,
        }),
    ]);

    const labelById = (items) =>
        new Map(
            items.map((item) => [
                String(item.Id),
                item.label || item.name || "Unspecified",
            ])
        );

    const labelMaps = {
        sector: labelById(sectors),
        projectType: labelById(projectTypes),
        archetype: labelById(archetypes),
    };
    const questionnaireCounts = createQuestionnaireCounts();
    const breakdown = {
        sector: new Map(),
        archetype: new Map(),
        projectType: new Map(),
    };

    for (const row of rows) {
        const count = Number(row.count);
        const bucket = getStatusBucket(row.status);
        questionnaireCounts.total += count;
        questionnaireCounts[bucket] += count;

        for (const [dimension, id] of [
            ["sector", row.sectorId],
            ["archetype", row.archetypeId],
            ["projectType", row.projectTypeId],
        ]) {
            const label = id
                ? labelMaps[dimension].get(String(id)) || "Unspecified"
                : "Unspecified";
            const key = id ? String(id) : `label:${label}`;

            if (!breakdown[dimension].has(key)) {
                breakdown[dimension].set(key, {
                    id: id || null,
                    label,
                    ...createQuestionnaireCounts(),
                });
            }

            const group = breakdown[dimension].get(key);
            group.total += count;
            group[bucket] += count;
        }
    }

    const sortedBreakdown = Object.fromEntries(
        Object.entries(breakdown).map(([dimension, groups]) => [
            dimension,
            [...groups.values()].sort((left, right) =>
                left.label.localeCompare(right.label)
            ),
        ])
    );

    return {
        counts: questionnaireCounts,
        sectors,
        projectTypes,
        archetypes,
        breakdown: {
            sector: sortedBreakdown.sector,
            archetype: sortedBreakdown.archetype,
            projectType: sortedBreakdown.projectType,
        },
    };
};

const getAssignmentGroups = ({ sectorId, projectTypeId, archetypeId }) => {
    const query = `
        WITH assignment_candidates AS (
            SELECT
                allocation."Id" AS allocation_id,
                allocation."userId" AS user_id,
                allocation."projectId" AS project_id,
                NULL::text AS unit_id,
                allocation."role" AS role,
                0 AS source_priority
            FROM "tpqc_project_allocations" AS allocation
            WHERE allocation."isActive" = TRUE
                AND allocation."status" = 'ASSIGNED'

            UNION ALL

            SELECT
                assignment."Id" AS allocation_id,
                assignment."userId" AS user_id,
                COALESCE(unit."projectId", assignment."projectId") AS project_id,
                unit."Id" AS unit_id,
                COALESCE(user_role."label", user_role."name") AS role,
                1 AS source_priority
            FROM "userProjects" AS assignment
            LEFT JOIN "projectUnitDetails" AS unit
                ON unit."Id" = assignment."projectId"
            LEFT JOIN "users" AS assigned_user
                ON assigned_user."Id" = assignment."userId"
            LEFT JOIN "roles" AS user_role
                ON user_role."Id" = assigned_user."roleId"
            WHERE assignment."isActive" = TRUE
        ),
        deduplicated_assignments AS (
            SELECT DISTINCT ON (
                candidate.user_id,
                COALESCE(candidate.unit_id, candidate.project_id)
            )
                candidate.allocation_id,
                candidate.user_id,
                candidate.project_id,
                candidate.unit_id,
                candidate.role
            FROM assignment_candidates AS candidate
            INNER JOIN "projects" AS project
                ON project."Id" = candidate.project_id
            WHERE (:sectorId IS NULL OR project."sectorId" = :sectorId)
                AND (:projectTypeId IS NULL OR project."projectTypeId" = :projectTypeId)
                AND (:archetypeId IS NULL OR project."projectSubTypeId" = :archetypeId)
            ORDER BY
                candidate.user_id,
                COALESCE(candidate.unit_id, candidate.project_id),
                candidate.source_priority
        ),
        assignment_status AS (
            SELECT
                assignment.allocation_id,
                COALESCE(NULLIF(TRIM(assignment.role), ''), 'Unspecified') AS role,
                assignment.user_id,
                assignment.project_id,
                assignment.unit_id,
                district."Id" AS district_id,
                district."name" AS district_name,
                COALESCE(
                    NULLIF(TRIM(assignee."name"), ''),
                    NULLIF(TRIM(CONCAT_WS(' ', assignee."firstName", assignee."lastName")), ''),
                    assignee."username"
                ) AS assignee_name,
                CASE
                    WHEN COUNT(assessment."Id") = 0 THEN 'PENDING'
                    WHEN BOOL_AND(UPPER(COALESCE(assessment."status", '')) = 'SUBMITTED')
                        THEN 'SUBMITTED'
                    ELSE 'IN_PROGRESS'
                END AS progress_status
            FROM deduplicated_assignments AS assignment
            INNER JOIN "projects" AS project
                ON project."Id" = assignment.project_id
            LEFT JOIN "projectUnitDetails" AS unit
                ON unit."Id" = assignment.unit_id
            LEFT JOIN "districts" AS district
                ON district."Id" = COALESCE(unit."districtId", project."districtId")
            LEFT JOIN "users" AS assignee
                ON assignee."Id" = assignment.user_id
            LEFT JOIN "tpqc_assessments" AS assessment
                ON assessment."projectId" = assignment.project_id
                AND assessment."unitId" IS NOT DISTINCT FROM assignment.unit_id
                AND assessment."userId" = assignment.user_id
            GROUP BY
                assignment.allocation_id,
                assignment.role,
                assignment.user_id,
                assignment.project_id,
                assignment.unit_id,
                unit."districtId",
                project."districtId",
                district."Id",
                district."name",
                assignee."name",
                assignee."firstName",
                assignee."lastName",
                assignee."username"
        )
        SELECT
            'role' AS dimension,
            COALESCE(role, 'Unspecified') AS label,
            NULL::text AS id,
            COUNT(*)::integer AS assigned,
            COUNT(*) FILTER (WHERE progress_status = 'SUBMITTED')::integer AS submitted,
            COUNT(*) FILTER (WHERE progress_status = 'IN_PROGRESS')::integer AS "inProgress",
            COUNT(*) FILTER (WHERE progress_status = 'PENDING')::integer AS pending
        FROM assignment_status
        GROUP BY role
        UNION ALL
        SELECT
            'district' AS dimension,
            COALESCE(district_name, 'Unspecified') AS label,
            district_id AS id,
            COUNT(*)::integer AS assigned,
            COUNT(*) FILTER (WHERE progress_status = 'SUBMITTED')::integer AS submitted,
            COUNT(*) FILTER (WHERE progress_status = 'IN_PROGRESS')::integer AS "inProgress",
            COUNT(*) FILTER (WHERE progress_status = 'PENDING')::integer AS pending
        FROM assignment_status
        GROUP BY district_id, district_name
        UNION ALL
        SELECT
            'fieldOfficer' AS dimension,
            COALESCE(assignee_name, 'Unspecified') AS label,
            user_id AS id,
            COUNT(*)::integer AS assigned,
            COUNT(*) FILTER (WHERE progress_status = 'SUBMITTED')::integer AS submitted,
            COUNT(*) FILTER (WHERE progress_status = 'IN_PROGRESS')::integer AS "inProgress",
            COUNT(*) FILTER (WHERE progress_status = 'PENDING')::integer AS pending
        FROM assignment_status
        GROUP BY user_id, assignee_name
    `;

    return db.sequelize.query(query, {
        replacements: {
            sectorId,
            projectTypeId,
            archetypeId,
        },
        type: QueryTypes.SELECT,
    });
};

const getRecentActivity = async ({
    sectorId,
    projectTypeId,
    archetypeId,
}) => {
    const actionLabels = {
        CREATE_QUESTIONNAIRE: "Questionnaire created",
        PUBLISH_QUESTIONNAIRE: "Questionnaire published",
        UPDATE_QUESTIONNAIRE: "Questionnaire updated",
        DEACTIVATE_QUESTIONNAIRE: "Questionnaire deactivated",
        ACTIVATE_QUESTIONNAIRE: "Questionnaire activated",
        CLONE_QUESTIONNAIRE: "Questionnaire cloned",
    };
    const logs = await db.sequelize.query(
        `
            SELECT
                audit."action" AS action,
                questionnaire."Id" AS "questionnaireId",
                questionnaire."questionnaireName" AS "questionnaireName",
                COALESCE(sector."label", sector."name") AS sector,
                COALESCE(
                    NULLIF(TRIM(assignee."name"), ''),
                    NULLIF(TRIM(CONCAT_WS(' ', assignee."firstName", assignee."lastName")), '')
                ) AS actor,
                audit."createdAt" AS "createdAt"
            FROM "tpqc_audit_logs" AS audit
            INNER JOIN "tpqc_questionnaires" AS questionnaire
                ON questionnaire."Id" = audit."entityId"
            LEFT JOIN "sectors" AS sector
                ON sector."Id" = questionnaire."sectorId"
            LEFT JOIN "users" AS assignee
                ON assignee."Id" = audit."userId"
            WHERE audit."entityType" = 'tpqc_questionnaires'
                AND audit."action" IN (:actions)
                AND (:sectorId IS NULL OR questionnaire."sectorId" = :sectorId)
                AND (:projectTypeId IS NULL OR questionnaire."projectTypeId" = :projectTypeId)
                AND (:archetypeId IS NULL OR questionnaire."archetypeId" = :archetypeId)
            ORDER BY audit."createdAt" DESC
            LIMIT ${RECENT_ACTIVITY_LIMIT}
        `,
        {
            replacements: {
                actions: Object.keys(actionLabels),
                sectorId,
                projectTypeId,
                archetypeId,
            },
            type: QueryTypes.SELECT,
        }
    );

    return logs.map((log) => ({
        ...log,
        label: actionLabels[log.action],
    }));
};

const getInUseQuestionnaireCount = ({
    sectorId,
    projectTypeId,
    archetypeId,
}) =>
    db.sequelize
        .query(
            `
                SELECT COUNT(DISTINCT questionnaire."Id")::integer AS count
                FROM "tpqc_questionnaires" AS questionnaire
                WHERE questionnaire."status" = 'PUBLISHED'
                    AND (:sectorId IS NULL OR questionnaire."sectorId" = :sectorId)
                    AND (:projectTypeId IS NULL OR questionnaire."projectTypeId" = :projectTypeId)
                    AND (:archetypeId IS NULL OR questionnaire."archetypeId" = :archetypeId)
                    AND NOT EXISTS (
                        SELECT 1
                        FROM "tpqc_questionnaires" AS newer
                        WHERE newer."status" = 'PUBLISHED'
                            AND newer."sectorId" = questionnaire."sectorId"
                            AND newer."projectTypeId" = questionnaire."projectTypeId"
                            AND newer."archetypeId" IS NOT DISTINCT FROM questionnaire."archetypeId"
                            AND (
                                newer."version" > questionnaire."version"
                                OR (
                                    newer."version" = questionnaire."version"
                                    AND COALESCE(newer."publishedAt", '-infinity'::timestamp)
                                        > COALESCE(questionnaire."publishedAt", '-infinity'::timestamp)
                                )
                            )
                    )
                    AND EXISTS (
                        SELECT 1
                        FROM (
                            SELECT
                                allocation."userId" AS user_id,
                                allocation."projectId" AS project_id
                            FROM "tpqc_project_allocations" AS allocation
                            WHERE allocation."isActive" = TRUE
                                AND allocation."status" = 'ASSIGNED'

                            UNION

                            SELECT
                                assignment."userId" AS user_id,
                                COALESCE(unit."projectId", assignment."projectId") AS project_id
                            FROM "userProjects" AS assignment
                            LEFT JOIN "projectUnitDetails" AS unit
                                ON unit."Id" = assignment."projectId"
                            WHERE assignment."isActive" = TRUE
                        ) AS active_assignment
                        INNER JOIN "projects" AS project
                            ON project."Id" = active_assignment.project_id
                        WHERE project."sectorId" = questionnaire."sectorId"
                            AND project."projectTypeId" = questionnaire."projectTypeId"
                            AND project."projectSubTypeId" IS NOT DISTINCT FROM questionnaire."archetypeId"
                    )
            `,
            {
                replacements: {
                    sectorId,
                    projectTypeId,
                    archetypeId,
                },
                type: QueryTypes.SELECT,
            }
        )
        .then(([row]) => Number(row?.count || 0));

const getDisplayGroups = (rows, dimension) =>
    rows
        .filter((row) => row.dimension === dimension)
        .map((row) => ({
            id: row.id || null,
            label: row.label,
            assigned: Number(row.assigned),
            submitted: Number(row.submitted),
            inProgress: Number(row.inProgress),
            pending: Number(row.pending),
        }))
        .sort((left, right) => left.label.localeCompare(right.label));

const getDashboard = async ({
    sectorId,
    projectTypeId,
    archetypeId,
    page,
} = {}) => {
    const currentPage = parsePage(page);
    const normalizedSectorId =
        sectorId && String(sectorId).toLowerCase() !== "all"
            ? String(sectorId)
            : null;
    const normalizedProjectTypeId =
        projectTypeId && String(projectTypeId).toLowerCase() !== "all"
            ? String(projectTypeId)
            : null;
    const normalizedArchetypeId =
        archetypeId && String(archetypeId).toLowerCase() !== "all"
            ? String(archetypeId)
            : null;

    const [
        questionnaireMetrics,
        assignmentRows,
        recentActivity,
        inUseQuestionnaireCount,
    ] =
        await Promise.all([
            getQuestionnaireMetrics({
                sectorId: normalizedSectorId,
                projectTypeId: normalizedProjectTypeId,
                archetypeId: normalizedArchetypeId,
            }),
            getAssignmentGroups({
                sectorId: normalizedSectorId,
                projectTypeId: normalizedProjectTypeId,
                archetypeId: normalizedArchetypeId,
            }),
            getRecentActivity({
                sectorId: normalizedSectorId,
                projectTypeId: normalizedProjectTypeId,
                archetypeId: normalizedArchetypeId,
            }),
            getInUseQuestionnaireCount({
                sectorId: normalizedSectorId,
                projectTypeId: normalizedProjectTypeId,
                archetypeId: normalizedArchetypeId,
            }),
        ]);

    const roleGroups = getDisplayGroups(assignmentRows, "role");
    const districtGroups = getDisplayGroups(assignmentRows, "district");
    const fieldOfficerGroups = getDisplayGroups(
        assignmentRows,
        "fieldOfficer"
    );
    const assignmentProgress = roleGroups.reduce(
        (progress, group) => {
            progress.assigned += group.assigned;
            progress.submitted += group.submitted;
            progress.inProgress += group.inProgress;
            progress.pending += group.pending;
            return progress;
        },
        {
            assigned: 0,
            submitted: 0,
            inProgress: 0,
            pending: 0,
            completionPercent: 0,
        }
    );

    if (assignmentProgress.assigned > 0) {
        assignmentProgress.completionPercent = Math.round(
            (assignmentProgress.submitted / assignmentProgress.assigned) * 100
        );
    }

    const pagedBreakdown = {};
    const pagedAssignmentStatus = {};
    const pagination = {
        page: currentPage,
        pageSize: currentPage === null ? null : DASHBOARD_PAGE_SIZE,
        paginated: currentPage !== null,
        questionnaireBreakdown: {},
        assignmentStatus: {},
    };

    for (const [dimension, items] of Object.entries(
        questionnaireMetrics.breakdown
    )) {
        const result = paginate(items, currentPage);
        pagedBreakdown[dimension] = result.items;
        pagination.questionnaireBreakdown[dimension] = result.pagination;
    }

    for (const [dimension, items] of Object.entries({
        role: roleGroups,
        district: districtGroups,
        fieldOfficer: fieldOfficerGroups,
    })) {
        const result = paginate(items, currentPage);
        pagedAssignmentStatus[dimension] = result.items;
        pagination.assignmentStatus[dimension] = result.pagination;
    }

    return {
        filters: {
            sectorId: normalizedSectorId,
            projectTypeId: normalizedProjectTypeId,
            archetypeId: normalizedArchetypeId,
            sectors: questionnaireMetrics.sectors
                .map((sector) => ({
                    id: sector.Id,
                    name: sector.label || sector.name,
                }))
                .sort((left, right) => left.name.localeCompare(right.name)),
            projectTypes: questionnaireMetrics.projectTypes
                .map((projectType) => ({
                    id: projectType.Id,
                    name: projectType.label || projectType.name,
                }))
                .sort((left, right) => left.name.localeCompare(right.name)),
            archetypes: questionnaireMetrics.archetypes
                .map((archetype) => ({
                    id: archetype.Id,
                    name: archetype.label || archetype.name,
                }))
                .sort((left, right) => left.name.localeCompare(right.name)),
        },
        summary: {
            ...questionnaireMetrics.counts,
            assignedProjects: assignmentProgress.assigned,
            submitted: assignmentProgress.submitted,
            inProgress: assignmentProgress.inProgress,
            pending: assignmentProgress.pending,
        },
        questionnaireBreakdown: pagedBreakdown,
        publishedAndAssigned: {
            published: questionnaireMetrics.counts.published,
            inUse: inUseQuestionnaireCount,
        },
        assignmentProgress,
        assignmentStatus: pagedAssignmentStatus,
        recentActivity,
        pagination,
    };
};

module.exports = {
    getDashboard,
};
