/**
 * DİNAMİK EXCEL DIŞA AKTARMA (Lazy Load XLSX)
 * ---------------------------------------------
 * XLSX kütüphanesi (yaklaşık 424 kB) oldukça büyük bir pakettir.
 * Bu yardımcı modül sayesinde xlsx kütüphanesi sadece kullanıcı Excel indir tuşuna
 * bastığında (on-demand) dinamik olarak yüklenir, böylece uygulamanın ilk açılış paketi
 * (JS bundle) gereksiz yere şişmez.
 */

export interface ExcelSheetData {
  name: string;
  data: any[][];
  cols?: Array<{ wch: number }>;
}

/**
 * Verilen tablo verilerini Excel dosyası olarak indirir.
 * @param sheets Excel sayfaları ve verileri
 * @param fileName Kaydedilecek dosya adı
 */
export async function downloadExcel(sheets: ExcelSheetData[], fileName: string): Promise<boolean> {
  try {
    // XLSX kütüphanesini sadece bu fonksiyona girildiğinde indiririz (Lazy Load)
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();

    for (const sheet of sheets) {
      const ws = XLSX.utils.aoa_to_sheet(sheet.data);
      if (sheet.cols) {
        ws['!cols'] = sheet.cols;
      }
      XLSX.utils.book_append_sheet(wb, ws, sheet.name);
    }

    XLSX.writeFile(wb, fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`);
    return true;
  } catch (error) {
    console.error('Excel dosyası oluşturulurken hata oluştu:', error);
    // Sessizce başarısız olmak yasaktır: kullanıcıya görünür uyarı göster
    alert(
      'Excel dosyası oluşturulamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.\n\n' +
        `Ayrıntı: ${error instanceof Error ? error.message : 'bilinmeyen hata'}`
    );
    return false;
  }
}
