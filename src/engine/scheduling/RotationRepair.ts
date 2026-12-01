import { DutyPlan, DutyAssignment, Teacher, DutyArea, DutyRuleConfig } from '../../types';
import { isExemptOnDay } from '../../lib/exemption';
import { getIsoWeekKey, getWeekNumber, teacherBlock, toLocalDateISO } from '../../lib/utils';
import { canTakeDoubleByAvailability, dayAvailabilityOf } from '../../lib/dayAvailability';
import { getGradeLevel } from './DoubleDutyQueueManager';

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

/** Deterministik sözde rastgele üretici (yeniden üretilebilir plan için sabit tohum). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const dateMs = (d: string) => new Date(d + 'T00:00:00').getTime();
const dayOfWeekOf = (d: string) => new Date(d + 'T00:00:00').getDay();
const weekKeyCache = new Map<string, string>();
const weekKeyOf = (d: string) => {
  let k = weekKeyCache.get(d);
  if (!k) {
    k = getIsoWeekKey(d);
    weekKeyCache.set(d, k);
  }
  return k;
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
 * ARDIŞIK NÖBET YERİ ROTASYONU (A-B-A-B) İHLALİ
 * ---------------------------------------------
 * Öğretmenin TARİH SIRASINA göre ardışık iki nöbeti aynı alanda (veya aynı alan türünde) ise
 * ihlaldir. Nöbet yerleri dönüşümlü olmalıdır: Bahçe → Kat → Bahçe → Kat ...
 */
