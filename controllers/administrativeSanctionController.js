const {
  resServerError,
  resDocCreated,
  resReqError,
} = require("../utils/response");
const { submitSanction } = require("../services/administrativeSanctionService");
const notificationService = require("../services/notificationService");

const submit = async (req, res) => {
  try {
    const userId = req?.user?.userId || req?.user?.id || null;
    const { sanctionDocumentPdfPath, sanctionDate, sanctionAmount, projectId } = req.body;

    const record = await submitSanction({
      sanctionDocumentPdfPath,
      sanctionDate,
      sanctionAmount,
      projectId,
      userId,
    });

    try {
      await notificationService.notifyUsers({
        userIds: [userId],
        title: "Administrative Sanction Submitted",
        message: `Administrative sanction submitted for project ${projectId}.`,
        type: "ADMINISTRATIVE_SANCTION_SUBMITTED",
        entityType: "PROJECT",
        entityId: projectId || null,
        meta: { sanctionAmount: sanctionAmount || null, sanctionDate: sanctionDate || null },
        createdBy: userId,
        updatedBy: userId,
      });
    } catch (notificationError) {
      console.error("Failed to create administrative sanction notifications:", notificationError);
    }

    return resDocCreated(res, record);
  } catch (error) {
    if (error?.isValidation) {
      return resReqError(res, error.message);
    }
    console.error(error);
    return resServerError(res, error);
  }
};

module.exports = { submit };
