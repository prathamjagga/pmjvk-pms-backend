const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, '../services/dashboardService.js');
const content = fs.readFileSync(filePath, 'utf8');

// Simple regex parser to find all const definitions
const constRegex = /const\s+([a-zA-Z0-9_]+)\s*=/g;
let match;
const defined = [];
while ((match = constRegex.exec(content)) !== null) {
  defined.push(match[1]);
}

const unused = [];
for (const name of defined) {
  // Check how many times the name appears in the file
  const escName = name.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
  const countRegex = new RegExp('\\b' + escName + '\\b', 'g');
  const count = (content.match(countRegex) || []).length;
  
  // If count is 1, it is only where it is defined, so it is unused!
  // Note: we check if it is exported in module.exports.
  const isExported = new RegExp('\\b' + escName + '\\b', 'g').test(content.slice(content.lastIndexOf('module.exports')));
  
  if (count === 1 && !isExported) {
    unused.push(name);
  }
}

console.log('Unused constants/functions defined in dashboardService.js:');
console.log(JSON.stringify(unused, null, 2));
process.exit(0);
