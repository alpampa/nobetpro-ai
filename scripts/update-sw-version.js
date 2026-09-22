import fs from 'fs';
import path from 'path';

const swPath = path.resolve('public/sw.js');

try {
  const fileContent = fs.readFileSync(swPath, 'utf8');
  const timestamp = Date.now();
  const newCacheName = `nobetpro-ai-${timestamp}`;
  
  // CACHE_NAME satırını bulup yenisiyle değiştiren regex
  const updatedContent = fileContent.replace(
    /const CACHE_NAME = 'nobetpro-ai-[^']*'/g,
    `const CACHE_NAME = '${newCacheName}'`
  );
  
  fs.writeFileSync(swPath, updatedContent, 'utf8');
  console.log(`[Cache Buster] sw.js CACHE_NAME başarıyla güncellendi: ${newCacheName}`);
} catch (error) {
  console.error('[Cache Buster] sw.js güncellenirken hata oluştu:', error.message);
}
