import * as XLSX from 'xlsx';
import { DutyPlan, SchoolProfile, Teacher, DutyArea, CalendarEvent, AuditLog } from '../../types';
import { formatDateTR, getDayNameTR, getDutyVicePrincipalName } from '../../lib/utils';

// ---------------------------------------------------------------------------
// NÖBET TALİMATNAMESİ (resmi A4 evrak) — içerik modeli
// ---------------------------------------------------------------------------

export interface DirectiveSection {
  heading: string;
  paragraphs?: string[];
  items?: string[];
}

export interface DirectiveAreaRow {
  area: string;
  block: string;
  days: string;
  dutyDays: string;
}

export interface DutyDirective {
  schoolLine: string;
  title: string;
  subtitle: string;
  periodLine: string;
  documentDate: string;
  sections: DirectiveSection[];
  areaRows: DirectiveAreaRow[];
  vpRotation: string[];
  signatories: { name: string; title: string }[];
  footnotes: string[];
}

const DAY_NAMES_SHORT = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

function signatureOrBlank(value: string | undefined): string {
  return value || '';
}

/**
 * Plan + okul verisinden resmi nöbet talimatnamesi içeriğini üretir (saf fonksiyon).
 */
export function buildDutyDirective(
  school: SchoolProfile,
  plan: DutyPlan,
  teachers: Teacher[],
  areas: DutyArea[],
  calendar: CalendarEvent[] = []
): DutyDirective {
  const uniqueDates = Array.from(new Set(plan.assignments.map((a) => a.date))).sort();
  const schoolLine = [school.il, school.ilce].filter(Boolean).join(' ') + (school.il || school.ilce ? ' ' : '');

  const areaRows: DirectiveAreaRow[] = areas.map((area) => {
    const activeDays =
      area.activeDays && area.activeDays.length > 0
        ? area.activeDays.map((d) => DAY_NAMES_SHORT[d]).join(', ')
        : 'Her gün';
    const dutyDays = uniqueDates.filter((d) => plan.assignments.some((a) => a.date === d && a.areaId === area.id)).length;
    return {
      area: area.name,
      block: area.block || 'İlkokul',
      days: activeDays,
      dutyDays: `${dutyDays} gün`,
    };
  });

  const vpRotationSet: string[] = [];
  uniqueDates.forEach((d) => {
    const holiday = calendar.find((h) => d >= h.startDate && d <= h.endDate && h.isNoDutyDay);
    if (holiday) return;
    const name = getDutyVicePrincipalName(d, teachers, plan.assignments, school.mudurYrdAdi);
    if (name && !vpRotationSet.includes(name)) vpRotationSet.push(name);
  });
  const vpRotation = vpRotationSet;

  const sections: DirectiveSection[] = [
    {
      heading: '1. AMAÇ',
      paragraphs: [
        'Bu talimatnamenin amacı; okulumuz binası, eklentileri, bahçesi, derslikleri, atölyeleri ve diğer bölümlerinde eğitim öğretimin kesintisiz, düzenli ve güvenli bir şekilde sürdürülmesini sağlamak; öğrencilerimizin can ve mal güvenliğini korumak; okul içi düzen, disiplin ve temizliğe ilişkin görevlerin nöbetçi öğretmenlerce zamanında ve eksiksiz yerine getirilmesini sağlamaktır.',
      ],
    },
    {
      heading: '2. KAPSAM',
      paragraphs: [
        'Bu talimatname, okulumuzda görevli tüm öğretmenler ile müdür yardımcılarını kapsar. Nöbet hizmetleri, ekli nöbet çizelgesinde belirtilen gün, yer ve saatlerde yürütülür.',
      ],
    },
    {
      heading: '3. DAYANAK',
      paragraphs: [
        'Bu talimatname; 1739 sayılı Millî Eğitim Temel Kanunu, 657 sayılı Devlet Memurları Kanunu, Millî Eğitim Bakanlığı Okul Öncesi Eğitim ve İlköğretim Kurumları Yönetmeliği ile Millî Eğitim Bakanlığı Ortaöğretim Kurumları Yönetmeliği’nin nöbet görevine ilişkin hükümlerine dayanılarak hazırlanmıştır.',
      ],
    },
    {
      heading: '4. NÖBETÇİ ÖĞRETMENİN GÖREVLERİ',
      items: [
        'Nöbetine zamanında başlar; nöbet yerini ve nöbet defterini teslim alır, nöbet bitiminde imza karşılığı devreder.',
        'Ders zilinden önce nöbet yerinde bulunur; derslik koridorları, merdiven boşlukları, bahçe ve giriş kapısında öğrenci hareketlerini düzenler.',
        'Öğrencilerin nöbet yerlerinde ve çevresinde koşmasını, itişmesini, oyun araçlarını tehlikeli biçimde kullanmasını engeller.',
        'Okul dışından gelen kişilerin giriş çıkışlarını kontrol eder; ziyaretçi kayıtlarının tutulmasını, kart verilmesini ve gerekirse refakat edilmesini sağlar.',
        'Nöbeti süresince okul bahçesi ve bina çevresinde güvenlik, düzen ve temizlik yönünden gözlem yapar; olumsuzlukları nöbet defterine yazar.',
        'Zarar görmüş, arızalı ve tehlikeli durumdaki araç gereci tespit eder, gerekli tedbiri alır ve okul yönetimine bildirir.',
        'Ders bitiminde öğrencilerin okuldan ayrılışını düzenler; nöbet defterini eksiksiz doldurur ve nöbetini devreder.',
      ],
    },
    {
      heading: '5. NÖBETÇİ MÜDÜR YARDIMCISININ GÖREVLERİ',
      items: [
        'Nöbet çizelgesinin uygulanmasını izler, nöbetçi öğretmenlerin görev yerlerinde bulunup bulunmadığını denetler.',
        'Nöbetin başlangıç ve bitişinde okul binası, bahçesi ve eklentilerini denetleyerek nöbet defterini kontrol eder ve imzalar.',
        'Nöbetçi öğretmenlerin tuttuğu nöbet görevinin karşılığını, ilgili mevzuat çerçevesinde ek ders ücreti puantajına işler.',
        'Haftalık nöbet devir teslimini yürütür; nöbetle ilgili aksaklıkları haftalık olarak okul müdürüne rapor eder.',
      ],
    },
    {
      heading: '6. NÖBET TUTMA ESASLARI',
      items: [
        'Nöbet görevi, ders başlamasından otuz (30) dakika önce başlar; ders bitiminden otuz (30) dakika sonra sona erer.',
        'Nöbetler haftalık olarak DÖNERLİ ve ADALETLİ biçimde dağıtılmıştır. Her öğretmen her hafta en az bir nöbet görevi alır.',
        'Aynı hafta içinde çift nöbet görevi verilen öğretmenlerin iki nöbeti arasında, mümkün olan en az bir (1) gün boşluk bırakılır.',
        'Pazartesi nöbeti bulunan öğretmene aynı hafta Cuma günü ikinci nöbet görevi verilmez.',
        'Çift nöbet görevi, ilgili nöbet çizelgesinde rozetle işaretlenmiştir ve nöbet iki kez sayılır.',
        'Nöbet görevi mazeretsiz olarak devredilemez; değişiklik yalnızca okul yönetiminin onayı ve yazılı kaydı ile yapılır.',
      ],
    },
    {
      heading: '7. DİKKAT EDİLECEK HUSUSLAR',
      items: [
        'Nöbetçi öğretmen, nöbeti süresince kendi ders ve sınıfından ayrı kalmayı gerektiren durumlarda vekâlet düzenlemesini okul yönetiminden talep eder.',
        'Nöbet defterine yazılan olumsuzluklar; tarih, saat, yer ve gelişme sırası belirtilerek açık, nesnel ve okunaklı biçimde kaydedilir.',
        'Acil durum, deprem, yangın ve benzeri durumlarda nöbetçi öğretmen, okul tahliye planına göre öğrenci tahliyesine katkı sağlar.',
        'Nöbeti devrederken nöbet defterindeki devir teslim bölümünü karşı tarafa imzalatmak zorunludur.',
      ],
    },
    {
      heading: '8. SORUMLULUK',
      paragraphs: [
        'Nöbet görevini yerine getirmeyen veya bu talimatnameye aykırı davranan personel hakkında ilgili mevzuat hükümleri çerçevesinde işlem yapılır. Nöbet defterindeki kayıtlar, nöbet hizmetinin yerine getirildiğinin resmi kanıtı ve ek ders ücreti puantajının dayanağıdır.',
      ],
    },
  ];

  const signatories = [
    { name: signatureOrBlank(school.mudurYrdAdi), title: school.mudurYrdUnvan || 'Müdür Yardımcısı' },
    { name: signatureOrBlank(school.mudurAdi), title: school.mudurUnvan || 'Okul Müdürü' },
  ];

  return {
    schoolLine: schoolLine.trim(),
    title: 'NÖBET TALİMATNAMESİ',
    subtitle: school.okulAdi || 'Okul Adı',
    periodLine: `${plan.title} • ${formatDateTR(plan.startDate)} — ${formatDateTR(plan.endDate)}`,
    documentDate: formatDateTR(plan.startDate),
    sections,
    areaRows,
    vpRotation,
    signatories,
    footnotes: [
      'Bu talimatname, ekli nöbet çizelgesi ile birlikte uygulanır.',
      'Nöbet çizelgesinde yer alan görevlendirmeler, Millî Eğitim Bakanlığı mevzuatı ve yukarıdaki esaslar çerçevesinde hazırlanmıştır.',
      `Belge tarihi: ${formatDateTR(plan.startDate)}`,
    ],
  };
}

