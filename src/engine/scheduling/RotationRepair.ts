import { DutyPlan, DutyAssignment, Teacher, DutyArea, DutyRuleConfig } from '../../types';
import { isExemptOnDay } from '../../lib/exemption';
import { getWeekNumber, teacherBlock } from '../../lib/utils';

/**
 * ROTASYON ONARIMI (yükleme sonrası yük-nötr takas)
 * ------------------------------------------------
 * Neden gerekli: Motorun son çare fazları, boş yuva bırakmamak için "aynı hafta aynı alana
 * ikinci nöbet" ve "üst üste gün" kurallarını esnetir. Çok alanlı birimlerde (ör. İlkokul:
 * "Bahçe ve Bina Girişi" + "1. ve 2. Kat") bu ihlal ÇOĞU ZAMAN ÖNLENEBİLİR; ancak motor
 * açgözlü (greedy) ilerlediği için bunu göremez.
 *
 * Bu modül planı bozmadan **yük-nötr takas** yapar: iki öğretmen birer nöbetini karşılıklı
 * değiştirir. Böylece her öğretmenin nöbet SAYISI değişmez (adalet bozulmaz), ama aynı-alan
 * tekrarı ve ardışık gün ihlalleri ortadan kalkar.
 *
 * KURALLAR:
 * - Yalnızca **çok alanlı** birimlerde çalışır. Tek alanlı birimlerde (2 öğretmenli Okul
 *   Öncesi / Özel Eğitim) aynı alana tekrar yazmak matematiksel zorunluluktur → dokunulmaz.
 * - Kilitli (`isLocked`) ve elle boşaltılmış (`manuallyCleared`) hücrelere DOKUNULMAZ.
 * - Birim izolasyonu, izin/muafiyet, uygunluk, sabit nöbet yeri ve 0 boş yuva korunur.
 * - Yalnızca iki öğretmenin toplam ihlal puanını KESİN azaltan takaslar kabul edilir (sonlanma).
 */

const DAY_MS = 86400000;

const dateMs = (d: string) => new Date(d + 'T00:00:00').getTime();
const dayOfWeekOf = (d: string) => new Date(d + 'T00:00:00').getDay();
const weekKeyOf = (d: string) => {
  const dt = new Date(d + 'T00:00:00');
  return `${dt.getFullYear()}-${getWeekNumber(dt)}`;
};

const areaBlockOf = (area?: DutyArea): string => {
  const b = area?.block || 'İlkokul';
  return b === 'Anaokulu' ? 'Okul Öncesi' : b;
};

/** Tek alanlı birimler: aynı alana tekrar kaçınılmaz, onarım uygulanmaz. */
const isSingleAreaBlock = (block: string): boolean =>
  block === 'Okul Öncesi' || block === 'Özel Eğitim' || block === 'İdare';

/** Ardışık gün yasağı + Cuma→Pazartesi yasağı ihlal sayısı. */
function spacingViolations(dates: string[]): number {
  const sorted = [...dates].sort();
  let bad = 0;
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    const cur = sorted[i];
    const diff = Math.round((dateMs(cur) - dateMs(prev)) / DAY_MS);
    if (diff <= 1) bad += 1;
    else if (diff <= 3 && dayOfWeekOf(prev) === 5 && dayOfWeekOf(cur) === 1) bad += 1;
  }
  return bad;
}

/** Aynı hafta Pazartesi + Cuma birlikte olması ihlal sayısı. */
function monFriViolations(dates: string[]): number {
  const perWeek = new Map<string, number[]>();
  dates.forEach((d) => {
    const k = weekKeyOf(d);
    perWeek.set(k, [...(perWeek.get(k) || []), dayOfWeekOf(d)]);
  });
  let bad = 0;
  perWeek.forEach((days) => {
    if (days.includes(1) && days.includes(5)) bad += 1;
  });
  return bad;
}

/** Aynı hafta aynı alana ikinci kez yazılma sayısı. */
function sameAreaRepeatCount(areaIds: string[]): number {
  const counts = new Map<string, number>();
  areaIds.forEach((a) => counts.set(a, (counts.get(a) || 0) + 1));
  let bad = 0;
  counts.forEach((v) => {
    if (v > 1) bad += v - 1;
  });
  return bad;
}

