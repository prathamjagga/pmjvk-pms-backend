const bcrypt = require("bcryptjs");

const SALT_ROUNDS = 10;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const normalize = (value) =>
  value === null || value === undefined ? null : String(value).trim();

const hashSensitiveValue = async (value) => {
  const normalized = normalize(value);
  if (!normalized) return null;
  return bcrypt.hash(normalized, SALT_ROUNDS);
};

const compareSensitiveValue = async (plainValue, hashedValue) => {
  const normalized = normalize(plainValue);
  if (!normalized || !hashedValue) return false;
  return bcrypt.compare(normalized, hashedValue);
};

const isValidEmail = (email) => {
  const normalized = normalize(email);
  if (!normalized) return false;
  return EMAIL_REGEX.test(normalized);
};

module.exports = {
  hashSensitiveValue,
  compareSensitiveValue,
  isValidEmail,
  normalize,
};
