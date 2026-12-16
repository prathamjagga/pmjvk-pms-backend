"use strict";

require("dotenv").config();

const bcrypt = require("bcryptjs");
const {
    decryptStringWithPrivateKey,
    encryptStringWithPublicKey,
} = require("../utils/crypto");
const { districtCandidates } = require("./20261214130000-sync-final-cpo-contacts-and-projects");
const { buildUpdatedHistory, checkContextualPassword } = require("../utils/passwordPolicy");

const CPO_MARKER = "CPO Appointment Order 09.12.2026";
const EXPECTED_CONTACT_COUNT = 82;
const PASSWORD_ENV_NAME = "CPO_USERS_RESET_PASSWORD";
const CONTACTS = [
    [
        "ARUNACHAL PRADESH",
        "KRA DAADI",
        "Keshav Kumar",
        "Director",
        "Earth Sciences",
        "9990022874",
        "keshav.kr76@nic.in"
    ],
    [
        "ARUNACHAL PRADESH",
        "LONGDING",
        "Mitali Namchoom",
        "Director",
        "Consumer Affairs",
        "8132882155",
        "dirbis-ca@gov.in"
    ],
    [
        "ARUNACHAL PRADESH",
        "NAMSAI",
        "Jacintha Lazarus",
        "Executive Director",
        "Food & Public Distribution",
        "9612875683",
        "edsouth.fci@gov.in"
    ],
    [
        "BIHAR",
        "ARARIA",
        "Balamurugan D",
        "Joint Secretary",
        "Corporate Affairs",
        "9472660011",
        "jsdpiit.bd@gov.in; jsbd-mca@gov.in"
    ],
    [
        "BIHAR",
        "DARBHANGA",
        "Saket Kumar",
        "Joint Secretary",
        "Department of Commerce",
        "9939344444",
        "pradeepk.jha@nic.in"
    ],
    [
        "BIHAR",
        "KISHANGANJ",
        "M Ramachandrudu",
        "Joint Secretary",
        "Ministry of Minority Affairs",
        "7250687373",
        "js-pmjvk@gov.in"
    ],
    [
        "BIHAR",
        "KATIHAR",
        "Nishtha Tiwari",
        "CEO, Development and Welfare Board for Denotified Nomadic and Seminomadic Communities (DWBDNCs)",
        "Social Justice & Empowerment",
        "7588181614",
        "dwbdnc-msje@gov.in"
    ],
    [
        "BIHAR",
        "PURNIA",
        "Divesh Sehara",
        "Joint Secretary",
        "Financial Services",
        "8544044341",
        "jsinsurance-dfs@gov.in"
    ],
    [
        "HIMACHAL PRADESH",
        "CHAMBA",
        "Pradeep Kumar Agrawal",
        "Joint Secretary",
        "Water Resources, River Development and Ganga Rejuvenation",
        "9463837820",
        "jsrd-dowr@gov.in"
    ],
    [
        "JHARKHAND",
        "GUMLA",
        "Amit Satija",
        "Joint Secretary",
        "Department of Expenditure",
        "8510065555",
        "jsx@nic.in"
    ],
    [
        "JHARKHAND",
        "SIMDEGA",
        "Vijay Ranjan Singh",
        "Chairperson & MD",
        "Economic Affairs",
        "9968666886",
        "cmd@spmcil.com"
    ],
    [
        "JHARKHAND",
        "DEOGHAR",
        "Bhuvnesh Pratap Singh",
        "Deputy Secretary",
        "Promotion of Industry and Internal Trade",
        "7762843006",
        "bhuvneshp.singh@ias.nic.in"
    ],
    [
        "JHARKHAND",
        "GARHWA",
        "Vipul Goel",
        "Joint Secretary",
        "Micro, Small & Medium Enterprises",
        "9717636891",
        "js.ari@nic.in"
    ],
    [
        "JHARKHAND",
        "GIRIDIH",
        "Harsh Mangla",
        "Joint Secretary",
        "Health & Family Welfare",
        "8084980808",
        "officeofjshm-mohfw@gov.in; harsh.mangla@ias.nic.in"
    ],
    [
        "JHARKHAND",
        "HAZARIBAGH",
        "Premjit Lal",
        "Executive Director, India Trade Promotion Orgn (ITPO)",
        "Commerce",
        "9868217057",
        "editpo@itpo.gov.in; edoffice@itpo.gov.in"
    ],
    [
        "JHARKHAND",
        "KHUNTI",
        "Ashutosh Jain",
        "CMD, National Handicapped Fin & Dev Corpn (NHFDC)",
        "Empowerment of Persons with Disabilities",
        "9560095520",
        "nhfdc97@gmail.com"
    ],
    [
        "JHARKHAND",
        "LOHARDAGA",
        "Ajay Kumar Nema",
        "Joint Secretary",
        "Justice",
        "9868898877",
        "js.ecourts-doj@gov.in"
    ],
    [
        "KARNATAKA",
        "RAICHUR",
        "Ujjwal Kumar Ghosh",
        "Joint Secretary",
        "Commerce",
        "7338525461",
        "js-ftsa@commerce.gov.in"
    ],
    [
        "KARNATAKA",
        "BIDAR",
        "Adarsh K R Urs",
        "Director",
        "Space",
        "9611688829",
        "adarsh@isro.gov.in"
    ],
    [
        "KARNATAKA",
        "UTTARA KANNADA",
        "K M Praphullachandra Sharma",
        "Joint Secretary",
        "Higher Education",
        "9717024206",
        "jsic.edu@gov.in"
    ],
    [
        "KARNATAKA",
        "VIJAYAPURA",
        "K V Tirumala",
        "Director",
        "Defence",
        "9663433699",
        "tirumala.kv@nic.in"
    ],
    [
        "KARNATAKA",
        "GADAG",
        "C. Shikha",
        "Joint Secretary",
        "Department of Food and Public Distribution",
        "9480724754",
        "ceo-dwbdnc@gov.in"
    ],
    [
        "KARNATAKA",
        "HAVERI",
        "Dipti Aditya Kanade",
        "Joint Secretary",
        "Department of Space, Bengaluru",
        "8022172210",
        "jsinsurance-dfs@gov.in"
    ],
    [
        "KARNATAKA",
        "KOPPAL",
        "Gurneet Tej",
        "Joint Secretary",
        "Department for Promotion of Industry & Internal Trade",
        "9449042481",
        "jsrd-dowr@gov.in"
    ],
    [
        "KARNATAKA",
        "TUMAKURU",
        "Ekroop Caur",
        "Joint Secretary",
        "Department of Expenditure",
        "9880798979",
        "js.pfc2.doe@gov.in"
    ],
    [
        "KARNATAKA",
        "YADGIR",
        "Vinodkumar Nanukuttan",
        "Chairperson, Mormugao Port Trust (MPT)",
        "Ports, Shipping and Waterways",
        "7219622235",
        "chairman@mptgoa.gov.in"
    ],
    [
        "KARNATAKA",
        "CHITRADURGA",
        "Priyanka Mary Francis",
        "Director, National Gallery of Modern Arts",
        "Culture",
        "9900901984",
        "ngma.bengaluru@gmail.com"
    ],
    [
        "KERALA",
        "KOZHIKODE",
        "Saurabh Jain",
        "Joint Secretary",
        "D/o Health & Family Welfare",
        "9412054118",
        "officeofjshm-mohfw@gov.in"
    ],
    [
        "MAHARASHTRA",
        "HINGOLI",
        "Nidhi Choudhari",
        "Deputy Secretary",
        "Culture",
        "7045660911",
        "ngma.mumbai@gmail.com; vnnidhi@gmail.com"
    ],
    [
        "MAHARASHTRA",
        "YAVATMAL",
        "Pallavi Prashant Holkar",
        "Director",
        "Culture",
        "8380074037",
        "pallaviph@cag.gov.in"
    ],
    [
        "MAHARASHTRA",
        "Chhatrapati Sambhaji Nagar (AURANGABAD)",
        "Chinmay Pundlikrao Gotmare",
        "Joint Secretary",
        "Department of Agriculture & Farmers Welfare",
        "8259903001",
        "chinmay.gotmare@gov.in"
    ],
    [
        "MAHARASHTRA",
        "AMRAVATI",
        "Pravin Laxminarayan Agrawal",
        "Joint Secretary",
        "Ex-Servicemen Welfare",
        "9402588888",
        "dir.cet-coop@gov.in"
    ],
    [
        "MANIPUR",
        "CHANDEL",
        "Devesh Deval",
        "Joint Secretary",
        "Food Processing Industries",
        "9910926978",
        "deves.deval@nic.in; mofpi-js@gov.in"
    ],
    [
        "MANIPUR",
        "CHURACHANDPUR",
        "Ganesh Nagarajan",
        "Deputy Secretary",
        "Tribal Affairs",
        "7579202243",
        "ganeshnagarajan.ifs@gov.in"
    ],
    [
        "MANIPUR",
        "TAMENGLONG",
        "Kulveer Singh Yadav",
        "Joint Secretary",
        "M/o Mines",
        "9406918342",
        "jspolicy-mines@gov.in"
    ],
    [
        "MIZORAM",
        "MAMIT",
        "Padmini Singla",
        "Joint Secretary",
        "Textiles",
        "9971199013",
        "singla.padmini@gov.in"
    ],
    [
        "MIZORAM",
        "LUNGLEI",
        "Geetika Sharma",
        "Deputy Secretary",
        "Mines",
        "9999134200",
        "geetika.sharma@gov.in"
    ],
    [
        "ODISHA",
        "GAJAPATI",
        "Ritu Sharma",
        "Joint Secretary",
        "Health & Family Welfare",
        "9910762222",
        "jsrs.mohfw@gov.in"
    ],
    [
        "RAJASTHAN",
        "JAISALMER",
        "Teli Ashutosh",
        "Joint Secretary",
        "Labour and Employment",
        "9414515477",
        "ashutosh.pednekar@gov.in"
    ],
    [
        "RAJASTHAN",
        "BARMER",
        "Shyam Lal Poonia",
        "Director",
        "Housing and Urban Affairs",
        "7085481617",
        "slp-mohua@gov.in"
    ],
    [
        "RAJASTHAN",
        "BUNDI",
        "Ashish Gupta",
        "Jt Director",
        "Higher Education",
        "9899737259",
        "ashish.gupta@nta.ac.in"
    ],
    [
        "RAJASTHAN",
        "UDAIPUR",
        "Subhash Chandra Karol",
        "Director",
        "Promotion of Industry and Internal Trade",
        "9868131805",
        "sc.karol@nic.in"
    ],
    [
        "RAJASTHAN",
        "ALWAR",
        "Satyanarain Gupta",
        "Joint Secretary",
        "Home Affairs",
        "8285031515",
        "jssm.nat@natgrid.gov.in"
    ],
    [
        "RAJASTHAN",
        "BHARATPUR",
        "Sushil Kumar Singh",
        "Chairperson, Deendayal Port Trust, Kandla",
        "Ports, Shipping and Waterways",
        "9717647809",
        "jsesw@nic.in"
    ],
    [
        "SIKKIM",
        "SORENG",
        "Prabhakar",
        "Joint Secretary",
        "Health and Family Welfare",
        "9434741997",
        "prabhakar.35@nic.in; jsp-mohfw@gov.in"
    ],
    [
        "SIKKIM",
        "NAMCHI",
        "Grace Lalrindiki Pachuau",
        "Deputy Secretary",
        "Urban Development",
        "9790155142",
        "pachuau.grace@ias.nic.in"
    ],
    [
        "SIKKIM",
        "GYALSHING",
        "Abhijit Phukon",
        "Joint Secretary",
        "Agriculture & Farmers Welfare",
        "9999694504",
        "chairman@deendayalport.gov.in"
    ],
    [
        "TAMIL NADU",
        "TENKASI",
        "Sravan Kumar Jatavath",
        "Deputy Secretary",
        "Minority Affairs",
        "9498950555",
        "dspmjvk-mma@gov.in"
    ],
    [
        "TAMIL NADU",
        "TIRUNELVELI",
        "Nazeem Ahmed A",
        "Director",
        "Minority Affairs",
        "9789854235",
        "nazeemahmed@ord.gov.in"
    ],
    [
        "TAMIL NADU",
        "VELLORE",
        "V S Arvind",
        "Director",
        "Skill Development & Entrepreneurship",
        "9962426243",
        "vs.arvind@gov.in"
    ],
    [
        "TAMIL NADU",
        "TUTICORIN",
        "Venkatesapathy S",
        "Joint Secretary",
        "Ministry of Ports, Shipping and Waterways",
        "9496891180",
        "js-shipping@gov.in"
    ],
    [
        "TAMIL NADU",
        "KARUR",
        "M Muthukumar",
        "Director (Finance), Bhartiya Nabhikiya Vidyut Nigam Ltd. (BHAVINI)",
        "Atomic Energy",
        "9437006857",
        "bhavini@bhavini.in"
    ],
    [
        "TELANGANA",
        "NIRMAL",
        "Shilpa Rao Tanugula",
        "Director",
        "Information & Broadcasting",
        "9676276808",
        "shilpa.rao@gov.in"
    ],
    [
        "TELANGANA",
        "ADILABAD",
        "Tamboli Ayyaj Fakirbhai",
        "Executive Director, Insurance Reg & Dev Auth (IR&DA)",
        "Financial Services",
        "9425263400",
        "irda@irdai.gov.in"
    ],
    [
        "UTTAR PRADESH",
        "BAHRAICH",
        "Alok Tiwari",
        "Joint Secretary",
        "Economic Affairs",
        "8178680543",
        "alok.tiwari2007@gov.in"
    ],
    [
        "UTTAR PRADESH",
        "BALRAMPUR",
        "Kajal",
        "Joint Secretary",
        "Promotion for Industry & internal trade",
        "7233866266",
        "js-kajal@gov.in"
    ],
    [
        "UTTAR PRADESH",
        "FATEHPUR",
        "Aditi Singh",
        "Joint Secretary",
        "Rural Development",
        "9198020212",
        "jsit-mord@nic.in"
    ],
    [
        "UTTAR PRADESH",
        "SIDDHARTHNAGAR",
        "Pankaj Kumar",
        "Joint Secretary",
        "Power",
        "8650000503",
        "jstrans-mop@gov.in"
    ],
    [
        "UTTAR PRADESH",
        "BARABANKI",
        "Shakti Kant Singh",
        "Director",
        "Rural Development",
        "8414942600",
        "shaktikant.singh@gov.in"
    ],
    [
        "UTTAR PRADESH",
        "BAREILLY",
        "Atul Kumar",
        "Director",
        "Investment and Public Asset Management",
        "9969298423",
        "atulkumar@incometax.gov.in"
    ],
    [
        "UTTAR PRADESH",
        "BASTI",
        "Aashwita Lal",
        "Director",
        "NITI Aayog",
        "9013853902",
        "aashwita.160497.cbdt@nic.in"
    ],
    [
        "UTTAR PRADESH",
        "BIJNOR",
        "Vipul Singhal",
        "Director",
        "Ports, Shipping and Waterways",
        "8595954852",
        "dir1-psw@gov.in"
    ],
    [
        "UTTAR PRADESH",
        "DEORIA",
        "Anshoo Pandey",
        "Director",
        "Mines",
        "9910487467",
        "anshoo.pandey@gov.in"
    ],
    [
        "UTTAR PRADESH",
        "GHAZIPUR",
        "Vijay Kumar Goel",
        "Director",
        "Development of North Eastern Region",
        "7860165622",
        "goelvijay.17@gov.in"
    ],
    [
        "UTTAR PRADESH",
        "GONDA",
        "Pratima Singh",
        "Director",
        "Promotion of Industry and Internal Trade",
        "7389973000",
        "pratima.bansal@gov.in"
    ],
    [
        "UTTAR PRADESH",
        "HARDOI",
        "Kajal Singh",
        "Director",
        "Social Justice & Empowerment",
        "9530400165",
        "ka-singh@gov.in"
    ],
    [
        "UTTAR PRADESH",
        "JAUNPUR",
        "Shweta Kumar",
        "Director",
        "Environment, Forest & Climate Change",
        "9811900152",
        "shweta.r@nic.in"
    ],
    [
        "UTTAR PRADESH",
        "KASGANJ",
        "Vageesh Tiwari",
        "Director",
        "Electronics & Information Technology",
        "8577092800",
        "director-meity@meity.gov.in"
    ],
    [
        "UTTAR PRADESH",
        "KHERI",
        "Sardendu Kumar Pandey",
        "Director",
        "Administrative Reforms & Public Grievances",
        "9421220083",
        "sk.pandey31@gov.in"
    ],
    [
        "UTTAR PRADESH",
        "RAMPUR",
        "Rajesh Kumar Sahu",
        "Director",
        "Housing and Urban Affairs",
        "9868173450",
        "rajesh.sahu@nic.in"
    ],
    [
        "UTTAR PRADESH",
        "SANT KABIR NAGAR",
        "Jasvinder Singh",
        "Director",
        "AYUSH",
        "9794907786",
        "jasvindersingh@ord.gov.in"
    ],
    [
        "UTTAR PRADESH",
        "PRATAPGARH",
        "Pradeep Kumar Agarwal",
        "Joint Secretary",
        "Department of Water Resources, River Development & Ganga Rejuvenation",
        "9463837820",
        "jsrd-dowr@gov.in"
    ],
    [
        "UTTAR PRADESH",
        "PILIBHIT",
        "S Tejaswi Naik",
        "Joint Secretary",
        "Labour & Employment",
        "9165471777",
        "js-socialsecurity@gov.in"
    ],
    [
        "UTTARAKHAND",
        "HARIDWAR",
        "D Senthil Pandiyan",
        "Joint Secretary",
        "Department of Drinking Water & Sanitation",
        "8650020003",
        "dsenthil@ias.nic.in; js@moes.gov.in"
    ],
    [
        "UTTARAKHAND",
        "UDHAM SINGH NAGAR",
        "Radhika Jha",
        "Joint Secretary",
        "Women & Child Development",
        "9654350200",
        "bh-poshan.mowcd@gov.in"
    ],
    [
        "WEST BENGAL",
        "BIRBHUM",
        "Shyam Kumar",
        "Director",
        "Land Resources",
        "9818765005",
        "shyamkumar.dad@gov.in"
    ],
    [
        "WEST BENGAL",
        "MALDAH",
        "Varun Bhardwaj",
        "Director",
        "Higher Education",
        "9968592509",
        "varun.bhardwaj@nic.in"
    ],
    [
        "WEST BENGAL",
        "MEDINIPUR WEST",
        "Mukesh Kumar",
        "Director",
        "Cooperation",
        "7024145665",
        "dir.cet-coop@gov.in"
    ],
    [
        "WEST BENGAL",
        "SOUTH 24 PARGANAS",
        "Vipin Pal Singh",
        "Director",
        "Housing and Urban Affairs",
        "9717735600",
        "vipin.singh17@gov.in"
    ],
    [
        "WEST BENGAL",
        "ALIPURDUAR",
        "Pradeep Kumar Jha",
        "Joint Secretary",
        "Ministry of Housing and Urban Affairs",
        "8974053226",
        "pradeepk.jha@nic.in"
    ],
    [
        "WEST BENGAL",
        "MURSHIDABAD",
        "J Saravanan",
        "Financial Advisor, Khadi and Village Industries Commission (KVIC)",
        "Micro, Small & Medium Enterprises",
        "7506660190",
        "fa.kvic@gov.in"
    ],
    [
        "WEST BENGAL",
        "UTTAR DINAJPUR",
        "C. Murugan",
        "Joint Secretary",
        "Road Transport & Highways",
        "7980849063",
        "c.murugan@nic.in"
    ]
];
const PASSWORD_HISTORY_UPDATE_SQL = `UPDATE "users"
    SET "passwordHistory" = CAST(:passwordHistory AS JSONB)
    WHERE "Id" = :userId`;

