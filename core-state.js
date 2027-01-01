((root, factory) => {
  const coreState = factory();
  if (typeof module === "object" && module.exports) module.exports = coreState;
  else root.QuizForgeCoreState = coreState;
})(globalThis, () => {
  function defaultNormalizeText(value) {
    return String(value ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  }

  function defaultStripTfPrefix(text) {
    return String(text ?? "").replace(/^(?:true\s*(?:or|\/)\s*false|t\s*\/\s*f)\s*[:\-–—.]\s*/i, "").trim();
  }

  function defaultGetSafeTimestamp(value, fallback = 0) {
    if (value === null || value === undefined || value === "") return fallback;
    const timestamp = Number(value);
    return Number.isFinite(timestamp) && timestamp >= 0 ? timestamp : fallback;
  }

  function defaultGetQuizId(quiz) {
    if (quiz?.id) return String(quiz.id);
    return `quiz:${String(quiz?.title || "")}:${defaultGetSafeTimestamp(quiz?.createdAt)}`;
  }

  function defaultCleanLectureTitle(title) {
    const cleaned = String(title ?? "").trim().replace(/\s+/g, " ");
    if (!cleaned) return "Untitled Lecture";
    return cleaned.replace(/\s*(?:[-—–:]\s*)?(?:quiz|part|set)\s*\d+\s*$/i, "").trim() || cleaned;
  }

  function defaultNormalizeLectureTitle(title) {
    return defaultCleanLectureTitle(title).toLowerCase();
  }

  function defaultGetWrongBankQuestionId(item) {
    item = item || {};
    const options = Array.isArray(item.o) ? item.o.map(defaultNormalizeText).sort() : [];
    const isTf = item.type === "tf" ||
      (options.length === 2 && options[0] === "false" && options[1] === "true");
    const qText = isTf ? defaultStripTfPrefix(item.q) : item.q;
    return JSON.stringify([defaultNormalizeText(qText), options]);
  }

  function defaultGetLectureMissedQuestionKey(item) {
    item = item || {};
    const options = Array.isArray(item.o) ? item.o : [];
    if (options.length > 0) return defaultGetWrongBankQuestionId(item);
    return defaultNormalizeText(defaultStripTfPrefix(item.q));
  }

  function resolveHelpers(helpers = {}) {
    return {
      getQuizId: typeof helpers?.getQuizId === "function" ? helpers.getQuizId : defaultGetQuizId,
      getSafeTimestamp: typeof helpers?.getSafeTimestamp === "function" ? helpers.getSafeTimestamp : defaultGetSafeTimestamp,
      stripTfPrefix: typeof helpers?.stripTfPrefix === "function" ? helpers.stripTfPrefix : defaultStripTfPrefix,
      normalizeQuestionText: typeof helpers?.normalizeQuestionText === "function" ? helpers.normalizeQuestionText : defaultNormalizeText,
      cleanLectureTitle: typeof helpers?.cleanLectureTitle === "function" ? helpers.cleanLectureTitle : defaultCleanLectureTitle,
      normalizeLectureTitle: typeof helpers?.normalizeLectureTitle === "function" ? helpers.normalizeLectureTitle : defaultNormalizeLectureTitle,
      repairTrueFalseItem: typeof helpers?.repairTrueFalseItem === "function" ? helpers.repairTrueFalseItem : ((item) => item),
      getWrongBankQuestionId: typeof helpers?.getWrongBankQuestionId === "function" ? helpers.getWrongBankQuestionId : defaultGetWrongBankQuestionId,
      getLectureMissedQuestionKey: typeof helpers?.getLectureMissedQuestionKey === "function" ? helpers.getLectureMissedQuestionKey : defaultGetLectureMissedQuestionKey
    };
  }

  function normalizeTombstoneMap(source) {
    const out = {};
    if (!source || typeof source !== "object" || Array.isArray(source)) return out;
    for (const [key, value] of Object.entries(source)) {
      const ts = Number(value);
      if (key && Number.isFinite(ts) && ts >= 0) out[key] = ts;
    }
    return out;
  }

  function hasKey(map, key) {
    return Boolean(key) && Object.prototype.hasOwnProperty.call(map, String(key));
  }

  function isActiveSessionValid(session, subjects, deletedSubjectIds = {}, deletedQuizIds = {}, helpers = {}) {
    if (!session || typeof session !== "object" || !Array.isArray(session.questions) || session.questions.length === 0) {
      return false;
    }
    if (!session.subjectId) return false;

    const h = resolveHelpers(helpers);
    const deletedSubjects = normalizeTombstoneMap(deletedSubjectIds);
    const deletedQuizzes = normalizeTombstoneMap(deletedQuizIds);
    const subjectId = String(session.subjectId);

    if (hasKey(deletedSubjects, subjectId)) return false;

    const list = Array.isArray(subjects) ? subjects : [];
    const subject = list.find((s) => s && String(s.id || "") === subjectId);
    if (!subject) return false;

    const quizzes = Array.isArray(subject.quizzes) ? subject.quizzes : [];

    // Critical Lecture 10 fix: reject session referencing a deleted or missing quizId
    if (session.quizId !== undefined && session.quizId !== null && String(session.quizId) !== "") {
      const quizId = String(session.quizId);
      if (hasKey(deletedQuizzes, quizId)) return false;
      const quizExists = quizzes.some((q) => q && String(h.getQuizId(q)) === quizId);
      if (!quizExists) return false;
    }

    if (session.mode === "retry") {
      const wrongBank = Array.isArray(subject.wrongBank) ? subject.wrongBank : [];
      if (wrongBank.length === 0) return false;
      const wrongKeys = new Set();
      const wrongTextKeys = new Set();
      for (const rawItem of wrongBank) {
        const item = h.repairTrueFalseItem(rawItem);
        wrongKeys.add(h.getWrongBankQuestionId(item));
        const textKey = h.normalizeQuestionText(h.stripTfPrefix(item?.q));
        if (textKey) wrongTextKeys.add(textKey);
      }
      const hasValidQuestion = session.questions.some((rawQ) => {
        const q = h.repairTrueFalseItem(rawQ);
        const wKey = h.getWrongBankQuestionId(q);
        if (wrongKeys.has(wKey)) return true;
        const hasEmptyOptions = !Array.isArray(q?.o) || q.o.length === 0;
        const textKey = h.normalizeQuestionText(h.stripTfPrefix(q?.q));
        return hasEmptyOptions && Boolean(textKey) && wrongTextKeys.has(textKey);
      });
      if (!hasValidQuestion) return false;
    }

    if (session.mode === "lecture-missed" && session.lectureKey) {
      const targetLectureKey = h.normalizeLectureTitle(session.lectureKey);
      const lectureQuizExists = quizzes.some((q) =>
        q && h.normalizeLectureTitle(h.cleanLectureTitle(q.title)) === targetLectureKey
      );
      if (!lectureQuizExists) return false;

      const lectureMissed = subject.lectureMissed && typeof subject.lectureMissed === "object" && !Array.isArray(subject.lectureMissed)
        ? subject.lectureMissed
        : {};
      let missedCount = 0;
      for (const [rawKey, items] of Object.entries(lectureMissed)) {
        if (h.normalizeLectureTitle(rawKey) === targetLectureKey && Array.isArray(items)) {
          missedCount += items.length;
        }
      }
      if (missedCount === 0) return false;
    }

    return true;
  }

  function reconcileSubject(rawSubject, deletedQuizzes, h, safeNow, stampTombstones) {
    const safeSubject = rawSubject || {};
    const rawQuizzes = Array.isArray(safeSubject.quizzes) ? safeSubject.quizzes : [];
    const survivingQuizzes = rawQuizzes.filter((quiz) => quiz && !hasKey(deletedQuizzes, h.getQuizId(quiz)));

    // Build surviving-quiz question key sets (Invariant 2)
    const survivingWrongKeys = new Set();
    const survivingMissedKeys = new Set();
    const survivingTextKeys = new Set();
    const groupKeysByLectureKey = new Map();
    const groupTextKeysByLectureKey = new Map();

    for (const quiz of survivingQuizzes) {
      const groupKey = h.normalizeLectureTitle(h.cleanLectureTitle(quiz?.title));
      if (!groupKeysByLectureKey.has(groupKey)) {
        groupKeysByLectureKey.set(groupKey, new Set());
        groupTextKeysByLectureKey.set(groupKey, new Set());
      }
      const groupKeys = groupKeysByLectureKey.get(groupKey);
      const groupTextKeys = groupTextKeysByLectureKey.get(groupKey);
      for (const rawQ of Array.isArray(quiz?.questions) ? quiz.questions : []) {
        const repaired = h.repairTrueFalseItem(rawQ);
        const wrongKey = h.getWrongBankQuestionId(repaired);
        const missedKey = h.getLectureMissedQuestionKey(repaired);
        const textKey = h.normalizeQuestionText(h.stripTfPrefix(repaired?.q));
        survivingWrongKeys.add(wrongKey);
        survivingMissedKeys.add(missedKey);
        if (textKey) survivingTextKeys.add(textKey);
        groupKeys.add(missedKey);
        if (textKey) groupTextKeys.add(textKey);
      }
    }

    const existingMastered = normalizeTombstoneMap(safeSubject.masteredQuestions);
    const nextMasteredQuestions = stampTombstones ? { ...existingMastered } : existingMastered;
    let stampedAny = false;

    const isMastered = (wrongKey, missedKey, hasEmptyOptions, itemUpdatedAt) => {
      const ts = h.getSafeTimestamp(itemUpdatedAt);
      if (wrongKey && Object.prototype.hasOwnProperty.call(existingMastered, wrongKey)) {
        if (existingMastered[wrongKey] >= ts) return true;
      }
      if (hasEmptyOptions && missedKey && Object.prototype.hasOwnProperty.call(existingMastered, missedKey)) {
        if (existingMastered[missedKey] >= ts) return true;
      }
      return false;
    };

    const stampOrphan = (item) => {
      if (!stampTombstones) return;
      const wrongKey = h.getWrongBankQuestionId(item);
      const missedKey = h.getLectureMissedQuestionKey(item);
      if (wrongKey) {
        nextMasteredQuestions[wrongKey] = Math.max(nextMasteredQuestions[wrongKey] || 0, safeNow);
        stampedAny = true;
      }
      if (missedKey) {
        nextMasteredQuestions[missedKey] = Math.max(nextMasteredQuestions[missedKey] || 0, safeNow);
        stampedAny = true;
      }
    };

    // Prune wrongBank (Invariants 2 & 3)
    const rawWrongBank = Array.isArray(safeSubject.wrongBank) ? safeSubject.wrongBank : [];
    const nextWrongBank = [];
    let removedWrongCount = 0;

    for (const rawItem of rawWrongBank) {
      const item = h.repairTrueFalseItem(rawItem);
      const wrongKey = h.getWrongBankQuestionId(item);
      const missedKey = h.getLectureMissedQuestionKey(item);
      const textKey = h.normalizeQuestionText(h.stripTfPrefix(item?.q));
      const hasEmptyOptions = !Array.isArray(item?.o) || item.o.length === 0;
      const existsInQuiz = survivingWrongKeys.has(wrongKey) ||
        (hasEmptyOptions && Boolean(textKey) && survivingTextKeys.has(textKey));

      if (!existsInQuiz) {
        removedWrongCount += 1;
        stampOrphan(item);
        continue;
      }
      if (isMastered(wrongKey, missedKey, hasEmptyOptions, rawItem?.updatedAt)) {
        removedWrongCount += 1;
        continue;
      }
      nextWrongBank.push(rawItem);
    }

    // Prune lectureMissed (Invariants 2 & 3)
    const rawLectureMissed = safeSubject.lectureMissed && typeof safeSubject.lectureMissed === "object" && !Array.isArray(safeSubject.lectureMissed)
      ? safeSubject.lectureMissed
      : {};
    const nextLectureMissed = {};
    let removedMissedCount = 0;

    for (const [rawGroupKey, rawItems] of Object.entries(rawLectureMissed)) {
      const groupKey = h.normalizeLectureTitle(rawGroupKey);
      const items = Array.isArray(rawItems) ? rawItems : [];
      const groupKeys = groupKeysByLectureKey.get(groupKey);
      const groupTextKeys = groupTextKeysByLectureKey.get(groupKey);
      const kept = Array.isArray(nextLectureMissed[groupKey]) ? nextLectureMissed[groupKey] : [];

      for (const rawItem of items) {
        const item = h.repairTrueFalseItem(rawItem);
        const wrongKey = h.getWrongBankQuestionId(item);
        const missedKey = h.getLectureMissedQuestionKey(item);
        const textKey = h.normalizeQuestionText(h.stripTfPrefix(item?.q));
        const hasEmptyOptions = !Array.isArray(item?.o) || item.o.length === 0;
        const keepInGroup = Boolean(groupKeys) && (
          groupKeys.has(missedKey) ||
          (hasEmptyOptions && Boolean(textKey) && groupTextKeys.has(textKey))
        );

        if (!keepInGroup) {
          removedMissedCount += 1;
          const existsInSubject = survivingWrongKeys.has(wrongKey) ||
            survivingMissedKeys.has(missedKey) ||
            (hasEmptyOptions && Boolean(textKey) && survivingTextKeys.has(textKey));
          if (!existsInSubject) stampOrphan(item);
          continue;
        }
        if (isMastered(wrongKey, missedKey, hasEmptyOptions, rawItem?.updatedAt)) {
          removedMissedCount += 1;
          continue;
        }
        kept.push(rawItem);
      }

      if (kept.length > 0) nextLectureMissed[groupKey] = kept;
    }

    // Invariant 5: strict parity — wrongBank contains ONLY items present in surviving lectureMissed
    const allActiveMissedKeys = new Set();
    const allActiveMissedTextKeys = new Set();
    for (const items of Object.values(nextLectureMissed)) {
      for (const rawItem of Array.isArray(items) ? items : []) {
        const item = h.repairTrueFalseItem(rawItem);
        const missedKey = h.getLectureMissedQuestionKey(item);
        const wrongKey = h.getWrongBankQuestionId(item);
        if (missedKey) allActiveMissedKeys.add(missedKey);
        if (wrongKey) allActiveMissedKeys.add(wrongKey);
        const textKey = h.normalizeQuestionText(h.stripTfPrefix(item?.q));
        if (textKey) allActiveMissedTextKeys.add(textKey);
      }
    }

    const parityWrongBank = [];
    for (const rawItem of nextWrongBank) {
      const item = h.repairTrueFalseItem(rawItem);
      const wrongKey = h.getWrongBankQuestionId(item);
      const missedKey = h.getLectureMissedQuestionKey(item);
      const textKey = h.normalizeQuestionText(h.stripTfPrefix(item?.q));
      const hasEmptyOptions = !Array.isArray(item?.o) || item.o.length === 0;
      const inActiveMissed = allActiveMissedKeys.has(missedKey) ||
        allActiveMissedKeys.has(wrongKey) ||
        (hasEmptyOptions && Boolean(textKey) && allActiveMissedTextKeys.has(textKey));
      if (inActiveMissed) {
        parityWrongBank.push(rawItem);
      } else {
        removedWrongCount += 1;
        stampOrphan(item);
      }
    }

    const quizzesChanged = survivingQuizzes.length !== rawQuizzes.length;
    if (!quizzesChanged && removedWrongCount === 0 && removedMissedCount === 0 && !stampedAny) {
      return { subject: safeSubject, removedWrongCount: 0, removedMissedCount: 0 };
    }

    return {
      subject: {
        ...safeSubject,
        quizzes: survivingQuizzes,
        wrongBank: parityWrongBank,
        lectureMissed: nextLectureMissed,
        ...(stampTombstones ? { masteredQuestions: nextMasteredQuestions } : {})
      },
      removedWrongCount,
      removedMissedCount
    };
  }

  function reconcileAppState(appState, helpers = {}, { now = 0, stampTombstones = false } = {}) {
    const safeState = appState && typeof appState === "object" ? appState : {};
    const h = resolveHelpers(helpers);
    const safeNow = h.getSafeTimestamp(now, 0);
    const deletedSubjects = normalizeTombstoneMap(safeState.deletedSubjectIds);
    const deletedQuizzes = normalizeTombstoneMap(safeState.deletedQuizIds);

    // Invariant 1: filter tombstoned subjects & quizzes + Invariants 2 & 3 per subject
    const rawSubjects = Array.isArray(safeState.subjects) ? safeState.subjects : [];
    const nextSubjects = [];
    let removedWrongCount = 0;
    let removedMissedCount = 0;

    for (const rawSubject of rawSubjects) {
      if (!rawSubject || typeof rawSubject !== "object") continue;
      if (hasKey(deletedSubjects, String(rawSubject.id || ""))) continue;
      const result = reconcileSubject(rawSubject, deletedQuizzes, h, safeNow, stampTombstones);
      nextSubjects.push(result.subject);
      removedWrongCount += result.removedWrongCount;
      removedMissedCount += result.removedMissedCount;
    }

    // Invariant 4: active session integrity
    const existingSession = safeState.activeSession || null;
    const existingTs = h.getSafeTimestamp(safeState.activeSessionUpdatedAt, 0);
    let nextSession = existingSession;
    let nextSessionUpdatedAt = existingTs;
    let clearedSession = false;

    if (existingSession !== null && existingSession !== undefined) {
      const valid = isActiveSessionValid(existingSession, nextSubjects, deletedSubjects, deletedQuizzes, h);
      if (!valid) {
        nextSession = null;
        clearedSession = true;
        nextSessionUpdatedAt = Math.max(existingTs, safeNow);
      }
    }

    return {
      subjects: nextSubjects,
      activeSession: nextSession,
      activeSessionUpdatedAt: nextSessionUpdatedAt,
      stats: {
        clearedSession,
        removedWrongCount,
        removedMissedCount
      }
    };
  }

  return {
    isActiveSessionValid,
    reconcileAppState
  };
});
