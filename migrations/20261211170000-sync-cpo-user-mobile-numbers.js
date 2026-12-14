"use strict";

require("dotenv").config();

const {
    decryptStringWithPrivateKey,
    encryptStringWithPublicKey,
} = require("../utils/crypto");

const CPO_MARKER = "CPO Appointment Order 09.12.2026";
const EXPECTED_CPO_USERS = 82;
const EXPECTED_MOBILE_MAPPINGS = 80;
// This contact data is sensitive; keep the migration in a private repository.
const MOBILE_BY_DISTRICT = [
    {
        "state": "ARUNACHAL PRADESH",
        "district": "KRA DAADI",
        "phoneNumber": "9990022874"
    },
    {
        "state": "ARUNACHAL PRADESH",
        "district": "LONGDING",
        "phoneNumber": "8132882155"
    },
    {
        "state": "ARUNACHAL PRADESH",
        "district": "NAMSAI",
        "phoneNumber": "9612875683"
    },
    {
        "state": "BIHAR",
        "district": "ARARIA",
        "phoneNumber": "9472660011"
    },
    {
        "state": "BIHAR",
        "district": "DARBHANGA",
        "phoneNumber": "9939344444"
    },
    {
        "state": "BIHAR",
        "district": "KATIHAR",
        "phoneNumber": "7588181614"
    },
    {
        "state": "BIHAR",
        "district": "KISHANGANJ",
        "phoneNumber": "7250687373"
    },
    {
        "state": "BIHAR",
        "district": "PURNIA",
        "phoneNumber": "8544044341"
    },
    {
        "state": "HIMACHAL PRADESH",
        "district": "CHAMBA",
        "phoneNumber": "9463837820"
    },
    {
        "state": "JHARKHAND",
        "district": "DEOGHAR",
        "phoneNumber": "7762843006"
    },
    {
        "state": "JHARKHAND",
        "district": "GARHWA",
        "phoneNumber": "9717636891"
    },
    {
        "state": "JHARKHAND",
        "district": "GIRIDIH",
        "phoneNumber": "8084980808"
    },
    {
        "state": "JHARKHAND",
        "district": "GUMLA",
        "phoneNumber": "8510065555"
    },
    {
        "state": "JHARKHAND",
        "district": "HAZARIBAGH",
        "phoneNumber": "9868217057"
    },
    {
        "state": "JHARKHAND",
        "district": "KHUNTI",
        "phoneNumber": "9560095520"
    },
    {
        "state": "JHARKHAND",
        "district": "LOHARDAGA",
        "phoneNumber": "9868898877"
    },
    {
        "state": "JHARKHAND",
        "district": "SIMDEGA",
        "phoneNumber": "9968666886"
    },
    {
        "state": "KARNATAKA",
        "district": "BIDAR",
        "phoneNumber": "9611688829"
    },
    {
        "state": "KARNATAKA",
        "district": "CHITRADURGA",
        "phoneNumber": "9606196901"
    },
    {
        "state": "KARNATAKA",
        "district": "GADAG",
        "phoneNumber": "9480724754"
    },
    {
        "state": "KARNATAKA",
        "district": "HAVERI",
        "phoneNumber": "8022172210"
    },
    {
        "state": "KARNATAKA",
        "district": "KOPPAL",
        "phoneNumber": "9449042481"
    },
    {
        "state": "KARNATAKA",
        "district": "RAICHUR",
        "phoneNumber": "7338525461"
    },
    {
        "state": "KARNATAKA",
        "district": "TUMAKURU",
        "phoneNumber": "9880798979"
    },
    {
        "state": "KARNATAKA",
        "district": "UTTARA KANNADA",
        "phoneNumber": "9985070080"
    },
    {
        "state": "KARNATAKA",
        "district": "VIJAYAPURA",
        "phoneNumber": "9663433699"
    },
    {
        "state": "KARNATAKA",
        "district": "YADGIR",
        "phoneNumber": "7219622235"
    },
    {
        "state": "KERALA",
        "district": "KOZHIKODE",
        "phoneNumber": "9412054118"
    },
    {
        "state": "MAHARASHTRA",
        "district": "AMRAVATI",
        "phoneNumber": "9402588888"
    },
    {
        "state": "MAHARASHTRA",
        "district": "Chhatrapati Sambhaji Nagar (AURANGABAD)",
        "phoneNumber": "8259903001"
    },
    {
        "state": "MAHARASHTRA",
        "district": "HINGOLI",
        "phoneNumber": "7045660911"
    },
    {
        "state": "MAHARASHTRA",
        "district": "YAVATMAL",
        "phoneNumber": "8380074037"
    },
    {
        "state": "MANIPUR",
        "district": "CHANDEL",
        "phoneNumber": "9910926978"
    },
    {
        "state": "MANIPUR",
        "district": "CHURACHANDPUR",
        "phoneNumber": "7579202243"
    },
    {
        "state": "MANIPUR",
        "district": "TAMENGLONG",
        "phoneNumber": "9406918342"
    },
    {
        "state": "MIZORAM",
        "district": "LUNGLEI",
        "phoneNumber": "9999134200"
    },
    {
        "state": "MIZORAM",
        "district": "MAMIT",
        "phoneNumber": "9971199013"
    },
    {
        "state": "ODISHA",
        "district": "GAJAPATI",
        "phoneNumber": "9910762222"
    },
    {
        "state": "RAJASTHAN",
        "district": "ALWAR",
        "phoneNumber": "8285031515"
    },
    {
        "state": "RAJASTHAN",
        "district": "BARMER",
        "phoneNumber": "7085481617"
    },
    {
        "state": "RAJASTHAN",
        "district": "BHARATPUR",
        "phoneNumber": "9717647809"
    },
    {
        "state": "RAJASTHAN",
        "district": "BUNDI",
        "phoneNumber": "9899737259"
    },
    {
        "state": "RAJASTHAN",
        "district": "JAISALMER",
        "phoneNumber": "9414515477"
    },
    {
        "state": "RAJASTHAN",
        "district": "UDAIPUR",
        "phoneNumber": "9868131805"
    },
    {
        "state": "SIKKIM",
        "district": "GYALSHING",
        "phoneNumber": "9999694504"
    },
    {
        "state": "SIKKIM",
        "district": "NAMCHI",
        "phoneNumber": "8800772499"
    },
    {
        "state": "SIKKIM",
        "district": "SORENG",
        "phoneNumber": "9434741997"
    },
    {
        "state": "TAMIL NADU",
        "district": "KARUR",
        "phoneNumber": "9437006857"
    },
    {
        "state": "TAMIL NADU",
        "district": "TIRUNELVELI",
        "phoneNumber": "9789854235"
    },
    {
        "state": "TAMIL NADU",
        "district": "TUTICORIN",
        "phoneNumber": "9496891180"
    },
    {
        "state": "TAMIL NADU",
        "district": "VELLORE",
        "phoneNumber": "9962426243"
    },
    {
        "state": "TELANGANA",
        "district": "NIRMAL",
        "phoneNumber": "9676276808"
    },
    {
        "state": "UTTAR PRADESH",
        "district": "BAHRAICH",
        "phoneNumber": "8178680543"
    },
    {
        "state": "UTTAR PRADESH",
        "district": "BALRAMPUR",
        "phoneNumber": "7233866266"
    },
    {
        "state": "UTTAR PRADESH",
        "district": "BARABANKI",
        "phoneNumber": "8414942600"
    },
    {
        "state": "UTTAR PRADESH",
        "district": "BAREILLY",
        "phoneNumber": "9969298423"
    },
    {
        "state": "UTTAR PRADESH",
        "district": "BASTI",
        "phoneNumber": "9013853902"
    },
    {
        "state": "UTTAR PRADESH",
        "district": "BIJNOR",
        "phoneNumber": "8595954852"
    },
    {
        "state": "UTTAR PRADESH",
        "district": "DEORIA",
        "phoneNumber": "9910487467"
    },
    {
        "state": "UTTAR PRADESH",
        "district": "FATEHPUR",
        "phoneNumber": "9198020212"
    },
    {
        "state": "UTTAR PRADESH",
        "district": "GHAZIPUR",
        "phoneNumber": "7860165622"
    },
    {
        "state": "UTTAR PRADESH",
        "district": "GONDA",
        "phoneNumber": "7389973000"
    },
    {
        "state": "UTTAR PRADESH",
        "district": "HARDOI",
        "phoneNumber": "9530400165"
    },
    {
        "state": "UTTAR PRADESH",
        "district": "JAUNPUR",
        "phoneNumber": "9811900152"
    },
    {
        "state": "UTTAR PRADESH",
        "district": "KASGANJ",
        "phoneNumber": "8577092800"
    },
    {
        "state": "UTTAR PRADESH",
        "district": "KHERI",
        "phoneNumber": "9421220083"
    },
    {
        "state": "UTTAR PRADESH",
        "district": "PILIBHIT",
        "phoneNumber": "7233866266"
    },
    {
        "state": "UTTAR PRADESH",
        "district": "PRATAPGARH",
        "phoneNumber": "9463837820"
    },
    {
        "state": "UTTAR PRADESH",
        "district": "RAMPUR",
        "phoneNumber": "9868173450"
    },
    {
        "state": "UTTAR PRADESH",
        "district": "SANT KABIR NAGAR",
        "phoneNumber": "9794907786"
    },
    {
        "state": "UTTAR PRADESH",
        "district": "SIDDHARTHNAGAR",
        "phoneNumber": "8650000503"
    },
    {
        "state": "UTTARAKHAND",
        "district": "HARIDWAR",
        "phoneNumber": "8650020003"
    },
    {
        "state": "UTTARAKHAND",
        "district": "UDHAM SINGH NAGAR",
        "phoneNumber": "9654350200"
    },
    {
        "state": "WEST BENGAL",
        "district": "ALIPURDUAR",
        "phoneNumber": "8974053226"
    },
    {
        "state": "WEST BENGAL",
        "district": "BIRBHUM",
        "phoneNumber": "9818765005"
    },
    {
        "state": "WEST BENGAL",
        "district": "MALDAH",
        "phoneNumber": "9968592509"
    },
    {
        "state": "WEST BENGAL",
        "district": "MEDINIPUR WEST",
        "phoneNumber": "7024145665"
    },
    {
        "state": "WEST BENGAL",
        "district": "MURSHIDABAD",
        "phoneNumber": "7506660190"
    },
    {
        "state": "WEST BENGAL",
        "district": "SOUTH 24 PARGANAS",
        "phoneNumber": "9717735600"
    },
    {
        "state": "WEST BENGAL",
        "district": "UTTAR DINAJPUR",
        "phoneNumber": "7980849063"
    }
];

