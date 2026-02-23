let router = {};

router.vouchers = require("./vouchers");
router.projects = require("./projects");
router.login = require("./login");
router.mobile = require("./mobile");
router.master = require("./master");
router.user = require("./users");
router.administrativeSanction = require("./administrativeSanction");

module.exports = router;
