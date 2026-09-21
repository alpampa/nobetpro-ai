const fs = require('fs');

let utilsCode = fs.readFileSync('src/lib/utils.ts', 'utf8');
if (!utilsCode.includes('generatePermanentShareId')) {
  utilsCode += `
/** 
 * Okul adından kalıcı, temiz ve Türkçe karakterlerden arındırılmış bir paylaşım ID'si üretir.
 * Örn: "Zeynep Kamil İlkokulu" -> "zeynep-kamil-ilkokulu-nobet"
 * Google Client ID gibi karışık karakterlerin URL'ye sızmasını engeller.
 */
export function generatePermanentShareId(okulAdi: string): string {
  const clean = (okulAdi || 'okul').toLocaleLowerCase('tr-TR')
    .replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's')
    .replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .replace(/[^a-z0-9]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return \`\${clean || 'okul'}-nobet\`;
}
`;
  fs.writeFileSync('src/lib/utils.ts', utilsCode);
}
