"use strict";

require("dotenv").config();

const ExcelJS = require("exceljs");
const db = require("../models");
const { genrateUUI } = require("../utils/generateUniqueId");
const {
    decryptStringWithPrivateKey,
    encryptStringWithPublicKey,
} = require("../utils/crypto");

const CPO_MARKER = "CPO Appointment Order 09.12.2026";
const HOLD_DISTRICTS = new Set(["TAMILNADU|TENKASI"]);
const ALIASES = new Map([
    ["CHHATRAPATISAMBHAJINAGAR", "AURANGABAD"],
    ["TUTICORIN", "THOOTHUKUDI"],
    ["KHERI", "LAKHIMPURKHERI"],
    ["SANTKABIRNAGAR", "SANTKABEERNAGAR"],
    ["SOUTH24PARGANAS", "24PARAGANASSOUTH"],
]);

const normalizeName = (value) =>
    String(value || "")
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "");

const cellText = (cell) => {
    if (cell.value === null || cell.value === undefined) return "";
    if (typeof cell.value === "object") {
        if (typeof cell.value.text === "string") return cell.value.text.trim();
        if (Array.isArray(cell.value.richText)) {
            return cell.value.richText.map((part) => part.text || "").join("").trim();
        }
        if (cell.value.result !== undefined) return String(cell.value.result).trim();
    }
    return String(cell.value).trim();
};

const districtCandidates = (value) => {
    const raw = String(value || "");
    const candidates = [
        raw,
        raw.replace(/\s*\([^)]*\)\s*/g, " ").trim(),
        ...Array.from(raw.matchAll(/\(([^)]*)\)/g), (match) => match[1]),
    ]
        .map(normalizeName)
        .filter(Boolean);

    return [...new Set(candidates.flatMap((candidate) => [
        candidate,
        ALIASES.get(candidate),
    ]).filter(Boolean))];
};

const normalizePhone = (value) => {
    const digits = String(value || "").trim().replace(/\D/g, "");
    return digits.length > 10 && digits.length <= 15
        ? digits.slice(-10)
        : digits;
};

const parseMobile = (value, districtName, rowNumber) => {
    const digits = normalizePhone(value);
    if (!digits) return null;
    if (/^\d{10}$/.test(digits)) return digits;
    if (normalizeName(districtName) === "ADILABAD") return null;
    throw new Error(`Invalid mobile number in workbook row ${rowNumber}`);
};

const splitName = (name) => {
    const parts = String(name).trim().split(/\s+/).filter(Boolean);
    return {
        firstName: parts[0] || "",
        lastName: parts.length > 1 ? parts.slice(1).join(" ") : "",
    };
};

const readSheetRows = (worksheet, headerRowNumber, requiredHeaders) => {
    if (!worksheet) throw new Error("Required worksheet is missing");
    const headerRow = worksheet.getRow(headerRowNumber);
    const columns = new Map();
    for (let column = 1; column <= headerRow.cellCount; column += 1) {
        const header = cellText(headerRow.getCell(column));
        if (header) columns.set(header, column);
    }
    for (const header of requiredHeaders) {
        if (!columns.has(header)) {
            throw new Error(`Required workbook column is missing: ${header}`);
        }
    }

    const rows = [];
    for (let rowNumber = headerRowNumber + 1; rowNumber <= worksheet.rowCount; rowNumber += 1) {
        const row = worksheet.getRow(rowNumber);
        const values = [...columns].map(([, column]) => cellText(row.getCell(column)));
        if (values.every((value) => !value)) continue;
        const data = {};
        for (const [header, column] of columns) {
            data[header] = cellText(row.getCell(column));
        }
        rows.push({ rowNumber, data });
    }
    return rows;
};

const resolveDistrict = (stateName, districtName, states, districts) => {
    const stateMatches = states.filter(
        (state) => normalizeName(state.name) === normalizeName(stateName)
    );
    if (stateMatches.length !== 1) return null;
    const state = stateMatches[0];
    const candidates = districtCandidates(districtName);
    const districtMatches = districts.filter(
        (district) =>
            String(district.stateId) === String(state.Id) &&
            candidates.includes(normalizeName(district.name))
    );
    if (districtMatches.length !== 1) return null;
    return { state, district: districtMatches[0] };
};

