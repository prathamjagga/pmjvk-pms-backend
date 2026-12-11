"use strict";

require("dotenv").config();

const bcrypt = require("bcryptjs");
const db = require("../models");
const { genrateUUI } = require("../utils/generateUniqueId");
const { encryptStringWithPublicKey } = require("../utils/crypto");

const OFFICERS = [
    ["ARUNACHAL PRADESH", "NAMSAI", "Jacintha Lazarus", "Executive Director"],
    ["BIHAR", "KATIHAR", "Nishtha Tiwari", "CEO"],
    ["BIHAR", "PURNIA", "Divesh Sehara", "Joint Secretary"],
    ["HIMACHAL PRADESH", "CHAMBA", "Pradeep Kumar Agrawal", "Joint Secretary"],
    ["JHARKHAND", "GARHWA", "Vipul Goel", "Joint Secretary"],
    ["JHARKHAND", "GIRIDIH", "Harsh Mangla", "Joint Secretary"],
    ["JHARKHAND", "HAZARIBAGH", "Premjit Lal", "Executive Director"],
    ["JHARKHAND", "KHUNTI", "Ashutosh Jain", "CMD"],
    ["JHARKHAND", "LOHARDAGA", "Ajay Kumar Nema", "Joint Secretary"],
    ["KARNATAKA", "YADGIR", "Vinodkumar Nanukuttan", "Chairperson"],
    ["ODISHA", "GAJAPATI", "Ritu Sharma", "Joint Secretary"],
    ["MAHARASHTRA", "AMRAVATI", "Pravin Laxminarayan Agrawal", "Joint Secretary"],
    ["RAJASTHAN", "ALWAR", "Satyanarain Gupta", "Joint Secretary"],
    ["RAJASTHAN", "BHARATPUR", "Sushil Kumar Singh", "Chairperson"],
    ["SIKKIM", "GYALSHING", "Abhijit Phukon", "Joint Secretary"],
    ["TAMIL NADU", "KARUR", "M Muthukumar", "Director Finance"],
    ["TELANGANA", "ADILABAD", "Tamboli Ayyaj Fakirbhai", "Executive Director"],
    ["UTTAR PRADESH", "PILIBHIT", "Kajal", "Joint Secretary"],
    ["WEST BENGAL", "MURSHIDABAD", "J Saravanan", "Financial Advisor"],
    ["WEST BENGAL", "UTTAR DINAJPUR", "C Murugan", "Joint Secretary"],
    ["KARNATAKA", "CHITRADURGA", "Priyanka Mary Francis", "Director"],
    ["BIHAR", "ARARIA", "Balamurugan D", "Joint Secretary"],
    ["JHARKHAND", "GUMLA", "Amit Satija", "Joint Secretary"],
    ["JHARKHAND", "SIMDEGA", "Vijay Ranjan Singh", "Chairperson and MD"],
    ["KARNATAKA", "RAICHUR", "Ujjwal Kumar Ghosh", "Joint Secretary"],
    ["MANIPUR", "CHANDEL", "Devesh Deval", "Joint Secretary"],
    ["MIZORAM", "MAMIT", "Padmini Singla", "Joint Secretary"],
    ["RAJASTHAN", "JAISALMER", "Teli Ashutosh", "Joint Secretary"],
    ["SIKKIM", "SORENG", "Prabhakar", "Joint Secretary"],
    ["UTTAR PRADESH", "BAHRAICH", "Alok Tiwari", "Joint Secretary"],
    ["UTTAR PRADESH", "BALRAMPUR", "Kajal", "Joint Secretary"],
    ["UTTAR PRADESH", "FATEHPUR", "Aditi Singh", "Joint Secretary"],
    ["UTTAR PRADESH", "SIDDHARTHNAGAR", "Pankaj Kumar", "Joint Secretary"],
    ["UTTARAKHAND", "HARIDWAR", "D Senthil Pandiyan", "Joint Secretary"],
    ["UTTARAKHAND", "UDHAM SINGH NAGAR", "Radhika Jha", "Joint Secretary"],
    ["ARUNACHAL PRADESH", "KRA DAADI", "Keshav Kumar", "Director"],
    ["ARUNACHAL PRADESH", "LONGDING", "Mitali Namchoom", "Director"],
    ["JHARKHAND", "DEOGHAR", "Bhuvnesh Pratap Singh", "Deputy Secretary"],
    ["KARNATAKA", "BIDAR", "Adarsh K R Urs", "Director"],
    ["KARNATAKA", "UTTARA KANNADA", "Vinayak Bhat", "PS to Minister of State"],
    ["KARNATAKA", "VIJAYAPURA", "K V Tirumala", "Director"],
    ["MAHARASHTRA", "HINGOLI", "Nidhi Choudhari", "Deputy Secretary"],
    ["MAHARASHTRA", "YAVATMAL", "Pallavi Prashant Holkar", "Director"],
    ["MANIPUR", "CHURACHANDPUR", "Ganesh Nagarajan", "Deputy Secretary"],
    ["MIZORAM", "LUNGLEI", "Geetika Sharma", "Deputy Secretary"],
    ["RAJASTHAN", "BARMER", "Shyam Lal Poonia", "Director"],
    ["RAJASTHAN", "BUNDI", "Ashish Gupta", "Joint Director"],
    ["RAJASTHAN", "UDAIPUR", "Subhash Chandra Karol", "Director"],
    ["SIKKIM", "NAMCHI", "Sarah Jayal Sawkmie", "Director"],
    ["TAMIL NADU", "TENKASI", "Sravan Kumar Jatavath", "Deputy Secretary"],
    ["TAMIL NADU", "TIRUNELVELI", "Nazeem Ahmed A", "Director"],
    ["TAMIL NADU", "VELLORE", "V S Arvind", "Director"],
    ["TELANGANA", "NIRMAL", "Shilpa Rao Tanugula", "Director"],
    ["UTTAR PRADESH", "BARABANKI", "Shakti Kant Singh", "Director"],
    ["UTTAR PRADESH", "BAREILLY", "Atul Kumar", "Director"],
    ["UTTAR PRADESH", "BASTI", "Aashwita Lal", "Director"],
    ["UTTAR PRADESH", "BIJNOR", "Vipul Singhal", "Director"],
    ["UTTAR PRADESH", "DEORIA", "Anshoo Pandey", "Director"],
    ["UTTAR PRADESH", "GHAZIPUR", "Vijay Kumar Goel", "Director"],
    ["UTTAR PRADESH", "GONDA", "Pratima Singh", "Director"],
    ["UTTAR PRADESH", "HARDOI", "Kajal Singh", "Director"],
    ["UTTAR PRADESH", "JAUNPUR", "Shweta Kumar", "Director"],
    ["UTTAR PRADESH", "KASGANJ", "Vageesh Tiwari", "Director"],
    ["UTTAR PRADESH", "KHERI", "Sardendu Kumar Pandey", "Director"],
    ["UTTAR PRADESH", "RAMPUR", "Rajesh Kumar Sahu", "Director"],
    ["UTTAR PRADESH", "SANT KABIR NAGAR", "Jasvinder Singh", "Director"],
    ["WEST BENGAL", "BIRBHUM", "Shyam Kumar", "Director"],
    ["WEST BENGAL", "MALDAH", "Varun Bhardwaj", "Director"],
    ["WEST BENGAL", "MEDINIPUR WEST", "Mukesh Kumar", "Director"],
    ["WEST BENGAL", "SOUTH 24 PARGANAS", "Vipin Pal Singh", "Director"],
    ["BIHAR", "DARBHANGA", "Saket Kumar", "Joint Secretary"],
    ["BIHAR", "KISHANGANJ", "M Ramachandrudu", "Joint Secretary"],
    ["KARNATAKA", "GADAG", "C Shikha", "Joint Secretary"],
    ["KARNATAKA", "HAVERI", "Dipti Aditya Kanade", "Joint Secretary"],
    ["KARNATAKA", "KOPPAL", "Gurneet Tej", "Joint Secretary"],
    ["KARNATAKA", "TUMAKURU", "Ekroop Caur", "Joint Secretary"],
    ["KERALA", "KOZHIKODE", "Saurabh Jain", "Joint Secretary"],
    ["MAHARASHTRA", "CHHATRAPATI SAMBHAJI NAGAR", "Chinmay Pundlikrao Gotmare", "Joint Secretary"],
    ["MANIPUR", "TAMENGLONG", "Kulveer Singh Yadav", "Joint Secretary"],
    ["TAMIL NADU", "TUTICORIN", "Venkatesapathy S", "Joint Secretary"],
    ["UTTAR PRADESH", "PRATAPGARH", "Pradeep Kumar Agarwal", "Joint Secretary"],
    ["WEST BENGAL", "ALIPURDUAR", "Pradeep Kumar Jha", "Joint Secretary"],
];

