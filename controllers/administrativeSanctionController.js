const {
  resServerError,
  resDocCreated,
  resReqError,
} = require("../utils/response");
const { submitSanction } = require("../services/administrativeSanctionService");

const submit = async (req, res) => {
  try {
    const userId = req?.user?.id ?? 1;
    const { sanctionDocumentPdfPath, sanctionDate, sanctionAmount, projectId } = req.body;

    const record = await submitSanction({
      sanctionDocumentPdfPath,
      sanctionDate,
      sanctionAmount,
      projectId,
      userId,
    });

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