const normalizeSensitiveValue = (value) =>
    value === null || value === undefined ? null : String(value).trim() || null;

const decryptStoredValue = async (value, privateKey) => {
    if (!value) return null;
    const stored = String(value);
    if (!stored.startsWith("eyJ") && !stored.startsWith("forge:")) {
        return stored.trim();
    }
    return decryptStringWithPrivateKey(stored, privateKey);
};

const projectLookup = (projects) => {
    const lookup = new Map();
    for (const project of projects) {
        for (const identifier of [project.Id, project.projectUniqueId, project.legacyId]) {
            if (identifier === null || identifier === undefined || identifier === "") continue;
            const key = normalizeName(identifier);
            if (!lookup.has(key)) lookup.set(key, new Map());
            lookup.get(key).set(String(project.Id), project);
        }
    }
    return lookup;
};

const compareByRepresentative = (left, right) =>
    right.rows.length - left.rows.length || left.firstRow - right.firstRow;

const getObsoleteAssignments = (previousAssignments, plannedAssignments) => {
    const plannedPairs = new Set(
        plannedAssignments.map(
            (assignment) => `${assignment.userId}|${assignment.projectId}`
        )
    );
    return previousAssignments.filter(
        (assignment) => !plannedPairs.has(`${assignment.userId}|${assignment.projectId}`)
    );
};

const buildAssignmentsForUserPlans = (accountPlans) =>
    accountPlans.flatMap((account) =>
        account.userPlans.flatMap(({ user }) =>
            account.projectIds.map((projectId) => ({
                userId: user.Id,
                projectId,
            }))
        )
    );

const compareAssignmentSets = (
    plannedAssignments,
    currentAssignments,
    userIds
) => {
    const plannedPairs = new Set();
    const currentPairs = new Set();
    const plannedByUser = new Map();
    const currentByUser = new Map();

    for (const assignment of plannedAssignments) {
        const userId = String(assignment.userId);
        const projectId = String(assignment.projectId);
        plannedPairs.add(`${userId}|${projectId}`);
        if (!plannedByUser.has(userId)) plannedByUser.set(userId, new Set());
        plannedByUser.get(userId).add(projectId);
    }
    for (const assignment of currentAssignments) {
        if (assignment.isActive !== true || assignment.status !== "ASSIGNED") continue;
        const userId = String(assignment.userId);
        const projectId = String(assignment.projectId);
        currentPairs.add(`${userId}|${projectId}`);
        if (!currentByUser.has(userId)) currentByUser.set(userId, new Set());
        currentByUser.get(userId).add(projectId);
    }

    let usersWithExactScopes = 0;
    for (const userIdValue of userIds) {
        const userId = String(userIdValue);
        const planned = plannedByUser.get(userId) || new Set();
        const current = currentByUser.get(userId) || new Set();
        if (
            planned.size === current.size &&
            [...planned].every((projectId) => current.has(projectId))
        ) {
            usersWithExactScopes += 1;
        }
    }

    return {
        plannedRows: plannedPairs.size,
        currentRows: currentPairs.size,
        missingRows: [...plannedPairs].filter((pair) => !currentPairs.has(pair)).length,
        unexpectedRows: [...currentPairs].filter((pair) => !plannedPairs.has(pair)).length,
        usersWithExactScopes,
        usersWithScopeMismatches: userIds.length - usersWithExactScopes,
    };
};

const loadWorkbook = async (filePath) => {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath);

    const contactRows = readSheetRows(
        workbook.getWorksheet("CPO list with contact & Project"),
        1,
        [
            "Type",
            "State / UT",
            "District Name",
            "Name of the officer (Sh./Ms.)",
            "Designation",
            "Mobile No.",
            "Email Id",
            "Project ID",
        ]
    );
    const districtRows = readSheetRows(
        workbook.getWorksheet("List of 82 Districts"),
        2,
        ["State / UT", "District Name"]
    );
    return { contactRows, districtRows };
};

