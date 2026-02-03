const voucherController = require("../controllers/voucherController");
const routes = require("express").Router();
const {
  resPaginationDoc,
  resFound,
  resServerError,
} = require("../utils/response");

routes.post("/raiseVoucher", voucherController.raiseVoucher);
routes.get("/findAllVouchers", voucherController.getAllVouchers);


module.exports = routes;