const DISTRICT_ALIASES = new Map([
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

const districtCandidates = (value) => {
    const raw = String(value || "");
    const candidates = [
        raw,
        raw.replace(/\s*\([^)]*\)\s*/g, " ").trim(),
        ...Array.from(raw.matchAll(/\(([^)]*)\)/g), (match) => match[1]),
    ]
        .map(normalizeName)
        .filter(Boolean);

    return new Set(
        candidates
            .flatMap((candidate) => [
                candidate,
                DISTRICT_ALIASES.get(candidate),
            ])
            .filter(Boolean)
    );
};

const normalizePhone = (value) => {
    const digits = String(value || "").trim().replace(/\D/g, "");
    return digits.length > 10 && digits.length <= 15
        ? digits.slice(-10)
        : digits;
};

const decryptStoredValue = async (value, privateKey) => {
    if (!value) return null;
    const stored = String(value);
    if (!stored.startsWith("eyJ") && !stored.startsWith("forge:")) {
        return stored.trim();
    }
    return decryptStringWithPrivateKey(stored, privateKey);
};

const filterConflictingMobileTargets = (targets, conflictingPhones) => {
    const safeTargets = [];
    let skippedCount = 0;
    for (const target of targets) {
        if (conflictingPhones.has(target.phoneNumber)) {
            skippedCount += 1;
            continue;
        }
        safeTargets.push(target);
    }
    return { safeTargets, skippedCount };
};

