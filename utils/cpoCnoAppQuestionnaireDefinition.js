"use strict";

const APP_QUESTIONS = [
    { questionKey:"asset_id", section:"ASSET_DETAILS", sectionLabel:"Step 1 of 6 - Asset Details", questionText:"PMJVK Project/Asset ID", inputType:"TEXT", isRequired:true, disabled:true, sectionOrder:1, displayOrder:1 },
    { questionKey:"asset_name_type", section:"ASSET_DETAILS", sectionLabel:"Step 1 of 6 - Asset Details", questionText:"Name and type of asset", inputType:"TEXT", isRequired:true, disabled:true, sectionOrder:1, displayOrder:2 },
    { questionKey:"state_ut_district_block_town", section:"ASSET_DETAILS", sectionLabel:"Step 1 of 6 - Asset Details", questionText:"State/UT, District, Block/Town", inputType:"TEXT", isRequired:true, disabled:true, sectionOrder:1, displayOrder:3 },
    { questionKey:"visit_date", section:"ASSET_DETAILS", sectionLabel:"Step 1 of 6 - Asset Details", questionText:"Date of visit", inputType:"DATE", isRequired:true, sectionOrder:1, displayOrder:4 },
    { questionKey:"inspecting_officer_name", section:"ASSET_DETAILS", sectionLabel:"Step 1 of 6 - Asset Details", questionText:"Name of inspecting officer", inputType:"TEXT", isRequired:true, disabled:true, sectionOrder:1, displayOrder:5 },
    { questionKey:"inspecting_officer_type", section:"ASSET_DETAILS", sectionLabel:"Step 1 of 6 - Asset Details", questionText:"Inspecting officer type", inputType:"SELECT", options:["CPO - Central Prabhari Officer","CNO - Central Nodal Officer"], isRequired:true, disabled:true, sectionOrder:1, displayOrder:6 },
    { questionKey:"designation", section:"ASSET_DETAILS", sectionLabel:"Step 1 of 6 - Asset Details", questionText:"Designation", inputType:"TEXT", isRequired:true, disabled:true, sectionOrder:1, displayOrder:7 },
    { questionKey:"district_nodal_officer_accompanying", section:"ASSET_DETAILS", sectionLabel:"Step 1 of 6 - Asset Details", questionText:"District Nodal Officer / DMWO accompanying", inputType:"TEXT", isRequired:false, sectionOrder:1, displayOrder:8 },
    { questionKey:"implementing_agency_officer_present", section:"ASSET_DETAILS", sectionLabel:"Step 1 of 6 - Asset Details", questionText:"Officer of implementing agency present (if any)", inputType:"YES_NO", isRequired:true, sectionOrder:1, displayOrder:9 },

    { questionKey:"asset_present", section:"PHYSICAL_PROGRESS", sectionLabel:"Step 2 of 6 - Physical Progress", questionText:"Is the asset present at the sanctioned location and identifiable as a PMJVK asset?", inputType:"YES_NO", isRequired:true, sectionOrder:2, displayOrder:1 },
    { questionKey:"construction_completed", section:"PHYSICAL_PROGRESS", sectionLabel:"Step 2 of 6 - Physical Progress", questionText:"Is construction of the asset completed?", inputType:"YES_NO", isRequired:true, sectionOrder:2, displayOrder:2 },
    { questionKey:"construction_completed_photo", section:"PHYSICAL_PROGRESS", sectionLabel:"Step 2 of 6 - Physical Progress", questionText:"Upload photo of completed construction", inputType:"PHOTO", isRequired:true, multiple:false, photoType:"CONSTRUCTION_COMPLETED", visibleWhen:{questionKey:"construction_completed",equals:"YES"}, sectionOrder:2, displayOrder:3 },
    { questionKey:"work_in_progress", section:"PHYSICAL_PROGRESS", sectionLabel:"Step 2 of 6 - Physical Progress", questionText:"If not completed, is work in progress at the site?", inputType:"YES_NO", isRequired:true, visibleWhen:{questionKey:"construction_completed",equals:"NO"}, sectionOrder:2, displayOrder:4 },
    { questionKey:"stipulated_completion_date", section:"PHYSICAL_PROGRESS", sectionLabel:"Step 2 of 6 - Physical Progress", questionText:"Tentative date of completion", inputType:"DATE", isRequired:true, visibleWhen:{questionKey:"construction_completed",equals:"NO"}, sectionOrder:2, displayOrder:5 },

    { questionKey:"quality_civil_work", section:"QUALITY_AND_SAFETY", sectionLabel:"Step 3 of 6 - Quality & Safety", questionText:"Quality of the civil work", inputType:"SELECT", options:["Satisfactory","Marginal","Unsatisfactory"], isRequired:true, sectionOrder:3, displayOrder:1 },
    { questionKey:"quality_civil_work_photo", section:"QUALITY_AND_SAFETY", sectionLabel:"Step 3 of 6 - Quality & Safety", questionText:"Upload image(s) for civil work", inputType:"PHOTO", isRequired:true, multiple:true, maxFiles:8, visibleWhen:{questionKey:"quality_civil_work",equals:"Satisfactory"}, sectionOrder:3, displayOrder:2 },
    { questionKey:"quality_basic_utilities_accessibility", section:"QUALITY_AND_SAFETY", sectionLabel:"Step 3 of 6 - Quality & Safety", questionText:"Provision of basic utilities and accessibility: electricity connection, tap water, functional separate toilets for women/girls, ramp/barrier-free access for Divyangjan", inputType:"SELECT", options:["Satisfactory","Marginal","Unsatisfactory"], isRequired:true, sectionOrder:3, displayOrder:3 },
    { questionKey:"quality_basic_utilities_photo", section:"QUALITY_AND_SAFETY", sectionLabel:"Step 3 of 6 - Quality & Safety", questionText:"Upload image(s) for basic utilities and accessibility", inputType:"PHOTO", isRequired:true, multiple:true, maxFiles:8, visibleWhen:{questionKey:"quality_basic_utilities_accessibility",equals:"Satisfactory"}, sectionOrder:3, displayOrder:4 },

    { questionKey:"sanctioned_cost", section:"FINANCIAL_PROGRESS", sectionLabel:"Step 4 of 6 - Financial Progress", questionText:"Sanctioned cost", inputType:"NUMBER", isRequired:true, disabled:true, sectionOrder:4, displayOrder:1 },
    { questionKey:"total_funds_released", section:"FINANCIAL_PROGRESS", sectionLabel:"Step 4 of 6 - Financial Progress", questionText:"Total funds released to the agency so far", inputType:"NUMBER", isRequired:true, disabled:true, sectionOrder:4, displayOrder:2 },

    { questionKey:"utility_functional", section:"UTILISATION_AND_HANDOVER", sectionLabel:"Step 5 of 6 - Utilisation & Handover", questionText:"Is the utility functional?", inputType:"YES_NO", isRequired:true, sectionOrder:5, displayOrder:1 },
    { questionKey:"utility_functional_photo", section:"UTILISATION_AND_HANDOVER", sectionLabel:"Step 5 of 6 - Utilisation & Handover", questionText:"Upload image(s) for utility functionality", inputType:"PHOTO", isRequired:true, multiple:true, maxFiles:8, visibleWhen:{questionKey:"utility_functional",equals:"YES"}, sectionOrder:5, displayOrder:2 },

    { questionKey:"geotagged_photos_taken", section:"GEO_TAGGING", sectionLabel:"Step 6 of 6 - Geo-tagged Photos", questionText:"Have geo-tagged photographs of the asset been taken during the visit?", inputType:"YES_NO", isRequired:true, sectionOrder:6, displayOrder:1 },
    { questionKey:"photo_front_board", section:"GEO_TAGGING", sectionLabel:"Step 6 of 6 - Geo-tagged Photos", questionText:"Front view with board", inputType:"PHOTO", isRequired:true, multiple:false, photoType:"FRONT_BOARD", visibleWhen:{questionKey:"geotagged_photos_taken",equals:"YES"}, sectionOrder:6, displayOrder:2 },
    { questionKey:"photo_interior", section:"GEO_TAGGING", sectionLabel:"Step 6 of 6 - Geo-tagged Photos", questionText:"Interior", inputType:"PHOTO", isRequired:true, multiple:false, photoType:"INTERIOR", visibleWhen:{questionKey:"geotagged_photos_taken",equals:"YES"}, sectionOrder:6, displayOrder:3 },
    { questionKey:"photo_utility_block", section:"GEO_TAGGING", sectionLabel:"Step 6 of 6 - Geo-tagged Photos", questionText:"Utility block", inputType:"PHOTO", isRequired:true, multiple:false, photoType:"UTILITY_BLOCK", visibleWhen:{questionKey:"geotagged_photos_taken",equals:"YES"}, sectionOrder:6, displayOrder:4 },
    { questionKey:"app_photo_additional", section:"GEO_TAGGING", sectionLabel:"Step 6 of 6 - Geo-tagged Photos", questionText:"Additional photos (optional)", inputType:"PHOTO", isRequired:false, multiple:true, maxFiles:8, photoType:"ADDITIONAL", visibleWhen:{questionKey:"geotagged_photos_taken",equals:"YES"}, sectionOrder:6, displayOrder:5 },
];

