import { Teacher, DutyArea, SchoolProfile, CalendarEvent } from '../types';

export function migrateLegacyBackup(legacyJson: any): {
  school?: Partial<SchoolProfile>;
  teachers: Teacher[];
  areas: DutyArea[];
  holidays: CalendarEvent[];
} {
  const teachers: Teacher[] = [];
  const areas: DutyArea[] = [];
  const holidays: CalendarEvent[] = [];
  let school: Partial<SchoolProfile> | undefined;

  if (legacyJson.config) {
    school = {
      il: legacyJson.config.il || '',
      ilce: legacyJson.config.ilce || '',
      okulAdi: legacyJson.config.okulAdi || 'Okul',
      mudurAdi: legacyJson.config.mudurAdi || '',
      mudurUnvan: legacyJson.config.mudurTitle || 'Okul Müdürü',
      mudurYrdAdi: legacyJson.config.vpName || '',
      mudurYrdUnvan: legacyJson.config.vpTitle || 'Müdür Yardımcısı',
      mudurImza: legacyJson.config.apprSig || undefined,
      mudurYrdImza: legacyJson.config.prepSig || undefined,
    };
  }

  if (Array.isArray(legacyJson.personel)) {
    legacyJson.personel.forEach((p: any, idx: number) => {
      const kapali: string[] = Array.isArray(p.kapaliGunler) ? p.kapaliGunler.map(String) : [];
      const availability: Record<number, 'available' | 'unavailable' | 'restricted'> = {
        1: kapali.includes('1') ? 'unavailable' : 'available',
        2: kapali.includes('2') ? 'unavailable' : 'available',
        3: kapali.includes('3') ? 'unavailable' : 'available',
        4: kapali.includes('4') ? 'unavailable' : 'available',
        5: kapali.includes('5') ? 'unavailable' : 'available',
        6: 'unavailable',
        0: 'unavailable',
      };

      teachers.push({
        id: String(p.id || `leg-t-${idx}`),
        name: (p.ad || '').trim(),
        branch: p.brans || 'Öğretmen',
        role: p.rol === 'Müdür Yardımcısı' ? 'Müdür Yardımcısı' : 'Öğretmen',
        active: true,
        fixedBlock: p.sabitBlok || '',
        weeklyLimit: p.rol === 'Müdür Yardımcısı' ? 2 : (p.weeklyCount || 1),
        availability,
        leaves: [],
        exemptions: [],
        totalPastDuties: Number(p.count || 0),
        totalPastDoubleDuties: 0,
        totalDifficultyScore: Number(p.count || 0) * 3,
        dutyDayHistory: {},
        dutyAreaHistory: {},
        lastAssignedAreaId: undefined,
        lastAssignedAreaType: undefined,
        lastDutyWeekStart: undefined,
        vpRotationOrder: idx + 1,
      });
    });
  }

  if (Array.isArray(legacyJson.alanlar)) {
    legacyJson.alanlar.forEach((a: any, idx: number) => {
      const isBahce = (a.ad || '').toLowerCase().includes('bahçe') || (a.ad || '').toLowerCase().includes('giriş');
      areas.push({
        id: String(a.id || `leg-a-${idx}`),
        block: a.blok || 'Ana Bina',
        name: a.ad || `Alan ${idx + 1}`,
        description: a.desc || '',
        requiredTeachers: 1,
        difficultyWeight: isBahce ? 5 : 3,
        activeDays: [1, 2, 3, 4, 5],
        slotType: 'full_day',
      });
    });
  }

  if (Array.isArray(legacyJson.tatiller)) {
    legacyJson.tatiller.forEach((t: any, idx: number) => {
      if (t.bas && t.ad) {
        holidays.push({
          id: `leg-h-${idx}`,
          title: t.ad,
          startDate: t.bas,
          endDate: t.bit || t.bas,
          type: 'holiday',
          isNoDutyDay: true,
        });
      }
    });
  }

  return { school, teachers, areas, holidays };
}
