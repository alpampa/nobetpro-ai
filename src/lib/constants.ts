import { CalendarEvent, DutyRuleConfig, SchoolProfile } from '../types';

export const MEB_2026_HOLIDAYS: CalendarEvent[] = [
  {
    id: 'meb-2026-somestr',
    title: 'Yarıyıl Tatili (Sömestr)',
    startDate: '2026-01-19',
    endDate: '2026-01-30',
    type: 'semester',
    isNoDutyDay: true,
  },
  {
    id: 'meb-2026-ara-tatil-2',
    title: 'İkinci Dönem Ara Tatili',
    startDate: '2026-04-06',
    endDate: '2026-04-10',
    type: 'midterm',
    isNoDutyDay: true,
  },
  {
    id: 'meb-2026-23-nisan',
    title: '23 Nisan Ulusal Egemenlik ve Çocuk Bayramı',
    startDate: '2026-04-23',
    endDate: '2026-04-23',
    type: 'holiday',
    isNoDutyDay: true,
  },
  {
    id: 'meb-2026-1-mayis',
    title: '1 Mayıs Emek ve Dayanışma Günü',
    startDate: '2026-05-01',
    endDate: '2026-05-01',
    type: 'holiday',
    isNoDutyDay: true,
  },
  {
    id: 'meb-2026-19-mayis',
    title: "19 Mayıs Atatürk'ü Anma, Gençlik ve Spor Bayramı",
    startDate: '2026-05-19',
    endDate: '2026-05-19',
    type: 'holiday',
    isNoDutyDay: true,
  },
  {
    id: 'meb-2026-kurban',
    title: 'Kurban Bayramı Tatili',
    startDate: '2026-05-26',
    endDate: '2026-05-29',
    type: 'holiday',
    isNoDutyDay: true,
  },
  {
    id: 'meb-2026-15-temmuz',
    title: '15 Temmuz Demokrasi ve Millî Birlik Günü',
    startDate: '2026-07-15',
    endDate: '2026-07-15',
    type: 'holiday',
    isNoDutyDay: true,
  },
  {
    id: 'meb-2026-29-ekim',
    title: '29 Ekim Cumhuriyet Bayramı',
    startDate: '2026-10-29',
    endDate: '2026-10-29',
    type: 'holiday',
    isNoDutyDay: true,
  },
];

export const DEFAULT_SCHOOL_PROFILE: SchoolProfile = {
  id: 'school-demo-1',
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

export const DEFAULT_RULES: DutyRuleConfig = {
  hard: {
    preventOnLeave: true,
    preventOnExempt: true,
    preventOnUnavailableDays: true,
    preventConsecutiveDays: true,
    minDaysBetweenDuties: 1,
    enforceFixedBlockOnly: true,
  },
  soft: {
    balanceTotalDutiesWeight: 9,
    balanceDifficultyWeight: 8,
    balanceAreaRotationWeight: 7,
    balanceDayDistributionWeight: 7,
    balanceFridayFairnessWeight: 8,
    balanceMondayFairnessWeight: 6,
    prioritizeLongestRest: true,
  },
};
