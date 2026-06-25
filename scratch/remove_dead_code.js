const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, '../services/dashboardService.js');
const content = fs.readFileSync(filePath, 'utf8');
const lines = content.split('\n');

// The list of blocks to delete (1-based line numbers, inclusive, in reverse order)
const blocks = [
  { start: 4273, end: 4368 },
  { start: 4102, end: 4263 },
  { start: 4096, end: 4101 },
  { start: 4028, end: 4077 },
  { start: 1291, end: 1332 },
  { start: 1281, end: 1290 },
  { start: 1267, end: 1280 },
  { start: 1245, end: 1266 },
  { start: 1241, end: 1244 },
  { start: 1203, end: 1240 },
  { start: 1148, end: 1173 },
  { start: 1141, end: 1147 },
  { start: 1131, end: 1140 },
  { start: 1128, end: 1130 },
  { start: 974,  end: 1032 },
  { start: 945,  end: 973  },
  { start: 892,  end: 944  },
  { start: 883,  end: 891  },
  { start: 869,  end: 882  },
  { start: 713,  end: 741  },
  { start: 683,  end: 687  },
  { start: 660,  end: 667  },
  { start: 594,  end: 604  },
  { start: 579,  end: 593  },
  { start: 501,  end: 516  },
  { start: 465,  end: 467  },
  { start: 418,  end: 419  },
  { start: 415,  end: 417  },
  { start: 413,  end: 414  }
];

// Delete ranges
let updatedLines = [...lines];
for (const block of blocks) {
  // Convert 1-based start/end to 0-based indices
  const startIndex = block.start - 1;
  const count = block.end - block.start + 1;
  updatedLines.splice(startIndex, count);
}

fs.writeFileSync(filePath, updatedLines.join('\n'), 'utf8');
console.log('Dead code removed successfully!');
process.exit(0);
