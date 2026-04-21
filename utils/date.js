"use strict";

const IST_OFFSET_MINUTES = 5.5 * 60;

const parseYyyyMmDd = (value) => {
  if (!value) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
};

const getCurrentISTTime = () => {
  const now = new Date();
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60 * 1000;
  return new Date(utcMs + IST_OFFSET_MINUTES * 60 * 1000);
};

module.exports = {
  parseYyyyMmDd,
  getCurrentISTTime,
};