// ---------------------------------------------------------------------------
// EXCEL ÇIKTILARI
// ---------------------------------------------------------------------------

/** Talimatnameyi Excel olarak indirir (metin + nöbet yerleri + nöbetçi listesi sayfaları). */
export function exportDirectiveExcel(
  school: SchoolProfile,
  plan: DutyPlan,
  teachers: Teacher[],
  areas: DutyArea[],
  calendar: CalendarEvent[] = []
): void {
  const directive = buildDutyDirective(school, plan, teachers, areas, calendar);
  const wb = XLSX.utils.book_new();

  // --- Sayfa 1: Talimatname metni ---
  const textRows: (string | number)[][] = [
    [directive.schoolLine],
    [directive.subtitle],
    [directive.title],
    [directive.periodLine],
    [],
  ];
  directive.sections.forEach((s) => {
    textRows.push([s.heading]);
    s.paragraphs?.forEach((p) => textRows.push([p]));
    s.items?.forEach((it, i) => textRows.push([`${i + 1}. ${it}`]));
    textRows.push([]);
  });
  textRows.push(['NÖBETÇİ MÜDÜR YARDIMCISI ROTASYONU']);
  if (directive.vpRotation.length > 0) {
    textRows.push([[...new Set(directive.vpRotation)].join(', ')]);
  } else {
    textRows.push([school.mudurYrdAdi || 'Müdür Yardımcısı']);
  }
  textRows.push([]);
  textRows.push(['', '', directive.signatories[0].name, '', '', directive.signatories[1].name]);
  textRows.push(['', '', directive.signatories[0].title, '', '', directive.signatories[1].title]);
  directive.footnotes.forEach((f) => textRows.push([f]));

  const wsText = XLSX.utils.aoa_to_sheet(textRows);
  wsText['!cols'] = [{ wch: 110 }];
  XLSX.utils.book_append_sheet(wb, wsText, 'Talimatname');

  // --- Sayfa 2: Nöbet yerleri ---
  const wsAreas = XLSX.utils.aoa_to_sheet([
    ['NÖBET YERLERİ VE NÖBET GÜNLERİ'],
    [`${school.okulAdi || ''} • ${directive.periodLine}`],
    [],
    ['Nöbet Yeri', 'Blok / Kademe', 'Nöbet Günleri', 'Bu Dönemdeki Görev Günü'],
    ...directive.areaRows.map((r) => [r.area, r.block, r.days, r.dutyDays]),
  ]);
  wsAreas['!cols'] = [{ wch: 38 }, { wch: 16 }, { wch: 34 }, { wch: 22 }];
  XLSX.utils.book_append_sheet(wb, wsAreas, 'Nöbet Yerleri');

  // --- Sayfa 3: Nöbetçi öğretmen listesi ---
  const dutyRows = [...plan.assignments]
    .sort((a, b) => a.date.localeCompare(b.date) || a.areaName.localeCompare(b.areaName))
    .map((a) => [
      formatDateTR(a.date),
      getDayNameTR(a.date),
      a.areaName,
      a.areaBlock || '',
      a.teacherName || 'Atanmadı',
      a.teacherRole || '',
      a.areaDifficulty || 1,
      a.isSubstitute ? 'Yedek' : a.teacherId ? 'Nöbetçi' : 'Boş',
    ]);
  const wsList = XLSX.utils.aoa_to_sheet([
    ['NÖBETÇİ ÖĞRETMEN LİSTESİ'],
    [`${school.okulAdi || ''} • ${directive.periodLine}`],
    [],
    ['Tarih', 'Gün', 'Nöbet Yeri', 'Kademe', 'Nöbetçi Öğretmen', 'Rol', 'Zorluk', 'Durum'],
    ...dutyRows,
  ]);
  wsList['!cols'] = [
    { wch: 12 },
    { wch: 12 },
    { wch: 34 },
    { wch: 14 },
    { wch: 28 },
    { wch: 18 },
    { wch: 8 },
    { wch: 10 },
  ];
  XLSX.utils.book_append_sheet(wb, wsList, 'Nöbetçi Listesi');

  XLSX.writeFile(wb, `Nobet_Talimatnamesi_${plan.startDate}.xlsx`);
}

