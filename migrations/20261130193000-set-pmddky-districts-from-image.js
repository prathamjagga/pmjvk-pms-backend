"use strict";

const DISTRICT_NAMES = [
  "Alluri Sitharama Raju",
  "Anantapur",
  "Annamayya",
  "Sri Sathya Sai",
  "Anjaw",
  "Charaideo",
  "Dima Hasao",
  "Sribhumi",
  "Banka",
  "Darbhanga",
  "Gaya",
  "Kishanganj",
  "Madhubani",
  "Nawada",
  "Siwan",
  "Dantewada",
  "Jashpur",
  "Korba",
  "South Goa",
  "Chhota Udaipur",
  "Dohad",
  "Kachchh",
  "Panch Mahals",
  "Nuh",
  "Bilaspur",
  "Baramulla",
  "Kishtwar",
  "Simdega",
  "West Singhbhum",
  "Chikkaballapura",
  "Chitradurga",
  "Gadag",
  "Haveri",
  "Koppal",
  "Tumakuru",
  "Kannur",
  "Kasaragod",
  "Kozhikode",
  "Alirajpur",
  "Anuppur",
  "Dindori",
  "Niwari",
  "Shahdol",
  "Sidhi",
  "Tikamgarh",
  "Umaria",
  "Beed",
  "Chandrapur",
  "Chhatrapati Sambhajinagar",
  "Dhule",
  "Gadchiroli",
  "Nanded",
  "Palghar",
  "Raigad",
  "Yavatmal",
  "Tamenglong",
  "West Jaintia Hills",
  "Mamit",
  "Mon",
  "Kandhamal",
  "Malkangiri",
  "Nuapada",
  "Sundargarh",
  "Fazilka",
  "Barmer",
  "Bikaner",
  "Churu",
  "Jaisalmer",
  "Jalore",
  "Jodhpur",
  "Nagaur",
  "Pali",
  "Geyzing",
  "Ramanathapuram",
  "Sivaganga",
  "Thoothukudi",
  "Virudhunagar",
  "Jangaon",
  "Jogulamba Gadwal",
  "Nagarkurnool",
  "Narayanpet",
  "North Tripura",
  "Banda",
  "Chitrakoot",
  "Hamirpur",
  "Jalaun",
  "Jhansi",
  "Lalitpur",
  "Mahoba",
  "Pratapgarh",
  "Prayagraj",
  "Shravasti",
  "Sonbhadra",
  "Unnao",
  "Almora",
  "Chamoli",
  "Alipurduar",
  "Darjeeling",
  "Jhargram",
  "Purulia",
];

const DISTRICT_NAME_ALIASES = {
  Sribhumi: "Karimganj",
  "Chhota Udaipur": "ChhotauDePur",
  Dohad: "Dahod",
  "Chhatrapati Sambhajinagar": "Aurangabad",
  Geyzing: "Gyalshing",
  Thoothukudi: "Tuticorin",
  Jangaon: "Jangoan",
};

const STATE_CODE_OVERRIDES = {
  Sribhumi: "18",
  "Chhota Udaipur": "24",
  Dohad: "24",
  Bilaspur: "2",
  "Chhatrapati Sambhajinagar": "27",
  Geyzing: "11",
  Thoothukudi: "33",
  Jangaon: "36",
  "Jogulamba Gadwal": "36",
  Nagarkurnool: "36",
  Narayanpet: "36",
  Hamirpur: "9",
  Pratapgarh: "9",
};

const normalize = (value) =>
  String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const normalizeStateCode = (value) =>
  String(value || "")
    .trim()
    .replace(/\.0$/, "");

const normalizeFlag = (value) =>
  value === null || value === undefined ? null : Number(value);

module.exports = {
  async up(queryInterface, Sequelize) {
    const districtsTable = await queryInterface.describeTable("districts");
    if (!districtsTable.isADP || !districtsTable.isPMDDKY) {
      throw new Error(
        "District program flag columns are missing; run the schema migration first"
      );
    }

    const transaction = await queryInterface.sequelize.transaction();
    try {
      const [districts, states] = await Promise.all([
        queryInterface.select(null, "districts", {
          attributes: ["Id", "name", "stateId", "isADP"],
          transaction,
        }),
        queryInterface.select(null, "states", {
          attributes: ["Id", "stateCode"],
          transaction,
        }),
      ]);
      const stateCodesById = new Map(
        states.map((state) => [
          String(state.Id),
          normalizeStateCode(state.stateCode),
        ])
      );

      const sourceNames = new Set(DISTRICT_NAMES.map(normalize));
      if (sourceNames.size !== DISTRICT_NAMES.length) {
        throw new Error("Duplicate district names in PMDDKY data");
      }

      const matchedIds = [];
      for (const sourceName of DISTRICT_NAMES) {
        const targetName = DISTRICT_NAME_ALIASES[sourceName] || sourceName;
        const expectedStateCode = STATE_CODE_OVERRIDES[sourceName];
        const matches = districts.filter((district) => {
          if (normalize(district.name) !== normalize(targetName)) return false;
          if (!expectedStateCode) return true;
          return (
            stateCodesById.get(String(district.stateId)) === expectedStateCode
          );
        });

        if (matches.length !== 1) {
          throw new Error(
            `Expected one district match for "${sourceName}", found ${matches.length}`
          );
        }
        matchedIds.push(matches[0].Id);
      }

      if (new Set(matchedIds.map(String)).size !== DISTRICT_NAMES.length) {
        throw new Error("Multiple PMDDKY names resolve to the same district row");
      }

      const adpFlagsById = new Map(
        districts.map((district) => [
          String(district.Id),
          normalizeFlag(district.isADP),
        ])
      );

      await queryInterface.bulkUpdate(
        "districts",
        { isPMDDKY: null },
        {},
        { transaction }
      );
      await queryInterface.bulkUpdate(
        "districts",
        { isPMDDKY: 1 },
        { Id: { [Sequelize.Op.in]: matchedIds } },
        { transaction }
      );

      const updatedDistricts = await queryInterface.select(null, "districts", {
        attributes: ["Id", "isADP", "isPMDDKY"],
        transaction,
      });
      const matchedIdSet = new Set(matchedIds.map(String));
      if (
        updatedDistricts.some(
          (district) =>
            normalizeFlag(district.isADP) !==
              adpFlagsById.get(String(district.Id)) ||
            (matchedIdSet.has(String(district.Id))
              ? Number(district.isPMDDKY) !== 1
              : district.isPMDDKY !== null)
        )
      ) {
        throw new Error("PMDDKY district flag verification failed");
      }

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down() {
    throw new Error(
      "District PMDDKY flag data is intentionally irreversible"
    );
  },
};
