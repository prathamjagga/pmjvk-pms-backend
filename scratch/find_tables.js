const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, '../services/dashboardService.js');
const content = fs.readFileSync(filePath, 'utf8');

const regex = /\bdb\.([a-zA-Z0-9]+)\b/g;
let match;
const matches = new Set();
while ((match = regex.exec(content)) !== null) {
  if (match[1] !== 'Sequelize' && match[1] !== 'sequelize') {
    matches.add(match[1]);
  }
}

console.log('Tables/Models used:');
console.log(Array.from(matches).sort());
process.exit(0);
