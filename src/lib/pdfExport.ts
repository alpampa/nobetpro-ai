/**
 * TEK DOKUNUŞLA PDF İNDİRME (resmî A4 sayfaları)
 * ---------------------------------------------
 * Tarayıcının yazdırma penceresi (kullanıcı "yazıya yönlendiriliyor" diye şikâyet etti)
 * yerine doğrudan bir `.pdf` dosyası indirir.
 *
 * - `jspdf` ve `html2canvas` YALNIZCA indirme anında (tembel/dynamic import) yüklenir;
 *   ana paket büyümez.
 * - Kaynak sayfalar `.print-page` sınıflı A4 bloklarıdır; yazdırma çıktısıyla aynı içerik.
 * - Mobilde A4 önizlemesi CSS ile gizlendiği için indirme sırasında geçici olarak
 *   görünür yapılır (`.pdf-capturing`) ve işlem biter bitmez tekrar gizlenir.
 * - Herhangi bir aşama başarısız olursa çağıran taraf yazdırma penceresine düşebilir.
 */

/** A4 genişliği (mm) — jsPDF formatıyla uyumlu. */
const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame !== 'function') {
      setTimeout(resolve, 30);
      return;
    }
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

/** Dosya adı için güvenli metin (Türkçe karakterler korunur, yasak karakterler atılır). */
export function safePdfFileName(raw: string): string {
  const clean = (raw || 'Nobet_Cizelgesi')
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${clean || 'Nobet_Cizelgesi'}.pdf`;
}

/** Sayfada yazdırılabilir A4 bloklarını döndürür (yazdırma çıktısıyla aynı içerik). */
export function collectPrintPages(root: ParentNode = document): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('.print-page'));
}

export interface PdfExportResult {
  ok: boolean;
  pageCount?: number;
  error?: string;
}

/**
 * Yazdırılabilir A4 sayfalarını tek bir PDF dosyasına çevirip indirir.
 * Mobilde gizli olan A4 bloğu işlem süresince geçici olarak görünür yapılır.
 */
export async function downloadPrintablePagesAsPdf(fileName: string): Promise<PdfExportResult> {
  if (typeof document === 'undefined') return { ok: false, error: 'Bu ortamda PDF üretilemez.' };

  const hiddenWrappers = Array.from(
    document.querySelectorAll<HTMLElement>('.teacher-mobile-hide-a4')
  );
  hiddenWrappers.forEach((el) => el.classList.add('pdf-capturing'));

  // Telefonda ekrana sığdırma (zoom) açıkken yakalanan sayfa küçük çıkmasın:
  // yakalama süresince zoom sıfırlanır, işlem bitince eski değer geri konur.
  const zoomed = Array.from(document.querySelectorAll<HTMLElement>('.a4-fit-scale'));
  const previousZoom = zoomed.map((el) => el.style.zoom);
  zoomed.forEach((el) => {
    el.style.zoom = '1';
  });

  try {
    await nextFrame();

    const pages = Array.from(document.querySelectorAll<HTMLElement>('.print-page'));
    if (pages.length === 0) {
      return { ok: false, error: 'Yazdırılabilir resmî sayfa bulunamadı.' };
    }

    const [{ jsPDF }, html2canvasModule] = await Promise.all([
      import('jspdf'),
      import('html2canvas'),
    ]);
    const html2canvas = html2canvasModule.default;

    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });

    for (let i = 0; i < pages.length; i += 1) {
      const canvas = await html2canvas(pages[i], {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
        windowWidth: pages[i].scrollWidth,
      });
      if (!canvas.width || !canvas.height) {
        return { ok: false, error: `${i + 1}. sayfa görüntülenemedi.` };
      }
      const imageHeight = Math.min((canvas.height / canvas.width) * A4_WIDTH_MM, A4_HEIGHT_MM);
      if (i > 0) pdf.addPage();
      pdf.addImage(
        canvas.toDataURL('image/jpeg', 0.92),
        'JPEG',
        0,
        0,
        A4_WIDTH_MM,
        imageHeight
      );
    }

    pdf.save(fileName);
    return { ok: true, pageCount: pages.length };
  } catch (e) {
    return { ok: false, error: (e as Error).message || 'PDF oluşturulamadı.' };
  } finally {
    hiddenWrappers.forEach((el) => el.classList.remove('pdf-capturing'));
    zoomed.forEach((el, i) => {
      el.style.zoom = previousZoom[i] || '';
    });
  }
}
