"use strict";

const APP_QUESTIONS = [
    { questionKey:"implementing_agency_officer_present", section:"ASSET_DETAILS", sectionLabel:"Asset Details", questionText:"Officer of implementing agency present (if any)?", inputType:"YES_NO", isRequired:true, sectionOrder:1, displayOrder:1 },
    { questionKey:"implementing_agency_officer_name", section:"ASSET_DETAILS", sectionLabel:"Asset Details", questionText:"Name of implementing agency officer", inputType:"TEXT", isRequired:true, visibleWhen:{questionKey:"implementing_agency_officer_present",equals:"YES"}, sectionOrder:1, displayOrder:2 },
    { questionKey:"implementing_agency_officer_designation", section:"ASSET_DETAILS", sectionLabel:"Asset Details", questionText:"Designation", inputType:"TEXT", isRequired:true, visibleWhen:{questionKey:"implementing_agency_officer_present",equals:"YES"}, sectionOrder:1, displayOrder:3 },

    { questionKey:"construction_completed", section:"PHYSICAL_PROGRESS", sectionLabel:"Physical Progress", questionText:"Is construction of the asset completed?", inputType:"YES_NO", isRequired:true, sectionOrder:2, displayOrder:1 },
    { questionKey:"construction_completed_photo", section:"PHYSICAL_PROGRESS", sectionLabel:"Physical Progress", questionText:"Upload photo(s) of completed construction", inputType:"MULTI_PHOTO", isRequired:true, multiple:true, maxFiles:8, photoType:"CONSTRUCTION_COMPLETED", visibleWhen:{questionKey:"construction_completed",equals:"YES"}, sectionOrder:2, displayOrder:4 },
    { questionKey:"utility_functional", section:"PHYSICAL_PROGRESS", sectionLabel:"Physical Progress", questionText:"Is the utility functional?", inputType:"YES_NO", isRequired:true, visibleWhen:{questionKey:"construction_completed",equals:"YES"}, sectionOrder:2, displayOrder:2 },
    { questionKey:"used_for_sanctioned_purpose", section:"PHYSICAL_PROGRESS", sectionLabel:"Physical Progress", questionText:"Is the asset being utilised for the purpose for which it was sanctioned?", inputType:"YES_NO", isRequired:true, visibleWhen:{questionKey:"utility_functional",equals:"YES"}, sectionOrder:2, displayOrder:3 },
    { questionKey:"work_in_progress", section:"PHYSICAL_PROGRESS", sectionLabel:"Physical Progress", questionText:"3(a). If not completed, is work in progress at site?", inputType:"YES_NO", isRequired:true, visibleWhen:{questionKey:"construction_completed",equals:"NO"}, sectionOrder:2, displayOrder:5 },
    { questionKey:"stipulated_completion_date", section:"PHYSICAL_PROGRESS", sectionLabel:"Physical Progress", questionText:"3(b). Tentative Date of Completion", inputType:"DATE", isRequired:true, visibleWhen:{questionKey:"construction_completed",equals:"NO"}, sectionOrder:2, displayOrder:6 },
    { questionKey:"current_milestone", section:"PHYSICAL_PROGRESS", sectionLabel:"Physical Progress", questionText:"3(c). Current milestone", inputType:"RADIO", options:["Foundation","Plinth Level","Superstructure","Roofing","Finishing & MEP"], isRequired:true, visibleWhen:{questionKey:"construction_completed",equals:"NO"}, sectionOrder:2, displayOrder:7 },
    { questionKey:"bottleneck_identification", section:"PHYSICAL_PROGRESS", sectionLabel:"Physical Progress", questionText:"3(d). Bottleneck identification", inputType:"MULTI_SELECT", options:["Land dispute","Forest clearance","Delay in State Share release","Agency cash flow","Contractor dispute","Scope revision","No Delay"], isRequired:true, visibleWhen:{questionKey:"construction_completed",equals:"NO"}, sectionOrder:2, displayOrder:8 },

    { questionKey:"quality_civil_work", section:"QUALITY_AND_SAFETY", sectionLabel:"Quality & Safety Assessment", questionText:"Quality of the civil work", inputType:"SELECT", options:["Satisfactory","Needs Improvement","Unsatisfactory"], isRequired:true, sectionOrder:3, displayOrder:1 },
    { questionKey:"quality_basic_utilities_accessibility", section:"QUALITY_AND_SAFETY", sectionLabel:"Quality & Safety Assessment", questionText:"Provision of basic utilities and accessibility: electricity connection, tap water, functional separate toilets for women/girls, ramp/barrier-free access for Divyangjan", inputType:"SELECT", options:["Satisfactory","Needs Improvement","Unsatisfactory"], isRequired:true, sectionOrder:3, displayOrder:2 },

    { questionKey:"photo_front_board", section:"GEO_TAGGING", sectionLabel:"Geo-tagged Photos", questionText:"Front view with board", description:"Capture the full front elevation and project information board.", inputType:"PHOTO", isRequired:true, multiple:false, photoType:"FRONT_BOARD", captureMode:"CAMERA", requiresGeoLocation:true, sectionOrder:4, displayOrder:1 },
    { questionKey:"photo_interior", section:"GEO_TAGGING", sectionLabel:"Geo-tagged Photos", questionText:"Interior", description:"Capture the internal view and condition of the asset.", inputType:"PHOTO", isRequired:true, multiple:false, photoType:"INTERIOR", captureMode:"CAMERA", requiresGeoLocation:true, sectionOrder:4, displayOrder:2 },
    { questionKey:"photo_utility_block", section:"GEO_TAGGING", sectionLabel:"Geo-tagged Photos", questionText:"Utility block", description:"Capture the utility block and associated facilities.", inputType:"PHOTO", isRequired:true, multiple:false, photoType:"UTILITY_BLOCK", captureMode:"CAMERA", requiresGeoLocation:true, sectionOrder:4, displayOrder:3 },
    { questionKey:"site_visit_video", section:"GEO_TAGGING", sectionLabel:"Geo-tagged Photos", questionText:"Site Visit Video", description:"Record a short video showing the asset and its current condition.", inputType:"VIDEO", isRequired:false, multiple:false, maxFiles:1, photoType:"SITE_VISIT_VIDEO", captureMode:"CAMERA", sectionOrder:4, displayOrder:4 },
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
        sectionName: section.sectionLabel.replace(/^Step \d+ of \d+ - /, ""),
        sectionDescription:
            section.section === "GEO_TAGGING"
                ? "Capture clear photographs of the asset during the site visit. Allow location access to record the geo-location with each photograph."
                : null,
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