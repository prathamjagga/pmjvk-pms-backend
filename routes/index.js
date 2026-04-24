let router = {};

router.vouchers = require("./vouchers");
router.projects = require("./projects");
router.login = require("./login");
router.mobile = require("./mobile");
router.master = require("./master");
router.dashboard = require("./dashboard");
router.user = require("./users");
router.files = require("./files");
router.administrativeSanction = require("./administrativeSanction");
router.announcements = require("./announcements");
router.latestUpdates = require("./latestUpdates");
router.pfms = require("./pfms");
router.roles = require("./roles");
router.contractors = require("./contractors");
router.headDeductions = require("./headDeductions");
router.notifications = require("./notifications");

module.exports = router;