export function repairPlanRotations(
  plan: DutyPlan,
  teachers: Teacher[],
  areas: DutyArea[],
  _rules: DutyRuleConfig
): DutyPlan {
  if (!plan || !Array.isArray(plan.assignments) || plan.assignments.length === 0) return plan;

  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const areaMap = new Map(areas.map((a) => [a.id, a]));

  const areasPerBlock = new Map<string, Set<string>>();
  areas.forEach((a) => {
    const b = areaBlockOf(a);
    if (!areasPerBlock.has(b)) areasPerBlock.set(b, new Set());
    areasPerBlock.get(b)!.add(a.id);
  });

  const assignments: DutyAssignment[] = plan.assignments.map((a) => ({ ...a }));

  const movable = (a: DutyAssignment): boolean =>
    !!a.teacherId && !a.isLocked && !a.manuallyCleared && teacherMap.has(a.teacherId);

  const ofTeacher = (id: string) => assignments.filter((x) => x.teacherId === id);

  /** Bir öğretmen için ihlal puanı (0 = kusursuz). */
  const teacherScore = (id: string): number => {
    const t = teacherMap.get(id);
    if (!t) return 0;
    const mine = ofTeacher(id);
    if (mine.length === 0) return 0;

    const block = teacherBlock(t);
    const multiArea = (areasPerBlock.get(block)?.size || 0) >= 2;
    const dates = mine.map((x) => x.date);

    let score = dates.length - new Set(dates).size; // aynı gün iki nöbet
    score += spacingViolations(dates);
    if (!isSingleAreaBlock(block)) score += monFriViolations(dates);

    if (multiArea) {
      const byWeek = new Map<string, string[]>();
      mine.forEach((x) => {
        const k = weekKeyOf(x.date);
        byWeek.set(k, [...(byWeek.get(k) || []), x.areaId]);
      });
      byWeek.forEach((areaIds) => {
        score += sameAreaRepeatCount(areaIds);
      });
    }
    return score;
  };

  /** `id` öğretmeni `target` nöbetini devralabilir mi? (kural kontrolü) */
  const canTeacherTake = (id: string, target: DutyAssignment): boolean => {
    const t = teacherMap.get(id);
    if (!t) return false;
    const area = areaMap.get(target.areaId);
    if (!area) return false;

    if (area.fixedTeacherId && area.fixedTeacherId !== id) return false;

    const block = teacherBlock(t);
    if (!area.isShared && areaBlockOf(area) !== block) return false;

    if (t.availability?.[target.dayOfWeek] === 'unavailable') return false;
    if (t.leaves?.some((l) => target.date >= l.startDate && target.date <= l.endDate)) return false;
    if (isExemptOnDay(t, target.dayOfWeek).exempt) return false;

    return true;
  };

  const snapshot = (x: DutyAssignment) => ({
    teacherId: x.teacherId,
    teacherName: x.teacherName,
    teacherRole: x.teacherRole,
    explanation: x.explanation,
  });

  const restore = (x: DutyAssignment, s: ReturnType<typeof snapshot>) => {
    x.teacherId = s.teacherId;
    x.teacherName = s.teacherName;
    x.teacherRole = s.teacherRole;
    x.explanation = s.explanation;
  };

  const swap = (a: DutyAssignment, b: DutyAssignment) => {
    const aId = a.teacherId;
    const aName = a.teacherName;
    const aRole = a.teacherRole;
    a.teacherId = b.teacherId;
    a.teacherName = b.teacherName;
    a.teacherRole = b.teacherRole;
    a.explanation = undefined;
    b.teacherId = aId;
    b.teacherName = aName;
    b.teacherRole = aRole;
    b.explanation = undefined;
  };

  const MAX_ITER = 400;
  for (let iter = 0; iter < MAX_ITER; iter += 1) {
    const problematic = teachers
      .filter((t) => {
        const block = teacherBlock(t);
        if (isSingleAreaBlock(block)) return false;
        if ((areasPerBlock.get(block)?.size || 0) < 2) return false;
        return teacherScore(t.id) > 0;
      })
      .map((t) => t.id);

    if (problematic.length === 0) break;

    let applied = false;

    outer: for (const badId of problematic) {
      const badAssignments = assignments.filter((a) => a.teacherId === badId && movable(a));

      for (const a of badAssignments) {
        const wk = weekKeyOf(a.date);

        const candidates = assignments.filter(
          (b) =>
            b.id !== a.id &&
            movable(b) &&
            b.teacherId !== badId &&
            weekKeyOf(b.date) === wk
        );

        for (const b of candidates) {
          const otherId = b.teacherId!;
          const aTeacher = teacherMap.get(badId);
          const bTeacher = teacherMap.get(otherId);
          if (!aTeacher || !bTeacher) continue;

          // Yalnızca aynı birim içinde takas
          if (teacherBlock(aTeacher) !== teacherBlock(bTeacher)) continue;

          if (!canTeacherTake(badId, b)) continue;
          if (!canTeacherTake(otherId, a)) continue;

          const before = teacherScore(badId) + teacherScore(otherId);

          const snapA = snapshot(a);
          const snapB = snapshot(b);
          swap(a, b);
          const after = teacherScore(badId) + teacherScore(otherId);

          if (after < before) {
            applied = true;
            break outer;
          }

          // İyileşme yok → aynen geri al
          restore(a, snapA);
          restore(b, snapB);
        }
      }
    }

    if (!applied) break;
  }

  return { ...plan, assignments };
}
