"use strict";

require("dotenv").config();

const {
    decryptStringWithPrivateKey,
    encryptStringWithPublicKey,
} = require("../utils/crypto");
const { genrateUUI } = require("../utils/generateUniqueId");

const CPO_MARKER = "CPO Appointment Order 09.12.2026";
const EXPECTED_CPO_COUNT = 82;
const EXPECTED_PROJECT_COUNT = 175;
const EXCLUDED_PROJECT_IDS = new Set(["JHOT20170271"]);
const KNOWN_CONFLICTING_MOBILE_NUMBERS = new Set(["9498950555"]);

// This client contact list contains personal information; keep this migration private.
const CONTACTS = [
    ["ARUNACHAL PRADESH", "KRA DAADI", "Keshav Kumar", "Director", "9990022874", "keshav.kr76@nic.in"],
    ["ARUNACHAL PRADESH", "LONGDING", "Mitali Namchoom", "Director", "8132882155", "dirbis-ca@gov.in"],
    ["ARUNACHAL PRADESH", "NAMSAI", "Jacintha Lazarus", "Executive Director", "9612875683", "edsouth.fci@gov.in"],
    ["BIHAR", "ARARIA", "Balamurugan D", "Joint Secretary", "9472660011", "jsdpiit.bd@gov.in; jsbd-mca@gov.in"],
    ["BIHAR", "DARBHANGA", "Saket Kumar", "Joint Secretary", "9939344444", "pradeepk.jha@nic.in"],
    ["BIHAR", "KISHANGANJ", "M Ramachandrudu", "Joint Secretary", "7250687373", "js-pmjvk@gov.in"],
    ["BIHAR", "KATIHAR", "Nishtha Tiwari", "CEO, Development and Welfare Board for Denotified Nomadic and Seminomadic Communities (DWBDNCs)", "7588181614", "dwbdnc-msje@gov.in"],
    ["BIHAR", "PURNIA", "Divesh Sehara", "Joint Secretary", "8544044341", "jsinsurance-dfs@gov.in"],
    ["HIMACHAL PRADESH", "CHAMBA", "Pradeep Kumar Agrawal", "Joint Secretary", null, "jsrd-dowr@gov.in"],
    ["JHARKHAND", "GUMLA", "Amit Satija", "Joint Secretary", "8510065555", "jsx@nic.in"],
    ["JHARKHAND", "SIMDEGA", "Vijay Ranjan Singh", "Chairperson & MD", "9968666886", "cmd@spmcil.com"],
    ["JHARKHAND", "DEOGHAR", "Bhuvnesh Pratap Singh", "Deputy Secretary", "7762843006", "bhuvneshp.singh@ias.nic.in"],
    ["JHARKHAND", "GARHWA", "Vipul Goel", "Joint Secretary", "9717636891", "js.ari@nic.in"],
    ["JHARKHAND", "GIRIDIH", "Harsh Mangla", "Joint Secretary", "8084980808", "officeofjshm-mohfw@gov.in; harsh.mangla@ias.nic.in"],
    ["JHARKHAND", "HAZARIBAGH", "Premjit Lal", "Executive Director, India Trade Promotion Orgn (ITPO)", "9868217057", "editpo@itpo.gov.in; edoffice@itpo.gov.in"],
    ["JHARKHAND", "KHUNTI", "Ashutosh Jain", "CMD, National Handicapped Fin & Dev Corpn (NHFDC)", "9560095520", "nhfdc97@gmail.com"],
    ["JHARKHAND", "LOHARDAGA", "Ajay Kumar Nema", "Joint Secretary", "9868898877", "js.ecourts-doj@gov.in"],
    ["KARNATAKA", "RAICHUR", "Ujjwal Kumar Ghosh", "Joint Secretary", "7338525461", "js-ftsa@commerce.gov.in"],
    ["KARNATAKA", "BIDAR", "Adarsh K R Urs", "Director", "9611688829", "adarsh@isro.gov.in"],
    ["KARNATAKA", "UTTARA KANNADA", "Vinayak Bhat", "PS To Minister Of State", "9985070080", "vinayak.bhat@nic.in; mosoffice-mdws@nic.in"],
    ["KARNATAKA", "VIJAYAPURA", "K V Tirumala", "Director", "9663433699", "tirumala.kv@nic.in"],
    ["KARNATAKA", "GADAG", "C. Shikha", "Joint Secretary", "9480724754", "ceo-dwbdnc@gov.in"],
    ["KARNATAKA", "HAVERI", "Dipti Aditya Kanade", "Joint Secretary", "8022172210", "jsinsurance-dfs@gov.in"],
    ["KARNATAKA", "KOPPAL", "Gurneet Tej", "Joint Secretary", "9449042481", "jsrd-dowr@gov.in"],
    ["KARNATAKA", "TUMAKURU", "Ekroop Caur", "Joint Secretary", "9880798979", "js.ari@nic.in"],
    ["KARNATAKA", "YADGIR", "Vinodkumar Nanukuttan", "Chairperson, Mormugao Port Trust (MPT)", "7219622235", "chairman@mptgoa.gov.in"],
    ["KARNATAKA", "CHITRADURGA", "Priyanka Mary Francis", "Director, National Gallery of Modern Arts", "9606196901", "ngma.bengaluru@gmail.com"],
    ["KERALA", "KOZHIKODE", "Saurabh Jain", "Joint Secretary", "9412054118", "officeofjshm-mohfw@gov.in"],
    ["MAHARASHTRA", "HINGOLI", "Nidhi Choudhari", "Deputy Secretary", "7045660911", "ngma.mumbai@gmail.com; vnnidhi@gmail.com"],
    ["MAHARASHTRA", "YAVATMAL", "Pallavi Prashant Holkar", "Director", "8380074037", "pallaviph@cag.gov.in"],
    ["MAHARASHTRA", "Chhatrapati Sambhaji Nagar (AURANGABAD)", "Chinmay Pundlikrao Gotmare", "Joint Secretary", "8259903001", "chinmay.gotmare@gov.in"],
    ["MAHARASHTRA", "AMRAVATI", "Pravin Laxminarayan Agrawal", "Joint Secretary", "9402588888", "dir.cet-coop@gov.in"],
    ["MANIPUR", "CHANDEL", "Devesh Deval", "Joint Secretary", "9910926978", "deves.deval@nic.in; mofpi-js@gov.in"],
    ["MANIPUR", "CHURACHANDPUR", "Ganesh Nagarajan", "Deputy Secretary", "7579202243", "ganeshnagarajan.ifs@gov.in"],
    ["MANIPUR", "TAMENGLONG", "Kulveer Singh Yadav", "Joint Secretary", "9406918342", "jspolicy-mines@gov.in"],
    ["MIZORAM", "MAMIT", "Padmini Singla", "Joint Secretary", "9971199013", "singla.padmini@gov.in"],
    ["MIZORAM", "LUNGLEI", "Geetika Sharma", "Deputy Secretary", "9999134200", "geetika.sharma@gov.in"],
    ["ODISHA", "GAJAPATI", "Ritu Sharma", "Joint Secretary", "9910762222", "jsrs.mohfw@gov.in"],
    ["RAJASTHAN", "JAISALMER", "Teli Ashutosh", "Joint Secretary", "9414515477", "ashutosh.pednekar@gov.in"],
    ["RAJASTHAN", "BARMER", "Shyam Lal Poonia", "Director", "7085481617", "slp-mohua@gov.in"],
    ["RAJASTHAN", "BUNDI", "Ashish Gupta", "Jt Director", "9899737259", "ashish.gupta@nta.ac.in"],
    ["RAJASTHAN", "UDAIPUR", "Subhash Chandra Karol", "Director", "9868131805", "sc.karol@nic.in"],
    ["RAJASTHAN", "ALWAR", "Satyanarain Gupta", "Joint Secretary", "8285031515", "jssm.nat@natgrid.gov.in"],
    ["RAJASTHAN", "BHARATPUR", "Sushil Kumar Singh", "Chairperson, Deendayal Port Trust, Kandla", "9717647809", "jsesw@nic.in"],
    ["SIKKIM", "SORENG", "Prabhakar", "Joint Secretary", "9434741997", "prabhakar.35@nic.in; jsp-mohfw@gov.in"],
    ["SIKKIM", "NAMCHI", "Grace Lalrindiki Pachuau", "Deputy Secretary", "9790155142", "pachuau.grace@ias.nic.in"],
    ["SIKKIM", "GYALSHING", "Abhijit Phukon", "Joint Secretary", "9999694504", "chairman@deendayalport.gov.in"],
    ["TAMIL NADU", "TENKASI", "Sravan Kumar Jatavath", "Deputy Secretary", "9498950555", "dspmjvk-mma@gov.in"],
    ["TAMIL NADU", "TIRUNELVELI", "Nazeem Ahmed A", "Director", "9789854235", "nazeemahmed@ord.gov.in"],
    ["TAMIL NADU", "VELLORE", "V S Arvind", "Director", "9962426243", "vs.arvind@gov.in"],
    ["TAMIL NADU", "TUTICORIN", "Venkatesapathy S", "Joint Secretary", "9496891180", "js-shipping@gov.in"],
    ["TAMIL NADU", "KARUR", "M Muthukumar", "Director (Finance), Bhartiya Nabhikiya Vidyut Nigam Ltd. (BHAVINI)", "9437006857", "bhavini@bhavini.in"],
    ["TELANGANA", "NIRMAL", "Shilpa Rao Tanugula", "Director", "9676276808", "shilpa.rao@gov.in"],
    ["TELANGANA", "ADILABAD", "Tamboli Ayyaj Fakirbhai", "Executive Director, Insurance Reg & Dev Auth (IR&DA)", "9425263400", "irda@irdai.gov.in"],
    ["UTTAR PRADESH", "BAHRAICH", "Alok Tiwari", "Joint Secretary", "8178680543", "alok.tiwari2007@gov.in"],
    ["UTTAR PRADESH", "BALRAMPUR", "Kajal", "Joint Secretary", "7233866266", "js-kajal@gov.in"],
    ["UTTAR PRADESH", "FATEHPUR", "Aditi Singh", "Joint Secretary", "9198020212", "jsit-mord@nic.in"],
    ["UTTAR PRADESH", "SIDDHARTHNAGAR", "Pankaj Kumar", "Joint Secretary", "8650000503", "jstrans-mop@gov.in"],
    ["UTTAR PRADESH", "BARABANKI", "Shakti Kant Singh", "Director", "8414942600", "shaktikant.singh@gov.in"],
    ["UTTAR PRADESH", "BAREILLY", "Atul Kumar", "Director", "9969298423", "atulkumar@incometax.gov.in"],
    ["UTTAR PRADESH", "BASTI", "Aashwita Lal", "Director", "9013853902", "aashwita.160497.cbdt@nic.in"],
    ["UTTAR PRADESH", "BIJNOR", "Vipul Singhal", "Director", "8595954852", "dir1-psw@gov.in"],
    ["UTTAR PRADESH", "DEORIA", "Anshoo Pandey", "Director", "9910487467", "anshoo.pandey@gov.in"],
    ["UTTAR PRADESH", "GHAZIPUR", "Vijay Kumar Goel", "Director", "7860165622", "goelvijay.17@gov.in"],
    ["UTTAR PRADESH", "GONDA", "Pratima Singh", "Director", "7389973000", "pratima.bansal@gov.in"],
    ["UTTAR PRADESH", "HARDOI", "Kajal Singh", "Director", "9530400165", "ka-singh@gov.in"],
    ["UTTAR PRADESH", "JAUNPUR", "Shweta Kumar", "Director", "9811900152", "shweta.r@nic.in"],
    ["UTTAR PRADESH", "KASGANJ", "Vageesh Tiwari", "Director", "8577092800", "director-meity@meity.gov.in"],
    ["UTTAR PRADESH", "KHERI", "Sardendu Kumar Pandey", "Director", "9421220083", "sk.pandey31@gov.in"],
    ["UTTAR PRADESH", "RAMPUR", "Rajesh Kumar Sahu", "Director", "9868173450", "rajesh.sahu@nic.in"],
    ["UTTAR PRADESH", "SANT KABIR NAGAR", "Jasvinder Singh", "Director", "9794907786", "jasvindersingh@ord.gov.in"],
    ["UTTAR PRADESH", "PRATAPGARH", "Pradeep Kumar Agarwal", "Joint Secretary", "9463837820", "jsrd-dowr@gov.in"],
    ["UTTAR PRADESH", "PILIBHIT", "S Tejaswi Naik", "Joint Secretary", "8718842411", "js-socialsecurity@gov.in"],
    ["UTTARAKHAND", "HARIDWAR", "D Senthil Pandiyan", "Joint Secretary", "8650020003", "dsenthil@ias.nic.in; js@moes.gov.in"],
    ["UTTARAKHAND", "UDHAM SINGH NAGAR", "Radhika Jha", "Joint Secretary", "9654350200", "jsrj.wcd@gov.in"],
    ["WEST BENGAL", "BIRBHUM", "Shyam Kumar", "Director", "9818765005", "shyamkumar.dad@gov.in"],
    ["WEST BENGAL", "MALDAH", "Varun Bhardwaj", "Director", "9968592509", "varun.bhardwaj@nic.in"],
    ["WEST BENGAL", "MEDINIPUR WEST", "Mukesh Kumar", "Director", "7024145665", "dir.cet-coop@gov.in"],
    ["WEST BENGAL", "SOUTH 24 PARGANAS", "Vipin Pal Singh", "Director", "9717735600", "vipin.singh17@gov.in"],
    ["WEST BENGAL", "ALIPURDUAR", "Pradeep Kumar Jha", "Joint Secretary", "8974053226", "pradeepk.jha@nic.in"],
    ["WEST BENGAL", "MURSHIDABAD", "J Saravanan", "Financial Advisor, Khadi and Village Industries Commission (KVIC)", "7506660190", "fa.kvic@gov.in"],
    ["WEST BENGAL", "UTTAR DINAJPUR", "C. Murugan", "Joint Secretary", "7980849063", "c.murugan@nic.in"],
];

