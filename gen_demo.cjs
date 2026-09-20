const fs = require('fs');
const backup = JSON.parse(fs.readFileSync('NobetAsistan_Yedek_2026-02-01 (4).json', 'utf8'));

let out = `import { Teacher, DutyArea, SchoolProfile, DayAvailability } from '../types';
import { generateTeacherEmail } from '../lib/utils';

export const SAMPLE_SCHOOL: SchoolProfile = {
  id: 'school-sample-1',
  il: 'İstanbul',
  ilce: 'Üsküdar',
  okulAdi: 'Zeynep Kamil İlkokulu',
  okulTuru: 'İlkokul',
  ogretimSekli: 'Normal Öğretim',
  mudurAdi: 'Recep KIZILIRMAK',
  mudurUnvan: 'Okul Müdürü',
  mudurYrdAdi: 'Funda FİDAN',
  mudurYrdUnvan: 'Müdür Yardımcısı',
};

export const SAMPLE_AREAS: DutyArea[] = ${JSON.stringify([
  {
    id: '1769939639055',
    block: 'İlkokul',
    name: 'Bahçe ve Bina Girişi',
    description: '',
    requiredTeachers: 1,
    difficultyWeight: 5,
    activeDays: [1, 2, 3, 4, 5],
    slotType: 'full_day',
    color: '#ef4444',
  },
  {
    id: '1769939649675',
    block: 'İlkokul',
    name: '1. ve 2. Kat',
    description: 'Katlar Dönüşümlü',
    requiredTeachers: 1,
    difficultyWeight: 3,
    activeDays: [1, 2, 3, 4, 5],
    slotType: 'full_day',
    color: '#3b82f6',
  },
  {
    id: '1769939662704',
    block: 'Okul Öncesi',
    name: 'Anasınıfı Bölümü',
    description: 'Anasınıfı Bölümü',
    requiredTeachers: 1,
    difficultyWeight: 3,
    activeDays: [1, 2, 3, 4, 5],
    slotType: 'full_day',
    color: '#ec4899',
  },
  {
    id: '1769939672407',
    block: 'Özel Eğitim',
    name: 'Özel Eğitim Sınıfı',
    description: '',
    requiredTeachers: 1,
    difficultyWeight: 3,
    activeDays: [1, 2, 3, 4, 5],
    slotType: 'full_day',
    color: '#14b8a6',
  }
], null, 2)};

const createAvail = (unavailDays: number[] = []): Record<number, DayAvailability> => ({
  1: unavailDays.includes(1) ? 'unavailable' : 'available',
  2: unavailDays.includes(2) ? 'unavailable' : 'available',
  3: unavailDays.includes(3) ? 'unavailable' : 'available',
  4: unavailDays.includes(4) ? 'unavailable' : 'available',
  5: unavailDays.includes(5) ? 'unavailable' : 'available',
  6: 'unavailable',
  0: 'unavailable',
});

export const SAMPLE_TEACHERS: Teacher[] = [
`;

backup.personel.forEach(p => {
  let unavail = p.kapaliGunler ? p.kapaliGunler.map(Number) : [];
  let unavailStr = unavail.length > 0 ? `[${unavail.join(', ')}]` : '';
  let availStr = `createAvail(${unavailStr})`;
  
  let role = p.rol === 'Müdür Yardımcısı' ? 'Müdür Yardımcısı' : 'Öğretmen';
  let t = `  {
    id: '${p.id}',
    name: '${p.ad.trim()}',
    branch: '${p.brans.trim()}',
    role: '${role}' as const,
    active: true,
    fixedBlock: '${p.sabitBlok}',
    weeklyLimit: ${p.weeklyCount || 1},
    availability: ${availStr},
    leaves: [],
    exemptions: [],
    totalPastDuties: 0,
    totalPastDoubleDuties: 0,
    totalDifficultyScore: 0,
    dutyDayHistory: {},
    dutyAreaHistory: {},
`;
  if (role === 'Müdür Yardımcısı') {
    t += `    vpRotationOrder: 1,\n`;
  }
  t += `  },\n`;
  out += t;
});

out += `].map((t) => ({
  ...t,
  email: generateTeacherEmail(t.name),
}));

export const DEMO_SCHOOL: SchoolProfile = { ...SAMPLE_SCHOOL };
export const DEMO_AREAS: DutyArea[] = [...SAMPLE_AREAS];
export const DEMO_TEACHERS: Teacher[] = [...SAMPLE_TEACHERS];
`;

fs.writeFileSync('src/services/demoDataService.ts', out);
