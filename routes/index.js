let router = {};

router.public = require("./public");
router.projects = require("./projects");
router.login = require("./login");
router.mobile = require("./mobile");
router.master = require("./master");
router.dashboard = require("./dashboard");
router.user = require("./users");
router.files = require("./files");
router.administrativeSanction = require("./administrativeSanction");
router.proposal = require("./proposal");
router.announcements = require("./announcements");
router.latestUpdates = require("./latestUpdates");
router.roles = require("./roles");
router.contractors = require("./contractors");
router.notifications = require("./notifications");
router.gatishakti = require("./gatishakti");
router.financeAdmin = require("./financeAdmin");
router.auditLogs = require("./auditLogs");
router.reports = require("./reports");
router.nirdpr = require("./nirdpr");
router.dmwo = require("./dmwo");
router.qpr = require("./qpr");

module.exports = router;
