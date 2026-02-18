const db = require("../models");
const vouchers = db.vouchers;

const {
  resServerError,
  resDocCreated,
  resDocUpdated,
  resFound,
  resNotFound,
  resErrorOccured,
  resReqError,
} = require("../utils/response");

const raiseVoucher = async (req, res) => {
  try {
    const { projectId } = req.body;

    if (!projectId) {
      return resReqError(res, "Project not selected");
    }

    const lastVoucher = await vouchers.findOne({
      where: { projectId },
      order: [["createdAt", "DESC"]],
    });

    let nextVoucherNumber = `${projectId}-01`;

    if (lastVoucher) {
      const lastNo = parseInt(
        lastVoucher.voucherNumber.split("-")[1],
        10
      );

      if (lastNo >= 99) {
        return resReqError(res, "Voucher limit exceeded for this project");
      }

      nextVoucherNumber = `${projectId}-${String(lastNo + 1).padStart(2, "0")}`;
    }

    const payload = {
      ...req.body,
      voucherNumber: nextVoucherNumber,
    };

    const result = await vouchers.create(payload);
    return resFound(res, result);

  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};



const getAllVouchers = async (req, res) => {
  try {
    const result = await vouchers.findAll({
      order: [
        ["createdAt", "DESC"],
        ["updatedAt", "DESC"],
      ],
    });
     return resFound(res, result);  
  } catch (error) {
    return { res, error };
  }
};


module.exports = {getAllVouchers,raiseVoucher};
