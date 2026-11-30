import {
  DutyAssignment,
  Teacher,
  DutyArea,
  CalendarEvent,
  DutyRuleConfig,
  DutyPlan,
} from '../../types';
import { generateId, getDayNameTR, getWeekNumber, toLocalDateISO } from '../../lib/utils';
import { hasFullWeekExemption, isExemptOnDay } from '../../lib/exemption';
import { canTakeDoubleByAvailability, dayAvailabilityOf } from '../../lib/dayAvailability';
import { DoubleDutyQueueManager, getGradeLevel } from './DoubleDutyQueueManager';
import { FairnessCalculator } from './FairnessCalculator';
import { ExplanationGenerator } from './ExplanationGenerator';
import { ScheduleValidator, ValidationReport } from './ScheduleValidator';
import { ViolationEngine } from './ViolationEngine';
import { repairPlanRotations } from './RotationRepair';

export interface PlanGenerationOptions {
  title: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  includeWeekends: boolean;
  selectedAreaIds?: string[];
  preserveLockedAssignments?: DutyAssignment[];
  /** Joker nöbeti: her hafta bir öğretmen destek/dinlenme jokeri olarak belirlenir */
  applyJoker?: boolean;
  /** Elle seçilmiş jokerler: hafta anahtarı → öğretmen id (yeniden planlamada korunur) */
  preserveJokerByWeek?: Record<string, string>;
  variationIndex?: number;
  excludedSignatures?: string[];
  savedPlans?: DutyPlan[];
}

export function computePlanSignature(plan: { assignments: DutyAssignment[] }): string {
  if (!plan || !plan.assignments) return '';
  const sorted = [...plan.assignments]
    .filter((a) => a.teacherId && a.teacherId !== 'unassigned')
    .map((a) => `${a.teacherId}:${a.date}:${a.areaId}`)
    .sort();
  return sorted.join('|');
}

/**
 * Alternatif üretilemediğinde yazılan uyarı, yapısısal uyarıyı (zorunlu çift nöbet vb.)
 * EZMEMELİ: ikisi bir arada taşınır.
 */
function noAltWarning(existing?: string): string {
  const msg = 'Bu koşullarda başka geçerli alternatif bulunamadı.';
  return [existing, msg].filter(Boolean).join(' ');
}

interface RequiredSlot {
  dateStr: string;
  dayOfWeek: number;
  weekNum: number;
  area: DutyArea;
  areaType: string;
}

export class ConstraintSolver {
  /**
   * HAFTALIK KAPSAMA & ADALET MOTORU (v2)
   */
  public static solve(
    options: PlanGenerationOptions,
    teachers: Teacher[],
    areas: DutyArea[],
    calendar: CalendarEvent[],
    rules: DutyRuleConfig
  ): DutyPlan {
    const plan = ConstraintSolver.solveWeekly(options, teachers, areas, calendar, rules);
    plan.signature = computePlanSignature(plan);
    return plan;
  }

  public static solveAlternative(
    options: PlanGenerationOptions,
    teachers: Teacher[],
    areas: DutyArea[],
    calendar: CalendarEvent[],
    rules: DutyRuleConfig,
    excludedSignatures: string[] = []
  ): DutyPlan {
    const candidates: {
      plan: DutyPlan;
      signature: string;
      criticalCount: number;
      warningCount: number;
      score: number;
    }[] = [];

    const offset = (excludedSignatures.length * 5) % 60;
    const maxTries = 20;

    for (let i = 0; i < maxTries; i++) {
      const v = (offset + i + 1) % 60;
      const opts = { ...options, variationIndex: v };
      const rawPlan = ConstraintSolver.solveWeekly(opts, teachers, areas, calendar, rules);
      const plan = repairPlanRotations(rawPlan, teachers, areas, rules, options.savedPlans);
      const sig = computePlanSignature(plan);
      plan.signature = sig;

      const report = ViolationEngine.analyze(
        plan,
        teachers,
        areas,
        rules.hard || {},
        calendar || []
      );
      const criticalCount = report.criticalCount || 0;
      const warningCount = report.warningCount || 0;
      const fairness = plan.fairnessScore?.overallScore || 0;
      const score = 1000 - criticalCount * 250 - warningCount * 5 + fairness;

      candidates.push({ plan, signature: sig, criticalCount, warningCount, score });

      // Erken çıkış: Yüksek adaletli (%80+), 0 kritik ihlalli ve yeni adayı seç
      if (criticalCount === 0 && fairness >= 80 && !excludedSignatures.includes(sig)) {
        return plan;
      }
    }

    if (candidates.length === 0) {
      const defaultRaw = ConstraintSolver.solveWeekly(options, teachers, areas, calendar, rules);
      const defaultPlan = repairPlanRotations(defaultRaw, teachers, areas, rules, options.savedPlans);
      defaultPlan.signature = computePlanSignature(defaultPlan);
      defaultPlan.alternativeWarning = noAltWarning(defaultPlan.alternativeWarning);
      return defaultPlan;
    }

    // 1) Kritik ihlali en az olan adayları filtrele
    const minCritical = Math.min(...candidates.map((c) => c.criticalCount));
    const bestCandidates = candidates.filter((c) => c.criticalCount === minCritical);

    // 2) Henüz seçilmemiş (excludedSignatures içinde olmayan) adayları bul
    const unseenCandidates = bestCandidates.filter((c) => !excludedSignatures.includes(c.signature));
    const uniqueUnseenMap = new Map<string, typeof candidates[0]>();
    unseenCandidates.forEach((c) => {
      if (!uniqueUnseenMap.has(c.signature)) {
        uniqueUnseenMap.set(c.signature, c);
      }
    });

    const unseenList = Array.from(uniqueUnseenMap.values()).sort((a, b) => b.score - a.score);

    if (unseenList.length > 0) {
      const chosen = unseenList[0].plan;
      chosen.signature = unseenList[0].signature;
      return chosen;
    }

    // 3) Eğer tüm unseen alternatifler kullanıldıysa, döngüsel olarak farklı bir geçerli alternatife geç
    const uniqueAllMap = new Map<string, typeof candidates[0]>();
    bestCandidates.forEach((c) => {
      if (!uniqueAllMap.has(c.signature)) {
        uniqueAllMap.set(c.signature, c);
      }
    });

    const allList = Array.from(uniqueAllMap.values()).sort((a, b) => b.score - a.score);
    if (allList.length > 0) {
      const lastSig = excludedSignatures[excludedSignatures.length - 1];
      const differentFromLast = allList.find((c) => c.signature !== lastSig) || allList[0];
      const fallback = differentFromLast.plan;
      fallback.signature = differentFromLast.signature;
      return fallback;
    }

    const defaultRaw = ConstraintSolver.solveWeekly(options, teachers, areas, calendar, rules);
    const defaultPlan = repairPlanRotations(defaultRaw, teachers, areas, rules, options.savedPlans);
    defaultPlan.signature = computePlanSignature(defaultPlan);
    defaultPlan.alternativeWarning = noAltWarning(defaultPlan.alternativeWarning);
    return defaultPlan;
  }

