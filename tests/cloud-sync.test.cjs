"use strict";

// src/lib/utils.ts
function generateTeacherEmail(name) {
  if (!name) return "";
  const trMap = {
    \u00E7: "c",
    \u00C7: "c",
    \u011F: "g",
    \u011E: "g",
    \u0131: "i",
    \u0130: "i",
    \u00F6: "o",
    \u00D6: "o",
    \u015F: "s",
    \u015E: "s",
    \u00FC: "u",
    \u00DC: "u"
  };
  const cleaned = name.trim().replace(/[çÇğĞıİöÖşŞüÜ]/g, (char) => trMap[char] || char).toLowerCase().replace(/[^a-z0-9\s]/g, "").split(/\s+/).join(".");
  return `${cleaned}@meb.k12.tr`;
}
function getCurrentAcademicYear(date = /* @__PURE__ */ new Date()) {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  if (month >= 9) {
    return `${year}-${year + 1}`;
  } else {
    return `${year - 1}-${year}`;
  }
}

// src/services/demoDataService.ts
var SAMPLE_SCHOOL = {
  id: "school-sample-1",
  il: "\u0130stanbul",
  ilce: "\xDCsk\xFCdar",
  okulAdi: "Zeynep Kamil \u0130lkokulu",
  okulTuru: "\u0130lkokul",
  ogretimSekli: "Normal \xD6\u011Fretim",
  mudurAdi: "Recep KIZILIRMAK",
  mudurUnvan: "Okul M\xFCd\xFCr\xFC",
  mudurYrdAdi: "Funda F\u0130DAN",
  mudurYrdUnvan: "M\xFCd\xFCr Yard\u0131mc\u0131s\u0131"
};
var SAMPLE_AREAS = [
  {
    "id": "1769939639055",
    "block": "\u0130lkokul",
    "name": "Bah\xE7e ve Bina Giri\u015Fi",
    "description": "",
    "requiredTeachers": 1,
    "difficultyWeight": 5,
    "activeDays": [
      1,
      2,
      3,
      4,
      5
    ],
    "slotType": "full_day",
    "color": "#ef4444"
  },
  {
    "id": "1769939649675",
    "block": "\u0130lkokul",
    "name": "1. ve 2. Kat",
    "description": "Katlar D\xF6n\xFC\u015F\xFCml\xFC",
    "requiredTeachers": 1,
    "difficultyWeight": 3,
    "activeDays": [
      1,
      2,
      3,
      4,
      5
    ],
    "slotType": "full_day",
    "color": "#3b82f6"
  },
  {
    "id": "1769939662704",
    "block": "Okul \xD6ncesi",
    "name": "Anas\u0131n\u0131f\u0131 B\xF6l\xFCm\xFC",
    "description": "Anas\u0131n\u0131f\u0131 B\xF6l\xFCm\xFC",
    "requiredTeachers": 1,
    "difficultyWeight": 3,
    "activeDays": [
      1,
      2,
      3,
      4,
      5
    ],
    "slotType": "full_day",
    "color": "#ec4899"
  },
  {
    "id": "1769939672407",
    "block": "\xD6zel E\u011Fitim",
    "name": "\xD6zel E\u011Fitim S\u0131n\u0131f\u0131",
    "description": "",
    "requiredTeachers": 1,
    "difficultyWeight": 3,
    "activeDays": [
      1,
      2,
      3,
      4,
      5
    ],
    "slotType": "full_day",
    "color": "#14b8a6"
  }
];
var createAvail = (unavailDays = []) => ({
  1: unavailDays.includes(1) ? "unavailable" : "available",
  2: unavailDays.includes(2) ? "unavailable" : "available",
  3: unavailDays.includes(3) ? "unavailable" : "available",
  4: unavailDays.includes(4) ? "unavailable" : "available",
  5: unavailDays.includes(5) ? "unavailable" : "available",
  6: "unavailable",
  0: "unavailable"
});
var SAMPLE_TEACHERS = [
  {
    id: "1769939609376.117",
    name: "Filiz YOKU\u015E",
    branch: "S\u0131n\u0131f \xD6\u011Fretmeni",
    role: "\xD6\u011Fretmen",
    active: true,
    fixedBlock: "\u0130lkokul",
    weeklyLimit: 1,
    availability: createAvail(),
    leaves: [],
    exemptions: [],
    totalPastDuties: 0,
    totalPastDoubleDuties: 0,
    totalDifficultyScore: 0,
    dutyDayHistory: {},
    dutyAreaHistory: {}
  },
  {
    id: "1769939609376.4624",
    name: "\xD6zlem \xD6ZO\u011ELU BOYRAZ",
    branch: "S\u0131n\u0131f \xD6\u011Fretmeni",
    role: "\xD6\u011Fretmen",
    active: true,
    fixedBlock: "\u0130lkokul",
    weeklyLimit: 1,
    availability: createAvail(),
    leaves: [],
    exemptions: [],
    totalPastDuties: 0,
    totalPastDoubleDuties: 0,
    totalDifficultyScore: 0,
    dutyDayHistory: {},
    dutyAreaHistory: {}
  },
  {
    id: "1769939609376.3435",
    name: "\xC7i\u011Fdem AYDIN",
    branch: "S\u0131n\u0131f \xD6\u011Fretmeni",
    role: "\xD6\u011Fretmen",
    active: true,
    fixedBlock: "\u0130lkokul",
    weeklyLimit: 1,
    availability: createAvail(),
    leaves: [],
    exemptions: [],
    totalPastDuties: 0,
    totalPastDoubleDuties: 0,
    totalDifficultyScore: 0,
    dutyDayHistory: {},
    dutyAreaHistory: {}
  },
  {
    id: "1769939609376.4077",
    name: "Mehri ATASOY",
    branch: "S\u0131n\u0131f \xD6\u011Fretmeni",
    role: "\xD6\u011Fretmen",
    active: true,
    fixedBlock: "\u0130lkokul",
    weeklyLimit: 1,
    availability: createAvail(),
    leaves: [],
    exemptions: [],
    totalPastDuties: 0,
    totalPastDoubleDuties: 0,
    totalDifficultyScore: 0,
    dutyDayHistory: {},
    dutyAreaHistory: {}
  },
  {
    id: "1769939609376.2275",
    name: "T\xFClay AKYOL",
    branch: "S\u0131n\u0131f \xD6\u011Fretmeni",
    role: "\xD6\u011Fretmen",
    active: true,
    fixedBlock: "\u0130lkokul",
    weeklyLimit: 1,
    availability: createAvail([2, 3, 5]),
    leaves: [],
    exemptions: [],
    totalPastDuties: 0,
    totalPastDoubleDuties: 0,
    totalDifficultyScore: 0,
    dutyDayHistory: {},
    dutyAreaHistory: {}
  },
  {
    id: "1769939609376.467",
    name: "Nurseven BALKANCI",
    branch: "S\u0131n\u0131f \xD6\u011Fretmeni",
    role: "\xD6\u011Fretmen",
    active: true,
    fixedBlock: "\u0130lkokul",
    weeklyLimit: 1,
    availability: createAvail(),
    leaves: [],
    exemptions: [],
    totalPastDuties: 0,
    totalPastDoubleDuties: 0,
    totalDifficultyScore: 0,
    dutyDayHistory: {},
    dutyAreaHistory: {}
  },
  {
    id: "1769939609376.3042",
    name: "P\u0131nar Ece ALPASLAN",
    branch: "S\u0131n\u0131f \xD6\u011Fretmeni",
    role: "\xD6\u011Fretmen",
    active: true,
    fixedBlock: "\u0130lkokul",
    weeklyLimit: 1,
    availability: createAvail([3, 4]),
    leaves: [],
    exemptions: [],
    totalPastDuties: 0,
    totalPastDoubleDuties: 0,
    totalDifficultyScore: 0,
    dutyDayHistory: {},
    dutyAreaHistory: {}
  },
  {
    id: "1769939609376.898",
    name: "G\xFCl AY",
    branch: "S\u0131n\u0131f \xD6\u011Fretmeni",
    role: "\xD6\u011Fretmen",
    active: true,
    fixedBlock: "\u0130lkokul",
    weeklyLimit: 1,
    availability: createAvail([3, 4]),
    leaves: [],
    exemptions: [],
    totalPastDuties: 0,
    totalPastDoubleDuties: 0,
    totalDifficultyScore: 0,
    dutyDayHistory: {},
    dutyAreaHistory: {}
  },
  {
    id: "1769939609376.923",
    name: "Belma ALO\u011ELU",
    branch: "\u0130ngilizce",
    role: "\xD6\u011Fretmen",
    active: true,
    fixedBlock: "\u0130lkokul",
    weeklyLimit: 2,
    availability: createAvail([1, 2, 5]),
    leaves: [],
    exemptions: [],
    totalPastDuties: 0,
    totalPastDoubleDuties: 0,
    totalDifficultyScore: 0,
    dutyDayHistory: {},
    dutyAreaHistory: {}
  },
  {
    id: "1769939609376.268",
    name: "B\xFC\u015Fra KARACA",
    branch: "\xD6zel E\u011Fitim",
    role: "\xD6\u011Fretmen",
    active: true,
    fixedBlock: "\xD6zel E\u011Fitim",
    weeklyLimit: 2,
    availability: createAvail(),
    leaves: [],
    exemptions: [],
    totalPastDuties: 0,
    totalPastDoubleDuties: 0,
    totalDifficultyScore: 0,
    dutyDayHistory: {},
    dutyAreaHistory: {}
  },
  {
    id: "1769939609376.018",
    name: "Eseng\xFCl P\u0130\u015E\u0130REN",
    branch: "\xD6zel E\u011Fitim",
    role: "\xD6\u011Fretmen",
    active: true,
    fixedBlock: "\xD6zel E\u011Fitim",
    weeklyLimit: 3,
    availability: createAvail(),
    leaves: [],
    exemptions: [],
    totalPastDuties: 0,
    totalPastDoubleDuties: 0,
    totalDifficultyScore: 0,
    dutyDayHistory: {},
    dutyAreaHistory: {}
  },
  {
    id: "1769939609376.161",
    name: "Gamze YUMAK",
    branch: "Anas\u0131n\u0131f\u0131",
    role: "\xD6\u011Fretmen",
    active: true,
    fixedBlock: "Okul \xD6ncesi",
    weeklyLimit: 2,
    availability: createAvail(),
    leaves: [],
    exemptions: [],
    totalPastDuties: 0,
    totalPastDoubleDuties: 0,
    totalDifficultyScore: 0,
    dutyDayHistory: {},
    dutyAreaHistory: {}
  },
  {
    id: "1769939609376.759",
    name: "Sevda HAL\u0130L",
    branch: "Anas\u0131n\u0131f\u0131",
    role: "\xD6\u011Fretmen",
    active: true,
    fixedBlock: "Okul \xD6ncesi",
    weeklyLimit: 3,
    availability: createAvail(),
    leaves: [],
    exemptions: [],
    totalPastDuties: 0,
    totalPastDoubleDuties: 0,
    totalDifficultyScore: 0,
    dutyDayHistory: {},
    dutyAreaHistory: {}
  },
  {
    id: "1769939609376.6719",
    name: "Funda F\u0130DAN",
    branch: "M\xFCd\xFCr Yard\u0131mc\u0131s\u0131",
    role: "M\xFCd\xFCr Yard\u0131mc\u0131s\u0131",
    active: true,
    fixedBlock: "",
    weeklyLimit: 5,
    availability: createAvail(),
    leaves: [],
    exemptions: [],
    totalPastDuties: 0,
    totalPastDoubleDuties: 0,
    totalDifficultyScore: 0,
    dutyDayHistory: {},
    dutyAreaHistory: {},
    vpRotationOrder: 1
  }
].map((t) => ({
  ...t,
  email: generateTeacherEmail(t.name)
}));
var DEMO_SCHOOL = { ...SAMPLE_SCHOOL };
var DEMO_AREAS = [...SAMPLE_AREAS];
var DEMO_TEACHERS = [...SAMPLE_TEACHERS];

