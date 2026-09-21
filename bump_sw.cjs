const fs = require('fs');
let swCode = fs.readFileSync('public/sw.js', 'utf8');

swCode = swCode.replace(/const CACHE_NAME = 'nobetpro-ai-v3';/, "const CACHE_NAME = 'nobetpro-ai-v4';");

fs.writeFileSync('public/sw.js', swCode);
