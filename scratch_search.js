const fs = require('fs');
const path = require('path');

function searchFiles(dir, pattern) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    if (fs.statSync(fullPath).isDirectory()) {
      if (file !== 'node_modules') {
        searchFiles(fullPath, pattern);
      }
    } else if (file.endsWith('.js')) {
      const content = fs.readFileSync(fullPath, 'utf8');
      if (content.includes(pattern)) {
        console.log(`Found "${pattern}" in: ${fullPath}`);
        // Let's print the line and surrounding lines
        const lines = content.split('\n');
        lines.forEach((line, idx) => {
          if (line.includes(pattern)) {
            console.log(`Line ${idx + 1}: ${line.trim()}`);
          }
        });
      }
    }
  }
}

console.log("Searching for 'may match someone's lost item'...");
searchFiles(__dirname, "may match someone");
console.log("\nSearching for 'Your claim has been approved'...");
searchFiles(__dirname, "claim has been approved");
console.log("\nSearching for 'A potential match was found'...");
searchFiles(__dirname, "potential match was found");