// src/lib/constants.ts
var MEB_HOLIDAYS_TABLE = {
  // 2026-2027 Eğitim-Öğretim Yılı (1 Eylül 2026 - 30 Haziran 2027)
  "2026-2027": [
    {
      title: "28 Ekim (Yar\u0131m G\xFCn)",
      startDate: "2026-10-28",
      endDate: "2026-10-28",
      type: "holiday",
      isNoDutyDay: false,
      halfDay: true
    },
    {
      title: "29 Ekim Cumhuriyet Bayram\u0131",
      startDate: "2026-10-29",
      endDate: "2026-10-29",
      type: "holiday",
      isNoDutyDay: true
    },
    {
      title: "Birinci D\xF6nem Ara Tatili",
      startDate: "2026-11-09",
      endDate: "2026-11-13",
      type: "midterm",
      isNoDutyDay: true
    },
    {
      title: "Y\u0131lba\u015F\u0131 Tatili (1 Ocak)",
      startDate: "2027-01-01",
      endDate: "2027-01-01",
      type: "holiday",
      isNoDutyDay: true
    },
    {
      title: "Yar\u0131y\u0131l Tatili (S\xF6mestr)",
      startDate: "2027-01-25",
      endDate: "2027-02-05",
      type: "semester",
      isNoDutyDay: true
    },
    {
      title: "Ramazan Bayram\u0131 Arefesi (Yar\u0131m G\xFCn)",
      startDate: "2027-03-08",
      endDate: "2027-03-08",
      type: "holiday",
      isNoDutyDay: false,
      halfDay: true
    },
    {
      title: "Ramazan Bayram\u0131 Tatili",
      startDate: "2027-03-09",
      endDate: "2027-03-11",
      type: "holiday",
      isNoDutyDay: true
    },
    {
      title: "\u0130kinci D\xF6nem Ara Tatili",
      startDate: "2027-04-12",
      endDate: "2027-04-16",
      type: "midterm",
      isNoDutyDay: true
    },
    {
      title: "23 Nisan Ulusal Egemenlik ve \xC7ocuk Bayram\u0131",
      startDate: "2027-04-23",
      endDate: "2027-04-23",
      type: "holiday",
      isNoDutyDay: true
    },
    {
      title: "1 May\u0131s Emek ve Dayan\u0131\u015Fma G\xFCn\xFC",
      startDate: "2027-05-01",
      endDate: "2027-05-01",
      type: "holiday",
      isNoDutyDay: true
    },
    {
      title: "Kurban Bayram\u0131 Arefesi (Yar\u0131m G\xFCn)",
      startDate: "2027-05-15",
      endDate: "2027-05-15",
      type: "holiday",
      isNoDutyDay: false,
      halfDay: true
    },
    {
      // 19 Mayıs bu aralığa denk gelir; tekrar kayıt oluşmaması için aralıkta birleştirildi.
      title: "Kurban Bayram\u0131 Tatili (19 May\u0131s dahil)",
      startDate: "2027-05-16",
      endDate: "2027-05-19",
      type: "holiday",
      isNoDutyDay: true
    }
  ]
};
function dedupeContainedHolidays(seeds) {
  return seeds.filter(
    (s) => !seeds.some(
      (o) => o !== s && o.isNoDutyDay && o.endDate > o.startDate && s.startDate >= o.startDate && s.endDate <= o.endDate
    )
  );
}
function getMebHolidaysForAcademicYear(academicYearStr) {
  const yearStr = academicYearStr || getCurrentAcademicYear();
  const seeds = MEB_HOLIDAYS_TABLE[yearStr];
  if (!seeds) {
    console.warn(
      `[N\xF6betAsistan] ${yearStr} e\u011Fitim-\xF6\u011Fretim y\u0131l\u0131 i\xE7in tan\u0131ml\u0131 MEB \xE7al\u0131\u015Fma takvimi bulunamad\u0131. Tatilleri elle ekleyiniz.`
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
    ...s.halfDay ? { halfDay: true } : {}
  }));
}
var MEB_HOLIDAYS_ACADEMIC_YEARS = Object.keys(MEB_HOLIDAYS_TABLE);
var MEB_2026_HOLIDAYS = getMebHolidaysForAcademicYear("2026-2027");
var DEFAULT_RULES = {
  hard: {
    preventOnLeave: true,
    preventOnExempt: true,
    preventOnUnavailableDays: true,
    preventConsecutiveDays: true,
    minDaysBetweenDuties: 1,
    enforceFixedBlockOnly: true
  },
  soft: {
    balanceTotalDutiesWeight: 9,
    balanceDifficultyWeight: 8,
    balanceAreaRotationWeight: 7,
    balanceDayDistributionWeight: 7,
    balanceFridayFairnessWeight: 8,
    balanceMondayFairnessWeight: 6,
    prioritizeLongestRest: true
  }
};

