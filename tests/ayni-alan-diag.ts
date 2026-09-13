// KESİN TEST: Aynı hafta aynı alana ikinci nöbet — İlkokul'da (2 alan) ÖNLENMELİ.
// 2 öğretmenli birimlerde (tek alan) matematiksel olarak İMKÂNSIZ, orada beklenir.
import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
import { DEMO_TEACHERS, DEMO_AREAS } from '../src/services/demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../src/lib/constants';
import { getWeekNumber, teacherBlock } from '../src/lib/utils';
import { Teacher } from '../src/types';

const RANGE = { startDate: '2026-09-14', endDate: '2026-10-02' };
const weekKey = (d: string) => {
  const dt = new Date(d + 'T00:00:00');
  return `${dt.getFullYear()}-${String(getWeekNumber(dt)).padStart(2, '0')}`;
};

function run(label: string, teachers: Teacher[]) {
  const plan = AssignmentOptimizer.generatePlan(
    { title: label, ...RANGE, includeWeekends: false },
    teachers,
    DEMO_AREAS,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES
  );

  const map: Record<string, Record<string, { areaName: string; dates: string[] }>> = {};
  plan.assignments.forEach((a) => {
    if (!a.teacherId) return;
    const k = `${a.teacherId}|${weekKey(a.date)}`;
    map[k] = map[k] || {};
    map[k][a.areaId] = map[k][a.areaId] || { areaName: a.areaName, dates: [] };
    map[k][a.areaId].dates.push(a.date);
  });

  const byBlock: Record<string, number> = {};
  const details: string[] = [];
  Object.entries(map).forEach(([k, areas]) => {
    const teacherId = k.split('|')[0];
    const week = k.split('|')[1];
    const t = teachers.find((x) => x.id === teacherId);
    if (!t) return;
    const block = teacherBlock(t);
    Object.values(areas).forEach((info) => {
      if (info.dates.length > 1) {
        byBlock[block] = (byBlock[block] || 0) + 1;
        details.push(
          `   ${block} | ${t.name} | ${week} | "${info.areaName}" ×${info.dates.length} → ${info.dates
            .map((d) => d.slice(8) + '.' + d.slice(5, 7))
            .join(', ')}`
        );
      }
    });
  });

  const empty = plan.assignments.filter((a) => !a.teacherId).length;
  console.log(`\n================ ${label} ================`);
  console.log(
    `Yuva: ${plan.assignments.length} | Boş: ${empty} | Aynı hafta aynı alan ihlali: ${JSON.stringify(byBlock)}`
  );
  if (details.length) console.log(details.join('\n'));

  // ÜST ÜSTE GÜN / CUMA→PAZARTESİ kontrolü (birim bazlı)
  const ms = (d: string) => new Date(d + 'T00:00:00').getTime();
  const dayOf = (d: string) => new Date(d + 'T00:00:00').getDay();
  const spacing: Record<string, number> = {};
  teachers
    .filter((t) => t.active && t.role !== 'Müdür Yardımcısı')
    .forEach((t) => {
      const block = teacherBlock(t);
      const dates = plan.assignments
        .filter((a) => a.teacherId === t.id)
        .map((a) => a.date)
        .sort();
      for (let i = 1; i < dates.length; i += 1) {
        const diff = Math.round((ms(dates[i]) - ms(dates[i - 1])) / 86400000);
        if (diff <= 1) {
          spacing[block] = (spacing[block] || 0) + 1;
          console.log(
            `   ⚠️ ${block} | ${t.name} | üst üste: ${dates[i - 1].split('-').reverse().join('.')} → ${dates[
              i
            ].split('-').reverse().join('.')}`
          );
        } else if (diff <= 3 && dayOf(dates[i - 1]) === 5 && dayOf(dates[i]) === 1) {
          spacing[block] = (spacing[block] || 0) + 1;
          console.log(
            `   ⚠️ ${block} | ${t.name} | Cuma→Pazartesi: ${dates[i - 1].split('-').reverse().join('.')} → ${dates[
              i
            ].split('-').reverse().join('.')}`
          );
        }
      }
    });
  console.log(`   Üst üste gün/Cuma-Pzt ihlali: ${JSON.stringify(spacing)}`);

  return { byBlock, empty };
}

run('A) TAM KADRO (İlkokul 9)', DEMO_TEACHERS);
run('B) GÜL AYRILDI (İlkokul 8)', DEMO_TEACHERS.filter((t) => t.id !== '1769939609376.898'));

// C) İlkokul'da 1 öğretmen daha az (7 kişi) — zorlayıcı senaryo
const ilkokul = DEMO_TEACHERS.filter((t) => teacherBlock(t) === 'İlkokul');
const seven = DEMO_TEACHERS.filter((t) => t.id !== ilkokul[0].id && t.id !== ilkokul[1].id);
run('C) İLKOKUL 7 KİŞİ (zorlayıcı)', seven);
