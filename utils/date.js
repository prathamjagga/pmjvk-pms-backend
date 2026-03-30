"use strict";

const parseYyyyMmDd = (value) => {
  if (!value) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
};

module.exports = {
  parseYyyyMmDd,
};

