import { DutyPlan, Teacher, DutyArea, HardConstraints, CalendarEvent, DutyAssignment } from '../../types';
import { getWeekNumber, getDayNameTR, toLocalDateISO } from '../../lib/utils';
import { hasFullWeekExemption, isExemptOnDay } from '../../lib/exemption';

export type ViolationSeverity = 'critical' | 'warning' | 'info';

export type ViolationCategory =
  | 'empty-slot'
  | 'coverage'
  | 'forbidden-pair'
  | 'rest'
  | 'rotation'
  | 'staffing'
  | 'exemption'
  | 'balance'
  | 'unit'
  | 'cell';

export interface PlanViolation {
  id: string;
  severity: ViolationSeverity;
  category: ViolationCategory;
  title: string;
  detail: string;
  /** Etkilenen kapsam (panelde filtreleme/bağlantı için) */
  scope: {
    date?: string;
    dayName?: string;
    areaName?: string;
    teacherName?: string;
    week?: string;
  };
  /** Uygulanabilir çözüm önerisi */
  suggestion: string;
}

export interface ViolationSummaryItem {
  label: string;
  value: string;
  ok: boolean;
  severity: ViolationSeverity;
}

export interface ViolationReport {
  generatedAt: string;
  complianceScore: number;
  criticalCount: number;
  warningCount: number;
  infoCount: number;
  violations: PlanViolation[];
  summary: ViolationSummaryItem[];
  /** Öğretmen bazlı Cuma ve zorluk yükleri (denge tabloları için) */
  fridayLoads: { teacherName: string; count: number }[];
  difficultyLoads: { teacherName: string; total: number }[];
}

const SEVERITY_RANK: Record<ViolationSeverity, number> = { critical: 0, warning: 1, info: 2 };

function spread(values: number[]): number {
  if (values.length === 0) return 0;
  return Math.max(...values) - Math.min(...values);
}

/**
 * İHLAL & UYARI MOTORU
 * --------------------
 * Bir nöbet planını okul kuralları ve mevzuat esaslarına göre tarar; bulguları
 * kritik / uyarı / bilgi olarak sınıflandırır ve her biri için çözüm önerisi üretir.
 */
export class ViolationEngine {
  /** YKB: bir blokta haftalık yuva sayısı öğretmen sayısından fazla mı? (çift nöbet kaçınılmaz) */
  private static blockOfTeacher(t: Teacher): string {
    const b = t.fixedBlock || '';
    if (b === 'Okul Öncesi' || b === 'Anaokulu') return 'Okul Öncesi';
    if (b === 'Özel Eğitim') return 'Özel Eğitim';
    if (b === 'İdare') return 'İdare';
    if (b) return 'İlkokul';
    const br = (t.branch || '').toLowerCase();
    if (br.includes('anasınıfı') || br.includes('okul öncesi')) return 'Okul Öncesi';
    if (br.includes('özel eğitim')) return 'Özel Eğitim';
    return 'İlkokul';
  }

  private static blockOfArea(area: DutyArea): string {
    const b = area.block || 'İlkokul';
    return b === 'Anaokulu' ? 'Okul Öncesi' : b;
  }

  private static weekKeyOf(date: string): string {
    const dt = new Date(date + 'T00:00:00');
    return `${dt.getFullYear()}-${getWeekNumber(dt)}`;
  }

  private static weekLabelOf(key: string): string {
    const [y, w] = key.split('-');
    return `${w}. hafta (${y})`;
  }

