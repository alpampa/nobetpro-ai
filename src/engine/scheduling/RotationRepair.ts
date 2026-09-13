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

/**
 * HAFTALIK KAPSAMA ADALETİ — KESİN KURAL
 * ---------------------------------------
 * Bir haftada, bir birimde nöbet YUVASI sayısı kadroya eşit veya fazlaysa HERKES en az 1 nöbet
 * almalıdır; kimse 1 nöbet almadan başkasına 2. nöbet yazılamaz.
 *
 * Kısa haftalarda (bayram/tatil) bu kritik hâle gelir: ör. 29 Ekim nedeniyle 4 iş günü × 2 alan
 * = 8 yuva ve 8 öğretmen varsa herkese TAM 1 nöbet yazılmalıdır. Motorun son çare fazları
 * açgözlü (greedy) ilerlediği için birine 2, diğerine 0 yazabiliyordu.
 *
 * Bu geçiş, fazla nöbeti olan öğretmenden hiç nöbeti olmayan öğretmene **devir** yapar.
 * (Takastan farkı: nöbet SAYISI değişir — bu, kapsama adaleti için gerekli ve istenen davranıştır.)
 * Yalnızca kurallara uygun ve ihlal puanını artırmayan devirler kabul edilir.
 */
function repairWeeklyCoverage(
  assignments: DutyAssignment[],
  teachers: Teacher[],
  teacherMap: Map<string, Teacher>,
  teacherBlockOf: (id: string) => string,
  canTeacherTake: (id: string, target: DutyAssignment) => boolean,
  teacherScore: (id: string) => number
): number {
  const staff = teachers.filter(
    (t) => t.active && t.role !== 'Müdür Yardımcısı' && !isSingleAreaBlock(teacherBlockOf(t.id))
  );
  if (staff.length === 0) return 0;

  const movable = (a: DutyAssignment) => !!a.teacherId && !a.isLocked && !a.manuallyCleared;

  const snapshotOf = (x: DutyAssignment) => ({
    teacherId: x.teacherId,
    teacherName: x.teacherName,
    teacherRole: x.teacherRole,
    explanation: x.explanation,
  });
  const restoreOf = (x: DutyAssignment, s: ReturnType<typeof snapshotOf>) => {
    x.teacherId = s.teacherId;
    x.teacherName = s.teacherName;
    x.teacherRole = s.teacherRole;
    x.explanation = s.explanation;
  };
  const assignTo = (id: string, a: DutyAssignment) => {
    const t = teacherMap.get(id);
    if (!t) return;
    a.teacherId = id;
    a.teacherName = t.name;
    a.teacherRole = t.role;
    a.explanation = undefined;
  };

  const weekKeys = Array.from(new Set(assignments.map((a) => weekKeyOf(a.date)))).sort();
  let transfers = 0;

  for (const wk of weekKeys) {
    const blocks = Array.from(new Set(staff.map((t) => teacherBlockOf(t.id))));

    for (const block of blocks) {
      const blockStaff = staff.filter((t) => teacherBlockOf(t.id) === block);
      if (blockStaff.length < 2) continue;

      const weekOf = (id: string) =>
        assignments.filter((a) => a.teacherId === id && weekKeyOf(a.date) === wk && movable(a));

      /**
       * `id` bu nöbeti alması temel kurallara uygun mu? (müsaitlik/izin/muafiyet/sabit alan/birim)
       */
      const canTake = (id: string, d: DutyAssignment): boolean => canTeacherTake(id, d);

      let guard = 0;
      while (guard < 200) {
        guard += 1;

        const zeros = blockStaff.filter((t) => weekOf(t.id).length === 0);
        if (zeros.length === 0) break;

        let moved = false;

        for (const zero of zeros) {
          if (moved) break;

          // ZİNCİR ARAMA (augmenting path): nöbetsiz öğretmenden başlayıp haftada 2+ nöbeti
          // olan bir öğretmene ulaşan devir zinciri.
          //
          // ÖNEMLİ: Zincir adımları "mevcut duruma göre" değerlendirilemez; çünkü bir
          // öğretmen kendi nöbetini devredince ESKİ nöbeti kalkar. Bu yüzden adımlar yalnızca
          // temel kurallarla (müsaitlik/izin/muafiyet/sabit alan/birim) süzülür; ardından
          // zincir bir bütün olarak uygulanıp ihlal puanı kontrol edilir, artarsa geri alınır.
          const parent = new Map<string, { from: string; assignment: DutyAssignment }>();
          const visited = new Set<string>([zero.id]);
          const queue: string[] = [zero.id];
          const targets: string[] = [];

          while (queue.length > 0) {
            const cur = queue.shift() as string;
            for (const other of blockStaff) {
              if (visited.has(other.id)) continue;
              const duties = weekOf(other.id);
              if (duties.length === 0) continue;
              const candidate = duties.find((d) => canTake(cur, d));
              if (!candidate) continue;
              visited.add(other.id);
              parent.set(other.id, { from: cur, assignment: candidate });
              if (duties.length >= 2) targets.push(other.id);
              else queue.push(other.id);
            }
          }

          if (targets.length === 0) continue;

          let solved = false;
          for (const targetId of targets) {
            // Zinciri geri izle: hedeften nöbetsize doğru
            const chain: { from: string; assignment: DutyAssignment }[] = [];
            let node: string | undefined = targetId;
            while (node && parent.has(node)) {
              const p = parent.get(node) as { from: string; assignment: DutyAssignment };
              chain.push(p);
              node = p.from;
            }
            if (node !== zero.id) continue; // zincir nöbetsize ulaşmıyor

            const involved = Array.from(
              new Set(chain.flatMap((c) => [c.from, c.assignment.teacherId || '']))
            );
            const before = involved.reduce((s, id) => s + (id ? teacherScore(id) : 0), 0);

            const snaps = chain.map((c) => ({ a: c.assignment, s: snapshotOf(c.assignment) }));
            chain.forEach((c) => assignTo(c.from, c.assignment));
            const after = involved.reduce((s, id) => s + (id ? teacherScore(id) : 0), 0);

            if (after <= before) {
              moved = true;
              solved = true;
              transfers += 1;
              break;
            }

            // İhlal artıyor → bu zinciri geri al, başka hedefi dene
            snaps.forEach((x) => restoreOf(x.a, x.s));
          }
        }

        if (!moved) break;
      }
    }
  }

  return transfers;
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
  const teacherBlockOf = (id: string) => {
    const t = teacherMap.get(id);
    return t ? teacherBlock(t) : 'İlkokul';
  };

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

  // 1) HAFTALIK KAPSAMA ADALETİ: "herkese 1 nöbet vermeden çift nöbet yok"
  repairWeeklyCoverage(
    assignments,
    teachers,
    teacherMap,
    teacherBlockOf,
    canTeacherTake,
    teacherScore
  );

  // 2) ROTASYON ONARIMI: aynı hafta aynı alan ve önlenebilir üst üste gün (yük-nötr takas)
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