const normalizeName = (value) =>
    String(value || "")
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "");

const splitName = (name) => {
    const parts = String(name).trim().split(/\s+/).filter(Boolean);
    return {
        firstName: parts[0] || name,
        lastName: parts.length > 1 ? parts.slice(1).join(" ") : "",
    };
};

const usernameFor = (name, stateName, districtName) =>
    `cpo_${normalizeName(stateName)}_${normalizeName(districtName)}_${normalizeName(name)}`
        .toLowerCase();

const findState = async (stateName) => {
    const states = await db.states.findAll({
        attributes: ["Id", "name"],
    });
    const target = normalizeName(stateName);
    return states.find((state) => normalizeName(state.name) === target) || null;
};

const findDistrict = async (districtName, stateId) => {
    const districts = await db.districts.findAll({
        attributes: ["Id", "name", "stateId"],
        where: { stateId },
    });
    const target = normalizeName(districtName);
    const aliases = new Map([
        ["UTTARDINAJPUR", "UTTARDINAJPUR"],
        ["CHHATRAPATISAMBHAJINAGAR", "AURANGABAD"],
        ["TUTICORIN", "THOOTHUKUDI"],
        ["KHERI", "LAKHIMPURKHERI"],
        ["SANTKABIRNAGAR", "SANTKABEERNAGAR"],
        ["SOUTH24PARGANAS", "24PARAGANASSOUTH"],
    ]);
    const alias = aliases.get(target);
    return districts.find((district) =>
        normalizeName(district.name) === target ||
        (alias && normalizeName(district.name) === alias)
    ) || null;
};