const PROJECT_IDS_BY_DISTRICT = {
    "ARUNACHAL PRADESH|KRA DAADI": ["ARED20200509", "AROT20200513"],
    "ARUNACHAL PRADESH|LONGDING": ["ARED20211084", "ARDW20211085"],
    "ARUNACHAL PRADESH|NAMSAI": ["AROT20200511"],
    "BIHAR|ARARIA": ["BROT20200872", "BRHL20200915"],
    "BIHAR|DARBHANGA": ["BRED20200900", "BRED20200911", "BRED20200912"],
    "BIHAR|KATIHAR": ["BROT20200870", "BROT20200901"],
    "BIHAR|KISHANGANJ": ["BRED20190817", "BROT20200903", "BROT20200904"],
    "BIHAR|PURNIA": ["BRED20190839", "BRED20190841", "BRED20190842"],
    "HIMACHAL PRADESH|CHAMBA": ["HPED202542732"],
    "JHARKHAND|DEOGHAR": ["JHDW20200297"],
    "JHARKHAND|GARHWA": ["JHDW20200302", "JHHL20180090"],
    "JHARKHAND|GIRIDIH": ["JHDW20200298"],
    "JHARKHAND|GUMLA": ["JHDW20200296", "JHDW20200293", "JHDW20200294"],
    "JHARKHAND|HAZARIBAGH": ["JHDW20200299"],
    "JHARKHAND|KHUNTI": ["JHDW20200301"],
    "JHARKHAND|LOHARDAGA": ["JHDW20200303"],
    "JHARKHAND|SIMDEGA": ["JHDW20200300", "JHOT20170271"],
    "KARNATAKA|BIDAR": ["KAED20180770", "KAED202421355"],
    "KARNATAKA|CHITRADURGA": ["KAED202421379", "KAED20190795"],
    "KARNATAKA|GADAG": ["KAED20180757", "KAED20180758", "KAED20190808"],
    "KARNATAKA|HAVERI": ["KAED20190810", "KAED20190811", "KAIN20190776"],
    "KARNATAKA|KOPPAL": ["KAED20180207", "KAED20180106", "KAED20180107"],
    "KARNATAKA|RAICHUR": ["KAED202421397", "KAED20190813"],
    "KARNATAKA|TUMAKURU": ["KAED20180379", "KAED20200859"],
    "KARNATAKA|UTTARA KANNADA": ["KAED20190824", "KAHL20200858"],
    "KARNATAKA|VIJAYAPURA": ["KAED20180372", "KAED20190825"],
    "KARNATAKA|YADGIR": ["KAED20180377", "KAED20190828"],
    "KERALA|KOZHIKODE": ["KLHL20210179", "KLHL20210178"],
    "MAHARASHTRA|AMRAVATI": ["MHHL20210272", "MHED20210121"],
    "MAHARASHTRA|CHHATRAPATI SAMBHAJI NAGAR": ["MHED20210177"],
    "MAHARASHTRA|HINGOLI": ["MHOT20190101", "MHED20210201"],
    "MAHARASHTRA|YAVATMAL": ["MHOT20200109", "MHNS20200110"],
    "MANIPUR|CHANDEL": ["MNWC20190533", "MNED20190443"],
    "MANIPUR|CHURACHANDPUR": ["MNIN20180383", "MNIN20180384", "MNIN20180395"],
    "MANIPUR|TAMENGLONG": ["MNED20210652", "MNIN20180394", "MNED20210649"],
    "MIZORAM|LUNGLEI": ["MZSP20210118", "MZSP20210119"],
    "MIZORAM|MAMIT": ["MZED20200086", "MZSP20200093", "MZED20200087"],
    "ODISHA|GAJAPATI": ["ODED20190124", "ODED20190125"],
    "RAJASTHAN|ALWAR": ["RJED20200250", "RJHL20200355"],
    "RAJASTHAN|BARMER": ["RJED20180199", "RJED20200370"],
    "RAJASTHAN|BHARATPUR": ["RJED20180210", "RJED20200253", "RJED20180217"],
    "RAJASTHAN|BUNDI": ["RJSP20210389", "RJSP20210390", "RJSP20210392"],
    "RAJASTHAN|JAISALMER": ["RJED20200364", "RJED20200352"],
    "RAJASTHAN|UDAIPUR": ["RJED20200354", "RJED20180275"],
    "SIKKIM|GYALSHING": ["SKHL20220247", "SKED20190045"],
    "SIKKIM|NAMCHI": ["SKED202424531", "SKED20190049"],
    "SIKKIM|SORENG": ["SKED202424530", "SKHL202424536"],
    "TAMIL NADU|KARUR": ["TNHL20210058", "TNOT20220112"],
    "TAMIL NADU|TENKASI": ["TNHL20220071", "TNHL20200054", "TNHL20220072"],
    "TAMIL NADU|TIRUNELVELI": ["TNHL20220118", "TNHL20220063"],
    "TAMIL NADU|TUTICORIN": ["TNHL20220064", "TNHL20220065"],
    "TAMIL NADU|VELLORE": ["TNHL20210060", "TNHL20220117"],
    "TELANGANA|ADILABAD": ["TSED20190113", "TSED20190120", "TSED20200112"],
    "TELANGANA|NIRMAL": ["TSED20180086", "TSIN20190100"],
    "UTTAR PRADESH|BAHRAICH": ["UPDW20191915", "UPED20191773"],
    "UTTAR PRADESH|BALRAMPUR": ["UPED20191621", "UPSK20191684"],
    "UTTAR PRADESH|BARABANKI": ["UPED20212296", "UPOT20191506"],
    "UTTAR PRADESH|BAREILLY": ["UPHL20201920", "UPOT20201895"],
    "UTTAR PRADESH|BASTI": ["UPSK20212293", "UPED20222318"],
    "UTTAR PRADESH|BIJNOR": ["UPSK20191677", "UPED20191770"],
    "UTTAR PRADESH|DEORIA": ["UPSK20202031", "UPED20222323", "UPED20222325"],
    "UTTAR PRADESH|FATEHPUR": ["UPOT20191508"],
    "UTTAR PRADESH|GHAZIPUR": ["UPDW20191925", "UPDW20191926", "UPWC20191595"],
    "UTTAR PRADESH|GONDA": ["UPED20212298", "UPOT20191608", "UPOT20201892"],
    "UTTAR PRADESH|HARDOI": ["UPSK20212292"],
    "UTTAR PRADESH|JAUNPUR": ["UPSK20222319"],
    "UTTAR PRADESH|KASGANJ": ["UPSK20191674", "UPOT20201893"],
    "UTTAR PRADESH|KHERI": ["UPSK20191682"],
    "UTTAR PRADESH|PILIBHIT": ["UPSK20191678", "UPED20202034"],
    "UTTAR PRADESH|PRATAPGARH": ["UPED20201966", "UPED20201910", "UPSK20191688"],
    "UTTAR PRADESH|RAMPUR": ["UPOT20212259", "UPED20202035"],
    "UTTAR PRADESH|SANT KABIR NAGAR": ["UPSK20191517", "UPED20191617"],
    "UTTAR PRADESH|SIDDHARTHNAGAR": ["UPSK20191687", "UPDW20191953", "UPDW20191956"],
    "UTTARAKHAND|HARIDWAR": ["UKHL20200153", "UKSK20190132", "UKHL20200154"],
    "UTTARAKHAND|UDHAM SINGH NAGAR": ["UKED20200151", "UKED20200149", "UKDW20190135"],
    "WEST BENGAL|ALIPURDUAR": ["WBED20205352", "WBED20205307"],
    "WEST BENGAL|BIRBHUM": ["WBED20205348", "WBED20205350"],
    "WEST BENGAL|MALDAH": ["WBED20205339", "WBED20205338"],
    "WEST BENGAL|MEDINIPUR WEST": ["WBED20205330", "WBED20205308"],
    "WEST BENGAL|MURSHIDABAD": ["WBED20205337", "WBED20205336", "WBED20205379"],
    "WEST BENGAL|SOUTH 24 PARGANAS": ["WBED20205324", "WBED20205325", "WBED20205323"],
    "WEST BENGAL|UTTAR DINAJPUR": ["WBED20205373", "WBED20205322"],
};

