function normalizeName(value) {
    if (!value) return "";
    return value
        .toLowerCase()
        .replace(/&/g, "and")
        .replace(/[^a-z0-9]/g, "")
        .trim();
}

module.exports = { normalizeName };