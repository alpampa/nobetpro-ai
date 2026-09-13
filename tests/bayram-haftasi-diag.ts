// KESİN TEST: 4 iş günlük haftada (29 Ekim tatil) her aktif öğretmen ≥1 nöbet alıyor mu?
// Senaryo A: İlkokul 9 kişi (yuva 8)  → 1 kişi nöbet alamaz (aritmetik zorunlu)
// Senaryo B: İlkokul 8 kişi (yuva 8)  → herkese tam 1 nöbet MÜMKÜN, çift nöbet OLMAMALI
import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
import { DEMO_TEACHERS, DEMO_AREAS } from '../src/services/demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../src/lib/constants';
import { Teacher } from '../src/types';
import { getWeekNumber } from '../src/lib/utils';

const blockOf = (t: Teacher): string => {
  const b = t.fixedBlock || '';
  if (b === 'Okul Öncesi' || b === 'Anaokulu') return 'Okul Öncesi';
  if (b === 'Özel Eğitim') return 'Özel Eğitim';
  if (b === 'İdare' || t.role === 'Müdür Yardımcısı') return 'İdare';
  const br = (t.branch || '').toLowerCase();
  if (br.includes('anasınıfı') || br.includes('okul öncesi')) return 'Okul Öncesi';
  if (br.includes('özel eğitim')) return 'Özel Eğitim';
  return 'İlkokul';
};

const weekKey = (d: string) => {
  const dt = new Date(d + 'T00:00:00');
  return `${dt.getFullYear()}-${String(getWeekNumber(dt)).padStart(2, '0')}`;
};

const HEDIYE_WEEK = '2026-44'; // 26-30 Ekim → 29 Ekim tatil, 4 iş günü

function run(label: string, teachers: Teacher[]) {
  // Ay boyunca planla: haftalar arası kurallar (Cuma→Pazartesi yasağı vb.) devrede olsun
  const plan = AssignmentOptimizer.generatePlan(
    { title: label, startDate: '2026-09-14', endDate: '2026-10-30', includeWeekends: false },
    teachers,
    DEMO_AREAS,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES
  );

  const active = teachers.filter((t) => t.active && t.role !== 'Müdür Yardımcısı');
  const weekAssignments = plan.assignments.filter((a) => weekKey(a.date) === HEDIYE_WEEK);
  const counts: Record<string, number> = {};
  weekAssignments.forEach((a) => {
    if (a.teacherId) counts[a.teacherId] = (counts[a.teacherId] || 0) + 1;
  });

  console.log(`\n================ ${label} ================`);
  console.log(`${HEDIYE_WEEK} haftası | 4 iş günü | yuva=${weekAssignments.length} | boş=${weekAssignments.filter((a) => !a.teacherId).length}`);

  let issue = false;
  ['İlkokul', 'Okul Öncesi', 'Özel Eğitim'].forEach((b) => {
    const staff = active.filter((t) => blockOf(t) === b);
    const slots = weekAssignments.filter((a) => {
      const t = teachers.find((x) => x.id === a.teacherId);
      return t ? blockOf(t) === b : false;
    }).length;
    const list = staff
      .map((t) => ({ name: t.name, n: counts[t.id] || 0 }))
      .sort((x, y) => x.n - y.n || x.name.localeCompare(y.name, 'tr'));
    const zeros = list.filter((x) => x.n === 0);
    const doubles = list.filter((x) => x.n >= 2);
    const minPossible = Math.floor(slots / staff.length);
    const maxPossible = Math.ceil(slots / staff.length);
    console.log(
      `\n  ${b}  kadro=${staff.length} yuva=${slots}  → olması gereken: kişi başı ${minPossible}-${maxPossible}`
    );
    list.forEach((x) => {
      const ok = x.n === minPossible || x.n === maxPossible;
      console.log(`     ${x.name.padEnd(24)} ${x.n}  ${ok ? '✅' : '❌ DENGESİZ'}`);
      if (!ok) issue = true;
    });
    if (zeros.length) console.log(`     → 0 nöbet: ${zeros.map((t) => t.name).join(', ')}`);
    if (doubles.length) console.log(`     → çift nöbet: ${doubles.map((t) => t.name).join(', ')}`);
  });

  console.log(`\n  SONUÇ: ${issue ? '❌ DAĞILIM DENGESİZ (düzeltilmeli)' : '✅ Dağılım matematiksel olarak en iyi'}`);
}

run('A) İlkokul 9 kişi (Gül kadroda)', DEMO_TEACHERS);
run('B) İlkokul 8 kişi (Gül ayrıldı)', DEMO_TEACHERS.filter((t) => t.id !== '1769939609376.898'));
