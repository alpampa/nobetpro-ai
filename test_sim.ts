import { AssignmentOptimizer } from './src/engine/scheduling/AssignmentOptimizer';
import { SAMPLE_AREAS, SAMPLE_TEACHERS } from './src/services/demoDataService';

const teachers = SAMPLE_TEACHERS.map(t => {
  if (t.name === 'Filiz YOKUŞ') return { ...t, totalPastDuties: 2, totalPastDoubleDuties: 1 };
  if (t.name === 'Tülay AKYOL') return { ...t, totalPastDuties: 2, totalPastDoubleDuties: 1 };
  if (t.name === 'Özlem ÖZOĞLU BOYRAZ') return { ...t, totalPastDuties: 2, totalPastDoubleDuties: 1 };
  if (t.name === 'Çiğdem AYDIN') return { ...t, totalPastDuties: 1, totalPastDoubleDuties: 0 };
  if (t.name === 'Pınar Ece ALPASLAN') return { ...t, totalPastDuties: 1, totalPastDoubleDuties: 0 };
  if (t.name === 'Mehri ATASOY') return { ...t, totalPastDuties: 1, totalPastDoubleDuties: 0 };
  if (t.name === 'Nurseven BALKANCI') return { ...t, totalPastDuties: 1, totalPastDoubleDuties: 0 };
  if (t.name === 'Gamze YUMAK') return { ...t, totalPastDuties: 3, totalPastDoubleDuties: 1 };
  if (t.name === 'Refref DÜĞENCİOĞLU') return { ...t, totalPastDuties: 2, totalPastDoubleDuties: 0 };
  if (t.name === 'Büşra KARACA') return { ...t, totalPastDuties: 3, totalPastDoubleDuties: 1 };
  if (t.name === 'Esengül PİŞİREN') return { ...t, totalPastDuties: 2, totalPastDoubleDuties: 0 };
  return t;
});

const activeTeachers = teachers.filter(t => t.active && t.name !== 'Gül AY' && t.name !== 'Belma ALOĞLU');
activeTeachers.forEach(t => {
  if (t.fixedBlock === 'İlkokul') {
    t.availability = { 0: 'unavailable', 1: 'available', 2: 'available', 3: 'available', 4: 'available', 5: 'available', 6: 'unavailable' };
  }
});

const req = {
  title: 'TEST 21 EYLÜL',
  startDate: '2026-09-21',
  endDate: '2026-10-02',
  includeWeekends: false,
  selectedAreaIds: SAMPLE_AREAS.map(a => a.id),
  savedPlans: []
};

const plan = AssignmentOptimizer.generatePlan(req, activeTeachers, SAMPLE_AREAS, [], { hard: {} } as any);

const groupedByDate: any = {};
plan.assignments.forEach(a => {
  if (!groupedByDate[a.date]) groupedByDate[a.date] = { İlkokul: [], OkulÖncesi: [], ÖzelEğitim: [] };
  const tName = activeTeachers.find(t=>t.id===a.teacherId)?.name;
  if (a.areaName.includes('Anasınıfı')) {
    groupedByDate[a.date].OkulÖncesi.push(tName);
  } else if (a.areaName.includes('Özel')) {
    groupedByDate[a.date].ÖzelEğitim.push(tName);
  } else {
    groupedByDate[a.date].İlkokul.push(tName);
  }
});

console.log("=== 1. HAFTA (21.09.2026 — 25.09.2026) ===");
['2026-09-21', '2026-09-22', '2026-09-23', '2026-09-24', '2026-09-25'].forEach(d => {
  console.log(`${d}: İlkokul: [${groupedByDate[d]?.İlkokul.join(', ')}] | Özel Eğitim: [${groupedByDate[d]?.ÖzelEğitim.join(', ')}]`);
});
console.log("\n=== 2. HAFTA (28.09.2026 — 02.10.2026) ===");
['2026-09-28', '2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02'].forEach(d => {
  console.log(`${d}: İlkokul: [${groupedByDate[d]?.İlkokul.join(', ')}] | Özel Eğitim: [${groupedByDate[d]?.ÖzelEğitim.join(', ')}]`);
});

const totals: any = {};
activeTeachers.forEach(t => {
  totals[t.name] = { 
    past: t.totalPastDuties, 
    pastDouble: t.totalPastDoubleDuties,
    current: plan.assignments.filter(a=>a.teacherId===t.id).length,
  };
  totals[t.name].total = totals[t.name].past + totals[t.name].current;
});
console.log("\n=== DÖNEM TOPLAMLARI ===");
console.table(totals);
