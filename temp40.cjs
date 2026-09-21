const fs = require('fs');
let code = fs.readFileSync('src/App.tsx', 'utf8');

code = code.replace(
  ": 'Öğretmen Görünümü • Yalnızca çizelge ve özet rapor'}",
  ": 'Öğretmen Görünümü'}"
);

// Fallback if the bullet is different (like a different hyphen/bullet character)
code = code.replace(
  /: 'Öğretmen Görünümü [^']+Yalnızca çizelge ve özet rapor'}/,
  ": 'Öğretmen Görünümü'}"
);

fs.writeFileSync('src/App.tsx', code);
