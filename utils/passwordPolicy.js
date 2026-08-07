"use strict";

const bcrypt = require("bcryptjs");

const APP_CONTEXT_TERMS = ["pmjvk", "admin", "password", "pass"];
const PASSWORD_HISTORY_LIMIT = 5;

/**
 * Returns an error string if the password contains the username or known
 * contextual app strings. Returns null if the password is acceptable.
 */
function checkContextualPassword(password, username) {
  const lower = password.toLowerCase();
  if (username && lower.includes(username.toLowerCase())) {
    return "Password must not contain your username.";
  }
  for (const term of APP_CONTEXT_TERMS) {
    if (lower.includes(term)) {
      return `Password must not contain the word "${term}".`;
    }
  }
  return null;
}

/**
 * Returns true if the new password matches any hash in the stored history array.
 */
async function isPasswordReused(newPassword, historyHashes) {
  if (!Array.isArray(historyHashes) || historyHashes.length === 0) return false;
  for (const hash of historyHashes) {
    if (typeof hash === "string" && hash.startsWith("$2")) {
      if (await bcrypt.compare(newPassword, hash)) return true;
    }
  }
  return false;
}

/**
 * Returns an updated history array with the new hash prepended and trimmed to limit.
 */
function buildUpdatedHistory(newHash, existingHistory) {
  const prev = Array.isArray(existingHistory) ? existingHistory : [];
  return [newHash, ...prev].slice(0, PASSWORD_HISTORY_LIMIT);
}

module.exports = { checkContextualPassword, isPasswordReused, buildUpdatedHistory };