const normalizeName = (value) =>
    String(value || "")
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "");

const splitName = (name) => {
    const parts = String(name).trim().split(/\s+/).filter(Boolean);
    return {
        firstName: parts[0] || "",
        lastName: parts.length > 1 ? parts.slice(1).join(" ") : "",
    };
};

const parseEmails = (value) =>
    String(value || "")
        .split(/[;,]/)
        .map((email) => email.trim())
        .filter(Boolean);

const serializePasswordHistory = (history) =>
    JSON.stringify(Array.isArray(history) ? history : []);

const validateEmbeddedData = () => {
    if (CONTACTS.length !== EXPECTED_CONTACT_COUNT) {
        throw new Error(
            `Expected ${EXPECTED_CONTACT_COUNT} CPO contact rows; found ${CONTACTS.length}`
        );
    }

    const districts = new Set();
    const phones = new Set();

    for (const contact of CONTACTS) {
        const [state, district, name, designation, department, phoneNumber, email] =
            contact;
        if (
            !state ||
            !district ||
            !name ||
            !designation ||
            !department ||
            !phoneNumber ||
            !email
        ) {
            throw new Error("CPO contact data contains an incomplete profile");
        }
        if (!/^\d{10}$/.test(String(phoneNumber))) {
            throw new Error("CPO contact data contains an invalid mobile number");
        }

        const districtKey = `${normalizeName(state)}|${normalizeName(district)}`;
        if (districts.has(districtKey)) {
            throw new Error("CPO contact data contains a duplicate district");
        }
        districts.add(districtKey);

        if (!parseEmails(email)[0]) {
            throw new Error("CPO contact data contains a missing email");
        }
        phones.add(String(phoneNumber));
    }

    return {
        contactCount: CONTACTS.length,
        uniquePhoneCount: phones.size,
    };
};