const buildSyncPlan = async (filePath) => {
    const privateKey = process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY;
    if (!privateKey) {
        throw new Error("LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY is missing");
    }

    const { contactRows, districtRows } = await loadWorkbook(filePath);
    const states = await db.states.findAll({
        attributes: ["Id", "name"],
        raw: true,
    });
    const districts = await db.districts.findAll({
        attributes: ["Id", "name", "stateId", "isCPO"],
        raw: true,
    });

    const resolvedDistrictSheet = districtRows.map(({ rowNumber, data }) => {
        const location = resolveDistrict(
            data["State / UT"],
            data["District Name"],
            states,
            districts
        );
        if (!location) {
            throw new Error(`District list row ${rowNumber} does not map uniquely`);
        }
        return {
            rowNumber,
            location,
            key: `${location.state.Id}|${location.district.Id}`,
        };
    });
    const districtSheetKeys = new Set(resolvedDistrictSheet.map((row) => row.key));
    if (districtRows.length !== 82 || districtSheetKeys.size !== 82) {
        throw new Error("The client district sheet must contain 82 unique districts");
    }

    const sourceUsers = new Map();
    const reserveRows = [];
    for (const { rowNumber, data } of contactRows) {
        if (normalizeName(data.Type) === "RESERVEOFFICER") {
            if (data["Project ID"]) {
                throw new Error(`Reserve officer row ${rowNumber} unexpectedly has a project`);
            }
            reserveRows.push(rowNumber);
            continue;
        }

        const location = resolveDistrict(
            data["State / UT"],
            data["District Name"],
            states,
            districts
        );
        if (!location) {
            throw new Error(`Contact row ${rowNumber} does not map to a unique district`);
        }
        if (location.district.isCPO !== true && Number(location.district.isCPO) !== 1) {
            throw new Error(`Contact row ${rowNumber} is not in an active CPO district`);
        }

        const name = normalizeSensitiveValue(data["Name of the officer (Sh./Ms.)"]);
        if (!name) throw new Error(`Officer name is missing in workbook row ${rowNumber}`);
        const phoneNumber = parseMobile(data["Mobile No."], data["District Name"], rowNumber);
        const sourceKey = [
            location.state.Id,
            location.district.Id,
            normalizeName(name),
        ].join("|");
        const existingSourceUser = sourceUsers.get(sourceKey);
        const contact = {
            sourceKey,
            name,
            designation: normalizeSensitiveValue(data.Designation),
            email: normalizeSensitiveValue(data["Email Id"]),
            phoneNumber,
            location,
            firstRow: rowNumber,
            rows: [],
            projectRows: [],
        };
        if (existingSourceUser) {
            if (
                existingSourceUser.phoneNumber !== phoneNumber ||
                existingSourceUser.email !== contact.email
            ) {
                throw new Error(`Contact details conflict within workbook rows for district ${data["District Name"]}`);
            }
            existingSourceUser.rows.push(rowNumber);
            if (data["Project ID"]) existingSourceUser.projectRows.push({ rowNumber, data });
            continue;
        }
        contact.rows.push(rowNumber);
        if (data["Project ID"]) contact.projectRows.push({ rowNumber, data });
        sourceUsers.set(sourceKey, contact);
    }

    const sourceDistrictKeys = new Set(
        [...sourceUsers.values()].map(
            (user) => `${user.location.state.Id}|${user.location.district.Id}`
        )
    );
    if (
        sourceUsers.size !== 82 ||
        sourceDistrictKeys.size !== 82 ||
        [...sourceDistrictKeys].some((key) => !districtSheetKeys.has(key))
    ) {
        throw new Error("Contact rows must map to the 82 districts on the client district sheet");
    }

    const projectIds = [...new Set(
        [...sourceUsers.values()]
            .flatMap((user) => user.projectRows)
            .map(({ data }) => normalizeSensitiveValue(data["Project ID"]))
            .filter(Boolean)
    )];
    const numericProjectIds = projectIds
        .map(Number)
        .filter((value) => Number.isInteger(value));
    const projectAlternatives = [
        { Id: { [db.Sequelize.Op.in]: projectIds } },
        { projectUniqueId: { [db.Sequelize.Op.in]: projectIds } },
    ];
    if (numericProjectIds.length) {
        projectAlternatives.push({
            legacyId: { [db.Sequelize.Op.in]: numericProjectIds },
        });
    }
    const projectRowsInDb = projectIds.length
        ? await db.projects.findAll({
            where: { [db.Sequelize.Op.or]: projectAlternatives },
            attributes: [
                "Id",
                "projectUniqueId",
                "legacyId",
                "stateId",
                "districtId",
                "isPmjvk",
                "isDeleted",
                "cgoId",
            ],
            raw: true,
        })
        : [];
    const projectsByIdentifier = projectLookup(projectRowsInDb);
    const resolvedProjects = new Map();
    let projectLocationMismatchCount = 0;
    for (const user of sourceUsers.values()) {
        for (const sourceProject of user.projectRows) {
            const projectIdentifier = normalizeSensitiveValue(sourceProject.data["Project ID"]);
            const candidates = projectsByIdentifier.get(normalizeName(projectIdentifier));
            if (!candidates || candidates.size !== 1) {
                throw new Error(`Project ID in workbook row ${sourceProject.rowNumber} does not map uniquely`);
            }
            const [project] = candidates.values();
            if (resolvedProjects.has(String(project.Id))) {
                throw new Error(`Duplicate project ID in workbook row ${sourceProject.rowNumber}`);
            }
            resolvedProjects.set(String(project.Id), project);
            if (
                String(project.stateId) !== String(user.location.state.Id) ||
                String(project.districtId) !== String(user.location.district.Id)
            ) {
                projectLocationMismatchCount += 1;
            }
        }
    }
    if (resolvedProjects.size !== 187) {
        throw new Error("The client contact sheet must contain 187 unique project IDs");
    }

    const cpoRole = await db.roles.findOne({
        where: { name: "CPO" },
        attributes: ["Id"],
        raw: true,
    });
    if (!cpoRole) throw new Error("CPO role is missing");

    const markerUsers = await db.users.findAll({
        where: {
            roleId: cpoRole.Id,
            nodelOfficerName: CPO_MARKER,
        },
        attributes: [
            "Id",
            "stateId",
            "districtId",
            "isActive",
            "isDeleted",
            "tokenVersion",
            "phoneNumber",
            "username",
        ],
        raw: true,
    });
    const markerUsersByDistrict = new Map();
    for (const user of markerUsers) {
        const key = `${user.stateId}|${user.districtId}`;
        if (markerUsersByDistrict.has(key)) {
            throw new Error("The previous CPO cohort has duplicate users in a district");
        }
        markerUsersByDistrict.set(key, user);
    }
    if (
        markerUsers.length !== 82 ||
        [...sourceDistrictKeys].some((key) => !markerUsersByDistrict.has(key))
    ) {
        throw new Error("The previous 82-user CPO cohort does not match the client districts");
    }

    const markerUserIds = markerUsers.map((user) => user.Id);
    const otherActiveUsers = await db.users.findAll({
        where: {
            Id: { [db.Sequelize.Op.notIn]: markerUserIds },
            isActive: true,
            [db.Sequelize.Op.or]: [{ isDeleted: 0 }, { isDeleted: null }],
            phoneNumber: { [db.Sequelize.Op.ne]: null },
        },
        attributes: ["Id", "phoneNumber"],
        raw: true,
    });
    const existingPhoneOwners = new Map();
    for (const user of otherActiveUsers) {
        const phone = normalizePhone(
            await decryptStoredValue(user.phoneNumber, privateKey)
        );
        if (!phone) continue;
        if (!existingPhoneOwners.has(phone)) existingPhoneOwners.set(phone, []);
        existingPhoneOwners.get(phone).push(user.Id);
    }

    const accountsByPhone = new Map();
    for (const user of sourceUsers.values()) {
        const accountKey = user.phoneNumber
            ? `phone:${user.phoneNumber}`
            : `district:${user.sourceKey}`;
        if (!accountsByPhone.has(accountKey)) {
            accountsByPhone.set(accountKey, []);
        }
        accountsByPhone.get(accountKey).push(user);
    }

    const plannedAccounts = [];
    const heldAccounts = [];
    for (const [accountKey, users] of accountsByPhone) {
        users.sort(compareByRepresentative);
        const representative = users[0];
        const hasExplicitHold = users.some((user) =>
            HOLD_DISTRICTS.has(
                `${normalizeName(user.location.state.name)}|${normalizeName(user.location.district.name)}`
            )
        );
        const conflictingExistingUser =
            representative.phoneNumber &&
            existingPhoneOwners.has(representative.phoneNumber);
        if (hasExplicitHold || conflictingExistingUser) {
            heldAccounts.push({
                users,
                projectRows: users.flatMap((user) => user.projectRows),
            });
            continue;
        }

        const userPlans = users.map((sourceUser) => {
            const districtKey =
                `${sourceUser.location.state.Id}|${sourceUser.location.district.Id}`;
            const user = markerUsersByDistrict.get(districtKey);
            if (!user) throw new Error("A client CPO user has no prior cohort account");
            return { user, location: sourceUser.location };
        });
        const accountProjectRows = users.flatMap((user) => user.projectRows);
        const projectIds = accountProjectRows.map((sourceProject) => {
            const identifier = normalizeSensitiveValue(sourceProject.data["Project ID"]);
            return String(
                [...projectsByIdentifier.get(normalizeName(identifier)).values()][0].Id
            );
        });

        plannedAccounts.push({
            accountKey,
            representative,
            sourceUsers: users,
            userPlans,
            projectIds,
        });
    }

    const plannedUserPlans = plannedAccounts.flatMap((account) =>
        account.userPlans.map((userPlan) => ({
            ...userPlan,
            representative: account.representative,
        }))
    );
    const plannedUserIds = new Set(plannedUserPlans.map((userPlan) => userPlan.user.Id));
    const deactivatedUsers = markerUsers.filter((user) => !plannedUserIds.has(user.Id));
    const plannedAssignments = buildAssignmentsForUserPlans(plannedAccounts);
    const uniqueAssignedProjectIds = new Set(
        plannedAssignments.map((assignment) => assignment.projectId)
    );
    if (uniqueAssignedProjectIds.size !== 184) {
        throw new Error("The safe CPO sync must contain 184 unique project IDs");
    }
    if (
        new Set(
            plannedAssignments.map(
                (assignment) => `${assignment.userId}|${assignment.projectId}`
            )
        ).size !== plannedAssignments.length
    ) {
        throw new Error("The planned CPO project assignments contain duplicates");
    }

    const eligibleUnitRows = uniqueAssignedProjectIds.size
        ? await db.sequelize.query(
            `SELECT DISTINCT unit."projectId" AS "projectId"
             FROM public."projectUnitDetails" unit
             WHERE unit."projectId" IN (:projectIds)
               AND COALESCE(unit."isNigrani", 0) = 1
               AND COALESCE(unit."isDeleted", 0) = 0
               AND COALESCE(unit."droppedUnit", 0) <= 0
               AND COALESCE(unit."noOfUnitsTobedropped", 0) <= 0`,
            {
                replacements: { projectIds: [...uniqueAssignedProjectIds] },
                type: db.Sequelize.QueryTypes.SELECT,
            }
        )
        : [];
    const projectsWithEligibleUnits = new Set(
        eligibleUnitRows.map((row) => String(row.projectId))
    );
    const districtsById = new Map(
        districts.map((district) => [String(district.Id), district])
    );
    const dashboardEligibility = {
        eligible: 0,
        notPmjvk: 0,
        projectDeleted: 0,
        cgoProject: 0,
        projectDistrictNotCpo: 0,
        noEligibleNigraniUnits: 0,
    };
    for (const projectId of uniqueAssignedProjectIds) {
        const project = resolvedProjects.get(projectId);
        const projectDistrict = districtsById.get(String(project.districtId));
        let reason = "eligible";
        if (Number(project.isPmjvk) !== 1) reason = "notPmjvk";
        else if (Number(project.isDeleted) !== 0) reason = "projectDeleted";
        else if (project.cgoId) reason = "cgoProject";
        else if (
            !projectDistrict ||
            Number(projectDistrict.isCPO) !== 1 ||
            String(projectDistrict.stateId) !== String(project.stateId)
        ) {
            reason = "projectDistrictNotCpo";
        } else if (!projectsWithEligibleUnits.has(projectId)) {
            reason = "noEligibleNigraniUnits";
        }
        dashboardEligibility[reason] += 1;
    }

    const previousAssignments = await db.cpoCnoProjectAssignments.findAll({
        where: { userId: { [db.Sequelize.Op.in]: markerUserIds } },
        attributes: ["Id", "userId", "projectId", "status", "isActive"],
        raw: true,
    });
    const assignmentByPair = new Map();
    for (const assignment of previousAssignments) {
        const key = `${assignment.userId}|${assignment.projectId}`;
        if (assignmentByPair.has(key)) {
            throw new Error("The previous CPO cohort has duplicate project assignments");
        }
        assignmentByPair.set(key, assignment);
    }
    const obsoleteAssignments = getObsoleteAssignments(
        previousAssignments,
        plannedAssignments
    );
    const assignmentVerification = compareAssignmentSets(
        plannedAssignments,
        previousAssignments,
        plannedUserPlans.map((userPlan) => userPlan.user.Id)
    );

    const accountUpdates = [];
    const mobileFieldUpdates = [];
    let activeAccountsWithoutMobile = 0;
    for (const account of plannedUserPlans) {
        const representative = account.representative;
        const { firstName, lastName } = splitName(representative.name);
        if (!representative.phoneNumber) {
            activeAccountsWithoutMobile += 1;
        } else {
            const [currentPhoneNumber, currentUsername] = await Promise.all([
                decryptStoredValue(account.user.phoneNumber, privateKey),
                decryptStoredValue(account.user.username, privateKey),
            ]);
            const phoneNumberNeedsUpdate =
                normalizePhone(currentPhoneNumber) !== representative.phoneNumber;
            const usernameNeedsUpdate =
                normalizePhone(currentUsername) !== representative.phoneNumber;
            if (phoneNumberNeedsUpdate || usernameNeedsUpdate) {
                mobileFieldUpdates.push({
                    user: account.user,
                    phoneNumber: representative.phoneNumber,
                    phoneNumberNeedsUpdate,
                    usernameNeedsUpdate,
                });
            }
        }
        accountUpdates.push({
            user: account.user,
            values: {
                firstName,
                lastName,
                name: representative.name,
                designation: representative.designation,
                email: representative.email,
                phoneNumber: representative.phoneNumber,
                ...(representative.phoneNumber
                    ? { username: representative.phoneNumber }
                    : {}),
                roleId: cpoRole.Id,
                stateId: account.location.state.Id,
                districtId: account.location.district.Id,
                isActive: true,
                isDeleted: 0,
                ...(!account.user.isActive ||
                mobileFieldUpdates.some(
                    (update) =>
                        update.user.Id === account.user.Id &&
                        update.phoneNumberNeedsUpdate
                )
                    ? { tokenVersion: Number(account.user.tokenVersion || 1) + 1 }
                    : {}),
            },
        });
    }

    return {
        markerUserIds,
        accountUpdates,
        deactivatedUsers,
        previousAssignments,
        assignmentByPair,
        plannedAssignments,
        obsoleteAssignments,
        summary: {
            mode: process.argv.includes("--apply") ? "apply" : "dry-run",
            workbookRows: contactRows.length,
            reserveOfficersHeld: reserveRows.length,
            clientDistricts: sourceDistrictKeys.size,
            clientProjectIds: resolvedProjects.size,
            projectDatabaseLocationMismatches: projectLocationMismatchCount,
            activeClientAccountsAfterSync: plannedUserPlans.length,
            distinctMobileIdentities: plannedAccounts.length,
            duplicateMobileAccountsActivated:
                plannedUserPlans.length - plannedAccounts.length,
            mergedMultiDistrictAccounts: plannedAccounts.filter(
                (account) => account.sourceUsers.length > 1
            ).length,
            blankPhoneAccounts: plannedAccounts.filter(
                (account) => !account.representative.phoneNumber
            ).length,
            heldAccounts: heldAccounts.length,
            heldProjectAssignments: heldAccounts.reduce(
                (count, account) => count + account.projectRows.length,
                0
            ),
            accountsToDeactivate: deactivatedUsers.length,
            projectAssignmentsToActivate: plannedAssignments.length,
            uniqueAssignedProjectIds: uniqueAssignedProjectIds.size,
            assignmentVerification,
            obsoleteAssignmentsToDelete: obsoleteAssignments.length,
            pruneObsoleteAssignments: process.argv.includes("--prune-obsolete"),
            dashboardEligibleProjectAssignments: dashboardEligibility.eligible,
            dashboardExcludedByExistingRules: {
                notPmjvk: dashboardEligibility.notPmjvk,
                projectDeleted: dashboardEligibility.projectDeleted,
                cgoProject: dashboardEligibility.cgoProject,
                projectDistrictNotCpo: dashboardEligibility.projectDistrictNotCpo,
                noEligibleNigraniUnits: dashboardEligibility.noEligibleNigraniUnits,
            },
            previousActiveAssignments: previousAssignments.filter(
                (assignment) => assignment.isActive === true
            ).length,
            mobileFieldSyncOnly: process.argv.includes("--apply-mobile-usernames"),
            mobileAccountsToUpdatePhoneNumber: mobileFieldUpdates.filter(
                (update) => update.phoneNumberNeedsUpdate
            ).length,
            mobileAccountsToUpdateUsername: mobileFieldUpdates.filter(
                (update) => update.usernameNeedsUpdate
            ).length,
            activeAccountsWithoutMobile: activeAccountsWithoutMobile,
        },
        mobileFieldUpdates,
    };
};

