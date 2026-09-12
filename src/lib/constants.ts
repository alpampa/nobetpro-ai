import { CalendarEvent, DutyRuleConfig, SchoolProfile } from '../types';
import { getCurrentAcademicYear } from './utils';

/**
 * MEB resmî çalışma takvimi kayıtları.
 *
 * ÖNEMLİ: Dini bayramlar (Ramazan/Kurban) hicri takvime göre her yıl ~11 gün kayar;
 * bu nedenle yıl hanesini otomatik kaydırmak YANLIŞ sonuç üretir. Her eğitim-öğretim
 * yılı için tarihler ayrıca tanımlanır. Tanımlı olmayan yıl için boş liste döner ve
 * kullanıcı tatilleri elle girer.
 */
type HolidaySeed = {
  title: string;
  startDate: string;
  endDate: string;
  type: CalendarEvent['type'];
  isNoDutyDay: boolean;
  halfDay?: boolean;
};

const MEB_HOLIDAYS_TABLE: Record<string, HolidaySeed[]> = {
  // 2026-2027 Eğitim-Öğretim Yılı (1 Eylül 2026 - 30 Haziran 2027)
  '2026-2027': [
    {
      title: '28 Ekim (Yarım Gün)',
      startDate: '2026-10-28',
      endDate: '2026-10-28',
      type: 'holiday',
      isNoDutyDay: false,
      halfDay: true,
    },
    {
      title: '29 Ekim Cumhuriyet Bayramı',
      startDate: '2026-10-29',
      endDate: '2026-10-29',
      type: 'holiday',
      isNoDutyDay: true,
    },
    {
      title: 'Birinci Dönem Ara Tatili',
      startDate: '2026-11-09',
      endDate: '2026-11-13',
      type: 'midterm',
      isNoDutyDay: true,
    },
    {
      title: 'Yılbaşı Tatili (1 Ocak)',
      startDate: '2027-01-01',
      endDate: '2027-01-01',
      type: 'holiday',
      isNoDutyDay: true,
    },
    {
      title: 'Yarıyıl Tatili (Sömestr)',
      startDate: '2027-01-25',
      endDate: '2027-02-05',
      type: 'semester',
      isNoDutyDay: true,
    },
    {
      title: 'Ramazan Bayramı Arefesi (Yarım Gün)',
      startDate: '2027-03-08',
      endDate: '2027-03-08',
      type: 'holiday',
      isNoDutyDay: false,
      halfDay: true,
    },
    {
      title: 'Ramazan Bayramı Tatili',
      startDate: '2027-03-09',
      endDate: '2027-03-11',
      type: 'holiday',
      isNoDutyDay: true,
    },
    {
      title: 'İkinci Dönem Ara Tatili',
      startDate: '2027-04-12',
      endDate: '2027-04-16',
      type: 'midterm',
      isNoDutyDay: true,
    },
    {
      title: '23 Nisan Ulusal Egemenlik ve Çocuk Bayramı',
      startDate: '2027-04-23',
      endDate: '2027-04-23',
      type: 'holiday',
      isNoDutyDay: true,
    },
    {
      title: '1 Mayıs Emek ve Dayanışma Günü',
      startDate: '2027-05-01',
      endDate: '2027-05-01',
      type: 'holiday',
      isNoDutyDay: true,
    },
    {
      title: 'Kurban Bayramı Arefesi (Yarım Gün)',
      startDate: '2027-05-15',
      endDate: '2027-05-15',
      type: 'holiday',
      isNoDutyDay: false,
      halfDay: true,
    },
    {
      // 19 Mayıs bu aralığa denk gelir; tekrar kayıt oluşmaması için aralıkta birleştirildi.
      title: 'Kurban Bayramı Tatili (19 Mayıs dahil)',
      startDate: '2027-05-16',
      endDate: '2027-05-19',
      type: 'holiday',
      isNoDutyDay: true,
    },
  ],
};

/** Başka bir tatil aralığının tamamen içinde kalan kayıtları temizler (mükerrer gün önleme). */
function dedupeContainedHolidays(seeds: HolidaySeed[]): HolidaySeed[] {
  return seeds.filter(
    (s) =>
      !seeds.some(
        (o) =>
          o !== s &&
          o.isNoDutyDay &&
          o.endDate > o.startDate &&
          s.startDate >= o.startDate &&
          s.endDate <= o.endDate
      )
  );
}

/**
 * Eğitim-Öğretim Yılı (1 Eylül - 30 Haziran) resmî MEB tatillerini döndürür.
 * Tanımlı olmayan yıllar için boş liste döner (çağıran taraf kullanıcıyı bilgilendirmelidir).
 */
export function getMebHolidaysForAcademicYear(academicYearStr?: string): CalendarEvent[] {
  const yearStr = academicYearStr || getCurrentAcademicYear();
  const seeds = MEB_HOLIDAYS_TABLE[yearStr];

  if (!seeds) {
    console.warn(
      `[NöbetAsistan] ${yearStr} eğitim-öğretim yılı için tanımlı MEB çalışma takvimi bulunamadı. Tatilleri elle ekleyiniz.`
    );
    return [];
  }

  return dedupeContainedHolidays(seeds).map((s, idx) => ({
    id: `meb-${yearStr}-${idx}-${s.startDate}`,
    title: s.title,
    startDate: s.startDate,
    endDate: s.endDate,
    type: s.type,
    isNoDutyDay: s.isNoDutyDay,
    ...(s.halfDay ? { halfDay: true } : {}),
  }));
}

/** Takvimi tanımlı eğitim-öğretim yılları. */
export const MEB_HOLIDAYS_ACADEMIC_YEARS: string[] = Object.keys(MEB_HOLIDAYS_TABLE);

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
