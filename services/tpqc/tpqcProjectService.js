"use strict";

const db = require("../../models");

const {
    projects,
    tpqcQuestionnaires,
} = db;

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
| Get Project + userProjects Access
|--------------------------------------------------------------------------
|
| Project access is controlled through the existing userProjects table.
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

    const userProject = await db.userProjects.findOne({
        where: {
            userId,
            projectId,
            isActive: true,
        },
    });

    if (!userProject) {
        const error = new Error(
            "You are not authorized to access this project"
        );

        error.statusCode = 403;

        throw error;
    }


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
        userProject,
    };
};


/*
|--------------------------------------------------------------------------
| Find Matching Published Questionnaire
|--------------------------------------------------------------------------
|
| Project:
|
| Project and questionnaire mapping:
| project.sectorId = questionnaire.sectorId
| project.projectTypeId = questionnaire.projectTypeId
| project.projectSubTypeId = questionnaire.archetypeId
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
| userProjects access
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
        userProject,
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
        userProject,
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