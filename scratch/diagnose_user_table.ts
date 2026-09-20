import { ConstraintSolver } from '../src/engine/scheduling/ConstraintSolver';
import { Teacher, DutyArea, DutyAssignment } from '../src/types';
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
  {
    id: 'area-3',
    block: 'Okul Öncesi',
    name: 'Anasınıfı Bölümü',
    requiredTeachers: 1,
    difficultyWeight: 3,
    activeDays: [1, 2, 3, 4, 5],
    slotType: 'full_day',
    color: '#ec4899',
  },
  {
    id: 'area-4',
    block: 'Özel Eğitim',
    name: 'Özel Eğitim Sınıfı',
    requiredTeachers: 1,
    difficultyWeight: 3,
    activeDays: [1, 2, 3, 4, 5],
    slotType: 'full_day',
    color: '#8b5cf6',
  },
];

const teachers: Teacher[] = [
  {
    id: 't-1',
    name: 'Pınar Ece ALPASLAN',
    branch: 'Sınıf Öğretmeni',
    sinifSube: '1A',
    role: 'Öğretmen',
    fixedBlock: 'İlkokul',
    active: true,
    totalPastDuties: 1,
    weeklyLimit: 2,
  },
  {
    id: 't-2',
    name: 'Filiz YOKUŞ',
    branch: 'Sınıf Öğretmeni',
    sinifSube: '2A',
    role: 'Öğretmen',
    fixedBlock: 'İlkokul',
    active: true,
    totalPastDuties: 2,
    weeklyLimit: 2,
  },
  {
    id: 't-3',
    name: 'Özlem ÖZOĞLU BOYRAZ',
    branch: 'Sınıf Öğretmeni',
    sinifSube: '2B',
    role: 'Öğretmen',
    fixedBlock: 'İlkokul',
    active: true,
    totalPastDuties: 2,
    weeklyLimit: 2,
  },
  {
    id: 't-4',
    name: 'Çiğdem AYDIN',
    branch: 'Sınıf Öğretmeni',
    sinifSube: '3A',
    role: 'Öğretmen',
    fixedBlock: 'İlkokul',
    active: true,
    totalPastDuties: 3,
    weeklyLimit: 2,
  },
  {
    id: 't-5',
    name: 'Mehri ATASOY',
    branch: 'Sınıf Öğretmeni',
    sinifSube: '3B',
    role: 'Öğretmen',
    fixedBlock: 'İlkokul',
    active: true,
    totalPastDuties: 1,
    weeklyLimit: 2,
  },
  {
    id: 't-6',
    name: 'Tülay AKYOL',
    branch: 'Sınıf Öğretmeni',
    sinifSube: '4A',
    role: 'Öğretmen',
    fixedBlock: 'İlkokul',
    active: true,
    totalPastDuties: 2,
    weeklyLimit: 2,
  },
  {
    id: 't-7',
    name: 'Nurseven BALKANCI',
    branch: 'Sınıf Öğretmeni',
    sinifSube: '4B',
    role: 'Öğretmen',
    fixedBlock: 'İlkokul',
    active: true,
    totalPastDuties: 1,
    weeklyLimit: 2,
  },
  {
    id: 't-8',
    name: 'Gamze YUMAK',
    branch: 'Anasınıfı',
    sinifSube: 'ANA A',
    role: 'Öğretmen',
    fixedBlock: 'Okul Öncesi',
    active: true,
    totalPastDuties: 3,
    weeklyLimit: 3,
  },
  {
    id: 't-9',
    name: 'Refref DÜĞENCİOĞLU',
    branch: 'Okul Öncesi Öğretmeni',
    sinifSube: 'ANA B',
    role: 'Öğretmen',
    fixedBlock: 'Okul Öncesi',
    active: true,
    totalPastDuties: 2,
    weeklyLimit: 3,
  },
  {
    id: 't-10',
    name: 'Büşra KARACA',
    branch: 'Özel Eğitim',
    sinifSube: 'ÖE A',
    role: 'Öğretmen',
    fixedBlock: 'Özel Eğitim',
    active: true,
    totalPastDuties: 3,
    weeklyLimit: 3,
  },
  {
    id: 't-11',
    name: 'Esengül PİŞİREN',
    branch: 'Özel Eğitim',
    sinifSube: 'ÖE B',
    role: 'Öğretmen',
    fixedBlock: 'Özel Eğitim',
    active: true,
    totalPastDuties: 2,
    weeklyLimit: 3,
  },
  {
    id: 't-12',
    name: 'Funda FİDAN',
    branch: '',
    role: 'Müdür Yardımcısı',
    active: true,
    totalPastDuties: 2,
    weeklyLimit: 0,
  },
];

const options = {
  title: 'Test Plan',
  startDate: '2026-09-14',
  endDate: '2026-09-25',
  includeWeekends: false,
  selectedAreaIds: areas.map((a) => a.id),
};

const rawPlan = ConstraintSolver.solve(options, teachers, areas, [], DEFAULT_RULES);

const printCounts = (label: string, ass: DutyAssignment[]) => {
  console.log(`\n--- ${label} ---`);
  teachers.filter(t => t.fixedBlock === 'İlkokul').forEach(t => {
    const c = ass.filter(a => a.teacherId === t.id).length;
    console.log(`  ${t.name.padEnd(20)}: Bu Plan=${c}, Geçmiş=${t.totalPastDuties}, Toplam=${c + t.totalPastDuties}`);
  });
};

printCounts('RAW PLAN', rawPlan.assignments);

// Let's copy RotationRepair's internal functions or import them
import { repairPlanRotations } from '../src/engine/scheduling/RotationRepair';
const finalPlan = repairPlanRotations(rawPlan, teachers, areas, DEFAULT_RULES);
printCounts('FINAL PLAN', finalPlan.assignments);
