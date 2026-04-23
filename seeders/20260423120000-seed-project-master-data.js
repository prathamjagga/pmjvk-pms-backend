"use strict";

module.exports = {
  up: async (queryInterface, Sequelize) => {
    // 1. Seed Sectors
    await queryInterface.bulkInsert("sectors", [
  {
    "Id": "292f60fb7b1c4e9",
    "name": "EDUCATION",
    "label": "EDUCATION",
    "createdAt": "2026-04-22T13:07:03.589Z",
    "updatedAt": "2026-04-22T13:07:03.589Z"
  },
  {
    "Id": "feef1efe5fb94ac",
    "name": "WCD",
    "label": "WCD",
    "createdAt": "2026-04-22T13:07:03.589Z",
    "updatedAt": "2026-04-22T13:07:03.589Z"
  },
  {
    "Id": "87a9dd57427b418",
    "name": "HEALTH",
    "label": "HEALTH",
    "createdAt": "2026-04-22T13:07:03.589Z",
    "updatedAt": "2026-04-22T13:07:03.589Z"
  },
  {
    "Id": "a718e37655214bc",
    "name": "SKILL",
    "label": "SKILL",
    "createdAt": "2026-04-22T13:07:03.589Z",
    "updatedAt": "2026-04-22T13:07:03.589Z"
  },
  {
    "Id": "8c38775899524ab",
    "name": "OTHER COMMUNITY INFRASTRUCTURE",
    "label": "OTHER COMMUNITY INFRASTRUCTURE",
    "createdAt": "2026-04-22T13:07:03.589Z",
    "updatedAt": "2026-04-22T13:07:03.589Z"
  },
  {
    "Id": "2e4774bfdb7f419",
    "name": "SANITATION",
    "label": "SANITATION",
    "createdAt": "2026-04-22T13:07:03.589Z",
    "updatedAt": "2026-04-22T13:07:03.589Z"
  },
  {
    "Id": "6c678a7baeeb4c1",
    "name": "HOUSING",
    "label": "HOUSING",
    "createdAt": "2026-04-22T13:07:03.589Z",
    "updatedAt": "2026-04-22T13:07:03.589Z"
  },
  {
    "Id": "e108a0865da744d",
    "name": "OTHERS/MISC",
    "label": "OTHERS/MISC",
    "createdAt": "2026-04-22T13:07:03.589Z",
    "updatedAt": "2026-04-22T13:07:03.589Z"
  },
  {
    "Id": "6232e82d8f68429",
    "name": "SPORTS",
    "label": "SPORTS",
    "createdAt": "2026-04-22T13:07:03.589Z",
    "updatedAt": "2026-04-22T13:07:03.589Z"
  },
  {
    "Id": "f9ca6c7395664b7",
    "name": "ANIMAL HUSBANDARY",
    "label": "ANIMAL HUSBANDARY",
    "createdAt": "2026-04-22T13:07:03.589Z",
    "updatedAt": "2026-04-22T13:07:03.589Z"
  },
  {
    "Id": "7ef334c8eb00483",
    "name": "DWS",
    "label": "DWS",
    "createdAt": "2026-04-22T13:07:03.589Z",
    "updatedAt": "2026-04-22T13:07:03.589Z"
  },
  {
    "Id": "11ebd4ddf12b485",
    "name": "RENEWABLE ENERGY",
    "label": "RENEWABLE ENERGY",
    "createdAt": "2026-04-22T13:07:03.589Z",
    "updatedAt": "2026-04-22T13:07:03.589Z"
  },
  {
    "Id": "1156d9d725d34c0",
    "name": "TOURISM",
    "label": "TOURISM",
    "createdAt": "2026-04-22T13:07:03.589Z",
    "updatedAt": "2026-04-22T13:07:03.589Z"
  },
  {
    "Id": "112fe7bc2a0242b",
    "name": "CULTURE CENTRE",
    "label": "CULTURE CENTRE",
    "createdAt": "2026-04-22T13:07:03.589Z",
    "updatedAt": "2026-04-22T13:07:03.589Z"
  }
]);

    // 2. Seed pqProjectTypes
    await queryInterface.bulkInsert("pqProjectTypes", [
  {
    "Id": "7bbaf7b188d5444",
    "name": "ADDITIONAL CLASSROOMS/ LIBRARY/ LAB/ HALL IN SCHOOLS",
    "label": "ADDITIONAL CLASSROOMS/ LIBRARY/ LAB/ HALL IN SCHOOLS",
    "sectorId": "292f60fb7b1c4e9",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "1c0f0c97c60f403",
    "name": "AWC",
    "label": "AWC",
    "sectorId": "87a9dd57427b418",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "6b2228c873f64af",
    "name": "COLLEGES",
    "label": "COLLEGES",
    "sectorId": "292f60fb7b1c4e9",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "868a3a2645da49d",
    "name": "COMMUNITY INFRASTRUCTURE",
    "label": "COMMUNITY INFRASTRUCTURE",
    "sectorId": "8c38775899524ab",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "f33105efa51644f",
    "name": "COMMUNITY SERVICE CENTRE/ SADBHAV MANDAP/ COMMUNITY HALL",
    "label": "COMMUNITY SERVICE CENTRE/ SADBHAV MANDAP/ COMMUNITY HALL",
    "sectorId": "8c38775899524ab",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "7dd0e91354c1462",
    "name": "DRINKING WATER",
    "label": "DRINKING WATER",
    "sectorId": "feef1efe5fb94ac",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "fc6a466dd9ec4f7",
    "name": "GUEST HOUSE, STAFF QTRS, WATER SUPPLY",
    "label": "GUEST HOUSE, STAFF QTRS, WATER SUPPLY",
    "sectorId": "8c38775899524ab",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "b87abccfdf5a4f3",
    "name": "HANDPUMP",
    "label": "HANDPUMP",
    "sectorId": "7ef334c8eb00483",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "f3e81cd398d848d",
    "name": "HEALTH PROJECTS",
    "label": "HEALTH PROJECTS",
    "sectorId": "292f60fb7b1c4e9",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "3b03550f7fb64a3",
    "name": "HOSTEL FOR SCHOOL/ ITI/ POLYTECHNIC",
    "label": "HOSTEL FOR SCHOOL/ ITI/ POLYTECHNIC",
    "sectorId": "a718e37655214bc",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "6898b507365f46e",
    "name": "HUNAR HUB",
    "label": "HUNAR HUB",
    "sectorId": "a718e37655214bc",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "c9ca5ba257734ac",
    "name": "IAY",
    "label": "IAY",
    "sectorId": "292f60fb7b1c4e9",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "26e2bf50d1914ad",
    "name": "INFRASTRUCTURE IN COLLEGE",
    "label": "INFRASTRUCTURE IN COLLEGE",
    "sectorId": "292f60fb7b1c4e9",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "e6d6c72b1b76488",
    "name": "ITI/ ADDITIONAL INFRASTRUCTURE FOR ITI",
    "label": "ITI/ ADDITIONAL INFRASTRUCTURE FOR ITI",
    "sectorId": "a718e37655214bc",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "59b02ac01e87461",
    "name": "MISC INFRASTRUCTURE",
    "label": "MISC INFRASTRUCTURE",
    "sectorId": "292f60fb7b1c4e9",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "e15254fc565749e",
    "name": "NEW HOSTELS AND CLASSROOM (BDP)",
    "label": "NEW HOSTELS AND CLASSROOM (BDP)",
    "sectorId": "292f60fb7b1c4e9",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "6c5c577508204aa",
    "name": "NON CIVIL WORKS- BICYCLE/ FURNITURE/ EQUIPMENT/ TRAINING",
    "label": "NON CIVIL WORKS- BICYCLE/ FURNITURE/ EQUIPMENT/ TRAINING",
    "sectorId": "87a9dd57427b418",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "3fb325bb796946f",
    "name": "OTHER INFRASTRUCTURE IN SCHOOL",
    "label": "OTHER INFRASTRUCTURE IN SCHOOL",
    "sectorId": "7ef334c8eb00483",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "5d79ee0c405545e",
    "name": "POLYTECHNIC/ ADDITIONAL INFRASTRUCTURE FOR EXISTING POLYTECHNIC",
    "label": "POLYTECHNIC/ ADDITIONAL INFRASTRUCTURE FOR EXISTING POLYTECHNIC",
    "sectorId": "292f60fb7b1c4e9",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "37d5edfde832413",
    "name": "RESIDENTIAL SCHOOL",
    "label": "RESIDENTIAL SCHOOL",
    "sectorId": "292f60fb7b1c4e9",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "276a1a73f6624f5",
    "name": "SANITATION PROJECTS",
    "label": "SANITATION PROJECTS",
    "sectorId": "2e4774bfdb7f419",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "1ebbb1dae2f9489",
    "name": "SCHOOL BUILDINGS",
    "label": "SCHOOL BUILDINGS",
    "sectorId": "292f60fb7b1c4e9",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "bc0193ca57ea45f",
    "name": "SKILL CENTRE INFRASTRUCTURE",
    "label": "SKILL CENTRE INFRASTRUCTURE",
    "sectorId": "292f60fb7b1c4e9",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "bb6a33e216c14d9",
    "name": "SKILL CENTRES",
    "label": "SKILL CENTRES",
    "sectorId": "a718e37655214bc",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "80ec4d75f92e472",
    "name": "SMART CLASSROOM/ COMPUTER LAB/ TEACHING AID IN SCHOOL",
    "label": "SMART CLASSROOM/ COMPUTER LAB/ TEACHING AID IN SCHOOL",
    "sectorId": "292f60fb7b1c4e9",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "7012b4c609b6477",
    "name": "SPORTS PROJECTS",
    "label": "SPORTS PROJECTS",
    "sectorId": "6232e82d8f68429",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "73f3f389c64f480",
    "name": "TOURIST CENTRE",
    "label": "TOURIST CENTRE",
    "sectorId": "1156d9d725d34c0",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "522f619652b4409",
    "name": "WOMEN ENTREPRENEURSHIP FACILITATION CENTRE",
    "label": "WOMEN ENTREPRENEURSHIP FACILITATION CENTRE",
    "sectorId": "feef1efe5fb94ac",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  },
  {
    "Id": "c0707ba5b692404",
    "name": "WORKING WOMEN HOSTEL",
    "label": "WORKING WOMEN HOSTEL",
    "sectorId": "feef1efe5fb94ac",
    "createdAt": "2026-04-22T13:07:03.767Z",
    "updatedAt": "2026-04-22T13:07:03.767Z"
  }
]);

    // 3. Seed projectTypes
    await queryInterface.bulkInsert("projectTypes", [
  {
    "Id": "87c96eb3f0ff434",
    "name": "EXISTING SCHOOL - ADDITIONAL INFRASTRUCTURE",
    "label": "EXISTING SCHOOL - ADDITIONAL INFRASTRUCTURE",
    "pqProjectTypeId": "7bbaf7b188d5444",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "89eb23f9271c4fb",
    "name": "AWC",
    "label": "AWC",
    "pqProjectTypeId": "1c0f0c97c60f403",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "90fe751851a9482",
    "name": "NEW HOSTEL",
    "label": "NEW HOSTEL",
    "pqProjectTypeId": "3b03550f7fb64a3",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "6344da9e6fef49b",
    "name": "NEW HEALTH CENTER",
    "label": "NEW HEALTH CENTER",
    "pqProjectTypeId": "f3e81cd398d848d",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "e13e9fdb75d44c4",
    "name": "NEW SCHOOL BUILDING",
    "label": "NEW SCHOOL BUILDING",
    "pqProjectTypeId": "1ebbb1dae2f9489",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "84150ae2c6e1472",
    "name": "NEW ITI",
    "label": "NEW ITI",
    "pqProjectTypeId": "e6d6c72b1b76488",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "05e0332871c846c",
    "name": "COMMUNITY SERVICE CENTRE/ SADBHAV MANDAP/COMMUNITY HALL",
    "label": "COMMUNITY SERVICE CENTRE/ SADBHAV MANDAP/COMMUNITY HALL",
    "pqProjectTypeId": "f33105efa51644f",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "ac8399523d96414",
    "name": "RESIDENTIAL SCHOOL BUILDING",
    "label": "RESIDENTIAL SCHOOL BUILDING",
    "pqProjectTypeId": "37d5edfde832413",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "9268aeb207e9470",
    "name": "NEW POLYTECHNIC",
    "label": "NEW POLYTECHNIC",
    "pqProjectTypeId": "5d79ee0c405545e",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "6bcdc3d7f2ed4d2",
    "name": "WORKING WOMEN HOSTEL",
    "label": "WORKING WOMEN HOSTEL",
    "pqProjectTypeId": "c0707ba5b692404",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "eb5b14056b6949f",
    "name": "ADDITIONAL INFRASTRUCTURE IN EXISTING HEALTH CENTER",
    "label": "ADDITIONAL INFRASTRUCTURE IN EXISTING HEALTH CENTER",
    "pqProjectTypeId": "f3e81cd398d848d",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "8386a46a9b9d4e9",
    "name": "OTHERS",
    "label": "OTHERS",
    "pqProjectTypeId": "f3e81cd398d848d",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "f87b69d2701e417",
    "name": "TOILET",
    "label": "TOILET",
    "pqProjectTypeId": "276a1a73f6624f5",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "5e1ae856c41b415",
    "name": "IAY",
    "label": "IAY",
    "pqProjectTypeId": "c9ca5ba257734ac",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "76f41b60398e4bb",
    "name": "NEW HOSTELS IN EXISTING ITI",
    "label": "NEW HOSTELS IN EXISTING ITI",
    "pqProjectTypeId": "3b03550f7fb64a3",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "626cb70da76e402",
    "name": "EXISTING HOSTEL - ADDITIONAL INFRASTRUCTURE",
    "label": "EXISTING HOSTEL - ADDITIONAL INFRASTRUCTURE",
    "pqProjectTypeId": "59b02ac01e87461",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "e7e636405799490",
    "name": "EXISTING COLLEGE - ADDITIONAL INFRASTRUCTURE",
    "label": "EXISTING COLLEGE - ADDITIONAL INFRASTRUCTURE",
    "pqProjectTypeId": "26e2bf50d1914ad",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "69c300a339cb426",
    "name": "EXISTING ITI’S ADDITIONAL INFRASTRUCTURE",
    "label": "EXISTING ITI’S ADDITIONAL INFRASTRUCTURE",
    "pqProjectTypeId": "e6d6c72b1b76488",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "e8217f5899cb49b",
    "name": "MARKET SHED",
    "label": "MARKET SHED",
    "pqProjectTypeId": "f33105efa51644f",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "151e28b7344d4ba",
    "name": "ADDITIONAL INFRASTRUCTURE IN EXISTING HOSPITAL",
    "label": "ADDITIONAL INFRASTRUCTURE IN EXISTING HOSPITAL",
    "pqProjectTypeId": "f3e81cd398d848d",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "f7ee55186f89453",
    "name": "SPORTS FACILITY(AS PER KHELO INDIA SCHEME)",
    "label": "SPORTS FACILITY(AS PER KHELO INDIA SCHEME)",
    "pqProjectTypeId": "7012b4c609b6477",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "ef908ea1febc4da",
    "name": "NEW COLLEGE",
    "label": "NEW COLLEGE",
    "pqProjectTypeId": "6b2228c873f64af",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "05405682573443e",
    "name": "NEW HOSPITAL",
    "label": "NEW HOSPITAL",
    "pqProjectTypeId": "f3e81cd398d848d",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "ea047a755a32417",
    "name": "SKILL CENTRES",
    "label": "SKILL CENTRES",
    "pqProjectTypeId": "bb6a33e216c14d9",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "7ca6fa23053a4b6",
    "name": "EXISTING POLYTECHNIC ADDITIONAL INFRASTRUCTURE",
    "label": "EXISTING POLYTECHNIC ADDITIONAL INFRASTRUCTURE",
    "pqProjectTypeId": "80ec4d75f92e472",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "db07cf574389441",
    "name": "ANIMAL HEALTH CENTRE",
    "label": "ANIMAL HEALTH CENTRE",
    "pqProjectTypeId": "59b02ac01e87461",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "cdfddd2c060145e",
    "name": "NEW HOSTELS IN EXISTING POLYTECHNIC",
    "label": "NEW HOSTELS IN EXISTING POLYTECHNIC",
    "pqProjectTypeId": "3b03550f7fb64a3",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "e95540245c3b475",
    "name": "DRINKING WATER INFRASTRUCTURE",
    "label": "DRINKING WATER INFRASTRUCTURE",
    "pqProjectTypeId": "7dd0e91354c1462",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "1b138630795f4e4",
    "name": "HUNAR HUB",
    "label": "HUNAR HUB",
    "pqProjectTypeId": "6898b507365f46e",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "9acb7e3504f1416",
    "name": "NURSING HOSPITAL",
    "label": "NURSING HOSPITAL",
    "pqProjectTypeId": "f3e81cd398d848d",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "dab25b0693f9405",
    "name": "NON CIVIL WORKS",
    "label": "NON CIVIL WORKS",
    "pqProjectTypeId": "6c5c577508204aa",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "637a427bafb5490",
    "name": "SKILL TRAINING",
    "label": "SKILL TRAINING",
    "pqProjectTypeId": "6c5c577508204aa",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "d621cc4f76fe4db",
    "name": "SOLAR",
    "label": "SOLAR",
    "pqProjectTypeId": "59b02ac01e87461",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "05dfe658f49f4c2",
    "name": "RESIDENTIAL SCHOOL - UPGRADATION",
    "label": "RESIDENTIAL SCHOOL - UPGRADATION",
    "pqProjectTypeId": "37d5edfde832413",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "2a91479b7063491",
    "name": "RESIDENTIAL SCHOOL",
    "label": "RESIDENTIAL SCHOOL",
    "pqProjectTypeId": "37d5edfde832413",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "2c0dfb8434da413",
    "name": "COLLEGE BUILDING",
    "label": "COLLEGE BUILDING",
    "pqProjectTypeId": "37d5edfde832413",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "cd92325a10df414",
    "name": "SPORTS- OTHERS (AS PER KHELO INDIA ONLY)",
    "label": "SPORTS- OTHERS (AS PER KHELO INDIA ONLY)",
    "pqProjectTypeId": "7dd0e91354c1462",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "b3d6c5a94d8d4c1",
    "name": "REJUVENATION OF BAWRI/WATER BODIES",
    "label": "REJUVENATION OF BAWRI/WATER BODIES",
    "pqProjectTypeId": "7dd0e91354c1462",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "1ae79fe692ec482",
    "name": "HIGHER EDUCATION INSTITUTION",
    "label": "HIGHER EDUCATION INSTITUTION",
    "pqProjectTypeId": "37d5edfde832413",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "1f5d48d1ca1443f",
    "name": "NEW INFRASTRUCTURE",
    "label": "NEW INFRASTRUCTURE",
    "pqProjectTypeId": "73f3f389c64f480",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "a0abb9bb2d014cd",
    "name": "CULTURE CENTRE",
    "label": "CULTURE CENTRE",
    "pqProjectTypeId": "f33105efa51644f",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "fd0da38ba6974cf",
    "name": "DWS",
    "label": "DWS",
    "pqProjectTypeId": "7dd0e91354c1462",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "cb6af87361bb4e4",
    "name": "HOSTEL",
    "label": "HOSTEL",
    "pqProjectTypeId": "3b03550f7fb64a3",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "e3dbb78ec0954bc",
    "name": "MEDICAL COLLEGE",
    "label": "MEDICAL COLLEGE",
    "pqProjectTypeId": "f3e81cd398d848d",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "d0f3a01af50c48d",
    "name": "HOSTEL (BOYS)",
    "label": "HOSTEL (BOYS)",
    "pqProjectTypeId": "3b03550f7fb64a3",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "6f43b057db0a4ce",
    "name": "ACR- BLOCK",
    "label": "ACR- BLOCK",
    "pqProjectTypeId": "7bbaf7b188d5444",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  },
  {
    "Id": "45763ea399e74ad",
    "name": "LIBRARY (CO-ED. SCHOOL)",
    "label": "LIBRARY (CO-ED. SCHOOL)",
    "pqProjectTypeId": "7bbaf7b188d5444",
    "createdAt": "2026-04-22T13:07:03.880Z",
    "updatedAt": "2026-04-22T13:07:03.880Z"
  }
]);

    // 4. Seed projectSubTypes
    await queryInterface.bulkInsert("projectSubTypes", [
  {
    "Id": "42fed96fc081413",
    "name": "ACR BLOCKS",
    "label": "ACR BLOCKS",
    "projectTypeId": "87c96eb3f0ff434",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "770466cd241c444",
    "name": "ADDITIONAL BUILDING",
    "label": "ADDITIONAL BUILDING",
    "projectTypeId": "69c300a339cb426",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "64e2ca6a1d6d4a0",
    "name": "ANIMAL HUSBANDARY",
    "label": "ANIMAL HUSBANDARY",
    "projectTypeId": "db07cf574389441",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "35358913ed704df",
    "name": "AUDITORIUM/HALL",
    "label": "AUDITORIUM/HALL",
    "projectTypeId": "e7e636405799490",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "7fa178ea7537464",
    "name": "AWC",
    "label": "AWC",
    "projectTypeId": "89eb23f9271c4fb",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "37f0d6b43aca410",
    "name": "AYUSH",
    "label": "AYUSH",
    "projectTypeId": "6344da9e6fef49b",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "c05a13d049964f6",
    "name": "BASKETBALL COURT",
    "label": "BASKETBALL COURT",
    "projectTypeId": "f7ee55186f89453",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "109ee5bb306742d",
    "name": "BICYCLE",
    "label": "BICYCLE",
    "projectTypeId": "dab25b0693f9405",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "4aceb3bad2064ef",
    "name": "BOYS HOSTEL FOR COLLEGE/UNIVERSITY",
    "label": "BOYS HOSTEL FOR COLLEGE/UNIVERSITY",
    "projectTypeId": "90fe751851a9482",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "694832aa21674fc",
    "name": "BOYS HOSTEL FOR ITI’S",
    "label": "BOYS HOSTEL FOR ITI’S",
    "projectTypeId": "76f41b60398e4bb",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "cefc34a5dc3d41c",
    "name": "BOYS HOSTEL FOR POLYTECHNIC",
    "label": "BOYS HOSTEL FOR POLYTECHNIC",
    "projectTypeId": "cdfddd2c060145e",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "91c818da247247b",
    "name": "BOYS HOSTEL FOR SCHOOL",
    "label": "BOYS HOSTEL FOR SCHOOL",
    "projectTypeId": "d0f3a01af50c48d",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "1f5cb6e2cdd146f",
    "name": "BOYS HOSTEL STANDALONE",
    "label": "BOYS HOSTEL STANDALONE",
    "projectTypeId": "90fe751851a9482",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "bfd7da56a2ef4fd",
    "name": "CHC",
    "label": "CHC",
    "projectTypeId": "6344da9e6fef49b",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "7186b3a54cb148e",
    "name": "CHC (COMMON SERVICE CENTER)",
    "label": "CHC (COMMON SERVICE CENTER)",
    "projectTypeId": "6344da9e6fef49b",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "28679ac9ee9b476",
    "name": "CLASSROOM",
    "label": "CLASSROOM",
    "projectTypeId": "7ca6fa23053a4b6",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "dc7257b75d2c467",
    "name": "CLASSROOM/ LECTURE HALL",
    "label": "CLASSROOM/ LECTURE HALL",
    "projectTypeId": "e7e636405799490",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "ede168a5b878422",
    "name": "COMMUNITY SERVICE CENTRE/ SADBHAV MANDAP/ COMMUNITY HALL",
    "label": "COMMUNITY SERVICE CENTRE/ SADBHAV MANDAP/ COMMUNITY HALL",
    "projectTypeId": "05e0332871c846c",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "7fdce5abf52b49d",
    "name": "COMPUTERS",
    "label": "COMPUTERS",
    "projectTypeId": "87c96eb3f0ff434",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "2c09140f141f436",
    "name": "CYBERGRAM",
    "label": "CYBERGRAM",
    "projectTypeId": "637a427bafb5490",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "5879a3dc6e93483",
    "name": "DEGREE COLLEGE",
    "label": "DEGREE COLLEGE",
    "projectTypeId": "ef908ea1febc4da",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "e7f19b0534c74c0",
    "name": "DISPENSARY",
    "label": "DISPENSARY",
    "projectTypeId": "6344da9e6fef49b",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "67888b894fb6438",
    "name": "DISTRICT HOSPITAL",
    "label": "DISTRICT HOSPITAL",
    "projectTypeId": "05405682573443e",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "b29c32fa66214a4",
    "name": "DRINKING WATER FACILITIES",
    "label": "DRINKING WATER FACILITIES",
    "projectTypeId": "87c96eb3f0ff434",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "2fe9339cd87c4f8",
    "name": "DRINKING WATER INFRASTRUCTURE",
    "label": "DRINKING WATER INFRASTRUCTURE",
    "projectTypeId": "e95540245c3b475",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "b1c33b979334413",
    "name": "DWS",
    "label": "DWS",
    "projectTypeId": "e95540245c3b475",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "ac6b626bd6e54d1",
    "name": "EQUIPMENT",
    "label": "EQUIPMENT",
    "projectTypeId": "69c300a339cb426",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "af6411413889489",
    "name": "FOOTBALL TURF",
    "label": "FOOTBALL TURF",
    "projectTypeId": "f7ee55186f89453",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "68e916cf4bab445",
    "name": "FURNITURE",
    "label": "FURNITURE",
    "projectTypeId": "dab25b0693f9405",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "d6b8dafbe1ac43d",
    "name": "GENERAL HOSPITAL",
    "label": "GENERAL HOSPITAL",
    "projectTypeId": "05405682573443e",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "dc59fb64101e44a",
    "name": "GIRLS HOSTEL FOR COLLEGE/ UNIVERSITY",
    "label": "GIRLS HOSTEL FOR COLLEGE/ UNIVERSITY",
    "projectTypeId": "90fe751851a9482",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "d387e3db703a44d",
    "name": "GIRLS HOSTEL FOR ITI’S",
    "label": "GIRLS HOSTEL FOR ITI’S",
    "projectTypeId": "76f41b60398e4bb",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "c12724361b24447",
    "name": "GIRLS HOSTEL FOR POLYTECHNIC",
    "label": "GIRLS HOSTEL FOR POLYTECHNIC",
    "projectTypeId": "cdfddd2c060145e",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "b50a10aefc0c43e",
    "name": "GIRLS HOSTEL FOR SCHOOL",
    "label": "GIRLS HOSTEL FOR SCHOOL",
    "projectTypeId": "90fe751851a9482",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "7676038c685d46c",
    "name": "GIRLS HOSTEL STANDALONE",
    "label": "GIRLS HOSTEL STANDALONE",
    "projectTypeId": "90fe751851a9482",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "76f8cb0620f74d1",
    "name": "HAND PUMP",
    "label": "HAND PUMP",
    "projectTypeId": "e95540245c3b475",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "9be804eab798484",
    "name": "HOCKEY TURF",
    "label": "HOCKEY TURF",
    "projectTypeId": "f7ee55186f89453",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "bafc016cf2da4df",
    "name": "HOSTEL FOR ITI",
    "label": "HOSTEL FOR ITI",
    "projectTypeId": "76f41b60398e4bb",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "f7fd867bc93e482",
    "name": "HOSTEL FOR SCHOOL",
    "label": "HOSTEL FOR SCHOOL",
    "projectTypeId": "90fe751851a9482",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "c058d6f075a9443",
    "name": "HSC",
    "label": "HSC",
    "projectTypeId": "6344da9e6fef49b",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "0ef9a3199af7426",
    "name": "HSC (HEALTH SUB CENTER)",
    "label": "HSC (HEALTH SUB CENTER)",
    "projectTypeId": "6344da9e6fef49b",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "0c4703520a1d4c5",
    "name": "HUNAR HUB",
    "label": "HUNAR HUB",
    "projectTypeId": "1b138630795f4e4",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "63d2833cb06845a",
    "name": "IAY",
    "label": "IAY",
    "projectTypeId": "5e1ae856c41b415",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "ecb59d235fdd401",
    "name": "INDOOR HALL",
    "label": "INDOOR HALL",
    "projectTypeId": "f7ee55186f89453",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "530273100643436",
    "name": "IPD (IN PATIENT DEPARTMENT)",
    "label": "IPD (IN PATIENT DEPARTMENT)",
    "projectTypeId": "eb5b14056b6949f",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "5122722540ec45b",
    "name": "LABORATORY",
    "label": "LABORATORY",
    "projectTypeId": "87c96eb3f0ff434",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "e37f18b6283b4e9",
    "name": "LIBRARY",
    "label": "LIBRARY",
    "projectTypeId": "45763ea399e74ad",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "f6fe98a52fd641b",
    "name": "MACHINERY",
    "label": "MACHINERY",
    "projectTypeId": "151e28b7344d4ba",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "ecf051d4da52414",
    "name": "MARKET SHED",
    "label": "MARKET SHED",
    "projectTypeId": "e8217f5899cb49b",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "0c71f8a238fa498",
    "name": "MISC",
    "label": "MISC",
    "projectTypeId": "8386a46a9b9d4e9",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "aa844d437447479",
    "name": "MULTIPURPOSE HALL",
    "label": "MULTIPURPOSE HALL",
    "projectTypeId": "f7ee55186f89453",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "b9b2c41849df433",
    "name": "NEW",
    "label": "NEW",
    "projectTypeId": "1f5d48d1ca1443f",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "ce9e0b3b8d60482",
    "name": "NEW CENTRE",
    "label": "NEW CENTRE",
    "projectTypeId": "1ae79fe692ec482",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "5db87c09406a4ba",
    "name": "NEW DEPARTMENT",
    "label": "NEW DEPARTMENT",
    "projectTypeId": "e7e636405799490",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "ee28da8e60ef4e3",
    "name": "NEW ITI",
    "label": "NEW ITI",
    "projectTypeId": "84150ae2c6e1472",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "c77e0aaaead0456",
    "name": "NEW POLYTECHNIC",
    "label": "NEW POLYTECHNIC",
    "projectTypeId": "9268aeb207e9470",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "cd8dc69fbefc42d",
    "name": "NEW SCHOOL BUIDLING",
    "label": "NEW SCHOOL BUIDLING",
    "projectTypeId": "e13e9fdb75d44c4",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "f24b5ac129c84d1",
    "name": "NICU (NEONATAL INTENSIVE CARE UNIT)",
    "label": "NICU (NEONATAL INTENSIVE CARE UNIT)",
    "projectTypeId": "151e28b7344d4ba",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "db5bf25678bc4f9",
    "name": "NURSING COLLEGE",
    "label": "NURSING COLLEGE",
    "projectTypeId": "ef908ea1febc4da",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "58a2e36eea234b8",
    "name": "NURSING HOSPITAL",
    "label": "NURSING HOSPITAL",
    "projectTypeId": "9acb7e3504f1416",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "7fe53f992824443",
    "name": "OPD (OUTPATIENT DEPARTMENT)",
    "label": "OPD (OUTPATIENT DEPARTMENT)",
    "projectTypeId": "eb5b14056b6949f",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "e5a1e8bd5e1540d",
    "name": "OT (OPERATION THEATRE)",
    "label": "OT (OPERATION THEATRE)",
    "projectTypeId": "151e28b7344d4ba",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "57af04432c4c4e2",
    "name": "OTHER INFRASTRUCTURE IN EXISTING SCHOOL",
    "label": "OTHER INFRASTRUCTURE IN EXISTING SCHOOL",
    "projectTypeId": "87c96eb3f0ff434",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "2ff1d8e4b7794ee",
    "name": "OTHERS",
    "label": "OTHERS",
    "projectTypeId": "87c96eb3f0ff434",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "8494692732f7400",
    "name": "PHC",
    "label": "PHC",
    "projectTypeId": "6344da9e6fef49b",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "4820f4ea0d6a48d",
    "name": "PHC (PRIMARY HEALTH CENTER)",
    "label": "PHC (PRIMARY HEALTH CENTER)",
    "projectTypeId": "6344da9e6fef49b",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "97b5a624a2674e2",
    "name": "PHSC",
    "label": "PHSC",
    "projectTypeId": "6344da9e6fef49b",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "65cdd5a098244c1",
    "name": "PHSC (PRIMARY HEALTH SUB CENTER)",
    "label": "PHSC (PRIMARY HEALTH SUB CENTER)",
    "projectTypeId": "6344da9e6fef49b",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "b9919f1885d349e",
    "name": "PLAYGROUND",
    "label": "PLAYGROUND",
    "projectTypeId": "87c96eb3f0ff434",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "15e2c3684abb4ec",
    "name": "RESIDENTIAL SCHOOL BUILDING",
    "label": "RESIDENTIAL SCHOOL BUILDING",
    "projectTypeId": "ac8399523d96414",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "740229fa0616497",
    "name": "ROOM",
    "label": "ROOM",
    "projectTypeId": "626cb70da76e402",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "b1b4a64dad80431",
    "name": "SKILL CENTRES",
    "label": "SKILL CENTRES",
    "projectTypeId": "ea047a755a32417",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "dfe6b53f61ff49d",
    "name": "SMART CLASSROOM/TEACHING AIDS",
    "label": "SMART CLASSROOM/TEACHING AIDS",
    "projectTypeId": "87c96eb3f0ff434",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "0094ca53efe24ed",
    "name": "SMART CLASSROOMS/EQUIPMENT",
    "label": "SMART CLASSROOMS/EQUIPMENT",
    "projectTypeId": "87c96eb3f0ff434",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "5185bf4501554f1",
    "name": "SOLAR",
    "label": "SOLAR",
    "projectTypeId": "d621cc4f76fe4db",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "59e8b33a51ce4f8",
    "name": "SPORTS-STADIUM",
    "label": "SPORTS-STADIUM",
    "projectTypeId": "f7ee55186f89453",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "9f277b5d169f406",
    "name": "SPORTS COMPLEX",
    "label": "SPORTS COMPLEX",
    "projectTypeId": "f7ee55186f89453",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "142e910f800143f",
    "name": "STADIUM",
    "label": "STADIUM",
    "projectTypeId": "f7ee55186f89453",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "491c00e5f25448d",
    "name": "STAFF QUARTERS",
    "label": "STAFF QUARTERS",
    "projectTypeId": "8386a46a9b9d4e9",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "0f7678d49035411",
    "name": "SUPER SPECIALITY HOSPITAL",
    "label": "SUPER SPECIALITY HOSPITAL",
    "projectTypeId": "05405682573443e",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "8067e3ca229e485",
    "name": "SWIMMING POOL",
    "label": "SWIMMING POOL",
    "projectTypeId": "f7ee55186f89453",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "2e4ff1e64927494",
    "name": "TOILET",
    "label": "TOILET",
    "projectTypeId": "f87b69d2701e417",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "6ea1148f67bb435",
    "name": "TOILETS",
    "label": "TOILETS",
    "projectTypeId": "f87b69d2701e417",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "b4dfe726dafa404",
    "name": "TRAINING",
    "label": "TRAINING",
    "projectTypeId": "637a427bafb5490",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "6e501db9aaee475",
    "name": "UNANI HOSPITAL",
    "label": "UNANI HOSPITAL",
    "projectTypeId": "e3dbb78ec0954bc",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "1c3a78d766e14ea",
    "name": "VOLLEYBALL COURT",
    "label": "VOLLEYBALL COURT",
    "projectTypeId": "f7ee55186f89453",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "ed2605c031e0486",
    "name": "WORKING WOMEN HOSTEL",
    "label": "WORKING WOMEN HOSTEL",
    "projectTypeId": "6bcdc3d7f2ed4d2",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  },
  {
    "Id": "5cee4ad08e094c2",
    "name": "WORKSHOP",
    "label": "WORKSHOP",
    "projectTypeId": "69c300a339cb426",
    "createdAt": "2026-04-22T13:07:03.978Z",
    "updatedAt": "2026-04-22T13:07:03.978Z"
  }
]);
  },

  down: async (queryInterface, Sequelize) => {
    await queryInterface.bulkDelete("projectSubTypes", null, {});
    await queryInterface.bulkDelete("projectTypes", null, {});
    await queryInterface.bulkDelete("pqProjectTypes", null, {});
    await queryInterface.bulkDelete("sectors", null, {});
  },
};
