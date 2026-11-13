"use strict";

const { AsyncLocalStorage } = require("async_hooks");
const crypto = require("crypto");

// Carries the current request through async code (controllers -> services -> Sequelize hooks)
// so DB change logs can say which request and which user made the change.
const storage = new AsyncLocalStorage();

const runWithRequest = (req, fn) => {
  req.requestId = req.requestId || crypto.randomUUID();
  return storage.run({ req }, fn);
};

// Who/what is behind the code currently running. Outside a request (cron jobs, sync scripts) → "system".
const currentActor = () => actorFromReq(storage.getStore()?.req);

const actorFromReq = (req) => {
  if (!req) return { requestId: null, user: "system", method: null, url: null, ip: null };
  let user = "anonymous";
  if (req.user) user = { userId: req.user.userId ?? null, phoneNumber: req.user.phoneNumber ?? null };
  else if (req.isServiceCall) user = "service-key";
  return {
    requestId: req.requestId,
    user,
    method: req.method,
    url: req.originalUrl || req.url,
    ip: req.ip || null,
  };
};

module.exports = { runWithRequest, currentActor, actorFromReq };
