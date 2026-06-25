const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, '../services/dashboardService.js');
const content = fs.readFileSync(filePath, 'utf8');
const lines = content.split('\n');

console.log('Scanning for commented-out code blocks...');

const codeKeywords = ['const', 'let', 'await', 'select', 'where', 'from', 'inner join', 'left join', 'function', 'class', 'return', 'db.'];

for (let i = 0; i < lines.length; i++) {
  const line = lines[i].trim();
  if (line.startsWith('//')) {
    const commentText = line.replace(/^\/\/+\s*/, '').trim();
    // Check if the comment looks like code by counting keywords
    const matches = codeKeywords.filter(k => commentText.toLowerCase().includes(k));
    if (matches.length >= 2 && commentText.length > 10) {
      console.log(`Possible commented code at line ${i + 1}:`);
      console.log(`  ${line}`);
    }
  }
}

// Also check for multiline comment blocks /* ... */
const blockCommentRegex = /\/\*([\s\S]*?)\*\//g;
let match;
while ((match = blockCommentRegex.exec(content)) !== null) {
  const text = match[1];
  const linesCount = text.split('\n').length;
  if (linesCount > 3) {
    const matches = codeKeywords.filter(k => text.toLowerCase().includes(k));
    if (matches.length >= 3 && !text.includes('───')) {
      const index = match.index;
      const startLine = content.slice(0, index).split('\n').length;
      console.log(`Possible commented block starting at line ${startLine}:`);
      console.log(text.slice(0, 150) + '...');
    }
  }
}
process.exit(0);