const normalizeName = (value) =>
    String(value || "")
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "");

const aliases = new Map([
    ["CHHATRAPATISAMBHAJINAGAR", "AURANGABAD"],
    ["TUTICORIN", "THOOTHUKUDI"],
    ["KHERI", "LAKHIMPURKHERI"],
    ["SANTKABIRNAGAR", "SANTKABEERNAGAR"],
    ["SOUTH24PARGANAS", "24PARAGANASSOUTH"],
]);

const districtCandidates = (districtName) => {
    const raw = String(districtName || "");
    const candidates = [
        raw,
        raw.replace(/\s*\([^)]*\)\s*/g, " ").trim(),
        ...Array.from(raw.matchAll(/\(([^)]*)\)/g), (match) => match[1]),
    ].map(normalizeName).filter(Boolean);
    return new Set(candidates.flatMap((candidate) => [
        candidate,
        aliases.get(candidate),
    ]).filter(Boolean));
};

const districtKey = (state, district) =>
    `${normalizeName(state)}|${normalizeName(
        String(district || "").replace(/\s*\([^)]*\)\s*/g, " ").trim()
    )}`;

const PROJECTS_BY_NORMALIZED_DISTRICT = new Map(
    Object.entries(PROJECT_IDS_BY_DISTRICT).map(([key, projectIds]) => {
        const [state, district] = key.split("|");
        return [districtKey(state, district), projectIds];
    })
);