const resolveContactLocation = (contact, states, districts) => {
    const [stateName, districtName] = contact;
    const matchingStates = states.filter(
        (state) => normalizeName(state.name) === normalizeName(stateName)
    );
    if (matchingStates.length !== 1) {
        throw new Error(`CPO state does not map uniquely: ${stateName}`);
    }

    const state = matchingStates[0];
    const districtNames = districtCandidates(districtName);
    const matchingDistricts = districts.filter(
        (district) =>
            String(district.stateId) === String(state.Id) &&
            districtNames.has(normalizeName(district.name))
    );
    if (matchingDistricts.length !== 1) {
        throw new Error(`CPO district does not map uniquely: ${districtName}`);
    }

    return { state, district: matchingDistricts[0] };
};

const getUserName = (user) =>
    user.name || [user.firstName, user.lastName].filter(Boolean).join(" ");

const normalizePhone = (value) => {
    const digits = String(value || "").replace(/\D/g, "");
    return digits.length > 10 && digits.length <= 15
        ? digits.slice(-10)
        : digits;
};

const planKeshavDuplicateCleanup = (users, keeperLocation) => {
    const matches = users.filter(
        (user) => normalizeName(getUserName(user)) === "KESHAVKUMAR"
    );
    if (matches.length === 0) {
        return { keeperId: null, duplicateIds: [] };
    }

    let keepers = matches.filter(
        (user) =>
            String(user.stateId) === String(keeperLocation.state.Id) &&
            String(user.districtId) === String(keeperLocation.district.Id)
    );
    const markedKeepers = keepers.filter(
        (user) => user.nodelOfficerName === CPO_MARKER
    );
    if (markedKeepers.length) {
        keepers = markedKeepers;
    }
    if (keepers.length > 1) {
        const activeAccounts = keepers.filter((user) => user.isActive === true);
        if (activeAccounts.length === 1) {
            keepers = activeAccounts;
        } else {
            const candidates = activeAccounts.length
                ? activeAccounts
                : keepers;
            const accountsWithPhone = candidates.filter(
                (user) => user.phoneNumber
            );
            if (accountsWithPhone.length === 1) {
                keepers = accountsWithPhone;
            }
        }
    }
    if (keepers.length !== 1) {
        throw new Error(
            "Keshav Kumar CPO accounts do not identify exactly one account in the workbook district"
        );
    }

    const keeper = keepers[0];
    return {
        keeperId: keeper.Id,
        duplicateIds: matches
            .filter((user) => user.Id !== keeper.Id)
            .map((user) => user.Id),
    };
};

