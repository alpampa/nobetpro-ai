import { CalendarEvent, DutyRuleConfig, SchoolProfile, SoftConstraints } from '../types';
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
  id: 'school-default-1',
  il: 'İstanbul',
  ilce: 'Üsküdar',
  okulAdi: 'Okul Adı',
  okulTuru: 'İlkokul',
  ogretimSekli: 'Normal Öğretim',
  mudurAdi: 'Okul Müdürü',
  mudurUnvan: 'Okul Müdürü',
  mudurYrdAdi: 'Müdür Yardımcısı',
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

/**
 * Adalet modu presetleri (masaüstü program etiketleriyle uyumlu).
 * Tek tıkla tüm soft constraint ağırlıklarını birlikte uygular.
 */
export const FAIRNESS_PRESETS: {
  id: string;
  label: string;
  description: string;
  soft: SoftConstraints;
}[] = [
  {
    id: 'maximum_fairness',
    label: 'Maksimum Adalet',
    description:
      'Tüm adalet kriterleri en yüksek ağırlıkta: nöbet sayısı, zorluk, alan rotasyonu, gün dağılımı ve Cuma/Pazartesi dengesi birlikte optimize edilir.',
    soft: {
      balanceTotalDutiesWeight: 10,
      balanceDifficultyWeight: 10,
      balanceAreaRotationWeight: 10,
      balanceDayDistributionWeight: 10,
      balanceFridayFairnessWeight: 10,
      balanceMondayFairnessWeight: 10,
      prioritizeLongestRest: true,
    },
  },
  {
    id: 'high_fairness_balance',
    label: 'Yüksek Adalet & Denge',
    description:
      'Yüksek adalet ağırlıklarıyla dengeli dağıtım; günlük yük ve dinlenme dengesi öne çıkar, ekstrem yoğunlaşma engellenir.',
    soft: {
      balanceTotalDutiesWeight: 9,
      balanceDifficultyWeight: 8,
      balanceAreaRotationWeight: 8,
      balanceDayDistributionWeight: 8,
      balanceFridayFairnessWeight: 8,
      balanceMondayFairnessWeight: 7,
      prioritizeLongestRest: true,
    },
  },
  {
    id: 'full_staff_balanced',
    label: 'Kadro Tam Dengeli',
    description:
      'Kadro/limit uyumunu önceleyip toplam nöbet dağılımını eşitler; çift nöbeti minimize eder, rotasyon ağırlığı bir miktar geri çekilir.',
    soft: {
      balanceTotalDutiesWeight: 10,
      balanceDifficultyWeight: 9,
      balanceAreaRotationWeight: 5,
      balanceDayDistributionWeight: 7,
      balanceFridayFairnessWeight: 6,
      balanceMondayFairnessWeight: 5,
      prioritizeLongestRest: false,
    },
  },
  {
    id: 'friday_focus',
    label: 'Cuma Odaklı',
    description:
      'Cuma nöbeti adaletini en yüksek ağırlığa çeker; Cuma günü yükünün belirli öğretmenlerde birikmesini engeller.',
    soft: {
      balanceTotalDutiesWeight: 8,
      balanceDifficultyWeight: 7,
      balanceAreaRotationWeight: 7,
      balanceDayDistributionWeight: 7,
      balanceFridayFairnessWeight: 10,
      balanceMondayFairnessWeight: 8,
      prioritizeLongestRest: true,
    },
  },
];

/** Verilen soft ağırlıklar bir preset ile birebir aynıysa preset id'sini, aksi halde null döndürür. */
export function matchFairnessPresetId(soft: SoftConstraints): string | null {
  const preset = FAIRNESS_PRESETS.find((p) =>
    (Object.keys(p.soft) as (keyof SoftConstraints)[]).every((key) => p.soft[key] === soft[key])
  );
  return preset ? preset.id : null;
}