const validateEmbeddedData = () => {
    if (CONTACTS.length !== EXPECTED_CPO_COUNT) {
        throw new Error("Embedded final CPO contact list must contain 82 officers");
    }
    const contactsByDistrict = new Map();
    const seenPhones = new Set();
    for (const [state, district, name, designation, phone, email] of CONTACTS) {
        const key = districtKey(state, district);
        if (contactsByDistrict.has(key)) {
            throw new Error("Embedded final CPO contact list contains a duplicate district");
        }
        if (!name || !designation || !email) {
            throw new Error("Embedded final CPO contact record is incomplete");
        }
        if (phone !== null && !/^\d{10}$/.test(phone)) {
            throw new Error("Embedded final CPO contact list contains an invalid mobile number");
        }
        if (phone && seenPhones.has(phone)) {
            throw new Error("Embedded final CPO contact list contains a duplicate mobile number");
        }
        if (phone) seenPhones.add(phone);
        contactsByDistrict.set(key, { state, district, name, designation, phone, email });
    }
    const contactsWithoutPhone = CONTACTS.filter((contact) => !contact[4]);
    if (
        contactsWithoutPhone.length !== 1 ||
        districtKey(contactsWithoutPhone[0][0], contactsWithoutPhone[0][1]) !==
            districtKey("HIMACHAL PRADESH", "CHAMBA") ||
        !CONTACTS.some(
            (contact) =>
                districtKey(contact[0], contact[1]) ===
                    districtKey("UTTAR PRADESH", "PRATAPGARH") &&
                Boolean(contact[4])
        )
    ) {
        throw new Error("Final CPO duplicate-mobile handling does not match the approved district selection");
    }
    const projectCount = Object.values(PROJECT_IDS_BY_DISTRICT)
        .reduce((count, projectIds) => count + projectIds.length, 0);
    const uniqueProjectIds = new Set(
        Object.values(PROJECT_IDS_BY_DISTRICT).flat()
    );
    if (
        PROJECTS_BY_NORMALIZED_DISTRICT.size !== EXPECTED_CPO_COUNT ||
        projectCount !== EXPECTED_PROJECT_COUNT ||
        uniqueProjectIds.size !== EXPECTED_PROJECT_COUNT ||
        [...EXCLUDED_PROJECT_IDS].some((projectId) => !uniqueProjectIds.has(projectId))
    ) {
        throw new Error("Embedded final CPO project list is incomplete or contains duplicates");
    }
    for (const key of contactsByDistrict.keys()) {
        if (!PROJECTS_BY_NORMALIZED_DISTRICT.has(key)) {
            throw new Error("A final CPO district has no project mapping");
        }
    }
    for (const key of PROJECTS_BY_NORMALIZED_DISTRICT.keys()) {
        if (!contactsByDistrict.has(key)) {
            throw new Error("A final project district has no CPO contact mapping");
        }
    }
    return {
        contactCount: contactsByDistrict.size,
        projectCount,
        uniquePhoneCount: seenPhones.size,
    };
};

