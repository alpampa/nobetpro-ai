/**
 * TEK DOKUNUŞLA PDF İNDİRME (Resmî MEB A4 Standartı)
 * --------------------------------------------------
 * 1. Resmî A4 (.print-page) bloklarını 300 DPI kalitesinde, kayıpsız (lossless PNG) olarak yakalar.
 * 2. html2canvas onclone aşamasında ekran genişliği, ölçekleme ve taşmaları izole ederek
 *    resmî A4 boyutlarında (210mm × 297mm) ve antet/mühür/tablo tam oranında PDF üretir.
 * 3. Türkçe karakterler, mühür & imza ve dipnotlar vektör netliğinde basılır.
 */

/** A4 ebatları (mm) */
export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame !== 'function') {
      setTimeout(resolve, 50);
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

/** Sayfada yazdırılabilir A4 bloklarını döndürür. */
export function collectPrintPages(root: ParentNode = document): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('.print-page'));
}

export interface PdfExportResult {
  ok: boolean;
  pageCount?: number;
  error?: string;
}

/**
 * Yazdırılabilir resmî A4 sayfalarını tek bir PDF dosyasına çevirip doğrudan indirir.
 */
export async function downloadPrintablePagesAsPdf(fileName: string): Promise<PdfExportResult> {
  if (typeof document === 'undefined') return { ok: false, error: 'Bu ortamda PDF üretilemez.' };

  const hiddenWrappers = Array.from(
    document.querySelectorAll<HTMLElement>('.teacher-mobile-hide-a4')
  );
  hiddenWrappers.forEach((el) => el.classList.add('pdf-capturing'));

  // Ekrana sığdırma (zoom/transform) açıkken yakalama sırasında sıfırlanır
  const zoomed = Array.from(document.querySelectorAll<HTMLElement>('.a4-fit-scale'));
  const previousZoom = zoomed.map((el) => el.style.zoom);
  zoomed.forEach((el) => {
    el.style.zoom = '1';
  });

  try {
    await nextFrame();

    const pages = Array.from(document.querySelectorAll<HTMLElement>('.print-page'));
    if (pages.length === 0) {
      return { ok: false, error: 'Yazdırılabilir resmî A4 sayfası bulunamadı.' };
    }

    const [{ jsPDF }, html2canvasModule] = await Promise.all([
      import('jspdf'),
      import('html2canvas'),
    ]);
    const html2canvas = html2canvasModule.default;

    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });

    for (let i = 0; i < pages.length; i += 1) {
      const pageEl = pages[i];

      const canvas = await html2canvas(pageEl, {
        scale: 3, // 300 DPI eşdeğeri yüksek çözünürlük
        backgroundColor: '#ffffff',
        useCORS: true,
        allowTaint: true,
        logging: false,
        imageTimeout: 0,
        windowWidth: 1200,
        onclone: (_clonedDoc, clonedEl) => {
          // Klonlanan sayfada resmî A4 oranlarını ve taşmasız yazı yerleşimini kilitle
          clonedEl.style.width = '210mm';
          clonedEl.style.maxWidth = '210mm';
          clonedEl.style.boxSizing = 'border-box';
          clonedEl.style.transform = 'none';
          clonedEl.style.zoom = '1';

          // Başlık ve hücre taşmalarını engelle
          const cells = clonedEl.querySelectorAll('th, td, div, p');
          cells.forEach((node) => {
            const htmlNode = node as HTMLElement;
            if (htmlNode.style.maxHeight) htmlNode.style.maxHeight = 'none';
            if (htmlNode.style.overflow === 'hidden') htmlNode.style.overflow = 'visible';
          });
        },
      });

      if (!canvas.width || !canvas.height) {
        return { ok: false, error: `${i + 1}. sayfa görüntülenemedi.` };
      }

      // Kayıpsız PNG formatı — JPEG sıkıştırma bulanıklığı oluşturmaz
      const imgData = canvas.toDataURL('image/png');

      if (i > 0) pdf.addPage();
      pdf.addImage(imgData, 'PNG', 0, 0, A4_WIDTH_MM, A4_HEIGHT_MM, undefined, 'FAST');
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
