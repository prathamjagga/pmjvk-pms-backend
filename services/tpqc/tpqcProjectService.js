"use strict";

const db = require("../../models");

const {
    projects,
    tpqcQuestionnaires,
} = db;

const {
    checkProjectAccess: checkTpqcProjectAccess,
} = require("./tpqcProjectAllocationService");


/*
|--------------------------------------------------------------------------
| Get Current User ID
|--------------------------------------------------------------------------
*/

const getCurrentUserId = (req) => {
    return (
        req?.user?.userId ||
        req?.user?.Id ||
        req?.user?.id ||
        process.env.TPQC_TEST_USER_ID ||
        process.env.TPQC_ADMIN_USER_ID ||
        null
    );
};


/*
|--------------------------------------------------------------------------
| Get Project + TPQC Allocation
|--------------------------------------------------------------------------
|
| TPQC project access is controlled through:
|
| tpqc_project_allocations
|
| NOT userProjects
|
|--------------------------------------------------------------------------
*/

const getProjectForUser = async ({
    req,
    projectId,
}) => {

    const userId =
        getCurrentUserId(req);

    if (!userId) {
        const error = new Error(
            "Current user could not be determined"
        );

        error.statusCode = 401;

        throw error;
    }

    if (!projectId) {
        const error = new Error(
            "Project ID is required"
        );

        error.statusCode = 400;

        throw error;
    }


    /*
    |--------------------------------------------------------------------------
    | Check TPQC Project Allocation
    |--------------------------------------------------------------------------
    */

    const allocation =
        await checkTpqcProjectAccess({
            userId,
            projectId,
        });


    /*
    |--------------------------------------------------------------------------
    | Get Project
    |--------------------------------------------------------------------------
    */

    const project =
        await projects.findByPk(
            projectId
        );


    if (!project) {

        const error = new Error(
            "Project not found"
        );

        error.statusCode = 404;

        throw error;
    }


    return {
        project,
        allocation,
    };
};


/*
|--------------------------------------------------------------------------
| Find Matching Published Questionnaire
|--------------------------------------------------------------------------
|
| Project:
|
| sectorId
| projectTypeId
| projectSubTypeId
|
| Questionnaire:
|
| sectorId
| projectTypeId
| archetypeId
|
| Mapping:
|
| project.sectorId
|       =
| questionnaire.sectorId
|
| project.projectTypeId
|       =
| questionnaire.projectTypeId
|
| project.projectSubTypeId
|       =
| questionnaire.archetypeId
|
|--------------------------------------------------------------------------
*/

const getMatchingQuestionnaire = async ({
    project,
}) => {

    const sectorId =
        project.sectorId;

    const projectTypeId =
        project.projectTypeId;

    const archetypeId =
        project.projectSubTypeId;


    /*
    |--------------------------------------------------------------------------
    | Validate Project Mapping
    |--------------------------------------------------------------------------
    */

    if (!sectorId) {

        const error = new Error(
            "Project sector mapping is missing"
        );

        error.statusCode = 400;

        throw error;
    }


    if (!projectTypeId) {

        const error = new Error(
            "Project type mapping is missing"
        );

        error.statusCode = 400;

        throw error;
    }


    if (!archetypeId) {

        const error = new Error(
            "Project archetype mapping is missing"
        );

        error.statusCode = 400;

        throw error;
    }


    /*
    |--------------------------------------------------------------------------
    | Find Published Questionnaire
    |--------------------------------------------------------------------------
    */

    const questionnaire =
        await tpqcQuestionnaires.findOne({

            where: {

                sectorId,

                projectTypeId,

                archetypeId,

                status: "PUBLISHED",
            },

            order: [
                ["version", "DESC"],
                ["createdAt", "DESC"],
            ],
        });


    if (!questionnaire) {

        const error = new Error(
            "No published TPQC questionnaire found for this project's Sector, Archetype and Project Type"
        );

        error.statusCode = 404;

        throw error;
    }


    return questionnaire;
};


/*
|--------------------------------------------------------------------------
| Get Project Questionnaire
|--------------------------------------------------------------------------
|
| Complete flow:
|
| User
|   ↓
| TPQC Project Allocation
|   ↓
| Project
|   ↓
| Sector + Archetype + Project Type
|   ↓
| Published Questionnaire
|
|--------------------------------------------------------------------------
*/

const getProjectQuestionnaire = async ({
    req,
    projectId,
}) => {

    const {
        project,
        allocation,
    } =
        await getProjectForUser({
            req,
            projectId,
        });


    const questionnaire =
        await getMatchingQuestionnaire({
            project,
        });


    return {
        project,
        allocation,
        questionnaire,
    };
};


/*
|--------------------------------------------------------------------------
| Exports
|--------------------------------------------------------------------------
*/

module.exports = {

    getCurrentUserId,

    getProjectForUser,

    getMatchingQuestionnaire,

    getProjectQuestionnaire,

};