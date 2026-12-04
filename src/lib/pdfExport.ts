/**
 * TEK DOKUNUŞLA PDF İNDİRME (Resmî MEB A4 Standartı)
 * --------------------------------------------------
 * 1. Resmî A4 (.print-page) bloklarını 192 DPI retina kalitesinde, kayıpsız (lossless PNG) olarak yakalar.
 * 2. html2canvas onclone aşamasında ekran genişliği, ölçekleme ve taşmaları izole ederek
 *    resmî A4 boyutlarında (210mm × 297mm / 794px × 1123px) tam oranında PDF üretir.
 * 3. En-boy oranı (aspect ratio) kesin olarak korunur; dikeyde sünme veya basılma olmaz.
 * 4. Türkçe karakterler, mühür & imza ve dipnotlar ekrandaki biçimle birebir basılır.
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

      const captureScale =
        typeof window !== 'undefined' && window.devicePixelRatio
          ? Math.min(3, Math.max(2.25, window.devicePixelRatio))
          : 2.5;
      const canvas = await html2canvas(pageEl, {
        scale: captureScale, // Yüksek DPI retina keskinliği (metin ve imza netliği)
        backgroundColor: '#ffffff',
        useCORS: true,
        allowTaint: true,
        logging: false,
        imageTimeout: 0,
        windowWidth: 840,
        scrollX: 0,
        scrollY: 0,
        onclone: (_clonedDoc, clonedEl) => {
          // Klonlanan sayfada resmî A4 oranlarını ve taşmasız yazı yerleşimini kilitle
          clonedEl.style.width = '794px';
          clonedEl.style.minWidth = '794px';
          clonedEl.style.maxWidth = '794px';
          clonedEl.style.minHeight = '1123px';
          clonedEl.style.boxSizing = 'border-box';
          clonedEl.style.boxShadow = 'none';
          clonedEl.style.borderRadius = '0';
          clonedEl.style.border = 'none';
          clonedEl.style.transform = 'none';
          clonedEl.style.zoom = '1';
          clonedEl.style.margin = '0 auto';

          if (clonedEl.parentElement) {
            clonedEl.parentElement.style.padding = '0';
            clonedEl.parentElement.style.margin = '0';
            clonedEl.parentElement.style.background = '#ffffff';
          }

          // Hücre içi metin dikey hizalamasını garantiye al
          const cells = clonedEl.querySelectorAll('th, td');
          cells.forEach((node) => {
            const htmlNode = node as HTMLElement;
            htmlNode.style.verticalAlign = 'middle';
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

      const imgProps = pdf.getImageProperties(imgData);
      const pdfWidth = A4_WIDTH_MM;
      const pdfHeight = (imgProps.height * pdfWidth) / imgProps.width;

      if (i > 0) pdf.addPage();

      // En-boy oranını (aspect ratio) kesinlikle koruyarak A4 içine yerleştir (sünme/basılma yok)
      if (pdfHeight <= A4_HEIGHT_MM + 0.5) {
        pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, Math.min(A4_HEIGHT_MM, pdfHeight), undefined, 'FAST');
      } else {
        const fitWidth = (imgProps.width * A4_HEIGHT_MM) / imgProps.height;
        const xOffset = Math.max(0, (A4_WIDTH_MM - fitWidth) / 2);
        pdf.addImage(imgData, 'PNG', xOffset, 0, fitWidth, A4_HEIGHT_MM, undefined, 'FAST');
      }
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
