import { CalendarEvent, DutyRuleConfig, SchoolProfile } from '../types';
import { getCurrentAcademicYear } from './utils';

/**
 * Aktif Eğitim-Öğretim Yılı (1 Eylül - 30 Haziran) içindeki resmî MEB tatillerini oluşturur.
 * Örn: 2026-2027 Eğitim-Öğretim yılı için 1 Eylül 2026 ile 30 Haziran 2027 arasındaki tüm resmî tatilleri içerir.
 */
export function getMebHolidaysForAcademicYear(academicYearStr?: string): CalendarEvent[] {
  const yearStr = academicYearStr || getCurrentAcademicYear();
  const startYear = parseInt(yearStr.split('-')[0], 10) || 2026;
  const endYear = startYear + 1;

  return [
    {
      id: `meb-${startYear}-29-ekim`,
      title: '29 Ekim Cumhuriyet Bayramı',
      startDate: `${startYear}-10-29`,
      endDate: `${startYear}-10-29`,
      type: 'holiday',
      isNoDutyDay: true,
    },
    {
      id: `meb-${startYear}-ara-tatil-1`,
      title: 'Birinci Dönem Ara Tatili',
      startDate: `${startYear}-11-09`,
      endDate: `${startYear}-11-13`,
      type: 'midterm',
      isNoDutyDay: true,
    },
    {
      id: `meb-${endYear}-1-ocak`,
      title: 'Yılbaşı Tatili (1 Ocak)',
      startDate: `${endYear}-01-01`,
      endDate: `${endYear}-01-01`,
      type: 'holiday',
      isNoDutyDay: true,
    },
    {
      id: `meb-${endYear}-somestr`,
      title: 'Yarıyıl Tatili (Sömestr)',
      startDate: `${endYear}-01-25`,
      endDate: `${endYear}-02-05`,
      type: 'semester',
      isNoDutyDay: true,
    },
    {
      id: `meb-${endYear}-ramazan`,
      title: 'Ramazan Bayramı Tatili',
      startDate: `${endYear}-03-09`,
      endDate: `${endYear}-03-11`,
      type: 'holiday',
      isNoDutyDay: true,
    },
    {
      id: `meb-${endYear}-ara-tatil-2`,
      title: 'İkinci Dönem Ara Tatili',
      startDate: `${endYear}-04-12`,
      endDate: `${endYear}-04-16`,
      type: 'midterm',
      isNoDutyDay: true,
    },
    {
      id: `meb-${endYear}-23-nisan`,
      title: '23 Nisan Ulusal Egemenlik ve Çocuk Bayramı',
      startDate: `${endYear}-04-23`,
      endDate: `${endYear}-04-23`,
      type: 'holiday',
      isNoDutyDay: true,
    },
    {
      id: `meb-${endYear}-1-mayis`,
      title: '1 Mayıs Emek ve Dayanışma Günü',
      startDate: `${endYear}-05-01`,
      endDate: `${endYear}-05-01`,
      type: 'holiday',
      isNoDutyDay: true,
    },
    {
      id: `meb-${endYear}-kurban`,
      title: 'Kurban Bayramı Tatili',
      startDate: `${endYear}-05-16`,
      endDate: `${endYear}-05-19`,
      type: 'holiday',
      isNoDutyDay: true,
    },
    {
      id: `meb-${endYear}-19-mayis`,
      title: "19 Mayıs Atatürk'ü Anma, Gençlik ve Spor Bayramı",
      startDate: `${endYear}-05-19`,
      endDate: `${endYear}-05-19`,
      type: 'holiday',
      isNoDutyDay: true,
    },
  ];
}

export const MEB_2026_HOLIDAYS: CalendarEvent[] = getMebHolidaysForAcademicYear('2026-2027');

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