const decryptStoredValue = async (value, privateKey) => {
    if (!value) return null;
    const stored = String(value);
    if (!stored.startsWith("eyJ") && !stored.startsWith("forge:")) {
        return stored.trim();
    }
    return decryptStringWithPrivateKey(stored, privateKey);
};

const findConflictingTargetPhones = async (users, targetPhones, privateKey) => {
    const conflicts = new Set();
    for (const user of users) {
        const [phoneNumber, username] = await Promise.all([
            decryptStoredValue(user.phoneNumber, privateKey),
            decryptStoredValue(user.username, privateKey),
        ]);
        for (const value of [phoneNumber, username]) {
            const phone = normalizePhone(value);
            if (targetPhones.has(phone)) conflicts.add(phone);
        }
    }
    return conflicts;
};

const validateResetPassword = () => {
    const password = process.env[PASSWORD_ENV_NAME];
    if (!password || password.length < 8) {
        throw new Error(
            `${PASSWORD_ENV_NAME} must be set to a password with at least 8 characters`
        );
    }

    const contextualError = checkContextualPassword(password, null);
    if (contextualError) {
        throw new Error(`${PASSWORD_ENV_NAME} does not meet the password policy`);
    }
    return password;
};

module.exports = {
    async up(queryInterface, Sequelize) {
        validateEmbeddedData();
        const password = validateResetPassword();
        const publicKey = process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY;
        const privateKey = process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY;
        if (!publicKey || !privateKey) {
            throw new Error(
                "Both login credential encryption keys must be configured for the CPO profile migration"
            );
        }

        const transaction = await queryInterface.sequelize.transaction();
        try {
            const userTable = await queryInterface.describeTable("users");
            if (!userTable.department) {
                await queryInterface.addColumn(
                    "users",
                    "department",
                    { type: Sequelize.TEXT, allowNull: true },
                    { transaction }
                );
            }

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
            const roleId = roles[0].Id;

            const states = await queryInterface.sequelize.query(
                'SELECT "Id", "name" FROM "states"',
                { type: Sequelize.QueryTypes.SELECT, transaction }
            );
            const districts = await queryInterface.sequelize.query(
                'SELECT "Id", "name", "stateId" FROM "districts"',
                { type: Sequelize.QueryTypes.SELECT, transaction }
            );
            const cpoUsers = await queryInterface.sequelize.query(
                `SELECT "Id", "name", "firstName", "lastName",
                        "stateId", "districtId", "phoneNumber", "username",
                        "email", "passwordHash", "passwordHistory",
                        "tokenVersion", "isActive", "nodelOfficerName"
                 FROM "users"
                 WHERE "roleId" = :roleId
                   AND COALESCE("isDeleted", 0) = 0`,
                {
                    replacements: { roleId },
                    type: Sequelize.QueryTypes.SELECT,
                    transaction,
                }
            );

            const keshavContact = CONTACTS.find(
                (contact) => normalizeName(contact[2]) === "KESHAVKUMAR"
            );
            if (!keshavContact) {
                throw new Error("Keshav Kumar is missing from the CPO contact data");
            }
            const keshavLocation = resolveContactLocation(
                keshavContact,
                states,
                districts
            );
            const duplicatePlan = planKeshavDuplicateCleanup(
                cpoUsers,
                keshavLocation
            );
            const duplicateIds = new Set(duplicatePlan.duplicateIds);
            const remainingUsers = cpoUsers.filter(
                (user) =>
                    user.nodelOfficerName === CPO_MARKER &&
                    !duplicateIds.has(user.Id)
            );
            if (
                duplicatePlan.keeperId &&
                !remainingUsers.some((user) => user.Id === duplicatePlan.keeperId)
            ) {
                const keeper = cpoUsers.find(
                    (user) => user.Id === duplicatePlan.keeperId
                );
                if (keeper) remainingUsers.push(keeper);
            }
            if (remainingUsers.length !== EXPECTED_CONTACT_COUNT) {
                throw new Error(
                    `Expected ${EXPECTED_CONTACT_COUNT} existing CPO accounts after duplicate cleanup; found ${remainingUsers.length}`
                );
            }

            const usersByDistrict = new Map();
            for (const user of remainingUsers) {
                const key = `${user.stateId}|${user.districtId}`;
                if (usersByDistrict.has(key)) {
                    throw new Error("More than one CPO account exists for a district");
                }
                usersByDistrict.set(key, user);
            }

            const resolvedContacts = CONTACTS.map((contact) => {
                const location = resolveContactLocation(
                    contact,
                    states,
                    districts
                );
                const key = `${location.state.Id}|${location.district.Id}`;
                const user = usersByDistrict.get(key);
                if (!user) {
                    throw new Error(
                        `No existing CPO account maps to district ${contact[1]}`
                    );
                }
                return { contact, location, user };
            });
            if (resolvedContacts.length !== remainingUsers.length) {
                throw new Error("CPO contacts do not map one-to-one to existing accounts");
            }

            const managedIds = [
                ...remainingUsers.map((user) => user.Id),
                ...duplicateIds,
            ];
            const otherUsers = await queryInterface.sequelize.query(
                `SELECT "Id", "phoneNumber", "username"
                 FROM "users"
                 WHERE "Id" NOT IN (:managedIds)
                   AND COALESCE("isDeleted", 0) = 0
                   AND ("phoneNumber" IS NOT NULL OR "username" IS NOT NULL)`,
                {
                    replacements: { managedIds },
                    type: Sequelize.QueryTypes.SELECT,
                    transaction,
                }
            );
            const targetPhones = new Set(
                CONTACTS.map((contact) => String(contact[5]))
            );
            const conflictingPhones = await findConflictingTargetPhones(
                otherUsers,
                targetPhones,
                privateKey
            );

            const now = new Date();
            let skippedPhoneUpdateCount = 0;
            for (const duplicateId of duplicateIds) {
                const duplicate = cpoUsers.find(
                    (user) => user.Id === duplicateId
                );
                await queryInterface.bulkUpdate(
                    "users",
                    {
                        isActive: false,
                        isDeleted: 1,
                        status: 0,
                        tokenVersion: Number(duplicate.tokenVersion || 1) + 1,
                        updatedAt: now,
                    },
                    { Id: duplicateId },
                    { transaction }
                );
            }

            for (const { contact, location, user } of resolvedContacts) {
                const [
                    ,
                    ,
                    name,
                    designation,
                    department,
                    phoneNumber,
                    rawEmail,
                ] = contact;
                const { firstName, lastName } = splitName(name);
                const emails = parseEmails(rawEmail);
                const previousHistory = Array.isArray(user.passwordHistory)
                    ? user.passwordHistory
                    : [];
                const passwordHistory = user.passwordHash?.startsWith("$2")
                    ? buildUpdatedHistory(user.passwordHash, previousHistory)
                    : previousHistory.slice(0, 5);
                const passwordHash = await bcrypt.hash(password, 10);
                const values = {
                    firstName,
                    lastName,
                    name,
                    designation,
                    department,
                    email: await encryptStringWithPublicKey(
                        emails[0],
                        publicKey
                    ),
                    alternateEmailId:
                        emails.length > 1
                            ? await encryptStringWithPublicKey(
                                  emails.slice(1).join("; "),
                                  publicKey
                              )
                            : null,
                    stateId: location.state.Id,
                    districtId: location.district.Id,
                    nodelOfficerName: CPO_MARKER,
                    passwordHash,
                    tokenVersion: Number(user.tokenVersion || 1) + 1,
                    updatedAt: now,
                };
                if (conflictingPhones.has(String(phoneNumber))) {
                    skippedPhoneUpdateCount += 1;
                } else {
                    values.username = await encryptStringWithPublicKey(
                        phoneNumber,
                        publicKey
                    );
                    values.phoneNumber = await encryptStringWithPublicKey(
                        phoneNumber,
                        publicKey
                    );
                }

                await queryInterface.bulkUpdate(
                    "users",
                    values,
                    { Id: user.Id },
                    { transaction }
                );
                await queryInterface.sequelize.query(
                    PASSWORD_HISTORY_UPDATE_SQL,
                    {
                        replacements: {
                            passwordHistory:
                                serializePasswordHistory(passwordHistory),
                            userId: user.Id,
                        },
                        transaction,
                    }
                );
            }

            await transaction.commit();
            console.info(
                `CPO profile migration updated ${resolvedContacts.length} existing accounts and deactivated ${duplicateIds.size} duplicate account(s); skipped ${skippedPhoneUpdateCount} phone update(s) due to conflicts`
            );
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    },

    async down() {
        throw new Error(
            "CPO contact and password updates are irreversible; restore the prior user data from a database backup"
        );
    },

    validateEmbeddedData,
    planKeshavDuplicateCleanup,
    resolveContactLocation,
    findConflictingTargetPhones,
    serializePasswordHistory,
    PASSWORD_HISTORY_UPDATE_SQL,
    CONTACTS,
    normalizeName,
    splitName,
    parseEmails,
    validateResetPassword,
};