const main = async () => {
    const run = process.argv.includes("--run");
    const password = process.env.CPO_PROVISION_PASSWORD;
    if (run && (!password || password.length < 8)) {
        throw new Error("Set CPO_PROVISION_PASSWORD with at least 8 characters");
    }
    if (new Set(OFFICERS.map((row) => `${row[0]}|${row[1]}`)).size !== 82) {
        throw new Error("The officer list must contain 82 unique state/district mappings");
    }

    const cpoRole = await db.roles.findOne({
        where: {
            [db.Sequelize.Op.or]: [
                { name: "CPO" },
                { label: "Central Prabhari Officer" },
            ],
        },
    });
    if (!cpoRole) throw new Error("CPO role is missing");

    const publicKey = process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY;
    if (run && !publicKey) throw new Error("LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY is missing");
    const passwordHash = run ? await bcrypt.hash(password, 10) : null;
    const summary = { created: 0, updated: 0, assignments: 0, missing: [] };
    const transaction = run ? await db.sequelize.transaction() : null;

    try {
        for (const [stateName, districtName, name, designation] of OFFICERS) {
            const state = await findState(stateName);
            const district = state ? await findDistrict(districtName, state.Id) : null;
            if (!state || !district) {
                summary.missing.push({ stateName, districtName, name });
                continue;
            }

            let user = await db.users.findOne({
                where: {
                    name,
                    stateId: state.Id,
                    districtId: district.Id,
                    isDeleted: { [db.Sequelize.Op.or]: [null, 0] },
                },
                transaction,
            });
            const { firstName, lastName } = splitName(name);
            const username = usernameFor(name, stateName, districtName);

            if (run) {
                await db.districts.update(
                    { isCPO: true },
                    {
                        where: { Id: district.Id, stateId: state.Id },
                        transaction,
                    }
                );

                if (user) {
                    await user.update({
                        firstName,
                        lastName,
                        designation,
                        roleId: cpoRole.Id,
                        stateId: state.Id,
                        districtId: district.Id,
                        isActive: true,
                        isDeleted: 0,
                    }, { transaction });
                    summary.updated += 1;
                } else {
                    const encryptedUsername = await encryptStringWithPublicKey(username, publicKey);
                    user = await db.users.create({
                        Id: genrateUUI(),
                        firstName,
                        lastName,
                        name,
                        designation,
                        username: encryptedUsername,
                        passwordHash,
                        roleId: cpoRole.Id,
                        stateId: state.Id,
                        districtId: district.Id,
                        isActive: true,
                        isDeleted: 0,
                        status: 1,
                    }, { transaction });
                    summary.created += 1;
                }

                const projects = await db.projects.findAll({
                    where: {
                        isPmjvk: 1,
                        stateId: state.Id,
                        districtId: district.Id,
                    },
                    attributes: ["Id"],
                    transaction,
                });
                for (const project of projects) {
                    const eligibleUnit = await db.projectUnitDetails.findOne({
                        where: {
                            projectId: project.Id,
                            isNigrani: 1,
                            [db.Sequelize.Op.and]: [
                                { droppedUnit: { [db.Sequelize.Op.or]: [null, 0] } },
                                { noOfUnitsTobedropped: { [db.Sequelize.Op.or]: [null, 0] } },
                                { isDeleted: { [db.Sequelize.Op.or]: [null, 0] } },
                            ],
                        },
                        attributes: ["Id"],
                        transaction,
                    });
                    if (!eligibleUnit) continue;
                    const [assignment, created] = await db.cpoCnoProjectAssignments.findOrCreate({
                        where: { userId: user.Id, projectId: project.Id },
                        defaults: {
                            Id: genrateUUI(),
                            userId: user.Id,
                            projectId: project.Id,
                            status: "ASSIGNED",
                            isActive: true,
                            assignedAt: new Date(),
                            remarks: "Provisioned from CPO appointment order",
                        },
                        transaction,
                    });
                    if (created) summary.assignments += 1;
                    if (!assignment.isActive || assignment.status !== "ASSIGNED") {
                        await assignment.update({ isActive: true, status: "ASSIGNED" }, { transaction });
                    }
                }
            }
        }

        if (transaction) await transaction.commit();
        console.log(JSON.stringify({ mode: run ? "run" : "dry-run", officerCount: OFFICERS.length, summary }, null, 2));
    } catch (error) {
        if (transaction) await transaction.rollback();
        throw error;
    }
};

if (require.main === module) {
    main()
        .catch((error) => {
            console.error(error.message);
            process.exitCode = 1;
        })
        .finally(async () => {
            await db.sequelize.close();
        });
}

module.exports = { OFFICERS };