/** İşlem geçmişi (audit log) Excel çıktısı. */
export function exportAuditLogExcel(logs: AuditLog[], school: SchoolProfile): void {
  const categoryLabel: Record<AuditLog['category'], string> = {
    plan: 'Çizelge',
    teacher: 'Öğretmen',
    area: 'Alan',
    system: 'Sistem',
    substitution: 'Yedek / Değişim',
  };

  const rows = [...logs]
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .map((l) => [
      new Date(l.timestamp).toLocaleString('tr-TR'),
      l.user || '-',
      categoryLabel[l.category] || l.category,
      l.action,
      l.details,
    ]);

  const ws = XLSX.utils.aoa_to_sheet([
    ['SİSTEM İŞLEM GEÇMİŞİ (LOG)'],
    [`${school.okulAdi || ''} • ${school.il || ''} ${school.ilce || ''}`],
    [`Rapor Tarihi: ${new Date().toLocaleString('tr-TR')} • Toplam kayıt: ${logs.length}`],
    [],
    ['Tarih / Saat', 'Kullanıcı', 'Kategori', 'İşlem', 'Ayrıntı'],
    ...rows,
  ]);
  ws['!cols'] = [{ wch: 22 }, { wch: 24 }, { wch: 16 }, { wch: 42 }, { wch: 70 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'İşlem Geçmişi');

  // Kategori bazlı özet
  const summary: Record<string, number> = {};
  logs.forEach((l) => {
    const k = categoryLabel[l.category] || l.category;
    summary[k] = (summary[k] || 0) + 1;
  });
  const wsSummary = XLSX.utils.aoa_to_sheet([
    ['KATEGORİ BAZLI ÖZET'],
    [],
    ['Kategori', 'Kayıt Sayısı'],
    ...Object.entries(summary).map(([k, v]) => [k, v]),
    [],
    ['TOPLAM', logs.length],
  ]);
  wsSummary['!cols'] = [{ wch: 24 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Özet');

  XLSX.writeFile(wb, `Nobet_Log_Kaydi_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
