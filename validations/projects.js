"use strict";

const { z } = require("zod");

// Helper: optional+nullable string with max length
const optString = (max) =>
  z
    .string()
    .max(max)
    .optional()
    .nullable();

// Helper: optional+nullable string with max length
const reqdString = (max) =>
  z
    .string()
    .max(max);

// Helper: optional+nullable numeric string (for DECIMAL-like fields)
const optNumericString = z
  .string()
  .regex(/^-?\d+(\.\d+)?$/, "Must be a numeric string")
  .optional()
  .nullable();

const reqdNumericString = z
  .string()
  .regex(/^-?\d+(\.\d+)?$/, "Must be a numeric string");

// Helper: optional+nullable date string in strict YYYY-MM-DD format
const optDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date format, expected YYYY-MM-DD")
  .optional()
  .nullable();

const reqdDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date format, expected YYYY-MM-DD");

const projectLandDetailsSchema = z
  .object({
    isLandAvailable: z.boolean(),
    isLandInPossession: z.boolean(),
    requiredLandFullyAcquired: reqdString(50),
    // decimal 20,4
    landArea: optNumericString,
    landAreaUnitId: z.string().optional().nullable(),
    // decimal 20,4
    landRemAcqPercent: optNumericString,
    likelyDatePendingLandAcq: optDate,
    isRightOfWayApplicable: z.boolean(),
    // decimal 20,4
    rightOfWayAvl: optNumericString,
    scheduledStartDate: optDate,
    actualStartDate: optDate,
  })
  .passthrough()
  .optional()
  .nullable();

const projectContactDetailsSchema = z
  .object({
    organizationTypeId: reqdString(15),
    promoterTypeId: reqdString(15),
    promoterName: reqdString(200),
    implementingLineMinistryId: reqdString(15),
    websiteURL: optString(255),
    divisionName: optString(200),
    userAccountEmail: optString(200),
    userAccountName: optString(200),
    contactPersonName: reqdString(200),
    // must be an email address
    contactPersonEmail: z.string().email().max(200),
    contactPhone: reqdString(20),
    contactPersonDesignation: reqdString(100),
  })
  .passthrough()
  .optional()
  .nullable();

const projectTenderDetailsSchema = z
  .object({
    tenderReferenceNumber: reqdString(50),
    tenderTypeId: reqdString(15),
    // decimal 20,4
    estimatedCost: reqdNumericString,
    // decimal 20,4
    emdAmt: reqdNumericString,
    bidSubmnDate: reqdDate,
    bidOpeningData: reqdDate,
    tenderStatusId: reqdString(15),
    remarks: optString(10000),
  })
  .passthrough()
  .optional()
  .nullable();

const projectFinancialDetailsSchema = z
  .object({
    // decimal 20,4
    totalProjectCost: reqdNumericString,
    baseFinancialYearId: z.string().optional().nullable(),
    isProjCostInclLandCost: z.boolean(),
    // decimal 20,4
    landCostValue: reqdNumericString,
    isOtherProjPartOfProjCost: z.boolean(),
    asOnDate: optDate,
    // decimal 20,4
    totalCapOutlay: optNumericString,
    // decimal 20,4
    projCostIncrd: optNumericString,
    // decimal 20,4
    totalActExpAsOnDate: optNumericString,
    // decimal 20,4
    projCostBeyond: optNumericString,
    // decimal 20,4
    centralSupport: optNumericString,
    // decimal 20,4
    stateSupport: optNumericString,
    isExtAidedProj: z.boolean().optional().nullable(),
    // decimal 20,4
    debtSupport: optNumericString,
    // decimal 20,4
    internalAccurals: optNumericString,
    // decimal 20,4
    externalAid: optNumericString,
    hasOtherSourcesFunding: z.boolean().optional().nullable(),
    otherCostTargetValue: optNumericString,
    otherCostActualExpenditure: optNumericString,
    otherCostDescription: optString(3000),
  })
  .passthrough()
  .optional()
  .nullable();