const getAppQuestionSet = ({ current = 1 } = {}) => {
    const sections = new Map();
    for (const question of APP_QUESTIONS) {
        if (!sections.has(question.section)) {
            sections.set(question.section, {
                section: question.section,
                sectionLabel: question.sectionLabel,
                sectionOrder: question.sectionOrder,
                questions: [],
            });
        }
        sections.get(question.section).questions.push({ ...question, options:[...(question.options || [])] });
    }
    const sectionList = [...sections.values()];
    const pageNumber = Number(current);
    if (!Number.isInteger(pageNumber) || pageNumber < 1) {
        throw Object.assign(new Error("current must be a positive page number"), { statusCode:400 });
    }
    if (pageNumber > sectionList.length) {
        throw Object.assign(new Error("current is beyond the last app questionnaire page"), { statusCode:400 });
    }
    const section = sectionList[pageNumber - 1];
    const nextpage = pageNumber < sectionList.length ? pageNumber + 1 : null;
    return {
        questions: section.questions,
        sectionName: section.sectionLabel,
        current: pageNumber,
        nextpage,
        isnextlast: nextpage === sectionList.length,
        hasNextPage: nextpage !== null,
        isLastPage: nextpage === null,
        totalPages: sectionList.length,
    };
};

module.exports = {
    APP_QUESTIONS,
    getAppQuestionSet,
};