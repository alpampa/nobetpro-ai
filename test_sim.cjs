"use strict";
var __assign = (this && this.__assign) || function () {
    __assign = Object.assign || function(t) {
        for (var s, i = 1, n = arguments.length; i < n; i++) {
            s = arguments[i];
            for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p))
                t[p] = s[p];
        }
        return t;
    };
    return __assign.apply(this, arguments);
};
Object.defineProperty(exports, "__esModule", { value: true });
var AssignmentOptimizer_1 = require("./src/engine/scheduling/AssignmentOptimizer");
var demoDataService_1 = require("./src/services/demoDataService");
var teachers = demoDataService_1.SAMPLE_TEACHERS.map(function (t) {
    if (t.name === 'Filiz YOKUŞ')
        return __assign(__assign({}, t), { totalPastDuties: 2, totalPastDoubleDuties: 1 });
    if (t.name === 'Tülay AKYOL')
        return __assign(__assign({}, t), { totalPastDuties: 2, totalPastDoubleDuties: 1 });
    if (t.name === 'Özlem ÖZOĞLU BOYRAZ')
        return __assign(__assign({}, t), { totalPastDuties: 2, totalPastDoubleDuties: 1 });
    if (t.name === 'Çiğdem AYDIN')
        return __assign(__assign({}, t), { totalPastDuties: 1, totalPastDoubleDuties: 0 });
    if (t.name === 'Pınar Ece ALPASLAN')
        return __assign(__assign({}, t), { totalPastDuties: 1, totalPastDoubleDuties: 0 });
    if (t.name === 'Mehri ATASOY')
        return __assign(__assign({}, t), { totalPastDuties: 1, totalPastDoubleDuties: 0 });
    if (t.name === 'Nurseven BALKANCI')
        return __assign(__assign({}, t), { totalPastDuties: 1, totalPastDoubleDuties: 0 });
    if (t.name === 'Gamze YUMAK')
        return __assign(__assign({}, t), { totalPastDuties: 3, totalPastDoubleDuties: 1 });
    if (t.name === 'Refref DÜĞENCİOĞLU')
        return __assign(__assign({}, t), { totalPastDuties: 2, totalPastDoubleDuties: 0 });
    if (t.name === 'Büşra KARACA')
        return __assign(__assign({}, t), { totalPastDuties: 3, totalPastDoubleDuties: 1 });
    if (t.name === 'Esengül PİŞİREN')
        return __assign(__assign({}, t), { totalPastDuties: 2, totalPastDoubleDuties: 0 });
    return t;
});
var activeTeachers = teachers.filter(function (t) { return t.active && t.name !== 'Gül AY' && t.name !== 'Belma ALOĞLU'; });
activeTeachers.forEach(function (t) {
    if (t.fixedBlock === 'İlkokul') {
        t.availability = { 0: 'unavailable', 1: 'available', 2: 'available', 3: 'available', 4: 'available', 5: 'available', 6: 'unavailable' };
    }
});
var req = {
    title: 'TEST 21 EYLÜL',
    startDate: '2026-09-21',
    endDate: '2026-10-02',
    includeWeekends: false,
    selectedAreaIds: demoDataService_1.SAMPLE_AREAS.map(function (a) { return a.id; }),
    savedPlans: []
};
var plan = AssignmentOptimizer_1.AssignmentOptimizer.generatePlan(req, activeTeachers, demoDataService_1.SAMPLE_AREAS, [], { hard: {} });
var groupedByDate = {};
plan.assignments.forEach(function (a) {
    var _a;
    if (!groupedByDate[a.date])
        groupedByDate[a.date] = { İlkokul: [], OkulÖncesi: [], ÖzelEğitim: [] };
    var tName = (_a = activeTeachers.find(function (t) { return t.id === a.teacherId; })) === null || _a === void 0 ? void 0 : _a.name;
    if (a.areaName.includes('Anasınıfı')) {
        groupedByDate[a.date].OkulÖncesi.push(tName);
    }
    else if (a.areaName.includes('Özel')) {
        groupedByDate[a.date].ÖzelEğitim.push(tName);
    }
    else {
        groupedByDate[a.date].İlkokul.push(tName);
    }
});
console.log("=== 1. HAFTA (21.09.2026 — 25.09.2026) ===");
['2026-09-21', '2026-09-22', '2026-09-23', '2026-09-24', '2026-09-25'].forEach(function (d) {
    var _a, _b;
    console.log("".concat(d, ": \u0130lkokul: [").concat((_a = groupedByDate[d]) === null || _a === void 0 ? void 0 : _a.İlkokul.join(', '), "] | \u00D6zel E\u011Fitim: [").concat((_b = groupedByDate[d]) === null || _b === void 0 ? void 0 : _b.ÖzelEğitim.join(', '), "]"));
});
console.log("\n=== 2. HAFTA (28.09.2026 — 02.10.2026) ===");
['2026-09-28', '2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02'].forEach(function (d) {
    var _a, _b;
    console.log("".concat(d, ": \u0130lkokul: [").concat((_a = groupedByDate[d]) === null || _a === void 0 ? void 0 : _a.İlkokul.join(', '), "] | \u00D6zel E\u011Fitim: [").concat((_b = groupedByDate[d]) === null || _b === void 0 ? void 0 : _b.ÖzelEğitim.join(', '), "]"));
});
var totals = {};
activeTeachers.forEach(function (t) {
    totals[t.name] = {
        past: t.totalPastDuties,
        pastDouble: t.totalPastDoubleDuties,
        current: plan.assignments.filter(function (a) { return a.teacherId === t.id; }).length,
    };
    totals[t.name].total = totals[t.name].past + totals[t.name].current;
});
console.log("\n=== DÖNEM TOPLAMLARI ===");
console.table(totals);
