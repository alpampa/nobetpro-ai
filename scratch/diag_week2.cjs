"use strict";

// src/lib/utils.ts
function getDayNameTR(dateStr) {
  if (!dateStr) return "";
  const date = /* @__PURE__ */ new Date(dateStr + "T00:00:00");
  return date.toLocaleDateString("tr-TR", { weekday: "long" });
}
function getWeekNumber(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 864e5 + 1) / 7);
}
function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substring(2, 7);
}
function toLocalDateISO(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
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

// src/lib/exemption.ts
var DAY_NAMES_TR = ["Pazar", "Pazartesi", "Sal\u0131", "\xC7ar\u015Famba", "Per\u015Fembe", "Cuma", "Cumartesi"];
function hasFullWeekExemption(teacher) {
  const active = teacher.exemptions?.filter((e) => e.active) ?? [];
  const full = active.find((e) => !e.appliesToDays || e.appliesToDays.length === 0);
  if (full) {
    return { exempt: true, reason: `${full.type}${full.notes ? ` \u2014 ${full.notes}` : ""}` };
  }
  return { exempt: false };
}
function isExemptOnDay(teacher, dayOfWeek) {
  const full = hasFullWeekExemption(teacher);
  if (full.exempt) return full;
  const active = teacher.exemptions?.filter((e) => e.active) ?? [];
  const dayHit = active.find((e) => e.appliesToDays?.includes(dayOfWeek));
  if (dayHit) {
    return {
      exempt: true,
      reason: `${dayHit.type} (yaln\u0131zca ${DAY_NAMES_TR[dayOfWeek] ?? "belirli g\xFCnler"})${dayHit.notes ? ` \u2014 ${dayHit.notes}` : ""}`
    };
  }
  return { exempt: false };
}

// src/engine/scheduling/DoubleDutyQueueManager.ts
function isFirstGradeTeacher(t) {
  const text = `${t.branch || ""} ${t.sinifSube || ""} ${t.fixedBlock || ""} ${t.name || ""}`.toLowerCase();
  return text.includes("1. s\u0131n\u0131f") || text.includes("1.s\u0131n\u0131f") || text.includes("1-a") || text.includes("1-b") || text.includes("1-c") || text.includes("1-d") || text.includes("1/a") || text.includes("1/b") || text.includes("1/c") || text.includes("1/d") || /\b1[a-d]\b/i.test(text);
}
var DoubleDutyQueueManager = class {
  states = {};
  constructor(teachers2, initialStates) {
    if (initialStates && Object.keys(initialStates).length > 0) {
      this.states = { ...initialStates };
    } else {
      this.initializeBlockQueues(teachers2);
    }
  }
  /**
   * Initializes queue per block if not existing
   */
  initializeBlockQueues(teachers2) {
    const blockGroups = {};
    teachers2.forEach((t) => {
      if (!t.active) return;
      const block = t.fixedBlock || (t.branch.toLowerCase().includes("anas\u0131n\u0131f\u0131") || t.branch.toLowerCase().includes("okul \xF6ncesi") ? "Okul \xD6ncesi" : t.branch.toLowerCase().includes("\xF6zel e\u011Fitim") ? "\xD6zel E\u011Fitim" : "\u0130lkokul");
      if (!blockGroups[block]) blockGroups[block] = [];
      blockGroups[block].push(t);
    });
    Object.keys(blockGroups).forEach((block) => {
      if (!this.states[block]) {
        const teacherIds = blockGroups[block].sort((a, b) => {
          const aIs1 = isFirstGradeTeacher(a) ? 1 : 0;
          const bIs1 = isFirstGradeTeacher(b) ? 1 : 0;
          if (aIs1 !== bIs1) return aIs1 - bIs1;
          return (a.totalPastDuties || 0) - (b.totalPastDuties || 0) || a.name.localeCompare(b.name, "tr");
        }).map((t) => t.id);
        this.states[block] = {
          block,
          cycleNumber: 1,
          queue: teacherIds,
          completedInCurrentCycle: []
        };
      }
    });
  }
  /**
   * Returns candidates in block prioritized by double duty cycle queue
   */
  getQueuePriority(teacherId, block) {
    const state = this.states[block];
    if (!state) return 0;
    const hasCompleted = state.completedInCurrentCycle.includes(teacherId);
    if (hasCompleted) {
      return -1e3;
    }
    const indexInQueue = state.queue.indexOf(teacherId);
    if (indexInQueue !== -1) {
      return 1e3 - indexInQueue * 50;
    }
    return 0;
  }
  /**
   * Records a double duty completed by a teacher
   */
  recordDoubleDuty(teacherId, block, allBlockTeacherIds) {
    let state = this.states[block];
    if (!state) {
      this.states[block] = {
        block,
        cycleNumber: 1,
        queue: [...allBlockTeacherIds],
        completedInCurrentCycle: []
      };
      state = this.states[block];
    }
    if (!state.completedInCurrentCycle.includes(teacherId)) {
      state.completedInCurrentCycle.push(teacherId);
    }
    const eligibleCount = allBlockTeacherIds.length;
    if (state.completedInCurrentCycle.length >= eligibleCount && eligibleCount > 0) {
      state.cycleNumber += 1;
      state.completedInCurrentCycle = [];
      const oldQueue = [...state.queue];
      state.queue = [...oldQueue.slice(1), oldQueue[0]];
    }
  }
  getState(block) {
    return this.states[block];
  }
  getAllStates() {
    return this.states;
  }
};

// src/engine/scheduling/FairnessCalculator.ts
function blockOfTeacher(t) {
  if (t.role === "M\xFCd\xFCr Yard\u0131mc\u0131s\u0131") return "\u0130dare";
  const branch = (t.branch || "").toLowerCase();
  const fixed = (t.fixedBlock || "").toLowerCase();
  if (fixed.includes("anas\u0131n\u0131f\u0131") || fixed.includes("okul \xF6ncesi") || fixed.includes("anaokulu") || branch.includes("anas\u0131n\u0131f\u0131") || branch.includes("okul \xF6ncesi") || branch.includes("anaokulu")) {
    return "Okul \xD6ncesi";
  }
  if (fixed.includes("\xF6zel e\u011Fitim") || branch.includes("\xF6zel e\u011Fitim")) {
    return "\xD6zel E\u011Fitim";
  }
  return "\u0130lkokul";
}
var FairnessCalculator = class {
  static calculate(assignments, teachers2, areas2) {
    const validTeachers = teachers2.filter((t) => t.active && !hasFullWeekExemption(t).exempt);
    if (assignments.length === 0 || validTeachers.length === 0) {
      return {
        overallScore: 100,
        dutyCountScore: 100,
        difficultyScore: 100,
        dayDistributionScore: 100,
        areaRotationScore: 100,
        fridayFairnessScore: 100,
        doubleDutyFairnessScore: 100,
        restBalanceScore: 100,
        weeklyMaxMinDiff: {},
        monthlyMaxMinDiff: {},
        yearlyMaxMinDiff: {},
        yearlyDoubleDutyMaxMinDiff: {},
        blockScores: {},
        explanations: ["Hen\xFCz atanm\u0131\u015F n\xF6bet g\xF6revi bulunmuyor."]
      };
    }
    const teacherDutyCounts = {};
    const teacherDifficulty = {};
    const teacherFridayCounts = {};
    const teacherAreaCounts = {};
    const teacherAssignmentsByDate = {};
    validTeachers.forEach((t) => {
      teacherDutyCounts[t.id] = 0;
      teacherDifficulty[t.id] = 0;
      teacherFridayCounts[t.id] = 0;
      teacherAreaCounts[t.id] = {};
      teacherAssignmentsByDate[t.id] = [];
    });
    assignments.forEach((a) => {
      if (!a.teacherId || !teacherDutyCounts.hasOwnProperty(a.teacherId)) return;
      teacherDutyCounts[a.teacherId] = (teacherDutyCounts[a.teacherId] || 0) + 1;
      teacherDifficulty[a.teacherId] = (teacherDifficulty[a.teacherId] || 0) + (a.areaDifficulty || 3);
      teacherAssignmentsByDate[a.teacherId].push(a.date);
      if (a.dayOfWeek === 5) {
        teacherFridayCounts[a.teacherId] = (teacherFridayCounts[a.teacherId] || 0) + 1;
      }
      if (!teacherAreaCounts[a.teacherId]) teacherAreaCounts[a.teacherId] = {};
      teacherAreaCounts[a.teacherId][a.areaId] = (teacherAreaCounts[a.teacherId][a.areaId] || 0) + 1;
    });
    const blockMap = {};
    validTeachers.forEach((t) => {
      const b = blockOfTeacher(t);
      if (!blockMap[b]) blockMap[b] = [];
      blockMap[b].push(t);
    });
    const weeklyMaxMinDiff = {};
    const monthlyMaxMinDiff = {};
    const yearlyMaxMinDiff = {};
    const yearlyDoubleDutyMaxMinDiff = {};
    const blockScores = {};
    const explanations = [];
    Object.keys(blockMap).forEach((blockName) => {
      const bTeachers = blockMap[blockName];
      if (bTeachers.length === 0) return;
      const planCounts = bTeachers.map((t) => teacherDutyCounts[t.id] || 0);
      const planMax = Math.max(...planCounts);
      const planMin = Math.min(...planCounts);
      weeklyMaxMinDiff[blockName] = { max: planMax, min: planMin, diff: planMax - planMin };
      monthlyMaxMinDiff[blockName] = { max: planMax, min: planMin, diff: planMax - planMin };
      const yearlyCounts = bTeachers.map((t) => (t.totalPastDuties || 0) + (teacherDutyCounts[t.id] || 0));
      const yMax = Math.max(...yearlyCounts);
      const yMin = Math.min(...yearlyCounts);
      yearlyMaxMinDiff[blockName] = { max: yMax, min: yMin, diff: yMax - yMin };
      const doubleCounts = bTeachers.map(
        (t) => (t.totalPastDoubleDuties || 0) + Math.max(0, (teacherDutyCounts[t.id] || 0) - 1)
      );
      const dMax = Math.max(...doubleCounts);
      const dMin = Math.min(...doubleCounts);
      yearlyDoubleDutyMaxMinDiff[blockName] = { max: dMax, min: dMin, diff: dMax - dMin };
      const bCountScore = this.computeDeviationScore(yearlyCounts);
      const bDoubleScore = this.computeDeviationScore(doubleCounts);
      const bBlockScore = Math.round(bCountScore * 0.6 + bDoubleScore * 0.4);
      blockScores[blockName] = bBlockScore;
      explanations.push(
        `\u{1F4CC} ${blockName} B\xF6l\xFCm\xFC: Y\u0131ll\u0131k toplam n\xF6bet fark\u0131 ${yMax - yMin} (Min: ${yMin}, Max: ${yMax}), Y\u0131ll\u0131k \xE7ift n\xF6bet fark\u0131 ${dMax - dMin} (Min: ${dMin}, Max: ${dMax}).`
      );
    });
    const allYearlyCounts = validTeachers.map(
      (t) => (t.totalPastDuties || 0) + (teacherDutyCounts[t.id] || 0)
    );
    const countScore = this.computeDeviationScore(allYearlyCounts);
    const diffs = Object.values(teacherDifficulty);
    const difficultyScore = this.computeDeviationScore(diffs);
    const fridays = Object.values(teacherFridayCounts);
    const fridayScore = this.computeDeviationScore(fridays);
    let rotationScoreSum = 0;
    validTeachers.forEach((t) => {
      const distinctAreas = Object.keys(teacherAreaCounts[t.id] || {}).length;
      const totalDuties = teacherDutyCounts[t.id] || 0;
      if (totalDuties <= 1) {
        rotationScoreSum += 100;
      } else {
        const ratio = Math.min(1, distinctAreas / Math.min(totalDuties, Math.max(1, areas2.length - 1)));
        rotationScoreSum += Math.round(ratio * 100);
      }
    });
    const areaRotationScore = Math.round(rotationScoreSum / validTeachers.length);
    const allDoubleCounts = validTeachers.map(
      (t) => (t.totalPastDoubleDuties || 0) + Math.max(0, (teacherDutyCounts[t.id] || 0) - 1)
    );
    const doubleDutyFairnessScore = this.computeDeviationScore(allDoubleCounts);
    let restScoreSum = 0;
    validTeachers.forEach((t) => {
      const dates = teacherAssignmentsByDate[t.id].sort();
      if (dates.length <= 1) {
        restScoreSum += 100;
      } else {
        let minGap = 999;
        for (let i = 1; i < dates.length; i++) {
          const d1 = /* @__PURE__ */ new Date(dates[i - 1] + "T00:00:00");
          const d2 = /* @__PURE__ */ new Date(dates[i] + "T00:00:00");
          const gap = Math.round((d2.getTime() - d1.getTime()) / (1e3 * 60 * 60 * 24));
          if (gap < minGap) minGap = gap;
        }
        if (minGap >= 3) restScoreSum += 100;
        else if (minGap === 2) restScoreSum += 85;
        else if (minGap === 1) restScoreSum += 50;
        else restScoreSum += 30;
      }
    });
    const restBalanceScore = Math.round(restScoreSum / validTeachers.length);
    const dayDistributionScore = Math.round(countScore * 0.5 + fridayScore * 0.5);
    const overallScore = Math.round(
      countScore * 0.35 + doubleDutyFairnessScore * 0.2 + difficultyScore * 0.15 + areaRotationScore * 0.1 + fridayScore * 0.1 + restBalanceScore * 0.1
    );
    return {
      overallScore: Math.min(100, Math.max(0, overallScore)),
      dutyCountScore: Math.min(100, Math.max(0, countScore)),
      difficultyScore: Math.min(100, Math.max(0, difficultyScore)),
      dayDistributionScore: Math.min(100, Math.max(0, dayDistributionScore)),
      areaRotationScore: Math.min(100, Math.max(0, areaRotationScore)),
      fridayFairnessScore: Math.min(100, Math.max(0, fridayScore)),
      doubleDutyFairnessScore: Math.min(100, Math.max(0, doubleDutyFairnessScore)),
      restBalanceScore: Math.min(100, Math.max(0, restBalanceScore)),
      weeklyMaxMinDiff,
      monthlyMaxMinDiff,
      yearlyMaxMinDiff,
      yearlyDoubleDutyMaxMinDiff,
      blockScores,
      explanations
    };
  }
  static computeDeviationScore(values) {
    if (values.length <= 1) return 100;
    const avg = values.reduce((a, b) => a + b, 0) / values.length;
    if (avg === 0) return 100;
    const maxVal = Math.max(...values);
    const minVal = Math.min(...values);
    const diff = maxVal - minVal;
    if (diff <= 1) return 100;
    if (diff === 2) return 85;
    if (diff === 3) return 70;
    const variance = values.reduce((sum, val) => sum + Math.pow(val - avg, 2), 0) / values.length;
    const stdDev = Math.sqrt(variance);
    const relativeDev = stdDev / (avg || 1);
    const score = Math.max(30, Math.round(100 - relativeDev * 90 - (diff - 1) * 10));
    return score;
  }
  /**
   * Dynamically evaluates candidate impact for in-loop candidate selection in solver.
   */
  static calculateCandidateImpact(t, slotDayOfWeek, slotAreaId, slotAreaType, currentDutyCount, currentDoubleDutyCount, teacherDayHistory, teacherAreaHistory, blockAverageDuties) {
    let score = 500;
    const yearlyTotal = (t.totalPastDuties || 0) + currentDutyCount;
    const diffFromAvg = blockAverageDuties - yearlyTotal;
    score += diffFromAvg * 80;
    const yearlyDouble = (t.totalPastDoubleDuties || 0) + currentDoubleDutyCount;
    score -= yearlyDouble * 40;
    const dayFreq = teacherDayHistory[slotDayOfWeek] || 0;
    score -= dayFreq * 50;
    const areaFreq = teacherAreaHistory[slotAreaId] || 0;
    score -= areaFreq * 60;
    return score;
  }
};

// src/engine/scheduling/ScheduleValidator.ts
var ScheduleValidator = class {
  static validateSchedule(plan, teachers2, areas2, rules, queueStates) {
    const violations = [];
    const validTeachers = teachers2.filter((t) => t.active && !hasFullWeekExemption(t).exempt);
    const assignments = plan.assignments || [];
    let hardRulesPass = true;
    let totalDutyBalancePass = true;
    let doubleDutyRotationPass = true;
    let areaRotationPass = true;
    let restPeriodPass = true;
    let dayBalancePass = true;
    const teacherDutyCounts = {};
    const teacherDailyDates = {};
    const teacherAssignmentsList = {};
    const teacherWeeklyDutyCounts = {};
    const teacherWeeklyAreas = {};
    const teacherAreaCounts = {};
    validTeachers.forEach((t) => {
      teacherDutyCounts[t.id] = 0;
      teacherDailyDates[t.id] = [];
      teacherAssignmentsList[t.id] = [];
      teacherWeeklyDutyCounts[t.id] = {};
      teacherWeeklyAreas[t.id] = {};
      teacherAreaCounts[t.id] = {};
    });
    const emptySlots = assignments.filter((a) => !a.teacherId || a.teacherName.includes("Atanmad\u0131"));
    if (emptySlots.length > 0) {
      violations.push({
        testId: "TEST_0",
        testName: "\xC7\xF6z\xFClemeyen G\xF6rev (Yetersiz Uygunluk)",
        severity: "warning",
        message: `Takvimde zorunlu k\u0131s\u0131tlar ihlal edilmeksizin atanabilen ${assignments.length - emptySlots.length}/${assignments.length} yuva doldurulmu\u015F, ${emptySlots.length} yuva zorunlu k\u0131s\u0131t korumas\u0131 nedeniyle "\xC7\xF6z\xFClemeyen G\xF6rev" olarak kalm\u0131\u015Ft\u0131r.`
      });
    }
    assignments.forEach((a) => {
      if (!a.teacherId || !teacherDutyCounts.hasOwnProperty(a.teacherId)) return;
      teacherDutyCounts[a.teacherId] += 1;
      teacherDailyDates[a.teacherId].push(a.date);
      const areaObj = areas2.find((ar) => ar.id === a.areaId);
      const areaType = areaObj?.areaType || (a.areaName.toLowerCase().includes("bah\xE7e") ? "bahce" : "kat");
      teacherAssignmentsList[a.teacherId].push({
        date: a.date,
        areaId: a.areaId,
        areaName: a.areaName,
        areaType
      });
      const dObj = /* @__PURE__ */ new Date(a.date + "T00:00:00");
      const weekIndex = Math.floor(dObj.getTime() / (7 * 24 * 60 * 60 * 1e3));
      if (!teacherWeeklyDutyCounts[a.teacherId][weekIndex]) {
        teacherWeeklyDutyCounts[a.teacherId][weekIndex] = 0;
        teacherWeeklyAreas[a.teacherId][weekIndex] = [];
      }
      teacherWeeklyDutyCounts[a.teacherId][weekIndex] += 1;
      teacherWeeklyAreas[a.teacherId][weekIndex].push(a.areaId);
      if (!teacherAreaCounts[a.teacherId][a.areaId]) {
        teacherAreaCounts[a.teacherId][a.areaId] = 0;
      }
      teacherAreaCounts[a.teacherId][a.areaId] += 1;
    });
    const dateTeacherMap = {};
    assignments.forEach((a) => {
      if (!a.teacherId) return;
      const key = `${a.date}_${a.teacherId}`;
      if (dateTeacherMap[key]) {
        hardRulesPass = false;
        violations.push({
          testId: "TEST_1",
          testName: "Ayn\u0131 G\xFCn Birden Fazla N\xF6bet",
          severity: "error",
          message: `${a.teacherName} \xF6\u011Fretmeni ${a.date} tarihinde 2 kez n\xF6bete yaz\u0131lm\u0131\u015Ft\u0131r.`
        });
      } else {
        dateTeacherMap[key] = [a.id];
      }
    });
    const blockGroups = {};
    validTeachers.forEach((t) => {
      const block = t.fixedBlock || "\u0130lkokul";
      if (!blockGroups[block]) blockGroups[block] = [];
      blockGroups[block].push(t);
    });
    let overallMaxMinDiff = 0;
    Object.keys(blockGroups).forEach((block) => {
      const blockTeachers = blockGroups[block];
      if (blockTeachers.length <= 1) return;
      const counts = blockTeachers.map((t) => teacherDutyCounts[t.id] || 0);
      const maxC = Math.max(...counts);
      const minC = Math.min(...counts);
      const diff = maxC - minC;
      if (diff > overallMaxMinDiff) overallMaxMinDiff = diff;
      if (diff > 1) {
        totalDutyBalancePass = false;
        violations.push({
          testId: "TEST_2",
          testName: "Toplam G\xF6rev Say\u0131s\u0131 Dengesizli\u011Fi",
          severity: "error",
          message: `${block} kademesinde n\xF6bet y\xFCk\xFC fark\u0131 1'den b\xFCy\xFCk (${maxC} - ${minC} = ${diff}). E\u015Fitlik bozuldu.`
        });
      }
      const sortedByPast = [...blockTeachers].sort(
        (a, b) => (a.totalPastDuties || 0) - (b.totalPastDuties || 0)
      );
      for (let i = 0; i < sortedByPast.length - 1; i++) {
        const lowerPastTeacher = sortedByPast[i];
        const higherPastTeacher = sortedByPast[sortedByPast.length - 1 - i];
        if ((lowerPastTeacher.totalPastDuties || 0) < (higherPastTeacher.totalPastDuties || 0) && (teacherDutyCounts[lowerPastTeacher.id] || 0) < (teacherDutyCounts[higherPastTeacher.id] || 0)) {
          totalDutyBalancePass = false;
          violations.push({
            testId: "TEST_2_LONG_TERM",
            testName: "Ge\xE7mi\u015F D\xF6nem N\xF6bet Adalet \u0130hlali",
            severity: "error",
            message: `Ge\xE7mi\u015Fte daha az n\xF6beti olan ${lowerPastTeacher.name} (${lowerPastTeacher.totalPastDuties || 0} n\xF6bet), ge\xE7mi\u015Fte daha \xE7ok n\xF6beti olan ${higherPastTeacher.name} (${higherPastTeacher.totalPastDuties || 0} n\xF6bet) \xF6\u011Fretmeninden daha az n\xF6bet alm\u0131\u015Ft\u0131r.`
          });
          break;
        }
      }
    });
    validTeachers.forEach((t) => {
      const isSpecialBlock = t.fixedBlock === "Okul \xD6ncesi" || t.fixedBlock === "Anaokulu" || t.fixedBlock === "\xD6zel E\u011Fitim" || t.branch.toLowerCase().includes("anas\u0131n\u0131f\u0131") || t.branch.toLowerCase().includes("\xF6zel e\u011Fitim");
      if (isSpecialBlock) return;
      const teacherList = teacherAssignmentsList[t.id] || [];
      for (let i = 1; i < teacherList.length; i++) {
        const prev = teacherList[i - 1];
        const curr = teacherList[i];
        if (prev.areaType === curr.areaType || prev.areaId === curr.areaId) {
          areaRotationPass = false;
          violations.push({
            testId: "TEST_2_ROTATION",
            testName: "Ard\u0131\u015F\u0131k Alan Rotasyon \u0130hlali (A-B-A-B)",
            severity: "error",
            message: `${t.name} \xF6\u011Fretmenine ${prev.date} ve ${curr.date} tarihlerindeki ard\u0131\u015F\u0131k n\xF6betlerinde \xFCst \xFCste ayn\u0131 alan ('${curr.areaName}') verilmi\u015Ftir. N\xF6bet alanlar\u0131 d\xF6n\xFC\u015F\xFCml\xFC (Bah\xE7e -> Kat -> Bah\xE7e -> Kat) olmal\u0131d\u0131r.`
          });
        }
      }
    });
    Object.keys(blockGroups).forEach((block) => {
      const blockTeachers = blockGroups[block];
      if (blockTeachers.length <= 1) return;
      const doubleDutyTeachers = blockTeachers.filter(
        (t) => (teacherDutyCounts[t.id] || 0) > t.weeklyLimit
      );
      const qState = queueStates?.[block];
      if (qState) {
        doubleDutyTeachers.forEach((t) => {
          if (qState.completedInCurrentCycle.includes(t.id)) {
            const uncompleted = blockTeachers.filter(
              (bt) => !qState.completedInCurrentCycle.includes(bt.id)
            );
            if (uncompleted.length > 0) {
              doubleDutyRotationPass = false;
              violations.push({
                testId: "TEST_3",
                testName: "\xC7ift N\xF6bet S\u0131ra \u0130hlali",
                severity: "error",
                message: `${t.name} \xF6\u011Fretmeni bu cycle i\xE7inde \xE7ift n\xF6bet alm\u0131\u015Fken, \xE7ift n\xF6bet almam\u0131\u015F \xF6\u011Fretmenler (${uncompleted.map((u) => u.name).join(", ")}) varken tekrar \xE7ift n\xF6bet verilmi\u015Ftir.`
              });
            }
          }
        });
      }
    });
    validTeachers.forEach((t) => {
      const isSpecialBlock = t.fixedBlock === "Okul \xD6ncesi" || t.fixedBlock === "Anaokulu" || t.fixedBlock === "\xD6zel E\u011Fitim" || t.branch.toLowerCase().includes("anas\u0131n\u0131f\u0131") || t.branch.toLowerCase().includes("\xF6zel e\u011Fitim");
      if (isSpecialBlock) return;
      Object.keys(teacherWeeklyAreas[t.id] || {}).forEach((weekIdxStr) => {
        const weekIdx = Number(weekIdxStr);
        const areasInWeek = teacherWeeklyAreas[t.id][weekIdx] || [];
        if (areasInWeek.length >= 2) {
          const uniqueAreas = new Set(areasInWeek);
          if (uniqueAreas.size < areasInWeek.length) {
            areaRotationPass = false;
            violations.push({
              testId: "TEST_5",
              testName: "\xC7ift N\xF6bet Ayn\u0131 Alan \u0130hlali",
              severity: "error",
              message: `${t.name} \xF6\u011Fretmeni ayn\u0131 hafta i\xE7inde ayn\u0131 n\xF6bet alan\u0131nda 2 kez g\xF6revlendirilmi\u015Ftir. 1. N\xF6bet ile 2. N\xF6bet alanlar\u0131 farkl\u0131 olmal\u0131d\u0131r (Bah\xE7e + Kat).`
            });
          }
        }
      });
    });
    validTeachers.forEach((t) => {
      const isSpecialBlock = t.fixedBlock === "Okul \xD6ncesi" || t.fixedBlock === "Anaokulu" || t.fixedBlock === "\xD6zel E\u011Fitim" || t.branch.toLowerCase().includes("anas\u0131n\u0131f\u0131") || t.branch.toLowerCase().includes("\xF6zel e\u011Fitim");
      if (isSpecialBlock) return;
      const dates = [...teacherDailyDates[t.id] || []].sort();
      for (let i = 1; i < dates.length; i++) {
        const d1 = /* @__PURE__ */ new Date(dates[i - 1] + "T00:00:00");
        const d2 = /* @__PURE__ */ new Date(dates[i] + "T00:00:00");
        const diffDays = Math.round((d2.getTime() - d1.getTime()) / (1e3 * 60 * 60 * 24));
        const getMondayTime = (dateObj) => {
          const day = dateObj.getDay();
          const diffToMonday = dateObj.getDate() - day + (day === 0 ? -6 : 1);
          const mondayDate = new Date(dateObj);
          mondayDate.setDate(diffToMonday);
          mondayDate.setHours(0, 0, 0, 0);
          return mondayDate.getTime();
        };
        if (diffDays <= 1) {
          restPeriodPass = false;
          violations.push({
            testId: "TEST_6_CONSECUTIVE",
            testName: "Ard\u0131\u015F\u0131k G\xFCn N\xF6bet \u0130hlali",
            severity: "error",
            message: `${t.name} \xF6\u011Fretmenine ${dates[i - 1]} ve ${dates[i]} g\xFCnlerinde \xFCst \xFCste n\xF6bet verilmi\u015Ftir. Ard\u0131\u015F\u0131k i\u015F g\xFCnleri yasakt\u0131r.`
          });
        } else if (diffDays === 3 && d1.getDay() === 5 && d2.getDay() === 1) {
          restPeriodPass = false;
          violations.push({
            testId: "TEST_6_FRIDAY_MONDAY",
            testName: "Cuma -> Pazartesi Hafta Sonu S\u0131k\u0131\u015Fmas\u0131",
            severity: "error",
            message: `${t.name} \xF6\u011Fretmenine ${dates[i - 1]} Cuma ve ${dates[i]} Pazartesi n\xF6bet verilmi\u015Ftir. Dinlenme s\xFCresi yetersizdir.`
          });
        } else if (getMondayTime(d1) === getMondayTime(d2) && Math.min(d1.getDay(), d2.getDay()) === 1 && Math.max(d1.getDay(), d2.getDay()) === 5) {
          restPeriodPass = false;
          violations.push({
            testId: "TEST_6_MONDAY_FRIDAY",
            testName: "Pazartesi + Cuma \xC7ift N\xF6bet \u0130hlali",
            severity: "error",
            message: `${t.name} \xF6\u011Fretmenine ayn\u0131 hafta i\xE7inde Pazartesi (${dates[i - 1]}) ve Cuma (${dates[i]}) g\xFCnlerinde \xE7ift n\xF6bet yaz\u0131lm\u0131\u015Ft\u0131r. Pazartesi + Cuma \xE7ift n\xF6beti KES\u0130NL\u0130KLE YASAKTIR!`
          });
        }
      }
    });
    const weeklyTeacherAssignments = {};
    assignments.forEach((a) => {
      if (!a.teacherId) return;
      const dObj = /* @__PURE__ */ new Date(a.date + "T00:00:00");
      const weekIndex = Math.floor(dObj.getTime() / (7 * 24 * 60 * 60 * 1e3));
      if (!weeklyTeacherAssignments[a.teacherId]) {
        weeklyTeacherAssignments[a.teacherId] = {};
      }
      weeklyTeacherAssignments[a.teacherId][weekIndex] = (weeklyTeacherAssignments[a.teacherId][weekIndex] || 0) + 1;
    });
    const allWeekIndices = Array.from(
      new Set(
        assignments.map((a) => {
          const dObj = /* @__PURE__ */ new Date(a.date + "T00:00:00");
          return Math.floor(dObj.getTime() / (7 * 24 * 60 * 60 * 1e3));
        })
      )
    );
    Object.keys(blockGroups).forEach((block) => {
      const blockTeachers = blockGroups[block];
      if (blockTeachers.length <= 1) return;
      allWeekIndices.forEach((wIdx) => {
        const zeroDutyInWeek = blockTeachers.filter((t) => {
          if (!t.active || hasFullWeekExemption(t).exempt) return false;
          const countInWeek = weeklyTeacherAssignments[t.id]?.[wIdx] || 0;
          return countInWeek === 0;
        });
        const doubleDutyInWeek = blockTeachers.some((t) => {
          const countInWeek = weeklyTeacherAssignments[t.id]?.[wIdx] || 0;
          return countInWeek >= 2;
        });
        if (zeroDutyInWeek.length > 0 && doubleDutyInWeek) {
          totalDutyBalancePass = false;
          violations.push({
            testId: "TEST_7_WEEKLY_ZERO_DUTY",
            testName: "Haftal\u0131k S\u0131f\u0131r N\xF6bet \u0130hlali",
            severity: "error",
            message: `${block} kademesinde baz\u0131 \xF6\u011Fretmenler \xE7ift n\xF6bet alm\u0131\u015Fken, ${zeroDutyInWeek.map((z) => z.name).join(", ")} \xF6\u011Fretmen(ler)ine ilgili haftada H\u0130\xC7B\u0130R n\xF6bet yaz\u0131lmam\u0131\u015Ft\u0131r! Her aktif \xF6\u011Fretmenin HER HAFTA en az 1 n\xF6beti olmak zorundad\u0131r.`
          });
        }
      });
    });
    const passed = hardRulesPass && totalDutyBalancePass && doubleDutyRotationPass && areaRotationPass && restPeriodPass && dayBalancePass;
    const queueStatus = {};
    Object.keys(blockGroups).forEach((block) => {
      const qState = queueStates?.[block];
      const blockTeachers = blockGroups[block];
      queueStatus[block] = blockTeachers.map((t, idx) => ({
        teacherId: t.id,
        teacherName: t.name,
        position: qState ? qState.queue.indexOf(t.id) + 1 : idx + 1,
        completedInCycle: qState ? qState.completedInCurrentCycle.includes(t.id) : false,
        totalPastDuties: t.totalPastDuties || 0
      }));
    });
    const dutyCounts = {};
    validTeachers.forEach((t) => {
      dutyCounts[t.id] = {
        name: t.name,
        count: teacherDutyCounts[t.id] || 0,
        totalPast: t.totalPastDuties || 0
      };
    });
    return {
      passed,
      hardRulesPass,
      totalDutyBalancePass,
      doubleDutyRotationPass,
      areaRotationPass,
      restPeriodPass,
      dayBalancePass,
      violations,
      queueStatus,
      dutyCounts,
      maxMinDiff: overallMaxMinDiff
    };
  }
};

// src/engine/scheduling/ConstraintSolver.ts
function computePlanSignature(plan) {
  if (!plan || !plan.assignments) return "";
  const sorted = [...plan.assignments].filter((a) => a.teacherId && a.teacherId !== "unassigned").map((a) => `${a.teacherId}:${a.date}:${a.areaId}`).sort();
  return sorted.join("|");
}
var ConstraintSolver = class _ConstraintSolver {
  /**
   * HAFTALIK KAPSAMA & ADALET MOTORU (v2)
   */
  static solve(options2, teachers2, areas2, calendar, rules) {
    const plan = _ConstraintSolver.solveWeekly(options2, teachers2, areas2, calendar, rules);
    plan.signature = computePlanSignature(plan);
    return plan;
  }
  static solveAlternative(options2, teachers2, areas2, calendar, rules, excludedSignatures = []) {
    const candidates = [];
    for (let v = 0; v < 25; v++) {
      const opts = { ...options2, variationIndex: v };
      const plan = _ConstraintSolver.solveWeekly(opts, teachers2, areas2, calendar, rules);
      const sig = computePlanSignature(plan);
      plan.signature = sig;
      const valReport = ScheduleValidator.validateSchedule(plan, teachers2, areas2, rules);
      const hardViolations = valReport.violations.filter((x) => x.severity === "error").length;
      if (hardViolations === 0) {
        const score = plan.fairnessScore?.overallScore || 0;
        candidates.push({ plan, signature: sig, score });
      }
    }
    const unseenCandidates = candidates.filter((c) => !excludedSignatures.includes(c.signature));
    const uniqueUnseenMap = /* @__PURE__ */ new Map();
    unseenCandidates.forEach((c) => {
      if (!uniqueUnseenMap.has(c.signature)) {
        uniqueUnseenMap.set(c.signature, c);
      }
    });
    const unseenList = Array.from(uniqueUnseenMap.values()).sort((a, b) => b.score - a.score);
    if (unseenList.length > 0) {
      const chosen = unseenList[0].plan;
      chosen.signature = unseenList[0].signature;
      return chosen;
    }
    const uniqueAllMap = /* @__PURE__ */ new Map();
    candidates.forEach((c) => {
      if (!uniqueAllMap.has(c.signature)) {
        uniqueAllMap.set(c.signature, c);
      }
    });
    const allList = Array.from(uniqueAllMap.values()).sort((a, b) => b.score - a.score);
    if (allList.length > 0) {
      const fallback = allList[0].plan;
      fallback.signature = allList[0].signature;
      fallback.alternativeWarning = "Bu ko\u015Fullarda ba\u015Fka ge\xE7erli alternatif bulunamad\u0131.";
      return fallback;
    }
    const defaultPlan = _ConstraintSolver.solveWeekly(options2, teachers2, areas2, calendar, rules);
    defaultPlan.signature = computePlanSignature(defaultPlan);
    defaultPlan.alternativeWarning = "Bu ko\u015Fullarda ba\u015Fka ge\xE7erli alternatif bulunamad\u0131.";
    return defaultPlan;
  }
  static solveWeekly(options2, teachers2, areas2, calendar, rules) {
    const activeAreas = areas2.filter(
      (a) => !options2.selectedAreaIds || options2.selectedAreaIds.includes(a.id)
    );
    const isPreTeacher = (t) => t.fixedBlock === "Okul \xD6ncesi" || t.fixedBlock === "Anaokulu" || t.branch.toLowerCase().includes("anas\u0131n\u0131f\u0131") || t.branch.toLowerCase().includes("okul \xF6ncesi");
    const isSpcTeacher = (t) => t.fixedBlock === "\xD6zel E\u011Fitim" || t.branch.toLowerCase().includes("\xF6zel e\u011Fitim");
    const blockOf = (area) => area.block || "\u0130lkokul";
    const blockKeyOfTeacher = (t) => {
      if (isPreTeacher(t)) return "Okul \xD6ncesi";
      if (isSpcTeacher(t)) return "\xD6zel E\u011Fitim";
      return "\u0130lkokul";
    };
    const blockKeyOfArea = (area) => {
      const b = blockOf(area);
      return b === "Anaokulu" ? "Okul \xD6ncesi" : b;
    };
    const eligibleTeachers = teachers2.filter((t) => t.active && !hasFullWeekExemption(t).exempt);
    const validTeachers = eligibleTeachers.filter((t) => t.role !== "M\xFCd\xFCr Yard\u0131mc\u0131s\u0131");
    const vpTeachers = eligibleTeachers.filter((t) => t.role === "M\xFCd\xFCr Yard\u0131mc\u0131s\u0131");
    const days = [];
    const curr = /* @__PURE__ */ new Date(options2.startDate + "T00:00:00");
    const end = /* @__PURE__ */ new Date(options2.endDate + "T00:00:00");
    while (curr <= end) {
      const dateStr = toLocalDateISO(curr);
      const dayOfWeek = curr.getDay();
      const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
      const holiday = calendar.find(
        (h) => dateStr >= h.startDate && dateStr <= h.endDate && h.isNoDutyDay
      );
      const isOff = !!holiday || isWeekend && !options2.includeWeekends;
      if (!isOff) {
        days.push({
          dateStr,
          dayOfWeek,
          weekKey: `${curr.getFullYear()}-${getWeekNumber(curr)}`
        });
      }
      curr.setDate(curr.getDate() + 1);
    }
    const slots = [];
    days.forEach((d) => {
      activeAreas.forEach((area) => {
        const weekendOverride = options2.includeWeekends && (d.dayOfWeek === 0 || d.dayOfWeek === 6);
        const allowed = weekendOverride || !area.activeDays || area.activeDays.includes(d.dayOfWeek);
        if (!allowed) return;
        const required = Math.max(1, area.requiredTeachers || 1);
        for (let k = 0; k < required; k++) {
          slots.push({
            key: `${d.dateStr}|${area.id}|${k}`,
            dateStr: d.dateStr,
            dayOfWeek: d.dayOfWeek,
            weekKey: d.weekKey,
            area
          });
        }
      });
    });
    const slotTeacher = {};
    const periodCount = {};
    const periodDifficulty = {};
    const areaCount = {};
    const dayHistory = {};
    const lastDutyDate = {};
    const lastAssignedAreaId = {};
    const lastAssignedAreaType = {};
    validTeachers.forEach((t) => {
      periodCount[t.id] = 0;
      periodDifficulty[t.id] = 0;
      areaCount[t.id] = t.dutyAreaHistory ? { ...t.dutyAreaHistory } : {};
      dayHistory[t.id] = t.dutyDayHistory ? { ...t.dutyDayHistory } : {};
      if (t.lastDutyDate) lastDutyDate[t.id] = t.lastDutyDate;
      if (t.lastAssignedAreaId) lastAssignedAreaId[t.id] = t.lastAssignedAreaId;
      if (t.lastAssignedAreaType) lastAssignedAreaType[t.id] = t.lastAssignedAreaType;
    });
    const requiredGap = Math.max(2, (rules.hard.minDaysBetweenDuties || 1) + 1);
    const quota = {};
    {
      const blocks = Array.from(new Set(validTeachers.map((t) => blockKeyOfTeacher(t))));
      blocks.forEach((blk) => {
        const blkTeachers = validTeachers.filter((t) => blockKeyOfTeacher(t) === blk);
        const blkSlots = slots.filter((s) => blockKeyOfArea(s.area) === blk);
        if (blkTeachers.length === 0) return;
        const per = Math.floor(blkSlots.length / blkTeachers.length);
        let rem = blkSlots.length % blkTeachers.length;
        [...blkTeachers].sort(
          (a, b) => (a.totalPastDuties || 0) - (b.totalPastDuties || 0) || a.name.localeCompare(b.name, "tr")
        ).forEach((t) => {
          quota[t.id] = per + (rem > 0 ? 1 : 0);
          if (rem > 0) rem--;
        });
      });
    }
    const remainingQuota = (t) => (quota[t.id] || 0) - (periodCount[t.id] || 0);
    const forcedSlots = /* @__PURE__ */ new Set();
    const borrowedSlots = /* @__PURE__ */ new Set();
    const repeatAreaSlots = /* @__PURE__ */ new Set();
    const rotationBrokenSlots = /* @__PURE__ */ new Set();
    const fixedAreaSlots = /* @__PURE__ */ new Set();
    const fixedAreaTeacher = {};
    activeAreas.forEach((a) => {
      if (a.fixedTeacherId) fixedAreaTeacher[a.id] = a.fixedTeacherId;
    });
    const monFriExempt = /* @__PURE__ */ new Set();
    {
      const allWeekKeys = Array.from(new Set(slots.map((s) => s.weekKey))).sort();
      allWeekKeys.forEach((wk) => {
        const weekSlots = slots.filter((s) => s.weekKey === wk);
        const areaDays = /* @__PURE__ */ new Map();
        weekSlots.forEach((s) => {
          if (!areaDays.has(s.area.id)) areaDays.set(s.area.id, /* @__PURE__ */ new Set());
          areaDays.get(s.area.id).add(s.dateStr);
        });
        areaDays.forEach((days2, areaId) => {
          if (days2.size < 5) return;
          const area = activeAreas.find((x) => x.id === areaId);
          if (!area) return;
          const block = blockKeyOfArea(area);
          const blockTeachers = validTeachers.filter((t) => blockKeyOfTeacher(t) === block);
          if (blockTeachers.length !== 2) return;
          blockTeachers.forEach((t) => monFriExempt.add(t.id));
        });
      });
    }
    const jokerByWeek = {};
    const jokerCount = {};
    validTeachers.forEach((t) => {
      jokerCount[t.id] = 0;
    });
    const jokerIsFeasible = (t, wk) => {
      const weekSlotCount = slots.filter((s) => s.weekKey === wk).length;
      if (validTeachers.length - 1 < 1 || weekSlotCount > validTeachers.length - 1) return false;
      const block = blockKeyOfTeacher(t);
      const blockStaff = validTeachers.filter((x) => blockKeyOfTeacher(x) === block).length;
      const blockSlots = slots.filter(
        (s) => s.weekKey === wk && blockKeyOfArea(s.area) === block
      ).length;
      return blockStaff - 1 >= blockSlots;
    };
    if (options2.applyJoker) {
      Array.from(new Set(slots.map((s) => s.weekKey))).sort().forEach((wk) => {
        const pool = [...validTeachers].sort(
          (a, b) => (jokerCount[a.id] || 0) - (jokerCount[b.id] || 0) || (periodCount[b.id] || 0) - (periodCount[a.id] || 0) || a.name.localeCompare(b.name, "tr")
        );
        const pick = pool.find((c) => jokerIsFeasible(c, wk));
        if (!pick) return;
        jokerByWeek[wk] = pick.id;
        jokerCount[pick.id] = (jokerCount[pick.id] || 0) + 1;
      });
    }
    if (options2.preserveJokerByWeek) {
      Object.entries(options2.preserveJokerByWeek).forEach(([wk, teacherId]) => {
        const t = validTeachers.find((x) => x.id === teacherId);
        if (!t) return;
        const weekSlotCount = slots.filter((s) => s.weekKey === wk).length;
        if (weekSlotCount === 0) return;
        if (!jokerIsFeasible(t, wk)) return;
        const previous = jokerByWeek[wk];
        if (previous === teacherId) return;
        if (previous) jokerCount[previous] = Math.max(0, (jokerCount[previous] || 0) - 1);
        jokerByWeek[wk] = teacherId;
        jokerCount[teacherId] = (jokerCount[teacherId] || 0) + 1;
      });
    }
    const clearedSlotKeys = /* @__PURE__ */ new Set();
    {
      const preserved = options2.preserveLockedAssignments || [];
      const cleared = preserved.filter((la) => la.isLocked && la.manuallyCleared);
      const consumed = /* @__PURE__ */ new Set();
      cleared.forEach((la) => {
        if (la.slotId) {
          const exact = slots.find((s) => s.key === la.slotId && !consumed.has(s.key));
          if (exact) {
            consumed.add(exact.key);
            clearedSlotKeys.add(exact.key);
            return;
          }
        }
        const match = slots.find(
          (s) => s.dateStr === la.date && s.area.id === la.areaId && !consumed.has(s.key) && !slotTeacher[s.key]
        );
        if (match) {
          consumed.add(match.key);
          clearedSlotKeys.add(match.key);
        }
      });
    }
    const teacherDutyLog = {};
    const logDuty = (t, date, areaId) => {
      if (!teacherDutyLog[t.id]) teacherDutyLog[t.id] = [];
      teacherDutyLog[t.id].push({ date, areaId });
    };
    const areaRotationOk = (teacherId, date, areaId) => {
      const log = teacherDutyLog[teacherId];
      if (!log || log.length === 0) {
        return lastAssignedAreaId[teacherId] !== areaId;
      }
      let prevArea;
      let prevDate = "";
      let nextArea;
      let nextDate = "";
      for (const item of log) {
        if (item.date < date && item.date > prevDate) {
          prevDate = item.date;
          prevArea = item.areaId;
        } else if (item.date > date && (nextDate === "" || item.date < nextDate)) {
          nextDate = item.date;
          nextArea = item.areaId;
        }
      }
      if (!prevArea && !nextArea) return lastAssignedAreaId[teacherId] !== areaId;
      if (prevArea === areaId) return false;
      if (nextArea === areaId) return false;
      return true;
    };
    const doubleDutyCount = {};
    const doubleDutyLastWeek = {};
    if (options2.savedPlans && options2.savedPlans.length > 0) {
      const planStart = options2.startDate;
      const dayBeforeStart = /* @__PURE__ */ new Date(planStart + "T00:00:00");
      dayBeforeStart.setDate(dayBeforeStart.getDate() - 1);
      const dayBeforeStr = toLocalDateISO(dayBeforeStart);
      const pastWeekDutyCount = {};
      for (const sp of options2.savedPlans) {
        if (!sp.assignments) continue;
        const relevantAssignments = sp.assignments.filter(
          (a) => a.date <= dayBeforeStr && a.teacherId && a.teacherId !== "unassigned"
        );
        for (const a of relevantAssignments) {
          const tid = a.teacherId;
          const d = /* @__PURE__ */ new Date(a.date + "T00:00:00");
          const wkKey = `${d.getFullYear()}-${getWeekNumber(d)}`;
          if (!pastWeekDutyCount[tid]) pastWeekDutyCount[tid] = {};
          pastWeekDutyCount[tid][wkKey] = (pastWeekDutyCount[tid][wkKey] || 0) + 1;
        }
      }
      for (const [teacherId, weekCounts] of Object.entries(pastWeekDutyCount)) {
        const sortedWeeks = Object.keys(weekCounts).sort();
        if (sortedWeeks.length === 0) continue;
        const lastWeek = sortedWeeks[sortedWeeks.length - 1];
        if ((weekCounts[lastWeek] || 0) >= 2) {
          doubleDutyLastWeek[teacherId] = lastWeek;
        }
      }
    }
    const weekKeys = Array.from(new Set(slots.map((s) => s.weekKey))).sort();
    weekKeys.forEach((wk) => {
      const weekSlots = slots.filter((s) => s.weekKey === wk);
      const jokerId = jokerByWeek[wk];
      const weekCount = {};
      const weekDays = {};
      const dayTaken = {};
      const weekAreaCount = {};
      const wkIdx = weekKeys.indexOf(wk);
      let prevWeekKey = wkIdx > 0 ? weekKeys[wkIdx - 1] : void 0;
      if (!prevWeekKey && wkIdx === 0) {
        const pastLastWeeks = Object.values(doubleDutyLastWeek);
        if (pastLastWeeks.length > 0) {
          prevWeekKey = pastLastWeeks[0];
        }
      }
      const consecutiveDoublePenalty = (t) => prevWeekKey && doubleDutyLastWeek[t.id] === prevWeekKey ? 1 : 0;
      const doubleDutyRank = (t) => {
        const consecutive = consecutiveDoublePenalty(t) * 1e6;
        const cumulative = ((t.totalPastDuties || 0) + (periodCount[t.id] || 0)) * 1e4;
        const doubleCount = (doubleDutyCount[t.id] || 0) * 100;
        return consecutive + cumulative + doubleCount;
      };
      const canAssign = (t, slot, opts) => {
        if (isExemptOnDay(t, slot.dayOfWeek).exempt) return false;
        if (clearedSlotKeys.has(slot.key)) return false;
        if (slot.area.fixedTeacherId && slot.area.fixedTeacherId !== t.id) return false;
        if (t.leaves?.some((l) => slot.dateStr >= l.startDate && slot.dateStr <= l.endDate)) return false;
        if (t.availability?.[slot.dayOfWeek] === "unavailable") return false;
        if (!opts?.ignoreJoker && jokerId && t.id === jokerId) return false;
        if ((weekCount[t.id] || 0) >= 1 && t.doubleDutyExempt) return false;
        if (!opts?.ignoreLimit && (weekCount[t.id] || 0) >= t.weeklyLimit) return false;
        if (dayTaken[`${t.id}|${slot.dateStr}`]) return false;
        if (!opts?.allowRepeatArea && (weekAreaCount[t.id]?.[slot.area.id] || 0) >= 1) {
          return false;
        }
        const isMatchingBlock = (teacher, s) => {
          const b = blockOf(s.area);
          if (b === "\u0130dare") {
            return teacher.role === "M\xFCd\xFCr Yard\u0131mc\u0131s\u0131";
          }
          if (teacher.role === "M\xFCd\xFCr Yard\u0131mc\u0131s\u0131") {
            return false;
          }
          if (b === "\xD6zel E\u011Fitim") {
            return isSpcTeacher(teacher);
          }
          if (isSpcTeacher(teacher)) {
            return false;
          }
          if (b === "Okul \xD6ncesi" || b === "Anaokulu") {
            return isPreTeacher(teacher);
          }
          if (isPreTeacher(teacher)) {
            return false;
          }
          return true;
        };
        if (!slot.area.isShared && !isMatchingBlock(t, slot)) {
          return false;
        }
        const isSpecial = isPreTeacher(t) || isSpcTeacher(t) || t.role === "M\xFCd\xFCr Yard\u0131mc\u0131s\u0131";
        if (!isSpecial && !opts?.ignoreAreaRotation) {
          if (!areaRotationOk(t.id, slot.dateStr, slot.area.id)) {
            return false;
          }
        }
        if (lastDutyDate[t.id]) {
          const lastDate = new Date(lastDutyDate[t.id]);
          const currDate = new Date(slot.dateStr);
          const diffDays = Math.round((currDate.getTime() - lastDate.getTime()) / (1e3 * 3600 * 24));
          if (diffDays <= 1) {
            return false;
          }
        }
        const monFriOk = monFriExempt.has(t.id);
        if (!opts?.ignoreGap) {
          for (const d of weekDays[t.id] || []) {
            const minD = Math.min(d, slot.dayOfWeek);
            const maxD = Math.max(d, slot.dayOfWeek);
            if (minD === 1 && maxD === 5 && !monFriOk) return false;
            if (maxD - minD <= 1) return false;
          }
        } else {
          for (const d of weekDays[t.id] || []) {
            const minD = Math.min(d, slot.dayOfWeek);
            const maxD = Math.max(d, slot.dayOfWeek);
            if (minD === 1 && maxD === 5 && !monFriOk) return false;
          }
        }
        return true;
      };
      const assign = (t, slot) => {
        if (clearedSlotKeys.has(slot.key)) return;
        if ((weekAreaCount[t.id]?.[slot.area.id] || 0) >= 1) repeatAreaSlots.add(slot.key);
        if ((weekCount[t.id] || 0) >= 1) {
          doubleDutyCount[t.id] = (doubleDutyCount[t.id] || 0) + 1;
          doubleDutyLastWeek[t.id] = wk;
        }
        slotTeacher[slot.key] = t;
        weekCount[t.id] = (weekCount[t.id] || 0) + 1;
        periodCount[t.id] = (periodCount[t.id] || 0) + 1;
        periodDifficulty[t.id] = (periodDifficulty[t.id] || 0) + (slot.area.difficultyWeight || 1);
        if (!weekAreaCount[t.id]) weekAreaCount[t.id] = {};
        weekAreaCount[t.id][slot.area.id] = (weekAreaCount[t.id][slot.area.id] || 0) + 1;
        areaCount[t.id][slot.area.id] = (areaCount[t.id][slot.area.id] || 0) + 1;
        dayHistory[t.id][slot.dayOfWeek] = (dayHistory[t.id][slot.dayOfWeek] || 0) + 1;
        if (!weekDays[t.id]) weekDays[t.id] = [];
        weekDays[t.id].push(slot.dayOfWeek);
        dayTaken[`${t.id}|${slot.dateStr}`] = true;
        lastDutyDate[t.id] = slot.dateStr;
        const areaType = slot.area.areaType || (slot.area.name.toLowerCase().includes("bah\xE7e") ? "bahce" : "kat");
        lastAssignedAreaId[t.id] = slot.area.id;
        lastAssignedAreaType[t.id] = areaType;
        logDuty(t, slot.dateStr, slot.area.id);
      };
      const slotScoreFor = (t, slot) => {
        const timesArea = areaCount[t.id]?.[slot.area.id] || 0;
        const timesDay = dayHistory[t.id]?.[slot.dayOfWeek] || 0;
        const avgDifficulty = validTeachers.length ? Object.values(periodDifficulty).reduce((a, b) => a + b, 0) / validTeachers.length : 0;
        const difficultyBias = (periodDifficulty[t.id] || 0) < avgDifficulty ? (slot.area.difficultyWeight || 1) * 8 : 0;
        return difficultyBias - timesArea * 120 - timesDay * 60;
      };
      const dayDistanceTo = (t, slot) => {
        const days2 = weekDays[t.id] || [];
        if (days2.length === 0) return 99;
        return Math.min(...days2.map((d) => Math.abs(d - slot.dayOfWeek)));
      };
      weekSlots.forEach((slot) => {
        if (blockOf(slot.area) !== "\u0130dare" || slotTeacher[slot.key]) return;
        const pick = vpTeachers.find(
          (t) => !dayTaken[`${t.id}|${slot.dateStr}`] && !t.leaves?.some((l) => slot.dateStr >= l.startDate && slot.dateStr <= l.endDate)
        );
        if (!pick) return;
        assign(pick, slot);
        fixedAreaSlots.add(slot.key);
      });
      weekSlots.forEach((slot) => {
        const fixedId = slot.area.fixedTeacherId;
        if (!fixedId || slotTeacher[slot.key]) return;
        const t = validTeachers.find((x) => x.id === fixedId);
        if (!t) return;
        if (dayTaken[`${t.id}|${slot.dateStr}`]) return;
        if (t.leaves?.some((l) => slot.dateStr >= l.startDate && slot.dateStr <= l.endDate)) return;
        assign(t, slot);
        fixedAreaSlots.add(slot.key);
      });
      const coverageOrder = [...validTeachers].sort(
        (a, b) => (a.totalPastDuties || 0) + (periodCount[a.id] || 0) - ((b.totalPastDuties || 0) + (periodCount[b.id] || 0)) || (a.totalPastDoubleDuties || 0) + Math.max(0, (weekCount[a.id] || 0) - 1) - ((b.totalPastDoubleDuties || 0) + Math.max(0, (weekCount[b.id] || 0) - 1)) || (periodDifficulty[a.id] || 0) - (periodDifficulty[b.id] || 0) || a.name.localeCompare(b.name, "tr")
      );
      coverageOrder.forEach((t) => {
        if ((weekCount[t.id] || 0) > 0) return;
        const candidates = weekSlots.filter((s) => !slotTeacher[s.key] && canAssign(t, s));
        if (candidates.length === 0) return;
        candidates.sort(
          (x, y) => slotScoreFor(t, y) - slotScoreFor(t, x) || (y.area.difficultyWeight || 1) - (x.area.difficultyWeight || 1)
        );
        assign(t, candidates[0]);
      });
      const weekIdx = weekKeys.indexOf(wk) + 1;
      const getDayPairScore = (t, slot) => {
        const days2 = weekDays[t.id] || [];
        if (days2.length === 0) return 0;
        const firstDay = days2[0];
        const minD = Math.min(firstDay, slot.dayOfWeek);
        const maxD = Math.max(firstDay, slot.dayOfWeek);
        if (minD === 1 && maxD === 5) return -1e4;
        if (maxD - minD <= 1) return -1e4;
        let score = 500;
        if (minD === 5 || maxD === 5) {
          score -= 800;
        }
        const freqMin = dayHistory[t.id]?.[minD] || 0;
        const freqMax = dayHistory[t.id]?.[maxD] || 0;
        score -= (freqMin + freqMax) * 80;
        const gap = maxD - minD;
        if (gap === 2 || gap === 3) score += 150;
        return score;
      };
      const openSlots = weekSlots.filter((s) => !slotTeacher[s.key]).sort((a, b) => (b.area.difficultyWeight || 1) - (a.area.difficultyWeight || 1));
      openSlots.forEach((slot) => {
        let candidates = validTeachers.filter((t) => canAssign(t, slot) && remainingQuota(t) > 0);
        if (candidates.length === 0) {
          candidates = validTeachers.filter((t) => canAssign(t, slot));
        }
        if (candidates.length === 0) return;
        candidates.sort(
          (a, b) => {
            const aIs1st = isFirstGradeTeacher(a) ? 1 : 0;
            const bIs1st = isFirstGradeTeacher(b) ? 1 : 0;
            if (aIs1st !== bIs1st) return aIs1st - bIs1st;
            const aYearlyTotal = (a.totalPastDuties || 0) + (periodCount[a.id] || 0);
            const bYearlyTotal = (b.totalPastDuties || 0) + (periodCount[b.id] || 0);
            if (aYearlyTotal !== bYearlyTotal) return aYearlyTotal - bYearlyTotal;
            const aYearlyDouble = (a.totalPastDoubleDuties || 0) + Math.max(0, (weekCount[a.id] || 0) - 1) + consecutiveDoublePenalty(a) * 1e6;
            const bYearlyDouble = (b.totalPastDoubleDuties || 0) + Math.max(0, (weekCount[b.id] || 0) - 1) + consecutiveDoublePenalty(b) * 1e6;
            if (aYearlyDouble !== bYearlyDouble) return aYearlyDouble - bYearlyDouble;
            return remainingQuota(b) - remainingQuota(a) || getDayPairScore(b, slot) - getDayPairScore(a, slot) || slotScoreFor(b, slot) - slotScoreFor(a, slot);
          }
        );
        assign(candidates[0], slot);
      });
      const varSeed = options2.variationIndex || 0;
      const variationTieBreaker = (a, b) => {
        if (!varSeed) return a.name.localeCompare(b.name, "tr");
        const hA = a.id.split("").reduce((s, c) => s + c.charCodeAt(0), 0) * (varSeed + 13) % 997;
        const hB = b.id.split("").reduce((s, c) => s + c.charCodeAt(0), 0) * (varSeed + 13) % 997;
        return hA - hB || a.name.localeCompare(b.name, "tr");
      };
      weekSlots.filter((s) => !slotTeacher[s.key]).forEach((slot) => {
        let candidates = validTeachers.filter((t) => canAssign(t, slot) && remainingQuota(t) > 0);
        if (candidates.length === 0) {
          candidates = validTeachers.filter((t) => canAssign(t, slot));
        }
        if (candidates.length === 0) return;
        candidates.sort(
          (a, b) => {
            const aTot = (a.totalPastDuties || 0) + (periodCount[a.id] || 0);
            const bTot = (b.totalPastDuties || 0) + (periodCount[b.id] || 0);
            if (aTot !== bTot) return aTot - bTot;
            return remainingQuota(b) - remainingQuota(a) || dayDistanceTo(b, slot) - dayDistanceTo(a, slot) || variationTieBreaker(a, b);
          }
        );
        assign(candidates[0], slot);
      });
      weekSlots.filter((s) => !slotTeacher[s.key]).forEach((slot) => {
        const candidates = validTeachers.filter(
          (t) => canAssign(t, slot, { ignoreLimit: true, ignoreJoker: true })
        );
        if (candidates.length === 0) return;
        candidates.sort(
          (a, b) => {
            const aTot = (a.totalPastDuties || 0) + (periodCount[a.id] || 0);
            const bTot = (b.totalPastDuties || 0) + (periodCount[b.id] || 0);
            if (aTot !== bTot) return aTot - bTot;
            return doubleDutyRank(a) - doubleDutyRank(b) || getDayPairScore(b, slot) - getDayPairScore(a, slot) || remainingQuota(b) - remainingQuota(a) || dayDistanceTo(b, slot) - dayDistanceTo(a, slot) || variationTieBreaker(a, b);
          }
        );
        assign(candidates[0], slot);
        forcedSlots.add(slot.key);
      });
      weekSlots.filter((s) => !slotTeacher[s.key]).forEach((slot) => {
        const candidates = validTeachers.filter(
          (t) => canAssign(t, slot, {
            ignoreLimit: true,
            ignoreJoker: true,
            ignoreGap: true,
            allowRepeatArea: true
          })
        );
        if (candidates.length === 0) return;
        candidates.sort(
          (a, b) => {
            const aTot = (a.totalPastDuties || 0) + (periodCount[a.id] || 0);
            const bTot = (b.totalPastDuties || 0) + (periodCount[b.id] || 0);
            if (aTot !== bTot) return aTot - bTot;
            return doubleDutyRank(a) - doubleDutyRank(b) || remainingQuota(b) - remainingQuota(a) || dayDistanceTo(b, slot) - dayDistanceTo(a, slot) || variationTieBreaker(a, b);
          }
        );
        assign(candidates[0], slot);
        forcedSlots.add(slot.key);
      });
      weekSlots.filter((s) => !slotTeacher[s.key]).forEach((slot) => {
        const candidates = validTeachers.filter(
          (t) => canAssign(t, slot, {
            ignoreLimit: true,
            ignoreJoker: true,
            ignoreGap: true,
            allowRepeatArea: true
          })
        );
        if (candidates.length === 0) return;
        candidates.sort(
          (a, b) => (periodCount[a.id] || 0) - (periodCount[b.id] || 0) || doubleDutyRank(a) - doubleDutyRank(b) || remainingQuota(b) - remainingQuota(a) || dayDistanceTo(b, slot) - dayDistanceTo(a, slot)
        );
        assign(candidates[0], slot);
        forcedSlots.add(slot.key);
      });
    });
    const assignments = slots.map((slot) => {
      const t = slotTeacher[slot.key];
      if (t) {
        return {
          id: generateId(),
          slotId: slot.key,
          date: slot.dateStr,
          dayOfWeek: slot.dayOfWeek,
          dayName: getDayNameTR(slot.dateStr),
          areaId: slot.area.id,
          areaName: slot.area.name,
          areaBlock: slot.area.block,
          areaDifficulty: slot.area.difficultyWeight || 1,
          teacherId: t.id,
          teacherName: t.name,
          teacherRole: t.role,
          isLocked: fixedAreaSlots.has(slot.key),
          explanation: repeatAreaSlots.has(slot.key) ? `${slot.area.name} n\xF6beti; bu birimde haftal\u0131k yuva say\u0131s\u0131 kadroyu a\u015Ft\u0131\u011F\u0131 i\xE7in ayn\u0131 alana ikinci kez yaz\u0131ld\u0131 (zorunlu tekrar \u2014 bo\u015F yuva b\u0131rak\u0131lmad\u0131).` : fixedAreaSlots.has(slot.key) ? `${slot.area.name} n\xF6beti; bu alana kal\u0131c\u0131 (sabit) olarak atanm\u0131\u015F \xF6\u011Fretmen oldu\u011Fu i\xE7in yaz\u0131ld\u0131.` : forcedSlots.has(slot.key) ? `${slot.area.name} n\xF6beti; kadro/limit dengesi i\xE7in zorunlu ek g\xF6rev olarak atand\u0131.` : borrowedSlots.has(slot.key) ? `${slot.area.name} n\xF6beti; kapasite dengelemesi (adalet) i\xE7in farkl\u0131 bloktan destek olarak atand\u0131.` : `${slot.area.name} n\xF6beti; haftal\u0131k kapsama ve d\xF6nerli rotasyon dengesiyle atand\u0131.`,
          conflictLevel: repeatAreaSlots.has(slot.key) || rotationBrokenSlots.has(slot.key) ? "warning" : "none",
          conflictReason: repeatAreaSlots.has(slot.key) ? "Ayn\u0131 hafta ayn\u0131 alana ikinci n\xF6bet: bu birimde kadro, haftal\u0131k yuva say\u0131s\u0131n\u0131 kar\u015F\u0131lam\u0131yor." : rotationBrokenSlots.has(slot.key) ? "D\xF6nerli rotasyon korunamad\u0131: bu \xF6\u011Fretmenin uygun g\xFCnleri k\u0131s\u0131tl\u0131 oldu\u011Fu i\xE7in ayn\u0131 alana \xFCst \xFCste yaz\u0131ld\u0131." : void 0
        };
      }
      if (clearedSlotKeys.has(slot.key)) {
        return {
          id: generateId(),
          slotId: slot.key,
          date: slot.dateStr,
          dayOfWeek: slot.dayOfWeek,
          dayName: getDayNameTR(slot.dateStr),
          areaId: slot.area.id,
          areaName: slot.area.name,
          areaBlock: slot.area.block,
          areaDifficulty: slot.area.difficultyWeight || 1,
          teacherId: null,
          teacherName: "",
          teacherRole: "\xD6\u011Fretmen",
          isLocked: true,
          manuallyCleared: true,
          explanation: "H\xFCcreyi Temizle: Bu n\xF6bet y\xF6netici taraf\u0131ndan elle bo\u015Falt\u0131ld\u0131 ve kilitlendi.",
          conflictLevel: "none"
        };
      }
      return {
        id: generateId(),
        slotId: slot.key,
        date: slot.dateStr,
        dayOfWeek: slot.dayOfWeek,
        dayName: getDayNameTR(slot.dateStr),
        areaId: slot.area.id,
        areaName: slot.area.name,
        areaBlock: slot.area.block,
        areaDifficulty: slot.area.difficultyWeight || 1,
        teacherId: null,
        teacherName: "Atanmad\u0131 (Bo\u015F G\xF6rev)",
        teacherRole: "\xD6\u011Fretmen",
        isLocked: false,
        explanation: "\xC7\xF6z\xFClemeyen G\xF6rev \u2013 Yetersiz Uygunluk",
        conflictLevel: "warning",
        conflictReason: "\xC7\xF6z\xFClemeyen G\xF6rev \u2013 Yetersiz Uygunluk: Zorunlu k\u0131s\u0131tlar (blok, muafiyet, ard\u0131\u015F\u0131k g\xFCn) ihlal edilmeden bu yuvaya uygun \xF6\u011Fretmen bulunamad\u0131."
      };
    });
    const canTakeForWeek = (t, a, list, counts) => {
      if (isExemptOnDay(t, a.dayOfWeek).exempt) return false;
      if (t.leaves?.some((l) => a.date >= l.startDate && a.date <= l.endDate)) return false;
      if (t.availability?.[a.dayOfWeek] === "unavailable") return false;
      if (jokerByWeek[`${(/* @__PURE__ */ new Date(a.date + "T00:00:00")).getFullYear()}-${getWeekNumber(/* @__PURE__ */ new Date(a.date + "T00:00:00"))}`] === t.id) {
        return false;
      }
      if ((counts[t.id] || 0) >= 1 && t.doubleDutyExempt) return false;
      const aBlock = areas2.find((x) => x.id === a.areaId)?.block || "\u0130lkokul";
      const isMatchingBlock = (teacher, b) => {
        if (b === "\u0130dare") return teacher.role === "M\xFCd\xFCr Yard\u0131mc\u0131s\u0131";
        if (teacher.role === "M\xFCd\xFCr Yard\u0131mc\u0131s\u0131") return false;
        if (b === "\xD6zel E\u011Fitim") return isSpcTeacher(teacher);
        if (isSpcTeacher(teacher)) return false;
        if (b === "Okul \xD6ncesi" || b === "Anaokulu") return isPreTeacher(teacher);
        if (isPreTeacher(teacher)) return false;
        return true;
      };
      const aArea = areas2.find((x) => x.id === a.areaId);
      const sharedA = !!aArea?.isShared;
      if (!sharedA) {
        if (aBlock === "\u0130dare") return false;
        if (!isMatchingBlock(t, aBlock)) return false;
      }
      if ((counts[t.id] || 0) >= Math.max(2, Math.min(2, t.weeklyLimit))) return false;
      if (list.some((x) => x.teacherId === t.id && x.date === a.date)) return false;
      const days2 = list.filter((x) => x.teacherId === t.id).map((x) => x.dayOfWeek);
      const monFriOk = monFriExempt.has(t.id);
      for (const d of days2) {
        const mn = Math.min(d, a.dayOfWeek);
        const mx = Math.max(d, a.dayOfWeek);
        if (mn === 1 && mx === 5 && !monFriOk) return false;
        if (mx - mn < requiredGap) return false;
      }
      return true;
    };
    const weekKeyOnly = (d) => {
      const dt = /* @__PURE__ */ new Date(d + "T00:00:00");
      return `${dt.getFullYear()}-${getWeekNumber(dt)}`;
    };
    Array.from(new Set(assignments.map((a) => weekKeyOnly(a.date)))).forEach((wk) => {
      const list = assignments.filter((a) => weekKeyOnly(a.date) === wk && a.teacherId);
      for (let iter = 0; iter < 80; iter++) {
        const counts = {};
        list.forEach((a) => {
          if (a.teacherId) counts[a.teacherId] = (counts[a.teacherId] || 0) + 1;
        });
        const loaded = validTeachers.filter((t) => (counts[t.id] || 0) >= 2).sort((a, b) => (counts[b.id] || 0) - (counts[a.id] || 0));
        if (loaded.length === 0) break;
        const hi = loaded[0];
        const lowPool = validTeachers.filter((t) => t.id !== hi.id).sort((a, b) => (counts[a.id] || 0) - (counts[b.id] || 0));
        const lo = lowPool[0];
        if (!lo) break;
        if ((counts[hi.id] || 0) - (counts[lo.id] || 0) < 2) break;
        const movable = list.filter((a) => a.teacherId === hi.id && !a.isLocked && canTakeForWeek(lo, a, list, counts)).sort((x, y) => (y.areaDifficulty || 1) - (x.areaDifficulty || 1));
        const target = movable[0];
        if (!target) break;
        target.teacherId = lo.id;
        target.teacherName = lo.name;
        target.teacherRole = lo.role;
        target.conflictLevel = "none";
        target.conflictReason = void 0;
        target.explanation = `Adalet dengelemesi: haftal\u0131k n\xF6bet y\xFCk\xFC e\u015Fitlendi\u011Fi i\xE7in ${lo.name} g\xF6revlendirildi.`;
      }
    });
    const rotationPossibleFor = (t) => {
      if (isPreTeacher(t) || isSpcTeacher(t) || t.role === "M\xFCd\xFCr Yard\u0131mc\u0131s\u0131") return false;
      const blockAreas = activeAreas.filter(
        (x) => (x.block || "\u0130lkokul") === "\u0130lkokul" && (!x.activeDays || x.activeDays.length > 0)
      );
      return blockAreas.length >= 2;
    };
    const neighborAreas = (teacherId, date, excludeIds) => {
      let prev;
      let prevDate = "";
      let next;
      let nextDate = "";
      assignments.forEach((x) => {
        if (x.teacherId !== teacherId || excludeIds.has(x.id) || x.date === date) return;
        if (x.date < date) {
          if (x.date > prevDate) {
            prevDate = x.date;
            prev = x.areaId;
          }
        } else if (x.date > date) {
          if (nextDate === "" || x.date < nextDate) {
            nextDate = x.date;
            next = x.areaId;
          }
        }
      });
      return { prev, next };
    };
    const breaksRotation = (t, areaId, date, excludeIds) => {
      if (!rotationPossibleFor(t)) return false;
      const { prev, next } = neighborAreas(t.id, date, excludeIds);
      if (!prev && !next) return lastAssignedAreaId[t.id] === areaId;
      if (prev === areaId) return true;
      if (next === areaId) return true;
      return false;
    };
    assignments.forEach((a) => {
      if (a.teacherId) return;
      if (a.manuallyCleared) return;
      const area = areas2.find((x) => x.id === a.areaId);
      const aBlock = area?.block || "\u0130lkokul";
      const isMatchingBlock = (teacher, b) => {
        if (b === "\u0130dare") return teacher.role === "M\xFCd\xFCr Yard\u0131mc\u0131s\u0131";
        if (teacher.role === "M\xFCd\xFCr Yard\u0131mc\u0131s\u0131") return false;
        if (b === "\xD6zel E\u011Fitim") return isSpcTeacher(teacher);
        if (isSpcTeacher(teacher)) return false;
        if (b === "Okul \xD6ncesi" || b === "Anaokulu") return isPreTeacher(teacher);
        if (isPreTeacher(teacher)) return false;
        return true;
      };
      const pool = aBlock === "\u0130dare" ? vpTeachers : validTeachers;
      const baseCands = pool.filter((t) => {
        if (isExemptOnDay(t, a.dayOfWeek).exempt) return false;
        if (t.leaves?.some((l) => a.date >= l.startDate && a.date <= l.endDate)) return false;
        if (t.availability?.[a.dayOfWeek] === "unavailable") return false;
        if (!area?.isShared && !isMatchingBlock(t, aBlock)) return false;
        if (assignments.some((x) => x.teacherId === t.id && x.date === a.date)) return false;
        if (breaksRotation(t, a.areaId, a.date, /* @__PURE__ */ new Set([a.id]))) return false;
        const hasMonFriConflict = !monFriExempt.has(t.id) && assignments.some((x) => {
          if (x.teacherId !== t.id || x.date === a.date) return false;
          const dt = /* @__PURE__ */ new Date(x.date + "T00:00:00");
          const sameWeek = `${dt.getFullYear()}-${getWeekNumber(dt)}` === `${(/* @__PURE__ */ new Date(a.date + "T00:00:00")).getFullYear()}-${getWeekNumber(/* @__PURE__ */ new Date(a.date + "T00:00:00"))}`;
          if (!sameWeek) return false;
          return Math.min(x.dayOfWeek, a.dayOfWeek) === 1 && Math.max(x.dayOfWeek, a.dayOfWeek) === 5;
        });
        return !hasMonFriConflict;
      });
      const respectsRest = (t) => !assignments.some((x) => {
        if (x.teacherId !== t.id) return false;
        const diff = Math.abs(
          Math.round(
            ((/* @__PURE__ */ new Date(a.date + "T00:00:00")).getTime() - (/* @__PURE__ */ new Date(x.date + "T00:00:00")).getTime()) / 864e5
          )
        );
        return diff < requiredGap;
      });
      const ordered = [
        ...baseCands.filter(respectsRest),
        ...baseCands.filter((t) => !respectsRest(t))
      ];
      let cands = ordered;
      if (cands.length === 0) {
        const fallbackPool = pool.filter((t) => {
          if (isExemptOnDay(t, a.dayOfWeek).exempt) return false;
          if (t.leaves?.some((l) => a.date >= l.startDate && a.date <= l.endDate)) return false;
          if (t.availability?.[a.dayOfWeek] === "unavailable") return false;
          if (!area?.isShared && !isMatchingBlock(t, aBlock)) return false;
          if (assignments.some((x) => x.teacherId === t.id && x.date === a.date)) return false;
          const monFri = assignments.some((x) => {
            if (x.teacherId !== t.id || x.date === a.date) return false;
            const dt = /* @__PURE__ */ new Date(x.date + "T00:00:00");
            const sameWeek = `${dt.getFullYear()}-${getWeekNumber(dt)}` === `${(/* @__PURE__ */ new Date(a.date + "T00:00:00")).getFullYear()}-${getWeekNumber(/* @__PURE__ */ new Date(a.date + "T00:00:00"))}`;
            if (!sameWeek) return false;
            return Math.min(x.dayOfWeek, a.dayOfWeek) === 1 && Math.max(x.dayOfWeek, a.dayOfWeek) === 5;
          });
          return !monFri || monFriExempt.has(t.id);
        });
        cands = [
          ...fallbackPool.filter(respectsRest),
          ...fallbackPool.filter((t) => !respectsRest(t))
        ];
        fallbackPool.forEach((t) => {
          if (breaksRotation(t, a.areaId, a.date, /* @__PURE__ */ new Set([a.id]))) rotationBrokenSlots.add(a.id);
        });
      }
      if (cands.length === 0) return;
      cands.sort((x, y) => (periodCount[x.id] || 0) - (periodCount[y.id] || 0));
      const pick = cands[0];
      a.teacherId = pick.id;
      a.teacherName = pick.name;
      a.teacherRole = pick.role;
      a.conflictLevel = "none";
      a.conflictReason = void 0;
      a.explanation = "Bo\u015F yuva kapat\u0131ld\u0131: kadro yetersizli\u011Fi nedeniyle zorunlu destek atamas\u0131 yap\u0131ld\u0131.";
      periodCount[pick.id] = (periodCount[pick.id] || 0) + 1;
    });
    {
      const weekKeyOf = (d) => {
        const dt = /* @__PURE__ */ new Date(d + "T00:00:00");
        return `${dt.getFullYear()}-${getWeekNumber(dt)}`;
      };
      const matchingBlock = (t, b) => {
        if (b === "\u0130dare") return t.role === "M\xFCd\xFCr Yard\u0131mc\u0131s\u0131";
        if (t.role === "M\xFCd\xFCr Yard\u0131mc\u0131s\u0131") return false;
        if (b === "\xD6zel E\u011Fitim") return isSpcTeacher(t);
        if (isSpcTeacher(t)) return false;
        if (b === "Okul \xD6ncesi" || b === "Anaokulu") return isPreTeacher(t);
        if (isPreTeacher(t)) return false;
        return true;
      };
      const datesByTeacher = {};
      assignments.forEach((a) => {
        if (!a.teacherId) return;
        if (!datesByTeacher[a.teacherId]) datesByTeacher[a.teacherId] = [];
        datesByTeacher[a.teacherId].push(a.date);
      });
      const canTakeSlot = (t, a) => {
        if (isExemptOnDay(t, a.dayOfWeek).exempt) return false;
        if (t.leaves?.some((l) => a.date >= l.startDate && a.date <= l.endDate)) return false;
        if (t.availability?.[a.dayOfWeek] === "unavailable") return false;
        if (jokerByWeek[weekKeyOf(a.date)] === t.id) return false;
        const hasHistory = (datesByTeacher[t.id] || []).length > 0;
        if (hasHistory && t.doubleDutyExempt) return false;
        const area = areas2.find((x) => x.id === a.areaId);
        if (!area) return false;
        const b = blockOf(area);
        if (b === "\u0130dare") return false;
        if (!area.isShared && !matchingBlock(t, b)) return false;
        if (!area.isShared && b === "\xD6zel E\u011Fitim" !== isSpcTeacher(t)) return false;
        if (!area.isShared && (b === "Okul \xD6ncesi" || b === "Anaokulu") !== isPreTeacher(t)) return false;
        if (breaksRotation(t, a.areaId, a.date, /* @__PURE__ */ new Set([a.id]))) return false;
        const targetMs = (/* @__PURE__ */ new Date(a.date + "T00:00:00")).getTime();
        if (assignments.some(
          (x) => x.teacherId === t.id && x.areaId === a.areaId && x.id !== a.id && weekKeyOf(x.date) === weekKeyOf(a.date)
        )) {
          return false;
        }
        for (const d of datesByTeacher[t.id] || []) {
          if (d === a.date) return false;
          const dayDiff = Math.abs(Math.round((targetMs - (/* @__PURE__ */ new Date(d + "T00:00:00")).getTime()) / 864e5));
          if (dayDiff < requiredGap) return false;
          if (weekKeyOf(d) === weekKeyOf(a.date)) {
            const dd = (/* @__PURE__ */ new Date(d + "T00:00:00")).getDay();
            if (Math.min(dd, a.dayOfWeek) === 1 && Math.max(dd, a.dayOfWeek) === 5 && !monFriExempt.has(t.id)) {
              return false;
            }
          }
        }
        return true;
      };
      Array.from(new Set(assignments.map((x) => weekKeyOf(x.date)))).sort().forEach((wk) => {
        const weekAssignments = assignments.filter((x) => weekKeyOf(x.date) === wk);
        const weekCounts = {};
        weekAssignments.forEach((x) => {
          if (x.teacherId) weekCounts[x.teacherId] = (weekCounts[x.teacherId] || 0) + 1;
        });
        const missing = validTeachers.filter((t) => !weekCounts[t.id]);
        if (missing.length === 0) return;
        const usedDonorSlots = /* @__PURE__ */ new Set();
        missing.forEach((t) => {
          const donor = weekAssignments.filter(
            (x) => !!x.teacherId && !x.isLocked && !x.manuallyCleared && !usedDonorSlots.has(x.id) && (weekCounts[x.teacherId] || 0) >= 2
          ).sort((a, b) => (b.areaDifficulty || 1) - (a.areaDifficulty || 1)).find((x) => canTakeSlot(t, x));
          if (!donor) return;
          const donorId = donor.teacherId;
          const donorName = donor.teacherName;
          donor.teacherId = t.id;
          donor.teacherName = t.name;
          donor.teacherRole = t.role;
          donor.conflictLevel = "none";
          donor.conflictReason = void 0;
          donor.explanation = `Haftal\u0131k kapsama onar\u0131m\u0131: ${donorName} ikinci n\xF6beti, bu hafta n\xF6beti olmayan ${t.name} i\xE7in adalet gere\u011Fi devredildi.`;
          usedDonorSlots.add(donor.id);
          weekCounts[donorId] = (weekCounts[donorId] || 0) - 1;
          weekCounts[t.id] = (weekCounts[t.id] || 0) + 1;
          if (!datesByTeacher[t.id]) datesByTeacher[t.id] = [];
          datesByTeacher[t.id].push(donor.date);
          const donorDates = datesByTeacher[donorId] || [];
          const idx = donorDates.indexOf(donor.date);
          if (idx >= 0) donorDates.splice(idx, 1);
        });
      });
    }
    {
      const weekKeyOf = (d) => {
        const dt = /* @__PURE__ */ new Date(d + "T00:00:00");
        return `${dt.getFullYear()}-${getWeekNumber(dt)}`;
      };
      const dayDiff = (a, b) => Math.abs(
        Math.round(
          ((/* @__PURE__ */ new Date(a + "T00:00:00")).getTime() - (/* @__PURE__ */ new Date(b + "T00:00:00")).getTime()) / 864e5
        )
      );
      const matchingBlock = (t, b) => {
        if (b === "\u0130dare") return t.role === "M\xFCd\xFCr Yard\u0131mc\u0131s\u0131";
        if (t.role === "M\xFCd\xFCr Yard\u0131mc\u0131s\u0131") return false;
        if (b === "\xD6zel E\u011Fitim") return isSpcTeacher(t);
        if (isSpcTeacher(t)) return false;
        if (b === "Okul \xD6ncesi" || b === "Anaokulu") return isPreTeacher(t);
        if (isPreTeacher(t)) return false;
        return true;
      };
      const teacherById = (id) => validTeachers.find((t) => t.id === id);
      const imbalance = (list) => {
        const friday = {};
        const difficulty = {};
        validTeachers.forEach((t) => {
          friday[t.id] = t.dutyDayHistory?.[5] || 0;
          difficulty[t.id] = t.totalDifficultyScore || 0;
        });
        list.forEach((a) => {
          if (!a.teacherId) return;
          if (a.dayOfWeek === 5) friday[a.teacherId] = (friday[a.teacherId] || 0) + 1;
          difficulty[a.teacherId] = (difficulty[a.teacherId] || 0) + (a.areaDifficulty || 1);
        });
        const variance = (m) => {
          const vals = validTeachers.map((t) => m[t.id] || 0);
          const avg = vals.reduce((s, x) => s + x, 0) / Math.max(1, vals.length);
          return vals.reduce((s, x) => s + (x - avg) ** 2, 0);
        };
        const daysByTeacherWeek = {};
        list.forEach((a) => {
          if (!a.teacherId) return;
          const k = `${weekKeyOf(a.date)}|${a.teacherId}`;
          if (!daysByTeacherWeek[k]) daysByTeacherWeek[k] = [];
          daysByTeacherWeek[k].push(a.dayOfWeek);
        });
        let adjacentPairs = 0;
        Object.values(daysByTeacherWeek).forEach((days2) => {
          const sorted = [...days2].sort((x, y) => x - y);
          for (let i = 1; i < sorted.length; i++) {
            if (sorted[i] - sorted[i - 1] <= 1) adjacentPairs++;
          }
        });
        const byTeacherAll = {};
        list.forEach((a) => {
          if (!a.teacherId) return;
          if (!byTeacherAll[a.teacherId]) byTeacherAll[a.teacherId] = [];
          byTeacherAll[a.teacherId].push(a);
        });
        let rotationBreaks = 0;
        Object.entries(byTeacherAll).forEach(([tid, duties]) => {
          const t = validTeachers.find((x) => x.id === tid);
          if (!t || !rotationPossibleFor(t)) return;
          const ordered = [...duties].sort((x, y) => x.date.localeCompare(y.date));
          for (let i = 1; i < ordered.length; i++) {
            if (ordered[i].areaId === ordered[i - 1].areaId) rotationBreaks++;
          }
        });
        return variance(friday) * 3 + variance(difficulty) + adjacentPairs * 60 + rotationBreaks * 120;
      };
      const canReceive = (t, incoming, outgoing, list) => {
        if (isExemptOnDay(t, incoming.dayOfWeek).exempt) return false;
        if (t.leaves?.some((l) => incoming.date >= l.startDate && incoming.date <= l.endDate)) return false;
        if (t.availability?.[incoming.dayOfWeek] === "unavailable") return false;
        if (jokerByWeek[weekKeyOf(incoming.date)] === t.id) return false;
        const incomingWeek = weekKeyOf(incoming.date);
        const area = areas2.find((x) => x.id === incoming.areaId);
        if (!area) return false;
        const b = blockOf(area);
        if (b === "\u0130dare") return false;
        if (!area.isShared && !matchingBlock(t, b)) return false;
        if (breaksRotation(t, incoming.areaId, incoming.date, /* @__PURE__ */ new Set([incoming.id, outgoing.id]))) {
          return false;
        }
        if (t.doubleDutyExempt) {
          const sameWeekDuties = list.filter(
            (x) => x.teacherId === t.id && weekKeyOf(x.date) === incomingWeek && x.id !== outgoing.id
          ).length;
          if (sameWeekDuties >= 1) return false;
        }
        if (list.some(
          (x) => x.teacherId === t.id && x.areaId === incoming.areaId && x.id !== outgoing.id && x.id !== incoming.id && weekKeyOf(x.date) === incomingWeek
        )) {
          return false;
        }
        for (const x of list) {
          if (x.teacherId !== t.id) continue;
          if (x.id === outgoing.id || x.id === incoming.id) continue;
          if (x.date === incoming.date) return false;
          const d = dayDiff(x.date, incoming.date);
          if (d < requiredGap) return false;
          if (weekKeyOf(x.date) === incomingWeek) {
            if (Math.min(x.dayOfWeek, incoming.dayOfWeek) === 1 && Math.max(x.dayOfWeek, incoming.dayOfWeek) === 5 && !monFriExempt.has(t.id)) {
              return false;
            }
          }
        }
        return true;
      };
      const swapPool = assignments.filter(
        (a) => !!a.teacherId && !a.isLocked && !a.manuallyCleared
      );
      const MAX_PASSES = 40;
      for (let pass = 0; pass < MAX_PASSES; pass++) {
        const base = imbalance(assignments);
        let bestGain = 1e-4;
        let bestPair = null;
        for (let i2 = 0; i2 < swapPool.length; i2++) {
          const a12 = swapPool[i2];
          for (let j2 = i2 + 1; j2 < swapPool.length; j2++) {
            const a22 = swapPool[j2];
            if (a12.teacherId === a22.teacherId) continue;
            if (weekKeyOf(a12.date) !== weekKeyOf(a22.date)) continue;
            const touchesFriday = a12.dayOfWeek === 5 || a22.dayOfWeek === 5;
            if (!touchesFriday && a12.areaDifficulty === a22.areaDifficulty) continue;
            const t12 = teacherById(a12.teacherId);
            const t22 = teacherById(a22.teacherId);
            if (!t12 || !t22) continue;
            if (!canReceive(t12, a22, a12, assignments)) continue;
            if (!canReceive(t22, a12, a22, assignments)) continue;
            const old1 = a12.teacherId;
            const old2 = a22.teacherId;
            a12.teacherId = old2;
            a22.teacherId = old1;
            const gain = base - imbalance(assignments);
            a12.teacherId = old1;
            a22.teacherId = old2;
            if (gain > bestGain) {
              bestGain = gain;
              bestPair = [i2, j2];
            }
          }
        }
        if (!bestPair) break;
        const [i, j] = bestPair;
        const a1 = swapPool[i];
        const a2 = swapPool[j];
        const t1 = teacherById(a1.teacherId);
        const t2 = teacherById(a2.teacherId);
        if (!t1 || !t2) break;
        a1.teacherId = t2.id;
        a1.teacherName = t2.name;
        a1.teacherRole = t2.role;
        a1.explanation = `${a1.areaName} n\xF6beti; Cuma ve zorluk y\xFCk\xFC dengesi i\xE7in kar\u015F\u0131l\u0131kl\u0131 yer de\u011Fi\u015Fimi yap\u0131ld\u0131.`;
        a1.conflictLevel = "none";
        a1.conflictReason = void 0;
        a2.teacherId = t1.id;
        a2.teacherName = t1.name;
        a2.teacherRole = t1.role;
        a2.explanation = `${a2.areaName} n\xF6beti; Cuma ve zorluk y\xFCk\xFC dengesi i\xE7in kar\u015F\u0131l\u0131kl\u0131 yer de\u011Fi\u015Fimi yap\u0131ld\u0131.`;
        a2.conflictLevel = "none";
        a2.conflictReason = void 0;
      }
      const areaBlockKey = (area) => {
        const b = blockOf(area);
        return b === "Anaokulu" ? "Okul \xD6ncesi" : b;
      };
      for (let pass = 0; pass < 8; pass++) {
        let moved = false;
        const weeks = Array.from(new Set(assignments.map((a) => weekKeyOf(a.date)))).sort();
        for (const wk of weeks) {
          const weekSlots = assignments.filter(
            (a) => weekKeyOf(a.date) === wk && !!a.teacherId && !a.isLocked && !a.manuallyCleared
          );
          if (weekSlots.length === 0) continue;
          const counts = {};
          weekSlots.forEach((a) => {
            const id = a.teacherId;
            counts[id] = (counts[id] || 0) + 1;
          });
          const donors = [...weekSlots].sort(
            (x, y) => (counts[y.teacherId] || 0) - (counts[x.teacherId] || 0)
          );
          for (const donor of donors) {
            const donorId = donor.teacherId;
            const donorCount = counts[donorId] || 0;
            if (donorCount < 2) break;
            const donorArea = areas2.find((x) => x.id === donor.areaId);
            if (!donorArea) continue;
            const block = areaBlockKey(donorArea);
            const recipient = validTeachers.filter((t) => t.id !== donorId && blockKeyOfTeacher(t) === block).filter((t) => (counts[t.id] || 0) < donorCount - 1).sort((a, b) => (counts[a.id] || 0) - (counts[b.id] || 0) || a.name.localeCompare(b.name, "tr")).find((t) => !breaksRotation(t, donor.areaId, donor.date, /* @__PURE__ */ new Set([donor.id])) && canReceive(t, donor, donor, assignments));
            if (!recipient) continue;
            donor.teacherId = recipient.id;
            donor.teacherName = recipient.name;
            donor.teacherRole = recipient.role;
            donor.explanation = `Birim i\xE7i adalet dengelemesi: haftal\u0131k n\xF6bet y\xFCk\xFC e\u015Fitlensin diye ${recipient.name} g\xF6revlendirildi.`;
            donor.conflictLevel = "none";
            donor.conflictReason = void 0;
            counts[donorId] = donorCount - 1;
            counts[recipient.id] = (counts[recipient.id] || 0) + 1;
            moved = true;
            break;
          }
        }
        if (!moved) break;
      }
    }
    if (options2.preserveLockedAssignments && options2.preserveLockedAssignments.length > 0) {
      const weekKeyOfDate = (d) => {
        const dt = /* @__PURE__ */ new Date(d + "T00:00:00");
        return `${dt.getFullYear()}-${getWeekNumber(dt)}`;
      };
      options2.preserveLockedAssignments.filter((la) => la.isLocked && la.teacherId).forEach((la) => {
        const target = assignments.find((x) => x.date === la.date && x.areaId === la.areaId);
        if (!target) return;
        if (target.manuallyCleared) return;
        const wk = weekKeyOfDate(la.date);
        assignments.forEach((x) => {
          if (x.id !== target.id && x.teacherId === la.teacherId && weekKeyOfDate(x.date) === wk) {
            x.teacherId = null;
            x.teacherName = "Atanmad\u0131 (Bo\u015F G\xF6rev)";
            x.conflictLevel = "warning";
            x.conflictReason = "Kilitli g\xF6rev korundu\u011Fu i\xE7in bo\u015Falt\u0131ld\u0131.";
          }
        });
        target.teacherId = la.teacherId;
        target.teacherName = la.teacherName;
        target.teacherRole = la.teacherRole;
        target.isLocked = true;
        target.explanation = la.explanation || "Kilitli g\xF6rev korundu.";
        target.conflictLevel = "none";
        target.conflictReason = void 0;
      });
    }
    const fairnessScore = FairnessCalculator.calculate(assignments, teachers2, areas2);
    return {
      id: generateId(),
      title: options2.title,
      startDate: options2.startDate,
      endDate: options2.endDate,
      includeWeekends: options2.includeWeekends,
      ...Object.keys(jokerByWeek).length > 0 ? { jokerByWeek } : {},
      status: "draft",
      assignments,
      fairnessScore,
      versions: [
        {
          version: 1,
          timestamp: (/* @__PURE__ */ new Date()).toISOString(),
          note: Object.keys(jokerByWeek).length > 0 ? "Haftal\u0131k Kapsama & Adalet Motoru (v2) + Joker N\xF6beti: her hafta bir destek/dinlenme \xF6\u011Fretmeni." : "Haftal\u0131k Kapsama & Adalet Motoru (v2): her \xF6\u011Fretmen haftada 1, g\xFCn \xE7iftleri serbest.",
          assignments: [...assignments],
          fairnessScore
        }
      ],
      currentVersion: 1,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  /**
   * Eski kısıt-tabanlı geri izlemeli çözücü (yedek / referans).
   */
  static solveLegacy(options2, teachers2, areas2, calendar, rules, queueManager) {
    const activeAreas = areas2.filter(
      (a) => !options2.selectedAreaIds || options2.selectedAreaIds.includes(a.id)
    );
    const qManager = queueManager || new DoubleDutyQueueManager(teachers2);
    const validTeachers = teachers2.filter((t) => t.active && !hasFullWeekExemption(t).exempt);
    const blockGroups = {};
    validTeachers.forEach((t) => {
      const block = t.fixedBlock || (t.branch.toLowerCase().includes("anas\u0131n\u0131f\u0131") || t.branch.toLowerCase().includes("okul \xF6ncesi") ? "Okul \xD6ncesi" : t.branch.toLowerCase().includes("\xF6zel e\u011Fitim") ? "\xD6zel E\u011Fitim" : "\u0130lkokul");
      if (!blockGroups[block]) blockGroups[block] = [];
      blockGroups[block].push(t);
    });
    const start = /* @__PURE__ */ new Date(options2.startDate + "T00:00:00");
    const end = /* @__PURE__ */ new Date(options2.endDate + "T00:00:00");
    const activeDates = [];
    const curr = new Date(start);
    while (curr <= end) {
      const dateStr = toLocalDateISO(curr);
      const dayOfWeek = curr.getDay();
      const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
      const holiday = calendar.find(
        (h) => dateStr >= h.startDate && dateStr <= h.endDate && h.isNoDutyDay
      );
      const isDayOff = !!holiday || isWeekend && !options2.includeWeekends;
      if (!isDayOff) {
        activeDates.push({
          dateStr,
          dayOfWeek,
          weekNum: getWeekNumber(curr)
        });
      }
      curr.setDate(curr.getDate() + 1);
    }
    const allSlots = [];
    activeDates.forEach(({ dateStr, dayOfWeek, weekNum }) => {
      activeAreas.forEach((area) => {
        const weekendOverride = options2.includeWeekends && (dayOfWeek === 0 || dayOfWeek === 6);
        if (weekendOverride || !area.activeDays || area.activeDays.includes(dayOfWeek)) {
          let requiredCount = area.requiredTeachers || 1;
          const isAnaokuluArea = area.block === "Okul \xD6ncesi" || area.block === "Anaokulu" || area.name.toLowerCase().includes("anas\u0131n\u0131f\u0131");
          const isOzelEgitimArea = area.block === "\xD6zel E\u011Fitim" || area.name.toLowerCase().includes("\xF6zel e\u011Fitim");
          if (isAnaokuluArea || isOzelEgitimArea) {
            const blockKey = isAnaokuluArea ? "Okul \xD6ncesi" : "\xD6zel E\u011Fitim";
            const bTeachers = blockGroups[blockKey] || [];
            if (bTeachers.length >= 3 && (dayOfWeek === 4 || dayOfWeek === 5)) {
              requiredCount = Math.max(requiredCount, 2);
            }
          }
          const areaType = area.areaType || (area.name.toLowerCase().includes("bah\xE7e") ? "bahce" : "kat");
          for (let s = 0; s < requiredCount; s++) {
            allSlots.push({
              dateStr,
              dayOfWeek,
              weekNum,
              area,
              areaType
            });
          }
        }
      });
    });
    const teacherMaxBudget = {};
    const teacherMinBudget = {};
    Object.keys(blockGroups).forEach((block) => {
      const bTeachers = blockGroups[block];
      if (bTeachers.length === 0) return;
      const slotsForBlock = allSlots.filter((slot) => {
        if (block === "Okul \xD6ncesi") {
          return slot.area.block === "Okul \xD6ncesi" || slot.area.block === "Anaokulu" || slot.area.name.toLowerCase().includes("anas\u0131n\u0131f\u0131") || slot.area.name.toLowerCase().includes("okul \xF6ncesi");
        }
        if (block === "\xD6zel E\u011Fitim") {
          return slot.area.block === "\xD6zel E\u011Fitim" || slot.area.name.toLowerCase().includes("\xF6zel e\u011Fitim");
        }
        const isOkulOncesi = slot.area.block === "Okul \xD6ncesi" || slot.area.block === "Anaokulu" || slot.area.name.toLowerCase().includes("anas\u0131n\u0131f\u0131") || slot.area.name.toLowerCase().includes("okul \xF6ncesi");
        const isOzelEgitim = slot.area.block === "\xD6zel E\u011Fitim" || slot.area.name.toLowerCase().includes("\xF6zel e\u011Fitim");
        return !isOkulOncesi && !isOzelEgitim;
      }).length;
      const count = bTeachers.length;
      const baseShare = Math.floor(slotsForBlock / count);
      const remainder = slotsForBlock % count;
      const sortedByPast = [...bTeachers].sort((a, b) => {
        const aIs1 = isFirstGradeTeacher(a) ? 1 : 0;
        const bIs1 = isFirstGradeTeacher(b) ? 1 : 0;
        if (aIs1 !== bIs1) return aIs1 - bIs1;
        return (a.totalPastDuties || 0) - (b.totalPastDuties || 0) || a.name.localeCompare(b.name, "tr");
      });
      sortedByPast.forEach((t, index) => {
        const maxB = index < remainder ? baseShare + 1 : baseShare;
        teacherMaxBudget[t.id] = maxB;
        teacherMinBudget[t.id] = baseShare;
      });
    });
    let bestPlan = null;
    let bestValidation = null;
    const maxAttempts = 4;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const assignedTeachersPerSlot = new Array(allSlots.length).fill(null);
      const periodDutyTracker = {};
      const dailyAssigned = {};
      const teacherWeeklyAreas = {};
      const teacherWeeklyDays = {};
      const lastDutyDateTracker = {};
      const teacherLastAreaId = {};
      const teacherLastAreaType = {};
      const teacherAreaCounts = {};
      validTeachers.forEach((t) => {
        periodDutyTracker[t.id] = 0;
        teacherWeeklyAreas[t.id] = {};
        teacherWeeklyDays[t.id] = {};
        teacherAreaCounts[t.id] = {};
        if (t.lastDutyDate) lastDutyDateTracker[t.id] = t.lastDutyDate;
      });
      const attemptDeadline = Date.now() + 2500;
      const isCandidateAllowed = (teacher, slot) => {
        const isAnaokuluArea = slot.area.block === "Okul \xD6ncesi" || slot.area.block === "Anaokulu" || slot.area.name.toLowerCase().includes("anas\u0131n\u0131f\u0131");
        const isAnaokuluTeacher = teacher.fixedBlock === "Okul \xD6ncesi" || teacher.fixedBlock === "Anaokulu" || teacher.branch.toLowerCase().includes("anas\u0131n\u0131f\u0131") || teacher.branch.toLowerCase().includes("okul \xF6ncesi");
        if (isAnaokuluArea && !isAnaokuluTeacher) return false;
        if (!isAnaokuluArea && isAnaokuluTeacher) return false;
        const isOzelEgitimArea = slot.area.block === "\xD6zel E\u011Fitim" || slot.area.name.toLowerCase().includes("\xF6zel e\u011Fitim");
        const isOzelEgitimTeacher = teacher.fixedBlock === "\xD6zel E\u011Fitim" || teacher.branch.toLowerCase().includes("\xF6zel e\u011Fitim");
        if (isOzelEgitimArea && !isOzelEgitimTeacher) return false;
        if (!isOzelEgitimArea && isOzelEgitimTeacher) return false;
        const isMdArea = slot.area.block === "\u0130dare" || slot.area.name.toLowerCase().includes("m\xFCd\xFCr yard\u0131mc\u0131s\u0131");
        if (isMdArea && teacher.role !== "M\xFCd\xFCr Yard\u0131mc\u0131s\u0131") return false;
        if (!isMdArea && teacher.role === "M\xFCd\xFCr Yard\u0131mc\u0131s\u0131") return false;
        {
          const weekCountNow = (teacherWeeklyDays[teacher.id]?.[slot.weekNum] || []).length;
          if (weekCountNow >= teacher.weeklyLimit) return false;
        }
        if (isExemptOnDay(teacher, slot.dayOfWeek).exempt) return false;
        if (teacher.leaves?.some((l) => slot.dateStr >= l.startDate && slot.dateStr <= l.endDate)) return false;
        if (teacher.availability?.[slot.dayOfWeek] === "unavailable") return false;
        const todayList = dailyAssigned[slot.dateStr] || [];
        if (todayList.includes(teacher.id)) return false;
        if (rules.hard.enforceFixedBlockOnly && teacher.fixedBlock && teacher.fixedBlock !== slot.area.block) {
          return false;
        }
        const currentCount = periodDutyTracker[teacher.id] || 0;
        const maxAllowed = teacherMaxBudget[teacher.id] ?? 99;
        if (currentCount >= maxAllowed) return false;
        const isSpecialBlock = isAnaokuluTeacher || isOzelEgitimTeacher;
        if (!isSpecialBlock) {
          if (teacherLastAreaId[teacher.id] === slot.area.id || teacherLastAreaType[teacher.id] === slot.areaType) {
            return false;
          }
          const maxAreaCap = Math.ceil(maxAllowed / 2);
          const areaCountSoFar = teacherAreaCounts[teacher.id]?.[slot.area.id] || 0;
          if (areaCountSoFar >= maxAreaCap) {
            return false;
          }
        }
        {
          const existingDaysInWeek = teacherWeeklyDays[teacher.id]?.[slot.weekNum] || [];
          if (existingDaysInWeek.length > 0) {
            const currentDay = slot.dayOfWeek;
            for (const prevDay of existingDaysInWeek) {
              const minDay = Math.min(prevDay, currentDay);
              const maxDay = Math.max(prevDay, currentDay);
              if (minDay === 1 && maxDay === 5) {
                return false;
              }
              const requiredGap = Math.max(2, (rules.hard.minDaysBetweenDuties || 1) + 1);
              if (maxDay - minDay < requiredGap) {
                return false;
              }
            }
          }
        }
        if (!isSpecialBlock && lastDutyDateTracker[teacher.id]) {
          const lastD = /* @__PURE__ */ new Date(lastDutyDateTracker[teacher.id] + "T00:00:00");
          const currD = /* @__PURE__ */ new Date(slot.dateStr + "T00:00:00");
          const diffDays = Math.round((currD.getTime() - lastD.getTime()) / (1e3 * 60 * 60 * 24));
          if (diffDays <= 1) return false;
          if (diffDays <= 3 && lastD.getDay() === 5 && currD.getDay() === 1) {
            return false;
          }
        }
        if (!isSpecialBlock) {
          const areasInWeek = teacherWeeklyAreas[teacher.id]?.[slot.weekNum] || [];
          if (areasInWeek.includes(slot.area.id)) return false;
        }
        return true;
      };
      const currentPeriodCount = (tId) => periodDutyTracker[tId] || 0;
      const backtrack = (slotIdx) => {
        if (Date.now() > attemptDeadline) {
          return false;
        }
        if (slotIdx >= allSlots.length) {
          return true;
        }
        const slot = allSlots[slotIdx];
        const candidateTeachers = validTeachers.filter((t) => isCandidateAllowed(t, slot));
        const block = slot.area.block || "\u0130lkokul";
        candidateTeachers.sort((a, b) => {
          const weekDaysA = (teacherWeeklyDays[a.id]?.[slot.weekNum] || []).length;
          const weekDaysB = (teacherWeeklyDays[b.id]?.[slot.weekNum] || []).length;
          if (weekDaysA !== weekDaysB) {
            return weekDaysA - weekDaysB;
          }
          const countDiff = currentPeriodCount(a.id) - currentPeriodCount(b.id);
          if (countDiff !== 0) return countDiff;
          const qPriorityA = qManager.getQueuePriority(a.id, block);
          const qPriorityB = qManager.getQueuePriority(b.id, block);
          if (qPriorityA !== qPriorityB) return qPriorityB - qPriorityA;
          if (weekDaysA > 0 && weekDaysB > 0) {
            const existingDaysA = teacherWeeklyDays[a.id]?.[slot.weekNum] || [];
            const existingDaysB = teacherWeeklyDays[b.id]?.[slot.weekNum] || [];
            const getDayPairScore = (firstDay, currentDay, _week) => {
              const minD = Math.min(firstDay, currentDay);
              const maxD = Math.max(firstDay, currentDay);
              if (minD === 1 && maxD === 5) return -1e3;
              if (maxD - minD <= 1) return -1e3;
              return 60;
            };
            let bonusA = 0;
            if (existingDaysA.length > 0) {
              bonusA = getDayPairScore(existingDaysA[0], slot.dayOfWeek, slot.weekNum);
            }
            let bonusB = 0;
            if (existingDaysB.length > 0) {
              bonusB = getDayPairScore(existingDaysB[0], slot.dayOfWeek, slot.weekNum);
            }
            if (bonusA !== bonusB) return bonusB - bonusA;
          }
          return (a.totalPastDuties || 0) - (b.totalPastDuties || 0) || a.name.localeCompare(b.name, "tr");
        });
        for (const t of candidateTeachers) {
          assignedTeachersPerSlot[slotIdx] = t;
          periodDutyTracker[t.id] = (periodDutyTracker[t.id] || 0) + 1;
          if (!dailyAssigned[slot.dateStr]) dailyAssigned[slot.dateStr] = [];
          dailyAssigned[slot.dateStr].push(t.id);
          if (!teacherWeeklyAreas[t.id][slot.weekNum]) teacherWeeklyAreas[t.id][slot.weekNum] = [];
          teacherWeeklyAreas[t.id][slot.weekNum].push(slot.area.id);
          if (!teacherWeeklyDays[t.id][slot.weekNum]) teacherWeeklyDays[t.id][slot.weekNum] = [];
          teacherWeeklyDays[t.id][slot.weekNum].push(slot.dayOfWeek);
          if (!teacherAreaCounts[t.id][slot.area.id]) teacherAreaCounts[t.id][slot.area.id] = 0;
          teacherAreaCounts[t.id][slot.area.id] += 1;
          const prevLastDate = lastDutyDateTracker[t.id];
          lastDutyDateTracker[t.id] = slot.dateStr;
          const prevLastArea = teacherLastAreaId[t.id];
          teacherLastAreaId[t.id] = slot.area.id;
          const prevLastAreaType = teacherLastAreaType[t.id];
          teacherLastAreaType[t.id] = slot.areaType;
          if (backtrack(slotIdx + 1)) {
            return true;
          }
          assignedTeachersPerSlot[slotIdx] = null;
          periodDutyTracker[t.id] -= 1;
          dailyAssigned[slot.dateStr].pop();
          teacherWeeklyAreas[t.id][slot.weekNum].pop();
          teacherWeeklyDays[t.id][slot.weekNum].pop();
          teacherAreaCounts[t.id][slot.area.id] -= 1;
          if (prevLastDate) lastDutyDateTracker[t.id] = prevLastDate;
          else delete lastDutyDateTracker[t.id];
          if (prevLastArea) teacherLastAreaId[t.id] = prevLastArea;
          else delete teacherLastAreaId[t.id];
          if (prevLastAreaType) teacherLastAreaType[t.id] = prevLastAreaType;
          else delete teacherLastAreaType[t.id];
        }
        return false;
      };
      const solved = backtrack(0);
      if (!solved) {
        for (let i = 0; i < allSlots.length; i++) {
          if (assignedTeachersPerSlot[i]) continue;
          const slot = allSlots[i];
          const cands = validTeachers.filter((t) => isCandidateAllowed(t, slot));
          cands.sort((a, b) => {
            const wa = (teacherWeeklyDays[a.id]?.[slot.weekNum] || []).length;
            const wb = (teacherWeeklyDays[b.id]?.[slot.weekNum] || []).length;
            if (wa !== wb) return wa - wb;
            return (periodDutyTracker[a.id] || 0) - (periodDutyTracker[b.id] || 0);
          });
          const pick = cands[0];
          if (!pick) continue;
          assignedTeachersPerSlot[i] = pick;
          periodDutyTracker[pick.id] = (periodDutyTracker[pick.id] || 0) + 1;
          if (!dailyAssigned[slot.dateStr]) dailyAssigned[slot.dateStr] = [];
          dailyAssigned[slot.dateStr].push(pick.id);
          if (!teacherWeeklyAreas[pick.id][slot.weekNum]) teacherWeeklyAreas[pick.id][slot.weekNum] = [];
          teacherWeeklyAreas[pick.id][slot.weekNum].push(slot.area.id);
          if (!teacherWeeklyDays[pick.id][slot.weekNum]) teacherWeeklyDays[pick.id][slot.weekNum] = [];
          teacherWeeklyDays[pick.id][slot.weekNum].push(slot.dayOfWeek);
          if (!teacherAreaCounts[pick.id][slot.area.id]) teacherAreaCounts[pick.id][slot.area.id] = 0;
          teacherAreaCounts[pick.id][slot.area.id] += 1;
          lastDutyDateTracker[pick.id] = slot.dateStr;
          teacherLastAreaId[pick.id] = slot.area.id;
          teacherLastAreaType[pick.id] = slot.areaType;
        }
      }
      const assignments = [];
      allSlots.forEach((slot, index) => {
        const chosenTeacher = assignedTeachersPerSlot[index];
        if (chosenTeacher) {
          const isSpecialBlock = chosenTeacher.fixedBlock === "Okul \xD6ncesi" || chosenTeacher.fixedBlock === "Anaokulu" || chosenTeacher.fixedBlock === "\xD6zel E\u011Fitim" || chosenTeacher.branch.toLowerCase().includes("anas\u0131n\u0131f\u0131") || chosenTeacher.branch.toLowerCase().includes("\xF6zel e\u011Fitim");
          const weekCount = (teacherWeeklyAreas[chosenTeacher.id]?.[slot.weekNum] || []).length;
          if (!isSpecialBlock && weekCount > chosenTeacher.weeklyLimit) {
            const block = chosenTeacher.fixedBlock || "\u0130lkokul";
            const blockTeacherIds = validTeachers.filter((vt) => (vt.fixedBlock || "\u0130lkokul") === block).map((vt) => vt.id);
            qManager.recordDoubleDuty(chosenTeacher.id, block, blockTeacherIds);
          }
          assignments.push({
            id: generateId(),
            date: slot.dateStr,
            dayOfWeek: slot.dayOfWeek,
            dayName: getDayNameTR(slot.dateStr),
            areaId: slot.area.id,
            areaName: slot.area.name,
            areaBlock: slot.area.block,
            areaDifficulty: slot.area.difficultyWeight || 1,
            teacherId: chosenTeacher.id,
            teacherName: chosenTeacher.name,
            teacherRole: chosenTeacher.role,
            isLocked: false,
            explanation: `${slot.area.name} n\xF6betine d\xF6n\xFC\u015F\xFCml\xFC (A-B-A-B) rotasyonla atand\u0131.`,
            conflictLevel: "none"
          });
        } else {
          assignments.push({
            id: generateId(),
            date: slot.dateStr,
            dayOfWeek: slot.dayOfWeek,
            dayName: getDayNameTR(slot.dateStr),
            areaId: slot.area.id,
            areaName: slot.area.name,
            areaBlock: slot.area.block,
            areaDifficulty: slot.area.difficultyWeight || 1,
            teacherId: null,
            teacherName: "Atanmad\u0131 (Bo\u015F G\xF6rev)",
            teacherRole: "\xD6\u011Fretmen",
            isLocked: false,
            conflictLevel: "warning",
            conflictReason: "Bu tarih ve alan i\xE7in hi\xE7bir uygun aday bulunamad\u0131."
          });
        }
      });
      const weekKeyOf = (d) => {
        const dt = /* @__PURE__ */ new Date(d + "T00:00:00");
        return `${dt.getFullYear()}-${getWeekNumber(dt)}`;
      };
      const repairGap = Math.max(2, (rules.hard.minDaysBetweenDuties || 1) + 1);
      const areaByIdLocal = new Map(areas2.map((a) => [a.id, a]));
      const allWeekKeys = Array.from(new Set(assignments.map((a) => weekKeyOf(a.date)))).sort();
      allWeekKeys.forEach((wk) => {
        const weekAssignments = assignments.filter((a) => weekKeyOf(a.date) === wk);
        const weekCount = {};
        weekAssignments.forEach((a) => {
          if (a.teacherId) weekCount[a.teacherId] = (weekCount[a.teacherId] || 0) + 1;
        });
        const canTake = (t, a) => {
          if (!t.active || t.id === a.teacherId) return false;
          if (isExemptOnDay(t, a.dayOfWeek).exempt) return false;
          if (t.leaves?.some((l) => a.date >= l.startDate && a.date <= l.endDate)) return false;
          if (t.availability?.[a.dayOfWeek] === "unavailable") return false;
          if ((weekCount[t.id] || 0) >= t.weeklyLimit) return false;
          const area = areaByIdLocal.get(a.areaId);
          if (!area) return false;
          const aBlock = area.block || "\u0130lkokul";
          const isPre = t.fixedBlock === "Okul \xD6ncesi" || t.fixedBlock === "Anaokulu" || t.branch.toLowerCase().includes("anas\u0131n\u0131f\u0131") || t.branch.toLowerCase().includes("okul \xF6ncesi");
          const isSpc = t.fixedBlock === "\xD6zel E\u011Fitim" || t.branch.toLowerCase().includes("\xF6zel e\u011Fitim");
          if (aBlock === "\u0130dare") {
            if (t.role !== "M\xFCd\xFCr Yard\u0131mc\u0131s\u0131") return false;
          } else if (t.role === "M\xFCd\xFCr Yard\u0131mc\u0131s\u0131") {
            return false;
          }
          if (aBlock === "\xD6zel E\u011Fitim" && !isSpc) return false;
          if ((aBlock === "Okul \xD6ncesi" || aBlock === "Anaokulu") && !isPre) return false;
          if ((isPre || isSpc) && aBlock !== "\xD6zel E\u011Fitim" && aBlock !== "Okul \xD6ncesi" && aBlock !== "Anaokulu") {
            return false;
          }
          const existingDays = weekAssignments.filter((x) => x.teacherId === t.id).map((x) => x.dayOfWeek);
          for (const d of existingDays) {
            const minD = Math.min(d, a.dayOfWeek);
            const maxD = Math.max(d, a.dayOfWeek);
            if (minD === 1 && maxD === 5) return false;
            if (maxD - minD < repairGap) return false;
          }
          return true;
        };
        const dutyLess = validTeachers.filter((t) => !weekCount[t.id]);
        dutyLess.forEach((tl) => {
          const donorAssignments = weekAssignments.filter(
            (a) => !!a.teacherId && !a.isLocked && (weekCount[a.teacherId] || 0) >= 2 && canTake(tl, a)
          ).sort(
            (x, y) => (periodDutyTracker[y.teacherId] || 0) - (periodDutyTracker[x.teacherId] || 0)
          );
          const donor = donorAssignments[0];
          if (!donor) return;
          weekCount[donor.teacherId] = (weekCount[donor.teacherId] || 1) - 1;
          weekCount[tl.id] = (weekCount[tl.id] || 0) + 1;
          donor.teacherId = tl.id;
          donor.teacherName = tl.name;
          donor.teacherRole = tl.role;
          donor.conflictLevel = "none";
          donor.conflictReason = void 0;
          donor.explanation = `Haftal\u0131k kapsama & adalet onar\u0131m\u0131: bu hafta n\xF6beti olmayan ${tl.name} g\xF6revlendirildi.`;
        });
      });
      const fairnessScore = FairnessCalculator.calculate(assignments, teachers2, areas2);
      const candidatePlan = {
        id: generateId(),
        title: options2.title,
        startDate: options2.startDate,
        endDate: options2.endDate,
        includeWeekends: options2.includeWeekends,
        status: "draft",
        assignments,
        fairnessScore,
        versions: [
          {
            version: 1,
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            note: "Otomatik \xDCretim (Strict A-B-A-B Rotation Solver)",
            assignments: [...assignments],
            fairnessScore
          }
        ],
        currentVersion: 1,
        createdAt: (/* @__PURE__ */ new Date()).toISOString(),
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      const validation = ScheduleValidator.validateSchedule(
        candidatePlan,
        teachers2,
        areas2,
        rules,
        qManager.getAllStates()
      );
      if (validation.passed) {
        return candidatePlan;
      }
      if (!bestValidation || validation.violations.length < bestValidation.violations.length) {
        bestPlan = candidatePlan;
        bestValidation = validation;
      }
    }
    return bestPlan || {
      id: generateId(),
      title: options2.title,
      startDate: options2.startDate,
      endDate: options2.endDate,
      includeWeekends: options2.includeWeekends,
      status: "draft",
      assignments: [],
      fairnessScore: FairnessCalculator.calculate([], teachers2, areas2),
      versions: [],
      currentVersion: 1,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
};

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

// scratch/diag_week2.ts
var areas = [
  {
    id: "area-1",
    block: "\u0130lkokul",
    name: "Bah\xE7e ve Bina Giri\u015Fi",
    requiredTeachers: 1,
    difficultyWeight: 5,
    activeDays: [1, 2, 3, 4, 5],
    slotType: "full_day",
    color: "#ef4444"
  },
  {
    id: "area-2",
    block: "\u0130lkokul",
    name: "1. ve 2. Kat",
    requiredTeachers: 1,
    difficultyWeight: 3,
    activeDays: [1, 2, 3, 4, 5],
    slotType: "full_day",
    color: "#3b82f6"
  }
];
var teachers = [
  { id: "t-1", name: "P\u0131nar Ece ALPASLAN", branch: "S\u0131n\u0131f \xD6\u011Fretmeni", sinifSube: "1A", role: "\xD6\u011Fretmen", fixedBlock: "\u0130lkokul", active: true, totalPastDuties: 1, weeklyLimit: 2 },
  { id: "t-2", name: "Filiz YOKU\u015E", branch: "S\u0131n\u0131f \xD6\u011Fretmeni", sinifSube: "2A", role: "\xD6\u011Fretmen", fixedBlock: "\u0130lkokul", active: true, totalPastDuties: 2, weeklyLimit: 2 },
  { id: "t-3", name: "\xD6zlem \xD6ZO\u011ELU BOYRAZ", branch: "S\u0131n\u0131f \xD6\u011Fretmeni", sinifSube: "2B", role: "\xD6\u011Fretmen", fixedBlock: "\u0130lkokul", active: true, totalPastDuties: 2, weeklyLimit: 2 },
  { id: "t-4", name: "\xC7i\u011Fdem AYDIN", branch: "S\u0131n\u0131f \xD6\u011Fretmeni", sinifSube: "3A", role: "\xD6\u011Fretmen", fixedBlock: "\u0130lkokul", active: true, totalPastDuties: 3, weeklyLimit: 2 },
  { id: "t-5", name: "Mehri ATASOY", branch: "S\u0131n\u0131f \xD6\u011Fretmeni", sinifSube: "3B", role: "\xD6\u011Fretmen", fixedBlock: "\u0130lkokul", active: true, totalPastDuties: 1, weeklyLimit: 2 },
  { id: "t-6", name: "T\xFClay AKYOL", branch: "S\u0131n\u0131f \xD6\u011Fretmeni", sinifSube: "4A", role: "\xD6\u011Fretmen", fixedBlock: "\u0130lkokul", active: true, totalPastDuties: 2, weeklyLimit: 2 },
  { id: "t-7", name: "Nurseven BALKANCI", branch: "S\u0131n\u0131f \xD6\u011Fretmeni", sinifSube: "4B", role: "\xD6\u011Fretmen", fixedBlock: "\u0130lkokul", active: true, totalPastDuties: 1, weeklyLimit: 2 }
];
var options = {
  title: "Test Plan",
  startDate: "2026-09-14",
  endDate: "2026-09-25",
  includeWeekends: false,
  selectedAreaIds: areas.map((a) => a.id)
};
var rawPlan = ConstraintSolver.solve(options, teachers, areas, [], DEFAULT_RULES);
console.log("Assignments in Week 2 (2026-09-21 to 2026-09-25):");
rawPlan.assignments.filter((a) => a.date >= "2026-09-21").forEach((a) => {
  console.log(`  ${a.date} | ${a.areaName.padEnd(20)} | ${a.teacherName}`);
});