  public static analyze(
    plan: DutyPlan,
    teachers: Teacher[],
    areas: DutyArea[],
    hardRules: HardConstraints,
    calendar: CalendarEvent[] = []
  ): ViolationReport {
    const violations: PlanViolation[] = [];
    const eligible = teachers.filter((t) => t.active && !hasFullWeekExemption(t).exempt);
    const assignments = plan.assignments || [];
    const jokerByWeek = plan.jokerByWeek || {};
    const isHoliday = (date: string) =>
      calendar.some((h) => h.isNoDutyDay && date >= h.startDate && date <= h.endDate);

    const guard = hardRules;
    const areaById = new Map(areas.map((a) => [a.id, a]));

    /** Bir bloğun bir haftadaki gerçek nöbet yuvası sayısı (tatil günleri düşülmüş). */
    const blockSlotsInWeek = (weekKey: string, block: string): number =>
      assignments.filter((a) => {
        if (this.weekKeyOf(a.date) !== weekKey) return false;
        const area = areaById.get(a.areaId);
        return !!area && this.blockOfArea(area) === block;
      }).length;

    /** Bir blokta nöbet tutabilecek (idari görevi olmayan) uygun öğretmen sayısı. */
    const blockStaffCount = (block: string): number =>
      eligible.filter(
        (t) => t.role !== 'Müdür Yardımcısı' && this.blockOfTeacher(t) === block
      ).length;

    // ------------------------------------------------------------------
    // 1) BOŞ YUVA / ELLE BOŞALTILAN HÜCRE
    // ------------------------------------------------------------------
    assignments.forEach((a) => {
      if (a.manuallyCleared) {
        violations.push({
          id: `cell-${a.id}`,
          severity: 'info',
          category: 'cell',
          title: 'Hücre elle boşaltıldı',
          detail: `${getDayNameTR(a.date)} ${a.areaName} nöbeti yönetici tarafından bilinçli olarak boş bırakıldı ve kilitlendi.`,
          scope: { date: a.date, dayName: getDayNameTR(a.date), areaName: a.areaName },
          suggestion: 'Nöbet verilmesi isteniyorsa hücredeki "Boşaltmayı Geri Al" düğmesini kullanın.',
        });
        return;
      }
      if (!a.teacherId) {
        violations.push({
          id: `empty-${a.id}`,
          severity: 'critical',
          category: 'empty-slot',
          title: 'Atanmadı (boş nöbet yuvası)',
          detail: `${getDayNameTR(a.date)} ${a.areaName} nöbetine öğretmen atanmamış. (${a.conflictReason || 'Uygun aday bulunamadı'})`,
          scope: { date: a.date, dayName: getDayNameTR(a.date), areaName: a.areaName },
          suggestion:
            'Bu alan için kadro yetersiz olabilir. Alanı "Ortak Alan" yapın, nöbetçi sayısını azaltın veya öğretmenlerin muafiyet/izin kayıtlarını kontrol edin.',
        });
      }
    });

    // ------------------------------------------------------------------
    // 1b) SABİT NÖBET YERİ — alana kalıcı atanmış öğretmen kontrolü
    // ------------------------------------------------------------------
    assignments.forEach((a) => {
      const area = areaById.get(a.areaId);
      if (!area?.fixedTeacherId) return;
      if (a.manuallyCleared) return;
      const fixedTeacher = teachers.find((t) => t.id === area.fixedTeacherId);
      if (a.teacherId === area.fixedTeacherId) return;
      violations.push({
        id: `fixed-area-${a.id}`,
        severity: a.teacherId ? 'warning' : 'info',
        category: 'cell',
        title: 'Sabit nöbet yeri kuralı sağlanmadı',
        detail: `${getDayNameTR(a.date)} ${a.areaName} alanı${fixedTeacher ? ` ${fixedTeacher.name}` : ''} için sabit nöbet yeri olarak tanımlı, ancak ${a.teacherId ? `${a.teacherName} atanmış` : 'öğretmen atanmamış'}.`,
        scope: { date: a.date, dayName: getDayNameTR(a.date), areaName: a.areaName },
        suggestion: fixedTeacher
          ? 'Bu hücreyi sabit atanmış öğretmene verin veya "Nöbet Alanları" ekranından sabit öğretmen tanımını kaldırın.'
          : 'Sabit atanmış öğretmen kaydı bulunamadı; öğretmen silinmiş olabilir. Alan tanımını güncelleyin.',
      });
    });

    // ------------------------------------------------------------------
    // 1c) BİRİM İZOLASYONU + İDARİ GÖREV KURALLARI
    //     • Müdür yardımcısına NORMAL nöbet yazılamaz.
    //     • Her birim kendi içinde nöbet tutar (kademeler arası geçiş yok).
    // ------------------------------------------------------------------
    const unitMatches = (t: Teacher, block: string): boolean => {
      if (block === 'İdare') return t.role === 'Müdür Yardımcısı';
      if (t.role === 'Müdür Yardımcısı') return false;
      const teacherBlock = this.blockOfTeacher(t);
      if (block === 'Özel Eğitim') return teacherBlock === 'Özel Eğitim';
      if (teacherBlock === 'Özel Eğitim') return false;
      if (block === 'Okul Öncesi' || block === 'Anaokulu') return teacherBlock === 'Okul Öncesi';
      if (teacherBlock === 'Okul Öncesi') return false;
      return true;
    };

    assignments.forEach((a) => {
      if (!a.teacherId) return;
      const t = teachers.find((x) => x.id === a.teacherId);
      if (!t) return;
      const area = areaById.get(a.areaId);
      if (!area) return;
      const areaBlock = this.blockOfArea(area);

      if (t.role === 'Müdür Yardımcısı' && areaBlock !== 'İdare') {
        violations.push({
          id: `vp-duty-${a.id}`,
          severity: 'critical',
          category: 'unit',
          title: 'Müdür yardımcısına normal nöbet yazılmış',
          detail: `${t.name} (Müdür Yardımcısı) — ${getDayNameTR(a.date)} ${a.areaName} normal nöbet alanına atanmış. Müdür yardımcıları yalnızca "Nöbetçi Müdür Yardımcısı" olarak görevlidir.`,
          scope: { date: a.date, dayName: getDayNameTR(a.date), areaName: a.areaName, teacherName: t.name },
          suggestion:
            'Bu hücreyi bir öğretmene devredin. Müdür yardımcıları normal nöbet yuvasına yazılmaz; günlük idari nöbetleri ayrı satırda takip edilir.',
        });
        return;
      }

      if (!area.isShared && !unitMatches(t, areaBlock)) {
        const teacherBlock = this.blockOfTeacher(t);
        violations.push({
          id: `unit-duty-${a.id}`,
          severity: 'critical',
          category: 'unit',
          title: 'Birim dışı nöbet ataması',
          detail: `${t.name} (${teacherBlock} birimi) — ${getDayNameTR(a.date)} ${a.areaName} (${areaBlock} birimi) nöbetine yazılmış. Her birim kendi içinde nöbet tutar.`,
          scope: { date: a.date, dayName: getDayNameTR(a.date), areaName: a.areaName, teacherName: t.name },
          suggestion:
            'Nöbeti aynı birimden bir öğretmene devredin. Kademeler arası paylaşım isteniyorsa alanı "Ortak Alan" olarak işaretleyin.',
        });
      }
    });

    // ------------------------------------------------------------------
    // 2) HAFTALIK KAPSAMA — her öğretmen her hafta en az 1 nöbet
    // ------------------------------------------------------------------
    const weekKeySet = Array.from(new Set(assignments.map((a) => this.weekKeyOf(a.date)))).sort();
    const weeklyDutyDayCount = new Map<string, number>();
    weekKeySet.forEach((wk) => {
      weeklyDutyDayCount.set(
        wk,
        new Set(assignments.filter((a) => this.weekKeyOf(a.date) === wk).map((a) => a.date)).size
      );
    });
    /** Nöbet tutabilecek (idari görevi olmayan) uygun öğretmen sayısı */
    const blockStaff: Record<string, number> = {};
    eligible.forEach((t) => {
      if (t.role === 'Müdür Yardımcısı') return;
      const b = this.blockOfTeacher(t);
      blockStaff[b] = (blockStaff[b] || 0) + 1;
    });
    const assignableStaff = Object.values(blockStaff).reduce((s, v) => s + v, 0);
    /**
     * O hafta ilgili birimde çift nöbet kaçınılmaz mı?
     * Birim izolasyonu gereği yuva sayısı o birimin öğretmen sayısını aşıyorsa çift nöbet
     * kadro zorunluluğudur (ör. 2 okul öncesi öğretmeni / 5 anasınıfı nöbeti).
     */
    const weekNeedsDoubles = (block: string, weekKey: string): boolean => {
      if (block === 'İdare') return false;
      const staff = blockStaff[block] || 0;
      if (staff === 0) return false;
      return blockSlotsInWeek(weekKey, block) > staff;
    };

    const weeklyDuties: Record<string, Record<string, number>> = {};
    assignments.forEach((a) => {
      if (!a.teacherId) return;
      const wk = this.weekKeyOf(a.date);
      weeklyDuties[a.teacherId] = weeklyDuties[a.teacherId] || {};
      weeklyDuties[a.teacherId][wk] = (weeklyDuties[a.teacherId][wk] || 0) + 1;
    });

    weekKeySet.forEach((wk) => {
      eligible.forEach((t) => {
        if (t.role === 'Müdür Yardımcısı') return; // İdare nöbeti ayrı satırda takip edilir
        if (jokerByWeek[wk] === t.id) return; // joker o hafta dinlenir
        if ((weeklyDuties[t.id]?.[wk] || 0) === 0) {
          const block = this.blockOfTeacher(t);
          const staff = blockStaffCount(block);
          const slots = blockSlotsInWeek(wk, block);

          // BİRİM İZOLASYONU nedeniyle: o hafta bloktaki nöbet yuvası sayısı öğretmen sayısından
          // azsa herkese nöbet vermek matematiksel olarak imkânsızdır (tatil/kısa hafta).
          // Bu durum ihlal değil, kadro/dönem zorunluluğudur ve bilgi olarak raporlanır.
          if (slots < staff) {
            violations.push({
              id: `staffing-coverage-${wk}-${t.id}`,
              severity: 'info',
              category: 'staffing',
              title: 'Kısa hafta: bu hafta nöbet yuvası yetmiyor',
              detail: `${t.name} — ${this.weekLabelOf(wk)}: ${block} biriminde ${weeklyDutyDayCount.get(wk) ?? 0} nöbet günü var ve bu birimde toplam ${slots} yuva oluşuyor; kadro ise ${staff} öğretmen. Birim kendi içinde nöbet tuttuğu için en az ${staff - slots} öğretmen bu hafta nöbet alamaz (tatil/kısa hafta kaynaklı, matematiksel zorunluluk).`,
              scope: { teacherName: t.name, week: this.weekLabelOf(wk) },
              suggestion:
                'Dağılım haftalar arasında dönerli olduğu için bu öğretmen sonraki haftalarda öncelikli atanır ve dönem toplamı dengelenir. Kalıcı çözüm: o hafta bir alanı "Ortak Alan" yapıp diğer birimden destek almak veya nöbet alanı eklemek.',
            });
            return;
          }

          violations.push({
            id: `coverage-${wk}-${t.id}`,
            severity: 'critical',
            category: 'coverage',
            title: 'Haftalık nöbet atanmadı',
            detail: `${t.name} — ${this.weekLabelOf(wk)} haftasında hiç nöbet almamış.`,
            scope: { teacherName: t.name, week: this.weekLabelOf(wk) },
            suggestion:
              'Adalet 1. kuralı gereği her öğretmen her hafta en az bir nöbet almalıdır. Çizelgeyi yeniden üretin veya ilgili haftada hafif yüklü bir öğretmenin nöbetini bu öğretmene sürükleyerek devredin.',
          });
        }
      });
    });

    // ------------------------------------------------------------------
    // 3) ÇİFT NÖBET GÜN KURALLARI (Pazartesi+Cuma yasağı & en az 1 gün boşluk)
    // ------------------------------------------------------------------
    const dutiesByTeacherWeek: Record<string, Record<string, DutyAssignment[]>> = {};
    assignments.forEach((a) => {
      if (!a.teacherId) return;
      const wk = this.weekKeyOf(a.date);
      dutiesByTeacherWeek[a.teacherId] = dutiesByTeacherWeek[a.teacherId] || {};
      dutiesByTeacherWeek[a.teacherId][wk] = dutiesByTeacherWeek[a.teacherId][wk] || [];
      dutiesByTeacherWeek[a.teacherId][wk].push(a);
    });

    Object.entries(dutiesByTeacherWeek).forEach(([teacherId, byWeek]) => {
      const t = teachers.find((x) => x.id === teacherId);
      if (!t) return;
      Object.entries(byWeek).forEach(([wk, list]) => {
        if (list.length < 2) return;
        const days = [...list].map((a) => a.dayOfWeek).sort((x, y) => x - y);
        const min = days[0];
        const max = days[days.length - 1];
        const pair = `${getDayNameTR(list.find((a) => a.dayOfWeek === min)!.date)} + ${getDayNameTR(
          list.find((a) => a.dayOfWeek === max)!.date
        )}`;

        if (min === 1 && max === 5) {
          // İKİLİ DÖNERLİ MOD: bir birimde 2 öğretmen 5 günlük alanı kapatıyorsa Pzt+Çar+Cum /
          // Sal+Per bölüşümü ile ARDIŞIK GÜN TAMAMEN önlenir. Bu bilinçli bir tercihtir,
          // ihlal değil; bilgi olarak raporlanır.
          const staff = blockStaff[this.blockOfTeacher(t)] || 0;
          // Birimin o haftaki nöbet günü sayısı (tatil günleri düşülmüş)
          const teacherBlock = this.blockOfTeacher(t);
          const areaWeekDays = new Set(
            assignments
              .filter((x) => {
                if (this.weekKeyOf(x.date) !== wk) return false;
                const ar = areaById.get(x.areaId);
                return !!ar && this.blockOfArea(ar) === teacherBlock;
              })
              .map((x) => x.date)
          ).size;
          if (staff === 2 && areaWeekDays >= 5) {
            // Az öğretmenli birimlerde (Okul Öncesi / Özel Eğitim) ikili dönerli mod zorunludur; rapora yansıtılmaz.
            return;
          }
          violations.push({
            id: `pair-${wk}-${teacherId}`,
            severity: 'critical',
            category: 'forbidden-pair',
            title: 'Pazartesi + Cuma çift nöbet yasağı',
            detail: `${t.name} — ${this.weekLabelOf(wk)}: aynı hafta Pazartesi ve Cuma nöbeti birlikte verilmiş (${pair}).`,
            scope: { teacherName: t.name, week: this.weekLabelOf(wk), dayName: pair },
            suggestion:
              'İkinci nöbeti Cuma yerine Salı/Çarşamba/Perşembe günlerine taşıyın. Bu kural esnetilemez.',
          });
          return;
        }
        if (max - min <= 1) {
          const block = this.blockOfTeacher(t);
          if (weekNeedsDoubles(block, wk)) {
            violations.push({
              id: `staffing-${wk}-${teacherId}`,
              severity: 'info',
              category: 'staffing',
              title: 'Kadro zorunluluğu: kaçınılmaz çift nöbet',
              detail: `${t.name} — ${this.weekLabelOf(wk)}: ${pair} ardışık günlerde çift nöbet aldı. ${block} bloğunda haftalık nöbet sayısı öğretmen sayısından fazla olduğu için bu çift nöbet kaçınılmazdır.`,
              scope: { teacherName: t.name, week: this.weekLabelOf(wk), dayName: pair },
              suggestion:
                `Bu blok için kadro yetersizdir. ${block} alanlarından birini "Ortak Alan" yaparak diğer kademe öğretmenlerinden destek alın veya günlük nöbetçi sayısını azaltın.`,
            });
          } else {
            violations.push({
              id: `rest-${wk}-${teacherId}`,
              severity: 'critical',
              category: 'rest',
              title: 'Ardışık gün çift nöbet',
              detail: `${t.name} — ${this.weekLabelOf(wk)}: ${pair} günlerinde çift nöbet var; iki nöbet arasında en az 1 gün boşluk bırakılmalıdır.`,
              scope: { teacherName: t.name, week: this.weekLabelOf(wk), dayName: pair },
              suggestion:
                'Nöbetlerden birini aynı haftada aralıklı bir güne (ör. Pazartesi → Perşembe) taşıyın veya çift nöbeti daha az yüklü bir öğretmene devredin.',
            });
          }
        }
      });
    });

    // ------------------------------------------------------------------
    // 3b) AYNI HAFTA AYNI ALAN — dönerli rotasyon kuralı
    //     Bir öğretmen aynı hafta içinde aynı nöbet alanına ikinci kez yazılamaz.
    // ------------------------------------------------------------------
    {
      const byTeacherWeekArea: Record<string, Record<string, string[]>> = {};
      assignments.forEach((a) => {
        if (!a.teacherId) return;
        const wk = this.weekKeyOf(a.date);
        const k = `${wk}|${a.teacherId}`;
        if (!byTeacherWeekArea[k]) byTeacherWeekArea[k] = {};
        if (!byTeacherWeekArea[k][a.areaId]) byTeacherWeekArea[k][a.areaId] = [];
        byTeacherWeekArea[k][a.areaId].push(a.date);
      });

      Object.entries(byTeacherWeekArea).forEach(([k, byArea]) => {
        const [wk, teacherId] = k.split('|');
        const t = teachers.find((x) => x.id === teacherId);
        if (!t) return;
        const block = this.blockOfTeacher(t);
        const staff = blockStaffCount(block);

        Object.entries(byArea).forEach(([areaId, dates]) => {
          if (dates.length < 2) return;
          const area = areaById.get(areaId);
          if (!area) return;
          // Bu alanın o hafta kaç nöbet günü var? (yuvarlanabilir mi?)
          const areaDays = new Set(
            assignments.filter((x) => x.areaId === areaId && this.weekKeyOf(x.date) === wk).map((x) => x.date)
          ).size;
          const rotationPossible = staff >= areaDays;
          const dayList = [...dates].sort().map((d) => getDayNameTR(d)).join(', ');

          if (rotationPossible) {
            violations.push({
              id: `area-repeat-${wk}-${teacherId}-${areaId}`,
              severity: 'warning',
              category: 'rotation',
              title: 'Aynı hafta aynı alana ikinci nöbet',
              detail: `${t.name} — ${this.weekLabelOf(wk)}: ${area.name} alanına ${dates.length} kez yazılmış (${dayList}). Aynı hafta aynı alana ikinci nöbet yazılmamalıdır; bu birimde kadro yeterli olduğu için dönerli çalışabilir.`,
              scope: { teacherName: t.name, week: this.weekLabelOf(wk), areaName: area.name },
              suggestion:
                'Nöbeti aynı birimde bu alana hiç yazılmamış bir öğretmene devredin; böylece alan içinde tam dönerli rotasyon sağlanır.',
            });
          }
          // Az öğretmenli birimlerde (Okul Öncesi / Özel Eğitim) kadro yetersizliğinden doğan zorunlu tekrarlar rapora yansıtılmaz.
        });
      });
    }

    // ------------------------------------------------------------------
    // 3c) NÖBET YERİ ROTASYONU (A-B-A-B) — üst üste aynı alan
    //     Bir öğretmenin TARİH SIRASINA göre ardışık iki nöbeti aynı alana düşemez.
    //     2 alanlı birimlerde bu KESİN bir parite kuralıdır.
    // ------------------------------------------------------------------
    {
      const byTeacherForRotation: Record<string, DutyAssignment[]> = {};
      assignments.forEach((a) => {
        if (!a.teacherId) return;
        if (!byTeacherForRotation[a.teacherId]) byTeacherForRotation[a.teacherId] = [];
        byTeacherForRotation[a.teacherId].push(a);
      });

      Object.entries(byTeacherForRotation).forEach(([teacherId, list]) => {
        const t = teachers.find((x) => x.id === teacherId);
        if (!t || t.role === 'Müdür Yardımcısı') return;
        const block = this.blockOfTeacher(t);
        // Tek alanlı birimlerde rotasyon mümkün değil → kural uygulanmaz.
        const blockAreas = areas.filter((x) => this.blockOfArea(x) === block);
        if (blockAreas.length < 2) return;

        const weekDutyCounts: Record<string, number> = {};
        list.forEach((x) => {
          const wk = this.weekKeyOf(x.date);
          weekDutyCounts[wk] = (weekDutyCounts[wk] || 0) + 1;
        });
        const openDaysCount = [1, 2, 3, 4, 5].filter((d) => t.availability?.[d] !== 'unavailable').length;

        const sorted = [...list].sort((x, y) => x.date.localeCompare(y.date));
        for (let i = 1; i < sorted.length; i += 1) {
          const prev = sorted[i - 1];
          const cur = sorted[i];
          if (prev.areaId !== cur.areaId) continue;
          const prevWk = this.weekKeyOf(prev.date);
          const curWk = this.weekKeyOf(cur.date);
          // İki hafta arasında (ör. Cuma → Pazartesi) çift nöbetin veya dar gün kısıtının
          // oturması için aynı alanda başlamak gerekiyorsa ihlal sayılmaz.
          if (
            prevWk !== curWk &&
            ((weekDutyCounts[prevWk] || 0) >= 2 || (weekDutyCounts[curWk] || 0) >= 2 || openDaysCount <= 2)
          ) {
            continue;
          }
          violations.push({
            id: `area-rotation-${teacherId}-${cur.id}`,
            severity: 'critical',
            category: 'rotation',
            title: 'Nöbet yeri rotasyonu ihlali (A-B-A-B)',
            detail: `${t.name} — ${prev.date} ve ${cur.date} tarihlerindeki ARDIŞIK iki nöbetinde de '${cur.areaName}' alanına yazılmış. Nöbet yerleri dönerli olmalıdır (Bahçe → Kat → Bahçe → Kat).`,
            scope: { date: cur.date, dayName: getDayNameTR(cur.date), areaName: cur.areaName, teacherName: t.name },
            suggestion:
              'Bu nöbeti, aynı hafta aynı birimde farklı alanda nöbeti olan bir öğretmenle değiştirin (sürükle-bırak) veya çizelgeyi yeniden üretin.',
          });
        }
      });
    }

    // ------------------------------------------------------------------
    // 3d) ÇİFT NÖBET ROTASYONU — aynı öğretmene üst üste iki hafta çift nöbet
    // ------------------------------------------------------------------
    {
      const weeksSorted = Array.from(new Set(assignments.map((a) => this.weekKeyOf(a.date)))).sort();
      const doubledByWeek = new Map<string, Set<string>>();
      weeksSorted.forEach((wk) => {
        const counts: Record<string, number> = {};
        assignments.forEach((a) => {
          if (!a.teacherId || this.weekKeyOf(a.date) !== wk) return;
          counts[a.teacherId] = (counts[a.teacherId] || 0) + 1;
        });
        doubledByWeek.set(
          wk,
          new Set(Object.entries(counts).filter(([, c]) => c >= 2).map(([id]) => id))
        );
      });

      weeksSorted.forEach((wk, i) => {
        if (i === 0) return;
        const prev = doubledByWeek.get(weeksSorted[i - 1]) || new Set<string>();
        (doubledByWeek.get(wk) || new Set<string>()).forEach((id) => {
          if (!prev.has(id)) return;
          const t = teachers.find((x) => x.id === id);
          if (!t) return;
          const block = this.blockOfTeacher(t);
          const blockAreas = areas.filter((x) => this.blockOfArea(x) === block);
          if (blockAreas.length < 2) return; // tek alanlı birimde çift nöbet zorunlu → ihlal değil
          violations.push({
            id: `double-rotation-${wk}-${id}`,
            severity: 'warning',
            category: 'rotation',
            title: 'Çift nöbet rotasyonu: üst üste iki hafta',
            detail: `${t.name} — ${this.weekLabelOf(weeksSorted[i - 1])} ve ${this.weekLabelOf(wk)} haftalarında üst üste çift nöbet almış. Çift nöbetler dönerli dağıtılır; sırası gelmemiş bir öğretmene verilmelidir.`,
            scope: { teacherName: t.name, week: this.weekLabelOf(wk) },
            suggestion:
              'Bu haftaki ikinci nöbeti, o hafta tek nöbeti olan ve geçen hafta çift nöbet almayan bir öğretmene devredin veya çizelgeyi yeniden üretin.',
          });
        });
      });

      // 3e) ÇİFT NÖBET TUR ATLAMASI: herkes 1. turu tamamlamadan 2. tura geçilmemelidir.
      const planDoublesByTeacher = new Map<string, number>();
      doubledByWeek.forEach((set) => {
        set.forEach((id) => planDoublesByTeacher.set(id, (planDoublesByTeacher.get(id) || 0) + 1));
      });
      const blocksChecked = new Set<string>();
      teachers.forEach((t) => {
        if (!t.active || t.role === 'Müdür Yardımcısı') return;
        const block = this.blockOfTeacher(t);
        if (blocksChecked.has(block)) return;
        blocksChecked.add(block);
        const blockAreas = areas.filter((x) => this.blockOfArea(x) === block);
        if (blockAreas.length < 2) return;

        const eligible = teachers.filter((x) => {
          if (!x.active || x.role === 'Müdür Yardımcısı' || x.doubleDutyExempt) return false;
          if (this.blockOfTeacher(x) !== block) return false;
          const avail = [1, 2, 3, 4, 5].filter((d) => x.availability?.[d] !== 'unavailable');
          for (let i = 0; i < avail.length; i += 1) {
            for (let j = i + 1; j < avail.length; j += 1) {
              const a = avail[i];
              const b = avail[j];
              if (b - a >= 2 && !(a === 1 && b === 5)) return true;
            }
          }
          return false;
        });
        if (eligible.length < 2) return;

        const totalDoubles = (x: Teacher) =>
          (x.totalPastDoubleDuties || 0) + (planDoublesByTeacher.get(x.id) || 0);
        const minD = Math.min(...eligible.map(totalDoubles));
        const maxD = Math.max(...eligible.map(totalDoubles));
        if (maxD - minD >= 2) {
          const ahead = eligible.filter((x) => totalDoubles(x) === maxD).map((x) => x.name);
          const behind = eligible.filter((x) => totalDoubles(x) === minD).map((x) => x.name);
          violations.push({
            id: `double-cycle-skip-${block}`,
            severity: 'warning',
            category: 'rotation',
            title: 'Çift nöbet tur sırası atlaması',
            detail: `${block} biriminde henüz çift nöbet turunu tamamlamayan öğretmenler (${behind.slice(0, 3).join(', ')}) varken ${ahead.slice(0, 3).join(', ')} fazla çift nöbet almış (${minD} ↔ ${maxD}).`,
            scope: { areaName: block, teacherName: ahead.join(', ') },
            suggestion:
              'Fazla çift nöbeti, henüz çift nöbet almamış veya daha az almış uygun bir öğretmene devredin.',
          });
        }
      });
    }

    // ------------------------------------------------------------------
    // 4) İZİN / MUAFİYET / UYGUNLUK İHLALLERİ
    // ------------------------------------------------------------------
    assignments.forEach((a) => {
      if (!a.teacherId) return;
      const t = teachers.find((x) => x.id === a.teacherId);
      if (!t) {
        violations.push({
          id: `ghost-${a.id}`,
          severity: 'warning',
          category: 'exemption',
          title: 'Tanımsız öğretmen kaydı',
          detail: `${a.teacherName} isimli öğretmen güncel kadro listesinde bulunamadı (${a.date} / ${a.areaName}).`,
          scope: { date: a.date, areaName: a.areaName, teacherName: a.teacherName },
          suggestion: 'Öğretmen kaydını yeniden oluşturun veya bu nöbeti geçerli bir öğretmene atayın.',
        });
        return;
      }
      if (isExemptOnDay(t, a.dayOfWeek).exempt) {
        violations.push({
          id: `exempt-${a.id}`,
          severity: 'critical',
          category: 'exemption',
          title: 'Muaf güne nöbet yazıldı',
          detail: `${t.name} — ${getDayNameTR(a.date)} günü için muafiyet/izin kaydı bulunuyor ancak nöbet atanmış (${a.areaName}).`,
          scope: { date: a.date, dayName: getDayNameTR(a.date), areaName: a.areaName, teacherName: t.name },
          suggestion: 'Bu nöbeti muafiyeti bulunmayan bir öğretmene devredin veya hücreyi boşaltın.',
        });
      }
      if (t.leaves?.some((l) => a.date >= l.startDate && a.date <= l.endDate)) {
        violations.push({
          id: `leave-${a.id}`,
          severity: 'critical',
          category: 'exemption',
          title: 'İzinli güne nöbet yazıldı',
          detail: `${t.name} — ${a.date} tarihinde izinli/raporlu görünüyor ancak nöbet atanmış (${a.areaName}).`,
          scope: { date: a.date, dayName: getDayNameTR(a.date), areaName: a.areaName, teacherName: t.name },
          suggestion: 'Nöbeti değiştirin ya da öğretmenin izin kaydını güncelleyin.',
        });
      }
      if (t.availability?.[a.dayOfWeek] === 'unavailable') {
        violations.push({
          id: `unavail-${a.id}`,
          severity: 'warning',
          category: 'exemption',
          title: 'Kapalı güne nöbet yazıldı',
          detail: `${t.name} — ${getDayNameTR(a.date)} günü "nöbete kapalı" olarak işaretli ancak nöbet atanmış (${a.areaName}).`,
          scope: { date: a.date, dayName: getDayNameTR(a.date), areaName: a.areaName, teacherName: t.name },
          suggestion: 'Öğretmenin gün kısıtlamalarını düzenleyin veya nöbeti başka bir güne taşıyın.',
        });
      }
      const wk = this.weekKeyOf(a.date);
      if (jokerByWeek[wk] === t.id) {
        violations.push({
          id: `joker-${a.id}`,
          severity: 'warning',
          category: 'exemption',
          title: 'Joker öğretmene nöbet yazıldı',
          detail: `${t.name} — ${this.weekLabelOf(wk)} haftasının jokeri (dinlenme/destek) ilan edilmiş ancak ${a.date} tarihinde nöbet atanmış.`,
          scope: { date: a.date, teacherName: t.name, week: this.weekLabelOf(wk) },
          suggestion: 'Joker öğretmen o hafta normal nöbete yazılmaz; nöbeti başka bir öğretmene devredin.',
        });
      }
    });

    // Aynı gün iki nöbet + haftalık limit aşımı
    const daySlots: Record<string, DutyAssignment[]> = {};
    assignments.forEach((a) => {
      if (!a.teacherId) return;
      const k = `${a.teacherId}|${a.date}`;
      daySlots[k] = daySlots[k] || [];
      daySlots[k].push(a);
    });
    Object.entries(daySlots).forEach(([, list]) => {
      if (list.length < 2) return;
      if (list.length > 1 && list.every((x) => x.areaId === list[0].areaId)) return; // çoklu nöbetçili alan
      violations.push({
        id: `same-day-${list[0].id}`,
        severity: 'critical',
        category: 'rest',
        title: 'Aynı gün iki nöbet',
        detail: `${list[0].teacherName} — ${list[0].date} tarihinde ${list.map((x) => x.areaName).join(' ve ')} nöbetlerine birlikte yazılmış.`,
        scope: { date: list[0].date, dayName: getDayNameTR(list[0].date), teacherName: list[0].teacherName },
        suggestion: 'Aynı gün bir öğretmene yalnızca bir nöbet verilebilir; fazla nöbeti devredin.',
      });
    });

    {
      Object.entries(weeklyDuties).forEach(([teacherId, byWeek]) => {
        const t = teachers.find((x) => x.id === teacherId);
        if (!t) return;
        const limit = t.weeklyLimit ?? 1;
        Object.entries(byWeek).forEach(([wk, count]) => {
          if (count <= limit) return;
          const block = this.blockOfTeacher(t);
          // Kadro yetersizliği nedeniyle zorunlu çift nöbet ise ihlal değil, bilgilendirmedir.
          if (weekNeedsDoubles(block, wk)) {
            violations.push({
              id: `staffing-limit-${wk}-${teacherId}`,
              severity: 'info',
              category: 'staffing',
              title: 'Kadro zorunluluğu: haftalık limit üstü nöbet',
              detail: `${t.name} — ${this.weekLabelOf(wk)}: ${count} nöbet (tanımlı limit: ${limit}). ${block} bloğunda haftalık nöbet sayısı öğretmen sayısından fazla olduğu için bu fazla görev kaçınılmazdır.`,
              scope: { teacherName: t.name, week: this.weekLabelOf(wk) },
              suggestion: `${block} alanlarından birini "Ortak Alan" yaparak diğer kademe öğretmenlerinden destek alın veya günlük nöbetçi sayısını azaltın.`,
            });
            return;
          }
          violations.push({
            id: `limit-${wk}-${teacherId}`,
            severity: 'warning',
            category: 'balance',
            title: 'Haftalık nöbet limiti aşıldı',
            detail: `${t.name} — ${this.weekLabelOf(wk)}: ${count} nöbet (tanımlı limit: ${limit}).`,
            scope: { teacherName: t.name, week: this.weekLabelOf(wk) },
            suggestion:
              'Nöbetlerden birini aynı haftada daha az yüklü bir öğretmene devredin veya öğretmenin haftalık nöbet limitini güncelleyin.',
          });
        });
      });
    }

    // ------------------------------------------------------------------
    // 5) DENGE UYARILARI (Cuma / zorluk / toplam nöbet)
    //    Yalnızca çok alanlı ve yeterli kadrolu birimler (ör. İlkokul) ölçülür;
    //    az öğretmenli Okul Öncesi / Özel Eğitim birimleri hariç tutulur.
    // ------------------------------------------------------------------
    const multiAreaBlocks = new Set<string>();
    const areasByBlockMap: Record<string, number> = {};
    areas.forEach((a) => {
      const b = this.blockOfArea(a);
      areasByBlockMap[b] = (areasByBlockMap[b] || 0) + 1;
    });
    const teachersByBlockMap: Record<string, number> = {};
    eligible.forEach((t) => {
      if (t.role === 'Müdür Yardımcısı') return;
      const b = this.blockOfTeacher(t);
      teachersByBlockMap[b] = (teachersByBlockMap[b] || 0) + 1;
    });
    Object.keys(areasByBlockMap).forEach((b) => {
      if ((areasByBlockMap[b] || 0) >= 2 && (teachersByBlockMap[b] || 0) >= 3) {
        multiAreaBlocks.add(b);
      }
    });

    const realTeachers = eligible.filter(
      (t) =>
        t.role !== 'Müdür Yardımcısı' &&
        (multiAreaBlocks.size === 0 || multiAreaBlocks.has(this.blockOfTeacher(t)))
    );
    const fridayCounts: Record<string, number> = {};
    const difficultyTotals: Record<string, number> = {};
    const totalCounts: Record<string, number> = {};
    const allDutyDates: Record<string, string[]> = {};
    realTeachers.forEach((t) => {
      fridayCounts[t.id] = t.dutyDayHistory?.[5] || 0;
      difficultyTotals[t.id] = t.totalDifficultyScore || 0;
      totalCounts[t.id] = 0;
      allDutyDates[t.id] = [];
      if (t.lastDutyDate) allDutyDates[t.id].push(t.lastDutyDate);
    });
    assignments.forEach((a) => {
      if (!a.teacherId || !(a.teacherId in totalCounts)) return;
      if (a.manuallyCleared) return;
      totalCounts[a.teacherId] = (totalCounts[a.teacherId] || 0) + 1;
      difficultyTotals[a.teacherId] = (difficultyTotals[a.teacherId] || 0) + (a.areaDifficulty || 1);
      if (a.dayOfWeek === 5) fridayCounts[a.teacherId] = (fridayCounts[a.teacherId] || 0) + 1;
    });

    const fridayEligible = realTeachers.filter((t) => t.availability?.[5] !== 'unavailable');
    const fridayValues = fridayEligible.map((t) => fridayCounts[t.id] || 0);
    const difficultyValues = realTeachers.map((t) => difficultyTotals[t.id] || 0);
    const totalValues = realTeachers.map((t) => totalCounts[t.id] || 0);

    const fridaySpread = spread(fridayValues);
    const difficultySpread = spread(difficultyValues);
    const totalSpread = spread(totalValues);

    if (fridaySpread > 2) {
      violations.push({
        id: 'balance-friday',
        severity: 'warning',
        category: 'balance',
        title: 'Cuma nöbetleri dengesiz dağılmış',
        detail: `Cuma nöbeti sayısı farkı ${fridaySpread} (en az ${Math.min(...fridayValues)} — en çok ${Math.max(...fridayValues)}). Dönem boyunca Cuma nöbetleri eşit dağıtılmalıdır.`,
        scope: {},
        suggestion:
          'Çizelgeyi yeniden üretin (motor Cuma dengesini hedefler) veya Cuma nöbetlerinden birini daha az Cuma tutan öğretmenle sürükle-bırak ile değiştirin.',
      });
    }
    if (difficultySpread > 4) {
      violations.push({
        id: 'balance-difficulty',
        severity: 'warning',
        category: 'balance',
        title: 'Zorluk yükü dengesiz dağılmış',
        detail: `Zorluk puanı farkı ${difficultySpread} (en az ${Math.min(...difficultyValues)} — en çok ${Math.max(...difficultyValues)}).`,
        scope: {},
        suggestion:
          'Zorlu alanlardaki nöbetleri, toplam zorluk puanı düşük olan öğretmenlere devredin. Alan zorluk ağırlıklarını "Nöbet Alanları" ekranından da gözden geçirebilirsiniz.',
      });
    }
    if (totalSpread > 2) {
      violations.push({
        id: 'balance-total',
        severity: 'info',
        category: 'balance',
        title: 'Toplam nöbet sayıları farklı',
        detail: `Öğretmen başına nöbet sayısı farkı ${totalSpread} (en az ${Math.min(...totalValues)} — en çok ${Math.max(...totalValues)}).`,
        scope: {},
        suggestion:
          'Bu fark genellikle blok/kademe kadro yapısından kaynaklanır (az öğretmenli blokta haftalık nöbet sayısı fazladır). Dengeli sonuç için alanları "Ortak Alan" yaparak kademeler arası paylaşımı artırın.',
      });
    }

    // ------------------------------------------------------------------
    // 6) YASAL TATİL KONTROLÜ (bilgi)
    // ------------------------------------------------------------------
    const holidayAssignments = assignments.filter(
      (a) => a.teacherId && isHoliday(a.date)
    );
    if (holidayAssignments.length > 0) {
      violations.push({
        id: 'holiday-duty',
        severity: 'warning',
        category: 'cell',
        title: 'Resmî tatile nöbet yazılmış',
        detail: `${holidayAssignments.length} nöbet, nöbet verilmemesi gereken resmî tatil gününe denk geliyor (ör. ${holidayAssignments[0].date} ${holidayAssignments[0].areaName}).`,
        scope: { date: holidayAssignments[0].date, areaName: holidayAssignments[0].areaName },
        suggestion: 'Tatil günlerinin "Nöbet verilmez" olarak işaretlendiğinden emin olup çizelgeyi yeniden üretin.',
      });
    }

    violations.sort((a, b) => {
      const s = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
      if (s !== 0) return s;
      return a.id.localeCompare(b.id);
    });

    const criticalCount = violations.filter((v) => v.severity === 'critical').length;
    const warningCount = violations.filter((v) => v.severity === 'warning').length;
    const infoCount = violations.filter((v) => v.severity === 'info').length;

    const complianceScore = Math.max(
      0,
      Math.min(100, Math.round(100 - criticalCount * 12 - warningCount * 4))
    );

    const summary: ViolationSummaryItem[] = [
      {
        label: 'Boş yuva (Atanmadı)',
        value: String(violations.filter((v) => v.category === 'empty-slot').length),
        ok: violations.filter((v) => v.category === 'empty-slot').length === 0,
        severity: 'critical',
      },
      {
        label: 'Haftalık kapsama',
        value:
          violations.filter((v) => v.category === 'coverage').length === 0
            ? 'Tam'
            : `${violations.filter((v) => v.category === 'coverage').length} eksik`,
        ok: violations.filter((v) => v.category === 'coverage').length === 0,
        severity: 'critical',
      },
      {
        label: 'Çift nöbet aralığı',
        value:
          violations.filter((v) => v.category === 'rest' || v.category === 'forbidden-pair').length === 0
            ? 'Uygun'
            : `${violations.filter((v) => v.category === 'rest' || v.category === 'forbidden-pair').length} ihlal`,
        ok:
          violations.filter((v) => v.category === 'rest' || v.category === 'forbidden-pair').length === 0,
        severity: 'critical',
      },
      {
        label: 'İzin / muafiyet',
        value:
          violations.filter((v) => v.category === 'exemption').length === 0
            ? 'Uygun'
            : `${violations.filter((v) => v.category === 'exemption').length} uyarı`,
        ok: violations.filter((v) => v.category === 'exemption').length === 0,
        severity: 'warning',
      },
      {
        label: 'Birim içi nöbet',
        value:
          violations.filter((v) => v.category === 'unit').length === 0
            ? 'Uygun'
            : `${violations.filter((v) => v.category === 'unit').length} ihlal`,
        ok: violations.filter((v) => v.category === 'unit').length === 0,
        severity: 'critical',
      },
      {
        label: 'Dönerli alan rotasyonu',
        value:
          violations.filter((v) => v.category === 'rotation' && v.severity === 'warning').length === 0
            ? 'Uygun'
            : `${violations.filter((v) => v.category === 'rotation' && v.severity === 'warning').length} ihlal`,
        ok: violations.filter((v) => v.category === 'rotation' && v.severity === 'warning').length === 0,
        severity: 'warning',
      },
      {
        label: 'Kadro zorunlu çift',
        value: String(violations.filter((v) => v.category === 'staffing').length),
        ok: true,
        severity: 'info',
      },
      {
        label: 'Denge uyarıları',
        value: String(violations.filter((v) => v.category === 'balance').length),
        ok: violations.filter((v) => v.category === 'balance').length === 0,
        severity: 'warning',
      },
      {
        label: 'Elle boşaltılan',
        value: String(violations.filter((v) => v.category === 'cell').length),
        ok: true,
        severity: 'info',
      },
    ];

    const fridayLoads = realTeachers
      .map((t) => ({ teacherName: t.name, count: fridayCounts[t.id] || 0 }))
      .sort((a, b) => b.count - a.count || a.teacherName.localeCompare(b.teacherName, 'tr'));

    const difficultyLoads = realTeachers
      .map((t) => ({ teacherName: t.name, total: difficultyTotals[t.id] || 0 }))
      .sort((a, b) => b.total - a.total || a.teacherName.localeCompare(b.teacherName, 'tr'));

    return {
      generatedAt: toLocalDateISO(new Date()),
      complianceScore,
      criticalCount,
      warningCount,
      infoCount,
      violations,
      summary,
      fridayLoads,
      difficultyLoads,
    };
  }
}