module.exports = {
    async up(queryInterface, Sequelize) {
        const publicKey = process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY;
        const privateKey =
            process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY;
        if (!publicKey || !privateKey) {
            throw new Error(
                "Both CPO login credential encryption keys must be configured"
            );
        }
        if (MOBILE_BY_DISTRICT.length !== EXPECTED_MOBILE_MAPPINGS) {
            throw new Error("The embedded CPO mobile mapping is incomplete");
        }

        const transaction = await queryInterface.sequelize.transaction();
        try {
            const roles = await queryInterface.sequelize.query(
                'SELECT "Id" FROM "roles" WHERE "name" = :name OR "label" = :label',
                {
                    replacements: {
                        name: "CPO",
                        label: "Central Prabhari Officer",
                    },
                    type: Sequelize.QueryTypes.SELECT,
                    transaction,
                }
            );
            if (roles.length !== 1) {
                throw new Error("CPO role is missing or ambiguous");
            }

            const states = await queryInterface.sequelize.query(
                'SELECT "Id", "name" FROM "states"',
                { type: Sequelize.QueryTypes.SELECT, transaction }
            );
            const districts = await queryInterface.sequelize.query(
                'SELECT "Id", "name", "stateId" FROM "districts"',
                { type: Sequelize.QueryTypes.SELECT, transaction }
            );
            const markerUsers = await queryInterface.sequelize.query(
                `SELECT "Id", "stateId", "districtId", "phoneNumber",
                        "username", "tokenVersion"
                 FROM "users"
                 WHERE "roleId" = :roleId
                   AND "nodelOfficerName" = :marker`,
                {
                    replacements: {
                        roleId: roles[0].Id,
                        marker: CPO_MARKER,
                    },
                    type: Sequelize.QueryTypes.SELECT,
                    transaction,
                }
            );
            if (markerUsers.length !== EXPECTED_CPO_USERS) {
                throw new Error(
                    `Expected ${EXPECTED_CPO_USERS} marked CPO users; found ${markerUsers.length}`
                );
            }

            const usersByDistrict = new Map();
            for (const user of markerUsers) {
                const key = `${user.stateId}|${user.districtId}`;
                if (usersByDistrict.has(key)) {
                    throw new Error(
                        "More than one marked CPO user exists for a district"
                    );
                }
                usersByDistrict.set(key, user);
            }

            const targets = [];
            const seenDistricts = new Set();
            for (const mapping of MOBILE_BY_DISTRICT) {
                const stateMatches = states.filter(
                    (state) =>
                        normalizeName(state.name) ===
                        normalizeName(mapping.state)
                );
                if (stateMatches.length !== 1) {
                    throw new Error(
                        `CPO state does not map uniquely: ${mapping.state}`
                    );
                }
                const state = stateMatches[0];
                const districtNames = districtCandidates(mapping.district);
                const districtMatches = districts.filter(
                    (district) =>
                        String(district.stateId) === String(state.Id) &&
                        districtNames.has(normalizeName(district.name))
                );
                if (districtMatches.length !== 1) {
                    throw new Error(
                        `CPO district does not map uniquely: ${mapping.district}`
                    );
                }

                const district = districtMatches[0];
                const districtKey = `${state.Id}|${district.Id}`;
                if (seenDistricts.has(districtKey)) {
                    throw new Error("Duplicate district in CPO mobile mapping");
                }
                seenDistricts.add(districtKey);

                const user = usersByDistrict.get(districtKey);
                if (!user) {
                    throw new Error(
                        `No marked CPO user found for district ${mapping.district}`
                    );
                }
                targets.push({ user, phoneNumber: mapping.phoneNumber });
            }

            const mappedPhones = new Set(
                targets.map((target) => target.phoneNumber)
            );
            const markerUserIds = markerUsers.map((user) => user.Id);
            const otherUsers = await queryInterface.sequelize.query(
                `SELECT "Id", "phoneNumber"
                 FROM "users"
                 WHERE "Id" NOT IN (:markerUserIds)
                   AND COALESCE("isActive", FALSE) = TRUE
                   AND COALESCE("isDeleted", 0) = 0
                   AND "phoneNumber" IS NOT NULL`,
                {
                    replacements: { markerUserIds },
                    type: Sequelize.QueryTypes.SELECT,
                    transaction,
                }
            );
            const conflictingPhones = new Set();
            for (const user of otherUsers) {
                const phoneNumber = normalizePhone(
                    await decryptStoredValue(user.phoneNumber, privateKey)
                );
                if (mappedPhones.has(phoneNumber)) {
                    conflictingPhones.add(phoneNumber);
                }
            }
            const { safeTargets, skippedCount } =
                filterConflictingMobileTargets(targets, conflictingPhones);

            const updates = [];
            for (const { user, phoneNumber } of safeTargets) {
                const currentPhone = normalizePhone(
                    await decryptStoredValue(user.phoneNumber, privateKey)
                );
                const currentUsername = normalizePhone(
                    await decryptStoredValue(user.username, privateKey)
                );
                const values = { updatedAt: new Date() };
                if (currentPhone !== phoneNumber) {
                    values.phoneNumber = await encryptStringWithPublicKey(
                        phoneNumber,
                        publicKey
                    );
                    values.tokenVersion =
                        Number(user.tokenVersion || 1) + 1;
                }
                if (currentUsername !== phoneNumber) {
                    values.username = await encryptStringWithPublicKey(
                        phoneNumber,
                        publicKey
                    );
                }
                if (Object.keys(values).length > 1) {
                    updates.push({ userId: user.Id, values });
                }
            }

            for (const update of updates) {
                await queryInterface.bulkUpdate(
                    "users",
                    update.values,
                    { Id: update.userId },
                    { transaction }
                );
            }
            await transaction.commit();
            console.info(
                `CPO mobile migration updated ${updates.length} user records; skipped ${skippedCount} records with existing active-user phone conflicts`
            );
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    },

    async down() {
        throw new Error(
            "CPO mobile-number sync is irreversible; restore the prior user fields from a database backup if needed"
        );
    },
    districtCandidates,
    filterConflictingMobileTargets,
};
