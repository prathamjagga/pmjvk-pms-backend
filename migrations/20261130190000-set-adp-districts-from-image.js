"use strict";

const DISTRICT_NAMES = [
  "Alluri Sitharamaraju",
  "Parvathipuram Manyam",
  "Y.S.R. Kadapa",
  "Namsai",
  "Baksa",
  "Barpeta",
  "Darrang",
  "Dhubri",
  "Goalpara",
  "Hailakandi",
  "Udalguri",
  "Araria",
  "Aurangabad",
  "Banka",
  "Begusarai",
  "Gaya",
  "Jamui",
  "Katihar",
  "Khagaria",
  "Muzaffarpur",
  "Nawada",
  "Purnia",
  "Sheikhpura",
  "Sitamarhi",
  "Bastar",
  "Bijapur",
  "Dakshin Bastar Dantewada",
  "Kanker",
  "Kondagaon",
  "Korba",
  "Mahasamund",
  "Narayanpur",
  "Rajnandgaon",
  "Sukma",
  "Dahod",
  "Narmada",
  "Nuh",
  "Chamba",
  "Baramulla",
  "Kupwara",
  "Bokaro",
  "Chatra",
  "Dumka",
  "East Singhbhum",
  "Garhwa",
  "Giridih",
  "Godda",
  "Gumla",
  "Hazaribagh",
  "Khunti",
  "Latehar",
  "Lohardaga",
  "Pakur",
  "Palamu",
  "Ramgarh",
  "Ranchi",
  "Sahibganj",
  "Simdega",
  "West Singhbhum",
  "Raichur",
  "Yadgir",
  "Wayanad",
  "Barwani",
  "Chhatarpur",
  "Damoh",
  "Guna",
  "Khandwa",
  "Rajgarh",
  "Singrauli",
  "Vidisha",
  "Gadchiroli",
  "Nandurbar",
  "Osmanabad",
  "Washim",
  "Chandel",
  "Ri-Bhoi",
  "Mamit",
  "Kiphire",
  "Balangir",
  "Dhenkanal",
  "Gajapati",
  "Kalahandi",
  "Kandhamal",
  "Koraput",
  "Malkangiri",
  "Nabarangpur",
  "Nuapada",
  "Rayagada",
  "Ferozepur",
  "Moga",
  "Baran",
  "Dholpur",
  "Jaisalmer",
  "Karauli",
  "Sirohi",
  "Sorang",
  "Ramanathapuram",
  "Virudhunagar",
  "Bhadradri Kothagudem",
  "Jayashankar Bhupalpally",
  "Kumuram Bheem Asifabad",
  "Dhalai",
  "Bahraich",
  "Balrampur",
  "Chandauli",
  "Chitrakoot",
  "Fatehpur",
  "Shravasti",
  "Siddharthnagar",
  "Sonbhadra",
  "Haridwar",
  "Udham Singh Nagar",
  "Birbhum",
  "Dakshin Dinajpur",
  "Malda",
  "Murshidabad",
  "Nadia",
];

const DISTRICT_NAME_ALIASES = {
  "Y.S.R. Kadapa": "Y.S.R.",
  "Dakshin Bastar Dantewada": "Dantewada",
  Sorang: "Soreng",
  "Dakshin Dinajpur": "Dinajpur Dakshin",
  Malda: "Maldah",
};

const STATE_CODE_OVERRIDES = {
  Aurangabad: "10",
  "Bhadradri Kothagudem": "36",
  "Jayashankar Bhupalpally": "36",
  "Kumuram Bheem Asifabad": "36",
  Balrampur: "9",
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
          attributes: ["Id", "name", "stateId"],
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
        throw new Error("Duplicate district names in ADP data");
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
        throw new Error("Multiple ADP names resolve to the same district row");
      }

      await queryInterface.bulkUpdate(
        "districts",
        { isADP: null, isPMDDKY: null },
        {},
        { transaction }
      );
      await queryInterface.bulkUpdate(
        "districts",
        { isADP: 1 },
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
            district.isPMDDKY !== null ||
            (matchedIdSet.has(String(district.Id))
              ? Number(district.isADP) !== 1
              : district.isADP !== null)
        )
      ) {
        throw new Error("ADP district flag verification failed");
      }

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down() {
    throw new Error(
      "District ADP flag data is intentionally irreversible"
    );
  },
};