const fundingPartnerSchema = z
  .object({
    name: optString(200),
    // decimal 20,4
    fundingValue: optNumericString,
  })
  .passthrough();

const projectMilestoneSchema = z
  .object({
    milestoneName: reqdString(150),
    milestoneDescription: optString(10000),
    milestoneStartDate: reqdDate,
    milestoneTargetDate: reqdDate,
    status: optString(50),
    progress: z
      .number()
      .int()
      .min(0)
      .max(100)
      .optional()
      .nullable(),
  })
  .passthrough();

const attachmentSchema = z
  .object({
    Id: z.string().optional().nullable(),
    path: z.string(),
    attachmentType: optString(50),
    name: optString(500),
  })
  .passthrough();

const unitDetailsSchema = z
  .object({
    areaTypeId: reqdString(15),
    blockId: reqdString(15),
    // exactly 6 digits (100000–999999)
    pincode: z
      .number()
      .int()
      .min(100000)
      .max(999999)
      .optional()
      .nullable(),
    titleOrProjectName: reqdString(500),
    departmentName: optString(255),
    address: reqdString(1000),
    // decimal 20,4
    unitCost: reqdNumericString,
    projectDurationMonths: z.number().int().min(0).max(1000000),
  })
  .passthrough();

const contractorSchema = z
  .object({
    name: reqdString(200),
    bankName: reqdString(200),
    ifscCode: reqdString(20),
    panNumber: z.string().length(10, {
      message: "PAN number must be exactly 10 characters",
    }),
    accountNumber: reqdString(50)
  })
  .passthrough();

const baseProjectSchema = z
  .object({
    projectName: reqdString(500),
    districtId: reqdString(15),
    sectorId: reqdString(15),
    projectTypeId: reqdString(15),
    projectSchemeId: reqdString(15),
    areaTypeId: z.string().optional().nullable(),
    blockId: z.string().optional().nullable(),
    projectTenureFromFYID: z.string().optional().nullable(),
    projectTenureTillFY: z.string().optional().nullable(),

    status: optString(50),
    projectClassification: optString(50),
    howManyLocations: optString(50),

    // decimal 6,3
    lat: reqdNumericString,
    // decimal 6,3
    lng: reqdNumericString,

    address: reqdString(1000),
    // exactly 6 digits (100000–999999)
    pincode: z
      .number()
      .int()
      .min(100000)
      .max(999999),
    // decimal 11,3
    unitCount: reqdNumericString,
    // decimal 20,4
    unitCost: optNumericString,

    projectStartDate: reqdDate,
    expectedCompletionDate: reqdDate,
    projectDurationMonths: z.number().optional().nullable(),

    hasActiveTenders: z.boolean(),
    isProposal: z.boolean().optional().nullable(),
    year: optString(4),

    proposingDeptName: optString(50),
    projectDescription: reqdString(10000),
    beneficiaryDetail: reqdString(10000),

    // decimal 20,4
    likelyNumberOfBeneficaries: reqdNumericString,
    // decimal 20,4
    likelyNumberOfEmployeementGenerated: reqdNumericString,

    monthlyProgressJson: z
      .array(
        z.object({
          month: z.string(),
          progress: z.number(),
        })
      )
      .optional()
      .nullable(),

    landDetails: projectLandDetailsSchema,
    contactDetails: projectContactDetailsSchema,
    tenderDetails: projectTenderDetailsSchema,
    financialDetails: projectFinancialDetailsSchema,
    contractor: contractorSchema.optional().nullable(),

    fundingPartners: z.array(fundingPartnerSchema).optional().nullable(),
    projectMilestones: z.array(projectMilestoneSchema).optional().nullable(),
    unitDetails: z.array(unitDetailsSchema).optional().nullable(),
    attachments: z.array(attachmentSchema).optional().nullable(),
  })
  .passthrough();

// For now, create and update share the same validation rules
const createProjectSchema = baseProjectSchema;
const updateProjectSchema = baseProjectSchema;

module.exports = {
  createProjectSchema,
  updateProjectSchema,
};