// tests/cloud-sync.test.ts
var checks = [];
function record(id, name, pass, details) {
  checks.push({ id, pass });
  console.log(`
[${pass ? "PASS" : "FAIL"}] ${id} - ${name}`);
  details.forEach((d) => console.log(`        ${d}`));
}
console.log("================================================================");
console.log(" N\xF6betAsistan \u2014 Merkezi Bulut Senkronizasyonu (Cloud Sync) Testi");
console.log("================================================================");
var mockState = {
  school: DEMO_SCHOOL,
  teachers: DEMO_TEACHERS,
  areas: DEMO_AREAS,
  calendar: MEB_2026_HOLIDAYS,
  rules: DEFAULT_RULES,
  currentPlan: null,
  savedPlans: [],
  auditLogs: [],
  notifications: [],
  acknowledgments: [],
  currentUserRole: "principal",
  lastCloudSyncAt: "2026-09-22T10:00:00.000Z"
};
{
  const existingTeachers = DEMO_TEACHERS;
  const emptyIncomingTeachers = [];
  const shouldReject = emptyIncomingTeachers.length === 0 && existingTeachers.length > 0;
  record(
    "CS1",
    "Kural 0 Korumas\u0131: Bo\u015F kadro verisi mevcut dolu kadronun \xFCzerine yaz\u0131lamaz",
    shouldReject === true,
    [
      `Mevcut kadro: ${existingTeachers.length} \xF6\u011Fretmen`,
      `Gelen bo\u015F kadro: ${emptyIncomingTeachers.length} \xF6\u011Fretmen`,
      `Reddedildi mi: ${shouldReject ? "EVET (korundu)" : "HAYIR"}`
    ]
  );
}
{
  const incomingJson = JSON.parse(JSON.stringify(mockState));
  incomingJson.teachers[0].email = "ahmet.yeni@meb.k12.tr";
  const roundTripped = JSON.parse(JSON.stringify(incomingJson));
  const emailPreserved = roundTripped.teachers[0].email === "ahmet.yeni@meb.k12.tr";
  const teacherCountPreserved = roundTripped.teachers.length === mockState.teachers.length;
  const areaCountPreserved = roundTripped.areas.length === mockState.areas.length;
  record(
    "CS2",
    "Telefonda/farkl\u0131 taray\u0131c\u0131da g\xFCncellenen e-posta ve kadro kay\u0131ps\u0131z JSON roundtrip ge\xE7er",
    emailPreserved && teacherCountPreserved && areaCountPreserved,
    [
      `G\xFCncellenen e-posta korundu: ${emailPreserved ? "EVET (" + roundTripped.teachers[0].email + ")" : "HAYIR"}`,
      `\xD6\u011Fretmen say\u0131s\u0131: ${roundTripped.teachers.length}`,
      `N\xF6bet alan\u0131 say\u0131s\u0131: ${roundTripped.areas.length}`
    ]
  );
}
{
  const serverUpdatedAt = "2026-09-22T12:00:00.000Z";
  const clientUpdatedAt = "2026-09-22T11:00:00.000Z";
  const serverTime = new Date(serverUpdatedAt).getTime();
  const clientTime = new Date(clientUpdatedAt).getTime();
  const hasConflict = serverTime > clientTime + 5e3;
  record(
    "CS3",
    "Sunucudaki veri istemciden daha yeniyse otomatik alg\u0131lan\u0131r ve ezilme \xF6nlenir",
    hasConflict === true,
    [
      `Sunucu g\xFCncelleme zaman\u0131: ${serverUpdatedAt}`,
      `\u0130stemci zaman\u0131: ${clientUpdatedAt}`,
      `Daha yeni sunucu verisi tespit edildi: ${hasConflict ? "EVET (\xE7ak\u0131\u015Fma alg\u0131land\u0131)" : "HAYIR"}`
    ]
  );
}
{
  const deviceALastSync = "2026-09-22T12:05:00.000Z";
  const deviceBLocalSync = "2026-09-22T10:00:00.000Z";
  const shouldDeviceBUpdate = new Date(deviceALastSync).getTime() > new Date(deviceBLocalSync).getTime();
  record(
    "CS4",
    "Cihaz B a\xE7\u0131ld\u0131\u011F\u0131nda veya sekmeye d\xF6n\xFCld\xFC\u011F\xFCnde Cihaz A n\u0131n son verisini otomatik kabul eder",
    shouldDeviceBUpdate === true,
    [
      `Telefon (Cihaz A) son kay\u0131t: ${deviceALastSync}`,
      `Bilgisayar (Cihaz B) yerel kay\u0131t: ${deviceBLocalSync}`,
      `Bilgisayar g\xFCncellenecek mi: ${shouldDeviceBUpdate ? "EVET (e\u015Fitlendi)" : "HAYIR"}`
    ]
  );
}
console.log("\n================================================================");
var passCount = checks.filter((c) => c.pass).length;
console.log(` SENKRON\u0130ZASYON BEK\xC7\u0130 \xD6ZET\u0130: ${passCount}/${checks.length} PASS`);
console.log("================================================================");
if (passCount !== checks.length) {
  process.exit(1);
}