const shouldExcludeProjectFromCpoAssignments = (projectId, isPmjvk) =>
    EXCLUDED_PROJECT_IDS.has(projectId) || Number(isPmjvk) !== 1;

const projectMatchesDistrict = (project, location) =>
    String(project.stateId) === String(location.state.Id) &&
    String(project.districtId) === String(location.district.Id);

const splitName = (name) => {
    const parts = String(name).trim().split(/\s+/).filter(Boolean);
    return {
        firstName: parts[0] || "",
        lastName: parts.length > 1 ? parts.slice(1).join(" ") : "",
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

const normalizePhone = (value) => {
    const digits = String(value || "").replace(/\D/g, "");
    return digits.length > 10 && digits.length <= 15
        ? digits.slice(-10)
        : digits;
};

const filterConflictingMobileContacts = (
    contacts,
    conflictingPhones = KNOWN_CONFLICTING_MOBILE_NUMBERS
) => {
    let skippedCount = 0;
    const safeContacts = contacts.map((contact) => {
        const phoneNumber = contact[4];
        if (!phoneNumber || !conflictingPhones.has(normalizePhone(phoneNumber))) {
            return contact;
        }
        skippedCount += 1;
        return [...contact.slice(0, 4), null, contact[5]];
    });
    return { safeContacts, skippedCount };
};

module.exports = {
    async up(queryInterface, Sequelize) {
        const publicKey = process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY;
        const privateKey = process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY;
        if (!publicKey || !privateKey) {
            throw new Error(
                "Both login credential encryption keys must be configured for the CPO sync migration"
            );
        }
        validateEmbeddedData();

        const transaction = await queryInterface.sequelize.transaction();
        try {
            const roles = await queryInterface.sequelize.query(
                'SELECT "Id" FROM "roles" WHERE "name" = :name OR "label" = :label',
                {
                    replacements: { name: "CPO", label: "Central Prabhari Officer" },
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
                'SELECT "Id", "name", "stateId", "isCPO" FROM "districts"',
                { type: Sequelize.QueryTypes.SELECT, transaction }
            );
            const cohortUsers = await queryInterface.sequelize.query(
                `SELECT "Id", "stateId", "districtId", "phoneNumber", "username",
                        "tokenVersion"
                 FROM "users"
                 WHERE "roleId" = :roleId
                   AND "nodelOfficerName" = :marker
                   AND COALESCE("isDeleted", 0) = 0`,
                {
                    replacements: { roleId, marker: CPO_MARKER },
                    type: Sequelize.QueryTypes.SELECT,
                    transaction,
                }
            );
            if (cohortUsers.length !== EXPECTED_CPO_COUNT) {
                throw new Error(
                    `Expected 82 active CPO cohort accounts; found ${cohortUsers.length}`
                );
            }

            const usersByDistrict = new Map();
            for (const user of cohortUsers) {
                const key = `${user.stateId}|${user.districtId}`;
                if (usersByDistrict.has(key)) {
                    throw new Error("More than one CPO cohort account exists for a district");
                }
                usersByDistrict.set(key, user);
            }

            const locationsByDistrict = new Map();
            for (const contact of CONTACTS) {
                const [stateName, districtName] = contact;
                const matchingStates = states.filter(
                    (state) => normalizeName(state.name) === normalizeName(stateName)
                );
                if (matchingStates.length !== 1) {
                    throw new Error(`CPO state does not map uniquely: ${stateName}`);
                }
                const state = matchingStates[0];
                const candidates = districtCandidates(districtName);
                const matchingDistricts = districts.filter(
                    (district) =>
                        String(district.stateId) === String(state.Id) &&
                        candidates.has(normalizeName(district.name))
                );
                if (matchingDistricts.length !== 1) {
                    throw new Error(`CPO district does not map uniquely: ${districtName}`);
                }
                const district = matchingDistricts[0];
                const key = `${state.Id}|${district.Id}`;
                if (locationsByDistrict.has(key)) {
                    throw new Error("Final CPO contacts contain a duplicate mapped district");
                }
                const user = usersByDistrict.get(key);
                if (!user) {
                    throw new Error(`No provisioned CPO account exists for district ${districtName}`);
                }
                locationsByDistrict.set(key, { state, district, user });
            }
            if (locationsByDistrict.size !== EXPECTED_CPO_COUNT) {
                throw new Error("The final list does not map one-to-one to CPO accounts");
            }

            const phoneOwners = new Set(
                CONTACTS.map((contact) => contact[4]).filter(Boolean)
            );
            const cohortIds = cohortUsers.map((user) => user.Id);
            const otherUsers = await queryInterface.sequelize.query(
                `SELECT "Id", "phoneNumber"
                 FROM "users"
                 WHERE "Id" NOT IN (:cohortIds)
                   AND COALESCE("isActive", FALSE) = TRUE
                   AND COALESCE("isDeleted", 0) = 0
                   AND "phoneNumber" IS NOT NULL`,
                {
                    replacements: { cohortIds },
                    type: Sequelize.QueryTypes.SELECT,
                    transaction,
                }
            );
            const conflictingPhones = new Set(KNOWN_CONFLICTING_MOBILE_NUMBERS);
            for (const user of otherUsers) {
                const phone = normalizePhone(
                    await decryptStoredValue(user.phoneNumber, privateKey)
                );
                if (phoneOwners.has(phone)) {
                    conflictingPhones.add(phone);
                }
            }
            const { safeContacts, skippedCount } =
                filterConflictingMobileContacts(CONTACTS, conflictingPhones);
            if (skippedCount > 0) {
                console.warn(
                    `Skipped mobile assignment for ${skippedCount} CPO account(s) because the number is already used by another active user`
                );
            }

            const projectIds = Object.values(PROJECT_IDS_BY_DISTRICT).flat();
            const projects = await queryInterface.sequelize.query(
                `SELECT p."Id", p."projectUniqueId", p."stateId", p."districtId",
                        p."isPmjvk",
                        EXISTS (
                          SELECT 1
                          FROM "projectUnitDetails" pud
                          WHERE pud."projectId" = p."Id"
                            AND pud."isNigrani" = 1
                            AND COALESCE(pud."isDeleted", 0) = 0
                            AND COALESCE(pud."droppedUnit", 0) <= 0
                            AND COALESCE(pud."noOfUnitsTobedropped", 0) <= 0
                        ) AS "hasEligibleUnit"
                 FROM "projects" p
                 WHERE p."projectUniqueId" IN (:projectIds)`,
                {
                    replacements: { projectIds },
                    type: Sequelize.QueryTypes.SELECT,
                    transaction,
                }
            );
            if (projects.length !== EXPECTED_PROJECT_COUNT) {
                throw new Error(
                    `Expected 175 client projects to map uniquely; found ${projects.length}`
                );
            }
            const projectsByIdentifier = new Map();
            for (const project of projects) {
                const key = String(project.projectUniqueId);
                if (projectsByIdentifier.has(key)) {
                    throw new Error("A client project ID maps to multiple database projects");
                }
                projectsByIdentifier.set(key, project);
            }

            const plannedAssignments = [];
            let excludedProjectCount = 0;
            for (const [stateName, districtName] of CONTACTS) {
                const location = [...locationsByDistrict.values()].find(
                    ({ state, district }) =>
                        normalizeName(state.name) === normalizeName(stateName) &&
                        districtCandidates(districtName).has(normalizeName(district.name))
                );
                if (!location) {
                    throw new Error(`Resolved district disappeared from CPO plan: ${districtName}`);
                }
                const districtProjectIds =
                    PROJECTS_BY_NORMALIZED_DISTRICT.get(
                        districtKey(stateName, districtName)
                    );
                if (!districtProjectIds) {
                    throw new Error(`CPO district has no client project list: ${districtName}`);
                }
                for (const projectId of districtProjectIds) {
                    const project = projectsByIdentifier.get(projectId);
                    if (!project) {
                        throw new Error(`Client project does not map uniquely: ${projectId}`);
                    }
                    if (!projectMatchesDistrict(project, location)) {
                        excludedProjectCount += 1;
                        continue;
                    }
                    if (
                        shouldExcludeProjectFromCpoAssignments(
                            projectId,
                            project.isPmjvk
                        )
                    ) {
                        excludedProjectCount += 1;
                        continue;
                    }
                    if (!project.hasEligibleUnit) {
                        throw new Error(
                            `Client project has no eligible Nigrani unit: ${projectId}`
                        );
                    }
                    plannedAssignments.push({
                        userId: location.user.Id,
                        projectId: project.Id,
                    });
                }
            }
            if (excludedProjectCount > 0) {
                console.warn(
                    `Excluded ${excludedProjectCount} client-listed project(s) from CPO assignments because they are excluded, not marked PMJVK, or mapped to a different district`
                );
            }

            const desiredPairs = new Set(
                plannedAssignments.map(({ userId, projectId }) => `${userId}|${projectId}`)
            );
            const currentAssignments = await queryInterface.sequelize.query(
                `SELECT "Id", "userId", "projectId", "isActive", "status"
                 FROM "cpo_cno_project_assignments"
                 WHERE "userId" IN (:cohortIds)`,
                {
                    replacements: { cohortIds },
                    type: Sequelize.QueryTypes.SELECT,
                    transaction,
                }
            );
            const activePairs = new Set();
            for (const assignment of currentAssignments) {
                if (assignment.isActive && assignment.status === "ASSIGNED") {
                    const pair = `${assignment.userId}|${assignment.projectId}`;
                    if (activePairs.has(pair)) {
                        throw new Error("Duplicate active CPO project assignment exists");
                    }
                    activePairs.add(pair);
                }
            }

            const now = new Date();
            for (const [stateName, districtName, name, designation, phoneNumber, email] of safeContacts) {
                const location = [...locationsByDistrict.values()].find(
                    ({ state, district }) =>
                        normalizeName(state.name) === normalizeName(stateName) &&
                        districtCandidates(districtName).has(normalizeName(district.name))
                );
                const user = location.user;
                const { firstName, lastName } = splitName(name);
                const currentPhone = normalizePhone(
                    await decryptStoredValue(user.phoneNumber, privateKey)
                );
                const currentUsername = normalizePhone(
                    await decryptStoredValue(user.username, privateKey)
                );
                const changedCredentials =
                    currentPhone !== (phoneNumber || "") ||
                    currentUsername !== (phoneNumber || "");
                await queryInterface.bulkUpdate(
                    "users",
                    {
                        firstName,
                        lastName,
                        name,
                        designation,
                        email,
                        username: phoneNumber
                            ? await encryptStringWithPublicKey(phoneNumber, publicKey)
                            : null,
                        phoneNumber: phoneNumber
                            ? await encryptStringWithPublicKey(phoneNumber, publicKey)
                            : null,
                        tokenVersion:
                            Number(user.tokenVersion || 1) + (changedCredentials ? 1 : 0),
                        roleId,
                        stateId: location.state.Id,
                        districtId: location.district.Id,
                        isActive: true,
                        isDeleted: 0,
                        status: 1,
                        updatedAt: now,
                    },
                    { Id: user.Id },
                    { transaction }
                );
                await queryInterface.bulkUpdate(
                    "districts",
                    { isCPO: true },
                    { Id: location.district.Id },
                    { transaction }
                );
            }

            for (const assignment of currentAssignments) {
                const pair = `${assignment.userId}|${assignment.projectId}`;
                if (assignment.isActive && assignment.status === "ASSIGNED" && !desiredPairs.has(pair)) {
                    await queryInterface.bulkUpdate(
                        "cpo_cno_project_assignments",
                        {
                            isActive: false,
                            status: "DEALLOCATED",
                            remarks: "Deallocated by final CPO district/project sync",
                            updatedAt: now,
                        },
                        { Id: assignment.Id },
                        { transaction }
                    );
                }
            }

            for (const planned of plannedAssignments) {
                const pair = `${planned.userId}|${planned.projectId}`;
                const existing = currentAssignments.filter(
                    (assignment) =>
                        assignment.userId === planned.userId &&
                        assignment.projectId === planned.projectId
                );
                const active = existing.find(
                    (assignment) => assignment.isActive && assignment.status === "ASSIGNED"
                );
                if (active) continue;
                const reusable = existing.find((assignment) => !assignment.isActive);
                if (reusable) {
                    await queryInterface.bulkUpdate(
                        "cpo_cno_project_assignments",
                        {
                            status: "ASSIGNED",
                            isActive: true,
                            assignedAt: now,
                            remarks: "Synced from final client CPO project list",
                            updatedAt: now,
                        },
                        { Id: reusable.Id },
                        { transaction }
                    );
                    continue;
                }
                if (activePairs.has(pair)) {
                    throw new Error("CPO assignment state changed while applying the migration");
                }
                await queryInterface.bulkInsert(
                    "cpo_cno_project_assignments",
                    [{
                        Id: genrateUUI(),
                        userId: planned.userId,
                        projectId: planned.projectId,
                        assignedBy: null,
                        status: "ASSIGNED",
                        isActive: true,
                        assignedAt: now,
                        remarks: "Synced from final client CPO project list",
                        createdAt: now,
                        updatedAt: now,
                    }],
                    { transaction }
                );
            }

            await transaction.commit();
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    },

    async down() {
        throw new Error(
            "This CPO client-data sync is irreversible; restore users and assignments from a database backup"
        );
    },

    validateEmbeddedData,
    districtCandidates,
    districtKey,
    filterConflictingMobileContacts,
    EXCLUDED_PROJECT_IDS,
    shouldExcludeProjectFromCpoAssignments,
    projectMatchesDistrict,
};
