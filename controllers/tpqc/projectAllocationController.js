"use strict";

const allocationService = require("../../services/tpqc/tpqcProjectAllocationService");

const {
    successResponse,
    errorResponse,
} = require("../../utils/tpqcResponse");


/*
|--------------------------------------------------------------------------
| Get Current User ID
|--------------------------------------------------------------------------
*/

const getUserId = (req) => {
    return (
        req.user?.userId ||
        req.user?.id ||
        req.user?.Id
    );
};


/*
|--------------------------------------------------------------------------
| ADMIN
| Allocate Project to User
|--------------------------------------------------------------------------
|
| POST /api/tpqc/project-allocations
|
| Body:
|
| {
|     "userId": "USER_ID",
|     "projectId": "PROJECT_ID",
|     "role": "FO"
| }
|
|--------------------------------------------------------------------------
*/

const allocateProject = async (
    req,
    res
) => {

    try {

        const assignedBy =
            getUserId(req);

        if (!assignedBy) {
            const error =
                new Error(
                    "Current user could not be determined"
                );

            error.statusCode = 401;

            throw error;
        }


        const {
            userId,
            projectId,
            role,
            remarks,
        } = req.body || {};


        if (!userId) {
            const error =
                new Error(
                    "userId is required"
                );

            error.statusCode = 400;

            throw error;
        }


        if (!projectId) {
            const error =
                new Error(
                    "projectId is required"
                );

            error.statusCode = 400;

            throw error;
        }


        const result =
            await allocationService.allocateProject({
                userId,
                projectId,
                role,
                assignedBy,
                remarks,
            });


        return successResponse(
            res,
            result,
            "Project allocated successfully",
            201
        );

    } catch (error) {

        return errorResponse(
            res,
            error
        );
    }
};


/*
|--------------------------------------------------------------------------
| ADMIN
| List Project Allocations
|--------------------------------------------------------------------------
|
| GET /api/tpqc/project-allocations
|
|--------------------------------------------------------------------------
*/

const getProjectAllocations = async (
    req,
    res
) => {

    try {

        const result =
            await allocationService
                .getProjectAllocations(
                    req.query
                );


        return successResponse(
            res,
            result,
            "Project allocations fetched successfully"
        );

    } catch (error) {

        return errorResponse(
            res,
            error
        );
    }
};


/*
|--------------------------------------------------------------------------
| USER
| Get My Allocated Projects
|--------------------------------------------------------------------------
|
| GET /api/tpqc/my-projects
|
|--------------------------------------------------------------------------
*/

const getMyProjects = async (
    req,
    res
) => {

    try {

        const userId =
            getUserId(req);

        if (!userId) {
            const error =
                new Error(
                    "Current user could not be determined"
                );

            error.statusCode = 401;

            throw error;
        }


        const result =
            await allocationService
                .getUserAllocatedProjects(
                    userId
                );


        return successResponse(
            res,
            result,
            "Assigned projects fetched successfully"
        );

    } catch (error) {

        return errorResponse(
            res,
            error
        );
    }
};


/*
|--------------------------------------------------------------------------
| ADMIN
| Deactivate Project Allocation
|--------------------------------------------------------------------------
|
| DELETE /api/tpqc/project-allocations/:allocationId
|
|--------------------------------------------------------------------------
*/

const deallocateProject = async (
    req,
    res
) => {

    try {

        const assignedBy =
            getUserId(req);

        if (!assignedBy) {
            const error =
                new Error(
                    "Current user could not be determined"
                );

            error.statusCode = 401;

            throw error;
        }


        const {
            allocationId,
        } = req.params;


        if (!allocationId) {
            const error =
                new Error(
                    "allocationId is required"
                );

            error.statusCode = 400;

            throw error;
        }


        const result =
            await allocationService
                .deallocateProject({
                    allocationId,
                    assignedBy,
                });


        return successResponse(
            res,
            result,
            "Project allocation deactivated successfully"
        );

    } catch (error) {

        return errorResponse(
            res,
            error
        );
    }
};


module.exports = {

    allocateProject,

    getProjectAllocations,

    getMyProjects,

    deallocateProject,

};