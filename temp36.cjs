const fs = require('fs');

function replaceInFile(filePath) {
  let code = fs.readFileSync(filePath, 'utf8');
  
  // Update imports
  if (!code.includes('generatePermanentShareId')) {
    code = code.replace(
      "getShareUrl,",
      "getShareUrl,\n    generatePermanentShareId,"
    );
  }

  // Replace school.id logic
  code = code.replace(
    /school\.id\s*\|\|\s*plan\.id/g,
    "generatePermanentShareId(school.okulAdi)"
  );
  
  code = code.replace(
    /school\.id\s*\|\|\s*target\.id/g,
    "generatePermanentShareId(school.okulAdi)"
  );

  fs.writeFileSync(filePath, code);
}

replaceInFile('src/features/exportHub/ExportHubView.tsx');
replaceInFile('src/features/dutyPlans/DutyPlansView.tsx');