function consecutiveSameAreaCount(seq: { areaId: string; areaType: string }[]): number {
  let bad = 0;
  for (let i = 1; i < seq.length; i += 1) {
    if (seq[i].areaId === seq[i - 1].areaId || seq[i].areaType === seq[i - 1].areaType) bad += 1;
  }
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
  canTeacherTake: (id: string, target: DutyAssignment, excludeId?: string) => boolean,
  teacherScore: (id: string) => number,
  /** Önceki onaylı planın son haftasında çift nöbet tutmuş öğretmen ID'leri (G9 için) */
  prevPlanDoubleTeachers?: Set<string>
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

      // Kilitli (tutulmuş) nöbetler SAYILIR ama TAŞINMAZ.
      const weekHeld = (id: string) =>
        assignments.filter((a) => a.teacherId === id && weekKeyOf(a.date) === wk && !a.manuallyCleared);
      const weekMovable = (id: string) => weekHeld(id).filter((a) => movable(a));

      /**
       * `id` bu nöbeti alması temel kurallara uygun mu? (müsaitlik/izin/muafiyet/sabit alan/birim)
       */
      const canTake = (id: string, d: DutyAssignment): boolean => canTeacherTake(id, d);

      let guard = 0;
      while (guard < 200) {
        guard += 1;

        const zeros = blockStaff.filter((t) => weekHeld(t.id).length === 0);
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
          const isFirstWeek = wk === weekKeys[0];
          /** G9 için: önceki planda bu hafta (ilk hafta) çift nöbet tutmuş adaylar son çare */
          const normalTargets: string[] = [];
          const fallbackTargets: string[] = [];
          const parent = new Map<string, { from: string; assignment: DutyAssignment }>();
          const visited = new Set<string>([zero.id]);
          const queue: string[] = [zero.id];

          while (queue.length > 0) {
            const cur = queue.shift() as string;
            for (const other of blockStaff) {
              if (visited.has(other.id)) continue;
              const transferable = weekMovable(other.id);
              if (transferable.length === 0) continue;
              const heldOther = weekHeld(other.id);
              const candidate = transferable.find((d) => {
                if (!canTake(cur, d)) return false;
                const rem = heldOther.filter((x) => x.id !== d.id);
                return rem.length === 0 || rem.some((x) => dayAvailabilityOf(other, x.dayOfWeek) === 'available');
              });
              if (!candidate) continue;
              visited.add(other.id);
              parent.set(other.id, { from: cur, assignment: candidate });
              if (weekHeld(other.id).length >= 2) {
                const wkIdx = weekKeys.indexOf(wk);
                const prevWk = wkIdx > 0 ? weekKeys[wkIdx - 1] : undefined;
                const hadPrevDouble = prevWk
                  ? assignments.filter((a) => a.teacherId === other.id && weekKeyOf(a.date) === prevWk).length >= 2
                  : (isFirstWeek && prevPlanDoubleTeachers?.has(other.id));

                // G9: Geçen hafta çift nöbet tutmuşsa düşük önceliğe al (üst üste iki hafta çift nöbet yasağı)
                if (hadPrevDouble) {
                  fallbackTargets.push(other.id);
                } else {
                  normalTargets.push(other.id);
                }
              } else {
                queue.push(other.id);
              }
            }
          }
          // Önce G9'u ihlal etmeyen adaylar; hiç yoksa fallback kabul edilir
          const targets = normalTargets.length > 0 ? normalTargets : fallbackTargets;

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

/**
 * ALAN YENİDEN YERLEŞTİRME — 2 ALANLI BİRİMLERDE KESİN A-B-A-B GARANTİSİ
 * ----------------------------------------------------------------------
 * Bir birimde TAM 2 nöbet yeri varsa her öğretmenin nöbet yerleri ZORUNLU olarak sırayla
 * değişir: Bahçe → Kat → Bahçe → Kat ... (parite kuralı). Bu geçiş öğretmen↔tarih atamalarına
 * DOKUNMAZ (adalet, izin, ardışık gün, haftalık kapsama hiç değişmez); YALNIZCA alanları
 * yeniden yerleştirir: her öğretmenin ilk nöbetinin alanı seçilir ve dizisi sırayla sürer.
 *
 * Geçerli yerleşim şartı: her GÜN, o birimde dolu olan yuvaların alan çokluğu ile öğretmenlere
 * verilen alanların çokluğu birebir aynı olmalıdır (ör. günde 1 Bahçe + 1 Kat varsa, o gün bir
 * öğretmen Bahçe ve bir öğretmen Kat almalıdır).
 *
 * Öğretmen sayısı küçük olduğundan (2-16) tüm faz kombinasyonları denenir ve İLK geçerli
 * kombinasyon uygulanır. Hiçbiri geçerli değilse mevcut alanlar KORUNUR (veri kaybı olmaz).
 */
/**
 * DÖNEM & KÜMÜLATİF NÖBET DENGESİ (ADALET 1. & 2. KURAL)
 * ---------------------------------------------------
 * Geçmiş onaylı nöbetler varsa (totalPastDuties > 0), geçmiş + bu plan toplamı
 * her birim içinde dengelenir (maks-min farkı ≤ 1).
 * Zincirleme augmenting-path takas algoritması kullanır; hiçbir sert kısıt
 * (aynı gün, ardışık gün, Pzt+Cuma vb.) ihlal edilmez.
 */
function repairPeriodDutyBalance(
  assignments: DutyAssignment[],
  teachers: Teacher[],
  teacherMap: Map<string, Teacher>,
  teacherBlockOf: (id: string) => string,
  canTeacherTake: (teacherId: string, a: DutyAssignment, excludeId?: string) => boolean,
  baseScore: (tId: string, currentDuties: DutyAssignment[]) => number,
  prevPlanDoubleTeachers?: Set<string>
): number {
  if (!teachers.some((t) => (t.totalPastDuties || 0) > 0)) return 0;

  const staff = teachers.filter(
    (t) => t.active && t.role !== 'Müdür Yardımcısı' && !isSingleAreaBlock(teacherBlockOf(t.id))
  );
  if (staff.length === 0) return 0;

  const movable = (a: DutyAssignment) => !!a.teacherId && !a.isLocked && !a.manuallyCleared;

  /**
   * Bir birimdeki A-B-A-B ihlal sayısı (öğretmenin tarih sırasına göre ardışık nöbetleri).
   *
   * NEDEN GEREKLİ: Bu faz "herkes eşit nöbet alsın" diye nöbetleri devrediyor. Devir sırasında
   * alan rotasyonu denetlenmediği için adalet düzeltilirken A-B-A-B bozuluyordu (Kasım 2026'da
   * 1 → 7 kritik ihlal). Artık her zincir hamlesi alan rotasyonunu KÖTÜLEŞTİREMEZ.
   */
  const rotationViolationsIn = (list: DutyAssignment[], block: string): number => {
    const byTeacher = new Map<string, DutyAssignment[]>();
    for (const a of list) {
      if (!a.teacherId) continue;
      if ((a.areaBlock || 'İlkokul') !== block) continue;
      const arr = byTeacher.get(a.teacherId);
      if (arr) arr.push(a);
      else byTeacher.set(a.teacherId, [a]);
    }
    let bad = 0;
    byTeacher.forEach((arr) => {
      const seq = [...arr].sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
      for (let i = 1; i < seq.length; i += 1) {
        if (seq[i].areaId === seq[i - 1].areaId) bad += 1;
      }
    });
    return bad;
  };

  const cumulativeOf = (id: string): number => {
    const t = teacherMap.get(id);
    const past = t?.totalPastDuties || 0;
    const current = assignments.filter((a) => a.teacherId === id).length;
    return past + current;
  };

  const blocks = Array.from(new Set(staff.map((t) => teacherBlockOf(t.id))));
  const weekKeys = Array.from(new Set(assignments.map((a) => weekKeyOf(a.date)))).sort();

  let transfers = 0;

  for (const block of blocks) {
    const blockStaff = staff.filter((t) => teacherBlockOf(t.id) === block);
    if (blockStaff.length <= 1) continue;

    for (let iter = 0; iter < 10; iter++) {
      const totals = blockStaff.map((t) => cumulativeOf(t.id));
      const maxTotal = Math.max(...totals);
      const minTotal = Math.min(...totals);

      if (maxTotal - minTotal <= 1) break;

      const underTeachers = blockStaff.filter((t) => cumulativeOf(t.id) === minTotal);

      let moved = false;

      for (const wk of weekKeys) {
        if (moved) break;

        const weekOf = (id: string) =>
          assignments.filter((a) => a.teacherId === id && weekKeyOf(a.date) === wk && movable(a));

        const blockAssignments = assignments.filter((a) => teacherBlockOf(a.teacherId || '') === block);
        const maxAllowedInPlan = Math.ceil(blockAssignments.length / blockStaff.length);

        const wkIdxB = weekKeys.indexOf(wk);
        const hasAdjDouble = (id: string): boolean => {
          if (wkIdxB === 0 && prevPlanDoubleTeachers?.has(id)) return true;
          if (wkIdxB > 0) {
            const pWk = weekKeys[wkIdxB - 1];
            if (assignments.filter((a) => a.teacherId === id && weekKeyOf(a.date) === pWk).length >= 2)
              return true;
          }
          if (wkIdxB + 1 < weekKeys.length) {
            const nWk = weekKeys[wkIdxB + 1];
            if (assignments.filter((a) => a.teacherId === id && weekKeyOf(a.date) === nWk).length >= 2)
              return true;
          }
          return false;
        };

        const needyInWeek = underTeachers
          .filter((t) => weekOf(t.id).length === 1 && !t.doubleDutyExempt)
          .filter((t) => assignments.filter((a) => a.teacherId === t.id).length < maxAllowedInPlan)
          .sort((a, b) => {
            const adjDiff = (hasAdjDouble(a.id) ? 1 : 0) - (hasAdjDouble(b.id) ? 1 : 0);
            if (adjDiff !== 0) return adjDiff;
            const cntA = assignments.filter((x) => x.teacherId === a.id).length;
            const cntB = assignments.filter((x) => x.teacherId === b.id).length;
            return cntA - cntB;
          });

        for (const needy of needyInWeek) {
          if (moved) break;

          const parent = new Map<string, { from: string; assignment: DutyAssignment }>();
          const visited = new Set<string>([needy.id]);
          const queue: string[] = [needy.id];
          const targets: string[] = [];

          const canTakeWithoutHardViolation = (curId: string, d: DutyAssignment): boolean => {
            const givenAwayId = parent.get(curId)?.assignment.id;
            if (!canTeacherTake(curId, d, givenAwayId)) return false;
            const dMs = dateMs(d.date);
            const mine = assignments.filter(
              (x) =>
                x.teacherId === curId &&
                x.id !== givenAwayId &&
                Math.abs(dMs - dateMs(x.date)) <= 7 * DAY_MS
            );
            for (const m of mine) {
              if (m.id === d.id) continue;
              if (m.date === d.date) return false;
              const diff = Math.round(Math.abs(dateMs(d.date) - dateMs(m.date)) / DAY_MS);
              if (diff <= 1) return false;
              if (
                diff <= 3 &&
                ((dayOfWeekOf(d.date) === 1 && dayOfWeekOf(m.date) === 5) ||
                  (dayOfWeekOf(d.date) === 5 && dayOfWeekOf(m.date) === 1))
              ) {
                return false;
              }
              if (weekKeyOf(m.date) === weekKeyOf(d.date)) {
                const minD = Math.min(dayOfWeekOf(m.date), dayOfWeekOf(d.date));
                const maxD = Math.max(dayOfWeekOf(m.date), dayOfWeekOf(d.date));
                if (minD === 1 && maxD === 5 && !isSingleAreaBlock(teacherBlockOf(curId))) {
                  return false;
                }
              }
            }
            return true;
          };

          while (queue.length > 0) {
            const cur = queue.shift() as string;
            for (const other of blockStaff) {
              if (visited.has(other.id)) continue;
              const duties = weekOf(other.id);
              if (duties.length === 0) continue;
              const allOtherWeek = assignments.filter(
                (x) => x.teacherId === other.id && weekKeyOf(x.date) === wk && !x.manuallyCleared
              );
              const candidate = duties.find((d) => {
                if (!canTakeWithoutHardViolation(cur, d)) return false;
                const rem = allOtherWeek.filter((x) => x.id !== d.id);
                return rem.length === 0 || rem.some((x) => dayAvailabilityOf(other, x.dayOfWeek) === 'available');
              });
              if (!candidate) continue;
              visited.add(other.id);
              parent.set(other.id, { from: cur, assignment: candidate });
              if (duties.length >= 2 && cumulativeOf(other.id) > minTotal + 1) {
                targets.push(other.id);
              } else {
                queue.push(other.id);
              }
            }
          }

          targets.sort((a, b) => cumulativeOf(b) - cumulativeOf(a));

          for (const targetId of targets) {
            const chain: { from: string; assignment: DutyAssignment }[] = [];
            let node: string | undefined = targetId;
            while (node && parent.has(node)) {
              const p = parent.get(node) as { from: string; assignment: DutyAssignment };
              chain.push(p);
              node = p.from;
            }
            if (node !== needy.id) continue;

            // ALAN ROTASYONU BEKÇİSİ: adalet düzeltilirken A-B-A-B bozulamaz.
            // Hamle kopyada denenir; ihlal artıyorsa hiç uygulanmaz.
            const before = rotationViolationsIn(assignments, block);
            const snapshot = chain.map((c) => ({
              a: c.assignment,
              teacherId: c.assignment.teacherId,
              teacherName: c.assignment.teacherName,
              teacherRole: c.assignment.teacherRole,
            }));

            chain.forEach((c) => {
              const t = teacherMap.get(c.from);
              if (t) {
                c.assignment.teacherId = t.id;
                c.assignment.teacherName = t.name;
                c.assignment.teacherRole = t.role;
              }
            });

            const after = rotationViolationsIn(assignments, block);
            if (after > before) {
              snapshot.forEach((s) => {
                s.a.teacherId = s.teacherId;
                s.a.teacherName = s.teacherName;
                s.a.teacherRole = s.teacherRole;
              });
              continue;
            }

            moved = true;
            transfers += 1;
            break;
          }
        }
      }

      if (!moved) break;
    }
  }

  return transfers;
}

function realignTwoAreaBlocks(
  assignments: DutyAssignment[],
  teacherMap: Map<string, Teacher>,
  areas: DutyArea[],
  savedPlans?: DutyPlan[]
): number {
  const blockAreaList = new Map<string, DutyArea[]>();
  areas.forEach((a) => {
    const b = areaBlockOf(a);
    if (b === 'İdare') return;
    if (!blockAreaList.has(b)) blockAreaList.set(b, []);
    blockAreaList.get(b)!.push(a);
  });

  const byId = new Map(assignments.map((a) => [a.id, a]));
  const areaById = new Map(areas.map((a) => [a.id, a]));
  
  const lastPastArea = new Map<string, string>();
  if (savedPlans) {
    const published = savedPlans.filter((p) => p.status === 'published');
    const allPast: DutyAssignment[] = [];
    published.forEach((p) => allPast.push(...p.assignments));
    allPast.sort((a, b) => a.date.localeCompare(b.date));
    
    // Yalnızca mevcut planın ilk tarihinden öncekileri dikkate al (Geçmiş haftaların son alanı)
    const firstDate = assignments.length > 0 ? assignments.map(a => a.date).sort()[0] : '9999-99-99';
    
    allPast.forEach((a) => {
      if (a.teacherId && a.date < firstDate) lastPastArea.set(a.teacherId, a.areaId);
    });
  }

  let realignedBlocks = 0;

  blockAreaList.forEach((blockAreas, block) => {
    if (blockAreas.length !== 2) return; // kesin rotasyon yalnızca 2 alanlı birimlerde zorunlu
    if (isSingleAreaBlock(block)) return;
    const [areaA, areaB] = blockAreas;

    const list = assignments.filter((a) => {
      const t = a.teacherId ? teacherMap.get(a.teacherId) : undefined;
      if (!t) return false;
      const ar = areaById.get(a.areaId);
      return !!ar && areaBlockOf(ar) === block && teacherBlock(t) === block;
    });
    if (list.length === 0) return;

    const teacherIds = Array.from(new Set(list.map((a) => a.teacherId!)));
    if (teacherIds.length === 0 || teacherIds.length > 16) return; // güvenlik sınırı

    // Öğretmen birim dışında (ortak alan) nöbet tutuyorsa bu birimi yeniden yerleştirmeyiz:
    // dizisi bölünür ve parite hesabı yanıltıcı olur.
    const hasCrossBlock = teacherIds.some((id) =>
      assignments.some((x) => {
        if (x.teacherId !== id) return false;
        const ar = areaById.get(x.areaId);
        return !ar || areaBlockOf(ar) !== block;
      })
    );
    if (hasCrossBlock) return;

    const seq: Record<string, DutyAssignment[]> = {};
    teacherIds.forEach((id) => {
      seq[id] = list
        .filter((a) => a.teacherId === id)
        .sort((x, y) => x.date.localeCompare(y.date));
    });

    // Gün bazında beklenen alan çokluğu (dolu yuvalar üzerinden)
    const expectedByDate = new Map<string, { a: number; b: number }>();
    list.forEach((x) => {
      const cur = expectedByDate.get(x.date) || { a: 0, b: 0 };
      if (x.areaId === areaA.id) cur.a += 1;
      else cur.b += 1;
      expectedByDate.set(x.date, cur);
    });

    let bestScore = Infinity;
    let bestPlanned: { assignment: DutyAssignment; areaId: string }[] | null = null;

    const applyPlanned = (planned: { assignment: DutyAssignment; areaId: string }[]) => {
      const byDate = new Map<string, { assignment: DutyAssignment; areaId: string }[]>();
      planned.forEach((p) => {
        const d = p.assignment.date;
        if (!byDate.has(d)) byDate.set(d, []);
        byDate.get(d)!.push(p);
      });

      byDate.forEach((listOnDate, date) => {
        const exp = expectedByDate.get(date) || { a: 0, b: 0 };
        const movableItems = listOnDate.filter(
          (p) => !p.assignment.isLocked && !p.assignment.manuallyCleared
        );
        let countA = listOnDate.filter((p) => p.areaId === areaA.id).length;
        const wk = weekKeyOf(date);

        while (countA > exp.a && movableItems.length > 0) {
          const candidates = movableItems.filter((p) => p.areaId === areaA.id);
          if (candidates.length === 0) break;
          candidates.sort((x, y) => {
            const hasOtherA_x = planned.some(
              (p) => p !== x && p.assignment.teacherId === x.assignment.teacherId && weekKeyOf(p.assignment.date) === wk && p.areaId === areaA.id
            );
            const hasOtherA_y = planned.some(
              (p) => p !== y && p.assignment.teacherId === y.assignment.teacherId && weekKeyOf(p.assignment.date) === wk && p.areaId === areaA.id
            );
            return (hasOtherA_y ? 1 : 0) - (hasOtherA_x ? 1 : 0);
          });
          const item = candidates[0];
          item.areaId = areaB.id;
          countA -= 1;
        }

        while (countA < exp.a && movableItems.length > 0) {
          const candidates = movableItems.filter((p) => p.areaId === areaB.id);
          if (candidates.length === 0) break;
          candidates.sort((x, y) => {
            const hasOtherB_x = planned.some(
              (p) => p !== x && p.assignment.teacherId === x.assignment.teacherId && weekKeyOf(p.assignment.date) === wk && p.areaId === areaB.id
            );
            const hasOtherB_y = planned.some(
              (p) => p !== y && p.assignment.teacherId === y.assignment.teacherId && weekKeyOf(p.assignment.date) === wk && p.areaId === areaB.id
            );
            return (hasOtherB_y ? 1 : 0) - (hasOtherB_x ? 1 : 0);
          });
          const item = candidates[0];
          item.areaId = areaA.id;
          countA += 1;
        }
      });

      planned.forEach((p) => {
        if (p.assignment.isLocked || p.assignment.manuallyCleared) return;
        const target = byId.get(p.assignment.id);
        const ar = areaById.get(p.areaId);
        if (!target || !ar) return;
        target.areaId = ar.id;
        target.areaName = ar.name;
        target.areaBlock = ar.block;
        target.areaDifficulty = ar.difficultyWeight || 1;
      });
    };

    const tryMask = (mask: number): boolean => {
      const perDate = new Map<string, { a: number; b: number }>();
      const planned: { assignment: DutyAssignment; areaId: string }[] = [];

      for (let i = 0; i < teacherIds.length; i += 1) {
        const id = teacherIds[i];
        const s = seq[id];
        
        let startWithA = (mask & (1 << i)) === 0;
        
        const lastArea = lastPastArea.get(id);
        if (lastArea && s.length > 0) {
          const isLastA = (lastArea === areaA.id);
          const isLastB = (lastArea === areaB.id);
          if (isLastA || isLastB) {
            const requiredStartWithA = isLastB;
            if (startWithA !== requiredStartWithA) return false;
          }
        }

        for (let k = 0; k < s.length; k += 1) {
          const slot = s[k];
          const ar = areaById.get(slot.areaId);
          let finalArea: string;
          if (ar?.fixedTeacherId && ar.fixedTeacherId !== id) {
            return false;
          } else if (ar?.fixedTeacherId === id) {
            finalArea = ar.id;
          } else if (slot.isLocked || slot.manuallyCleared) {
            finalArea = slot.areaId;
          } else {
            const even = k % 2 === 0;
            finalArea = even === startWithA ? areaA.id : areaB.id;
          }
          planned.push({ assignment: slot, areaId: finalArea });
          const cnt = perDate.get(slot.date) || { a: 0, b: 0 };
          if (finalArea === areaA.id) cnt.a += 1;
          else cnt.b += 1;
          perDate.set(slot.date, cnt);
        }
      }

      let diff = 0;
      expectedByDate.forEach((exp, date) => {
        const got = perDate.get(date) || { a: 0, b: 0 };
        diff += Math.abs(got.a - exp.a);
      });

      if (diff === 0) {
        applyPlanned(planned);
        return true;
      }

      if (diff < bestScore) {
        bestScore = diff;
        bestPlanned = planned;
      }
      return false;
    };

    const total = 1 << teacherIds.length;
    let solved = false;
    for (let mask = 0; mask < total; mask += 1) {
      if (tryMask(mask)) {
        realignedBlocks += 1;
        solved = true;
        break;
      }
    }

    if (!solved && bestPlanned) {
      applyPlanned(bestPlanned);
      realignedBlocks += 1;
    }
  });

  return realignedBlocks;
}

const GND = '__GND__';

/**
 * PARİTE (XOR) ÇELİŞKİSİ BULUCU
 * ---------------------------
 * 2 alanlı bir birimde KESİN A-B-A-B rotasyonu şu anlama gelir: her öğretmenin nöbet yerleri
 * sırayla değişir; yani öğretmen t'nin k. nöbetinin alanı = faz(t) XOR (k mod 2).
 *
 * Her GÜN için "o gün dolu yuvaların alan çokluğu = öğretmenlerin aldığı alanların çokluğu"
 * şartı, öğretmen fazları arasında bir denklem doğurur (iki yuva varsa: aynı/farklı).
 * Bu denklemleri XOR (pariteli birleştir-bul) ile çözeriz; ÇELİŞEN kenar varsa sistem
 * UYGULANAMAZ (matematiksel kilit) demektir.
 *
 * Dönen değer: çelişki sayısı ve ilk çelişen gün/öğretmen çifti.
 */
function parityAnalysis(list: DutyAssignment[]): {
  conflicts: number;
  first: { t1: string; t2: string; date: string } | null;
} {
  const seqDates = new Map<string, string[]>();
  list.forEach((a) => {
    if (!a.teacherId) return;
    const arr = seqDates.get(a.teacherId) || [];
    arr.push(a.date);
    seqDates.set(a.teacherId, arr);
  });
  seqDates.forEach((arr) => arr.sort());
  const idxOf = (t: string, d: string) => (seqDates.get(t) || []).indexOf(d);

  const parent = new Map<string, string>();
  const par = new Map<string, number>();
  const rank = new Map<string, number>();
  const ensure = (x: string) => {
    if (!parent.has(x)) {
      parent.set(x, x);
      par.set(x, 0);
      rank.set(x, 0);
    }
  };
  const find = (x: string): { root: string; p: number } => {
    ensure(x);
    if (parent.get(x) === x) return { root: x, p: 0 };
    const rec = find(parent.get(x) as string);
    const p = (rec.p ^ (par.get(x) as number)) & 1;
    parent.set(x, rec.root);
    par.set(x, p);
    return { root: rec.root, p };
  };
  /** x ile y arasında `diff` parite ilişkisi kur; çelişki varsa false döner. */
  const union = (x: string, y: string, diff: number): boolean => {
    const rx = find(x);
    const ry = find(y);
    if (rx.root === ry.root) return ((rx.p ^ ry.p) & 1) === diff;
    const rkx = rank.get(rx.root) || 0;
    const rky = rank.get(ry.root) || 0;
    if (rkx < rky) {
      parent.set(rx.root, ry.root);
      par.set(rx.root, (rx.p ^ ry.p ^ diff) & 1);
    } else {
      parent.set(ry.root, rx.root);
      par.set(ry.root, (rx.p ^ ry.p ^ diff) & 1);
      if (rkx === rky) rank.set(rx.root, rkx + 1);
    }
    return true;
  };

  const byDate = new Map<string, DutyAssignment[]>();
  list.forEach((a) => {
    if (!a.teacherId) return;
    byDate.set(a.date, [...(byDate.get(a.date) || []), a]);
  });

  let conflicts = 0;
  let first: { t1: string; t2: string; date: string } | null = null;
  const dates = Array.from(byDate.keys()).sort();
  for (const d of dates) {
    const ds = byDate.get(d) as DutyAssignment[];
    if (ds.length !== 2) continue; // çoklu yuvalarda sayım kısıtı ayrı ele alınır
    const [a1, a2] = ds;
    const t1 = a1.teacherId as string;
    const t2 = a2.teacherId as string;
    if (t1 === t2) continue;
    const k1 = idxOf(t1, d);
    const k2 = idxOf(t2, d);
    const sameAreaSlot = a1.areaId === a2.areaId;
    // İki yuva farklı alan → renkler FARKLI; aynı alan → renkler AYNI olmak zorunda.
    const diff = sameAreaSlot ? (k1 & 1) ^ (k2 & 1) : 1 ^ ((k1 & 1) ^ (k2 & 1));
    if (!union(t1, t2, diff)) {
      conflicts += 1;
      if (!first) first = { t1, t2, date: d };
    }
    // İki yuva aynı alansa mutlak faz da sabitlenir
    if (sameAreaSlot) {
      if (!union(t1, GND, k1 & 1)) {
        conflicts += 1;
        if (!first) first = { t1, t2, date: d };
      }
    }
  }

  return { conflicts, first };
}

/** Kesin A-B-A-B yerleşimini engelleyen çelişki sayısı (0 = mümkün). */
function parityConflictCount(list: DutyAssignment[]): number {
  return parityAnalysis(list).conflicts;
}

export function repairPlanRotations(
  plan: DutyPlan,
  teachers: Teacher[],
  areas: DutyArea[],
  _rules: DutyRuleConfig,
  savedPlans?: DutyPlan[]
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

  /**
   * ÇİFT NÖBET KUYRUĞU (FIFO) — KESİN KURAL
   * ----------------------------------------
   * Her öğretmenin EN SON çift nöbet tarihi tutulur. Sıra bu tarihe göredir.
   */
  const lastDoubleSeen = new Map<string, string>();
  teachers.forEach((t) => {
    if (t.lastDoubleDutyDate) {
      lastDoubleSeen.set(t.id, t.lastDoubleDutyDate);
    }
  });
  if (savedPlans && savedPlans.length > 0 && assignments.length > 0) {
    const firstDate = assignments
      .map((a) => a.date)
      .filter(Boolean)
      .sort()[0];
    const countByWeek = new Map<string, Map<string, { n: number; last: string }>>();
    savedPlans.forEach((sp) => {
      if (sp.status && sp.status !== 'published') return;
      (sp.assignments || []).forEach((a) => {
        if (!a.teacherId || a.teacherId === 'unassigned' || !a.date) return;
        if (firstDate && a.date >= firstDate) return;
        const wk = weekKeyOf(a.date);
        if (!countByWeek.has(a.teacherId)) countByWeek.set(a.teacherId, new Map());
        const m = countByWeek.get(a.teacherId) as Map<string, { n: number; last: string }>;
        const cur = m.get(wk);
        if (cur) {
          cur.n += 1;
          if (a.date > cur.last) cur.last = a.date;
        } else {
          m.set(wk, { n: 1, last: a.date });
        }
      });
    });
    countByWeek.forEach((weeks, tid) => {
      const doubleWeeks = Array.from(weeks.entries())
        .filter(([, v]) => v.n >= 2)
        .sort((x, y) => (x[1].last < y[1].last ? -1 : 1));
      if (doubleWeeks.length > 0) lastDoubleSeen.set(tid, doubleWeeks[doubleWeeks.length - 1][1].last);
    });
  }

  const fifoRankOf = (id: string): number => {
    const d = lastDoubleSeen.get(id);
    return d ? dateMs(d) : 0;
  };

  const movable = (a: DutyAssignment): boolean =>
    !!a.teacherId && !a.isLocked && !a.manuallyCleared && teacherMap.has(a.teacherId);

  const ofTeacher = (id: string) => assignments.filter((x) => x.teacherId === id);
  const teacherBlockOf = (id: string) => {
    const t = teacherMap.get(id);
    return t ? teacherBlock(t) : 'İlkokul';
  };

  /** Bir öğretmen için TEMEL ihlal puanı — alan rotasyonu HARİÇ (kapsama onarımı bunu kullanır).
   *  Kapsama adaleti ("herkese 1 nöbet") her şeyden önce geldiği için bu puan alan rotasyonundan
   *  bağımsız tutulur; aksi hâlde gerekli devirler reddedilip bir öğretmen nöbetsiz kalabilirdi. */
  const baseScore = (id: string): number => {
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

  /** Üst üste aynı nöbet yeri (A-B-A-B) ihlal sayısı — yalnızca çok alanlı birimlerde anlamlı. */
  const areaRotationScoreOf = (list: DutyAssignment[], id: string): number => {
    const t = teacherMap.get(id);
    if (!t) return 0;
    const block = teacherBlock(t);
    if (isSingleAreaBlock(block)) return 0;
    if ((areasPerBlock.get(block)?.size || 0) < 2) return 0;
    const mine = list
      .filter((x) => x.teacherId === id)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (mine.length < 2) return 0;
    return consecutiveSameAreaCount(
      mine.map((x) => ({
        areaId: x.areaId,
        areaType: areaTypeOf(x.areaId, x.areaName),
      }))
    );
  };
  const areaRotationScore = (id: string): number => areaRotationScoreOf(assignments, id);

  /** Nöbetin ait olduğu birim. */
  const blockOfAssignment = (a: DutyAssignment): string => {
    const ar = areaMap.get(a.areaId);
    return ar ? areaBlockOf(ar) : 'İlkokul';
  };

  /** Bir birimdeki tüm öğretmenlerin toplam alan rotasyonu ihlali. */
  const blockRotationViolationsOf = (list: DutyAssignment[], block: string): number => {
    const ids = Array.from(
      new Set(
        list
          .filter((a) => !!a.teacherId && blockOfAssignment(a) === block)
          .map((a) => a.teacherId as string)
      )
    );
    return ids.reduce((sum, id) => sum + areaRotationScoreOf(list, id), 0);
  };

  /** Bir hamleyi KOPYADA uygular; sonuçtaki alan rotasyonu ihlal sayısını döner. */
  const moveBlockViolations = (
    mutate: (list: DutyAssignment[]) => void,
    block: string
  ): number => {
    const clone = assignments.map((a) => ({ ...a }));
    mutate(clone);
    realignTwoAreaBlocks(clone, teacherMap, areas, savedPlans);
    return blockRotationViolationsOf(clone, block);
  };

  /** Bir hamleyi KOPYADA uygulayıp alanları yeniden yerleştirir; birim ihlalsiz kalır mı? */
  const moveMakesBlockPerfect = (
    mutate: (list: DutyAssignment[]) => void,
    block: string
  ): boolean => {
    const clone = assignments.map((a) => ({ ...a }));
    mutate(clone);
    realignTwoAreaBlocks(clone, teacherMap, areas, savedPlans);
    return blockRotationViolationsOf(clone, block) === 0;
  };

  /** Bir öğretmen için TOPLAM ihlal puanı (0 = kusursuz). */
  const teacherScore = (id: string): number => baseScore(id) + areaRotationScore(id);

  /** `id` öğretmeni `target` nöbetini devralabilir mi? (kural kontrolü) */
  const canTeacherTake = (
    id: string,
    target: DutyAssignment,
    excludeId?: string,
    allowRestrictedAsPair = false
  ): boolean => {
    const t = teacherMap.get(id);
    if (!t) return false;
    const area = areaMap.get(target.areaId);
    if (!area) return false;

    if (area.fixedTeacherId && area.fixedTeacherId !== id) return false;

    const block = teacherBlock(t);
    if (!area.isShared && areaBlockOf(area) !== block) return false;

    if (t.availability?.[target.dayOfWeek] === 'unavailable') return false;
    // KESİN KURAL: kısıtlı gün, öğretmenin haftadaki İLK nöbeti olamaz (sadece çift
    // nöbetin ikinci ayağı olarak tam müsait günün yanında taşınabilir).
    if (!allowRestrictedAsPair && dayAvailabilityOf(t, target.dayOfWeek) === 'restricted') {
      const wk = weekKeyOf(target.date);
      const otherWeek = assignments.filter(
        (x) =>
          x.teacherId === id &&
          x.id !== target.id &&
          x.id !== excludeId &&
          weekKeyOf(x.date) === wk
      );
      if (!otherWeek.some((x) => dayAvailabilityOf(t, x.dayOfWeek) === 'available')) return false;
    }
    if (t.leaves?.some((l) => target.date >= l.startDate && target.date <= l.endDate)) return false;
    if (isExemptOnDay(t, target.dayOfWeek).exempt) return false;

    return true;
  };

  const donorKeepsAvailable = (donorId: string, removed: DutyAssignment): boolean => {
    const donor = teacherMap.get(donorId);
    if (!donor) return true;
    const wk = weekKeyOf(removed.date);
    const rem = assignments.filter(
      (x) =>
        x.teacherId === donorId &&
        x.id !== removed.id &&
        weekKeyOf(x.date) === wk &&
        !x.manuallyCleared
    );
    return rem.length === 0 || rem.some((x) => dayAvailabilityOf(donor, x.dayOfWeek) === 'available');
  };

  /** `tid` öğretmeni `target` nöbetini aldığında komşu haftalardan biriyle üst üste çift nöbet olur mu? */
  const createsAdjacentDouble = (tid: string, target: DutyAssignment): boolean => {
    const wk = weekKeyOf(target.date);
    const sameWeekCount = assignments.filter(
      (a) => a.teacherId === tid && a.id !== target.id && weekKeyOf(a.date) === wk
    ).length;
    if (sameWeekCount < 1) return false; // bu hafta tek nöbeti olacaksa çift olmaz
    const allWks = Array.from(
      new Set(assignments.map((a) => (a.date ? weekKeyOf(a.date) : '')).filter(Boolean))
    ).sort();
    const idx = allWks.indexOf(wk);
    if (idx === 0 && prevPlanDoubleTeachers.has(tid)) return true;
    if (idx > 0) {
      const pWk = allWks[idx - 1];
      if (assignments.filter((a) => a.teacherId === tid && weekKeyOf(a.date) === pWk).length >= 2)
        return true;
    }
    if (idx >= 0 && idx + 1 < allWks.length) {
      const nWk = allWks[idx + 1];
      if (assignments.filter((a) => a.teacherId === tid && weekKeyOf(a.date) === nWk).length >= 2)
        return true;
    }
    return false;
  };

  /** Alan türü (bahce/kat/ozel) — rotasyon karşılaştırmasında kullanılır. */
  const areaTypeOf = (areaId: string, fallbackName: string): string => {
    const a = areaMap.get(areaId);
    if (a?.areaType) return a.areaType;
    return (fallbackName || a?.name || '').toLowerCase().includes('bahçe') ? 'bahce' : 'kat';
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

  /** Bir nöbeti verilen öğretmene yazar (açıklama sıfırlanır — değerler canlı motordan gelir). */
  const assignTeacher = (id: string, a: DutyAssignment) => {
    const t = teacherMap.get(id);
    if (!t) return;
    a.teacherId = id;
    a.teacherName = t.name;
    a.teacherRole = t.role;
    a.explanation = undefined;
  };

  /** Devir hamlesinin birim içindeki kümülatif adalet dengesini (fark ≤ 1) bozup bozmadığını denetler */
  const createsUnfairSpreadInBlock = (toId: string, fromId: string, block: string, maxAllowedSpread: number = 1): boolean => {
    const blockTeachers = teachers.filter((t) => t.active && teacherBlock(t) === block);
    if (blockTeachers.length <= 1) return false;
    const toT = teacherMap.get(toId);
    const fromT = teacherMap.get(fromId);
    if (!toT || !fromT) return false;

    const currentTotals = blockTeachers.map(
      (t) => (t.totalPastDuties || 0) + assignments.filter((a) => a.teacherId === t.id).length
    );
    const currentSpread = Math.max(...currentTotals) - Math.min(...currentTotals);

    const newTotals = blockTeachers.map((t) => {
      let cnt = (t.totalPastDuties || 0) + assignments.filter((a) => a.teacherId === t.id).length;
      if (t.id === toId) cnt += 1;
      if (t.id === fromId) cnt -= 1;
      return cnt;
    });

    const newSpread = Math.max(...newTotals) - Math.min(...newTotals);
    return newSpread > maxAllowedSpread && newSpread > currentSpread;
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

  // G9: Önceki onaylı planların son haftasında çift nöbet tutmuş öğretmenleri tespit et.
  // Bu set, repairWeeklyCoverage içinde ilk haftada çift nöbet hedef seçimini kısıtlar.
  const prevPlanDoubleTeachers = new Set<string>();
  if (plan.assignments.length > 0) {
    const planFirstDate = plan.assignments
      .map((a) => a.date)
      .filter(Boolean)
      .sort()[0];
    if (planFirstDate) {
      const firstMs = dateMs(planFirstDate);
      teachers.forEach((t) => {
        if (t.lastDoubleDutyDate) {
          const diffDays = Math.round((firstMs - dateMs(t.lastDoubleDutyDate)) / DAY_MS);
          if (diffDays > 0 && diffDays <= 7) prevPlanDoubleTeachers.add(t.id);
        }
      });
    }
  }
  if (savedPlans && savedPlans.length > 0 && plan.assignments.length > 0) {
    const planFirstDate = plan.assignments
      .map((a) => a.date)
      .filter(Boolean)
      .sort()[0];
    if (planFirstDate) {
      const dayBefore = new Date(planFirstDate + 'T00:00:00');
      dayBefore.setDate(dayBefore.getDate() - 1);
      const dayBeforeStr = toLocalDateISO(dayBefore);

      // Geçmiş planlardan plan başlangıcından önceki atamaları haftaya göre topla
      const pastWeekCount: Record<string, Record<string, number>> = {};
      for (const sp of savedPlans) {
        if (sp.status && sp.status !== 'published') continue;
        for (const a of sp.assignments || []) {
          if (!a.teacherId || a.teacherId === 'unassigned') continue;
          if (!a.date || a.date > dayBeforeStr) continue;
          const wk = weekKeyOf(a.date);
          if (!pastWeekCount[a.teacherId]) pastWeekCount[a.teacherId] = {};
          pastWeekCount[a.teacherId][wk] = (pastWeekCount[a.teacherId][wk] || 0) + 1;
        }
      }
      // En son haftada 2+ nöbet = çift nöbet
      for (const [tid, wkCounts] of Object.entries(pastWeekCount)) {
        const lastWk = Object.keys(wkCounts).sort().pop();
        if (lastWk && (wkCounts[lastWk] || 0) >= 2) {
          prevPlanDoubleTeachers.add(tid);
        }
      }
    }
  }

  const DEBUG_ROT = Boolean(
    (globalThis as { process?: { env?: Record<string, string> } }).process?.env?.NBP_DEBUG_ROT
  );
  const debugRot = (stage: string) => {
    if (!DEBUG_ROT) return;
    let bad = 0;
    const byT = new Map<string, DutyAssignment[]>();
    assignments.forEach((a) => {
      if (!a.teacherId || a.teacherId === 'unassigned') return;
      if ((a.areaBlock || 'İlkokul') !== 'İlkokul') return;
      const arr = byT.get(a.teacherId);
      if (arr) arr.push(a);
      else byT.set(a.teacherId, [a]);
    });
    byT.forEach((arr) => {
      const seq = [...arr].sort((x, y) => (x.date < y.date ? -1 : 1));
      for (let i = 1; i < seq.length; i += 1) if (seq[i].areaId === seq[i - 1].areaId) bad += 1;
    });
    // eslint-disable-next-line no-console
    console.log(`   [rot] ${stage}: ${bad}`);
  };
  debugRot('başlangıç');

  // 1) HAFTALIK KAPSAMA ADALETİ: "herkese 1 nöbet vermeden çift nöbet yok"
  //    (Burada alan rotasyonu puanı KULLANILMAZ; kapsama her şeyden önce gelir.)
  repairWeeklyCoverage(
    assignments,
    teachers,
    teacherMap,
    teacherBlockOf,
    canTeacherTake,
    baseScore,
    prevPlanDoubleTeachers
  );

  // 1b) DÖNEM & KÜMÜLATİF NÖBET DENGESİ: Geçmiş onaylı nöbetler varsa (totalPastDuties > 0)
  //     geçmiş + bu plan toplamı her birim içinde dengelenir (maks-min farkı ≤ 1).
  repairPeriodDutyBalance(
    assignments,
    teachers,
    teacherMap,
    teacherBlockOf,
    canTeacherTake,
    baseScore,
    prevPlanDoubleTeachers
  );
  debugRot('1b adalet');

  // 2) ROTASYON ONARIMI — üç faz DÖNÜŞÜMLÜ çalışır:
  //    (A) yük-nötr ikili takas · (B) üçlü döndürme · (C) çift nöbet devri
  //    Bir fazın ürettiği yeni durum, başka bir fazın çözebileceği ihlal doğurabilir; bu yüzden
  //    hiçbir faz iyileştirme üretmeyene kadar turlanır. Tüm fazlar ya nöbet SAYILARINI
  //    korur ya da yalnızca "her hafta en az 1 nöbet" kuralını bozmayan devir yapar.
  let rotationRounds = 0;
  let rotationChanged = true;
  while (rotationChanged && rotationRounds < 40) {
    rotationRounds += 1;
    rotationChanged = false;

    // 2a) YÜK-NÖTR İKİLİ TAKAS: iki öğretmen birer nöbetini değişir (sayılar korunur).
    //     Takaslar YALNIZCA AYNI HAFTA içindedir; haftalık nöbet sayısı birebir korunur.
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

          if (!canTeacherTake(badId, b, a.id)) continue;
          if (!canTeacherTake(otherId, a, b.id)) continue;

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
      rotationChanged = true;
    }

    // 2b) ÜÇLÜ ROTASYON (3-CYCLE) ONARIMI
  // --------------------------------
  // Tekli takas bazen yerel minimumda takılır: bir öğretmenin üst üste aynı alan ihlalini
  // düzeltmek, iki ayrı takas gerektirebilir. Bu geçiş, AYNI HAFTA içindeki üç öğretmenin
  // nöbet yerlerini döndürür (d→u, e→v, f→t). Böylece HER öğretmenin haftalık nöbet SAYISI
  // birebir korunur (adalet ve "her hafta en az 1 nöbet" kuralı bozulmaz).
  //
  // Yalnızca üç öğretmenin toplam ihlal puanını KESİN azaltan döndürmeler kabul edilir.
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

    outerCycle: for (const badId of problematic) {
      const badDuties = assignments.filter((a) => a.teacherId === badId && movable(a));

      for (const d of badDuties) {
        const wk = weekKeyOf(d.date);
        const weekDuties = assignments.filter(
          (x) => x.id !== d.id && movable(x) && weekKeyOf(x.date) === wk
        );

        for (const e of weekDuties) {
          const uId = e.teacherId;
          if (!uId || uId === badId) continue;

          for (const f of weekDuties) {
            const vId = f.teacherId;
            if (!vId || vId === badId || vId === uId || f.id === e.id) continue;

            const tT = teacherMap.get(badId);
            const tU = teacherMap.get(uId);
            const tV = teacherMap.get(vId);
            if (!tT || !tU || !tV) continue;
            const block = teacherBlock(tT);
            if (teacherBlock(tU) !== block || teacherBlock(tV) !== block) continue;

            // Aynı gün çakışma olmamalı (döndürme sonrası)
            const dayBusy = (teacherId: string, date: string) =>
              assignments.some(
                (x) =>
                  x.teacherId === teacherId &&
                  x.date === date &&
                  x.id !== d.id &&
                  x.id !== e.id &&
                  x.id !== f.id
              );
            if (dayBusy(uId, d.date) || dayBusy(vId, e.date) || dayBusy(badId, f.date)) continue;

            if (!canTeacherTake(uId, d, e.id)) continue;
            if (!canTeacherTake(vId, e, f.id)) continue;
            if (!canTeacherTake(badId, f, d.id)) continue;

            const before = teacherScore(badId) + teacherScore(uId) + teacherScore(vId);

            const snapD = snapshot(d);
            const snapE = snapshot(e);
            const snapF = snapshot(f);
            assignTeacher(uId, d);
            assignTeacher(vId, e);
            assignTeacher(badId, f);
            const after = teacherScore(badId) + teacherScore(uId) + teacherScore(vId);

            if (after < before) {
              applied = true;
              break outerCycle;
            }

            restore(d, snapD);
            restore(e, snapE);
            restore(f, snapF);
          }
        }
      }
    }

      if (!applied) break;
      rotationChanged = true;
    }

    // 2c) ÇİFT NÖBET DEVRİ (TRANSFER) ONARIMI
  // -------------------------------------
  // Bazı haftalarda rotasyon ihlali; takas ve 3'lü döndürme ile ÇÖZÜLEMEZ, çünkü o hafta
  // çift nöbet alan öğretmenin kendi komşu haftalardaki alanları çakışır (ör. öğretmenin
  // önceki ve sonraki nöbeti aynı alandaysa, haftadaki iki nöbeti de zorunlu olarak aynı
  // alana düşer). Çözüm: fazla nöbeti olan öğretmenden, o hafta TEK nöbeti olan bir öğretmene
  // nöbet devretmektir. Böylece herkesin haftalık nöbet sayısı ≥ 1 kalır (adalet 1. kural).
  //
  // Adalet: alıcı seçilirken en az çift nöbet almış ve en az toplam nöbeti olan öğretmen
  // tercih edilir. Yalnızca iki öğretmenin toplam ihlal puanını KESİN azaltan devirler
  // kabul edilir (sonlama garantisi).
  for (let iter = 0; iter < MAX_ITER; iter += 1) {
    let applied = false;

    const allWeekKeys = Array.from(new Set(assignments.map((a) => weekKeyOf(a.date)))).sort();

    outerTransfer: for (const wk of allWeekKeys) {
      const weekMovable = assignments.filter((x) => movable(x) && weekKeyOf(x.date) === wk);
      if (weekMovable.length === 0) continue;

      const counts = new Map<string, number>();
      weekMovable.forEach((x) => counts.set(x.teacherId!, (counts.get(x.teacherId!) || 0) + 1));

      const donors = Array.from(counts.keys()).filter((id) => (counts.get(id) || 0) >= 2);

      for (const badId of donors) {
        const tBad = teacherMap.get(badId);
        if (!tBad) continue;
        const badBlock = teacherBlock(tBad);
        if (isSingleAreaBlock(badBlock)) continue;
        if ((areasPerBlock.get(badBlock)?.size || 0) < 2) continue;
        if (teacherScore(badId) === 0) continue;

        const badWeekDuties = weekMovable.filter((x) => x.teacherId === badId);

        const doubleCountCache = new Map<string, number>();
        const doubleCountOverall = (id: string): number => {
          const cached = doubleCountCache.get(id);
          if (cached !== undefined) return cached;
          let c = (teacherMap.get(id)?.totalPastDoubleDuties || 0);
          const weekMap = new Map<string, number>();
          for (const a of assignments) {
            if (a.teacherId === id && a.date) {
              const wk = weekKeyOf(a.date);
              weekMap.set(wk, (weekMap.get(wk) || 0) + 1);
            }
          }
          for (const cnt of weekMap.values()) {
            if (cnt >= 2) c += 1;
          }
          doubleCountCache.set(id, c);
          return c;
        };

        const allWksSorted = Array.from(
          new Set(assignments.map((a) => (a.date ? weekKeyOf(a.date) : '')).filter(Boolean))
        ).sort();
        const wkIdxNow = allWksSorted.indexOf(wk);
        const hasAdjacentDouble = (tid: string): boolean => {
          if (wkIdxNow === 0 && prevPlanDoubleTeachers?.has(tid)) return true;
          if (wkIdxNow > 0) {
            const pWk = allWksSorted[wkIdxNow - 1];
            if (assignments.filter((a) => a.teacherId === tid && weekKeyOf(a.date) === pWk).length >= 2)
              return true;
          }
          if (wkIdxNow >= 0 && wkIdxNow + 1 < allWksSorted.length) {
            const nWk = allWksSorted[wkIdxNow + 1];
            if (assignments.filter((a) => a.teacherId === tid && weekKeyOf(a.date) === nWk).length >= 2)
              return true;
          }
          return false;
        };

        // Alıcı adayları: aynı hafta TAM 1 nöbeti olan ve aynı birimde olan öğretmenler.
        // Adalet sırası: en az çift nöbet → en az toplam nöbet → isim.
        const recipients = Array.from(counts.keys())
          .filter((id) => id !== badId && (counts.get(id) || 0) === 1 && !hasAdjacentDouble(id))
          .filter((id) => {
            const t = teacherMap.get(id);
            return !!t && teacherBlock(t) === badBlock;
          })
          .sort((a, b) => {
            const da = doubleCountOverall(a);
            const db = doubleCountOverall(b);
            if (da !== db) return da - db;
            const ta = teacherMap.get(a)!;
            const tb = teacherMap.get(b)!;
            return (
              (ta.totalPastDuties || 0) - (tb.totalPastDuties || 0) ||
              ta.name.localeCompare(tb.name, 'tr')
            );
          });

        for (const d of badWeekDuties) {
          for (const uId of recipients) {
            // Çift nöbet adaleti: alıcı zaten verici kadar veya daha çok çift nöbet almışsa devredilemez!
            if (doubleCountOverall(uId) >= doubleCountOverall(badId)) continue;
            // Alıcının aynı gün başka nöbeti olmamalı
            const dayBusy = assignments.some(
              (x) => x.teacherId === uId && x.date === d.date && x.id !== d.id
            );
            if (dayBusy) continue;
            if (!donorKeepsAvailable(badId, d)) continue;
            if (!canTeacherTake(uId, d)) continue;
            const blockOfD = blockOfAssignment(d);
            if (createsUnfairSpreadInBlock(uId, badId, blockOfD)) continue;

            const before = teacherScore(badId) + teacherScore(uId);

            // Devir yalnızca ihlal puanını azaltmakla kalmamalı; o BİRİMDE kesin alan
            // rotasyonunun (A-B-A-B) matematiksel olarak ÇÖZÜLEBİLİR kalmasını da sağlamalı.
            const uTeacher = teacherMap.get(uId);
            if (!uTeacher) continue;
            const curV = blockRotationViolationsOf(assignments, blockOfD);
            const newV = moveBlockViolations((list) => {
              const target = list.find((x) => x.id === d.id);
              if (!target) return;
              target.teacherId = uId;
              target.teacherName = uTeacher.name;
              target.teacherRole = uTeacher.role;
            }, blockOfD);
            if (curV === 0 ? newV > 0 : newV > curV) continue;

            const snap = snapshot(d);
            assignTeacher(uId, d);
            const after = teacherScore(badId) + teacherScore(uId);

            if (after < before) {
              applied = true;
              break outerTransfer;
            }

            restore(d, snap);
          }
        }
      }
    }

      if (!applied) break;
      rotationChanged = true;
    }
  }
  debugRot('2 rotasyon döngüsü');

  // 2d) KESİN ALAN ROTASYONU GARANTİSİ (2 alanlı birimler)
  // -----------------------------------------------------------------
  // Son olarak alanlar yeniden yerleştirilir (öğretmen↔tarih atamaları korunarak). Bir birimde
  // yerleşim MATEMATİKSEL olarak kilitliyse (parite uyuşmazlığı), nöbet SAYILARINI koruyan
  // ya da "her hafta en az 1 nöbet" kuralını bozmayan TEK adımlık hamlelerle (devir/takas)
  // parite düzeltilir ve yeniden yerleştirme tekrarlanır. Böylece çıktıda üst üste aynı
  // nöbet yeri KALMAZ.
  const twoAreaBlocks = Array.from(areasPerBlock.entries())
    .filter(([b, set]) => set.size === 2 && !isSingleAreaBlock(b))
    .map(([b]) => b);

  realignTwoAreaBlocks(assignments, teacherMap, areas, savedPlans);
  debugRot('2d realign');

  // 2d-1) PARİTE ONARIMI — çelişki varsa fazı HEDEFLİ devirle çevir
  //       Çelişen günün öğretmenlerinden birinin, o günden ÖNCEKİ nöbet sayısını 1 artırmak
  //       (ya da azaltmak) dizideki indeks paritesini çevirir ve XOR sistemi çözülebilir hâle
  //       gelir. Adaylar ardışık gün / Pazartesi+Cuma kurallarına uymak zorundadır.
  const blockDutiesOf = (b: string): DutyAssignment[] =>
    assignments.filter((a) => movable(a) && blockOfAssignment(a) === b);

  const spacingOk = (teacherId: string, d: DutyAssignment, list: DutyAssignment[]): boolean => {
    const wk = weekKeyOf(d.date);
    for (const x of list) {
      if (x.teacherId !== teacherId || x.id === d.id) continue;
      const diff = Math.round((dateMs(d.date) - dateMs(x.date)) / DAY_MS);
      if (Math.abs(diff) <= 1) return false; // üst üste / ardışık gün yasak
      if (weekKeyOf(x.date) === wk) {
        const dd = dayOfWeekOf(x.date);
        if (Math.min(dd, d.dayOfWeek) === 1 && Math.max(dd, d.dayOfWeek) === 5) return false;
      }
    }
    return true;
  };

  /**
   * PARİTE ONARIMI (İNİŞ ARAMASI)
   * ----------------------------
   * Çelişen günün öğretmenlerinden birinin, o günden ÖNCEKİ nöbet sayısını değiştirmek dizideki
   * indeks paritesini (ve dolayısıyla o öğretmenin katıldığı denklemleri) çevirir. Tek bir
   * öğretmeni çevirmek tek sayılı çevrimi çözmeyebilir; bu yüzden ÇELİŞKİ SAYISINI KESİN
   * AZALTAN hamle seçilir ve tükenene kadar tekrarlanır (iniş / hill-climbing). Sayı 0'a
   * inerse kesin A-B-A-B yerleşimi mümkün olur ve `realignTwoAreaBlocks` uygular.
   */
  const tryParityFix = (block: string): boolean => {
    const analysis = parityAnalysis(blockDutiesOf(block));
    if (!analysis.first) return false;

    let currentConflicts = analysis.conflicts;

    // ÇİFT NÖBET ROTASYONU KORUMASI: devir, alıcıyı geçen/gelecek hafta çift nöbetli
    // yapıyorsa kabul edilmez (alan rotasyonu düzeltilirken çift nöbet sırası bozulmasın).
    const weekKeysNow = Array.from(new Set(assignments.map((a) => weekKeyOf(a.date)))).sort();
    const doubledWeeks = new Map<string, Set<string>>();
    weekKeysNow.forEach((w) => {
      const counts = new Map<string, number>();
      assignments.forEach((a) => {
        if (a.teacherId && weekKeyOf(a.date) === w) {
          counts.set(a.teacherId, (counts.get(a.teacherId) || 0) + 1);
        }
      });
      doubledWeeks.set(
        w,
        new Set(
          Array.from(counts.entries())
            .filter(([, c]) => c >= 2)
            .map(([id]) => id)
        )
      );
    });
    const createsConsecutiveDouble = (toId: string, d: DutyAssignment): boolean => {
      const idx = weekKeysNow.indexOf(weekKeyOf(d.date));
      const prev = idx > 0 ? doubledWeeks.get(weekKeysNow[idx - 1]) : undefined;
      const next = idx + 1 < weekKeysNow.length ? doubledWeeks.get(weekKeysNow[idx + 1]) : undefined;
      return !!prev?.has(toId) || !!next?.has(toId);
    };

    /** Hamleyi uygular; çelişki sayısını KESİN azaltıyorsa kabul eder, yoksa geri alır. */
    const tryImprove = (mutate: () => void, revert: () => void): boolean => {
      mutate();
      const after = parityConflictCount(blockDutiesOf(block));
      if (after < currentConflicts) {
        currentConflicts = after;
        return true;
      }
      revert();
      return false;
    };

    const moveImproves = (toId: string, d: DutyAssignment): boolean => {
      if (!spacingOk(toId, d, blockDutiesOf(block))) return false;
      const snap = snapshot(d);
      return tryImprove(
        () => assignTeacher(toId, d),
        () => restore(d, snap)
      );
    };

    const swapImproves = (a: DutyAssignment, b: DutyAssignment): boolean => {
      const tA = teacherMap.get(b.teacherId as string);
      const tB = teacherMap.get(a.teacherId as string);
      if (!tA || !tB) return false;
      if (!canTeacherTake(tA.id, a, b.id) || !canTeacherTake(tB.id, b, a.id)) return false;
      const list = blockDutiesOf(block);
      if (!spacingOk(tA.id, a, list) || !spacingOk(tB.id, b, list)) return false;
      if (assignments.some((x) => x.teacherId === tA.id && x.date === a.date && x.id !== a.id))
        return false;
      if (assignments.some((x) => x.teacherId === tB.id && x.date === b.date && x.id !== b.id))
        return false;
      const snapA = snapshot(a);
      const snapB = snapshot(b);
      return tryImprove(
        () => {
          assignTeacher(tA.id, a);
          assignTeacher(tB.id, b);
        },
        () => {
          restore(a, snapA);
          restore(b, snapB);
        }
      );
    };

    /** Devir adayları: bir öğretmenin belirli bir tarihten SONRAKİ indeks paritesini çevirir. */
    const buildMoves = (teacherIds: string[], blockList: DutyAssignment[]) => {
      const out: { toId: string; d: DutyAssignment }[] = [];
      const weeksAll = Array.from(new Set(blockList.map((x) => weekKeyOf(x.date)))).sort();
      for (const tId of teacherIds) {
        for (const wk of weeksAll) {
          const wl = blockList.filter((x) => weekKeyOf(x.date) === wk);
          const counts = new Map<string, number>();
          wl.forEach((x) => counts.set(x.teacherId!, (counts.get(x.teacherId!) || 0) + 1));
          const mineCount = counts.get(tId) || 0;

          // (a) t'ye bu haftada nöbet EKLE (haftada 2+ nöbeti olan donörden devir)
          if (mineCount === 1) {
            const recT = teacherMap.get(tId);
            if (!recT?.doubleDutyExempt) {
              const pastDoubleRec = recT?.totalPastDoubleDuties || 0;
              for (const donorId of Array.from(counts.keys())) {
                if (donorId === tId || (counts.get(donorId) || 0) < 2) continue;
                const donorT = teacherMap.get(donorId);
                const pastDoubleDonor = donorT?.totalPastDoubleDuties || 0;
                if (pastDoubleRec > pastDoubleDonor) continue;
                if (pastDoubleRec === pastDoubleDonor && fifoRankOf(tId) > fifoRankOf(donorId) && fifoRankOf(donorId) > 0) continue;
                for (const d of wl.filter((x) => x.teacherId === donorId)) {
                  if (assignments.some((x) => x.teacherId === tId && x.date === d.date && x.id !== d.id))
                    continue;
                  if (!donorKeepsAvailable(donorId, d)) continue;
                  if (!canTeacherTake(tId, d)) continue;
                  if (createsConsecutiveDouble(tId, d)) continue;
                  if (createsUnfairSpreadInBlock(tId, donorId, block, 2)) continue;
                  out.push({ toId: tId, d });
                }
              }
            }
          }

          // (b) t'den bu haftadaki nöbetini AL (o hafta en az 1 nöbeti kalacak)
          if (mineCount >= 2) {
            const donorT = teacherMap.get(tId);
            const pastDoubleDonor = donorT?.totalPastDoubleDuties || 0;
            const recips = Array.from(counts.keys())
              .filter((id) => id !== tId && (counts.get(id) || 0) === 1)
              .filter((uId) => {
                const recT = teacherMap.get(uId);
                if (recT?.doubleDutyExempt) return false;
                const pastDoubleRec = recT?.totalPastDoubleDuties || 0;
                if (pastDoubleRec > pastDoubleDonor) return false;
                if (pastDoubleRec === pastDoubleDonor && fifoRankOf(uId) > fifoRankOf(tId) && fifoRankOf(tId) > 0) return false;
                return true;
              })
              .sort((a, b) => {
                const ta = teacherMap.get(a);
                const tb = teacherMap.get(b);
                const pda = ta?.totalPastDoubleDuties || 0;
                const pdb = tb?.totalPastDoubleDuties || 0;
                if (pda !== pdb) return pda - pdb;
                const fa = fifoRankOf(a);
                const fb = fifoRankOf(b);
                if (fa !== fb) return fa - fb;
                return (ta?.totalPastDuties || 0) - (tb?.totalPastDuties || 0);
              });
            for (const d of wl.filter((x) => x.teacherId === tId)) {
              for (const uId of recips) {
                if (
                  assignments.some(
                    (x) => x.teacherId === uId && x.date === d.date && x.id !== d.id
                  )
                )
                  continue;
                if (!donorKeepsAvailable(tId, d)) continue;
                if (!canTeacherTake(uId, d)) continue;
                if (createsConsecutiveDouble(uId, d)) continue;
                if (createsConsecutiveDouble(uId, d)) continue;
                if (createsUnfairSpreadInBlock(uId, tId, block, 2)) continue;
                out.push({ toId: uId, d });
              }
            }
          }
        }
      }
      return out;
    };

    const dutiesNow = blockDutiesOf(block);
    const conflict = analysis.first;
    const conflictPair = [conflict.t1, conflict.t2];
    const others = Array.from(new Set(dutiesNow.map((x) => x.teacherId as string))).filter(
      (id) => !conflictPair.includes(id)
    );

    // 1) ÇELİŞEN öğretmenlerin devirleri (hedefli) → 2) diğer öğretmenlerin devirleri
    for (const c of buildMoves(conflictPair, dutiesNow)) {
      if (moveImproves(c.toId, c.d)) return true;
    }
    for (const c of buildMoves(others, dutiesNow)) {
      if (moveImproves(c.toId, c.d)) return true;
    }

    // 3) AYNI HAFTA TAKASI: iki öğretmen nöbetlerini değişir (iki indeks birden değişir)
    const weeksAll = Array.from(new Set(dutiesNow.map((x) => weekKeyOf(x.date)))).sort();
    for (const wk of weeksAll) {
      const wl = dutiesNow.filter((x) => weekKeyOf(x.date) === wk);
      for (let i = 0; i < wl.length; i += 1) {
        for (let j = i + 1; j < wl.length; j += 1) {
          const a = wl[i];
          const b = wl[j];
          if (a.teacherId === b.teacherId) continue;
          if (swapImproves(a, b)) return true;
        }
      }
    }

    // 4) HAFTALAR ARASI TAKAS: A(hafta1) ↔ B(hafta2). İki haftada "çift nöbet alan" öğretmen
    //    yer değiştirir; her iki haftada da herkes en az 1 nöbetini korur. Pariteyi farklı
    //    noktalardan çevirdiği için aynı-hafta hamlelerinin yetmediği durumları açar.
    const conflictSet = new Set(conflictPair);
    const conflictDuties = dutiesNow.filter((x) => conflictSet.has(x.teacherId as string));
    const weekCountIn = (tId: string, wk: string) =>
      dutiesNow.filter((x) => x.teacherId === tId && weekKeyOf(x.date) === wk).length;

    for (const a of conflictDuties) {
      const wkA = weekKeyOf(a.date);
      const other = dutiesNow.filter((x) => {
        const wkB = weekKeyOf(x.date);
        return (
          x.id !== a.id &&
          wkB !== wkA &&
          x.teacherId !== a.teacherId &&
          weekCountIn(a.teacherId as string, wkA) >= 2 &&
          weekCountIn(x.teacherId as string, wkB) >= 2
        );
      });
      for (const b of other) {
        if (swapImproves(a, b)) return true;
      }
    }

    return false;
  };

  // 2d-1) PARİTE ONARIMI — iniş araması + (gerekirse) rastgele yeniden başlatmalar
  //       Çelişki 0'a inerse kesin A-B-A-B yerleşimi mümkündür ve realign uygular.
  //       Deterministik tohum kullanılır: aynı girdi → aynı plan.
  const snapshotAll = () => assignments.map((a) => ({ ...a }));
  const restoreAll = (snap: DutyAssignment[]) => {
    snap.forEach((s, i) => {
      const t = assignments[i];
      t.teacherId = s.teacherId;
      t.teacherName = s.teacherName;
      t.teacherRole = s.teacherRole;
      t.explanation = s.explanation;
      t.areaId = s.areaId;
      t.areaName = s.areaName;
      t.areaBlock = s.areaBlock;
      t.areaDifficulty = s.areaDifficulty;
    });
  };
  const totalRotationViolations = (): number =>
    twoAreaBlocks.reduce((sum, b) => sum + blockRotationViolationsOf(assignments, b), 0);

  const descend = (maxSteps: number) => {
    for (let step = 0; step < maxSteps; step += 1) {
      let changed = false;
      for (const block of twoAreaBlocks) {
        if (tryParityFix(block)) {
          realignTwoAreaBlocks(assignments, teacherMap, areas, savedPlans);
          changed = true;
        }
      }
      if (!changed) break;
    }
  };

  /** Kurallara uyan RASTGELE parite hamlesi (yerel minimumdan kaçmak için). */
  const applyRandomParityMove = (rng: () => number) => {
    const block = twoAreaBlocks[Math.floor(rng() * twoAreaBlocks.length)];
    if (!block) return;
    const duties = blockDutiesOf(block);
    const weeksAll = Array.from(new Set(duties.map((x) => weekKeyOf(x.date)))).sort();
    const wk = weeksAll[Math.floor(rng() * weeksAll.length)];
    if (!wk) return;
    const wl = duties.filter((x) => weekKeyOf(x.date) === wk);
    const counts = new Map<string, number>();
    wl.forEach((x) => counts.set(x.teacherId!, (counts.get(x.teacherId!) || 0) + 1));
    const single = Array.from(counts.keys()).filter((id) => (counts.get(id) || 0) === 1);
    const multi = Array.from(counts.keys()).filter((id) => (counts.get(id) || 0) >= 2);
    if (single.length === 0 || multi.length === 0) return;
    const tId = single[Math.floor(rng() * single.length)];
    const donorId = multi[Math.floor(rng() * multi.length)];

    const recT = teacherMap.get(tId);
    const donorT = teacherMap.get(donorId);
    if (recT?.doubleDutyExempt) return;
    const pastDoubleRec = recT?.totalPastDoubleDuties || 0;
    const pastDoubleDonor = donorT?.totalPastDoubleDuties || 0;
    if (pastDoubleRec > pastDoubleDonor) return;
    if (pastDoubleRec === pastDoubleDonor && fifoRankOf(tId) > fifoRankOf(donorId) && fifoRankOf(donorId) > 0) return;

    const donorDuties = wl.filter((x) => x.teacherId === donorId);
    const d = donorDuties[Math.floor(rng() * donorDuties.length)];
    if (!d) return;
    if (assignments.some((x) => x.teacherId === tId && x.date === d.date && x.id !== d.id)) return;
    if (!donorKeepsAvailable(donorId, d)) return;
    if (!canTeacherTake(tId, d)) return;
    if (!spacingOk(tId, d, duties)) return;
    if (createsUnfairSpreadInBlock(tId, donorId, block, 2)) return;
    assignTeacher(tId, d);
  };

  descend(30);
  realignTwoAreaBlocks(assignments, teacherMap, areas, savedPlans);

  let bestSnap = snapshotAll();
  let bestScore = totalRotationViolations();

  if (bestScore > 0) {
    const rng = mulberry32(20260914);
    for (let restart = 0; restart < 15 && bestScore > 0; restart += 1) {
      restoreAll(bestSnap);
      for (let k = 0; k < 2; k += 1) applyRandomParityMove(rng);
      descend(15);
      realignTwoAreaBlocks(assignments, teacherMap, areas, savedPlans);
      const score = totalRotationViolations();
      if (score < bestScore) {
        bestScore = score;
        bestSnap = snapshotAll();
      }
    }
    restoreAll(bestSnap);
    realignTwoAreaBlocks(assignments, teacherMap, areas, savedPlans);
  }

  // 2d-2) SON ÇARE: tek adımlık devir/takas araması (parite dışı kilitler için)
  for (const block of twoAreaBlocks) {
    if (blockRotationViolationsOf(assignments, block) === 0) continue;

    const allWeekKeys = Array.from(new Set(assignments.map((a) => weekKeyOf(a.date)))).sort();
    let fixed = false;

    // (A) DEVİR — haftada 2+ nöbeti olandan o hafta TEK nöbeti olana (haftalık kapsama korunur)
    for (const wk of allWeekKeys) {
      if (fixed) break;
      const weekList = assignments.filter(
        (x) => movable(x) && blockOfAssignment(x) === block && weekKeyOf(x.date) === wk
      );
      const counts = new Map<string, number>();
      weekList.forEach((x) => counts.set(x.teacherId!, (counts.get(x.teacherId!) || 0) + 1));
      const donors = Array.from(counts.keys()).filter((id) => (counts.get(id) || 0) >= 2);
      const recipients = Array.from(counts.keys()).filter((id) => (counts.get(id) || 0) === 1);

      for (const donorId of donors) {
        if (fixed) break;
        const donorT = teacherMap.get(donorId);
        const pastDoubleDonor = donorT?.totalPastDoubleDuties || 0;
        const donorDuties = weekList.filter((x) => x.teacherId === donorId);
        for (const d of donorDuties) {
          if (fixed) break;
          for (const uId of recipients) {
            if (uId === donorId) continue;
            const recT = teacherMap.get(uId);
            if (recT?.doubleDutyExempt) continue;
            const pastDoubleRec = recT?.totalPastDoubleDuties || 0;
            if (pastDoubleRec > pastDoubleDonor) continue;
            if (pastDoubleRec === pastDoubleDonor && fifoRankOf(uId) > fifoRankOf(donorId) && fifoRankOf(donorId) > 0) continue;
            if (assignments.some((x) => x.teacherId === uId && x.date === d.date && x.id !== d.id))
              continue;
            if (!donorKeepsAvailable(donorId, d)) continue;
            if (!canTeacherTake(uId, d)) continue;

            const snap = snapshot(d);
            assignTeacher(uId, d);
            realignTwoAreaBlocks(assignments, teacherMap, areas, savedPlans);
            if (blockRotationViolationsOf(assignments, block) === 0) {
              fixed = true;
              break;
            }
            restore(d, snap);
          }
        }
      }
    }

    // (B) TAKAS — aynı hafta içinde iki öğretmen birer nöbetini değişir (sayılar korunur)
    if (!fixed) {
      for (const wk of allWeekKeys) {
        if (fixed) break;
        const weekList = assignments.filter(
          (x) => movable(x) && blockOfAssignment(x) === block && weekKeyOf(x.date) === wk
        );
        for (let i = 0; i < weekList.length && !fixed; i += 1) {
          for (let j = 0; j < weekList.length && !fixed; j += 1) {
            const a = weekList[i];
            const b = weekList[j];
            if (a.id === b.id || a.teacherId === b.teacherId) continue;
            if (!a.teacherId || !b.teacherId) continue;
            if (assignments.some((x) => x.teacherId === a.teacherId && x.date === b.date && x.id !== b.id))
              continue;
            if (assignments.some((x) => x.teacherId === b.teacherId && x.date === a.date && x.id !== a.id))
              continue;
            if (!canTeacherTake(a.teacherId, b, a.id)) continue;
            if (!canTeacherTake(b.teacherId, a, b.id)) continue;

            const snapA = snapshot(a);
            const snapB = snapshot(b);
            swap(a, b);
            realignTwoAreaBlocks(assignments, teacherMap, areas, savedPlans);
            if (blockRotationViolationsOf(assignments, block) === 0) {
              fixed = true;
              break;
            }
            restore(a, snapA);
            restore(b, snapB);
          }
        }
      }
    }
  }

  debugRot('2d-2 son çare');

  // 3) ÇİFT NÖBET ROTASYONU (ADALET 2. KURAL)
  // ---------------------------------------
  // KESİN: Çift nöbetler DÖNERLİ dağıtılır.
  //  - Aynı öğretmene ÜST ÜSTE İKİ HAFTA çift nöbet yazılmaz.
  //  - Çift nöbet sayısı dengeli tutulur (bir kişi 3 alırken başkası 0'da kalmaz).
  // Fazla nöbet, o hafta TEK nöbeti olan ve geçen/gelecek hafta çift nöbeti olmayan bir
  // öğretmene devredilir. Devir yalnızca alan rotasyonu (A-B-A-B) bozulmuyorsa uygulanır ve
  // tek alanlı 2 kişilik birimlerde (çift nöbet matematiksel zorunluluk) DOKUNULMAZ.
  {
    const weekKeysAll = Array.from(new Set(assignments.map((a) => weekKeyOf(a.date)))).sort();

    const computeDoubled = (): Map<string, Set<string>> => {
      const out = new Map<string, Set<string>>();
      for (const wk of weekKeysAll) {
        const counts = new Map<string, number>();
        assignments.forEach((a) => {
          if (!a.teacherId || weekKeyOf(a.date) !== wk) return;
          counts.set(a.teacherId, (counts.get(a.teacherId) || 0) + 1);
        });
        const set = new Set<string>();
        counts.forEach((c, id) => {
          if (c >= 2) set.add(id);
        });
        out.set(wk, set);
      }
      return out;
    };

    let doubledMap = computeDoubled();
    const doubleTotal = new Map<string, number>();
    doubledMap.forEach((set) => set.forEach((id) => doubleTotal.set(id, (doubleTotal.get(id) || 0) + 1)));

    /**
     * ÇİFT NÖBET KUYRUĞU (FIFO) — KESİN KURAL
     * ----------------------------------------
     * Her öğretmenin EN SON çift nöbet tarihi tutulur. Sıra bu tarihe göredir: hiç tutmamış
     * en önde, en son tutan en sonda. Böylece "herkes turunu tamamlamadan kimseye ikinci çift
     * nöbet gelmez" kuralı sağlanır ve Ekim'de çift nöbet tutan Kasım'da sona düşer.
     */

    /** Bu planda, verilen haftadan ÖNCE çift nöbet almış mı? */
    const doubledBefore = (id: string, wk: string): boolean => {
      for (const w of weekKeysAll) {
        if (w >= wk) break;
        if ((doubledMap.get(w) || new Set<string>()).has(id)) return true;
      }
      return false;
    };

    /**
     * Öğretmen ÇİFT NÖBET alabilir mi? Haftada 2 nöbet, aralarında en az 1 gün boşluk olacak
     * şekilde iki uygun gün gerektirir (Pazartesi+Cuma birlikte yasak).
     */
    const canTakeDouble = (t: Teacher): boolean => canTakeDoubleByAvailability(t, !!t.doubleDutyExempt);

    /**
     * FIFO KİLİDİ: bir birimde HİÇ çift nöbet almamış (geçmiş + bu plan) öğretmen varsa,
     * çift nöbeti zaten almış birine İKİNCİ TUR verilemez.
     */
    const staffWithoutDouble = (block: string, wk: string): boolean =>
      teachers.some(
        (t) =>
          t.active &&
          t.role !== 'Müdür Yardımcısı' &&
          teacherBlock(t) === block &&
          canTakeDouble(t) &&
          !lastDoubleSeen.has(t.id) &&
          !doubledBefore(t.id, wk)
      );

    const staffWithoutDoubleInPlan = (block: string): boolean =>
      teachers.some(
        (t) =>
          t.active &&
          t.role !== 'Müdür Yardımcısı' &&
          teacherBlock(t) === block &&
          canTakeDouble(t) &&
          (doubleTotal.get(t.id) || 0) === 0
      );

    const blockMinDouble = (block: string): number => {
      const ids = teachers.filter(
        (t) => t.active && t.role !== 'Müdür Yardımcısı' && teacherBlock(t) === block && canTakeDouble(t)
      );
      if (ids.length === 0) return 0;
      return Math.min(...ids.map((t) => doubleTotal.get(t.id) || 0));
    };

    for (let pass = 0; pass < 3; pass += 1) {
      let changedAny = false;
      doubledMap = computeDoubled();

      for (let wi = 0; wi < weekKeysAll.length; wi += 1) {
        const wk = weekKeysAll[wi];
        const doubledHere = doubledMap.get(wk);
        if (!doubledHere || doubledHere.size === 0) continue;

        const prevDoubled =
          wi > 0
            ? doubledMap.get(weekKeysAll[wi - 1]) || new Set<string>()
            : prevPlanDoubleTeachers;
        const nextDoubled =
          wi + 1 < weekKeysAll.length
            ? doubledMap.get(weekKeysAll[wi + 1]) || new Set<string>()
            : new Set<string>();

        for (const badId of Array.from(doubledHere)) {
          const tBad = teacherMap.get(badId);
          if (!tBad) continue;
          const block = teacherBlock(tBad);
          if ((areasPerBlock.get(block)?.size || 0) < 2) continue; // tek alanlı birim: zorunlu

          // Alıcı: aynı birim, bu hafta TAM 1 nöbeti olan, geçen/gelecek hafta çift nöbeti olmayan
          const badCount = doubleTotal.get(badId) || 0;
          const isConsecutive = prevDoubled.has(badId);
          const tooMany = badCount >= blockMinDouble(block) + 2;

          const recipients = Array.from(
            new Set(
              assignments
                .filter((a) => weekKeyOf(a.date) === wk && !!a.teacherId)
                .map((a) => a.teacherId as string)
            )
          )
            .filter((id) => id !== badId)
            .filter((id) => {
              const t = teacherMap.get(id);
              if (!t || teacherBlock(t) !== block) return false;
              if (!canTakeDouble(t)) return false;
              if (prevDoubled.has(id) || nextDoubled.has(id)) return false;
              // FIFO: üst üste çift nöbet (isConsecutive) veya aşırı yük (tooMany) yoksa
              // geçmiş çift ve FIFO kuyruğu sıkı korunur.
              if (!isConsecutive && !tooMany) {
                if (staffWithoutDouble(block, wk) && (lastDoubleSeen.has(id) || doubledBefore(id, wk)))
                  return false;
                if (staffWithoutDoubleInPlan(block) && (doubleTotal.get(id) || 0) > 0)
                  return false;
                if ((t.totalPastDoubleDuties || 0) > (tBad.totalPastDoubleDuties || 0)) return false;
                if (fifoRankOf(id) > fifoRankOf(badId) && fifoRankOf(badId) > 0) return false;
              }
              // Kümülatif nöbet dengesini bozan devir yapılamaz (üst üste çift nöbet onarımında esner)
              if (!isConsecutive && createsUnfairSpreadInBlock(id, badId, block)) return false;
              const cnt = assignments.filter(
                (a) => a.teacherId === id && weekKeyOf(a.date) === wk
              ).length;
              return cnt === 1;
            })
            .sort((a, b) => {
              // 1) Planda henüz hiç çift nöbet tutmamış olanlar en önde (0 < 1 < 2)
              const countA = doubleTotal.get(a) || 0;
              const countB = doubleTotal.get(b) || 0;
              if (countA !== countB) return countA - countB;
              // 2) Toplam geçmiş çift nöbet sayısı (az olan önde)
              const tA = teacherMap.get(a);
              const tB = teacherMap.get(b);
              const pastA = tA?.totalPastDoubleDuties || 0;
              const pastB = tB?.totalPastDoubleDuties || 0;
              if (pastA !== pastB) return pastA - pastB;
              // 3) FIFO KUYRUĞU: en erken/ hiç çift nöbet tutmamış önde, en son tutan sonda.
              const fa = fifoRankOf(a);
              const fb = fifoRankOf(b);
              if (fa !== fb) return fa - fb;
              // 4) Eşitlik durumunda sınıf seviyesi hiyerarşisi (4 -> 3 -> 2 -> 1)
              if (tA && tB && block === 'İlkokul') {
                const gA = getGradeLevel(tA);
                const gB = getGradeLevel(tB);
                if (gA !== gB) return gB - gA;
              }
              return 0;
            });

          // Kuyruk sırası denetimi (FIFO): bu hafta çift nöbet sırası gelmiş daha eski bir öğretmen
          // varken badId sırayı atlayıp öne geçmişse devredilir.
          const bestCandidate = recipients[0];
          const isOutOfTurn =
            !!bestCandidate &&
            !createsUnfairSpreadInBlock(bestCandidate, badId, block) &&
            (
              (doubleTotal.get(bestCandidate) || 0) < badCount ||
              ((teacherMap.get(bestCandidate)?.totalPastDoubleDuties || 0) < (tBad.totalPastDoubleDuties || 0)) ||
              ((doubleTotal.get(bestCandidate) || 0) === badCount &&
               (teacherMap.get(bestCandidate)?.totalPastDoubleDuties || 0) === (tBad.totalPastDoubleDuties || 0) &&
               fifoRankOf(bestCandidate) < fifoRankOf(badId))
            );

          if (!isConsecutive && !tooMany && !isOutOfTurn) continue; // sırası gelmiş, sorun yok

          const badDuties = assignments.filter(
            (a) => a.teacherId === badId && weekKeyOf(a.date) === wk && movable(a)
          );
          if (badDuties.length < 2) continue;

          // Aday devirler arasında en iyisini seç:
          //  - öncelik: alan rotasyonunu BOZMAYAN (newV <= curBlockV)
          //  - tek alternatif varsa: en fazla 1 artıran (newV <= curBlockV + 1)
          // Çift nöbet adaleti (kullanıcının KESİN kuralı) için küçük bir esneme tanınır; ardından
          // alan yerleşimi yeniden tazelenir.
          const curBlockV = blockRotationViolationsOf(assignments, block);
          let strict: { uId: string; d: DutyAssignment } | null = null;
          let strictV = Number.MAX_SAFE_INTEGER;
          let relaxed: { uId: string; d: DutyAssignment } | null = null;
          let relaxedV = Number.MAX_SAFE_INTEGER;
          let done = false;

          for (const uId of recipients) {
            if (strict && strictV === 0) break;
            const uTeacher = teacherMap.get(uId);
            if (!uTeacher) continue;
            for (const d of badDuties) {
              if (assignments.some((x) => x.teacherId === uId && x.date === d.date && x.id !== d.id)) {
                continue;
              }
              if (!donorKeepsAvailable(badId, d)) {
                continue;
              }
              if (!canTeacherTake(uId, d)) {
                continue;
              }
              if (!spacingOk(uId, d, assignments)) {
                continue;
              }
              if (createsUnfairSpreadInBlock(uId, badId, block)) {
                continue;
              }

              const newV = moveBlockViolations((list) => {
                const target = list.find((x) => x.id === d.id);
                if (!target) return;
                target.teacherId = uId;
                target.teacherName = uTeacher.name;
                target.teacherRole = uTeacher.role;
              }, block);

              if (newV <= curBlockV && newV < strictV) {
                strict = { uId, d };
                strictV = newV;
              } else if (newV <= curBlockV + 1 && newV < relaxedV) {
                relaxed = { uId, d };
                relaxedV = newV;
              }
              if (strictV === 0) break;
            }
          }

          let swapTransferPlan: { uId: string; swapA: DutyAssignment; swapB: DutyAssignment; transferD: DutyAssignment } | null = null;

          if (!strict && (isConsecutive || isOutOfTurn || tooMany)) {
            // 2-ADIMLI AYNI HAFTA TAKAS + DEVİR (Intra-week Swap + Transfer)
            // Doğrudan devir alan rotasyonu veya gün çakışması yüzünden tıkandıysa:
            // badId'nin bir nöbetini uId'nin mevcut nöbetiyle takas et, ardından badId'nin kalan diğer nöbetini uId'ye devret.
            for (const uId of recipients) {
              const uTeacher = teacherMap.get(uId);
              if (!uTeacher) continue;
              if (!isConsecutive && createsUnfairSpreadInBlock(uId, badId, block)) continue;
              const uDuties = assignments.filter((a) => a.teacherId === uId && weekKeyOf(a.date) === wk && movable(a));
              if (uDuties.length !== 1) continue;
              const uDuty = uDuties[0];

              for (let i = 0; i < badDuties.length; i += 1) {
                const swapD = badDuties[i];
                const transferD = badDuties[1 - i];
                if (!swapD || !transferD) continue;

                if (!canTeacherTake(uId, swapD, uDuty.id) || !canTeacherTake(badId, uDuty, swapD.id)) continue;
                if (!canTeacherTake(uId, transferD)) continue;

                const snapSwapD = snapshot(swapD);
                const snapUDuty = snapshot(uDuty);
                const snapTransferD = snapshot(transferD);

                swap(swapD, uDuty);
                assignTeacher(uId, transferD);

                const list = assignments.filter((a) => movable(a) && blockOfAssignment(a) === block);
                const badSpacing = !spacingOk(badId, uDuty, list);
                const uSpacing = !spacingOk(uId, swapD, list) || !spacingOk(uId, transferD, list);

                restore(swapD, snapSwapD);
                restore(uDuty, snapUDuty);
                restore(transferD, snapTransferD);

                if (!badSpacing && !uSpacing) {
                  swapTransferPlan = { uId, swapA: swapD, swapB: uDuty, transferD };
                  break;
                }
              }
              if (swapTransferPlan) break;
            }
          }

          if (strict) {
            const uTeacher = teacherMap.get(strict.uId);
            if (uTeacher) {
              assignTeacher(strict.uId, strict.d);
              doubleTotal.set(badId, Math.max(0, badCount - 1));
              doubleTotal.set(strict.uId, (doubleTotal.get(strict.uId) || 0) + 1);
              changedAny = true;
              done = true;
            }
          } else if (swapTransferPlan) {
            swap(swapTransferPlan.swapA, swapTransferPlan.swapB);
            assignTeacher(swapTransferPlan.uId, swapTransferPlan.transferD);
            doubleTotal.set(badId, Math.max(0, badCount - 1));
            doubleTotal.set(swapTransferPlan.uId, (doubleTotal.get(swapTransferPlan.uId) || 0) + 1);
            changedAny = true;
            done = true;
          } else if (relaxed) {
            const uTeacher = teacherMap.get(relaxed.uId);
            if (uTeacher) {
              assignTeacher(relaxed.uId, relaxed.d);
              doubleTotal.set(badId, Math.max(0, badCount - 1));
              doubleTotal.set(relaxed.uId, (doubleTotal.get(relaxed.uId) || 0) + 1);
              changedAny = true;
              done = true;
            }
          }

          if (done) {
            doubledMap = computeDoubled();
          }
        }
      }

      if (!changedAny) break;
    }

    // 3c) ÇİFT NÖBET FIFO DÜZELTMESİ — KESİN SIRA KURALI
    // ---------------------------------------------------
    // Haftalar KRONOLOJİKTİR. Bir haftada çift nöbeti ZATEN ALMIŞ bir öğretmen varken, aynı
    // birimde HİÇ çift nöbet almamış öğretmen varsa, fazla nöbet o öğretmene devredilir.
    // Böylece Ekim'de en son çift nöbet tutan Kasım'da sona düşer ve "herkes turunu
    // tamamlamadan ikinci tur gelmez" kuralı sağlanır. Gün/alan değişebilir; SAYILAR değişmez.
    for (const block of twoAreaBlocks) {
      const staff = teachers.filter(
        (t) => t.active && t.role !== 'Müdür Yardımcısı' && teacherBlock(t) === block
      );
      if (staff.length < 3) continue;

      const firstDate =
        assignments
          .map((a) => a.date)
          .filter(Boolean)
          .sort()[0] || '';

      /** Geçmiş YAYINLANMIŞ planlarda çift nöbet almış öğretmenler (hafta bazında). */
      const hadDouble = new Set<string>();
      (savedPlans || [])
        .filter((p) => !p.status || p.status === 'published')
        .forEach((p) => {
          const perWeek = new Map<string, Map<string, number>>();
          (p.assignments || []).forEach((a) => {
            if (!a.teacherId || a.teacherId === 'unassigned' || !a.date) return;
            if (firstDate && a.date >= firstDate) return;
            if (blockOfAssignment(a) !== block) return;
            const wk = weekKeyOf(a.date);
            if (!perWeek.has(wk)) perWeek.set(wk, new Map());
            const m = perWeek.get(wk) as Map<string, number>;
            m.set(a.teacherId, (m.get(a.teacherId) || 0) + 1);
          });
          perWeek.forEach((m) =>
            m.forEach((c, id) => {
              if (c >= 2) hadDouble.add(id);
            })
          );
        });

      const blockWeekKeys = Array.from(
        new Set(
          assignments
            .filter(
              (a) =>
                blockOfAssignment(a) === block && !!a.teacherId && a.teacherId !== 'unassigned'
            )
            .map((a) => weekKeyOf(a.date))
        )
      ).sort();

      for (const wk of blockWeekKeys) {
        for (let guard = 0; guard < 12; guard += 1) {
          const weekList = assignments.filter(
            (a) => blockOfAssignment(a) === block && weekKeyOf(a.date) === wk
          );
          const counts = new Map<string, number>();
          weekList.forEach((a) =>
            counts.set(a.teacherId as string, (counts.get(a.teacherId as string) || 0) + 1)
          );

          const repeats = Array.from(counts.entries())
            .filter(([id, c]) => c >= 2 && hadDouble.has(id))
            .map(([id]) => id);
          const allWksR = Array.from(
            new Set(assignments.map((a) => (a.date ? weekKeyOf(a.date) : '')).filter(Boolean))
          ).sort();
          const wkIdxR = allWksR.indexOf(wk);
          const hasAdjR = (tid: string): boolean => {
            if (wkIdxR === 0 && prevPlanDoubleTeachers?.has(tid)) return true;
            if (wkIdxR > 0) {
              const pWk = allWksR[wkIdxR - 1];
              if (assignments.filter((a) => a.teacherId === tid && weekKeyOf(a.date) === pWk).length >= 2)
                return true;
            }
            if (wkIdxR >= 0 && wkIdxR + 1 < allWksR.length) {
              const nWk = allWksR[wkIdxR + 1];
              if (assignments.filter((a) => a.teacherId === tid && weekKeyOf(a.date) === nWk).length >= 2)
                return true;
            }
            return false;
          };
          const uncovered = staff
            .filter((t) => !hadDouble.has(t.id) && canTakeDouble(t) && !hasAdjR(t.id))
            .sort(
              (x, y) =>
                (counts.get(x.id) || 0) - (counts.get(y.id) || 0) ||
                (x.totalPastDuties || 0) - (y.totalPastDuties || 0)
            );
          if (repeats.length === 0 || uncovered.length === 0) break;

          let moved = false;
          for (const badId of repeats) {
            const badDuties = assignments.filter(
              (a) =>
                a.teacherId === badId &&
                weekKeyOf(a.date) === wk &&
                movable(a) &&
                blockOfAssignment(a) === block
            );
            for (const u of uncovered) {
              for (const d of badDuties) {
                if (assignments.some((x) => x.teacherId === u.id && x.date === d.date && x.id !== d.id))
                  continue;
                if (!donorKeepsAvailable(badId, d)) continue;
                if (!canTeacherTake(u.id, d)) continue;
                if (!spacingOk(u.id, d, assignments)) continue;
                if (createsUnfairSpreadInBlock(u.id, badId, block)) continue;

                const before = blockRotationViolationsOf(assignments, block);
                const snapD = snapshot(d);
                const uTeacher = teacherMap.get(u.id);
                if (!uTeacher) continue;
                d.teacherId = u.id;
                d.teacherName = uTeacher.name;
                d.teacherRole = uTeacher.role;
                d.explanation = undefined;
                if (blockRotationViolationsOf(assignments, block) > before) {
                  restore(d, snapD);
                  continue;
                }
                hadDouble.add(u.id);
                doubleTotal.set(badId, Math.max(0, (doubleTotal.get(badId) || 1) - 1));
                doubleTotal.set(u.id, (doubleTotal.get(u.id) || 0) + 1);
                moved = true;
                break;
              }
              if (moved) break;
            }
            if (moved) break;
          }
          if (!moved) break;
        }
        // O hafta çift nöbet alanlar artık "tur yaptı" sayılır.
        assignments
          .filter((a) => blockOfAssignment(a) === block && weekKeyOf(a.date) === wk)
          .forEach((a) => {
            const c = assignments.filter(
              (x) =>
                x.teacherId === a.teacherId &&
                blockOfAssignment(x) === block &&
                weekKeyOf(x.date) === wk
            ).length;
            if (c >= 2 && a.teacherId) hadDouble.add(a.teacherId);
          });
      }
    }
  }

  debugRot('3 çift nöbet');

  // 3b) ÇİFT NÖBET DEVRİ SONRASI ALAN TEMİZLİĞİ
  // Çift nöbet devirleri öğretmen↔tarih yapısını değiştirdiği için alan rotasyonu yeniden
  // bozulmuş olabilir. Burada yalnızca AYNI HAFTA içinde YÜK-NÖTR TAKAS yapılır: her
  // öğretmenin haftalık nöbet sayısı — dolayısıyla ÇİFT NÖBET ROTASYONU — birebir korunur.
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

    outerAfter: for (const badId of problematic) {
      const badAssignments = assignments.filter((a) => a.teacherId === badId && movable(a));

      for (const a of badAssignments) {
        const wk = weekKeyOf(a.date);
        const candidates = assignments.filter(
          (b) =>
            b.id !== a.id && movable(b) && b.teacherId !== badId && weekKeyOf(b.date) === wk
        );

        for (const b of candidates) {
          const otherId = b.teacherId as string;
          const aTeacher = teacherMap.get(badId);
          const bTeacher = teacherMap.get(otherId);
          if (!aTeacher || !bTeacher) continue;
          if (teacherBlock(aTeacher) !== teacherBlock(bTeacher)) continue;
          if (!canTeacherTake(badId, b, a.id)) continue;
          if (!canTeacherTake(otherId, a, b.id)) continue;

          const before = teacherScore(badId) + teacherScore(otherId);
          const snapA = snapshot(a);
          const snapB = snapshot(b);
          swap(a, b);
          const after = teacherScore(badId) + teacherScore(otherId);

          if (after < before) {
            applied = true;
            break outerAfter;
          }

          restore(a, snapA);
          restore(b, snapB);
        }
      }
    }

    if (!applied) break;
  }

  debugRot('3b alan temizliği');

  // 4) SON TEMİZLİK: çift nöbet devirleri yeni bir parite çelişkisi doğurmuşsa alan
  //    rotasyonu yeniden onarılır. Bu onarımda çift nöbet rotasyonunu bozan devirler
  //    ELENİR (`createsConsecutiveDouble`) → iki kesin kural birlikte korunur.
  for (let round = 0; round < 6; round += 1) {
    let changed = false;
    for (const block of twoAreaBlocks) {
      if (tryParityFix(block)) changed = true;
    }
    realignTwoAreaBlocks(assignments, teacherMap, areas, savedPlans);
    if (!changed) break;
  }

  debugRot('4 son temizlik');

  // 4b) KESİN AYNI-HAFTA ALAN TEKRARI TEMİZLİĞİ (G7 / G8):
  // Aynı haftada bir öğretmenin 2 Bahçe (veya 2 Kat) görevi varsa, o günkü eşdeğer alanla takas edilir.
  for (const block of twoAreaBlocks) {
    const blockAreas = areas.filter((a) => areaBlockOf(a) === block);
    if (blockAreas.length !== 2) continue;
    const [a1, a2] = blockAreas;

    const allWks = Array.from(new Set(assignments.map((a) => weekKeyOf(a.date))));
    for (const wk of allWks) {
      const wkDuties = assignments.filter(
        (a) => movable(a) && blockOfAssignment(a) === block && weekKeyOf(a.date) === wk
      );
      const byTeacher = new Map<string, DutyAssignment[]>();
      wkDuties.forEach((a) => {
        if (a.teacherId) byTeacher.set(a.teacherId, [...(byTeacher.get(a.teacherId) || []), a]);
      });

      byTeacher.forEach((duties, tId) => {
        if (duties.length < 2) return;
        const a1Count = duties.filter((d) => d.areaId === a1.id).length;
        const a2Count = duties.filter((d) => d.areaId === a2.id).length;
        if (a1Count >= 2 || a2Count >= 2) {
          const repeatAreaId = a1Count >= 2 ? a1.id : a2.id;
          const otherArea = a1Count >= 2 ? a2 : a1;
          const repeatDuties = duties.filter((d) => d.areaId === repeatAreaId);

          for (const repD of repeatDuties) {
            const peer = wkDuties.find(
              (x) => x.date === repD.date && x.areaId === otherArea.id && x.teacherId !== tId && movable(x)
            );
            if (!peer || !peer.teacherId) continue;
            const repArea = areaMap.get(repD.areaId);
            repD.areaId = otherArea.id;
            repD.areaName = otherArea.name;
            repD.areaBlock = otherArea.block;
            repD.areaDifficulty = otherArea.difficultyWeight || 1;

            if (repArea) {
              peer.areaId = repArea.id;
              peer.areaName = repArea.name;
              peer.areaBlock = repArea.block;
              peer.areaDifficulty = repArea.difficultyWeight || 1;
            }
            break;
          }
        }
      });
    }
  }

  // 4c) İKİ ALANLI BİRİMLER — HAFTA HAFTA "GÜN + ALAN" BİRLİKTE ÇÖZÜMÜ (KESİN A-B-A-B)
  // ----------------------------------------------------------------------------------
  // NEDEN GEREKLİ: Yukarıdaki fazlar önce "kim hangi gün" yapısını sabitler, sonra alanları
  // yerleştirmeye çalışır. Alanların dönüşümlü olması (Bahçe→Kat→Bahçe) her öğretmenin
  // İLK alanını seçtiğiniz an geri kalanını kilitler; aynı gün iki öğretmen "biri Bahçe biri
  // Kat" olmak zorunda olduğundan bu zincirler halka oluşturup çelişebilir (parite). Yapı sabit
  // olduğu sürece HİÇBİR alan dağıtımı o çelişkiyi çözemez — Kasım 2026'da tam olarak bu oldu.
  //
  // Çözüm: yapıyı HAFTA İÇİNDE yeniden kur. Her öğretmenin o haftaki nöbet SAYISI, her günün
  // alan dağılımı (1 Bahçe + 1 Kat) ve kilitli hücreler KORUNUR; yalnızca "hangi öğretmen
  // hangi gün + hangi alan" birlikte seçilir. Böylece adalet, haftalık kapsama ve çift nöbet
  // deseni değişmez; yalnızca rotasyon çelişkisi ortadan kalkar.
  const rebuildTwoAreaWeeks = (block: string, seed: number): void => {
    const blockAreaIds = Array.from(areasPerBlock.get(block) || []);
    if (blockAreaIds.length !== 2) return;

    const slots = assignments.filter(
      (a) =>
        blockOfAssignment(a) === block &&
        !a.manuallyCleared &&
        !!a.teacherId &&
        a.teacherId !== 'unassigned'
    );
    if (slots.length === 0) return;

    const dates = Array.from(new Set(slots.map((a) => a.date))).sort();
    if (dates.length === 0) return;

    const slotsOfDate = new Map<string, DutyAssignment[]>();
    dates.forEach((d) => {
      slotsOfDate.set(
        d,
        slots
          .filter((a) => a.date === d)
          .sort((x, y) => (x.areaId < y.areaId ? -1 : x.areaId > y.areaId ? 1 : 0))
      );
    });

    // Yalnızca "günde 2 yuva + 2 FARKLI alan" yapısına dokunulur (alan dengesi korunur).
    for (const [, list] of slotsOfDate) {
      if (list.length !== 2) return;
      if (list[0].areaId === list[1].areaId) return;
    }

    const weeks = Array.from(new Set(dates.map((d) => weekKeyOf(d)))).sort();

    // Haftalık hedef: öğretmen → o haftaki nöbet sayısı (AYNEN korunur).
    const weekTarget = new Map<string, Map<string, number>>();
    weeks.forEach((wk) => {
      const m = new Map<string, number>();
      slots
        .filter((a) => weekKeyOf(a.date) === wk)
        .forEach((a) => m.set(a.teacherId as string, (m.get(a.teacherId as string) || 0) + 1));
      weekTarget.set(wk, m);
    });

    // Plan öncesi son nöbet (alan + tarih): zincir oradan devam eder.
    const seedArea = new Map<string, string>();
    const seedDate = new Map<string, string>();
    if (savedPlans && savedPlans.length > 0) {
      const firstDate = dates[0];
      const past = savedPlans
        .filter((p) => !p.status || p.status === 'published')
        .flatMap((p) => p.assignments || [])
        .filter(
          (a) =>
            !!a.teacherId &&
            a.teacherId !== 'unassigned' &&
            !!a.date &&
            a.date < firstDate &&
            blockOfAssignment(a) === block
        )
        .sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
      past.forEach((a) => {
        seedArea.set(a.teacherId as string, a.areaId);
        seedDate.set(a.teacherId as string, a.date);
      });
    }

    const rng = mulberry32(0x9e3779b1 ^ (seed * 2654435761));
    const shuffle = <T>(arr: T[]): T[] => {
      const out = arr.slice();
      for (let i = out.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rng() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    };

    const blockStaff = teachers.filter(
      (t) => t.active && t.role !== 'Müdür Yardımcısı' && teacherBlockOf(t.id) === block
    );

    const hardOk = (tid: string, date: string, chain?: Chain): boolean => {
      const t = teacherMap.get(tid);
      if (!t || !t.active) return false;
      const dow = dayOfWeekOf(date);
      if (t.availability?.[dow] === 'unavailable') return false;
      if (t.leaves?.some((l) => date >= l.startDate && date <= l.endDate)) return false;
      // KESİN KURAL: kısıtlı güne ancak O HAFTA daha önce TAM MÜSAİT bir güne nöbet
      // yazılmışsa ikinci ayak olarak yazılabilir.
      if (dayAvailabilityOf(t, dow) === 'restricted') {
        const ld = chain?.date.get(tid);
        if (
          !ld ||
          weekKeyOf(ld) !== weekKeyOf(date) ||
          dayAvailabilityOf(t, dayOfWeekOf(ld)) !== 'available'
        ) {
          return false;
        }
      }
      return true;
    };

    type Chain = { area: Map<string, string>; date: Map<string, string> };
    type WeekSolution = { chosen: Map<DutyAssignment, string>; chain: Chain };

    const cloneChain = (c: Chain): Chain => ({ area: new Map(c.area), date: new Map(c.date) });

    const fits = (chain: Chain, tid: string, date: string, areaId: string): boolean => {
      if (!hardOk(tid, date, chain)) return false;
      const ld = chain.date.get(tid);
      if (ld) {
        const diff = Math.round((dateMs(date) - dateMs(ld)) / DAY_MS);
        if (diff <= 1) return false;
      }
      if (chain.area.get(tid) === areaId) return false;
      const wkMonday = chain.date.get(`${tid}|mon|${weekKeyOf(date)}`);
      if (dayOfWeekOf(date) === 5 && wkMonday) return false;
      return true;
    };

    /**
     * Aylık toplam (geçmiş + bu plan) — kısa haftada "kim nöbet alabilir" esnekliği için.
     */
    const monthlyOf = new Map<string, number>();
    blockStaff.forEach((t) => {
      const cur = assignments.filter((a) => a.teacherId === t.id && blockOfAssignment(a) === block).length;
      monthlyOf.set(t.id, (t.totalPastDuties || 0) + cur);
    });
    const monthlyTotal = (id: string) => monthlyOf.get(id) || 0;
    const monthlyMax = Math.max(0, ...blockStaff.map((t) => monthlyTotal(t.id)));

    /**
     * Bir hafta için EN FAZLA `limit` farklı geçerli çözüm üretir.
     * Hafta sınırında "zincir" (öğretmenin son alanı) sıfırlanmadığı için, sonraki hafta
     * çözülemezse bir önceki haftanın ALTERNATİF çözümüne geri dönülebilir (hafta-üstü geri izleme).
     */
    const solveWeek = (wk: string, start: Chain, limit: number, relax = false): WeekSolution[] => {
      const weekDates = dates.filter((d) => weekKeyOf(d) === wk);
      const baseTarget = weekTarget.get(wk) || new Map<string, number>();
      // KISA HAFTA: yuva sayısı kadrodan azsa, o hafta kimin nöbet alacağı esnektir.
      // (Adalet korunur: yalnızca aylık toplamı düşük öğretmenlere izin verilir.)
      const target = new Map(baseTarget);
      if (relax) {
        blockStaff.forEach((t) => {
          if ((target.get(t.id) || 0) > 0) return;
          if (monthlyTotal(t.id) < monthlyMax) target.set(t.id, 1);
        });
      }
      const exact = !relax;
      const out: WeekSolution[] = [];

      const dfs = (di: number, chain: Chain, chosen: Map<DutyAssignment, string>, used: Map<string, number>): void => {
        if (out.length >= limit) return;
        if (di === weekDates.length) {
          for (const [tid, want] of baseTarget) {
            if (exact) {
              if ((used.get(tid) || 0) !== want) return;
            } else if ((used.get(tid) || 0) > want && (baseTarget.get(tid) || 0) > 0) return;
          }
          for (const t of blockStaff) if (!target.has(t.id) && (used.get(t.id) || 0) > 0) return;
          out.push({ chosen: new Map(chosen), chain: cloneChain(chain) });
          return;
        }

        const date = weekDates[di];
        const daySlots = slotsOfDate.get(date) as DutyAssignment[];
        const locked = daySlots.filter((a) => !movable(a));
        const free = daySlots.filter((a) => movable(a));

        const cands = shuffle(
          blockStaff.filter((t) => (target.get(t.id) || 0) - (used.get(t.id) || 0) > 0)
        ).map((t) => t.id);

        const tryDay = (picked: string[]): void => {
          const nextChain = cloneChain(chain);
          const nextChosen = new Map(chosen);
          const nextUsed = new Map(used);
          const apply = (slot: DutyAssignment, tid: string) => {
            nextChosen.set(slot, tid);
            nextChain.date.set(tid, slot.date);
            nextChain.area.set(tid, slot.areaId);
            if (dayOfWeekOf(slot.date) === 1) nextChain.date.set(`${tid}|mon|${weekKeyOf(slot.date)}`, slot.date);
            nextUsed.set(tid, (nextUsed.get(tid) || 0) + 1);
          };
          for (const a of locked) {
            const tid = a.teacherId as string;
            if (picked.includes(tid) || !fits(nextChain, tid, date, a.areaId)) return;
            apply(a, tid);
          }
          for (let i = 0; i < free.length; i += 1) {
            const tid = picked[i];
            if (!tid || !fits(nextChain, tid, date, free[i].areaId)) return;
            apply(free[i], tid);
          }
          dfs(di + 1, nextChain, nextChosen, nextUsed);
        };

        if (free.length === 2) {
          for (let x = 0; x < cands.length && out.length < limit; x += 1) {
            for (let y = x + 1; y < cands.length && out.length < limit; y += 1) {
              tryDay([cands[x], cands[y]]);
              if (out.length >= limit) return;
              tryDay([cands[y], cands[x]]);
            }
          }
          return;
        }

        for (const tid of cands) {
          tryDay([tid]);
          if (out.length >= limit) return;
        }
      };

      dfs(0, cloneChain(start), new Map(), new Map());
      return out;
    };

    // HAFTA ÜSTÜ GERİ İZLEME: her hafta için alternatif çözümler denenir.
    /** Hafta çözülemezse mevcut atama korunur (veri kaybı yok); zincir ondan güncellenir. */
    const keepWeek = (wk: string, start: Chain): WeekSolution => {
      const c = cloneChain(start);
      dates
        .filter((d) => weekKeyOf(d) === wk)
        .forEach((d) => {
          (slotsOfDate.get(d) || []).forEach((a) => {
            const tid = a.teacherId as string;
            c.date.set(tid, a.date);
            c.area.set(tid, a.areaId);
            if (dayOfWeekOf(a.date) === 1) c.date.set(`${tid}|mon|${wk}`, a.date);
          });
        });
      return { chosen: new Map(), chain: c };
    };

    // SINIRLI İLERİ ARAMA + 1 ADIM GERİ İZLEME.
    // Haftalar sırayla çözülür; bir hafta hiç çözülemezse yalnızca BİR ÖNCEKİ haftanın
    // alternatif çözümleri denenir (sınırsız geri izleme üstel patlıyordu).
    const chosen = new Array<WeekSolution | null>(weeks.length).fill(null);
    const chainBefore = new Array<Chain>(weeks.length);
    let chain: Chain = { area: new Map(seedArea), date: new Map(seedDate) };

    for (let i = 0; i < weeks.length; i += 1) {
      chainBefore[i] = chain;
      const limit = i === weeks.length - 1 ? 50 : 100;
      const sols = solveWeek(weeks[i], chain, limit);

      if (sols.length > 0) {
        chosen[i] = sols[0];
        chain = sols[0].chain;
        continue;
      }

      // KISA HAFTA ESNEKLİĞİ: yuva sayısı kadrodan azsa, o hafta kimin nöbet alacağı serbesttir.
      // (Aylık toplamı düşük olanlara izin verilir; adalet bozulmaz.)
      const weekSlots = Array.from((weekTarget.get(weeks[i]) || new Map<string, number>()).values()).reduce(
        (s, v) => s + v,
        0
      );
      if (weekSlots > 0 && weekSlots < blockStaff.length) {
        const relaxed = solveWeek(weeks[i], chain, limit, true);
        if (relaxed.length > 0) {
          chosen[i] = relaxed[0];
          chain = relaxed[0].chain;
          continue;
        }
      }

      let fixed = false;
      const previous = i > 0 ? chosen[i - 1] : null;
      if (i > 0 && previous && previous.chosen.size > 0) {
        const alts = solveWeek(weeks[i - 1], chainBefore[i - 1], 30);
        for (const alt of alts) {
          const next = solveWeek(weeks[i], alt.chain, 15);
          if (next.length === 0) continue;
          chosen[i - 1] = alt;
          chosen[i] = next[0];
          chain = next[0].chain;
          fixed = true;
          break;
        }
      }

      if (!fixed) {
        chosen[i] = keepWeek(weeks[i], chain);
        chain = chosen[i]!.chain;
      }
    }

    chosen.forEach((sol) => {
      if (!sol) return;
      sol.chosen.forEach((tid, slot) => {
        const t = teacherMap.get(tid);
        slot.teacherId = tid;
        slot.teacherName = t ? t.name : slot.teacherName;
        slot.teacherRole = t ? t.role : slot.teacherRole;
      });
    });
  };

  for (const block of twoAreaBlocks) {
    if (blockRotationViolationsOf(assignments, block) === 0) continue;

    const original = assignments.map((a) => ({
      a,
      teacherId: a.teacherId,
      teacherName: a.teacherName,
      teacherRole: a.teacherRole,
      areaId: a.areaId,
      areaName: a.areaName,
      areaBlock: a.areaBlock,
      areaDifficulty: a.areaDifficulty,
    }));
    const restoreOriginal = () =>
      original.forEach((s) => {
        s.a.teacherId = s.teacherId;
        s.a.teacherName = s.teacherName;
        s.a.teacherRole = s.teacherRole;
        s.a.areaId = s.areaId;
        s.a.areaName = s.areaName;
        s.a.areaBlock = s.areaBlock;
        s.a.areaDifficulty = s.areaDifficulty;
      });

    let bestScore = blockRotationViolationsOf(assignments, block);
    let best: typeof original | null = null;

    // ADALET BEKÇİSİ: yeniden kurulum aylık yayılımı (geçmiş + bu plan) bozamaz.
    const spreadNow = (): number => {
      const staff = teachers.filter(
        (t) => t.active && t.role !== 'Müdür Yardımcısı' && teacherBlockOf(t.id) === block
      );
      if (staff.length === 0) return 0;
      const totals = staff.map(
        (t) => (t.totalPastDuties || 0) + assignments.filter((a) => a.teacherId === t.id).length
      );
      return Math.max(...totals) - Math.min(...totals);
    };
    const baseSpread = spreadNow();

    const planWeeks = new Set(assignments.map((a) => weekKeyOf(a.date))).size;
    const maxAttempts = planWeeks > 6 ? 4 : 12;
    for (let attempt = 0; attempt < maxAttempts && bestScore > 0; attempt += 1) {
      restoreOriginal();
      rebuildTwoAreaWeeks(block, attempt + 1);
      const score = blockRotationViolationsOf(assignments, block);
      if (score < bestScore && spreadNow() <= Math.max(baseSpread, 1)) {
        bestScore = score;
        best = assignments.map((a) => ({
          a,
          teacherId: a.teacherId,
          teacherName: a.teacherName,
          teacherRole: a.teacherRole,
          areaId: a.areaId,
          areaName: a.areaName,
          areaBlock: a.areaBlock,
          areaDifficulty: a.areaDifficulty,
        }));
      }
    }

    restoreOriginal();
    if (best) {
      best.forEach((s) => {
        s.a.teacherId = s.teacherId;
        s.a.teacherName = s.teacherName;
        s.a.teacherRole = s.teacherRole;
        s.a.areaId = s.areaId;
        s.a.areaName = s.areaName;
        s.a.areaBlock = s.areaBlock;
        s.a.areaDifficulty = s.areaDifficulty;
      });
    }
    debugRot(`4c ${block} yeniden kurulum (${bestScore})`);
  }

  // 5) KESİN GÜVENLİK BEKÇİSİ (INVARIANT SANITIZER):
  // Çıktıda hiçbir öğretmen, kilitli dahi olsa:
  // - Müsait olmadığı bir güne (availability === 'unavailable')
  // - İzinli olduğu tarihe
  // - Pasif olduğu duruma
  // - Kısıtlı gününe, o hafta TAM MÜSAİT bir günde başka nöbeti YOKSA
  // atanmış kalamaz. Böyle bir ihlal varsa, görev temizlenip aynı birimdeki en uygun öğretmene aktarılır.
  assignments.forEach((a) => {
    if (!a.teacherId) return;
    const t = teacherMap.get(a.teacherId);
    if (!t) return;
    const isUnavailable = t.availability?.[a.dayOfWeek] === 'unavailable';
    const hasLeave = t.leaves?.some((l) => a.date >= l.startDate && a.date <= l.endDate);
    const isRestricted = dayAvailabilityOf(t, a.dayOfWeek) === 'restricted';
    const wk = weekKeyOf(a.date);
    // Kısıtlı gün meşru mu? Öğretmenin aynı hafta içinde TAM MÜSAİT bir güne düşen
    // başka nöbeti varsa evet (çift nöbetin ikinci ayağı).
    const hasAvailableAnchor = assignments.some(
      (x) =>
        x.id !== a.id &&
        x.teacherId === t.id &&
        weekKeyOf(x.date) === wk &&
        dayAvailabilityOf(t, x.dayOfWeek) === 'available'
    );
    if (isUnavailable || hasLeave || (isRestricted && !hasAvailableAnchor)) {
      const block = teacherBlock(t);
      const eligibleSubs = teachers
        .filter((sub) => {
          if (!sub.active || sub.id === t.id) return false;
          if (teacherBlock(sub) !== block) return false;
          if (sub.availability?.[a.dayOfWeek] === 'unavailable') return false;
          if (sub.leaves?.some((l) => a.date >= l.startDate && l.endDate >= a.date)) return false;
          if (assignments.some((x) => x.teacherId === sub.id && x.date === a.date && x.id !== a.id))
            return false;
          // İkameci de kısıtlı güne tek başına düşmesin.
          if (dayAvailabilityOf(sub, a.dayOfWeek) === 'restricted') {
            const hasAnchor = assignments.some(
              (x) =>
                x.id !== a.id &&
                x.teacherId === sub.id &&
                weekKeyOf(x.date) === wk &&
                dayAvailabilityOf(sub, x.dayOfWeek) === 'available'
            );
            if (!hasAnchor) return false;
          }
          return true;
        })
        .sort((x, y) => {
          const cntX = assignments.filter((d) => d.teacherId === x.id).length;
          const cntY = assignments.filter((d) => d.teacherId === y.id).length;
          const availX = dayAvailabilityOf(x, a.dayOfWeek) === 'available' ? 0 : 1;
          const availY = dayAvailabilityOf(y, a.dayOfWeek) === 'available' ? 0 : 1;
          return availX - availY || cntX - cntY || (x.totalPastDuties || 0) - (y.totalPastDuties || 0);
        });

      if (eligibleSubs.length > 0) {
        const sub = eligibleSubs[0];
        a.teacherId = sub.id;
        a.teacherName = sub.name;
        a.teacherRole = sub.role;
        a.isLocked = false;
        a.conflictLevel = 'none';
        a.conflictReason = undefined;
      }
    }
  });

  debugRot('5 güvenlik bekçisi');

  // 5b) KAPSAMA SON KONTROLÜ: 5. güvenlik bekçisi veya önceki takaslar bir öğretmeni
  //     haftalık 0 nöbette bıraktıysa, 2+ nöbetli aynı birim öğretmeninden devralarak kurtar.
  repairWeeklyCoverage(
    assignments,
    teachers,
    teacherMap,
    teacherBlockOf,
    canTeacherTake,
    baseScore,
    prevPlanDoubleTeachers
  );

  // 5c) SON ÇİFT NÖBET ROTASYONU KİLİDİ: hiçbir onarım adımı sonrası üst üste iki hafta
  //     çift nöbet kalmamalı (alan rotasyonu gerekirse sonra tryParityFix + realignTwoAreaBlocks ile onarılır).
  {
    const allWks5c = Array.from(
      new Set(assignments.map((a) => (a.date ? weekKeyOf(a.date) : '')).filter(Boolean))
    ).sort();
    let anyFixed5c = false;
    for (let pass = 0; pass < 5; pass += 1) {
      let fixed5c = false;
      for (let wi = 0; wi < allWks5c.length; wi += 1) {
        const wk = allWks5c[wi];
        const prevSet =
          wi === 0
            ? prevPlanDoubleTeachers
            : new Set(
                Array.from(
                  assignments
                    .filter((a) => weekKeyOf(a.date) === allWks5c[wi - 1] && a.teacherId)
                    .reduce((m, a) => m.set(a.teacherId!, (m.get(a.teacherId!) || 0) + 1), new Map<string, number>())
                    .entries()
                )
                  .filter(([, c]) => c >= 2)
                  .map(([id]) => id)
              );
        const nextSet =
          wi + 1 < allWks5c.length
            ? new Set(
                Array.from(
                  assignments
                    .filter((a) => weekKeyOf(a.date) === allWks5c[wi + 1] && a.teacherId)
                    .reduce((m, a) => m.set(a.teacherId!, (m.get(a.teacherId!) || 0) + 1), new Map<string, number>())
                    .entries()
                )
                  .filter(([, c]) => c >= 2)
                  .map(([id]) => id)
              )
            : new Set<string>();

        const wkDuties = assignments.filter((a) => weekKeyOf(a.date) === wk && a.teacherId);
        const wkCounts = new Map<string, number>();
        wkDuties.forEach((a) => wkCounts.set(a.teacherId!, (wkCounts.get(a.teacherId!) || 0) + 1));

        for (const [badId, cnt] of Array.from(wkCounts.entries())) {
          if (cnt < 2 || !prevSet.has(badId)) continue;
          const tBad = teacherMap.get(badId);
          if (!tBad) continue;
          const blk = teacherBlock(tBad);
          if (isSingleAreaBlock(blk)) continue;

          const badList = wkDuties.filter((a) => a.teacherId === badId && movable(a));
          const periodCount = (id: string) => assignments.filter((a) => a.teacherId === id).length;
          const sortRecips = (a: Teacher, b: Teacher) =>
            periodCount(a.id) - periodCount(b.id) ||
            (a.totalPastDoubleDuties || 0) - (b.totalPastDoubleDuties || 0);
          const candidateTiers = [
            Array.from(wkCounts.entries())
              .filter(([id, c]) => id !== badId && c === 1 && !prevSet.has(id) && !nextSet.has(id))
              .map(([id]) => teacherMap.get(id)!)
              .filter((t) => !!t && !t.doubleDutyExempt && teacherBlock(t) === blk && canTakeDoubleByAvailability(t, false))
              .sort(sortRecips),
            Array.from(wkCounts.entries())
              .filter(([id, c]) => id !== badId && c === 1 && !prevSet.has(id) && nextSet.has(id))
              .map(([id]) => teacherMap.get(id)!)
              .filter((t) => !!t && !t.doubleDutyExempt && teacherBlock(t) === blk && canTakeDoubleByAvailability(t, false))
              .sort(sortRecips),
          ];

          let doneOne = false;
          for (const recips of candidateTiers) {
            if (doneOne) break;
            let bestMove: { viol: number; apply: () => void; recId: string } | null = null;
            const curViol = blockRotationViolationsOf(assignments, blk);

            // 1. Aşama: Doğrudan 1 nöbet devri
            for (const rec of recips) {
              if (bestMove && bestMove.viol === 0) break;
              for (const d of badList) {
                if (!donorKeepsAvailable(badId, d)) continue;
                if (!canTeacherTake(rec.id, d)) continue;
                if (!spacingOk(rec.id, d, assignments)) continue;
                if (assignments.some((x) => x.teacherId === rec.id && x.date === d.date && x.id !== d.id)) continue;
                const viol = moveBlockViolations((list) => {
                  const x = list.find((item) => item.id === d.id);
                  if (x) x.teacherId = rec.id;
                }, blk);
                if (!bestMove || viol < bestMove.viol) {
                  bestMove = {
                    viol,
                    recId: rec.id,
                    apply: () => assignTeacher(rec.id, d),
                  };
                  if (viol === 0) break;
                }
              }
            }
            // 2. Aşama: 2 adımlı Takas + Devir (ör. Özlem Perşembe ↔ Mehri Çarşamba + Cuma)
            if (!bestMove || bestMove.viol > curViol) {
              for (const rec of recips) {
                if (bestMove && bestMove.viol === 0) break;
                const recDuty = wkDuties.find((a) => a.teacherId === rec.id && movable(a));
                if (!recDuty) continue;
                if (dayAvailabilityOf(tBad, recDuty.dayOfWeek) !== 'available') continue;
                for (const swapD of badList) {
                  if (bestMove && bestMove.viol === 0) break;
                  for (const transferD of badList) {
                    if (swapD.id === transferD.id || swapD.date === transferD.date) continue;
                    const swapRestrictedWithTransfer =
                      dayAvailabilityOf(rec, swapD.dayOfWeek) === 'restricted' &&
                      dayAvailabilityOf(rec, transferD.dayOfWeek) === 'available';
                    if (!canTeacherTake(rec.id, swapD, recDuty.id, swapRestrictedWithTransfer)) continue;
                    if (!canTeacherTake(badId, recDuty, swapD.id)) continue;
                    if (!canTeacherTake(rec.id, transferD)) continue;
                    const baseList = assignments.filter(
                      (x) => x.id !== swapD.id && x.id !== transferD.id && x.id !== recDuty.id
                    );
                    if (!spacingOk(badId, recDuty, baseList)) continue;
                    if (!spacingOk(rec.id, swapD, baseList)) continue;
                    if (!spacingOk(rec.id, transferD, [...baseList, { ...swapD, teacherId: rec.id }])) continue;

                    const viol = moveBlockViolations((list) => {
                      const xSwap = list.find((item) => item.id === swapD.id);
                      const xRec = list.find((item) => item.id === recDuty.id);
                      const xTrans = list.find((item) => item.id === transferD.id);
                      if (xSwap) xSwap.teacherId = rec.id;
                      if (xRec) xRec.teacherId = badId;
                      if (xTrans) xTrans.teacherId = rec.id;
                    }, blk);
                    if (!bestMove || viol < bestMove.viol) {
                      bestMove = {
                        viol,
                        recId: rec.id,
                        apply: () => {
                          assignTeacher(rec.id, swapD);
                          assignTeacher(badId, recDuty);
                          assignTeacher(rec.id, transferD);
                        },
                      };
                      if (viol === 0) break;
                    }
                  }
                }
              }
            }

            if (bestMove) {
              bestMove.apply();
              wkCounts.set(badId, cnt - 1);
              wkCounts.set(bestMove.recId, 2);
              fixed5c = true;
              anyFixed5c = true;
              doneOne = true;
            }
          }
        }
      }
      if (!fixed5c) break;
    }
    if (anyFixed5c) {
      for (let round = 0; round < 3; round += 1) {
        let changed = false;
        for (const block of twoAreaBlocks) {
          if (tryParityFix(block)) changed = true;
        }
        realignTwoAreaBlocks(assignments, teacherMap, areas, savedPlans);
        if (!changed) break;
      }
    } else {
      realignTwoAreaBlocks(assignments, teacherMap, areas, savedPlans);
    }
  }

  // Haftalık limiti (zorunlu ek görev olarak) aşan atamaların açıklamasını senkron tut
  {
    const byTeacherWeek = new Map<string, DutyAssignment[]>();
    assignments.forEach((a) => {
      if (!a.teacherId || a.teacherId === 'unassigned' || !a.date) return;
      const k = `${a.teacherId}|${weekKeyOf(a.date)}`;
      const arr = byTeacherWeek.get(k);
      if (arr) arr.push(a);
      else byTeacherWeek.set(k, [a]);
    });
    byTeacherWeek.forEach((list, k) => {
      const tid = k.split('|')[0];
      const t = teacherMap.get(tid);
      if (!t) return;
      const limit = t.weeklyLimit ?? 1;
      if (list.length <= limit) return;
      const sorted = [...list].sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
      for (let i = limit; i < sorted.length; i += 1) {
        const a = sorted[i];
        if (!a.explanation || !/zorunlu (ek görev|destek)/i.test(a.explanation)) {
          a.explanation = `${a.areaName} nöbeti; kadro/limit dengesi için zorunlu ek görev olarak atandı.`;
        }
      }
    });
  }

  // --- FINAL DÖNEM DENGE GEÇİŞİ (ADALET 1. KURAL / F21) ---
  // Önceki onarım fazları (realignTwoAreaBlocks vb.) dönem toplamı dengesini bozabiliyor.
  // Bu geçiş EN SON çalışır: her birimde dönem toplamı farkı ≤ 1 olana dek, yüksek
  // olandan düşük olana TEK nöbet devreder (takas değil transfer → sayı değişir).
  // Hiçbir sert kısıt (aynı gün, ardışık gün, Pzt+Cuma, kısıtlı gün, izin, çift ardışıklığı)
  // ihlal edilmez. Hiçbir hamle A-B-A-B alan rotasyonunu kötüleştiremez.
  {
    const consecAreaViol = (id: string): number => {
      const t = teacherMap.get(id);
      if (!t) return 0;
      const block = teacherBlock(t);
      if (isSingleAreaBlock(block)) return 0;
      if ((areasPerBlock.get(block)?.size || 0) < 2) return 0;
      const mine = assignments
        .filter((x) => x.teacherId === id)
        .sort((a, b) => a.date.localeCompare(b.date));
      if (mine.length < 2) return 0;
      return consecutiveSameAreaCount(
        mine.map((x) => ({ areaId: x.areaId, areaType: areaTypeOf(x.areaId, x.areaName) }))
      );
    };
    const spacingOk = (recId: string, slot: DutyAssignment): boolean => {
      const dMs = dateMs(slot.date);
      const recBlock = teacherBlockOf(recId);
      for (const m of assignments) {
        if (m.teacherId !== recId || m.id === slot.id) continue;
        if (m.date === slot.date) return false;
        const diff = Math.round(Math.abs(dMs - dateMs(m.date)) / DAY_MS);
        if (diff <= 1) return false;
        if (diff <= 3) {
          const d1 = dayOfWeekOf(slot.date);
          const d2 = dayOfWeekOf(m.date);
          if ((d1 === 1 && d2 === 5) || (d1 === 5 && d2 === 1)) return false;
        }
        if (weekKeyOf(m.date) === weekKeyOf(slot.date)) {
          const minD = Math.min(dayOfWeekOf(m.date), dayOfWeekOf(slot.date));
          const maxD = Math.max(dayOfWeekOf(m.date), dayOfWeekOf(slot.date));
          if (minD === 1 && maxD === 5 && !isSingleAreaBlock(recBlock)) return false;
        }
      }
      return true;
    };
    const sameWeekSameArea = (recId: string, slot: DutyAssignment): boolean =>
      assignments.some(
        (x) =>
          x.teacherId === recId &&
          x.areaId === slot.areaId &&
          x.id !== slot.id &&
          weekKeyOf(x.date) === weekKeyOf(slot.date)
      );
    const periodCount = (id: string): number =>
      assignments.filter((a) => a.teacherId === id).length;
    const blocksAll = Array.from(new Set(teachers.map((t) => teacherBlockOf(t.id))));

    for (let iter = 0; iter < 20; iter += 1) {
      let didMove = false;
      for (const block of blocksAll) {
        const members = teachers.filter(
          (t) => t.active && t.role !== 'Müdür Yardımcısı' && teacherBlockOf(t.id) === block
        );
        if (members.length < 2) continue;
        const totals = members.map((t) => periodCount(t.id));
        if (Math.max(...totals) - Math.min(...totals) <= 1) continue;
        const maxTotal = Math.max(...totals);
        const minTotal = Math.min(...totals);
        const donors = members
          .filter((t) => periodCount(t.id) === maxTotal)
          .sort(
            (a, b) =>
              (b.totalPastDuties || 0) - (a.totalPastDuties || 0) ||
              a.name.localeCompare(b.name, 'tr')
          );
        const recipients = members
          .filter((t) => periodCount(t.id) === minTotal)
          .sort(
            (a, b) =>
              (a.totalPastDuties || 0) - (b.totalPastDuties || 0) ||
              a.name.localeCompare(b.name, 'tr')
          );
        let blockMoved = false;
        for (const donor of donors) {
          if (blockMoved) break;
          const donorSlots = assignments.filter((a) => a.teacherId === donor.id && movable(a));
          for (const slot of donorSlots) {
            if (blockMoved) break;
            const wk = weekKeyOf(slot.date);
            const donorWeekCount = assignments.filter(
              (a) => a.teacherId === donor.id && weekKeyOf(a.date) === wk && movable(a)
            ).length;
            if (donorWeekCount < 2) continue;
            for (const rec of recipients) {
              if (rec.id === donor.id) continue;
              if (!canTeacherTake(rec.id, slot)) continue;
              const recWeekCount = assignments.filter(
                (a) => a.teacherId === rec.id && weekKeyOf(a.date) === wk
              ).length;
              if (recWeekCount >= 2) continue; // üçlü nöbete izin verme (en fazla çift)
              if (!donorKeepsAvailable(donor.id, slot)) continue;
              if (sameWeekSameArea(rec.id, slot)) continue;
              if (!spacingOk(rec.id, slot)) continue;
              if (createsAdjacentDouble(rec.id, slot)) continue;
              const before = consecAreaViol(donor.id) + consecAreaViol(rec.id);
              const snap = snapshot(slot);
              slot.teacherId = rec.id;
              slot.teacherName = rec.name;
              slot.teacherRole = rec.role;
              const after = consecAreaViol(donor.id) + consecAreaViol(rec.id);
              if (after > before) {
                restore(slot, snap);
                continue;
              }
              slot.explanation = `Dönem adaleti dengelemesi: ${rec.name} dönem toplamı eşitlensin diye görev devredildi.`;
              slot.conflictLevel = 'none';
              slot.conflictReason = undefined;
              blockMoved = true;
              didMove = true;
              break;
            }
          }
        }
      }
      if (!didMove) break;
    }
  }

  // --- FINAL ÇİFT NÖBET DÖNGÜ KİLİDİ (KURAL 2) ---
  // -------------------------------------------------
  // Önceki fazlar (parity fix, final denge) çift nöbet ÜYELİĞİNİ yeniden dağıtabiliyor.
  // Bu geçiş EN SON çalışır ve döngü kuralını garantiler:
  //   Bir öğretmene 2. tur çift nöbet verilmeden önce, o birimdeki uygun herkesin
  //   birer kez çift nöbet tutmuş olması gerekir. Ayrıca üst üste iki hafta çift nöbet yasak.
  // Yöntem: yük-nötr (dönem toplamı değişmeyen) HAFTALAR ARASI takas.
  //   Hafta W'de haksız yere çiftlenen x ile, W'de tek nöbeti olan ama döngüde daha
  //   geride olan y yer değiştirir: x'in W'deki 2. nöbeti y'ye geçer, y'nin BAŞKA
  //   haftadaki tek nöbeti x'e geçer. Sonuç: y çiftlenir, x tek kalır, toplamlar sabit,
  //   hiçbir yuva boş kalmaz, hiçbir sert kısıt (gün/izin/alan/aralık) ihlal edilmez.
  {
    const allBlocks = Array.from(
      new Set(
        teachers
          .filter((t) => t.active && t.role !== 'Müdür Yardımcısı')
          .map((t) => teacherBlockOf(t.id))
      )
    );
    const slotsOf = (tid: string, wk: string, block: string) =>
      assignments.filter(
        (a) =>
          a.teacherId === tid &&
          movable(a) &&
          weekKeyOf(a.date) === wk &&
          blockOfAssignment(a) === block
      );
    // Bir nöbeti öğretmene yazmadan önce tüm sert kısıtları denetler.
    const placementOk = (
      tid: string,
      slot: DutyAssignment,
      exclude: Set<string>,
      block: string
    ): boolean => {
      const t = teacherMap.get(tid);
      if (!t) return false;
      if (t.availability?.[slot.dayOfWeek] === 'unavailable') return false;
      if (t.leaves?.some((l) => slot.date >= l.startDate && slot.date <= l.endDate)) return false;
      if (isExemptOnDay(t, slot.dayOfWeek).exempt) return false;
      const others = assignments.filter(
        (a) =>
          a.teacherId === tid &&
          a.id !== slot.id &&
          !exclude.has(a.id) &&
          movable(a)
      );
      if (others.some((a) => a.date === slot.date)) return false;
      const dMs = dateMs(slot.date);
      for (const m of others) {
        const diff = Math.round(Math.abs(dMs - dateMs(m.date)) / DAY_MS);
        if (diff <= 1) return false;
        if (diff <= 3) {
          const d1 = dayOfWeekOf(slot.date);
          const d2 = dayOfWeekOf(m.date);
          if ((d1 === 1 && d2 === 5) || (d1 === 5 && d2 === 1)) return false;
        }
        if (weekKeyOf(m.date) === weekKeyOf(slot.date)) {
          const minD = Math.min(dayOfWeekOf(m.date), dayOfWeekOf(slot.date));
          const maxD = Math.max(dayOfWeekOf(m.date), dayOfWeekOf(slot.date));
          if (minD === 1 && maxD === 5 && !isSingleAreaBlock(block)) return false;
          if (m.areaId === slot.areaId) return false;
        }
      }
      if (dayAvailabilityOf(t, slot.dayOfWeek) === 'restricted') {
        const sameWeek = others.filter((a) => weekKeyOf(a.date) === weekKeyOf(slot.date));
        if (!sameWeek.some((a) => dayAvailabilityOf(t, a.dayOfWeek) === 'available')) return false;
      }
      const wkCount =
        others.filter((a) => weekKeyOf(a.date) === weekKeyOf(slot.date)).length + 1;
      const limit = Math.max(t.weeklyLimit ?? 1, 2);
      if (wkCount > limit) return false;
      return true;
    };
    // Döngü sırası için anahtar: düşük olan çift nöbeti daha erken hak eder.
    const cycleKey = (tid: string, prevDoubled: Set<string>) => [
      prevDoubled.has(tid) ? 1 : 0,
      dblCount.get(tid) ?? 0,
      lastDblMs.get(tid) ?? 0,
      (teacherMap.get(tid)?.totalPastDuties || 0) +
        assignments.filter((a) => a.teacherId === tid).length,
    ];
    const keyCompare = (a: number[], b: number[]): number => {
      for (let i = 0; i < a.length; i += 1) {
        if (a[i] !== b[i]) return a[i] - b[i];
      }
      return 0;
    };

    const dblCount = new Map<string, number>();
    const lastDblMs = new Map<string, number>();
    teachers.forEach((t) => {
      dblCount.set(t.id, t.totalPastDoubleDuties || 0);
      lastDblMs.set(t.id, t.lastDoubleDutyDate ? dateMs(t.lastDoubleDutyDate) : 0);
    });

    for (const block of allBlocks) {
      if (isSingleAreaBlock(block)) continue; // tek alanlı birimlerde çift ardışıklığı kaçınılmaz
      const members = teachers.filter(
        (t) =>
          t.active &&
          t.role !== 'Müdür Yardımcısı' &&
          teacherBlockOf(t.id) === block &&
          !t.doubleDutyExempt
      );
      if (members.length < 3) continue;
      const weeks = Array.from(
        new Set(assignments.filter((a) => movable(a) && blockOfAssignment(a) === block).map((a) => weekKeyOf(a.date)))
      ).sort();
      if (weeks.length === 0) continue;

      const doubledIn = (wk: string): Set<string> =>
        new Set(
          members.filter((t) => slotsOf(t.id, wk, block).length >= 2).map((t) => t.id)
        );

      for (let wi = 0; wi < weeks.length; wi += 1) {
        const wk = weeks[wi];
        const prevDoubled = wi > 0 ? doubledIn(weeks[wi - 1]) : prevPlanDoubleTeachers;
        const nextDoubled = wi + 1 < weeks.length ? doubledIn(weeks[wi + 1]) : new Set<string>();

        for (let attempt = 0; attempt < 4; attempt += 1) {
          const doubled = members.filter((t) => slotsOf(t.id, wk, block).length === 2);
          if (doubled.length === 0) break;
          const cands = members.filter(
            (t) =>
              slotsOf(t.id, wk, block).length === 1 &&
              !prevDoubled.has(t.id) &&
              !nextDoubled.has(t.id)
          );
          if (cands.length === 0) break;

          const xKeys = doubled.map((t) => ({ id: t.id, key: cycleKey(t.id, prevDoubled) }));
          const pairs: { x: string; y: string; gap: number }[] = [];
          for (const y of cands) {
            const yKey = cycleKey(y.id, prevDoubled);
            for (const xk of xKeys) {
              const gap = keyCompare(xk.key, yKey);
              if (gap > 0) pairs.push({ x: xk.id, y: y.id, gap });
            }
          }
          if (pairs.length === 0) break;
          pairs.sort((a, b) => b.gap - a.gap);

          let applied = false;
          for (const pair of pairs) {
            if (applied) break;
            const xId = pair.x;
            const yId = pair.y;
            const xSlots = slotsOf(xId, wk, block);
            const ySlots = slotsOf(yId, wk, block);
            if (xSlots.length !== 2 || ySlots.length !== 1) continue;
            const Y = ySlots[0];
            for (const X2 of xSlots) {
              if (applied) break;
              const X1 = xSlots.find((s) => s.id !== X2.id);
              if (!X1) continue;
              // x'in W'de kalan tek nöbeti kısıtlı günde kalıp haftada hiç müsait gün yoksa geçersiz
              const xRestrictedOnly =
                dayAvailabilityOf(teacherMap.get(xId)!, X1.dayOfWeek) === 'restricted';
              if (xRestrictedOnly) continue;
              // y, X2'yi alabilir mi? (Y korunur)
              if (!placementOk(yId, X2, new Set(), block)) continue;

              // x'e devredilecek partner tek nöbet: y'nin BAŞKA haftadaki tek nöbeti
              const partner = assignments.find((p) => {
                if (p.teacherId !== yId || !movable(p)) return false;
                if (p.id === Y.id || p.id === X2.id) return false;
                const pWk = weekKeyOf(p.date);
                if (pWk === wk) return false;
                if (blockOfAssignment(p) !== block) return false;
                if (slotsOf(yId, pWk, block).length !== 1) return false;
                if (slotsOf(xId, pWk, block).length !== 0) return false;
                return placementOk(xId, p, new Set([X2.id]), block);
              });
              if (!partner) continue;

              // UYGULA — haftalar arası yük-nötr takas (sayaçlar hafta sonunda güncellenir)
              assignTeacher(yId, X2);
              assignTeacher(xId, partner);
              applied = true;
            }
          }
          if (!applied) break;
        }

        // Bu haftada çiftlenenlerin döngü sayacını güncelle (sonraki haftalar için)
        const finalDoubled = doubledIn(wk);
        for (const t of members) {
          if (finalDoubled.has(t.id)) {
            dblCount.set(t.id, (dblCount.get(t.id) ?? 0) + 1);
            const mine = slotsOf(t.id, wk, block).map((s) => s.date).sort();
            const lastDate = mine[mine.length - 1];
            if (lastDate) lastDblMs.set(t.id, dateMs(lastDate));
          }
        }
      }
    }
  }

  return { ...plan, assignments };
}