  private static solveWeekly(
    options: PlanGenerationOptions,
    teachers: Teacher[],
    areas: DutyArea[],
    calendar: CalendarEvent[],
    rules: DutyRuleConfig
  ): DutyPlan {
    const activeAreas = areas.filter(
      (a) => !options.selectedAreaIds || options.selectedAreaIds.includes(a.id)
    );

    const isPreTeacher = (t: Teacher) =>
      t.fixedBlock === 'Okul Öncesi' ||
      t.fixedBlock === 'Anaokulu' ||
      t.branch.toLowerCase().includes('anasınıfı') ||
      t.branch.toLowerCase().includes('okul öncesi');
    const isSpcTeacher = (t: Teacher) =>
      t.fixedBlock === 'Özel Eğitim' || t.branch.toLowerCase().includes('özel eğitim');
    const blockOf = (area: DutyArea) => area.block || 'İlkokul';
    /** Bir öğretmenin birimi (kademesi) */
    const blockKeyOfTeacher = (t: Teacher): string => {
      if (isPreTeacher(t)) return 'Okul Öncesi';
      if (isSpcTeacher(t)) return 'Özel Eğitim';
      return 'İlkokul';
    };
    /** Bir alanın birimi (kademesi) — Anaokulu, Okul Öncesi ile eşdeğerdir */
    const blockKeyOfArea = (area: DutyArea): string => {
      const b = blockOf(area);
      return b === 'Anaokulu' ? 'Okul Öncesi' : b;
    };

    // --- NÖBET ATAMA HAVUZU ---
    // KURAL: Müdür yardımcılarına NORMAL NÖBET yazılamaz. Onlar ayrı "Nöbetçi Müdür
    // Yardımcısı" satırında takip edilir; yalnızca "İdare" bloğunda tanımlı bir alan varsa
    // oraya atanırlar.
    const eligibleTeachers = teachers.filter((t) => t.active && !hasFullWeekExemption(t).exempt);
    const validTeachers = eligibleTeachers.filter((t) => t.role !== 'Müdür Yardımcısı');
    const vpTeachers = eligibleTeachers.filter((t) => t.role === 'Müdür Yardımcısı');

    // --- Günleri üret (tatil ve hafta sonu filtresiyle) ---
    interface DayInfo {
      dateStr: string;
      dayOfWeek: number;
      weekKey: string;
    }
    const days: DayInfo[] = [];
    const curr = new Date(options.startDate + 'T00:00:00');
    const end = new Date(options.endDate + 'T00:00:00');
    while (curr <= end) {
      const dateStr = toLocalDateISO(curr);
      const dayOfWeek = curr.getDay();
      const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
      const holiday = calendar.find(
        (h) => dateStr >= h.startDate && dateStr <= h.endDate && h.isNoDutyDay
      );
      const isOff = !!holiday || (isWeekend && !options.includeWeekends);
      if (!isOff) {
        days.push({
          dateStr,
          dayOfWeek,
          weekKey: `${curr.getFullYear()}-${getWeekNumber(curr)}`,
        });
      }
      curr.setDate(curr.getDate() + 1);
    }

    // --- Yuvaları üret ---
    interface Slot {
      key: string;
      dateStr: string;
      dayOfWeek: number;
      weekKey: string;
      area: DutyArea;
    }
    const slots: Slot[] = [];
    days.forEach((d) => {
      activeAreas.forEach((area) => {
        const weekendOverride =
          options.includeWeekends && (d.dayOfWeek === 0 || d.dayOfWeek === 6);
        const allowed =
          weekendOverride || !area.activeDays || area.activeDays.includes(d.dayOfWeek);
        if (!allowed) return;
        const required = Math.max(1, area.requiredTeachers || 1);
        for (let k = 0; k < required; k++) {
          slots.push({
            key: `${d.dateStr}|${area.id}|${k}`,
            dateStr: d.dateStr,
            dayOfWeek: d.dayOfWeek,
            weekKey: d.weekKey,
            area,
          });
        }
      });
    });

    // --- Takip yapıları ---
    const slotTeacher: Record<string, Teacher | undefined> = {};
    const periodCount: Record<string, number> = {};
    const periodDifficulty: Record<string, number> = {};
    const areaCount: Record<string, Record<string, number>> = {};
    const dayHistory: Record<string, Record<number, number>> = {};
    const lastDutyDate: Record<string, string> = {};
    const lastAssignedAreaId: Record<string, string> = {};
    const lastAssignedAreaType: Record<string, string> = {};
    validTeachers.forEach((t) => {
      periodCount[t.id] = 0;
      periodDifficulty[t.id] = 0;
      areaCount[t.id] = t.dutyAreaHistory ? { ...t.dutyAreaHistory } : {};
      dayHistory[t.id] = t.dutyDayHistory ? { ...t.dutyDayHistory } : {};
      if (t.lastDutyDate) lastDutyDate[t.id] = t.lastDutyDate;
      if (t.lastAssignedAreaId) lastAssignedAreaId[t.id] = t.lastAssignedAreaId;
      if (t.lastAssignedAreaType) lastAssignedAreaType[t.id] = t.lastAssignedAreaType;
    });

    if (options.savedPlans) {
      const published = options.savedPlans.filter((p) => p.status === 'published');
      const allPast: DutyAssignment[] = [];
      published.forEach((p) => allPast.push(...(p.assignments || [])));
      allPast.sort((a, b) => a.date.localeCompare(b.date));
      const pastDutiesCount: Record<string, number> = {};
      const pastWeekDutyCount: Record<string, Record<string, number>> = {};
      const pastWeekLastDate: Record<string, Record<string, string>> = {};

      allPast.forEach((a) => {
        if (a.teacherId && a.teacherId !== 'unassigned' && a.date < options.startDate) {
          lastAssignedAreaId[a.teacherId] = a.areaId;
          const area = areas.find((ar) => ar.id === a.areaId);
          if (area) lastAssignedAreaType[a.teacherId] = area.areaType || '';
          lastDutyDate[a.teacherId] = a.date;

          pastDutiesCount[a.teacherId] = (pastDutiesCount[a.teacherId] || 0) + 1;
          const dt = new Date(a.date + 'T00:00:00');
          const wkKey = `${dt.getFullYear()}-${getWeekNumber(dt)}`;
          if (!pastWeekDutyCount[a.teacherId]) pastWeekDutyCount[a.teacherId] = {};
          pastWeekDutyCount[a.teacherId][wkKey] = (pastWeekDutyCount[a.teacherId][wkKey] || 0) + 1;
          if (!pastWeekLastDate[a.teacherId]) pastWeekLastDate[a.teacherId] = {};
          const prevLast = pastWeekLastDate[a.teacherId][wkKey];
          if (!prevLast || a.date > prevLast) pastWeekLastDate[a.teacherId][wkKey] = a.date;
        }
      });

      for (const t of validTeachers) {
        // Math.max: savedPlans kısmi Liste içerirse bilinen geçmiş yük ASLA küçülmez.
        // (Küçülürse çift nöbet borcu silinir ve aynı kişi yeniden öne geçer → döngü bozulur.)
        if (pastDutiesCount[t.id] !== undefined) {
          t.totalPastDuties = Math.max(t.totalPastDuties || 0, pastDutiesCount[t.id]);
        }
        if (pastWeekDutyCount[t.id]) {
          const sortedWeeks = Object.keys(pastWeekDutyCount[t.id]).sort();
          const doubleWeeks = sortedWeeks.filter((w) => (pastWeekDutyCount[t.id][w] || 0) >= 2);
          t.totalPastDoubleDuties = Math.max(t.totalPastDoubleDuties || 0, doubleWeeks.length);
          const lastDouble = doubleWeeks.length > 0
            ? pastWeekLastDate[t.id]?.[doubleWeeks[doubleWeeks.length - 1]] || ''
            : '';
          if (lastDouble && (!t.lastDoubleDutyDate || lastDouble > t.lastDoubleDutyDate)) {
            t.lastDoubleDutyDate = lastDouble;
          }
        }
      }
    }

    const requiredGap = Math.max(2, (rules.hard.minDaysBetweenDuties || 1) + 1);

    const varSeed = options.variationIndex || 0;
    const variationTieBreaker = (a: Teacher, b: Teacher) => {
      if (!varSeed) return a.name.localeCompare(b.name, 'tr');
      const hA = (a.id.split('').reduce((s, c) => s + c.charCodeAt(0), 0) * (varSeed + 13)) % 997;
      const hB = (b.id.split('').reduce((s, c) => s + c.charCodeAt(0), 0) * (varSeed + 13)) % 997;
      return hA - hB || a.name.localeCompare(b.name, 'tr');
    };

    const quota: Record<string, number> = {};
    {
      const blocks = Array.from(new Set(validTeachers.map((t) => blockKeyOfTeacher(t))));
      blocks.forEach((blk) => {
        const blkTeachers = validTeachers.filter((t) => blockKeyOfTeacher(t) === blk);
        const blkSlots = slots.filter((s) => blockKeyOfArea(s.area) === blk);
        if (blkTeachers.length === 0) return;

        const per = Math.floor(blkSlots.length / blkTeachers.length);
        let rem = blkSlots.length % blkTeachers.length;

        [...blkTeachers]
          .sort(
            (a, b) =>
              (a.totalPastDuties || 0) - (b.totalPastDuties || 0) ||
              variationTieBreaker(a, b)
          )
          .forEach((t) => {
            quota[t.id] = per + (rem > 0 ? 1 : 0);
            if (rem > 0) rem--;
          });
      });
    }
    const remainingQuota = (t: Teacher) => (quota[t.id] || 0) - (periodCount[t.id] || 0);
    const forcedSlots = new Set<string>();
    const borrowedSlots = new Set<string>();
    /** Aynı hafta aynı alana ikinci kez yazılan (zorunlu tekrar) yuvalar */
    const repeatAreaSlots = new Set<string>();
    /** Dönerli rotasyonun (üst üste aynı alan) zorunlu olarak bozulduğu yuvalar */
    const rotationBrokenSlots = new Set<string>();
    /** Sabit nöbet yeri olan yuvalar (alana kalıcı atanmış öğretmen) */
    const fixedAreaSlots = new Set<string>();
    const fixedAreaTeacher: Record<string, string> = {};
    activeAreas.forEach((a) => {
      if (a.fixedTeacherId) fixedAreaTeacher[a.id] = a.fixedTeacherId;
    });

    // --- İKİLİ DÖNERLİ MOD (ARDIŞIK GÜNÜ TAMAMEN ÖNLEME) ---
    // Bir birimde yalnızca 2 öğretmen varsa ve o birimin alanı haftada 5 gün nöbet gerektiriyorsa,
    // 5 günü "Pzt+Çar+Cum" ve "Sal+Per" olarak bölüştürmek ardışık günü SIFIRA indirir.
    // Bu durumda o iki öğretmene Pazartesi+Cuma birlikte verilebilir; her nöbet arasında 1 gün boşluk olur.
    // (Pzt+Çar+Cum / Sal+Per deseni haftalar boyunca rol değiştirerek sonsuza kadar döner.)
    const monFriExempt = new Set<string>();
    {
      const allWeekKeys = Array.from(new Set(slots.map((s) => s.weekKey))).sort();
      allWeekKeys.forEach((wk) => {
        const weekSlots = slots.filter((s) => s.weekKey === wk);
        const areaDays = new Map<string, Set<string>>();
        weekSlots.forEach((s) => {
          if (!areaDays.has(s.area.id)) areaDays.set(s.area.id, new Set());
          areaDays.get(s.area.id)!.add(s.dateStr);
        });
        areaDays.forEach((days, areaId) => {
          if (days.size < 5) return; // 5 günlük alan değilse normal kurallar geçerli
          const area = activeAreas.find((x) => x.id === areaId);
          if (!area) return;
          const block = blockKeyOfArea(area);
          const blockTeachers = validTeachers.filter((t) => blockKeyOfTeacher(t) === block);
          if (blockTeachers.length !== 2) return;
          blockTeachers.forEach((t) => monFriExempt.add(t.id));
        });
      });
    }

    // --- JOKER NÖBETİ: her hafta bir destek/dinlenme öğretmeni ---
    // Joker o hafta normal nöbete yazılmaz; rotasyon en az joker olan öğretmene verilir.
    const jokerByWeek: Record<string, string> = {};
    const jokerCount: Record<string, number> = {};
    validTeachers.forEach((t) => {
      jokerCount[t.id] = 0;
    });

    // BİRİM İZOLASYONU gereği joker yalnızca KENDİ BİRİMİ boşta kalırsa uygulanabilir:
    // o hafta o birimin yuva sayısı, birimdeki öğretmen sayısından az olmalı (1 kişilik pay).
    const jokerIsFeasible = (t: Teacher, wk: string): boolean => {
      const weekSlotCount = slots.filter((s) => s.weekKey === wk).length;
      if (validTeachers.length - 1 < 1 || weekSlotCount > validTeachers.length - 1) return false;
      const block = blockKeyOfTeacher(t);
      const blockStaff = validTeachers.filter((x) => blockKeyOfTeacher(x) === block).length;
      const blockSlots = slots.filter(
        (s) => s.weekKey === wk && blockKeyOfArea(s.area) === block
      ).length;
      // Joker ayrıldığında o birimin yuvalarını kalan kadro tek nöbetle doldurabilmeli
      return blockStaff - 1 >= blockSlots;
    };

    if (options.applyJoker) {
      Array.from(new Set(slots.map((s) => s.weekKey)))
        .sort()
        .forEach((wk) => {
        const pool = [...validTeachers].sort(
          (a, b) =>
            (jokerCount[a.id] || 0) - (jokerCount[b.id] || 0) ||
            (periodCount[b.id] || 0) - (periodCount[a.id] || 0) ||
            a.name.localeCompare(b.name, 'tr')
        );
        const pick = pool.find((c) => jokerIsFeasible(c, wk));
        if (!pick) return;
        jokerByWeek[wk] = pick.id;
        jokerCount[pick.id] = (jokerCount[pick.id] || 0) + 1;
      });
    }

    // --- ELLE SEÇİLMİŞ JOKERLER: yeniden planlamada yönetici tercihi korunur ---
    if (options.preserveJokerByWeek) {
      Object.entries(options.preserveJokerByWeek).forEach(([wk, teacherId]) => {
        const t = validTeachers.find((x) => x.id === teacherId);
        if (!t) return;
        const weekSlotCount = slots.filter((s) => s.weekKey === wk).length;
        if (weekSlotCount === 0) return;
        // Birim izolasyonu: joker ayrıldığında birim boşta kalmamalı
        if (!jokerIsFeasible(t, wk)) return;
        const previous = jokerByWeek[wk];
        if (previous === teacherId) return;
        if (previous) jokerCount[previous] = Math.max(0, (jokerCount[previous] || 0) - 1);
        jokerByWeek[wk] = teacherId;
        jokerCount[teacherId] = (jokerCount[teacherId] || 0) + 1;
      });
    }

    // --- ELLE BOŞALTILAN (KİLİTLİ-BOŞ) YUVALAR ---
    // Yönetici "Hücreyi Temizle" ile bir nöbeti bilerek boşaltıp kilitlediğinde, yeniden
    // planlamada hiçbir faz bu yuvayı doldurmaz. Eşleşme önce slotId ile, yoksa tarih+alan
    // sırasıyla yapılır (çoklu nöbetçili alanlarda da doğru eşleşsin diye tüketim sayacı).
    const clearedSlotKeys = new Set<string>();
    {
      const preserved = options.preserveLockedAssignments || [];
      const cleared = preserved.filter((la) => la.isLocked && la.manuallyCleared);
      const consumed = new Set<string>();
      cleared.forEach((la) => {
        // Önce tarih+alan: slotId, alan yeniden yerleştirmesinden sonra bayat kalabilir.
        const laAreaId = la.areaId || (la as any).dutyAreaId;
        const match = slots.find(
          (s) =>
            s.dateStr === la.date &&
            s.area.id === laAreaId &&
            !consumed.has(s.key) &&
            !slotTeacher[s.key]
        );
        if (match) {
          consumed.add(match.key);
          clearedSlotKeys.add(match.key);
          return;
        }
        if (la.slotId) {
          const exact = slots.find((s) => s.key === la.slotId && !consumed.has(s.key));
          if (exact) {
            consumed.add(exact.key);
            clearedSlotKeys.add(exact.key);
          }
        }
      });
    }

    // --- TUTULMUŞ / KİLİTLİ GÖREVLER: atama DÖNGÜSÜNDEN ÖNCE pinlenir ---
    // Dönem ortası kadro değişiminde ilk hafta (veya effectiveDate öncesi) yeniden
    // uydurulmaz. Bu yuvalar sayaç, alan günlüğü ve çift nöbet sırasına baştan yazılır;
    // kalan haftalar gerçek geçmişin üzerine kurulur. Sonda "üzerine yaz + aynı haftayı
    // boşalt" YAPILMAZ — o yol tutulmuş haftayı bozuyordu.
    const preservedLockedBySlot = new Map<string, DutyAssignment>();
    {
      const preserved = options.preserveLockedAssignments || [];
      const lockedFilled = preserved.filter((la) => la.isLocked && la.teacherId && !la.manuallyCleared);
      const consumed = new Set<string>(clearedSlotKeys);
      lockedFilled.forEach((la) => {
        // Önce tarih+alan: slotId, alan yeniden yerleştirmesinden sonra bayat kalabilir.
        const laAreaId = la.areaId || (la as any).dutyAreaId;
        const byPlace = slots.find(
          (s) => s.dateStr === la.date && s.area.id === laAreaId && !consumed.has(s.key)
        );
        if (byPlace) {
          consumed.add(byPlace.key);
          preservedLockedBySlot.set(byPlace.key, la);
          return;
        }
        if (la.slotId) {
          const exact = slots.find((s) => s.key === la.slotId && !consumed.has(s.key));
          if (exact) {
            consumed.add(exact.key);
            preservedLockedBySlot.set(exact.key, la);
          }
        }
      });
    }
    const resolveLockedTeacher = (la: DutyAssignment): Teacher | undefined => {
      const id = la.teacherId as string;
      return (
        validTeachers.find((t) => t.id === id) ||
        teachers.find((t) => t.id === id) ||
        ({
          id,
          name: la.teacherName || 'Kilitli nöbet',
          branch: '',
          role: (la.teacherRole as Teacher['role']) || 'Öğretmen',
          active: false,
          weeklyLimit: 0,
        } as Teacher)
      );
    };

    // Kota: aktif kadro yalnızca kendi tutacağı yuvaları paylaşır.
    // Ayrılan (pasif) öğretmenin kilitli tutulmuş yuvaları bu paydan düşülür — 8→7'de
    // kalan 7 kişi 30 yuvayı değil, 30 eksi ayrılanın ilk haftasını paylaşır.
    {
      const reservedOutside = (s: { key: string; area: DutyArea }) => {
        const la = preservedLockedBySlot.get(s.key);
        if (!la?.teacherId) return false;
        return !validTeachers.some((t) => t.id === la.teacherId);
      };
      const blocks = Array.from(new Set(validTeachers.map((t) => blockKeyOfTeacher(t))));
      blocks.forEach((blk) => {
        const blkTeachers = validTeachers.filter((t) => blockKeyOfTeacher(t) === blk);
        const blkSlotCount = slots.filter(
          (s) => blockKeyOfArea(s.area) === blk && !reservedOutside(s)
        ).length;
        if (blkTeachers.length === 0) return;
        const per = Math.floor(blkSlotCount / blkTeachers.length);
        let rem = blkSlotCount % blkTeachers.length;
        [...blkTeachers]
          .sort((a, b) => {
            const pastDiff = (a.totalPastDuties || 0) - (b.totalPastDuties || 0);
            if (pastDiff !== 0) return pastDiff;
            const doubleDiff = (a.totalPastDoubleDuties || 0) - (b.totalPastDoubleDuties || 0);
            if (doubleDiff !== 0) return doubleDiff;
            const dateA = a.lastDoubleDutyDate ? new Date(a.lastDoubleDutyDate + 'T00:00:00').getTime() : 0;
            const dateB = b.lastDoubleDutyDate ? new Date(b.lastDoubleDutyDate + 'T00:00:00').getTime() : 0;
            if (dateA !== dateB) return dateA - dateB;
            if (blk === 'İlkokul') {
              const gradeDiff = getGradeLevel(b) - getGradeLevel(a);
              if (gradeDiff !== 0) return gradeDiff;
            }
            return variationTieBreaker(a, b);
          })
          .forEach((t) => {
            quota[t.id] = per + (rem > 0 ? 1 : 0);
            if (rem > 0) rem--;
          });
      });
    }

    // --- ZORUNLU ALAN ROTASYONU (A-B-A-B) İÇİN KRONOLOJİK TAKİP ---
    // `lastAssignedAreaId` nöbet ATANMA SIRASINA göre güncellenir. Bir hafta içindeki yuvalar
    // kronolojik sırada işlenmediği için (ör. önce Cuma, sonra Çarşamba) bu değer "gerçekten
    // önceki nöbet"i göstermez; rotasyon kontrolü yanlış karar verir ve aynı öğretmen üst üste
    // aynı nöbet yerine yazılır. Bu yüzden her öğretmenin nöbetlerini TARİHE göre tutarız.
    const teacherDutyLog: Record<string, { date: string; areaId: string }[]> = {};
    const logDuty = (t: Teacher, date: string, areaId: string) => {
      if (!teacherDutyLog[t.id]) teacherDutyLog[t.id] = [];
      teacherDutyLog[t.id].push({ date, areaId });
    };
    /**
     * ALAN ROTASYONU UYGUN MU? (A-B-A-B — kesin kural)
     * ------------------------------------------------
     * Bir hafta içindeki yuvalar her zaman kronolojik sırada doldurulmaz (ör. önce Cuma, sonra
     * Çarşamba atanabilir). Bu yüzden yeni nöbet, öğretmenin sıralı dizisinde hem SOL (önceki)
     * hem de SAĞ (sonraki) komşusuyla karşılaştırılır. Aksi hâlde aynı öğretmen üst üste aynı
     * nöbet yerine yazılıyordu.
     */
    const areaRotationOk = (teacherId: string, date: string, areaId: string): boolean => {
      const log = teacherDutyLog[teacherId];
      if (!log || log.length === 0) {
        return lastAssignedAreaId[teacherId] !== areaId;
      }
      let prevArea: string | undefined;
      let prevDate = '';
      let nextArea: string | undefined;
      let nextDate = '';
      for (const item of log) {
        if (item.date < date && item.date > prevDate) {
          prevDate = item.date;
          prevArea = item.areaId;
        } else if (item.date > date && (nextDate === '' || item.date < nextDate)) {
          nextDate = item.date;
          nextArea = item.areaId;
        }
      }
      if (!prevArea && !nextArea) return lastAssignedAreaId[teacherId] !== areaId;
      if (prevArea === areaId) return false;
      if (nextArea === areaId) return false;
      return true;
    };

    // --- ÇİFT NÖBET ROTASYONU (ADALET 2. KURAL) ---
    // Çift nöbetler DÖNERLİ dağıtılır: geçen hafta çift nöbet alan öğretmen bu hafta geri planda
    // kalır; çift nöbet sayısı az olan öğretmen öne alınır. Böylece aynı kişiye üst üste çift
    // nöbet yazılmaz ve çift nöbet yükü dönem boyunca dengelenir.
    const doubleDutyCount: Record<string, number> = {};
    const planDoubleDutiesCount: Record<string, number> = {};
    for (const t of validTeachers) {
      doubleDutyCount[t.id] = t.totalPastDoubleDuties || 0;
      planDoubleDutiesCount[t.id] = 0;
    }
    /** Herkese çift nöbetin matematiksel olarak YETMEDİĞİ birimler (kullanıcıya dürüst bildirim) */
    const forcedDoubleBlocks: string[] = [];
    /** Boş yuva kalmaması için tek nöbeti kısıtlı güne yazılan yuvalar (son çare, raporlanır) */
    const restrictedResortSlots = new Set<string>();
    const doubleDutyLastWeek: Record<string, string> = {};

    /**
     * ÇİFT NÖBET KUYRUĞU — KESİN FIFO (kullanıcı kuralı)
     * ---------------------------------------------------
     * Bir öğretmenin EN SON çift nöbet tarihi tutulur. Sıralama bu tarihe göredir:
     * hiç çift nöbet tutmamış en önde, en son tutan en sonda. Böylece "herkes bir tur
     * tamamlamadan kimseye ikinci çift nöbet gelmez" kuralı KENDİLİĞİNDEN sağlanır.
     * Geçmiş (onaylanmış) planlardan tohumlanır → Ekim'de çift nöbet tutan Kasım'da sona düşer.
     */
    const lastDoubleDate: Record<string, string> = {};
    for (const t of validTeachers) {
      if (t.lastDoubleDutyDate) {
        lastDoubleDate[t.id] = t.lastDoubleDutyDate;
      }
    }

    // --- GEÇMİŞ ONAYLI PLANLARDAN ÇİFT NÖBET BİLGİSİNİ YÜKLE (G9 için zorunlu) ---
    // Yeni plan üretilirken, daha önce onaylanmış planlardaki çift nöbet bilgisi bilinmezse
    // motor kör başlar ve aynı öğretmene iki hafta üst üste çift nöbet yazabilir (G9 ihlali).
    // Bu blok, savedPlans içindeki onaylı planları tarayarak yeni planın başlangıcından hemen
    // önceki hafta çift nöbet alan öğretmenleri doubleDutyLastWeek'e başlangıç değeri olarak yükler.
    if (options.savedPlans && options.savedPlans.length > 0) {
      const planStart = options.startDate; // YYYY-MM-DD
      // Yeni planın hemen öncesindeki günü bul (planStart - 1 gün)
      const dayBeforeStart = new Date(planStart + 'T00:00:00');
      dayBeforeStart.setDate(dayBeforeStart.getDate() - 1);
      const dayBeforeStr = toLocalDateISO(dayBeforeStart);

      // Tüm onaylı planlardan planStart öncesi atamaları topla
      // Her öğretmen için hafta → kaç nöbet aldığını say
      const pastWeekDutyCount: Record<string, Record<string, number>> = {}; // teacherId → weekKey → count
      /** teacherId → weekKey → o haftadaki SON nöbet tarihi (FIFO kuyruğu için) */
      const pastWeekLastDate: Record<string, Record<string, string>> = {};

      for (const sp of options.savedPlans) {
        if (!sp.assignments) continue;
        // TEK DOĞRULUK KAYNAĞI: yalnızca YAYINLANMIŞ çizelgeler geçmiş sayılır (AGENTS §3).
        // Taslak/arşiv planlar çift nöbet sayımını şişirip FIFO kuyruğunu bozar.
        if (sp.status && sp.status !== 'published') continue;
        // Sadece bu planın başlangıcından önceki atamaları al
        const relevantAssignments = sp.assignments.filter(
          (a) => a.date <= dayBeforeStr && a.teacherId && a.teacherId !== 'unassigned'
        );
        for (const a of relevantAssignments) {
          // Hafta anahtarı hesapla (YYYY-Wnn)
          const tid = a.teacherId as string;
          const d = new Date(a.date + 'T00:00:00');
          const wkKey = `${d.getFullYear()}-${getWeekNumber(d)}`;
          if (!pastWeekDutyCount[tid]) pastWeekDutyCount[tid] = {};
          pastWeekDutyCount[tid][wkKey] =
            (pastWeekDutyCount[tid][wkKey] || 0) + 1;
          if (!pastWeekLastDate[tid]) pastWeekLastDate[tid] = {};
          const prevLast = pastWeekLastDate[tid][wkKey];
          if (!prevLast || a.date > prevLast) pastWeekLastDate[tid][wkKey] = a.date;
        }
      }

      // En son haftayı bul ve o haftada 2+ nöbet alan öğretmenleri doubleDutyLastWeek'e yaz
      for (const [teacherId, weekCounts] of Object.entries(pastWeekDutyCount)) {
        // Öğretmenin geçmiş haftalarını sırala, en son haftayı al
        const sortedWeeks = Object.keys(weekCounts).sort();
        if (sortedWeeks.length === 0) continue;
        const lastWeek = sortedWeeks[sortedWeeks.length - 1];
        // O haftada 2 veya daha fazla nöbet = çift nöbet
        if ((weekCounts[lastWeek] || 0) >= 2) {
          doubleDutyLastWeek[teacherId] = lastWeek;
        }
        // FIFO KUYRUĞU: çift nöbet tuttuğu EN SON haftanın son günü.
        const doubleWeeks = sortedWeeks.filter((w) => (weekCounts[w] || 0) >= 2);
        if (doubleWeeks.length > 0) {
          lastDoubleDate[teacherId] = pastWeekLastDate[teacherId]?.[doubleWeeks[doubleWeeks.length - 1]] || '';
          doubleDutyCount[teacherId] = doubleWeeks.length;
        }
      }
    }

    // --- Hafta hafta ata ---
    const weekKeys = Array.from(new Set(slots.map((s) => s.weekKey))).sort();
    weekKeys.forEach((wk) => {
      const weekSlots = slots.filter((s) => s.weekKey === wk);
      const jokerId = jokerByWeek[wk];
      const weekCount: Record<string, number> = {};
      const weekDays: Record<string, number[]> = {};
      const dayTaken: Record<string, boolean> = {};
      /** Bu hafta öğretmen → alan → kaç kez (aynı alana ikinci nöbet yasağı için) */
      const weekAreaCount: Record<string, Record<string, number>> = {};

      // Çift nöbet rotasyonu: bu haftanın bir önceki haftası.
      // Plan ilk haftasındaysa (wkIdx === 0), savedPlans'tan yüklenen geçmiş hafta anahtarını
      // "sanal önceki hafta" olarak kullan → G9 kuralı (üst üste çift nöbet yasağı) geçmiş
      // onaylı planları da kapsayacak şekilde çalışır.
      const wkIdx = weekKeys.indexOf(wk);
      let prevWeekKey: string | undefined =
        wkIdx > 0 ? weekKeys[wkIdx - 1] : undefined;
      if (!prevWeekKey && wkIdx === 0) {
        // Geçmiş planlardan yüklenen en son çift nöbet haftasını sanal önceki hafta olarak kullan
        const pastLastWeeks = Object.values(doubleDutyLastWeek).filter(Boolean).sort();
        if (pastLastWeeks.length > 0) {
          prevWeekKey = pastLastWeeks[pastLastWeeks.length - 1];
        }
      }
      const isDoubledPrevWeek = (t: Teacher): boolean => {
        if (monFriExempt.has(t.id)) return false;
        if (prevWeekKey && doubleDutyLastWeek[t.id] === prevWeekKey) return true;
        if (wkIdx === 0) {
          const ld = lastDoubleDate[t.id] || t.lastDoubleDutyDate;
          if (ld && options.startDate) {
            const diffDays = Math.round(
              (new Date(options.startDate + 'T00:00:00').getTime() - new Date(ld + 'T00:00:00').getTime()) /
                86400000
            );
            if (diffDays > 0 && diffDays <= 7) return true;
          }
        }
        return false;
      };
      /**
       * ÇİFT NÖBET DÖNERLİ SIRA (ADALET 2. KURAL)
       * -----------------------------------------
       * 1) ÜST ÜSTE YASAK: geçen hafta çift nöbet alan öğretmen bu hafta (başka aday varsa)
       *    seçilmez → aynı kişiye iki hafta üst üste çift nöbet yazılmaz.
       * 2) DÖNGÜ KİLİDİ: herkes sırayla çift nöbet tutmadan kimseye 2. tur verilemez.
       * 3) YÜK DENGESİ: dönem toplamı az olan öğretmen öne alınır (F21: birim içi fark ≤ 1).
       * 4) DÖNERLİ SIRA: çift nöbeti az alan öğretmen öne alınır (herkes sırayla alır).
       */
      /**
       * ÇİFT NÖBET SIRASI — SÖZLÜK (lexicographic) KARŞILAŞTIRMA
       * ---------------------------------------------------------
       * Ağırlıklı TOPLAM yerine anahtar anahtar karşılaştırma. Eski toplamda
       * planDoubles × 1e8 ile cumulativeRank × 1e8 ÇAKIŞIYORDU; toplam nöbeti büyük
       * bir öğretmen döngü kilidini ezip sırayı bozabiliyordu.
       * Anahtarlar (küçük = önde):
       *  1) geçen hafta çift nöbet tuttu mu (üst üste yasak)
       *  2) bu plandaki çift nöbet sayısı (ay içi adalet)
       *  3) dönem/genel çift nöbet sayısı (DÖNGÜ KİLİDİ: herkese sıra gelmeden 2. tur yok)
       *  4) bu hafta henüz nöbeti yok mu (kapsama önce gelir)
       *  5) FIFO: en son çift nöbet tarihi (hiç tutmamış en önde)
       *  6) genel nöbet yükü (geçmiş + dönem)
       *  7) İlkokul hiyerarşisi 4 → 1
       */
      const doubleDutyKeys = (t: Teacher): number[] => {
        const doubledLastWeek = isDoubledPrevWeek(t) ? 1 : 0;
        const lastDouble = lastDoubleDate[t.id] || t.lastDoubleDutyDate;
        const fifoKey = lastDouble ? Math.round(new Date(lastDouble + 'T00:00:00').getTime() / 86400000) : -1;
        return [
          doubledLastWeek,
          planDoubleDutiesCount[t.id] || 0,
          doubleDutyCount[t.id] || 0,
          (weekCount[t.id] || 0) >= 1 ? 1 : 0,
          fifoKey,
          (t.totalPastDuties || 0) + (periodCount[t.id] || 0),
          4 - getGradeLevel(t),
        ];
      };

      const doubleDutyCompare = (a: Teacher, b: Teacher): number => {
        const ka = doubleDutyKeys(a);
        const kb = doubleDutyKeys(b);
        for (let i = 0; i < ka.length; i += 1) {
          if (ka[i] !== kb[i]) return ka[i] - kb[i];
        }
        return varSeed ? variationTieBreaker(a, b) : a.name.localeCompare(b.name, 'tr');
      };


      const isMatchingBlock = (teacher: Teacher, s: Slot): boolean => {
        const b = blockOf(s.area);
        if (b === 'İdare') {
          return teacher.role === 'Müdür Yardımcısı';
        }
        if (teacher.role === 'Müdür Yardımcısı') {
          return false;
        }
        if (b === 'Özel Eğitim') {
          return isSpcTeacher(teacher);
        }
        if (isSpcTeacher(teacher)) {
          return false;
        }
        if (b === 'Okul Öncesi' || b === 'Anaokulu') {
          return isPreTeacher(teacher);
        }
        if (isPreTeacher(teacher)) {
          return false;
        }
        return true; // General İlkokul block
      };

      const canAssign = (
        t: Teacher,
        slot: Slot,
        opts?: {
          ignoreLimit?: boolean;
          ignoreGap?: boolean;
          ignoreBlock?: boolean;
          allowPreBorrow?: boolean;
          ignoreJoker?: boolean;
          ignoreAreaRotation?: boolean;
          ignoreProtectedArea?: boolean;
          /** Aynı hafta aynı alana ikinci nöbet yazmaya izin ver (yalnızca son çare) */
          allowRepeatArea?: boolean;
          /** Bu yuva öğretmenin bu haftaki İKİNCİ nöbeti (kısıtlı gün bu hâlde serbest) */
          asSecondDuty?: boolean;
          /** Son çare: boş yuva kalmaması için tek nöbet de kısıtlı güne yazılabilir (raporlanır) */
          allowRestrictedFirst?: boolean;
        }
      ): boolean => {
        if (isExemptOnDay(t, slot.dayOfWeek).exempt) return false;
        if (clearedSlotKeys.has(slot.key)) return false; // Elle boşaltılan yuva doldurulamaz
        const pinned = preservedLockedBySlot.get(slot.key);
        if (pinned?.teacherId && pinned.teacherId !== t.id) return false;
        // SABİT NÖBET YERİ: alana kalıcı atanmış öğretmen dışında kimse atanamaz
        if (slot.area.fixedTeacherId && slot.area.fixedTeacherId !== t.id) return false;
        if (t.leaves?.some((l) => slot.dateStr >= l.startDate && slot.dateStr <= l.endDate)) return false;
        if (t.availability?.[slot.dayOfWeek] === 'unavailable') return false;
        // KISITLI GÜN (KESİN KURAL): öğretmenin o haftaki İLK nöbeti kısıtlı güne yazılamaz.
        // Kısıtlı gün yalnızca çift nöbetin İKİNCİ günü içindir; tek nöbeti olan öğretmen
        // daima tam müsaid gününe yazılır. (FAZ 0D çiftli yerleşimde asSecondDuty kullanılır.)
        if (
          !opts?.asSecondDuty &&
          !opts?.allowRestrictedFirst &&
          (weekCount[t.id] || 0) === 0 &&
          dayAvailabilityOf(t, slot.dayOfWeek) === 'restricted'
        ) {
          return false;
        }
        // JOKER: o hafta normal nöbete yazılmaz (son çare fazları hariç)
        if (!opts?.ignoreJoker && jokerId && t.id === jokerId) return false;
        // ÇİFT NÖBETTEN MUAF: aynı hafta ikinci nöbet kesinlikle yazılmaz
        if ((weekCount[t.id] || 0) >= 1 && t.doubleDutyExempt) return false;
        const effectiveLimit = monFriExempt.has(t.id) ? 3 : t.weeklyLimit;
        if (!opts?.ignoreLimit) {
          if (!opts?.allowPreBorrow && (weekCount[t.id] || 0) >= effectiveLimit) return false;
          if (opts?.allowPreBorrow && (weekCount[t.id] || 0) >= effectiveLimit + 1) return false;
        }
        if (dayTaken[`${t.id}|${slot.dateStr}`]) return false;

        // AYNI HAFTA AYNI ALAN KURALI: Bir öğretmen aynı hafta içinde aynı nöbet alanına
        // İKİNCİ kez yazılamaz (dönerli rotasyonun temel şartı). Yalnızca boş yuva bırakmamak
        // için son çare fazlarında esnetilir ve raporlanır.
        if (!opts?.allowRepeatArea && (weekAreaCount[t.id]?.[slot.area.id] || 0) >= 1) {
          return false;
        }

        // BİRİM (KADEME) İZOLASYONU — KESİN KURAL: Her birim kendi içinde nöbet tutar.
        // İlkokul / Okul Öncesi / Özel Eğitim / İdare arasında öğretmen geçişi YAPILAMAZ;
        // hiçbir faz (limit/boşluk/joker esnetmesi) blok dışına atama yapamaz.
        // Tek istisna: yöneticinin "Ortak Alan" olarak işaretlediği alanlar (bkz. DutyArea.isShared).
        if (!slot.area.isShared && !isMatchingBlock(t, slot)) {
          return false;
        }

        // Kesin Dönerli Rotasyon (A-B-A-B): Bir öğretmen üst üste aynı alanda nöbet tutamaz!
        // Kontrol KRONOLOJİKTİR (atama sırasına göre değil) — aksi hâlde hafta içinde sıra dışı
        // işlenen yuvalar yüzünden yanlış sonuç verir.
        const isSpecial = isPreTeacher(t) || isSpcTeacher(t) || t.role === 'Müdür Yardımcısı';
        if (!isSpecial && !opts?.ignoreAreaRotation) {
          if (!areaRotationOk(t.id, slot.dateStr, slot.area.id)) {
            return false; // Aynı nöbet yerine üst üste atanamaz!
          }
        }

        // Aynı hafta ve haftalar arası ardışık gün ve çakışma kontrolleri
        if (lastDutyDate[t.id]) {
          const lastDate = new Date(lastDutyDate[t.id]);
          const currDate = new Date(slot.dateStr);
          const diffDays = Math.round((currDate.getTime() - lastDate.getTime()) / (1000 * 3600 * 24));
          if (diffDays <= 1) {
            return false; // Ardışık gün (Cuma -> Pazartesi dahil veya üst üste günler) KESİNLİKLE YASAK!
          }
        }

        // Aynı hafta gün kuralları (Pzt+Cuma yasak, en az bir gün boşluk)
        // İkili dönerli modda (2 öğretmen / 5 günlük alan) Pzt+Çar+Cum bölüşümü için Pzt+Cuma serbesttir.
        const monFriOk = monFriExempt.has(t.id);
        if (!opts?.ignoreGap) {
          for (const d of weekDays[t.id] || []) {
            const minD = Math.min(d, slot.dayOfWeek);
            const maxD = Math.max(d, slot.dayOfWeek);
            if (minD === 1 && maxD === 5 && !monFriOk) return false; // Pzt+Cuma yasak
            if (maxD - minD <= 1) return false; // Ardışık gün yasak (en az 1 gün boşluk)
          }
        } else {
          // Son çare: yalnızca Pazartesi+Cuma yasağı korunur
          for (const d of weekDays[t.id] || []) {
            const minD = Math.min(d, slot.dayOfWeek);
            const maxD = Math.max(d, slot.dayOfWeek);
            if (minD === 1 && maxD === 5 && !monFriOk) return false;
          }
        }
        return true;
      };

      const assign = (t: Teacher, slot: Slot) => {
        if (clearedSlotKeys.has(slot.key)) return; // Elle boşaltılan yuva korunur
        const pinned = preservedLockedBySlot.get(slot.key);
        if (pinned?.teacherId && slotTeacher[slot.key] && slotTeacher[slot.key]!.id !== t.id) {
          return; // Tutulmuş / kilitli yuva başka öğretmene yazılamaz
        }
        if (periodCount[t.id] === undefined) periodCount[t.id] = 0;
        if (periodDifficulty[t.id] === undefined) periodDifficulty[t.id] = 0;
        if (!areaCount[t.id]) areaCount[t.id] = {};
        if (!dayHistory[t.id]) dayHistory[t.id] = {};
        // AYNI HAFTA AYNI ALAN KURALI: bu öğretmen bu hafta aynı alana ikinci kez
        // yazılıyorsa işaretle (yalnızca boş yuva bırakmamak için son çare fazlarında olur).
        if ((weekAreaCount[t.id]?.[slot.area.id] || 0) >= 1) repeatAreaSlots.add(slot.key);
        // ÇİFT NÖBET ROTASYONU: bu öğretmenin o haftaki 2. (veya sonraki) nöbeti ise kaydet.
        if ((weekCount[t.id] || 0) >= 1) {
          planDoubleDutiesCount[t.id] = (planDoubleDutiesCount[t.id] || 0) + 1;
          doubleDutyCount[t.id] = (doubleDutyCount[t.id] || 0) + 1;
          doubleDutyLastWeek[t.id] = wk;
          lastDoubleDate[t.id] = slot.dateStr;
        }
        slotTeacher[slot.key] = t;
        weekCount[t.id] = (weekCount[t.id] || 0) + 1;
        periodCount[t.id] = (periodCount[t.id] || 0) + 1;
        periodDifficulty[t.id] = (periodDifficulty[t.id] || 0) + (slot.area.difficultyWeight || 1);
        if (!weekAreaCount[t.id]) weekAreaCount[t.id] = {};
        weekAreaCount[t.id][slot.area.id] = (weekAreaCount[t.id][slot.area.id] || 0) + 1;
        areaCount[t.id][slot.area.id] = (areaCount[t.id][slot.area.id] || 0) + 1;
        dayHistory[t.id][slot.dayOfWeek] = (dayHistory[t.id][slot.dayOfWeek] || 0) + 1;
        if (!weekDays[t.id]) weekDays[t.id] = [];
        weekDays[t.id].push(slot.dayOfWeek);
        dayTaken[`${t.id}|${slot.dateStr}`] = true;
        lastDutyDate[t.id] = slot.dateStr;
        const areaType = slot.area.areaType || (slot.area.name.toLowerCase().includes('bahçe') ? 'bahce' : 'kat');
        lastAssignedAreaId[t.id] = slot.area.id;
        lastAssignedAreaType[t.id] = areaType;
        logDuty(t, slot.dateStr, slot.area.id);
      };

      const slotScoreFor = (t: Teacher, slot: Slot) => {
        const timesArea = areaCount[t.id]?.[slot.area.id] || 0;
        const timesDay = dayHistory[t.id]?.[slot.dayOfWeek] || 0;
        // Zorluga göre adalet: zorluk yükü düşük olan öğretmen zor alana öncelik verilir
        const avgDifficulty = validTeachers.length
          ? Object.values(periodDifficulty).reduce((a, b) => a + b, 0) / validTeachers.length
          : 0;
        const difficultyBias =
          (periodDifficulty[t.id] || 0) < avgDifficulty ? (slot.area.difficultyWeight || 1) * 8 : 0;
        return difficultyBias - timesArea * 120 - timesDay * 60;
      };

      const dayDistanceTo = (t: Teacher, slot: Slot) => {
        const days = weekDays[t.id] || [];
        if (days.length === 0) return 99;
        return Math.min(...days.map((d) => Math.abs(d - slot.dayOfWeek)));
      };

      // FAZ 0L — TUTULMUŞ HAFTA / KİLİTLİ GÖREVLER: bu haftanın pinli yuvaları önce yazılır.
      // Böylece periodCount, weekCount, alan günlüğü ve çift nöbet sırası gerçek geçmişi bilir.
      weekSlots.forEach((slot) => {
        if (slotTeacher[slot.key] || clearedSlotKeys.has(slot.key)) return;
        const la = preservedLockedBySlot.get(slot.key);
        if (!la?.teacherId) return;
        const t = resolveLockedTeacher(la);
        if (!t || !t.active) return;
        if (t.leaves?.some((l) => slot.dateStr >= l.startDate && slot.dateStr <= l.endDate)) return;
        if (t.availability?.[slot.dayOfWeek] === 'unavailable') return;
        assign(t, slot);
        fixedAreaSlots.add(slot.key);
      });

      // FAZ 0A — İDARE ALANI: yalnızca müdür yardımcıları atanır (normal nöbet alanı değildir)
      weekSlots.forEach((slot) => {
        if (blockOf(slot.area) !== 'İdare' || slotTeacher[slot.key]) return;
        const pick = vpTeachers.find(
          (t) =>
            !dayTaken[`${t.id}|${slot.dateStr}`] &&
            !t.leaves?.some((l) => slot.dateStr >= l.startDate && slot.dateStr <= l.endDate)
        );
        if (!pick) return;
        assign(pick, slot);
        fixedAreaSlots.add(slot.key);
      });

      // FAZ 0 — SABİT NÖBET YERİ: alana kalıcı atanmış öğretmen doğrudan yazılır
      weekSlots.forEach((slot) => {
        const fixedId = slot.area.fixedTeacherId;
        if (!fixedId || slotTeacher[slot.key]) return;
        const t = validTeachers.find((x) => x.id === fixedId);
        if (!t) return;
        if (dayTaken[`${t.id}|${slot.dateStr}`]) return;
        if (t.leaves?.some((l) => slot.dateStr >= l.startDate && slot.dateStr <= l.endDate)) return;
        assign(t, slot);
        fixedAreaSlots.add(slot.key);
      });


      const availableDayCount = (t: Teacher): number =>
        [1, 2, 3, 4, 5].filter((d) => dayAvailabilityOf(t, d) === 'available').length;

      const canTakeDouble = (t: Teacher): boolean => {
        if (t.doubleDutyExempt) return false;
        // Kısıtlı gün yalnızca 2. nöbettir: iki kısıtlı günden çift nöbet üretilemez.
        return canTakeDoubleByAvailability(t, monFriExempt.has(t.id));
      };

      // FAZ 0D — ÇİFT NÖBET ÖNCELİKLİ ÇİFTLİ YERLEŞTİRME (FIFO KUYRUĞU)
      // -------------------------------------------------------------
      // Haftalık yuva sayısı kadroyu aşıyorsa (ör. 10 yuva / 7 veya 8 öğretmen),
      // çift nöbet alacak öğretmenler kuyruk sırasına (FIFO: en eski çift nöbet tutan) göre
      // belirlenir. Bu öğretmenlerin 2 nöbeti, gün çakışması veya ardışık gün kilitlenmesini
      // önlemek için uyumlu gün ÇİFTLERİ (Mon+Wed, Tue+Thu vb.) halinde öncelikli yerleştirilir.
      const blocksWithExcess = Array.from(new Set(validTeachers.map((t) => blockKeyOfTeacher(t))));
      blocksWithExcess.forEach((blk) => {
        if (blk === 'İdare') return;
        const blkTeachers = validTeachers.filter((t) => blockKeyOfTeacher(t) === blk);
        const blkSlots = weekSlots.filter((s) => !slotTeacher[s.key] && blockKeyOfArea(s.area) === blk);
        const unassignedTeachers = blkTeachers.filter((t) => (weekCount[t.id] || 0) === 0);
        const neededDoubles = blkSlots.length - unassignedTeachers.length;
        if (neededDoubles <= 0) return;

        // Çift nöbet adaylarını FIFO ve kural sırasına göre diz
        const candidates = blkTeachers
          .filter((t) => canTakeDouble(t) && !isDoubledPrevWeek(t) && (weekCount[t.id] || 0) === 0)
          .sort((a, b) => doubleDutyCompare(a, b));

        // DÜRÜST BİLDİRİM — iki ayrı durum:
        //  a) Kadro matematiksel olarak yetmiyor (ör. 2 öğretmen / 5 günlük alan) → çift nöbet her hafta zorunlu.
        //  b) Kadro yetiyor ama üst üste çift nöbet yasağı bu haftayı bloke ediyor.
        // Sistem hiçbir durumda boş yuva bırakmaz ve olanı kullanıcıdan GİZLEMEZ.
        const capacityEligible = blkTeachers.filter(
          (t) => canTakeDouble(t) && (weekCount[t.id] || 0) === 0
        ).length;
        if (neededDoubles > capacityEligible) {
          const msg =
            `${blk} birimi: haftada ${neededDoubles} çift nöbet gerekiyor ama çift nöbet tutabilecek öğretmen ` +
            `sayısı ${capacityEligible}. Kadro yetersiz olduğu için bu birimde çift nöbet her haftaya düşüyor (döngü işleyemez).`;
          if (!forcedDoubleBlocks.includes(msg)) forcedDoubleBlocks.push(msg);
        } else if (neededDoubles > candidates.length) {
          const msg =
            `${blk} birimi: bu hafta ${neededDoubles} çift nöbet gerekiyor; üst üste iki hafta çift nöbet ` +
            `yasağı yüzünden ${candidates.length} adayla kalındı, kalanlar kuyruğun başındaki öğretmenlere verildi.`;
          if (!forcedDoubleBlocks.includes(msg)) forcedDoubleBlocks.push(msg);
        }
        // DÖNGÜ KİLİDİ (KURAL 2): kuyruk sırasıyla ilerle. Bir aday için uygun gün çifti
        // kurulamazsa ATLAMA YAPMA, sıradaki adaya geç. Böylece çift nöbet tutabilecek
        // herkes bir tur tamamlamadan daha önce çift nöbet almış öğretmene ikinci tur verilmez.
        let placedDoubles = 0;
        for (const t of candidates) {
          if (placedDoubles >= neededDoubles) break;
          if ((weekCount[t.id] || 0) > 0) continue;
          const openForBlock = weekSlots.filter((s) => !slotTeacher[s.key] && blockKeyOfArea(s.area) === blk);
          // Tek müsait günü olan diğer öğretmenlerin (henüz yerleşmemiş) gün talebini koru
          const scarceDemand: Record<number, number> = {};
          blkTeachers.forEach((other) => {
            if (other.id === t.id || (weekCount[other.id] || 0) > 0) return;
            const availDays = [1, 2, 3, 4, 5].filter((d) => dayAvailabilityOf(other, d) === 'available');
            if (availDays.length === 1) {
              scarceDemand[availDays[0]] = (scarceDemand[availDays[0]] || 0) + 1;
            }
          });
          const openCountByDay: Record<number, number> = {};
          openForBlock.forEach((s) => {
            openCountByDay[s.dayOfWeek] = (openCountByDay[s.dayOfWeek] || 0) + 1;
          });
          let bestPair: [Slot, Slot] | null = null;
          let bestScore = -Infinity;

          for (let i = 0; i < openForBlock.length; i++) {
            const s1 = openForBlock[i];
            // Çiftli yerleşimde hangi günün "ilk" hangisinin "ikinci" nöbet olacağı
            // burada belirsizdir: her iki yuva da kısıtlı güne açık tutulur, kural
            // aşağıdaki "iki kısıtlı gün yasak" kontrolü ile korunur.
            if (!canAssign(t, s1, { ignoreAreaRotation: true, asSecondDuty: true })) continue;

            for (let j = i + 1; j < openForBlock.length; j++) {
              const s2 = openForBlock[j];
              if (!canAssign(t, s2, { ignoreAreaRotation: true, asSecondDuty: true })) continue;
              // Aynı gün olamaz
              if (s1.dateStr === s2.dateStr) continue;
              // Ardışık gün olamaz
              if (Math.abs(s1.dayOfWeek - s2.dayOfWeek) < 2) continue;
              // Pzt + Cuma yasak
              if (Math.min(s1.dayOfWeek, s2.dayOfWeek) === 1 && Math.max(s1.dayOfWeek, s2.dayOfWeek) === 5 && !monFriExempt.has(t.id)) continue;
              // Aynı alana iki nöbet olamaz (çok alanlı birimlerde)
              if (s1.area.id === s2.area.id) continue;
              // KISITLI GÜN KURALI: çift nöbetin EN AZ BİR nöbeti tam müsaid günde olmalı
              if (
                dayAvailabilityOf(t, s1.dayOfWeek) === 'restricted' &&
                dayAvailabilityOf(t, s2.dayOfWeek) === 'restricted'
              ) {
                continue;
              }

              const minD = Math.min(s1.dayOfWeek, s2.dayOfWeek);
              const maxD = Math.max(s1.dayOfWeek, s2.dayOfWeek);
              let pairScore = 1000 - (minD === 5 || maxD === 5 ? 300 : 0);
              if (maxD - minD === 2 || maxD - minD === 3) pairScore += 200;
              // Kısıtlı güne temas eden çift cezalandırılır → tam müsaid çift tercih edilir
              if (
                dayAvailabilityOf(t, s1.dayOfWeek) === 'restricted' ||
                dayAvailabilityOf(t, s2.dayOfWeek) === 'restricted'
              ) {
                pairScore -= 400;
              }
              // Esnek öğretmen (birden fazla müsait günü olan), tek müsait günü bu gün olan
              // başka bir öğretmenin yuvasını tüketmesin
              if (availableDayCount(t) > 1) {
                if ((scarceDemand[s1.dayOfWeek] || 0) >= (openCountByDay[s1.dayOfWeek] || 0)) {
                  pairScore -= 5000;
                }
                if ((scarceDemand[s2.dayOfWeek] || 0) >= (openCountByDay[s2.dayOfWeek] || 0)) {
                  pairScore -= 5000;
                }
              }

              // Rotasyon skoru: s1 geçmiş alandan dönerse + s2 s1'den dönerse
              const lastA = lastAssignedAreaId[t.id];
              if (lastA && s1.area.id !== lastA) pairScore += 500;
              if (s2.area.id !== s1.area.id) pairScore += 500;

              pairScore += slotScoreFor(t, s1) + slotScoreFor(t, s2);

              if (pairScore > bestScore) {
                bestScore = pairScore;
                bestPair = [s1, s2];
              }
            }
          }

          if (bestPair) {
            assign(t, bestPair[0]);
            assign(t, bestPair[1]);
            placedDoubles++;
            if (1 >= (monFriExempt.has(t.id) ? 3 : t.weeklyLimit)) {
              forcedSlots.add(bestPair[1].key);
            }
          }
        }
      });

      // FAZ 1 — KAPSAMA: bu hafta nöbeti olmayan her uygun öğretmene bir yuva ver (skorla seçilir)
      // Darboğaz öğretmenler (en az tam müsait günü olanlar) önce yerleştirilir ki tek müsait
      // günleri esnek öğretmenler tarafından doldurulmasın.
      const coverageOrder = [...validTeachers].sort(
        (a, b) =>
          availableDayCount(a) - availableDayCount(b) ||
          ((a.totalPastDuties || 0) + (periodCount[a.id] || 0)) -
          ((b.totalPastDuties || 0) + (periodCount[b.id] || 0)) ||
          (doubleDutyCount[a.id] || 0) - (doubleDutyCount[b.id] || 0) ||
          (periodDifficulty[a.id] || 0) - (periodDifficulty[b.id] || 0) ||
          (varSeed ? variationTieBreaker(a, b) : a.name.localeCompare(b.name, 'tr'))
      );

      coverageOrder.forEach((t) => {
        if ((weekCount[t.id] || 0) > 0) return;
        let candidates = weekSlots.filter((s) => !slotTeacher[s.key] && canAssign(t, s));
        if (candidates.length === 0 && availableDayCount(t) <= 1) {
          candidates = weekSlots.filter((s) => !slotTeacher[s.key] && canAssign(t, s, { ignoreAreaRotation: true }));
        }
        if (candidates.length === 0) return;
        candidates.sort(
          (x, y) =>
            slotScoreFor(t, y) - slotScoreFor(t, x) ||
            (y.area.difficultyWeight || 1) - (x.area.difficultyWeight || 1)
        );
        assign(t, candidates[0]);
      });

      const weekIdx = weekKeys.indexOf(wk) + 1;

      const getDayPairScore = (t: Teacher, slot: Slot) => {
        const days = weekDays[t.id] || [];
        if (days.length === 0) return 0;
        const firstDay = days[0];
        const minD = Math.min(firstDay, slot.dayOfWeek);
        const maxD = Math.max(firstDay, slot.dayOfWeek);

        // HARD RULES:
        if (minD === 1 && maxD === 5) return -10000; // Pzt+Cuma yasak
        if (maxD - minD <= 1) return -10000; // Ardışık gün yasak (en az 1 gün boşluk)

        let score = 500;

        // Cuma Çift Nöbeti Koşullu Cezalandırma:
        // Cuma nöbeti yasak değil; ancak alternatif bittiğinde tercih edilir.
        if (minD === 5 || maxD === 5) {
          score -= 800;
        }

        // Geçmiş Gün Frekansına Göre Dinamik Öncelik:
        const freqMin = (dayHistory[t.id]?.[minD] || 0);
        const freqMax = (dayHistory[t.id]?.[maxD] || 0);
        score -= (freqMin + freqMax) * 80;

        const gap = maxD - minD;
        if (gap === 2 || gap === 3) score += 150;

        return score;
      };

      // FAZ 2 — KALAN YUVALAR: dönem kotası eşit dağıtılır (limit dahilinde)
      const openSlots = weekSlots
        .filter((s) => !slotTeacher[s.key])
        .sort((a, b) => {
          const diff = (b.area.difficultyWeight || 1) - (a.area.difficultyWeight || 1);
          if (diff !== 0 || !varSeed) return diff;
          const hA = (a.key.split('').reduce((s, c) => s + c.charCodeAt(0), 0) * (varSeed + 7)) % 991;
          const hB = (b.key.split('').reduce((s, c) => s + c.charCodeAt(0), 0) * (varSeed + 7)) % 991;
          return hA - hB;
        });

      openSlots.forEach((slot) => {
        let candidates = validTeachers.filter((t) => canAssign(t, slot, { allowPreBorrow: true }));
        if (candidates.length === 0) return;
        candidates.sort(
          (a, b) => {
            const consecA = (weekCount[a.id] || 0) >= 1 && isDoubledPrevWeek(a) ? 1 : 0;
            const consecB = (weekCount[b.id] || 0) >= 1 && isDoubledPrevWeek(b) ? 1 : 0;
            if (consecA !== consecB) return consecA - consecB;
            const rankDiff = doubleDutyCompare(a, b);
            if (rankDiff !== 0) return rankDiff;

            const remDiff = remainingQuota(b) - remainingQuota(a);
            if (remDiff !== 0) return remDiff;

            return (
              getDayPairScore(b, slot) - getDayPairScore(a, slot) ||
              slotScoreFor(b, slot) - slotScoreFor(a, slot) ||
              (varSeed ? variationTieBreaker(a, b) : 0)
            );
          }
        );
        const chosen = candidates[0];
        if ((weekCount[chosen.id] || 0) >= chosen.weeklyLimit) {
          forcedSlots.add(slot.key);
        }
        assign(chosen, slot);
      });

      // FAZ 2B — KENDİ BİRİMİ İÇİNDE DESTEK: kotası dolmamış öğretmenler aynı birimdeki
      // (blok içi) taşan yuvaları devralır. Blok dışına çıkılamaz (birim izolasyonu).
      weekSlots
        .filter((s) => !slotTeacher[s.key])
        .forEach((slot) => {
          let candidates = validTeachers.filter((t) => canAssign(t, slot, { allowPreBorrow: true }));
          if (candidates.length === 0) return;
          candidates.sort(
            (a, b) => {
              const rankDiff = doubleDutyCompare(a, b);
              if (rankDiff !== 0) return rankDiff;
              return (
                remainingQuota(b) - remainingQuota(a) ||
                dayDistanceTo(b, slot) - dayDistanceTo(a, slot) ||
                variationTieBreaker(a, b)
              );
            }
          );
          const chosen = candidates[0];
          if ((weekCount[chosen.id] || 0) >= chosen.weeklyLimit) {
            forcedSlots.add(slot.key);
          }
          assign(chosen, slot);
        });

      // FAZ 3 — BOŞ YUVA BIRAKMA: birim içinde haftalık limit esnetilir (BİRİM İZOLASYONU KORUNUR)
      weekSlots
        .filter((s) => !slotTeacher[s.key])
        .forEach((slot) => {
          const candidates = validTeachers.filter((t) =>
            canAssign(t, slot, { ignoreLimit: true, ignoreJoker: true })
          );
          if (candidates.length === 0) return;
          candidates.sort(
            (a, b) => {
              const rankDiff = doubleDutyCompare(a, b);
              if (rankDiff !== 0) return rankDiff;
              return (
                getDayPairScore(b, slot) - getDayPairScore(a, slot) ||
                remainingQuota(b) - remainingQuota(a) ||
                dayDistanceTo(b, slot) - dayDistanceTo(a, slot) ||
                variationTieBreaker(a, b)
              );
            }
          );
          assign(candidates[0], slot);
          forcedSlots.add(slot.key);
        });

      // FAZ 4 — SON ÇARE (BOŞ YUVA KESİNLİKLE BIRAKILMAZ):
      // Gün aralığı ve aynı-alan tekrarı tercihi esnetilir; birim izolasyonu ve Pzt+Cuma yasağı korunur.
      // KISITLI GÜN kuralı önce korunur; hiç aday kalmazsa son çare olarak esnetilir ve RAPORLANIR.
      weekSlots
        .filter((s) => !slotTeacher[s.key])
        .forEach((slot) => {
          const strict = { ignoreLimit: true, ignoreJoker: true, ignoreGap: true, allowRepeatArea: true };
          let candidates = validTeachers.filter((t) => canAssign(t, slot, strict));
          let lastResort = false;
          if (candidates.length === 0) {
            candidates = validTeachers.filter((t) => canAssign(t, slot, { ...strict, allowRestrictedFirst: true }));
            if (candidates.length === 0) return;
            lastResort = true;
          }
          candidates.sort(
            (a, b) => {
              const rankDiff = doubleDutyCompare(a, b);
              if (rankDiff !== 0) return rankDiff;
              return (
                remainingQuota(b) - remainingQuota(a) ||
                dayDistanceTo(b, slot) - dayDistanceTo(a, slot) ||
                variationTieBreaker(a, b)
              );
            }
          );
          const chosen = candidates[0];
          if (lastResort && (weekCount[chosen.id] || 0) === 0 && dayAvailabilityOf(chosen, slot.dayOfWeek) === 'restricted') {
            restrictedResortSlots.add(slot.key);
          }
          assign(chosen, slot);
          forcedSlots.add(slot.key);
        });

      // FAZ 5 — SON TAMAMLAMA: birim içinde limit, dinlenme ve aynı-alan tercihi esnetilir.
      // Birim izolasyonu KORUNUR; hiçbir yuva boş bırakılmaz.
      weekSlots
        .filter((s) => !slotTeacher[s.key])
        .forEach((slot) => {
          const strict = { ignoreLimit: true, ignoreJoker: true, ignoreGap: true, allowRepeatArea: true };
          let candidates = validTeachers.filter((t) => canAssign(t, slot, strict));
          let lastResort = false;
          if (candidates.length === 0) {
            candidates = validTeachers.filter((t) => canAssign(t, slot, { ...strict, allowRestrictedFirst: true }));
            if (candidates.length === 0) return;
            lastResort = true;
          }
          candidates.sort(
            (a, b) =>
              doubleDutyCompare(a, b) ||
              remainingQuota(b) - remainingQuota(a) ||
              dayDistanceTo(b, slot) - dayDistanceTo(a, slot)
          );
          const chosen = candidates[0];
          if (lastResort && (weekCount[chosen.id] || 0) === 0 && dayAvailabilityOf(chosen, slot.dayOfWeek) === 'restricted') {
            restrictedResortSlots.add(slot.key);
          }
          assign(chosen, slot);
          forcedSlots.add(slot.key);
        });
    });

    // --- Atamaları oluştur (yuva sırası korunur; boş yuvalar işaretlenir) ---
    const assignments: DutyAssignment[] = slots.map((slot) => {
      const t = slotTeacher[slot.key];
      if (t) {
        return {
          id: generateId(),
          slotId: slot.key,
          date: slot.dateStr,
          dayOfWeek: slot.dayOfWeek,
          dayName: getDayNameTR(slot.dateStr),
          areaId: slot.area.id,
          areaName: slot.area.name,
          areaBlock: slot.area.block,
          areaDifficulty: slot.area.difficultyWeight || 1,
          teacherId: t.id,
          teacherName: t.name,
          teacherRole: t.role,
          isLocked: fixedAreaSlots.has(slot.key) || preservedLockedBySlot.has(slot.key),
          explanation: preservedLockedBySlot.has(slot.key)
            ? 'Kilitli görev korundu: bu nöbet tutulduğu için yeniden planlamada değiştirilmedi.'
            : repeatAreaSlots.has(slot.key)
            ? `${slot.area.name} nöbeti; bu birimde haftalık yuva sayısı kadroyu aştığı için aynı alana ikinci kez yazıldı (zorunlu tekrar — boş yuva bırakılmadı).`
            : restrictedResortSlots.has(slot.key)
            ? `${slot.area.name} nöbeti; öğretmenin bu haftaki tek nöbeti kısıtlı görünen güne düştü. Boş yuva kalmaması için son çare olarak yazıldı (kadro/uygunluk yetersizliği).`
            : fixedAreaSlots.has(slot.key)
            ? `${slot.area.name} nöbeti; bu alana kalıcı (sabit) olarak atanmış öğretmen olduğu için yazıldı.`
            : forcedSlots.has(slot.key)
            ? `${slot.area.name} nöbeti; kadro/limit dengesi için zorunlu ek görev olarak atandı.`
            : borrowedSlots.has(slot.key)
            ? `${slot.area.name} nöbeti; kapasite dengelemesi (adalet) için farklı bloktan destek olarak atandı.`
            : `${slot.area.name} nöbeti; haftalık kapsama ve dönerli rotasyon dengesiyle atandı.`,
          conflictLevel: repeatAreaSlots.has(slot.key) || rotationBrokenSlots.has(slot.key) || restrictedResortSlots.has(slot.key) ? 'warning' : 'none',
          conflictReason: repeatAreaSlots.has(slot.key)
            ? 'Aynı hafta aynı alana ikinci nöbet: bu birimde kadro, haftalık yuva sayısını karşılamıyor.'
            : restrictedResortSlots.has(slot.key)
            ? 'Kısıtlı gün istisnası: bu öğretmenin bu haftaki tek nöbeti kısıtlı görünen güne düştü (boş yuva bırakmamak için son çare).'
            : rotationBrokenSlots.has(slot.key)
            ? 'Dönerli rotasyon korunamadı: bu öğretmenin uygun günleri kısıtlı olduğu için aynı alana üst üste yazıldı.'
            : undefined,
        };
      }
      if (clearedSlotKeys.has(slot.key)) {
        return {
          id: generateId(),
          slotId: slot.key,
          date: slot.dateStr,
          dayOfWeek: slot.dayOfWeek,
          dayName: getDayNameTR(slot.dateStr),
          areaId: slot.area.id,
          areaName: slot.area.name,
          areaBlock: slot.area.block,
          areaDifficulty: slot.area.difficultyWeight || 1,
          teacherId: null,
          teacherName: '',
          teacherRole: 'Öğretmen',
          isLocked: true,
          manuallyCleared: true,
          explanation: 'Hücreyi Temizle: Bu nöbet yönetici tarafından elle boşaltıldı ve kilitlendi.',
          conflictLevel: 'none',
        };
      }
      return {
        id: generateId(),
        slotId: slot.key,
        date: slot.dateStr,
        dayOfWeek: slot.dayOfWeek,
        dayName: getDayNameTR(slot.dateStr),
        areaId: slot.area.id,
        areaName: slot.area.name,
        areaBlock: slot.area.block,
        areaDifficulty: slot.area.difficultyWeight || 1,
        teacherId: null,
        teacherName: 'Atanmadı (Boş Görev)',
        teacherRole: 'Öğretmen',
        isLocked: false,
        explanation: 'Çözülemeyen Görev – Yetersiz Uygunluk',
        conflictLevel: 'warning',
        conflictReason: 'Çözülemeyen Görev – Yetersiz Uygunluk: Zorunlu kısıtlar (blok, muafiyet, ardışık gün) ihlal edilmeden bu yuvaya uygun öğretmen bulunamadı.',
      };
    });

    /** KISITLI GÜN KURALI (dengeleme/takas yolları): öğretmenin aynı haftada (devredilen
     *  görev hariç) başka nöbeti yoksa bu görev bir İLK nöbettir ve kısıtlı güne geçmez. */
    const hasOtherDutySameWeek = (
      teacherId: string,
      dateStr: string,
      list: DutyAssignment[],
      excludeId?: string
    ): boolean => {
      const key = (d: string) => {
        const dt = new Date(d + 'T00:00:00');
        return `${dt.getFullYear()}-${getWeekNumber(dt)}`;
      };
      const wk = key(dateStr);
      return list.some((x) => x.teacherId === teacherId && x.id !== excludeId && key(x.date) === wk);
    };

    // --- HAFTA İÇİ KOTA DENGELEME (ADALET 1. KURAL) ---
    // Blok yapısı yüzünden bir blokta yığılan fazla nöbetler, yükü az olan öğretmenlere devredilir.
    // Böylece bir öğretmene 7-8 nöbet yıkılmaz; dönem yükü eşitlenir.
    const canTakeForWeek = (
      t: Teacher,
      a: DutyAssignment,
      list: DutyAssignment[],
      counts: Record<string, number>
    ): boolean => {
      if (isExemptOnDay(t, a.dayOfWeek).exempt) return false;
      if (t.leaves?.some((l) => a.date >= l.startDate && a.date <= l.endDate)) return false;
      if (t.availability?.[a.dayOfWeek] === 'unavailable') return false;
      // KISITLI GÜN: tek nöbet kısıtlı güne devredilemez
      if (dayAvailabilityOf(t, a.dayOfWeek) === 'restricted' && (counts[t.id] || 0) === 0) return false;
      // JOKER: o hafta dinlenen öğretmene dengeleme sırasında da görev devredilmez
      if (jokerByWeek[`${new Date(a.date + 'T00:00:00').getFullYear()}-${getWeekNumber(new Date(a.date + 'T00:00:00'))}`] === t.id) {
        return false;
      }
      // ÇİFT NÖBETTEN MUAF: dengeleme sırasında da ikinci nöbet verilmez
      if ((counts[t.id] || 0) >= 1 && t.doubleDutyExempt) return false;
      
      const aBlock = (areas.find((x) => x.id === a.areaId)?.block || 'İlkokul') as string;
      const isMatchingBlock = (teacher: Teacher, b: string): boolean => {
        if (b === 'İdare') return teacher.role === 'Müdür Yardımcısı';
        if (teacher.role === 'Müdür Yardımcısı') return false;
        if (b === 'Özel Eğitim') return isSpcTeacher(teacher);
        if (isSpcTeacher(teacher)) return false;
        if (b === 'Okul Öncesi' || b === 'Anaokulu') return isPreTeacher(teacher);
        if (isPreTeacher(teacher)) return false;
        return true;
      };

      const aArea = areas.find((x) => x.id === a.areaId);
      const sharedA = !!aArea?.isShared;
      // BİRİM İZOLASYONU: dengeleme sırasında da öğretmen yalnızca kendi birimine devredilir.
      // Ortak alanlar yönetici tarafından işaretlendiği için istisnadır.
      if (!sharedA) {
        if (aBlock === 'İdare') return false;
        if (!isMatchingBlock(t, aBlock)) return false;
      }
      // Dengeleme sırasında kimse haftada 2'yi geçmez
      if ((counts[t.id] || 0) >= Math.max(2, Math.min(2, t.weeklyLimit))) return false;
      if (list.some((x) => x.teacherId === t.id && x.date === a.date)) return false;
      const days = list.filter((x) => x.teacherId === t.id).map((x) => x.dayOfWeek);
      const monFriOk = monFriExempt.has(t.id);
      for (const d of days) {
        const mn = Math.min(d, a.dayOfWeek);
        const mx = Math.max(d, a.dayOfWeek);
        if (mn === 1 && mx === 5 && !monFriOk) return false;
        if (mx - mn < requiredGap) return false;
      }
      return true;
    };

    const weekKeyOnly = (d: string) => {
      const dt = new Date(d + 'T00:00:00');
      return `${dt.getFullYear()}-${getWeekNumber(dt)}`;
    };
    Array.from(new Set(assignments.map((a) => weekKeyOnly(a.date)))).forEach((wk) => {
      const list = assignments.filter((a) => weekKeyOnly(a.date) === wk && a.teacherId);
      for (let iter = 0; iter < 80; iter++) {
        const counts: Record<string, number> = {};
        list.forEach((a) => {
          if (a.teacherId) counts[a.teacherId] = (counts[a.teacherId] || 0) + 1;
        });

        const loaded = validTeachers
          .filter((t) => (counts[t.id] || 0) >= 2)
          .sort((a, b) => (counts[b.id] || 0) - (counts[a.id] || 0));
        if (loaded.length === 0) break;

        const hi = loaded[0];
        const lowPool = validTeachers
          .filter((t) => t.id !== hi.id)
          .sort((a, b) => (counts[a.id] || 0) - (counts[b.id] || 0));
        const lo = lowPool[0];
        if (!lo) break;
        if ((counts[hi.id] || 0) - (counts[lo.id] || 0) < 2) break;

        const donorHasAvailableLeft = (donorId: string, removedId: string): boolean => {
          const remaining = list.filter((x) => x.teacherId === donorId && x.id !== removedId);
          if (remaining.length === 0) return true;
          return remaining.some((x) => dayAvailabilityOf(hi, x.dayOfWeek) === 'available');
        };
        const movable = list
          .filter(
            (a) =>
              a.teacherId === hi.id &&
              !a.isLocked &&
              donorHasAvailableLeft(hi.id, a.id) &&
              canTakeForWeek(lo, a, list, counts)
          )
          .sort((x, y) => (y.areaDifficulty || 1) - (x.areaDifficulty || 1));
        const target = movable[0];
        if (!target) break;

        target.teacherId = lo.id;
        target.teacherName = lo.name;
        target.teacherRole = lo.role;
        target.conflictLevel = 'none';
        target.conflictReason = undefined;
        target.explanation = `Adalet dengelemesi: haftalık nöbet yükü eşitlendiği için ${lo.name} görevlendirildi.`;
      }
    });

    // --- DÖNERLİ ROTASYON YARDIMCISI ---
    // Bir öğretmenin nöbet dizisinde yeni bir nöbet, hem ÖNCEKİ hem SONRAKİ komşusuyla
    // karşılaştırılır. Yalnızca "önceki" kontrol edilirse hafta içinde sıra dışı atamalar
    // (ör. önce Cuma, sonra Çarşamba) yüzünden üst üste aynı alan kaçakları oluşur.
    const rotationPossibleFor = (t: Teacher): boolean => {
      if (isPreTeacher(t) || isSpcTeacher(t) || t.role === 'Müdür Yardımcısı') return false;
      const blockAreas = activeAreas.filter(
        (x) => (x.block || 'İlkokul') === 'İlkokul' && (!x.activeDays || x.activeDays.length > 0)
      );
      return blockAreas.length >= 2; // dönecek ikinci bir alan yoksa rotasyon istenemez
    };
    /** `date` tarihine komşu (önceki/sonraki) nöbet alanları. */
    const neighborAreas = (
      teacherId: string,
      date: string,
      excludeIds: Set<string>
    ): { prev?: string; next?: string } => {
      let prev: string | undefined;
      let prevDate = '';
      let next: string | undefined;
      let nextDate = '';
      assignments.forEach((x) => {
        if (x.teacherId !== teacherId || excludeIds.has(x.id) || x.date === date) return;
        if (x.date < date) {
          if (x.date > prevDate) {
            prevDate = x.date;
            prev = x.areaId;
          }
        } else if (x.date > date) {
          if (nextDate === '' || x.date < nextDate) {
            nextDate = x.date;
            next = x.areaId;
          }
        }
      });
      return { prev, next };
    };
    /** Öğretmen bu alana "üst üste" yazılmış olur mu? (dönerli rotasyon ihlali) */
    const breaksRotation = (
      t: Teacher,
      areaId: string,
      date: string,
      excludeIds: Set<string>
    ): boolean => {
      if (!rotationPossibleFor(t)) return false; // tek alanlı birimlerde rotasyon mümkün değil
      const { prev, next } = neighborAreas(t.id, date, excludeIds);
      if (!prev && !next) return lastAssignedAreaId[t.id] === areaId;
      if (prev === areaId) return true;
      if (next === areaId) return true;
      return false;
    };

    // --- SON GÜVENLİK SÜPÜRMESİ: HİÇBİR YUVA BOŞ KALMAZ ---
    // Fazlar sonrası boş kalan yuvalar (nadiren kadro/izin kombinasyonu) en az yüklü uygun
    // öğretmene zorunlu destek görevi olarak verilir.
    assignments.forEach((a) => {
      if (a.teacherId) return;
      if (a.manuallyCleared) return; // Elle boşaltılan yuva kasıtlı olarak boş kalır
      const area = areas.find((x) => x.id === a.areaId);
      const aBlock = (area?.block || 'İlkokul') as string;
      const isMatchingBlock = (teacher: Teacher, b: string): boolean => {
        if (b === 'İdare') return teacher.role === 'Müdür Yardımcısı';
        if (teacher.role === 'Müdür Yardımcısı') return false;
        if (b === 'Özel Eğitim') return isSpcTeacher(teacher);
        if (isSpcTeacher(teacher)) return false;
        if (b === 'Okul Öncesi' || b === 'Anaokulu') return isPreTeacher(teacher);
        if (isPreTeacher(teacher)) return false;
        return true;
      };
      const pool = aBlock === 'İdare' ? vpTeachers : validTeachers;
      // Aday sırası: önce tüm dinlenme/gün kurallarını sağlayanlar, sonra yalnızca
      // Pazartesi+Cuma yasağını sağlayanlar. Pazartesi+Cuma yasağı HİÇBİR durumda esnetilmez.
      const baseCands = pool.filter((t) => {
        if (isExemptOnDay(t, a.dayOfWeek).exempt) return false;
        if (t.leaves?.some((l) => a.date >= l.startDate && a.date <= l.endDate)) return false;
        if (t.availability?.[a.dayOfWeek] === 'unavailable') return false;
        if (dayAvailabilityOf(t, a.dayOfWeek) === 'restricted' && !hasOtherDutySameWeek(t.id, a.date, assignments, a.id)) return false;
        if (!area?.isShared && !isMatchingBlock(t, aBlock)) return false;
        if (assignments.some((x) => x.teacherId === t.id && x.date === a.date)) return false;
        // DÖNERLİ ROTASYON: üst üste aynı alana yazılmaz (bu geçişte elenir, son çare 2. geçişte esner)
        if (breaksRotation(t, a.areaId, a.date, new Set([a.id]))) return false;
        // Pazartesi + Cuma birlikte verilemez (kesin yasak)
        const hasMonFriConflict = !monFriExempt.has(t.id) && assignments.some((x) => {
          if (x.teacherId !== t.id || x.date === a.date) return false;
          const dt = new Date(x.date + 'T00:00:00');
          const sameWeek = `${dt.getFullYear()}-${getWeekNumber(dt)}` === `${new Date(a.date + 'T00:00:00').getFullYear()}-${getWeekNumber(new Date(a.date + 'T00:00:00'))}`;
          if (!sameWeek) return false;
          return Math.min(x.dayOfWeek, a.dayOfWeek) === 1 && Math.max(x.dayOfWeek, a.dayOfWeek) === 5;
        });
        return !hasMonFriConflict;
      });
      // Dinlenme aralığını sağlayan adaylar öncelikli
      const respectsRest = (t: Teacher) =>
        !assignments.some((x) => {
          if (x.teacherId !== t.id) return false;
          const diff = Math.abs(
            Math.round(
              (new Date(a.date + 'T00:00:00').getTime() -
                new Date(x.date + 'T00:00:00').getTime()) /
                86400000
            )
          );
          return diff < requiredGap;
        });
      const ordered = [
        ...baseCands.filter(respectsRest),
        ...baseCands.filter((t) => !respectsRest(t)),
      ];
      let cands = ordered;
      // Hiçbir aday rotasyon sınırını aşamıyorsa (kısıtlı uygunluk), rotasyonu esnet ve işaretle.
      if (cands.length === 0) {
        const fallbackPool = pool.filter((t) => {
          if (isExemptOnDay(t, a.dayOfWeek).exempt) return false;
          if (t.leaves?.some((l) => a.date >= l.startDate && a.date <= l.endDate)) return false;
          if (t.availability?.[a.dayOfWeek] === 'unavailable') return false;
          if (dayAvailabilityOf(t, a.dayOfWeek) === 'restricted' && !hasOtherDutySameWeek(t.id, a.date, assignments, a.id)) return false;
          if (!area?.isShared && !isMatchingBlock(t, aBlock)) return false;
          if (assignments.some((x) => x.teacherId === t.id && x.date === a.date)) return false;
          const monFri = assignments.some((x) => {
            if (x.teacherId !== t.id || x.date === a.date) return false;
            const dt = new Date(x.date + 'T00:00:00');
            const sameWeek =
              `${dt.getFullYear()}-${getWeekNumber(dt)}` ===
              `${new Date(a.date + 'T00:00:00').getFullYear()}-${getWeekNumber(new Date(a.date + 'T00:00:00'))}`;
            if (!sameWeek) return false;
            return Math.min(x.dayOfWeek, a.dayOfWeek) === 1 && Math.max(x.dayOfWeek, a.dayOfWeek) === 5;
          });
          return !monFri || monFriExempt.has(t.id);
        });
        cands = [
          ...fallbackPool.filter(respectsRest),
          ...fallbackPool.filter((t) => !respectsRest(t)),
        ];
        fallbackPool.forEach((t) => {
          if (breaksRotation(t, a.areaId, a.date, new Set([a.id]))) rotationBrokenSlots.add(a.id);
        });
      }
      if (cands.length === 0) return;
      cands.sort((x, y) => (periodCount[x.id] || 0) - (periodCount[y.id] || 0));
      const pick = cands[0];
      a.teacherId = pick.id;
      a.teacherName = pick.name;
      a.teacherRole = pick.role;
      a.conflictLevel = 'none';
      a.conflictReason = undefined;
      a.explanation =
        'Boş yuva kapatıldı: kadro yetersizliği nedeniyle zorunlu destek ataması yapıldı.';
      periodCount[pick.id] = (periodCount[pick.id] || 0) + 1;
    });

    // --- FAZ 6 — KAPSAMA ONARIMI (ADALET 1. KURAL) ---
    // Haftalık kapsama fazı sert kısıtlar (blok, gün aralığı, izin, joker) yüzünden bir
    // öğretmeni boşta bırakırsa, o hafta 2+ nöbeti olan bir öğretmenden tek nöbet devralınır.
    // Böylece "her öğretmen her hafta en az 1 nöbet" kuralı ihlal edilmeden uygulanır.
    {
      const weekKeyOf = (d: string) => {
        const dt = new Date(d + 'T00:00:00');
        return `${dt.getFullYear()}-${getWeekNumber(dt)}`;
      };
      const matchingBlock = (t: Teacher, b: string): boolean => {
        if (b === 'İdare') return t.role === 'Müdür Yardımcısı';
        if (t.role === 'Müdür Yardımcısı') return false;
        if (b === 'Özel Eğitim') return isSpcTeacher(t);
        if (isSpcTeacher(t)) return false;
        if (b === 'Okul Öncesi' || b === 'Anaokulu') return isPreTeacher(t);
        if (isPreTeacher(t)) return false;
        return true;
      };
      const datesByTeacher: Record<string, string[]> = {};
      assignments.forEach((a) => {
        if (!a.teacherId) return;
        if (!datesByTeacher[a.teacherId]) datesByTeacher[a.teacherId] = [];
        datesByTeacher[a.teacherId].push(a.date);
      });

      // Alıcı aday, donörün yuvasını sert kısıtları ihlal etmeden devralabilir mi?
      const canTakeSlot = (t: Teacher, a: DutyAssignment): boolean => {
        if (isExemptOnDay(t, a.dayOfWeek).exempt) return false;
        if (t.leaves?.some((l) => a.date >= l.startDate && a.date <= l.endDate)) return false;
        if (t.availability?.[a.dayOfWeek] === 'unavailable') return false;
        if (dayAvailabilityOf(t, a.dayOfWeek) === 'restricted' && !hasOtherDutySameWeek(t.id, a.date, assignments, a.id)) return false;
        if (jokerByWeek[weekKeyOf(a.date)] === t.id) return false;
        const hasHistory = (datesByTeacher[t.id] || []).length > 0;
        if (hasHistory && t.doubleDutyExempt) return false;

        const area = areas.find((x) => x.id === a.areaId);
        if (!area) return false;
        const b = blockOf(area);
        if (b === 'İdare') return false; // İdare nöbeti ayrı satırda takip edilir
        if (!area.isShared && !matchingBlock(t, b)) return false;
        if (!area.isShared && (b === 'Özel Eğitim') !== isSpcTeacher(t)) return false;
        if (!area.isShared && (b === 'Okul Öncesi' || b === 'Anaokulu') !== isPreTeacher(t)) return false;

        // DÖNERLİ ROTASYON (haftalar arası): üst üste aynı alana yazılmaz
        if (breaksRotation(t, a.areaId, a.date, new Set([a.id]))) return false;

        const targetMs = new Date(a.date + 'T00:00:00').getTime();
        // AYNI HAFTA AYNI ALAN YASAĞI (dönerli rotasyon)
        if (
          assignments.some(
            (x) =>
              x.teacherId === t.id &&
              x.areaId === a.areaId &&
              x.id !== a.id &&
              weekKeyOf(x.date) === weekKeyOf(a.date)
          )
        ) {
          return false;
        }
        for (const d of datesByTeacher[t.id] || []) {
          if (d === a.date) return false; // aynı gün iki nöbet olmaz
          const dayDiff = Math.abs(Math.round((targetMs - new Date(d + 'T00:00:00').getTime()) / 86400000));
          if (dayDiff < requiredGap) return false; // ardışık gün / haftalar arası aralık
          if (weekKeyOf(d) === weekKeyOf(a.date)) {
            const dd = new Date(d + 'T00:00:00').getDay();
            if (
              Math.min(dd, a.dayOfWeek) === 1 &&
              Math.max(dd, a.dayOfWeek) === 5 &&
              !monFriExempt.has(t.id)
            ) {
              return false; // Pzt+Cuma yasak
            }
          }
        }
        return true;
      };

      Array.from(new Set(assignments.map((x) => weekKeyOf(x.date))))
        .sort()
        .forEach((wk) => {
          const weekAssignments = assignments.filter((x) => weekKeyOf(x.date) === wk);
          const weekCounts: Record<string, number> = {};
          weekAssignments.forEach((x) => {
            if (x.teacherId) weekCounts[x.teacherId] = (weekCounts[x.teacherId] || 0) + 1;
          });

          // Önce blok içi kadro eşleşen öğretmenler ele alınır (İlkokul kadrosu vb.)
          const missing = validTeachers.filter((t) => !weekCounts[t.id]);
          if (missing.length === 0) return;

          const usedDonorSlots = new Set<string>();
          missing.forEach((t) => {
            const donor = weekAssignments
              .filter(
                (x) =>
                  !!x.teacherId &&
                  !x.isLocked &&
                  !x.manuallyCleared &&
                  !usedDonorSlots.has(x.id) &&
                  (weekCounts[x.teacherId as string] || 0) >= 2 &&
                  (() => {
                    const donorTeacher = validTeachers.find((vt) => vt.id === x.teacherId);
                    if (!donorTeacher) return true;
                    const rem = weekAssignments.filter((y) => y.teacherId === x.teacherId && y.id !== x.id);
                    return rem.length === 0 || rem.some((y) => dayAvailabilityOf(donorTeacher, y.dayOfWeek) === 'available');
                  })()
              )
              .sort((a, b) => (b.areaDifficulty || 1) - (a.areaDifficulty || 1))
              .find((x) => canTakeSlot(t, x));
            if (!donor) return;

            const donorId = donor.teacherId as string;
            const donorName = donor.teacherName;
            donor.teacherId = t.id;
            donor.teacherName = t.name;
            donor.teacherRole = t.role;
            donor.conflictLevel = 'none';
            donor.conflictReason = undefined;
            donor.explanation = `Haftalık kapsama onarımı: ${donorName} ikinci nöbeti, bu hafta nöbeti olmayan ${t.name} için adalet gereği devredildi.`;

            usedDonorSlots.add(donor.id);
            weekCounts[donorId] = (weekCounts[donorId] || 0) - 1;
            weekCounts[t.id] = (weekCounts[t.id] || 0) + 1;
            if (!datesByTeacher[t.id]) datesByTeacher[t.id] = [];
            datesByTeacher[t.id].push(donor.date);
            const donorDates = datesByTeacher[donorId] || [];
            const idx = donorDates.indexOf(donor.date);
            if (idx >= 0) donorDates.splice(idx, 1);
          });
        });
    }

    // --- FAZ 7 — CUMA & ZORLUK DENGELEMESİ (hedefli takas / yerel arama) ---
    // Nöbet sayıları değiştirilmeden (yalnızca aynı hafta içinde 1'e 1 takas) Cuma dağılımı ve
    // zorluk yükü dengelenir. Haftalık kapsama korunur (takas sayıyı değiştirmez); yalnızca tüm
    // sert kısıtları sağlayan ve hedef fonksiyonu KESİN iyileştiren takaslar uygulanır. Deterministik.
    {
      const weekKeyOf = (d: string) => {
        const dt = new Date(d + 'T00:00:00');
        return `${dt.getFullYear()}-${getWeekNumber(dt)}`;
      };
      const dayDiff = (a: string, b: string) =>
        Math.abs(
          Math.round(
            (new Date(a + 'T00:00:00').getTime() - new Date(b + 'T00:00:00').getTime()) / 86400000
          )
        );
      const matchingBlock = (t: Teacher, b: string): boolean => {
        if (b === 'İdare') return t.role === 'Müdür Yardımcısı';
        if (t.role === 'Müdür Yardımcısı') return false;
        if (b === 'Özel Eğitim') return isSpcTeacher(t);
        if (isSpcTeacher(t)) return false;
        if (b === 'Okul Öncesi' || b === 'Anaokulu') return isPreTeacher(t);
        if (isPreTeacher(t)) return false;
        return true;
      };

      const teacherById = (id: string) => validTeachers.find((t) => t.id === id);

      /** Cuma sayısı, zorluk yükü VE ardışık gün dengesizliği (küçük olan daha adil). */
      const imbalance = (list: DutyAssignment[]): number => {
        const friday: Record<string, number> = {};
        const difficulty: Record<string, number> = {};
        validTeachers.forEach((t) => {
          friday[t.id] = t.dutyDayHistory?.[5] || 0;
          difficulty[t.id] = t.totalDifficultyScore || 0;
        });
        list.forEach((a) => {
          if (!a.teacherId) return;
          if (a.dayOfWeek === 5) friday[a.teacherId] = (friday[a.teacherId] || 0) + 1;
          difficulty[a.teacherId] = (difficulty[a.teacherId] || 0) + (a.areaDifficulty || 1);
        });
        const variance = (m: Record<string, number>) => {
          const vals = validTeachers.map((t) => m[t.id] || 0);
          const avg = vals.reduce((s, x) => s + x, 0) / Math.max(1, vals.length);
          return vals.reduce((s, x) => s + (x - avg) ** 2, 0);
        };
        // Ardışık gün çifti cezası: mümkünse iki nöbet arasında en az 1 gün boşluk olmalı.
        // (2 öğretmenli birimlerde matematiksel olarak kaçınılmaz olan durumları en aza indirir.)
        const daysByTeacherWeek: Record<string, number[]> = {};
        list.forEach((a) => {
          if (!a.teacherId) return;
          const k = `${weekKeyOf(a.date)}|${a.teacherId}`;
          if (!daysByTeacherWeek[k]) daysByTeacherWeek[k] = [];
          daysByTeacherWeek[k].push(a.dayOfWeek);
        });
        let adjacentPairs = 0;
        Object.values(daysByTeacherWeek).forEach((days) => {
          const sorted = [...days].sort((x, y) => x - y);
          for (let i = 1; i < sorted.length; i++) {
            if (sorted[i] - sorted[i - 1] <= 1) adjacentPairs++;
          }
        });
        // DÖNERLİ ALAN ROTASYONU İHLALİ: kronolojik olarak ardışık iki nöbet aynı alanda olmamalı.
        // (Yalnızca rotasyonun mümkün olduğu birimlerde; tek alanlı birimler hariç.)
        const byTeacherAll: Record<string, DutyAssignment[]> = {};
        list.forEach((a) => {
          if (!a.teacherId) return;
          if (!byTeacherAll[a.teacherId]) byTeacherAll[a.teacherId] = [];
          byTeacherAll[a.teacherId].push(a);
        });
        let rotationBreaks = 0;
        Object.entries(byTeacherAll).forEach(([tid, duties]) => {
          const t = validTeachers.find((x) => x.id === tid);
          if (!t || !rotationPossibleFor(t)) return;
          const ordered = [...duties].sort((x, y) => x.date.localeCompare(y.date));
          for (let i = 1; i < ordered.length; i++) {
            if (ordered[i].areaId === ordered[i - 1].areaId) rotationBreaks++;
          }
        });
        return variance(friday) * 3 + variance(difficulty) + adjacentPairs * 60 + rotationBreaks * 120;
      };

      /** Alıcı öğretmen, hedef görevi sert kısıtları ihlal etmeden devralabilir mi? */
      const canReceive = (
        t: Teacher,
        incoming: DutyAssignment,
        outgoing: DutyAssignment,
        list: DutyAssignment[]
      ): boolean => {
        if (isExemptOnDay(t, incoming.dayOfWeek).exempt) return false;
        if (t.leaves?.some((l) => incoming.date >= l.startDate && incoming.date <= l.endDate)) return false;
        if (t.availability?.[incoming.dayOfWeek] === 'unavailable') return false;
        if (
          dayAvailabilityOf(t, incoming.dayOfWeek) === 'restricted' &&
          !hasOtherDutySameWeek(t.id, incoming.date, list, outgoing.id)
        )
          return false;
        if (jokerByWeek[weekKeyOf(incoming.date)] === t.id) return false;
        const incomingWeek = weekKeyOf(incoming.date);

        const area = areas.find((x) => x.id === incoming.areaId);
        if (!area) return false;
        const b = blockOf(area);
        if (b === 'İdare') return false;
        if (!area.isShared && !matchingBlock(t, b)) return false;
        // DÖNERLİ ROTASYON: üst üste aynı alana yazılmaz (yalnızca rotasyon mümkünse)
        if (breaksRotation(t, incoming.areaId, incoming.date, new Set([incoming.id, outgoing.id]))) {
          return false;
        }

        // Çift nöbetten muaf öğretmene aynı hafta ikinci görev verilmez
        if (t.doubleDutyExempt) {
          const sameWeekDuties = list.filter(
            (x) => x.teacherId === t.id && weekKeyOf(x.date) === incomingWeek && x.id !== outgoing.id
          ).length;
          if (sameWeekDuties >= 1) return false;
        }

        // AYNI HAFTA AYNI ALAN YASAĞI: öğretmen bu hafta bu alana zaten yazılmışsa devralamaz.
        // (Dönerli rotasyonun temel şartı.)
        if (
          list.some(
            (x) =>
              x.teacherId === t.id &&
              x.areaId === incoming.areaId &&
              x.id !== outgoing.id &&
              x.id !== incoming.id &&
              weekKeyOf(x.date) === incomingWeek
          )
        ) {
          return false;
        }

        for (const x of list) {
          if (x.teacherId !== t.id) continue;
          if (x.id === outgoing.id || x.id === incoming.id) continue;
          if (x.date === incoming.date) return false;
          const d = dayDiff(x.date, incoming.date);
          if (d < requiredGap) return false;
          if (weekKeyOf(x.date) === incomingWeek) {
            if (
              Math.min(x.dayOfWeek, incoming.dayOfWeek) === 1 &&
              Math.max(x.dayOfWeek, incoming.dayOfWeek) === 5 &&
              !monFriExempt.has(t.id)
            ) {
              return false;
            }
          }
        }
        return true;
      };

      const swapPool = assignments.filter(
        (a) => !!a.teacherId && !a.isLocked && !a.manuallyCleared
      );
      const MAX_PASSES = 40;

      for (let pass = 0; pass < MAX_PASSES; pass++) {
        const base = imbalance(assignments);
        let bestGain = 0.0001;
        let bestPair: [number, number] | null = null;

        for (let i = 0; i < swapPool.length; i++) {
          const a1 = swapPool[i];
          for (let j = i + 1; j < swapPool.length; j++) {
            const a2 = swapPool[j];
            if (a1.teacherId === a2.teacherId) continue;
            // Haftalık kapsama korunmalı: yalnızca aynı hafta içinde takas edilir
            if (weekKeyOf(a1.date) !== weekKeyOf(a2.date)) continue;
            // Yalnızca hedef fonksiyonu etkileyebilecek çiftler denenir (performans)
            const touchesFriday = a1.dayOfWeek === 5 || a2.dayOfWeek === 5;
            if (!touchesFriday && a1.areaDifficulty === a2.areaDifficulty) continue;

            const t1 = teacherById(a1.teacherId as string);
            const t2 = teacherById(a2.teacherId as string);
            if (!t1 || !t2) continue;
            if (!canReceive(t1, a2, a1, assignments)) continue;
            if (!canReceive(t2, a1, a2, assignments)) continue;

            const old1 = a1.teacherId;
            const old2 = a2.teacherId;
            a1.teacherId = old2;
            a2.teacherId = old1;
            const gain = base - imbalance(assignments);
            a1.teacherId = old1;
            a2.teacherId = old2;

            if (gain > bestGain) {
              bestGain = gain;
              bestPair = [i, j];
            }
          }
        }

        if (!bestPair) break;
        const [i, j] = bestPair;
        const a1 = swapPool[i];
        const a2 = swapPool[j];
        const t1 = teacherById(a1.teacherId as string);
        const t2 = teacherById(a2.teacherId as string);
        if (!t1 || !t2) break;

        a1.teacherId = t2.id;
        a1.teacherName = t2.name;
        a1.teacherRole = t2.role;
        a1.explanation = `${a1.areaName} nöbeti; Cuma ve zorluk yükü dengesi için karşılıklı yer değişimi yapıldı.`;
        a1.conflictLevel = 'none';
        a1.conflictReason = undefined;

        a2.teacherId = t1.id;
        a2.teacherName = t1.name;
        a2.teacherRole = t1.role;
        a2.explanation = `${a2.areaName} nöbeti; Cuma ve zorluk yükü dengesi için karşılıklı yer değişimi yapıldı.`;
        a2.conflictLevel = 'none';
        a2.conflictReason = undefined;
      }

      // --- FAZ 7B — BİRİM İÇİ SAYI DENGELEMESİ (ADALET 1. KURAL) ---
      // Aynı hafta aynı birimde bir öğretmene 2+ nöbet düşerken başka bir öğretmen 0/1 nöbette
      // kalmışsa, fazla yük hafif olana devredilir. Donörde EN AZ 1 nöbet kalır (haftalık kapsama
      // bozulmaz) ve devir yalnızca tüm sert kısıtlar sağlandığında yapılır.
      const areaBlockKey = (area: DutyArea): string => {
        const b = blockOf(area);
        return b === 'Anaokulu' ? 'Okul Öncesi' : b;
      };
      for (let pass = 0; pass < 8; pass++) {
        let moved = false;
        const weeks = Array.from(new Set(assignments.map((a) => weekKeyOf(a.date)))).sort();
        for (const wk of weeks) {
          const weekSlots = assignments.filter(
            (a) => weekKeyOf(a.date) === wk && !!a.teacherId && !a.isLocked && !a.manuallyCleared
          );
          if (weekSlots.length === 0) continue;
          const counts: Record<string, number> = {};
          weekSlots.forEach((a) => {
            const id = a.teacherId as string;
            counts[id] = (counts[id] || 0) + 1;
          });
          const donors = [...weekSlots].sort(
            (x, y) => (counts[y.teacherId as string] || 0) - (counts[x.teacherId as string] || 0)
          );
          for (const donor of donors) {
            const donorId = donor.teacherId as string;
            const donorCount = counts[donorId] || 0;
            if (donorCount < 2) break; // donörde en az 1 nöbet kalmalı
            const donorArea = areas.find((x) => x.id === donor.areaId);
            if (!donorArea) continue;
            const block = areaBlockKey(donorArea);
            const recipient = validTeachers
              .filter((t) => t.id !== donorId && blockKeyOfTeacher(t) === block)
              .filter((t) => (counts[t.id] || 0) < donorCount - 1)
              .sort((a, b) => (counts[a.id] || 0) - (counts[b.id] || 0) || a.name.localeCompare(b.name, 'tr'))
              .find((t) => !breaksRotation(t, donor.areaId, donor.date, new Set([donor.id])) && canReceive(t, donor, donor, assignments));
            if (!recipient) continue;
            donor.teacherId = recipient.id;
            donor.teacherName = recipient.name;
            donor.teacherRole = recipient.role;
            donor.explanation = `Birim içi adalet dengelemesi: haftalık nöbet yükü eşitlensin diye ${recipient.name} görevlendirildi.`;
            donor.conflictLevel = 'none';
            donor.conflictReason = undefined;
            counts[donorId] = donorCount - 1;
            counts[recipient.id] = (counts[recipient.id] || 0) + 1;
            moved = true;
            break;
          }
        }
        if (!moved) break;
      }
    }

    // --- Kilitli görev emniyet ağı (yıkıcı değil) ---
    // Asıl pinleme atama öncesindedir. Burada yalnızca kaymış bir yuva varsa
    // o hücreyi geri koyarız; aynı haftadaki diğer nöbetler BOŞALTILMAZ.
    if (preservedLockedBySlot.size > 0) {
      preservedLockedBySlot.forEach((la, slotKey) => {
        if (!la.teacherId) return;
        const target =
          assignments.find((x) => x.slotId === slotKey) ||
          assignments.find((x) => x.date === la.date && x.areaId === la.areaId);
        if (!target || target.manuallyCleared) return;
        if (target.teacherId !== la.teacherId) {
          target.teacherId = la.teacherId;
          target.teacherName = la.teacherName;
          target.teacherRole = la.teacherRole;
        }
        target.isLocked = true;
        target.conflictLevel = 'none';
        target.conflictReason = undefined;
        if (!target.explanation) {
          target.explanation = 'Kilitli görev korundu: bu nöbet tutulduğu için yeniden planlamada değiştirilmedi.';
        }
      });
    }

    const fairnessScore = FairnessCalculator.calculate(assignments, teachers, areas);

    /** DÜRÜST BİLDİRİM: çift nöbet döngüsünün işleyemediği birimler ve kısıtlı gün istisnaları
     *  kullanıcıdan gizlenmez (AGENTS.md: halüsinasyon/hile yok, gerçek neyse o). */
    const structuralWarnings: string[] = [...forcedDoubleBlocks];
    if (restrictedResortSlots.size > 0) {
      structuralWarnings.push(
        `${restrictedResortSlots.size} nöbet, öğretmenin bu haftaki tek nöbeti olduğu halde kısıtlı görünen güne düştü; boş yuva kalmaması için son çare olarak yazıldı.`
      );
    }

    return {
      id: generateId(),
      title: options.title,
      startDate: options.startDate,
      endDate: options.endDate,
      includeWeekends: options.includeWeekends,
      ...(Object.keys(jokerByWeek).length > 0 ? { jokerByWeek } : {}),
      status: 'draft',
      assignments,
      fairnessScore,
      ...(structuralWarnings.length > 0 ? { alternativeWarning: structuralWarnings.join(' ') } : {}),
      versions: [
        {
          version: 1,
          timestamp: new Date().toISOString(),
          note: Object.keys(jokerByWeek).length > 0
            ? 'Haftalık Kapsama & Adalet Motoru (v2) + Joker Nöbeti: her hafta bir destek/dinlenme öğretmeni.'
            : 'Haftalık Kapsama & Adalet Motoru (v2): her öğretmen haftada 1, gün çiftleri serbest.',
          assignments: [...assignments],
          fairnessScore,
        },
      ],
      currentVersion: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Eski kısıt-tabanlı geri izlemeli çözücü (yedek / referans).
   */
  private static solveLegacy(
    options: PlanGenerationOptions,
    teachers: Teacher[],
    areas: DutyArea[],
    calendar: CalendarEvent[],
    rules: DutyRuleConfig,
    queueManager?: DoubleDutyQueueManager
  ): DutyPlan {
    const activeAreas = areas.filter(
      (a) => !options.selectedAreaIds || options.selectedAreaIds.includes(a.id)
    );

    const qManager = queueManager || new DoubleDutyQueueManager(teachers);
    const validTeachers = teachers.filter((t) => t.active && !hasFullWeekExemption(t).exempt);

    // Group teachers by block
    const blockGroups: Record<string, Teacher[]> = {};
    validTeachers.forEach((t) => {
      const block =
        t.fixedBlock ||
        (t.branch.toLowerCase().includes('anasınıfı') || t.branch.toLowerCase().includes('okul öncesi')
          ? 'Okul Öncesi'
          : t.branch.toLowerCase().includes('özel eğitim')
          ? 'Özel Eğitim'
          : 'İlkokul');
      if (!blockGroups[block]) blockGroups[block] = [];
      blockGroups[block].push(t);
    });

    // 1. Calculate active days in period
    const start = new Date(options.startDate + 'T00:00:00');
    const end = new Date(options.endDate + 'T00:00:00');
    const activeDates: { dateStr: string; dayOfWeek: number; weekNum: number }[] = [];

    const curr = new Date(start);
    while (curr <= end) {
      const dateStr = toLocalDateISO(curr);
      const dayOfWeek = curr.getDay();
      const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

      const holiday = calendar.find(
        (h) => dateStr >= h.startDate && dateStr <= h.endDate && h.isNoDutyDay
      );
      const isDayOff = !!holiday || (isWeekend && !options.includeWeekends);

      if (!isDayOff) {
        activeDates.push({
          dateStr,
          dayOfWeek,
          weekNum: getWeekNumber(curr),
        });
      }
      curr.setDate(curr.getDate() + 1);
    }

    // 2. Build list of ALL required slots
    const allSlots: RequiredSlot[] = [];
    activeDates.forEach(({ dateStr, dayOfWeek, weekNum }) => {
      activeAreas.forEach((area) => {
        // includeWeekends=true ise hafta sonu günleri için alanın activeDays kısıtı esnetilir
        const weekendOverride =
          options.includeWeekends && (dayOfWeek === 0 || dayOfWeek === 6);
        if (weekendOverride || !area.activeDays || area.activeDays.includes(dayOfWeek)) {
          let requiredCount = area.requiredTeachers || 1;

          const isAnaokuluArea =
            area.block === 'Okul Öncesi' ||
            area.block === 'Anaokulu' ||
            area.name.toLowerCase().includes('anasınıfı');

          const isOzelEgitimArea =
            area.block === 'Özel Eğitim' || area.name.toLowerCase().includes('özel eğitim');

          if (isAnaokuluArea || isOzelEgitimArea) {
            const blockKey = isAnaokuluArea ? 'Okul Öncesi' : 'Özel Eğitim';
            const bTeachers = blockGroups[blockKey] || [];
            if (bTeachers.length >= 3 && (dayOfWeek === 4 || dayOfWeek === 5)) {
              requiredCount = Math.max(requiredCount, 2);
            }
          }

          const areaType = area.areaType || (area.name.toLowerCase().includes('bahçe') ? 'bahce' : 'kat');

          for (let s = 0; s < requiredCount; s++) {
            allSlots.push({
              dateStr,
              dayOfWeek,
              weekNum,
              area,
              areaType,
            });
          }
        }
      });
    });

    // 3. Pre-calculate exact duty target caps per teacher per block
    const teacherMaxBudget: Record<string, number> = {};
    const teacherMinBudget: Record<string, number> = {};

    Object.keys(blockGroups).forEach((block) => {
      const bTeachers = blockGroups[block];
      if (bTeachers.length === 0) return;

      const slotsForBlock = allSlots.filter((slot) => {
        if (block === 'Okul Öncesi') {
          return (
            slot.area.block === 'Okul Öncesi' ||
            slot.area.block === 'Anaokulu' ||
            slot.area.name.toLowerCase().includes('anasınıfı') ||
            slot.area.name.toLowerCase().includes('okul öncesi')
          );
        }
        if (block === 'Özel Eğitim') {
          return slot.area.block === 'Özel Eğitim' || slot.area.name.toLowerCase().includes('özel eğitim');
        }
        const isOkulOncesi =
          slot.area.block === 'Okul Öncesi' ||
          slot.area.block === 'Anaokulu' ||
          slot.area.name.toLowerCase().includes('anasınıfı') ||
          slot.area.name.toLowerCase().includes('okul öncesi');
        const isOzelEgitim =
          slot.area.block === 'Özel Eğitim' || slot.area.name.toLowerCase().includes('özel eğitim');
        return !isOkulOncesi && !isOzelEgitim;
      }).length;

      const count = bTeachers.length;
      const baseShare = Math.floor(slotsForBlock / count);
      const remainder = slotsForBlock % count;

      // Sort by totalPastDuties ASCENDING; and for İlkokul, double duties go from 4th grade down to 1st grade
      const sortedByPast = [...bTeachers].sort((a, b) => {
        const diffPast = (a.totalPastDuties || 0) - (b.totalPastDuties || 0);
        if (diffPast !== 0) return diffPast;

        if (block === 'İlkokul') {
          const gradeA = getGradeLevel(a);
          const gradeB = getGradeLevel(b);
          if (gradeA !== gradeB) {
            return gradeB - gradeA; // Descending: 4 > 3 > 2 > 1 > 0
          }
        }
        if (options.variationIndex) {
          const hA = (a.id.split('').reduce((s, c) => s + c.charCodeAt(0), 0) * (options.variationIndex + 23)) % 991;
          const hB = (b.id.split('').reduce((s, c) => s + c.charCodeAt(0), 0) * (options.variationIndex + 23)) % 991;
          return hA - hB || a.name.localeCompare(b.name, 'tr');
        }
        return a.name.localeCompare(b.name, 'tr');
      });

      sortedByPast.forEach((t, index) => {
        const maxB = index < remainder ? baseShare + 1 : baseShare;
        teacherMaxBudget[t.id] = maxB;
        teacherMinBudget[t.id] = baseShare;
      });
    });

    // Attempt Solver runs
    let bestPlan: DutyPlan | null = null;
    let bestValidation: ValidationReport | null = null;
    // PERFORMANS: Geri izleme (backtracking) büyük planlarda üstel büyür; her deneme
    // için zaman bütçesi verilir, süre aşılırsa hızlı (greedy) doldurma devreye girer.
    const maxAttempts = 4;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const assignedTeachersPerSlot: (Teacher | null)[] = new Array(allSlots.length).fill(null);
      const periodDutyTracker: Record<string, number> = {};
      const dailyAssigned: Record<string, string[]> = {};
      const teacherWeeklyAreas: Record<string, Record<number, string[]>> = {};
      const teacherWeeklyDays: Record<string, Record<number, number[]>> = {};
      const lastDutyDateTracker: Record<string, string> = {};
      const teacherLastAreaId: Record<string, string> = {};
      const teacherLastAreaType: Record<string, string> = {};
      const teacherAreaCounts: Record<string, Record<string, number>> = {};

      validTeachers.forEach((t) => {
        periodDutyTracker[t.id] = 0;
        teacherWeeklyAreas[t.id] = {};
        teacherWeeklyDays[t.id] = {};
        teacherAreaCounts[t.id] = {};
        if (t.lastDutyDate) lastDutyDateTracker[t.id] = t.lastDutyDate;
      });

      // Her deneme için arama zaman bütçesi (ms) — UI kilitlenmesini önler
      const attemptDeadline = Date.now() + 2500;

      // Helper: Hard Constraint Check for Backtracking Candidate
      const isCandidateAllowed = (teacher: Teacher, slot: RequiredSlot): boolean => {
        const isAnaokuluArea =
          slot.area.block === 'Okul Öncesi' ||
          slot.area.block === 'Anaokulu' ||
          slot.area.name.toLowerCase().includes('anasınıfı');

        const isAnaokuluTeacher =
          teacher.fixedBlock === 'Okul Öncesi' ||
          teacher.fixedBlock === 'Anaokulu' ||
          teacher.branch.toLowerCase().includes('anasınıfı') ||
          teacher.branch.toLowerCase().includes('okul öncesi');

        if (isAnaokuluArea && !isAnaokuluTeacher) return false;
        if (!isAnaokuluArea && isAnaokuluTeacher) return false;

        const isOzelEgitimArea =
          slot.area.block === 'Özel Eğitim' || slot.area.name.toLowerCase().includes('özel eğitim');

        const isOzelEgitimTeacher =
          teacher.fixedBlock === 'Özel Eğitim' || teacher.branch.toLowerCase().includes('özel eğitim');

        if (isOzelEgitimArea && !isOzelEgitimTeacher) return false;
        if (!isOzelEgitimArea && isOzelEgitimTeacher) return false;

        const isMdArea = slot.area.block === 'İdare' || slot.area.name.toLowerCase().includes('müdür yardımcısı');
        if (isMdArea && teacher.role !== 'Müdür Yardımcısı') return false;
        if (!isMdArea && teacher.role === 'Müdür Yardımcısı') return false;

        // Haftalık limit KESİN bir üst sınırdır (özel bloklar dahil): limit dolduysa atama yapılamaz.
        {
          const weekCountNow = (teacherWeeklyDays[teacher.id]?.[slot.weekNum] || []).length;
          if (weekCountNow >= teacher.weeklyLimit) return false;
        }

        // Leaves & Exemptions (gün bazlı kısmi muafiyet destekli)
        if (isExemptOnDay(teacher, slot.dayOfWeek).exempt) return false;
        if (teacher.leaves?.some((l) => slot.dateStr >= l.startDate && slot.dateStr <= l.endDate)) return false;

        // Availability
        if (teacher.availability?.[slot.dayOfWeek] === 'unavailable') return false;

        // Same day multiple duties
        const todayList = dailyAssigned[slot.dateStr] || [];
        if (todayList.includes(teacher.id)) return false;

        // Fixed Block match
        if (rules.hard.enforceFixedBlockOnly && teacher.fixedBlock && teacher.fixedBlock !== slot.area.block) {
          return false;
        }

        // Budget limit check
        const currentCount = periodDutyTracker[teacher.id] || 0;
        const maxAllowed = teacherMaxBudget[teacher.id] ?? 99;
        if (currentCount >= maxAllowed) return false;

        const isSpecialBlock = isAnaokuluTeacher || isOzelEgitimTeacher;

        // STRICT AREA ROTATION: A teacher CANNOT be assigned to the same areaType or areaId twice in a row!
        if (!isSpecialBlock) {
          if (
            teacherLastAreaId[teacher.id] === slot.area.id ||
            teacherLastAreaType[teacher.id] === slot.areaType
          ) {
            return false; // Consecutive same area/areaType forbidden! Must alternate Bahçe -> Kat -> Bahçe -> Kat!
          }

          const maxAreaCap = Math.ceil(maxAllowed / 2);
          const areaCountSoFar = teacherAreaCounts[teacher.id]?.[slot.area.id] || 0;
          if (areaCountSoFar >= maxAreaCap) {
            return false;
          }
        }

        // KESİNLİKLE YASAK ÇİFT NÖBET GÜN KOMBİNASYONLARI (AYNI HAFTA İÇİNDE) — TÜM BLOKLARDA:
        // 1) Pazartesi (1) ve Cuma (5) çift nöbeti YASAK
        // 2) Ardışık gün (en az minDaysBetweenDuties boşluk) YASAK
        {
          const existingDaysInWeek = teacherWeeklyDays[teacher.id]?.[slot.weekNum] || [];
          if (existingDaysInWeek.length > 0) {
            const currentDay = slot.dayOfWeek;
            for (const prevDay of existingDaysInWeek) {
              const minDay = Math.min(prevDay, currentDay);
              const maxDay = Math.max(prevDay, currentDay);

              // PAZARTESİ - CUMA ÇİFT NÖBETİ KESİNLİKLE YASAK!
              if (minDay === 1 && maxDay === 5) {
                const blockTeachers = validTeachers.filter((t) => (t.fixedBlock || 'İlkokul') === slot.area.block);
                if (blockTeachers.length <= 2 && maxAllowed > 2) {
                  // İstisna: 2 öğretmenli birimlerde mecburen haftada 3 nöbet tutulur, Mon-Fri olabilir.
                } else {
                  return false;
                }
              }

              // ARDIŞIK GÜN ÇİFT NÖBETİ YASAK! (minDaysBetweenDuties kuralına göre boşluk)
              const requiredGap = Math.max(2, (rules.hard.minDaysBetweenDuties || 1) + 1);
              if (maxDay - minDay < requiredGap) {
                return false;
              }
            }
          }
        }

        // ACROSS-WEEK SPACING RULE:
        // Cuma günü nöbet tutan öğretmen takip eden haftanın Pazartesi günü nöbet tutamaz (3 gün fark)
        if (!isSpecialBlock && lastDutyDateTracker[teacher.id]) {
          const lastD = new Date(lastDutyDateTracker[teacher.id] + 'T00:00:00');
          const currD = new Date(slot.dateStr + 'T00:00:00');
          const diffDays = Math.round((currD.getTime() - lastD.getTime()) / (1000 * 60 * 60 * 24));

          if (diffDays <= 1) return false; // Consecutive workdays forbidden

          if (diffDays <= 3 && lastD.getDay() === 5 && currD.getDay() === 1) {
            return false; // Cuma -> Pazartesi geçişi KESİNLİKLE YASAK!
          }
        }

        // Same week area rotation check
        if (!isSpecialBlock) {
          const areasInWeek = teacherWeeklyAreas[teacher.id]?.[slot.weekNum] || [];
          if (areasInWeek.includes(slot.area.id)) return false;
        }

        return true;
      };

      const currentPeriodCount = (tId: string): number => periodDutyTracker[tId] || 0;

      // Recursive Backtracking function
      const backtrack = (slotIdx: number): boolean => {
        // Zaman bütçesi aşıldıysa aramayı bırak (greedy doldurma devralır)
        if (Date.now() > attemptDeadline) {
          return false;
        }

        if (slotIdx >= allSlots.length) {
          return true; // All slots filled!
        }

        const slot = allSlots[slotIdx];
        const candidateTeachers = validTeachers.filter((t) => isCandidateAllowed(t, slot));

        const block = slot.area.block || 'İlkokul';

        // Tie-breaker shuffling with priority: Prefer 2-day gap (Pzt-Prş: 1,4 or Salı-Cuma: 2,5)
        candidateTeachers.sort((a, b) => {
          // Tier 1: Weekly Duty Coverage (CRITICAL)
          // Teachers with 0 duties in THIS WEEK MUST come BEFORE teachers who already have 1 duty in this week!
          const weekDaysA = (teacherWeeklyDays[a.id]?.[slot.weekNum] || []).length;
          const weekDaysB = (teacherWeeklyDays[b.id]?.[slot.weekNum] || []).length;
          if (weekDaysA !== weekDaysB) {
            return weekDaysA - weekDaysB;
          }

          // Tier 2: Period Duty Balance
          const countDiff = currentPeriodCount(a.id) - currentPeriodCount(b.id);
          if (countDiff !== 0) return countDiff;

          // Tier 3: Double Duty FIFO Queue Priority
          const qPriorityA = qManager.getQueuePriority(a.id, block);
          const qPriorityB = qManager.getQueuePriority(b.id, block);
          if (qPriorityA !== qPriorityB) return qPriorityB - qPriorityA;

          // Tier 4: Double Duty Day Spacing Bonus (Dynamic rotation per week for variety)
          if (weekDaysA > 0 && weekDaysB > 0) {
            const existingDaysA = teacherWeeklyDays[a.id]?.[slot.weekNum] || [];
            const existingDaysB = teacherWeeklyDays[b.id]?.[slot.weekNum] || [];

            const getDayPairScore = (firstDay: number, currentDay: number, _week: number) => {
              const minD = Math.min(firstDay, currentDay);
              const maxD = Math.max(firstDay, currentDay);

              // Yasaklar dışında gün çifti SERBESTTİR (ikinci nöbet Cuma olmak zorunda değil).
              if (minD === 1 && maxD === 5) return -1000; // Pzt-Cum YASAK
              if (maxD - minD <= 1) return -1000; // Ardışık gün YASAK

              return 60; // Tüm geçerli gün çiftleri eşit değerdedir
            };

            let bonusA = 0;
            if (existingDaysA.length > 0) {
              bonusA = getDayPairScore(existingDaysA[0], slot.dayOfWeek, slot.weekNum);
            }

            let bonusB = 0;
            if (existingDaysB.length > 0) {
              bonusB = getDayPairScore(existingDaysB[0], slot.dayOfWeek, slot.weekNum);
            }

            if (bonusA !== bonusB) return bonusB - bonusA;
          }

          // Tier 5: Past Duties / Deterministic Equity
          const diffPast = (a.totalPastDuties || 0) - (b.totalPastDuties || 0);
          if (diffPast !== 0) return diffPast;
          if (options.variationIndex) {
            const hA = (a.id.split('').reduce((s, c) => s + c.charCodeAt(0), 0) * (options.variationIndex + 17)) % 997;
            const hB = (b.id.split('').reduce((s, c) => s + c.charCodeAt(0), 0) * (options.variationIndex + 17)) % 997;
            return hA - hB || a.name.localeCompare(b.name, 'tr');
          }
          return a.name.localeCompare(b.name, 'tr');
        });

        for (const t of candidateTeachers) {
          assignedTeachersPerSlot[slotIdx] = t;
          periodDutyTracker[t.id] = (periodDutyTracker[t.id] || 0) + 1;

          if (!dailyAssigned[slot.dateStr]) dailyAssigned[slot.dateStr] = [];
          dailyAssigned[slot.dateStr].push(t.id);

          if (!teacherWeeklyAreas[t.id][slot.weekNum]) teacherWeeklyAreas[t.id][slot.weekNum] = [];
          teacherWeeklyAreas[t.id][slot.weekNum].push(slot.area.id);

          if (!teacherWeeklyDays[t.id][slot.weekNum]) teacherWeeklyDays[t.id][slot.weekNum] = [];
          teacherWeeklyDays[t.id][slot.weekNum].push(slot.dayOfWeek);

          if (!teacherAreaCounts[t.id][slot.area.id]) teacherAreaCounts[t.id][slot.area.id] = 0;
          teacherAreaCounts[t.id][slot.area.id] += 1;

          const prevLastDate = lastDutyDateTracker[t.id];
          lastDutyDateTracker[t.id] = slot.dateStr;

          const prevLastArea = teacherLastAreaId[t.id];
          teacherLastAreaId[t.id] = slot.area.id;

          const prevLastAreaType = teacherLastAreaType[t.id];
          teacherLastAreaType[t.id] = slot.areaType;

          if (backtrack(slotIdx + 1)) {
            return true;
          }

          // Backtrack undo
          assignedTeachersPerSlot[slotIdx] = null;
          periodDutyTracker[t.id] -= 1;
          dailyAssigned[slot.dateStr].pop();
          teacherWeeklyAreas[t.id][slot.weekNum].pop();
          teacherWeeklyDays[t.id][slot.weekNum].pop();
          teacherAreaCounts[t.id][slot.area.id] -= 1;
          if (prevLastDate) lastDutyDateTracker[t.id] = prevLastDate;
          else delete lastDutyDateTracker[t.id];

          if (prevLastArea) teacherLastAreaId[t.id] = prevLastArea;
          else delete teacherLastAreaId[t.id];

          if (prevLastAreaType) teacherLastAreaType[t.id] = prevLastAreaType;
          else delete teacherLastAreaType[t.id];
        }

        return false;
      };

      const solved = backtrack(0);

      // Zaman aşımı nedeniyle çözülemediyse: kalan boş yuvaları hızlı doldur
      // (Aday filtreleri aynen uygulanır: Pzt+Cuma, ardışık gün, alan rotasyonu vb.)
      if (!solved) {
        for (let i = 0; i < allSlots.length; i++) {
          if (assignedTeachersPerSlot[i]) continue;

          const slot = allSlots[i];
          const cands = validTeachers.filter((t) => isCandidateAllowed(t, slot));
          cands.sort((a, b) => {
            const wa = (teacherWeeklyDays[a.id]?.[slot.weekNum] || []).length;
            const wb = (teacherWeeklyDays[b.id]?.[slot.weekNum] || []).length;
            if (wa !== wb) return wa - wb;
            return (periodDutyTracker[a.id] || 0) - (periodDutyTracker[b.id] || 0);
          });

          const pick = cands[0];
          if (!pick) continue;

          assignedTeachersPerSlot[i] = pick;
          periodDutyTracker[pick.id] = (periodDutyTracker[pick.id] || 0) + 1;

          if (!dailyAssigned[slot.dateStr]) dailyAssigned[slot.dateStr] = [];
          dailyAssigned[slot.dateStr].push(pick.id);

          if (!teacherWeeklyAreas[pick.id][slot.weekNum]) teacherWeeklyAreas[pick.id][slot.weekNum] = [];
          teacherWeeklyAreas[pick.id][slot.weekNum].push(slot.area.id);

          if (!teacherWeeklyDays[pick.id][slot.weekNum]) teacherWeeklyDays[pick.id][slot.weekNum] = [];
          teacherWeeklyDays[pick.id][slot.weekNum].push(slot.dayOfWeek);

          if (!teacherAreaCounts[pick.id][slot.area.id]) teacherAreaCounts[pick.id][slot.area.id] = 0;
          teacherAreaCounts[pick.id][slot.area.id] += 1;

          lastDutyDateTracker[pick.id] = slot.dateStr;
          teacherLastAreaId[pick.id] = slot.area.id;
          teacherLastAreaType[pick.id] = slot.areaType;
        }
      }

      const assignments: DutyAssignment[] = [];

      allSlots.forEach((slot, index) => {
        const chosenTeacher = assignedTeachersPerSlot[index];
        if (chosenTeacher) {
          const isSpecialBlock =
            chosenTeacher.fixedBlock === 'Okul Öncesi' ||
            chosenTeacher.fixedBlock === 'Anaokulu' ||
            chosenTeacher.fixedBlock === 'Özel Eğitim' ||
            chosenTeacher.branch.toLowerCase().includes('anasınıfı') ||
            chosenTeacher.branch.toLowerCase().includes('özel eğitim');

          const weekCount = (teacherWeeklyAreas[chosenTeacher.id]?.[slot.weekNum] || []).length;
          if (!isSpecialBlock && weekCount > chosenTeacher.weeklyLimit) {
            const block = chosenTeacher.fixedBlock || 'İlkokul';
            const blockTeacherIds = validTeachers
              .filter((vt) => (vt.fixedBlock || 'İlkokul') === block)
              .map((vt) => vt.id);
            qManager.recordDoubleDuty(chosenTeacher.id, block, blockTeacherIds);
          }

          assignments.push({
            id: generateId(),
            date: slot.dateStr,
            dayOfWeek: slot.dayOfWeek,
            dayName: getDayNameTR(slot.dateStr),
            areaId: slot.area.id,
            areaName: slot.area.name,
            areaBlock: slot.area.block,
            areaDifficulty: slot.area.difficultyWeight || 1,
            teacherId: chosenTeacher.id,
            teacherName: chosenTeacher.name,
            teacherRole: chosenTeacher.role,
            isLocked: false,
            explanation: `${slot.area.name} nöbetine dönüşümlü (A-B-A-B) rotasyonla atandı.`,
            conflictLevel: 'none',
          });
        } else {
          assignments.push({
            id: generateId(),
            date: slot.dateStr,
            dayOfWeek: slot.dayOfWeek,
            dayName: getDayNameTR(slot.dateStr),
            areaId: slot.area.id,
            areaName: slot.area.name,
            areaBlock: slot.area.block,
            areaDifficulty: slot.area.difficultyWeight || 1,
            teacherId: null,
            teacherName: 'Atanmadı (Boş Görev)',
            teacherRole: 'Öğretmen',
            isLocked: false,
            conflictLevel: 'warning',
            conflictReason: 'Bu tarih ve alan için hiçbir uygun aday bulunamadı.',
          });
        }
      });

      // --- KAPSAMA & ADALET ONARIMI ---
      // Amaç: her uygun öğretmen her hafta EN AZ 1 nöbet alsın ve nöbet yükü dengelensin.
      // Yöntem: o hafta nöbeti olmayan öğretmene, aynı hafta 2+ nöbeti olan (dönem yükü en yüksek)
      // bir öğretmenin görevini devretmek. Kurallar (muafiyet, izin, müsaitlik, Pzt+Cuma, ardışık gün,
      // blok izolasyonu, haftalık limit) devir sırasında yeniden kontrol edilir.
      const weekKeyOf = (d: string) => {
        const dt = new Date(d + 'T00:00:00');
        return `${dt.getFullYear()}-${getWeekNumber(dt)}`;
      };
      const repairGap = Math.max(2, (rules.hard.minDaysBetweenDuties || 1) + 1);
      const areaByIdLocal = new Map(areas.map((a) => [a.id, a]));
      const allWeekKeys = Array.from(new Set(assignments.map((a) => weekKeyOf(a.date)))).sort();

      allWeekKeys.forEach((wk) => {
        const weekAssignments = assignments.filter((a) => weekKeyOf(a.date) === wk);
        const weekCount: Record<string, number> = {};
        weekAssignments.forEach((a) => {
          if (a.teacherId) weekCount[a.teacherId] = (weekCount[a.teacherId] || 0) + 1;
        });

        const canTake = (t: Teacher, a: DutyAssignment): boolean => {
          if (!t.active || t.id === a.teacherId) return false;
          if (isExemptOnDay(t, a.dayOfWeek).exempt) return false;
          if (t.leaves?.some((l) => a.date >= l.startDate && a.date <= l.endDate)) return false;
          if (t.availability?.[a.dayOfWeek] === 'unavailable') return false;
          if ((weekCount[t.id] || 0) >= t.weeklyLimit) return false;

          const area = areaByIdLocal.get(a.areaId);
          if (!area) return false;
          const aBlock = area.block || 'İlkokul';

          const isPre = t.fixedBlock === 'Okul Öncesi' || t.fixedBlock === 'Anaokulu' ||
            t.branch.toLowerCase().includes('anasınıfı') || t.branch.toLowerCase().includes('okul öncesi');
          const isSpc = t.fixedBlock === 'Özel Eğitim' || t.branch.toLowerCase().includes('özel eğitim');

          if (aBlock === 'İdare') {
            if (t.role !== 'Müdür Yardımcısı') return false;
          } else if (t.role === 'Müdür Yardımcısı') {
            return false;
          }
          if (aBlock === 'Özel Eğitim' && !isSpc) return false;
          if ((aBlock === 'Okul Öncesi' || aBlock === 'Anaokulu') && !isPre) return false;
          if ((isPre || isSpc) && aBlock !== 'Özel Eğitim' && aBlock !== 'Okul Öncesi' && aBlock !== 'Anaokulu') {
            return false;
          }

          // Aynı hafta gün kuralları
          const existingDays = weekAssignments
            .filter((x) => x.teacherId === t.id)
            .map((x) => x.dayOfWeek);
          for (const d of existingDays) {
            const minD = Math.min(d, a.dayOfWeek);
            const maxD = Math.max(d, a.dayOfWeek);
            if (minD === 1 && maxD === 5) return false;
            if (maxD - minD < repairGap) return false;
          }

          return true;
        };

        const dutyLess = validTeachers.filter((t) => !weekCount[t.id]);

        dutyLess.forEach((tl) => {
          // Donör: bu hafta 2+ nöbeti olan, kilitsiz ve devredilebilir görevi olan öğretmen
          const donorAssignments = weekAssignments
            .filter(
              (a) =>
                !!a.teacherId &&
                !a.isLocked &&
                (weekCount[a.teacherId] || 0) >= 2 &&
                canTake(tl, a)
            )
            .sort(
              (x, y) =>
                (periodDutyTracker[y.teacherId!] || 0) - (periodDutyTracker[x.teacherId!] || 0)
            );

          const donor = donorAssignments[0];
          if (!donor) return;

          weekCount[donor.teacherId!] = (weekCount[donor.teacherId!] || 1) - 1;
          weekCount[tl.id] = (weekCount[tl.id] || 0) + 1;
          donor.teacherId = tl.id;
          donor.teacherName = tl.name;
          donor.teacherRole = tl.role;
          donor.conflictLevel = 'none';
          donor.conflictReason = undefined;
          donor.explanation = `Haftalık kapsama & adalet onarımı: bu hafta nöbeti olmayan ${tl.name} görevlendirildi.`;
        });
      });

      const fairnessScore = FairnessCalculator.calculate(assignments, teachers, areas);

      const candidatePlan: DutyPlan = {
        id: generateId(),
        title: options.title,
        startDate: options.startDate,
        endDate: options.endDate,
        includeWeekends: options.includeWeekends,
        status: 'draft',
        assignments,
        fairnessScore,
        versions: [
          {
            version: 1,
            timestamp: new Date().toISOString(),
            note: 'Otomatik Üretim (Strict A-B-A-B Rotation Solver)',
            assignments: [...assignments],
            fairnessScore,
          },
        ],
        currentVersion: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      // Automatic Validation Gatekeeper Check
      const validation = ScheduleValidator.validateSchedule(
        candidatePlan,
        teachers,
        areas,
        rules,
        qManager.getAllStates()
      );

      if (validation.passed) {
        return candidatePlan;
      }

      if (!bestValidation || validation.violations.length < bestValidation.violations.length) {
        bestPlan = candidatePlan;
        bestValidation = validation;
      }
    }

    return bestPlan || {
      id: generateId(),
      title: options.title,
      startDate: options.startDate,
      endDate: options.endDate,
      includeWeekends: options.includeWeekends,
      status: 'draft',
      assignments: [],
      fairnessScore: FairnessCalculator.calculate([], teachers, areas),
      versions: [],
      currentVersion: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }
}