const applyMobileFieldSync = async (plan) => {
    const publicKey = process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY;
    if (!publicKey) {
        throw new Error("LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY is missing");
    }

    const encryptedUpdates = [];
    for (const update of plan.mobileFieldUpdates) {
        const values = {};
        if (update.phoneNumberNeedsUpdate) {
            values.phoneNumber = await encryptStringWithPublicKey(
                update.phoneNumber,
                publicKey
            );
        }
        if (update.usernameNeedsUpdate) {
            values.username = await encryptStringWithPublicKey(
                update.phoneNumber,
                publicKey
            );
        }
        if (update.phoneNumberNeedsUpdate) {
            values.tokenVersion = Number(update.user.tokenVersion || 1) + 1;
        }
        encryptedUpdates.push({ userId: update.user.Id, values });
    }

    const transaction = await db.sequelize.transaction();
    try {
        for (const update of encryptedUpdates) {
            await db.users.update(update.values, {
                where: { Id: update.userId },
                transaction,
            });
        }
        await transaction.commit();
    } catch (error) {
        await transaction.rollback();
        throw error;
    }
};

const applySyncPlan = async (plan) => {
    const publicKey = process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY;
    if (!publicKey) {
        throw new Error("LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY is missing");
    }

    const encryptedAccountUpdates = [];
    for (const { user, values } of plan.accountUpdates) {
        const encryptedValues = {
            ...values,
            email: values.email
                ? await encryptStringWithPublicKey(values.email, publicKey)
                : null,
            phoneNumber: values.phoneNumber
                ? await encryptStringWithPublicKey(values.phoneNumber, publicKey)
                : null,
        };
        if (values.username) {
            encryptedValues.username = await encryptStringWithPublicKey(
                values.username,
                publicKey
            );
        }
        encryptedAccountUpdates.push({ user, values: encryptedValues });
    }

    const transaction = await db.sequelize.transaction();
    try {
        if (plan.markerUserIds.length) {
            await db.cpoCnoProjectAssignments.update(
                { isActive: false },
                {
                    where: {
                        userId: { [db.Sequelize.Op.in]: plan.markerUserIds },
                        isActive: true,
                    },
                    transaction,
                }
            );
        }

        for (const { user, values } of encryptedAccountUpdates) {
            await db.users.update(values, {
                where: { Id: user.Id },
                transaction,
            });
        }
        for (const user of plan.deactivatedUsers) {
            if (!user.isActive) continue;
            await db.users.update(
                {
                    isActive: false,
                    tokenVersion: Number(user.tokenVersion || 1) + 1,
                },
                {
                    where: { Id: user.Id },
                    transaction,
                }
            );
        }

        for (const assignment of plan.plannedAssignments) {
            const key = `${assignment.userId}|${assignment.projectId}`;
            const existing = plan.assignmentByPair.get(key);
            if (existing) {
                await db.cpoCnoProjectAssignments.update(
                    { isActive: true, status: "ASSIGNED" },
                    {
                        where: { Id: existing.Id },
                        transaction,
                    }
                );
            } else {
                await db.cpoCnoProjectAssignments.create(
                    {
                        Id: genrateUUI(),
                        ...assignment,
                        status: "ASSIGNED",
                        isActive: true,
                        assignedAt: new Date(),
                        remarks: "Synchronized from client CPO workbook",
                    },
                    { transaction }
                );
            }
        }

        if (process.argv.includes("--prune-obsolete")) {
            const obsoleteIds = plan.obsoleteAssignments.map(
                (assignment) => assignment.Id
            );
            if (obsoleteIds.length) {
                const [inspectionCountRow] = await db.sequelize.query(
                    `SELECT COUNT(*) AS count
                     FROM public.cpo_cno_inspections
                     WHERE "assignmentId" IN (:assignmentIds)`,
                    {
                        replacements: { assignmentIds: obsoleteIds },
                        type: db.Sequelize.QueryTypes.SELECT,
                        transaction,
                    }
                );
                if (Number(inspectionCountRow?.count || 0) > 0) {
                    throw new Error(
                        "Obsolete assignments have inspection history; pruning was cancelled"
                    );
                }
                await db.cpoCnoProjectAssignments.destroy({
                    where: { Id: { [db.Sequelize.Op.in]: obsoleteIds } },
                    transaction,
                });
            }
        }

        await transaction.commit();
    } catch (error) {
        await transaction.rollback();
        throw error;
    }
};

const main = async () => {
    const filePath = process.argv.slice(2).find((argument) => !argument.startsWith("--"));
    if (!filePath) {
        throw new Error(
            "Usage: node scripts/syncCpoClientWorkbook.js <workbook.xlsx> [--apply | --apply-mobile-usernames] [--prune-obsolete]"
        );
    }

    const plan = await buildSyncPlan(filePath);
    if (process.argv.includes("--apply-mobile-usernames")) {
        plan.summary.mode = "apply-mobile-usernames";
        await applyMobileFieldSync(plan);
    } else if (process.argv.includes("--apply")) {
        await applySyncPlan(plan);
    }
    process.stdout.write(`${JSON.stringify(plan.summary, null, 2)}\n`);
};

if (require.main === module) {
    main()
        .catch((error) => {
            process.stderr.write(`${error.message}\n`);
            process.exitCode = 1;
        })
        .finally(async () => {
            await db.sequelize.close();
        });
}

module.exports = {
    districtCandidates,
    buildAssignmentsForUserPlans,
    buildSyncPlan,
    compareAssignmentSets,
    closeDatabase: () => db.sequelize.close(),
    getObsoleteAssignments,
    normalizeName,
    normalizePhone,
    parseMobile,
    resolveDistrict,
};
