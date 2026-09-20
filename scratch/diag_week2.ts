import { ConstraintSolver } from '../src/engine/scheduling/ConstraintSolver';
import { Teacher, DutyArea } from '../src/types';
import { DEFAULT_RULES } from '../src/lib/constants';

const areas: DutyArea[] = [
  {
    id: 'area-1',
    block: 'İlkokul',
    name: 'Bahçe ve Bina Girişi',
    requiredTeachers: 1,
    difficultyWeight: 5,
    activeDays: [1, 2, 3, 4, 5],
    slotType: 'full_day',
    color: '#ef4444',
  },
  {
    id: 'area-2',
    block: 'İlkokul',
    name: '1. ve 2. Kat',
    requiredTeachers: 1,
    difficultyWeight: 3,
    activeDays: [1, 2, 3, 4, 5],
    slotType: 'full_day',
    color: '#3b82f6',
  },
];

const teachers: Teacher[] = [
  { id: 't-1', name: 'Pınar Ece ALPASLAN', branch: 'Sınıf Öğretmeni', sinifSube: '1A', role: 'Öğretmen', fixedBlock: 'İlkokul', active: true, totalPastDuties: 1, weeklyLimit: 2 },
  { id: 't-2', name: 'Filiz YOKUŞ', branch: 'Sınıf Öğretmeni', sinifSube: '2A', role: 'Öğretmen', fixedBlock: 'İlkokul', active: true, totalPastDuties: 2, weeklyLimit: 2 },
  { id: 't-3', name: 'Özlem ÖZOĞLU BOYRAZ', branch: 'Sınıf Öğretmeni', sinifSube: '2B', role: 'Öğretmen', fixedBlock: 'İlkokul', active: true, totalPastDuties: 2, weeklyLimit: 2 },
  { id: 't-4', name: 'Çiğdem AYDIN', branch: 'Sınıf Öğretmeni', sinifSube: '3A', role: 'Öğretmen', fixedBlock: 'İlkokul', active: true, totalPastDuties: 3, weeklyLimit: 2 },
  { id: 't-5', name: 'Mehri ATASOY', branch: 'Sınıf Öğretmeni', sinifSube: '3B', role: 'Öğretmen', fixedBlock: 'İlkokul', active: true, totalPastDuties: 1, weeklyLimit: 2 },
  { id: 't-6', name: 'Tülay AKYOL', branch: 'Sınıf Öğretmeni', sinifSube: '4A', role: 'Öğretmen', fixedBlock: 'İlkokul', active: true, totalPastDuties: 2, weeklyLimit: 2 },
  { id: 't-7', name: 'Nurseven BALKANCI', branch: 'Sınıf Öğretmeni', sinifSube: '4B', role: 'Öğretmen', fixedBlock: 'İlkokul', active: true, totalPastDuties: 1, weeklyLimit: 2 },
];

const options = {
  title: 'Test Plan',
  startDate: '2026-09-14',
  endDate: '2026-09-25',
  includeWeekends: false,
  selectedAreaIds: areas.map((a) => a.id),
};

const rawPlan = ConstraintSolver.solve(options, teachers, areas, [], DEFAULT_RULES);
console.log('Assignments in Week 2 (2026-09-21 to 2026-09-25):');
rawPlan.assignments.filter(a => a.date >= '2026-09-21').forEach(a => {
  console.log(`  ${a.date} | ${a.areaName.padEnd(20)} | ${a.teacherName}`);
});
