/**
 * QuizForge Full-Page Web App Logic
 * Uses chrome.storage.local for subjects, quizzes, wrongBank, and pendingQuiz.
 */

(() => {
  const isExtension = typeof chrome !== "undefined" && !!(chrome.storage && chrome.storage.local);
  const parseQuizJson = globalThis.QuizForgeParser.parseQuizJson;
  const syncMerge = globalThis.QuizForgeSyncMerge;

  function stripTfPrefix(text) {
    return String(text ?? "").replace(/^(?:true\s*(?:or|\/)\s*false|t\s*\/\s*f)\s*[:\-–—.]\s*/i, "");
  }

  const STORAGE_KEYS = {
    SUBJECTS: "subjects",
    PENDING_QUIZ: "pendingQuiz",
    ACTIVE_SESSION: "activeSession",
    AUTO_BACKUP: "autoBackupEnabled",
    GIST_ID: "gistId",
    GITHUB_TOKEN: "githubToken",
    DELETED_QUIZ_IDS: "deletedQuizIds",
    DELETED_SUBJECT_IDS: "deletedSubjectIds",
    SYNC_DEVICE_ACKS: "syncDeviceAcks"
  };

  // App State
  let state = {
    subjects: [],
    currentSubjectId: null,
    pendingQuiz: null,
    autoBackupEnabled: true,
    gistId: "",
    githubToken: "",
    deletedQuizIds: {},
    deletedSubjectIds: {},
    syncClientId: "",
    syncDeviceAcks: {},
    session: null // active quiz session
  };
  let answerSavePromise = Promise.resolve();
  let sessionSavePromise = Promise.resolve();
  let storageWritePromise = Promise.resolve();
  let autoBackupTimer = null;
  let autoPushTimer = null;
  let essaySaveTimer = null;
  let applyingRemoteSync = false;
  let syncPromise = null;
  let syncAgainRequested = false;
  let lastSyncAt = 0;
  let handlingHistoryPop = false;
  const expandedLectureKeys = new Set();

  // DOM References
  const views = {
    home: document.getElementById("view-home"),
    subject: document.getElementById("view-subject"),
    player: document.getElementById("view-player"),
    results: document.getElementById("view-results")
  };

  const els = {
    breadcrumbSep: document.getElementById("breadcrumb-sep"),
    breadcrumbSubject: document.getElementById("breadcrumb-subject"),
    toastBanner: document.getElementById("toast-banner"),
    cloudSyncStatus: document.getElementById("cloud-sync-status"),

    // Home
    subjectsGrid: document.getElementById("subjects-grid"),
    homeEmptyState: document.getElementById("home-empty-state"),
    activeSessionCard: document.getElementById("active-session-card"),
    activeSessionSummary: document.getElementById("active-session-summary"),
    resumeActiveSessionBtn: document.getElementById("resume-active-session-btn"),
    discardActiveSessionBtn: document.getElementById("discard-active-session-btn"),

    // Subject
    subjectViewTitle: document.getElementById("subject-view-title"),
    subjectViewMeta: document.getElementById("subject-view-meta"),
    wrongBankCountTitle: document.getElementById("wrong-bank-count-title"),
    wrongBankDueCount: document.getElementById("wrong-bank-due-count"),
    retryBankBtn: document.getElementById("retry-bank-btn"),
    copyBoosterPromptBtn: document.getElementById("copy-booster-prompt-btn"),
    quizzesList: document.getElementById("quizzes-list"),
    subjectEmptyState: document.getElementById("subject-empty-state"),
    topicAccuracySection: document.getElementById("topic-accuracy-section"),
    topicAccuracyList: document.getElementById("topic-accuracy-list"),

    // Player
    playerModePill: document.getElementById("player-mode-pill"),
    playerQuizTitle: document.getElementById("player-quiz-title"),
    playerProgressText: document.getElementById("player-progress-text"),
    progressBar: document.querySelector(".segmented-bar"),
    progressFill: document.getElementById("seg-progress"),
    questionMap: document.getElementById("question-map"),
    questionCard: document.getElementById("question-card"),
    statCorrect: document.getElementById("stat-correct"),
    statWrong: document.getElementById("stat-wrong"),
    statRemaining: document.getElementById("stat-remaining"),
    questionTypeBadge: document.getElementById("question-type-badge"),
    questionText: document.getElementById("question-text"),
    optionsContainer: document.getElementById("options-container"),
    explanationPanel: document.getElementById("explanation-panel"),
    explanationStatus: document.getElementById("explanation-status"),
    explanationBody: document.getElementById("explanation-body"),
    explanationTopic: document.getElementById("explanation-topic"),
    prevQuestionBtn: document.getElementById("prev-question-btn"),
    nextQuestionBtn: document.getElementById("next-question-btn"),

    // Results
    resultsModeLabel: document.getElementById("results-mode-label"),
    resultsPercentage: document.getElementById("results-percentage"),
    resultsCorrectCount: document.getElementById("results-correct-count"),
    resultsWrongCount: document.getElementById("results-wrong-count"),
    resultsSkippedCount: document.getElementById("results-skipped-count"),
    resultsBankNote: document.getElementById("results-bank-note"),
    resultsPartBreakdown: document.getElementById("results-part-breakdown"),
    resultsRetryWrongBtn: document.getElementById("results-retry-wrong-btn"),
    missedSection: document.getElementById("missed-section"),
    missedList: document.getElementById("missed-list"),

    // Modals
    modalAddSubject: document.getElementById("modal-add-subject"),
    addSubjectForm: document.getElementById("add-subject-form"),
    newSubjectName: document.getElementById("new-subject-name"),
    addSubjectError: document.getElementById("add-subject-error"),

    modalPendingQuiz: document.getElementById("modal-pending-quiz"),
    pendingQuizForm: document.getElementById("pending-quiz-form"),
    pendingQuizSummary: document.getElementById("pending-quiz-summary"),
    pendingSubjectSelect: document.getElementById("pending-subject-select"),
    pendingNewSubjectWrap: document.getElementById("pending-new-subject-wrap"),
    pendingNewSubjectInput: document.getElementById("pending-new-subject-input"),
    pendingLectureNumber: document.getElementById("pending-lecture-number"),
    pendingQuizError: document.getElementById("pending-quiz-error"),

    modalPasteJson: document.getElementById("modal-paste-json"),
    pasteJsonForm: document.getElementById("paste-json-form"),
    pasteQuizTitle: document.getElementById("paste-quiz-title"),
    pasteJsonTextarea: document.getElementById("paste-json-textarea"),
    pasteJsonError: document.getElementById("paste-json-error"),

    modalSettings: document.getElementById("modal-settings"),
    autoBackupSetting: document.getElementById("auto-backup-setting"),
    autoBackupToggle: document.getElementById("auto-backup-toggle"),
    gistIdInput: document.getElementById("gist-id-input"),
    githubTokenInput: document.getElementById("github-token-input"),
    saveCloudSyncBtn: document.getElementById("save-cloud-sync-btn"),
    exportBackupBtn: document.getElementById("export-backup-btn"),
    importFileInput: document.getElementById("import-file-input"),
    importStatus: document.getElementById("import-status")
  };

  // Utilities
  function generateId(prefix) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function getQuizStorageId(quiz) {
    return quiz?.id || `quiz:${String(quiz?.title || "")}:${getSafeTimestamp(quiz?.createdAt)}`;
  }

  function getWrongBankQuestionId(item) {
    item = item || {};
    const normalize = (value) =>
      String(value ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
    const options = Array.isArray(item.o) ? item.o.map(normalize).sort() : [];
    return JSON.stringify([normalize(item.q), options]);
  }

  function getQuestionTopic(topic) {
    return typeof topic === "string" && topic.trim() ? topic.trim() : "Untagged";
  }

  function getSafeTimestamp(value, fallback = 0) {
    if (value === null || value === undefined || value === "") return fallback;
    const timestamp = Number(value);
    return Number.isFinite(timestamp) && timestamp >= 0 ? timestamp : fallback;
  }

  function getQuizTimestamp(quiz) {
    for (const value of [quiz?.createdAt, quiz?.addedAt]) {
      if (value === null || value === undefined || value === "") continue;
      const timestamp = Number(value);
      if (Number.isFinite(timestamp) && timestamp > 0) return timestamp;
      if (typeof value === "string") {
        const parsed = Date.parse(value);
        if (Number.isFinite(parsed)) return parsed;
      }
    }
    return null;
  }

  function cleanLectureTitle(title) {
    return String(title || "Untitled Quiz").trim().replace(/\s+/g, " ");
  }

  function normalizeLectureTitle(title) {
    return cleanLectureTitle(title).normalize("NFKC").toLowerCase();
  }

  function normalizeQuestionText(question) {
    return String(question ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  }

  function getLectureGroups(quizzes) {
    const groupsByKey = new Map();
    quizzes.forEach((quiz, insertionIndex) => {
      const cleanTitle = cleanLectureTitle(quiz.title);
      const key = normalizeLectureTitle(cleanTitle);
      if (!groupsByKey.has(key)) {
        groupsByKey.set(key, { key, title: cleanTitle, quizzes: [] });
      }
      groupsByKey.get(key).quizzes.push({ quiz, insertionIndex });
    });

    return [...groupsByKey.values()].map((group) => {
      group.quizzes.sort((a, b) => {
        const aTimestamp = getQuizTimestamp(a.quiz);
        const bTimestamp = getQuizTimestamp(b.quiz);
        if (aTimestamp !== null && bTimestamp !== null && aTimestamp !== bTimestamp) {
          return aTimestamp - bTimestamp;
        }
        if (aTimestamp === null && bTimestamp !== null) return 1;
        if (aTimestamp !== null && bTimestamp === null) return -1;
        return a.insertionIndex - b.insertionIndex;
      });
      return { ...group, quizzes: group.quizzes.map((item) => item.quiz) };
    });
  }

  function repairTrueFalseItem(item) {
    if (!item || typeof item !== "object" || item.type === "essay") return item;
    const rawOptions = Array.isArray(item.o) ? item.o : [];
    if (rawOptions.length !== 2) return item;
    const normalized = rawOptions.map((value) => String(value ?? "").trim().toLowerCase());
    const first = normalized[0];
    const second = normalized[1];
    const isBool = (value) => value === "true" || value === "false";
    if (!isBool(first) || !isBool(second)) return item;

    if (first === second) {
      const correctAnswer = first === "false" ? "False" : "True";
      const oppositeAnswer = correctAnswer === "True" ? "False" : "True";
      return {
        ...item,
        type: "tf",
        o: [correctAnswer, oppositeAnswer]
      };
    }

    if (item.type !== "tf") {
      return {
        ...item,
        type: "tf"
      };
    }
    return item;
  }

  function normalizeLectureMissedQuestion(item) {
    if (!item || typeof item !== "object") return null;
    const repaired = repairTrueFalseItem(item);
    const q = typeof repaired.q === "string" ? repaired.q.trim() : String(repaired.q ?? "").trim();
    if (!normalizeQuestionText(q)) return null;
    const rawStreak = Number(repaired.streak);
    return {
      ...(typeof repaired.type === "string" ? { type: repaired.type } : {}),
      q,
      o: Array.isArray(repaired.o) ? repaired.o : [],
      t: getQuestionTopic(repaired.t),
      streak: Number.isFinite(rawStreak) ? Math.min(3, Math.max(0, Math.floor(rawStreak))) : 0,
      ...(typeof repaired.e === "string" ? { e: repaired.e } : {})
    };
  }

  function appendUniqueLectureMissedQuestion(items, item) {
    const normalized = normalizeLectureMissedQuestion(item);
    if (!normalized) return;
    const questionKey = normalizeQuestionText(normalized.q);
    if (!items.some((existing) => normalizeQuestionText(existing.q) === questionKey)) {
      items.push(normalized);
    }
  }

  function normalizeLectureMissedMap(source) {
    const normalized = {};
    for (const [rawKey, rawItems] of Object.entries(source || {})) {
      const key = normalizeLectureTitle(rawKey);
      if (!Array.isArray(normalized[key])) normalized[key] = [];
      for (const item of Array.isArray(rawItems) ? rawItems : []) {
        appendUniqueLectureMissedQuestion(normalized[key], item);
      }
    }
    return normalized;
  }

  function mergeLectureMissedMaps(first = {}, second = {}) {
    const merged = normalizeLectureMissedMap(first);
    for (const [rawKey, rawItems] of Object.entries(second || {})) {
      const key = normalizeLectureTitle(rawKey);
      if (!Array.isArray(merged[key])) merged[key] = [];
      for (const item of Array.isArray(rawItems) ? rawItems : []) {
        appendUniqueLectureMissedQuestion(merged[key], item);
      }
    }
    return merged;
  }

  function backfillLectureMissedMap(quizzes, wrongBank) {
    const lectureMissed = {};
    for (const group of getLectureGroups(quizzes)) {
      const lectureQuestions = new Set(group.quizzes.flatMap((quiz) =>
        (quiz.questions || []).map((question) => normalizeQuestionText(question?.q)).filter(Boolean)
      ));
      const matched = (wrongBank || []).filter((item) => {
        const explicitLecture = item?.lectureTitle || item?.lecture || item?.lectureKey ||
          item?.quizTitle || item?.sourceTitle || item?.title;
        return (explicitLecture && normalizeLectureTitle(explicitLecture) === group.key) ||
          lectureQuestions.has(normalizeQuestionText(item?.q));
      });
      const items = [];
      matched.forEach((item) => appendUniqueLectureMissedQuestion(items, item));
      if (items.length) lectureMissed[group.key] = items;
    }
    return lectureMissed;
  }

  function getLectureMissedCount(subject, lectureKey) {
    const items = subject?.lectureMissed?.[lectureKey];
    return Array.isArray(items) ? items.length : 0;
  }

  function addLectureMissedQuestion(subject, lectureKey, question) {
    if (!lectureKey) return;
    if (!subject.lectureMissed || typeof subject.lectureMissed !== "object" || Array.isArray(subject.lectureMissed)) {
      subject.lectureMissed = {};
    }
    const key = normalizeLectureTitle(lectureKey);
    if (!Array.isArray(subject.lectureMissed[key])) subject.lectureMissed[key] = [];
    const freshItem = normalizeLectureMissedQuestion({
      ...(typeof question.type === "string" ? { type: question.type } : {}),
      q: question.q,
      o: question.originalO,
      t: question.t,
      streak: 0,
      ...(typeof question.e === "string" ? { e: question.e } : {})
    });
    const questionKey = normalizeQuestionText(freshItem.q);
    const index = subject.lectureMissed[key].findIndex((item) => normalizeQuestionText(item.q) === questionKey);
    if (index === -1) subject.lectureMissed[key].push(freshItem);
    else subject.lectureMissed[key][index] = freshItem;
  }

  function findLectureMissedQuestion(subject, lectureKey, question) {
    const key = normalizeLectureTitle(lectureKey);
    if (!Array.isArray(subject.lectureMissed?.[key])) return null;
    const questionKey = normalizeQuestionText(question.q);
    const index = subject.lectureMissed[key].findIndex((item) => normalizeQuestionText(item.q) === questionKey);
    return index === -1 ? null : { key, index, item: subject.lectureMissed[key][index] };
  }

  function findMatchingWrongBankItem(subject, question) {
    const wrongBank = Array.isArray(subject.wrongBank) ? subject.wrongBank : [];
    const questionId = getWrongBankQuestionId({ q: question.q, o: question.originalO });
    return wrongBank.find((item) => getWrongBankQuestionId(item) === questionId) ||
      wrongBank.find((item) => normalizeQuestionText(item.q) === normalizeQuestionText(question.q)) || null;
  }

  function recordLectureMissedAnswer(subject, session, question, now) {
    const lectureItem = findLectureMissedQuestion(subject, session.lectureKey, question);
    if (!lectureItem) return false;

    const wrongBankItem = findMatchingWrongBankItem(subject, question);
    if (question.isCorrect) {
      const currentStreak = Number(lectureItem.item.streak) || 0;
      const nextLectureStreak = Math.min(3, currentStreak + 1);
      const bankStreak = wrongBankItem ? Number(wrongBankItem.streak) || 0 : 0;
      const sharedStreak = wrongBankItem
        ? Math.min(3, Math.max(bankStreak + 1, nextLectureStreak))
        : nextLectureStreak;
      lectureItem.item.streak = sharedStreak;
      question.streak = sharedStreak;
      question.lectureMasteryStreak = sharedStreak;
      question.lectureGraduated = sharedStreak >= 3;

      if (wrongBankItem) {
        wrongBankItem.streak = sharedStreak;
        wrongBankItem.updatedAt = now;
        if (sharedStreak >= 3) {
          subject.wrongBank = subject.wrongBank.filter((item) => item !== wrongBankItem);
        } else {
          const nextReview = now + [1, 3][sharedStreak - 1] * 86400000;
          wrongBankItem.dueAt = nextReview;
          wrongBankItem.nextReview = nextReview;
        }
      }

      if (sharedStreak >= 3) {
        subject.lectureMissed[lectureItem.key] = subject.lectureMissed[lectureItem.key]
          .filter((item) => normalizeQuestionText(item.q) !== normalizeQuestionText(question.q));
      }
    } else {
      lectureItem.item.streak = 0;
      question.streak = 0;
      question.lectureMasteryStreak = 0;
      question.lectureGraduated = false;
      if (wrongBankItem) {
        wrongBankItem.streak = 0;
        wrongBankItem.dueAt = now;
        wrongBankItem.nextReview = now;
        wrongBankItem.updatedAt = now;
      }
    }

    return true;
  }

  function normalizeWrongBankItem(item) {
    const question = repairTrueFalseItem(item && typeof item === "object" ? item : {});
    const streak = Number(question.streak);
    const dueAt = Number(question.dueAt);
    const createdAt = getSafeTimestamp(question.createdAt);
    return {
      ...question,
      o: Array.isArray(question.o) ? question.o : [],
      t: getQuestionTopic(question.t),
      streak: Number.isFinite(streak) ? Math.max(0, Math.floor(streak)) : 0,
      dueAt: Number.isFinite(dueAt) ? dueAt : 0,
      createdAt,
      updatedAt: getSafeTimestamp(question.updatedAt, createdAt)
    };
  }

  function normalizeSubject(subject) {
    subject = subject && typeof subject === "object" ? subject : {};
    const createdAt = getSafeTimestamp(subject.createdAt);
    const quizzes = (Array.isArray(subject.quizzes) ? subject.quizzes : []).map((rawQuiz) => {
      const quiz = rawQuiz && typeof rawQuiz === "object" ? rawQuiz : {};
      const quizCreatedAt = getSafeTimestamp(quiz.createdAt);
      return {
        ...quiz,
        createdAt: quizCreatedAt,
        updatedAt: getSafeTimestamp(quiz.updatedAt, quizCreatedAt),
        questions: Array.isArray(quiz.questions) ? quiz.questions.map(repairTrueFalseItem) : []
      };
    });
    const wrongBank = Array.isArray(subject.wrongBank) ? subject.wrongBank.map(normalizeWrongBankItem) : [];
    const hasLectureMissedMap = subject.lectureMissed && typeof subject.lectureMissed === "object" &&
      !Array.isArray(subject.lectureMissed);
    return {
      ...subject,
      createdAt,
      updatedAt: getSafeTimestamp(subject.updatedAt, createdAt),
      quizzes,
      wrongBank,
      lectureMissed: hasLectureMissedMap
        ? normalizeLectureMissedMap(subject.lectureMissed)
        : backfillLectureMissedMap(quizzes, wrongBank),
      topicStats: subject.topicStats && typeof subject.topicStats === "object" && !Array.isArray(subject.topicStats)
        ? subject.topicStats
        : {}
    };
  }

  function getDueCount(subject, now = Date.now()) {
    return (subject.wrongBank || []).filter((item) => {
      const dueAt = Number(item.dueAt);
      return (Number.isFinite(dueAt) ? dueAt : 0) <= now;
    }).length;
  }

  function shuffleArray(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function showToast(message) {
    els.toastBanner.textContent = message;
    els.toastBanner.classList.remove("hidden");
    setTimeout(() => {
      els.toastBanner.classList.add("hidden");
    }, 3500);
  }

  // Storage helpers
  function createBackupPayload() {
    return {
      app: "QuizForge",
      version: 1,
      exportedAt: new Date().toISOString(),
      subjects: state.subjects,
      deletedQuizIds: state.deletedQuizIds,
      deletedSubjectIds: state.deletedSubjectIds,
      wrongBank: state.subjects.flatMap((subject) =>
        (subject.wrongBank || []).map((item) => ({ ...item, subjectId: subject.id }))
      ),
      topicStats: Object.fromEntries(state.subjects.map((subject) => [subject.id, subject.topicStats || {}])),
      activeSession: state.session
    };
  }

  function triggerAutoBackup() {
    if (!isExtension || !state.autoBackupEnabled) return;
    if (autoBackupTimer) clearTimeout(autoBackupTimer);
    autoBackupTimer = setTimeout(() => {
      autoBackupTimer = null;
      if (!state.autoBackupEnabled) return;
      const backup = JSON.stringify(createBackupPayload());
      const url = `data:application/json;charset=utf-8,${encodeURIComponent(backup)}`;
      chrome.downloads.download({
        url,
        filename: "QuizForge/quizforge-autobackup.json",
        conflictAction: "overwrite",
        saveAs: false
      }, () => {
        const error = chrome.runtime.lastError;
        if (error) console.error("Unable to create automatic QuizForge backup:", error.message);
      });
    }, 2000);
  }

  function storageSet(values) {
    let snapshot;
    try {
      snapshot = typeof structuredClone === "function"
        ? structuredClone(values)
        : JSON.parse(JSON.stringify(values));
    } catch (error) {
      return Promise.reject(error);
    }
    const write = () => new Promise((resolve, reject) => {
      if (!isExtension) {
        try {
          Object.entries(snapshot).forEach(([key, value]) => {
            window.localStorage.setItem(key, JSON.stringify(value));
          });
          if (hasSyncData(snapshot) && !applyingRemoteSync) {
            scheduleAutoPush();
          }
          resolve();
        } catch (error) {
          reject(error);
        }
        return;
      }
      chrome.storage.local.set(snapshot, () => {
        const error = chrome.runtime.lastError;
        if (error) reject(new Error(error.message));
        else {
          if (hasSyncData(snapshot) && !applyingRemoteSync) {
            scheduleAutoPush();
          }
          resolve();
        }
      });
    });
    const pendingWrite = storageWritePromise.catch(() => {}).then(write);
    storageWritePromise = pendingWrite;
    return pendingWrite;
  }

  function hasSyncData(values) {
    return [
      STORAGE_KEYS.SUBJECTS,
      STORAGE_KEYS.DELETED_QUIZ_IDS,
      STORAGE_KEYS.DELETED_SUBJECT_IDS
    ].some((key) => Object.prototype.hasOwnProperty.call(values, key));
  }

  function storageRemove(key) {
    return new Promise((resolve, reject) => {
      if (!isExtension) {
        try {
          window.localStorage.removeItem(key);
          resolve();
        } catch (error) {
          reject(error);
        }
        return;
      }
      chrome.storage.local.remove(key, () => {
        const error = chrome.runtime.lastError;
        if (error) reject(new Error(error.message));
        else resolve();
      });
    });
  }

  async function loadStorage() {
    const data = await storageGet([
      STORAGE_KEYS.SUBJECTS,
      STORAGE_KEYS.PENDING_QUIZ,
      STORAGE_KEYS.ACTIVE_SESSION,
      STORAGE_KEYS.AUTO_BACKUP,
      STORAGE_KEYS.GIST_ID,
      STORAGE_KEYS.GITHUB_TOKEN,
      STORAGE_KEYS.DELETED_QUIZ_IDS,
      STORAGE_KEYS.DELETED_SUBJECT_IDS,
      STORAGE_KEYS.SYNC_DEVICE_ACKS
    ]);
    const storedSubjects = Array.isArray(data.subjects) ? data.subjects : [];
    state.deletedQuizIds = syncMerge.normalizeTimestampMap(data[STORAGE_KEYS.DELETED_QUIZ_IDS]);
    state.deletedSubjectIds = syncMerge.normalizeTimestampMap(data[STORAGE_KEYS.DELETED_SUBJECT_IDS]);
    state.syncDeviceAcks = syncMerge.normalizeTimestampMap(data[STORAGE_KEYS.SYNC_DEVICE_ACKS]);
    const hasCorruptedTf = (item) => {
      const repaired = repairTrueFalseItem(item);
      return repaired !== item;
    };
    const needsTfRepair = storedSubjects.some((subject) =>
      (Array.isArray(subject?.quizzes) && subject.quizzes.some((quiz) =>
        Array.isArray(quiz?.questions) && quiz.questions.some(hasCorruptedTf)
      )) ||
      (Array.isArray(subject?.wrongBank) && subject.wrongBank.some(hasCorruptedTf)) ||
      (subject?.lectureMissed && typeof subject.lectureMissed === "object" && !Array.isArray(subject.lectureMissed) &&
        Object.values(subject.lectureMissed).some((items) => Array.isArray(items) && items.some(hasCorruptedTf)))
    );
    const needsLectureMissedBackfill = storedSubjects.some((subject) =>
      !subject?.lectureMissed || typeof subject.lectureMissed !== "object" || Array.isArray(subject.lectureMissed)
    );
    const normalizedSubjects = storedSubjects.map(normalizeSubject);
    state.subjects = syncMerge.filterTombstonedData(
      normalizedSubjects, state.deletedSubjectIds, state.deletedQuizIds
    );
    const needsTombstoneFilter = state.subjects.length !== normalizedSubjects.length ||
      state.subjects.some((subject, index) => subject.quizzes.length !== normalizedSubjects[index]?.quizzes.length);
    state.pendingQuiz = data.pendingQuiz || null;
    state.autoBackupEnabled = data[STORAGE_KEYS.AUTO_BACKUP] !== false;
    state.gistId = typeof data[STORAGE_KEYS.GIST_ID] === "string" ? data[STORAGE_KEYS.GIST_ID] : "";
    state.githubToken = typeof data[STORAGE_KEYS.GITHUB_TOKEN] === "string" ? data[STORAGE_KEYS.GITHUB_TOKEN] : "";
    if (data[STORAGE_KEYS.AUTO_BACKUP] === undefined) {
      storageSet({ [STORAGE_KEYS.AUTO_BACKUP]: true }).catch((error) => {
        console.error("Unable to initialize auto-backup setting:", error);
      });
    }
    const activeSession = data[STORAGE_KEYS.ACTIVE_SESSION];
    state.session = activeSession && Array.isArray(activeSession.questions) && activeSession.questions.length > 0 &&
      state.subjects.some((subject) => subject.id === activeSession.subjectId)
      ? activeSession
      : null;
    if (state.session) {
      if (state.session.mode === "normal" || state.session.mode === "exam") {
        state.session.trackWrongAnswers = true;
        state.session.mode = "practice";
      }
      state.session.questions = state.session.questions.map((question) => {
        if (!question || typeof question !== "object" || question.type === "essay") return question;
        const repaired = repairTrueFalseItem({ ...question, o: question.originalO });
        if (repaired.type === "tf") {
          const correctAnswer = repaired.o[0];
          return {
            ...question,
            type: "tf",
            originalO: repaired.o,
            correctAnswer,
            options: ["True", "False"],
            ...(question.selectedAnswer !== null
              ? { isCorrect: question.selectedAnswer === correctAnswer }
              : {})
          };
        }
        return question;
      });
    }
    if (activeSession && !state.session) {
      storageRemove(STORAGE_KEYS.ACTIVE_SESSION).catch(() => {});
    }
    if (needsLectureMissedBackfill || needsTfRepair) {
      await storageSet({ [STORAGE_KEYS.SUBJECTS]: state.subjects }).catch((error) => {
        console.error("Unable to save per-lecture missed-question migration:", error);
      });
    }
    if (needsTombstoneFilter || needsLectureMissedBackfill || needsTfRepair) {
      await saveState().catch((error) => {
        console.error("Unable to apply saved deletion tombstones:", error);
      });
    }
  }

  function storageGet(keys) {
    if (isExtension) {
      return new Promise((resolve, reject) => {
        chrome.storage.local.get(keys, (data) => {
          const error = chrome.runtime.lastError;
          if (error) reject(new Error(error.message));
          else resolve(data);
        });
      });
    }

    try {
      const data = {};
      keys.forEach((key) => {
        const value = window.localStorage.getItem(key);
        if (value !== null) data[key] = JSON.parse(value);
      });
      return Promise.resolve(data);
    } catch (error) {
      return Promise.reject(error);
    }
  }

  function touchSubject(subject, timestamp = Date.now()) {
    subject.updatedAt = timestamp;
    return timestamp;
  }

  function mergeTimedItems(localItems, remoteItems, getKey) {
    return syncMerge.mergeTimedItems(localItems, remoteItems, getKey);
  }

  function mergeTopicStats(localStats = {}, remoteStats = {}) {
    const merged = {};
    for (const topic of new Set([...Object.keys(localStats || {}), ...Object.keys(remoteStats || {})])) {
      const local = localStats?.[topic];
      const remote = remoteStats?.[topic];
      const localSeen = Number(local?.seen) || 0;
      const remoteSeen = Number(remote?.seen) || 0;
      const chosen = remoteSeen > localSeen ? remote : local || remote || {};
      merged[topic] = { ...chosen, seen: Number(chosen.seen) || 0, correct: Number(chosen.correct) || 0 };
    }
    return merged;
  }

  function mergeSubjectData(localSubject, remoteSubject, deletedQuizIds = {}) {
    const local = normalizeSubject(localSubject);
    const remote = normalizeSubject(remoteSubject);
    const latest = getSafeTimestamp(remote.updatedAt) > getSafeTimestamp(local.updatedAt) ? remote : local;
    const earlier = latest === local ? remote : local;
    const base = { ...earlier, ...latest };
    const quizzes = syncMerge.mergeQuizItems(local.quizzes, remote.quizzes, deletedQuizIds);
    const wrongBank = mergeTimedItems(
      local.wrongBank,
      remote.wrongBank,
      (item) => getWrongBankQuestionId(item)
    );

    return normalizeSubject({
      ...base,
      id: local.id || remote.id,
      name: latest.name || local.name || remote.name,
      createdAt: Math.min(getSafeTimestamp(local.createdAt), getSafeTimestamp(remote.createdAt)),
      updatedAt: Math.max(getSafeTimestamp(local.updatedAt), getSafeTimestamp(remote.updatedAt)),
      quizzes,
      wrongBank,
      lectureMissed: latest.lectureMissed,
      topicStats: mergeTopicStats(local.topicStats, remote.topicStats)
    });
  }

  function mergeQuizData(local, remote) {
    const deletedQuizIds = syncMerge.mergeTimestampMaps(local?.deletedQuizIds, remote?.deletedQuizIds);
    const deletedSubjectIds = syncMerge.mergeTimestampMaps(local?.deletedSubjectIds, remote?.deletedSubjectIds);
    const deviceAcks = syncMerge.mergeTimestampMaps(local?.deviceAcks, remote?.deviceAcks);
    const subjects = [];
    const candidates = [
      ...(Array.isArray(local?.subjects) ? local.subjects : []),
      ...(Array.isArray(remote?.subjects) ? remote.subjects : [])
    ].filter((subject) => subject &&
      !Object.prototype.hasOwnProperty.call(deletedSubjectIds, String(subject.id || "")));
    for (const rawSubject of candidates) {
      const subject = normalizeSubject(rawSubject);
      const name = String(subject.name || "").trim().toLowerCase();
      const index = subjects.findIndex((existing) =>
        (subject.id && existing.id === subject.id) ||
        (name && String(existing.name || "").trim().toLowerCase() === name)
      );
      if (index === -1) subjects.push(subject);
      else subjects[index] = mergeSubjectData(subjects[index], subject, deletedQuizIds);
    }
    return {
      version: Math.max(Number(local?.version) || 1, Number(remote?.version) || 1),
      deletedQuizIds,
      deletedSubjectIds,
      deviceAcks,
      subjects: syncMerge.filterTombstonedData(subjects, deletedSubjectIds, deletedQuizIds)
    };
  }

  function canonicalCloudData(data) {
    const deletedQuizIds = syncMerge.normalizeTimestampMap(data?.deletedQuizIds);
    const deletedSubjectIds = syncMerge.normalizeTimestampMap(data?.deletedSubjectIds);
    const subjects = syncMerge.filterTombstonedData(
      Array.isArray(data?.subjects) ? data.subjects : [], deletedSubjectIds, deletedQuizIds
    )
      .map(normalizeSubject)
      .sort((a, b) => String(a.id || a.name).localeCompare(String(b.id || b.name)))
      .map((subject) => ({
        ...subject,
        quizzes: [...subject.quizzes].sort((a, b) => String(a.id || a.title).localeCompare(String(b.id || b.title))),
        wrongBank: [...subject.wrongBank].sort((a, b) => getWrongBankQuestionId(a).localeCompare(getWrongBankQuestionId(b))),
        topicStats: Object.fromEntries(Object.entries(subject.topicStats || {}).sort(([a], [b]) => a.localeCompare(b)))
      }));
    return {
      version: Number(data?.version) || 1,
      subjects,
      deletedQuizIds: Object.fromEntries(Object.entries(deletedQuizIds).sort(([a], [b]) => a.localeCompare(b))),
      deletedSubjectIds: Object.fromEntries(Object.entries(deletedSubjectIds).sort(([a], [b]) => a.localeCompare(b))),
      deviceAcks: Object.fromEntries(Object.entries(syncMerge.normalizeTimestampMap(data?.deviceAcks))
        .sort(([a], [b]) => a.localeCompare(b)))
    };
  }

  function stableStringify(value) {
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
    if (value && typeof value === "object") {
      return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
    }
    return JSON.stringify(value);
  }

  function setCloudSyncStatus(status) {
    els.cloudSyncStatus.textContent = status;
    els.cloudSyncStatus.dataset.status = status.toLowerCase().replace(/\s+/g, "-");
  }

  function getCloudSyncHeaders(token = state.githubToken) {
    return {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28"
    };
  }

  async function pushCloudData(data, gistId = state.gistId, token = state.githubToken) {
    const payload = canonicalCloudData(data);
    const response = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
      method: "PATCH",
      headers: { ...getCloudSyncHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({
        files: {
          "quizforge-sync.json": { content: JSON.stringify(payload, null, 2) }
        }
      })
    });
    if (!response.ok) throw new Error(`GitHub Gist update failed (${response.status}).`);
  }

  async function syncNow() {
    if (!state.gistId || !state.githubToken) {
      setCloudSyncStatus("Local Only");
      return false;
    }
    if (syncPromise) {
      syncAgainRequested = true;
      return syncPromise;
    }
    const gistId = state.gistId;
    const githubToken = state.githubToken;

    syncPromise = (async () => {
      setCloudSyncStatus("Syncing...");
      try {
        const response = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
          headers: getCloudSyncHeaders(githubToken)
        });
        if (!response.ok) throw new Error(`GitHub Gist fetch failed (${response.status}).`);
        const gist = await response.json();
        const file = gist.files?.["quizforge-sync.json"];
        let remoteData = { version: 1, subjects: [] };
        if (file?.content) {
          remoteData = JSON.parse(file.content);
        } else if (file?.raw_url) {
          const rawUrl = new URL(file.raw_url);
          if (rawUrl.protocol !== "https:" || rawUrl.hostname !== "gist.githubusercontent.com") {
            throw new Error("GitHub returned an unexpected Gist file URL.");
          }
          const rawResponse = await fetch(rawUrl.href, { headers: getCloudSyncHeaders(githubToken) });
          if (!rawResponse.ok) throw new Error(`GitHub Gist file fetch failed (${rawResponse.status}).`);
          remoteData = JSON.parse(await rawResponse.text());
        }

        if (!state.syncClientId) {
          const sessionKey = "quizforgeSyncClientId";
          try {
            state.syncClientId = sessionStorage.getItem(sessionKey) || generateId("client");
            sessionStorage.setItem(sessionKey, state.syncClientId);
          } catch {
            state.syncClientId = generateId("client");
          }
        }
        const syncTime = Date.now();
        state.syncDeviceAcks = syncMerge.mergeTimestampMaps(state.syncDeviceAcks, {
          [state.syncClientId]: syncTime
        });
        const localData = {
          version: 1,
          subjects: state.subjects,
          deletedQuizIds: state.deletedQuizIds,
          deletedSubjectIds: state.deletedSubjectIds,
          deviceAcks: state.syncDeviceAcks
        };
        const mergedData = mergeQuizData(localData, remoteData);
        mergedData.deletedQuizIds = syncMerge.pruneAcknowledgedTombstones(
          mergedData.deletedQuizIds, mergedData.deviceAcks, syncTime
        );
        mergedData.deletedSubjectIds = syncMerge.pruneAcknowledgedTombstones(
          mergedData.deletedSubjectIds, mergedData.deviceAcks, syncTime
        );
        const localString = stableStringify(canonicalCloudData(localData));
        const mergedString = stableStringify(canonicalCloudData(mergedData));
        const remoteString = stableStringify(canonicalCloudData(remoteData));
        if (mergedString !== localString) {
          const previousState = {
            subjects: state.subjects,
            deletedQuizIds: state.deletedQuizIds,
            deletedSubjectIds: state.deletedSubjectIds,
            syncDeviceAcks: state.syncDeviceAcks
          };
          state.subjects = mergedData.subjects;
          state.deletedQuizIds = mergedData.deletedQuizIds;
          state.deletedSubjectIds = mergedData.deletedSubjectIds;
          state.syncDeviceAcks = mergedData.deviceAcks;
          applyingRemoteSync = true;
          try {
            await saveState();
          } catch (error) {
            Object.assign(state, previousState);
            throw error;
          } finally {
            applyingRemoteSync = false;
          }
          rerenderCurrentDataView();
        } else {
          state.deletedQuizIds = mergedData.deletedQuizIds;
          state.deletedSubjectIds = mergedData.deletedSubjectIds;
          state.syncDeviceAcks = mergedData.deviceAcks;
          applyingRemoteSync = true;
          try {
            await storageSet({
              [STORAGE_KEYS.DELETED_QUIZ_IDS]: state.deletedQuizIds,
              [STORAGE_KEYS.DELETED_SUBJECT_IDS]: state.deletedSubjectIds,
              [STORAGE_KEYS.SYNC_DEVICE_ACKS]: state.syncDeviceAcks
            });
          } finally {
            applyingRemoteSync = false;
          }
        }
        if (mergedString !== remoteString) await pushCloudData(mergedData, gistId, githubToken);
        lastSyncAt = Date.now();
        setCloudSyncStatus("Synced");
        return true;
      } catch {
        setCloudSyncStatus("Sync Error");
        return false;
      } finally {
        syncPromise = null;
        if (syncAgainRequested) {
          syncAgainRequested = false;
          setTimeout(syncNow, 0);
        }
      }
    })();
    return syncPromise;
  }

  function scheduleAutoPush() {
    if (!state.gistId || !state.githubToken) {
      setCloudSyncStatus("Local Only");
      return;
    }
    if (autoPushTimer) clearTimeout(autoPushTimer);
    autoPushTimer = setTimeout(() => {
      autoPushTimer = null;
      syncNow();
    }, 2500);
  }

  async function saveCloudSyncSettings() {
    state.gistId = els.gistIdInput.value.trim();
    state.githubToken = els.githubTokenInput.value.trim();
    try {
      await storageSet({
        [STORAGE_KEYS.GIST_ID]: state.gistId,
        [STORAGE_KEYS.GITHUB_TOKEN]: state.githubToken
      });
    } catch (error) {
      setCloudSyncStatus("Sync Error");
      showToast(`Unable to save cloud sync settings: ${error.message}`);
      return;
    }
    if (!state.gistId || !state.githubToken) {
      setCloudSyncStatus("Local Only");
      showToast("Cloud sync settings saved locally. Enter both values to sync.");
      return;
    }
    await syncNow();
  }

  function rerenderCurrentDataView() {
    if (!views.home.classList.contains("hidden")) renderHome();
    else if (!views.subject.classList.contains("hidden")) renderSubject();
    else if (!views.player.classList.contains("hidden")) renderPlayer();
  }

  function saveState() {
    return storageSet({
      [STORAGE_KEYS.SUBJECTS]: state.subjects,
      [STORAGE_KEYS.DELETED_QUIZ_IDS]: state.deletedQuizIds,
      [STORAGE_KEYS.DELETED_SUBJECT_IDS]: state.deletedSubjectIds,
      [STORAGE_KEYS.SYNC_DEVICE_ACKS]: state.syncDeviceAcks
    });
  }

  function saveSubjects() {
    return saveState();
  }

  function syncAfterDeletion() {
    if (autoPushTimer) {
      clearTimeout(autoPushTimer);
      autoPushTimer = null;
    }
    syncNow();
  }

  function clearPendingQuiz() {
    return storageRemove(STORAGE_KEYS.PENDING_QUIZ).then(() => {
      state.pendingQuiz = null;
    });
  }

  function saveActiveSession() {
    return storageSet({ [STORAGE_KEYS.ACTIVE_SESSION]: state.session });
  }

  async function clearActiveSession() {
    await sessionSavePromise.catch(() => {});
    await storageRemove(STORAGE_KEYS.ACTIVE_SESSION);
    state.session = null;
  }

  function persistSession() {
    sessionSavePromise = saveActiveSession();
    sessionSavePromise.catch((error) => console.error("Unable to save active quiz session:", error));
    return sessionSavePromise;
  }

  function persistAnswerState() {
    answerSavePromise = storageSet({
      [STORAGE_KEYS.SUBJECTS]: state.subjects,
      [STORAGE_KEYS.DELETED_QUIZ_IDS]: state.deletedQuizIds,
      [STORAGE_KEYS.DELETED_SUBJECT_IDS]: state.deletedSubjectIds,
      [STORAGE_KEYS.ACTIVE_SESSION]: state.session
    });
    sessionSavePromise = answerSavePromise;
    answerSavePromise.catch((error) => console.error("Unable to save answer progress:", error));
    return answerSavePromise;
  }

  function createExplanationElement(text, className = "") {
    if (typeof text !== "string" || !text.trim()) return null;
    const explanation = document.createElement("div");
    explanation.className = `question-explanation${className ? ` ${className}` : ""}`;
    explanation.textContent = text.trim();
    return explanation;
  }

  // View Navigation
  function getVisibleViewName() {
    return Object.entries(views).find(([, element]) => !element.classList.contains("hidden"))?.[0] || "home";
  }

  function isSameRoute(route, viewName, subjectId) {
    return route?.view === viewName && (route.subjectId || null) === (subjectId || null);
  }

  function syncViewHistory(viewName) {
    if (handlingHistoryPop || !window.history?.pushState) return;

    const subjectId = viewName === "home" ? null : state.currentSubjectId;
    const current = window.history.state;
    if (current?.quizForge && isSameRoute(current, viewName, subjectId)) return;

    const next = { quizForge: true, view: viewName, subjectId: subjectId || null };
    if (current?.quizForge && current.modal) {
      window.history.replaceState({ ...current, ...next, modal: current.modal }, "", window.location.href);
      return;
    }

    if (current?.quizForge && viewName === "results" && current.view === "player") {
      next.previous = current.previous || { view: current.view, subjectId: current.subjectId || null };
      window.history.replaceState(next, "", window.location.href);
      return;
    }

    if (current?.quizForge) {
      next.previous = {
        view: current.view || "home",
        subjectId: current.subjectId || null,
        previous: current.previous || null
      };
      window.history.pushState(next, "", window.location.href);
    } else {
      window.history.replaceState(next, "", window.location.href);
    }
  }

  function renderHistoryView(viewName, subjectId) {
    state.currentSubjectId = viewName === "home" ? null : subjectId || null;
    if (viewName === "home") {
      renderHome();
    } else if (viewName === "subject") {
      renderSubject();
    } else if (viewName === "player") {
      renderPlayer();
    } else if (viewName === "results") {
      showView("results");
    } else {
      renderHome();
    }
  }

  function handleHistoryPopState(event) {
    const target = event.state;
    if (!target?.quizForge) {
      document.querySelectorAll(".modal-backdrop").forEach((modal) => modal.classList.add("hidden"));
      return;
    }

    handlingHistoryPop = true;
    try {
      let viewName = ["home", "subject", "player", "results"].includes(target.view) ? target.view : "home";
      let subjectId = viewName === "home" ? null : target.subjectId || null;
      const currentView = getVisibleViewName();
      let routeAdjusted = viewName !== target.view;

      document.querySelectorAll(".modal-backdrop").forEach((modal) => {
        modal.classList.toggle("hidden", modal.id !== target.modal);
      });

      if (viewName === "subject" && !state.subjects.some((subject) => subject.id === subjectId)) {
        viewName = "home";
        subjectId = null;
        routeAdjusted = true;
      } else if (viewName === "player" && (!state.session || state.session.subjectId !== subjectId)) {
        viewName = state.subjects.some((subject) => subject.id === subjectId) ? "subject" : "home";
        subjectId = viewName === "home" ? null : subjectId;
        routeAdjusted = true;
      }

      if (routeAdjusted) {
        window.history.replaceState({ ...target, view: viewName, subjectId }, "", window.location.href);
      }

      const routeChanged = currentView !== viewName ||
        (viewName !== "home" && state.currentSubjectId !== subjectId);
      if (routeChanged) renderHistoryView(viewName, subjectId);
      else showView(viewName);
    } finally {
      handlingHistoryPop = false;
    }
  }

  function initializeNavigationHistory() {
    const existing = window.history.state;
    const initial = {
      ...(existing && typeof existing === "object" ? existing : {}),
      quizForge: true,
      view: "home",
      subjectId: null
    };
    delete initial.modal;
    delete initial.previous;
    window.history.replaceState(initial, "", window.location.href);
    window.addEventListener("popstate", handleHistoryPopState);
  }

  function navigateBackTo(viewName, subjectId = null) {
    const routeSubjectId = viewName === "home" ? null : subjectId || null;
    const current = window.history.state;
    if (current?.quizForge && !current.modal) {
      let previous = current.previous;
      let backSteps = 1;
      while (previous) {
        if (isSameRoute(previous, viewName, routeSubjectId)) {
          window.history.go(-backSteps);
          return;
        }
        previous = previous.previous;
        backSteps++;
      }
    }

    if (current?.quizForge) {
      const replacement = { ...current, view: viewName, subjectId: routeSubjectId };
      delete replacement.modal;
      window.history.replaceState(replacement, "", window.location.href);
    }
    renderHistoryView(viewName, routeSubjectId);
  }

  function showView(viewName) {
    syncViewHistory(viewName);
    Object.entries(views).forEach(([key, el]) => {
      el.classList.toggle("hidden", key !== viewName);
    });
    if (window.matchMedia("(max-width: 768px)").matches) window.scrollTo(0, 0);

    const subject = getCurrentSubject();
    if (viewName === "home" || !subject) {
      els.breadcrumbSep.classList.add("hidden");
      els.breadcrumbSubject.classList.add("hidden");
    } else {
      els.breadcrumbSep.classList.remove("hidden");
      els.breadcrumbSubject.classList.remove("hidden");
      els.breadcrumbSubject.textContent = subject.name;
    }
  }

  function getCurrentSubject() {
    return state.subjects.find((s) => s.id === state.currentSubjectId) || null;
  }

  // Two-Tap Delete Helper (no alert/confirm)
  function setupTwoTapDelete(button, defaultLabel, confirmLabel, onConfirm) {
    let armed = false;
    let timer = null;
    button.textContent = defaultLabel;

    button.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!armed) {
        armed = true;
        button.textContent = confirmLabel;
        button.classList.remove("btn-danger-outline");
        button.classList.add("btn-danger-confirm");
        timer = setTimeout(() => {
          armed = false;
          button.textContent = defaultLabel;
          button.classList.remove("btn-danger-confirm");
          button.classList.add("btn-danger-outline");
        }, 3500);
      } else {
        clearTimeout(timer);
        onConfirm();
      }
    });
  }

  // Render Home Dashboard
  function renderHome() {
    state.currentSubjectId = null;
    showView("home");

    const hasActiveSession = Boolean(state.session && Array.isArray(state.session.questions));
    els.activeSessionCard.classList.toggle("hidden", !hasActiveSession);
    if (hasActiveSession) {
      const current = Math.min(state.session.currentIndex + 1, state.session.questions.length);
      els.activeSessionSummary.textContent = `${state.session.title} • Question ${current} of ${state.session.questions.length}`;
    }

    els.subjectsGrid.innerHTML = "";
    if (state.subjects.length === 0) {
      els.homeEmptyState.classList.remove("hidden");
      return;
    }
    els.homeEmptyState.classList.add("hidden");

    for (const subj of state.subjects) {
      const quizCount = (subj.quizzes || []).length;
      const wrongCount = (subj.wrongBank || []).length;
      const dueCount = getDueCount(subj);

      const card = document.createElement("div");
      card.className = "glass-card subject-card";
      card.dataset.subjectId = subj.id;

      const top = document.createElement("div");
      const title = document.createElement("h3");
      title.className = "subject-card-title";
      title.textContent = subj.name;

      const stats = document.createElement("div");
      stats.className = "subject-card-stats";

      const quizPill = document.createElement("span");
      quizPill.className = "stat-pill";
      quizPill.textContent = `${quizCount} ${quizCount === 1 ? "quiz" : "quizzes"}`;

      const wrongPill = document.createElement("span");
      wrongPill.className = "stat-pill" + (wrongCount > 0 ? " has-wrong" : "");
      wrongPill.textContent = `${wrongCount} wrong bank`;

      const duePill = document.createElement("span");
      duePill.className = "stat-pill due-stat-pill";
      duePill.textContent = `${dueCount} due`;
      duePill.classList.toggle("has-due", dueCount > 0);

      stats.append(quizPill, wrongPill, duePill);
      top.append(title, stats);

      const footer = document.createElement("div");
      footer.className = "subject-card-footer";

      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "btn btn-ghost btn-sm";
      openBtn.textContent = "Open →";
      openBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        openSubject(subj.id);
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-danger-outline btn-sm";
      setupTwoTapDelete(delBtn, "Delete", "Tap again to delete", async () => {
        const removedWrongBank = (subj.wrongBank || []).length > 0;
        const deletedAt = Date.now();
        const previousState = {
          subjects: state.subjects,
          deletedQuizIds: state.deletedQuizIds,
          deletedSubjectIds: state.deletedSubjectIds
        };
        state.deletedSubjectIds = { ...state.deletedSubjectIds, [subj.id]: deletedAt };
        for (const quiz of subj.quizzes || []) {
          state.deletedQuizIds = {
            ...state.deletedQuizIds,
            [getQuizStorageId(quiz)]: deletedAt
          };
        }
        state.subjects = state.subjects.filter((s) => s.id !== subj.id);
        try {
          await saveState();
        } catch (error) {
          Object.assign(state, previousState);
          renderHome();
          showToast(`Unable to delete subject: ${error.message}`);
          return;
        }
        if (removedWrongBank) triggerAutoBackup();
        renderHome();
        showToast(`Deleted "${subj.name}".`);
        syncAfterDeletion();
      });

      footer.append(openBtn, delBtn);
      card.append(top, footer);
      card.addEventListener("click", () => openSubject(subj.id));
      els.subjectsGrid.appendChild(card);
    }
  }

  function refreshDueCounts() {
    els.subjectsGrid.querySelectorAll(".subject-card").forEach((card) => {
      const subject = state.subjects.find((item) => item.id === card.dataset.subjectId);
      const duePill = card.querySelector(".due-stat-pill");
      if (subject && duePill) {
        duePill.textContent = `${getDueCount(subject)} due`;
        duePill.classList.toggle("has-due", getDueCount(subject) > 0);
      }
    });
    const subject = getCurrentSubject();
    if (subject && !views.subject.classList.contains("hidden")) {
      els.wrongBankDueCount.textContent = `${getDueCount(subject)} due for review`;
    }
  }

  // Open & Render Subject View
  function openSubject(subjectId) {
    state.currentSubjectId = subjectId;
    renderSubject();
  }

  function getTopicQuestions(subject, topic) {
    const candidates = [
      ...(subject.quizzes || []).flatMap((quiz) => quiz.questions || []),
      ...(subject.wrongBank || [])
    ];
    const found = new Map();
    for (const item of candidates) {
      if (getQuestionTopic(item.t) !== topic || !Array.isArray(item.o)) continue;
      const id = getWrongBankQuestionId(item);
      if (!found.has(id)) {
        found.set(id, {
          q: item.q,
          o: item.o,
          ...(typeof item.e === "string" ? { e: item.e } : {}),
          t: topic
        });
      }
    }
    return [...found.values()];
  }

  function getTopicHeatmapStyles(accuracyPct) {
    const rawPct = Number(accuracyPct);
    const pct = Math.min(100, Math.max(0, Number.isFinite(rawPct) ? rawPct : 0));
    const anchors = [
      { pct: 0, hue: 356 },
      { pct: 50, hue: 34 },
      { pct: 70, hue: 95 },
      { pct: 100, hue: 148 }
    ];
    let hue = anchors[anchors.length - 1].hue;

    for (let index = 0; index < anchors.length - 1; index++) {
      const start = anchors[index];
      const end = anchors[index + 1];
      if (pct > end.pct) continue;
      const progress = (pct - start.pct) / (end.pct - start.pct);
      const easedProgress = progress * progress * (3 - 2 * progress);
      const startHue = index === 0 && start.hue === 356 ? 356 : start.hue;
      const endHue = index === 0 ? end.hue + 360 : end.hue;
      hue = startHue + (endHue - startHue) * easedProgress;
      if (hue >= 360) hue -= 360;
      break;
    }

    const saturation = 58 + (pct / 100) * 10;
    const hueValue = Number(hue.toFixed(2));
    const saturationValue = Number(saturation.toFixed(2));
    return {
      "--topic-hue": `${hueValue}`,
      "--topic-saturation": `${saturationValue}%`,
      "--topic-bg": `linear-gradient(135deg, hsl(${hueValue}, ${saturationValue}%, 12.5%) 0%, hsl(${hueValue}, ${saturationValue}%, 8.5%) 100%)`,
      "--topic-border": `hsla(${hueValue}, ${saturationValue}%, 36%, 0.42)`,
      "--topic-accent": `hsl(${hueValue}, ${saturationValue}%, 42%)`,
      "--topic-text": `hsl(${hueValue}, 68%, 68%)`
    };
  }

  function renderTopicAccuracy(subject) {
    const lectureGroups = getLectureGroups(subject.quizzes || []);
    const topics = Object.entries(subject.topicStats || {})
      .map(([topic, stats]) => ({
        topic,
        seen: Number(stats?.seen) || 0,
        correct: Number(stats?.correct) || 0
      }))
      .filter((item) => item.seen >= 3)
      .map((item) => ({ ...item, accuracy: item.correct / item.seen }))
      .sort((a, b) => a.accuracy - b.accuracy || a.topic.localeCompare(b.topic));

    els.topicAccuracyList.innerHTML = "";
    els.topicAccuracySection.classList.toggle("hidden", topics.length === 0);
    for (const item of topics) {
      const row = document.createElement("div");
      row.className = "topic-accuracy-row topic-card";
      Object.entries(getTopicHeatmapStyles(item.accuracy * 100)).forEach(([property, value]) => {
        row.style.setProperty(property, value);
      });
      const info = document.createElement("div");
      const name = document.createElement("h4");
      name.className = "topic-accuracy-name";
      name.textContent = item.topic;
      const meta = document.createElement("div");
      meta.className = "topic-accuracy-meta";
      const accuracy = document.createElement("span");
      accuracy.className = "topic-accuracy-value";
      accuracy.textContent = `${Math.round(item.accuracy * 100)}% accuracy`;
      const answered = document.createElement("span");
      answered.className = "topic-accuracy-answered";
      answered.textContent = `${item.seen} answered`;
      meta.append(accuracy, document.createTextNode(" • "), answered);
      info.append(name, meta);

      const questions = getTopicQuestions(subject, item.topic);
      const lectureMatches = lectureGroups.filter((group) => questions.length > 0 && questions.every((question) =>
        group.quizzes.some((quiz) => (quiz.questions || []).some((candidate) =>
          normalizeQuestionText(candidate?.q) === normalizeQuestionText(question.q)
        ))
      ));
      const lectureContext = lectureMatches.length === 1 ? lectureMatches[0] : null;
      const drillBtn = document.createElement("button");
      drillBtn.type = "button";
      drillBtn.className = "btn btn-ghost btn-sm";
      drillBtn.textContent = "Drill";
      drillBtn.disabled = questions.length === 0;
      drillBtn.addEventListener("click", () => {
        if (!questions.length) return;
        startQuizSession({
          subjectId: subject.id,
          title: `${item.topic} — Topic Drill`,
          rawQuestions: questions,
          mode: "practice",
          ...(lectureContext ? {
            lectureKey: lectureContext.key,
            lectureTitle: lectureContext.title
          } : {})
        });
      });
      row.append(info, drillBtn);
      els.topicAccuracyList.appendChild(row);
    }
  }

  function renderSubject() {
    const subj = getCurrentSubject();
    if (!subj) {
      renderHome();
      return;
    }
    showView("subject");

    const quizzes = subj.quizzes || [];
    subj.wrongBank = (subj.wrongBank || []).map(normalizeWrongBankItem);
    subj.topicStats = subj.topicStats || {};
    const wrongBank = subj.wrongBank;

    els.subjectViewTitle.textContent = subj.name;
    els.subjectViewMeta.textContent = `${quizzes.length} saved ${quizzes.length === 1 ? "quiz" : "quizzes"}`;

    els.wrongBankCountTitle.textContent = `${wrongBank.length} ${wrongBank.length === 1 ? "Question" : "Questions"} to Review`;
    els.wrongBankDueCount.textContent = `${getDueCount(subj)} due for review`;
    els.retryBankBtn.disabled = wrongBank.length === 0;
    els.copyBoosterPromptBtn.classList.toggle("hidden", wrongBank.length === 0);

    renderTopicAccuracy(subj);

    els.quizzesList.innerHTML = "";
    if (quizzes.length === 0) {
      els.subjectEmptyState.classList.remove("hidden");
      return;
    }
    els.subjectEmptyState.classList.add("hidden");

    const renderQuizRow = (quiz, { number = null, lectureTitle = null, lectureKey = null, missedCount = 0 } = {}) => {
      const row = document.createElement("div");
      row.className = `glass-card quiz-row${number === null ? "" : " quiz-sub-row"}`;

      const info = document.createElement("div");
      const qTitle = document.createElement("h4");
      qTitle.className = "quiz-row-title";
      qTitle.textContent = number === null ? quiz.title : `Quiz ${number}`;

      const qMeta = document.createElement("div");
      qMeta.className = "quiz-row-meta";
      const timestamp = getQuizTimestamp(quiz);
      const dateStr = new Date(timestamp ?? Date.now()).toLocaleDateString();
      qMeta.textContent = `${quiz.questions.length} questions • Added ${dateStr}`;
      if (number === null && missedCount > 0) {
        qMeta.append(document.createTextNode(" · "));
        const missedMeta = document.createElement("span");
        missedMeta.className = "quiz-missed-inline";
        missedMeta.textContent = `${missedCount} missed`;
        qMeta.appendChild(missedMeta);
      }

      if (number !== null) {
        const numberBadge = document.createElement("span");
        numberBadge.className = "quiz-number-badge";
        numberBadge.textContent = String(number);
        numberBadge.setAttribute("aria-label", `Quiz ${number}`);
        info.append(numberBadge);
      }
      const quizInfo = document.createElement("div");
      quizInfo.className = "quiz-row-info";
      quizInfo.append(qTitle, qMeta);
      info.className = "quiz-row-details";
      info.append(quizInfo);

      const actions = document.createElement("div");
      actions.className = "quiz-row-actions";

      const startBtn = document.createElement("button");
      startBtn.type = "button";
      startBtn.className = "btn btn-primary btn-sm";
      startBtn.textContent = "Start";
      startBtn.addEventListener("click", () => {
        startQuizSession({
          subjectId: subj.id,
          title: number === null ? quiz.title : `${lectureTitle} — Quiz ${number}`,
          rawQuestions: quiz.questions,
          mode: "practice",
          trackWrongAnswers: true,
          quizId: getQuizStorageId(quiz),
          lectureKey,
          lectureTitle
        });
      });

      let missedBtn = null;
      if (number === null && missedCount > 0) {
        missedBtn = document.createElement("button");
        missedBtn.type = "button";
        missedBtn.className = "btn btn-ghost btn-sm quiz-missed-btn";
        missedBtn.textContent = `Missed (${missedCount})`;
        missedBtn.addEventListener("click", () => startLectureMissedDrill(subj.id, lectureKey, lectureTitle));
      }

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-danger-outline btn-sm";
      setupTwoTapDelete(delBtn, "Delete", "Confirm?", async () => {
        const quizId = getQuizStorageId(quiz);
        const deletedAt = Date.now();
        const previousState = {
          subjects: state.subjects,
          deletedQuizIds: state.deletedQuizIds,
          deletedSubjectIds: state.deletedSubjectIds
        };
        state.deletedQuizIds = { ...state.deletedQuizIds, [quizId]: deletedAt };
        state.subjects = state.subjects.map((subject) => subject.id === subj.id
          ? {
            ...subject,
            quizzes: subject.quizzes.filter((item) => getQuizStorageId(item) !== quizId),
            updatedAt: deletedAt
          }
          : subject);
        try {
          await saveState();
        } catch (error) {
          Object.assign(state, previousState);
          renderSubject();
          showToast(`Unable to delete quiz: ${error.message}`);
          return;
        }
        renderSubject();
        showToast(`Deleted "${quiz.title}".`);
        syncAfterDeletion();
      });

      actions.append(startBtn);
      if (missedBtn) actions.appendChild(missedBtn);
      actions.appendChild(delBtn);
      row.append(info, actions);
      return row;
    };

    const renderLectureMissedActions = (lectureKey, lectureTitle) => {
      const missedCount = getLectureMissedCount(subj, lectureKey);
      if (!missedCount) return null;

      const actionBar = document.createElement("div");
      actionBar.className = "lecture-missed-actions";
      const label = document.createElement("div");
      label.className = "lecture-missed-label";
      label.textContent = `${lectureTitle} Missed Questions (${missedCount})`;

      const buttons = document.createElement("div");
      buttons.className = "lecture-missed-buttons";
      const practiceBtn = document.createElement("button");
      practiceBtn.type = "button";
      practiceBtn.className = "btn btn-primary btn-sm";
      practiceBtn.textContent = `Practice Missed (${missedCount})`;
      practiceBtn.addEventListener("click", () => startLectureMissedDrill(subj.id, lectureKey, lectureTitle));

      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "btn btn-ghost btn-sm lecture-missed-clear";
      clearBtn.textContent = "Clear";
      clearBtn.addEventListener("click", async () => {
        const previousMissed = subj.lectureMissed[lectureKey];
        subj.lectureMissed[lectureKey] = [];
        touchSubject(subj);
        try {
          await saveSubjects();
          renderSubject();
          showToast(`Cleared missed questions for ${lectureTitle}.`);
        } catch (error) {
          subj.lectureMissed[lectureKey] = previousMissed;
          showToast(`Unable to clear lecture missed questions: ${error.message}`);
        }
      });

      buttons.append(practiceBtn, clearBtn);
      actionBar.append(label, buttons);
      return actionBar;
    };

    for (const group of getLectureGroups(quizzes)) {
      if (group.quizzes.length === 1) {
        const missedCount = getLectureMissedCount(subj, group.key);
        els.quizzesList.appendChild(renderQuizRow(group.quizzes[0], {
          lectureTitle: group.title,
          lectureKey: group.key,
          missedCount
        }));
        continue;
      }

      const lectureKey = `${subj.id}:${group.key}`;
      const expanded = expandedLectureKeys.has(lectureKey);
      const groupCard = document.createElement("section");
      groupCard.className = "lecture-group";

      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "glass-card lecture-group-toggle";
      toggle.setAttribute("aria-expanded", String(expanded));
      toggle.setAttribute("aria-controls", `lecture-items-${generateId("group")}`);

      const heading = document.createElement("span");
      heading.className = "lecture-group-heading";
      const title = document.createElement("span");
      title.className = "lecture-group-title";
      title.textContent = group.title;
      const questionCount = group.quizzes.reduce((total, quiz) => total + quiz.questions.length, 0);
      const summary = document.createElement("span");
      summary.className = "lecture-group-meta";
      const missedCount = getLectureMissedCount(subj, group.key);
      summary.append(document.createTextNode(`${group.quizzes.length} quizzes · ${questionCount} questions`));
      if (missedCount > 0) {
        const missedBadge = document.createElement("span");
        missedBadge.className = "lecture-group-missed-badge";
        missedBadge.textContent = `${missedCount} missed`;
        summary.append(document.createTextNode(" · "), missedBadge);
      }
      heading.append(title, summary);

      const chevron = document.createElement("span");
      chevron.className = "lecture-group-chevron";
      chevron.setAttribute("aria-hidden", "true");
      toggle.append(heading, chevron);

      const content = document.createElement("div");
      content.className = `lecture-group-content${expanded ? " is-expanded" : ""}`;
      content.id = toggle.getAttribute("aria-controls");
      content.setAttribute("aria-hidden", String(!expanded));
      content.inert = !expanded;
      const items = document.createElement("div");
      items.className = "lecture-group-items";
      const missedActions = renderLectureMissedActions(group.key, group.title);
      if (missedActions) items.appendChild(missedActions);
      group.quizzes.forEach((quiz, index) => {
        items.appendChild(renderQuizRow(quiz, {
          number: index + 1,
          lectureTitle: group.title,
          lectureKey: group.key
        }));
      });
      content.appendChild(items);

      toggle.addEventListener("click", () => {
        const isExpanded = expandedLectureKeys.has(lectureKey);
        if (isExpanded) expandedLectureKeys.delete(lectureKey);
        else expandedLectureKeys.add(lectureKey);
        const nextExpanded = !isExpanded;
        toggle.setAttribute("aria-expanded", String(nextExpanded));
        content.classList.toggle("is-expanded", nextExpanded);
        content.setAttribute("aria-hidden", String(!nextExpanded));
        content.inert = !nextExpanded;
      });

      groupCard.append(toggle, content);
      els.quizzesList.appendChild(groupCard);
    }
  }

  // Quiz Player
  function startLectureMissedDrill(subjectId, lectureKey, lectureTitle) {
    const subject = state.subjects.find((item) => item.id === subjectId);
    const key = normalizeLectureTitle(lectureKey);
    const questions = subject?.lectureMissed?.[key] || [];
    if (!questions.length) {
      showToast(`No missed questions remain for ${lectureTitle}.`);
      return;
    }
    startQuizSession({
      subjectId,
      title: `${lectureTitle} — Missed Questions`,
      rawQuestions: questions,
      mode: "lecture-missed",
      lectureKey: key,
      lectureTitle
    });
  }

  function isMockFinal(questions) {
    const items = Array.isArray(questions) ? questions : [];
    const essays = items.filter((item) => getQuestionKind(item) === "essay");
    const mcq = items.filter((item) => getQuestionKind(item) === "mcq");
    const tf = items.filter((item) => getQuestionKind(item) === "tf");
    return essays.length >= 3 && mcq.length >= 40 && tf.length >= 20;
  }

  function getQuestionKind(item) {
    if (item?.type === "essay") return "essay";
    const options = Array.isArray(item?.o) ? item.o.map((value) => String(value).toLowerCase()) : [];
    return item?.type === "tf" || (options.length === 2 && options.includes("true") && options.includes("false"))
      ? "tf"
      : "mcq";
  }

  function getQuestionBadgeLabel(question) {
    const kind = getQuestionKind(question);
    const typeLabels = { mcq: "MCQ", tf: "True / False", essay: "Comparison" };
    const duplicatePartLabels = {
      mcq: new Set(["mcq", "multiplechoice"]),
      tf: new Set(["tf", "truefalse"]),
      essay: new Set(["essay", "comparison", "comparisons"])
    };
    const part = typeof question.part === "string" ? question.part.trim() : "";
    const normalizedPart = part.toLowerCase().replace(/[^a-z]/g, "");
    return part && !duplicatePartLabels[kind].has(normalizedPart) ? part : typeLabels[kind];
  }

  function startQuizSession({
    subjectId,
    title,
    rawQuestions,
    mode = "practice",
    trackWrongAnswers = false,
    quizId = null,
    lectureKey = null,
    lectureTitle = null
  }) {
    const preparedQuestions = mode === "retry"
      ? rawQuestions.map(normalizeWrongBankItem).filter((item) => item.o.length >= 2)
      : rawQuestions.map((item) => {
        const repaired = repairTrueFalseItem(item);
        return { ...repaired, t: getQuestionTopic(repaired.t) };
      });
    if (preparedQuestions.length === 0) {
      showToast("No valid questions are available to start this quiz.");
      return;
    }
    const subject = state.subjects.find((item) => item.id === subjectId);
    const savedQuiz = quizId
      ? subject?.quizzes?.find((item) => getQuizStorageId(item) === quizId)
      : null;
    const savedEssayAnswers = savedQuiz?.essayAnswers || {};
    const orderedQuestions = preparedQuestions
      .map((item, sourceIndex) => ({ item, sourceIndex }))
      .sort((a, b) => {
        const order = { mcq: 0, tf: 1, essay: 2 };
        return order[getQuestionKind(a.item)] - order[getQuestionKind(b.item)];
      })
      .map(({ item, sourceIndex }) => {
        if (getQuestionKind(item) === "essay") {
          const questionKey = `essay-${sourceIndex}`;
          const savedDraft = savedEssayAnswers[questionKey];
          return {
            type: "essay",
            q: item.q,
            questionKey,
            items: Array.isArray(item.items) ? item.items : ["Item A", "Item B"],
            criteria: Array.isArray(item.criteria) ? item.criteria : [],
            rows: Array.isArray(item.rows) ? item.rows : [],
            ...(typeof item.e === "string" ? { e: item.e } : {}),
            ...(typeof item.part === "string" ? { part: item.part } : {}),
            ...(typeof item.t === "string" ? { t: item.t } : {}),
            answerText: typeof savedDraft === "string" ? savedDraft : savedDraft?.answerText || "",
            tickedRows: Array.isArray(savedDraft?.tickedRows) ? [...savedDraft.tickedRows] : [],
            modelShown: false,
            selectedAnswer: null,
            isCorrect: null,
            originalO: []
          };
        }
        const correctAnswer = item.o[0];
        const isTf = getQuestionKind(item) === "tf";
        const displayOptions = isTf ? ["True", "False"] : shuffleArray(item.o);
        return {
          type: isTf ? "tf" : "mcq",
          q: item.q,
          ...(typeof item.e === "string" ? { e: item.e } : {}),
          ...(typeof item.part === "string" ? { part: item.part } : {}),
          ...(typeof item.marks === "number" ? { marks: item.marks } : {}),
          t: getQuestionTopic(item.t),
          originalO: item.o,
          streak: item.streak || 0,
          dueAt: item.dueAt || 0,
          correctAnswer,
          options: displayOptions,
          selectedAnswer: null,
          isCorrect: null
        };
      });

    answerSavePromise = Promise.resolve();
    state.currentSubjectId = subjectId;
    state.session = {
      subjectId,
      title,
      mode,
      ...(trackWrongAnswers ? { trackWrongAnswers: true } : {}),
      ...(quizId ? { quizId } : {}),
      ...(lectureKey ? { lectureKey: normalizeLectureTitle(lectureKey) } : {}),
      ...(lectureTitle ? { lectureTitle } : {}),
      questions: orderedQuestions,
      currentIndex: 0
    };

    persistSession();
    showView("player");
    renderPlayer();
  }

  function isQuestionAnswered(question) {
    if (question.type === "essay") {
      return Boolean(String(question.answerText || "").trim()) || (question.tickedRows || []).some(Boolean);
    }
    return question.selectedAnswer !== null && question.selectedAnswer !== undefined;
  }

  function isQuestionCorrect(question) {
    if (question.type === "essay") {
      const rowCount = (question.rows || []).length;
      return rowCount > 0 && (question.tickedRows || []).filter(Boolean).length === rowCount;
    }
    return Boolean(question.isCorrect);
  }

  function renderExplanationPanel(question) {
    const isEssay = question.type === "essay";
    const answered = question.selectedAnswer !== null && question.selectedAnswer !== undefined;
    const status = isEssay ? "Comparison" : question.isCorrect ? "Correct" : "Wrong";
    els.explanationPanel.classList.toggle("is-placeholder", !isEssay && !answered);
    els.explanationBody.replaceChildren();
    els.explanationBody.classList.remove("is-muted");
    els.explanationStatus.className = "explanation-status";
    const showStatus = isEssay || answered;
    els.explanationStatus.classList.toggle("hidden", !showStatus);
    if (showStatus) {
      els.explanationStatus.textContent = status;
      els.explanationStatus.classList.add(isEssay ? "is-comparison" : question.isCorrect ? "is-correct" : "is-wrong");
    } else {
      els.explanationStatus.textContent = "";
    }

    const explanation = typeof question.e === "string" ? question.e.trim() : "";
    if (isEssay && !question.modelShown) {
      els.explanationBody.textContent = "Write your comparison, then reveal the model table to grade yourself.";
      els.explanationBody.classList.add("is-muted");
    } else if (!isEssay && !answered) {
      els.explanationBody.textContent = "Select an answer to see the explanation.";
      els.explanationBody.classList.add("is-muted");
    } else if (explanation) {
      const match = explanation.match(/^\[(PAST|NEW)\]\s*(.*)$/);
      if (match) {
        const badge = document.createElement("span");
        badge.className = `explanation-badge ${match[1].toLowerCase()}`;
        badge.textContent = `[${match[1]}]`;
        els.explanationBody.append(badge, document.createTextNode(match[2]));
      } else {
        els.explanationBody.textContent = explanation;
      }
    } else if (!isEssay && answered) {
      els.explanationBody.textContent = "No explanation is available for this question.";
      els.explanationBody.classList.add("is-muted");
    } else {
      els.explanationBody.textContent = "No explanation is available for this comparison.";
      els.explanationBody.classList.add("is-muted");
    }

    const rawTopic = typeof question.t === "string" ? question.t.trim() : "";
    const topicAlreadyInExplanation = Boolean(explanation && rawTopic &&
      explanation.toLowerCase().includes(rawTopic.toLowerCase()));
    const canRevealDetails = isEssay ? Boolean(question.modelShown) : answered;
    const topic = canRevealDetails && rawTopic && rawTopic !== "Untagged" && !topicAlreadyInExplanation
      ? rawTopic
      : "";
    els.explanationTopic.classList.toggle("hidden", !topic);
    els.explanationTopic.textContent = topic ? `Topic: ${topic}` : "";
  }

  function syncSavedEssayDraft(session, question) {
    if (!session.quizId || !question.questionKey) return false;
    const subject = state.subjects.find((item) => item.id === session.subjectId);
    const quiz = subject?.quizzes?.find((item) => getQuizStorageId(item) === session.quizId);
    if (!quiz) return false;
    if (!quiz.essayAnswers || typeof quiz.essayAnswers !== "object" || Array.isArray(quiz.essayAnswers)) {
      quiz.essayAnswers = {};
    }
    quiz.essayAnswers[question.questionKey] = {
      answerText: question.answerText || "",
      tickedRows: Array.isArray(question.tickedRows) ? [...question.tickedRows] : []
    };
    quiz.updatedAt = touchSubject(subject);
    return true;
  }

  function persistEssayDraft(session, question, immediate = false) {
    const savedToQuiz = syncSavedEssayDraft(session, question);
    const save = () => savedToQuiz ? persistAnswerState() : persistSession();
    if (essaySaveTimer) clearTimeout(essaySaveTimer);
    if (immediate) {
      essaySaveTimer = null;
      return save();
    }
    essaySaveTimer = setTimeout(() => {
      essaySaveTimer = null;
      save();
    }, 300);
    return Promise.resolve();
  }

  function renderPlayer() {
    const session = state.session;
    if (!session) return;

    const total = session.questions.length;
    const idx = session.currentIndex;
    const current = session.questions[idx];

    els.playerQuizTitle.textContent = session.title;
    els.playerModePill.classList.toggle("hidden", session.mode !== "retry");
    els.playerProgressText.textContent = `${idx + 1} / ${total}`;

    // Progress reflects the current position; answer totals remain available at a glance.
    let correctCount = 0;
    let wrongCount = 0;
    for (const q of session.questions) {
      if (isQuestionAnswered(q)) {
        if (isQuestionCorrect(q)) correctCount++;
        else wrongCount++;
      }
    }
    const remainingCount = total - correctCount - wrongCount;

    els.statCorrect.textContent = String(correctCount);
    els.statWrong.textContent = String(wrongCount);
    els.statRemaining.textContent = String(remainingCount);

    const progressPercent = ((idx + 1) / total) * 100;
    els.progressFill.style.width = `${progressPercent}%`;
    els.progressBar.setAttribute("aria-valuenow", String(Math.round(progressPercent)));
    els.questionMap.replaceChildren(...session.questions.map((item, i) => {
      const pill = document.createElement("button");
      pill.type = "button";
      pill.textContent = String(i + 1);
      const itemAnswered = isQuestionAnswered(item);
      const itemCorrect = isQuestionCorrect(item);
      pill.setAttribute("aria-label", `Question ${i + 1}${!itemAnswered ? ", unanswered" : itemCorrect ? ", answered correctly" : ", answered incorrectly"}${i === idx ? ", current question" : ""}`);
      if (i === idx) {
        pill.classList.add("is-current");
        pill.setAttribute("aria-current", "step");
      }
      if (itemAnswered) pill.classList.add(itemCorrect ? "is-correct" : "is-wrong");
      pill.addEventListener("click", () => jumpToQuestion(i));
      return pill;
    }));
    const activePill = els.questionMap.querySelector(".is-current");
    activePill?.scrollIntoView({ behavior: "smooth", block: "nearest" });

    // Question card
    const answered = current.selectedAnswer !== null;
    els.questionTypeBadge.textContent = getQuestionBadgeLabel(current);
    const questionMeta = els.questionCard.querySelector(".question-meta");
    let masteryIndicator = questionMeta.querySelector(".lecture-mastery-pill");
    if (session.mode === "lecture-missed") {
      if (!masteryIndicator) {
        masteryIndicator = document.createElement("span");
        masteryIndicator.className = "lecture-mastery-pill";
        masteryIndicator.setAttribute("aria-live", "polite");
        questionMeta.appendChild(masteryIndicator);
      }
      const masteryStreak = Math.min(3, Math.max(0, Number(current.lectureMasteryStreak ?? current.streak) || 0));
      masteryIndicator.classList.toggle("is-graduated", Boolean(current.lectureGraduated));
      masteryIndicator.textContent = current.lectureGraduated
        ? "Graduated from Wrong-Answer Bank"
        : `Mastery: ${masteryStreak}/3`;
    } else {
      masteryIndicator?.remove();
    }
    els.questionText.textContent = current.type === "tf" ? stripTfPrefix(current.q) : current.q;
    renderExplanationPanel(current);

    els.optionsContainer.innerHTML = "";
    const letters = ["A", "B", "C", "D", "E", "F"];

    if (current.type === "essay") {
      els.optionsContainer.className = "comparison-wrap";
      const textarea = document.createElement("textarea");
      textarea.className = "comparison-textarea";
      textarea.placeholder = "Write your comparison points here...";
      textarea.value = current.answerText || "";
      textarea.addEventListener("input", () => {
        current.answerText = textarea.value;
        persistEssayDraft(session, current);
      });
      textarea.addEventListener("blur", () => persistEssayDraft(session, current, true));
      els.optionsContainer.appendChild(textarea);

      const tickCount = () => (current.tickedRows || []).filter((v) => v === true).length;
      const renderTable = () => {
        els.optionsContainer.querySelector(".comparison-table-scroll")?.remove();
        const scroll = document.createElement("div");
        scroll.className = "comparison-table-scroll";
        const table = document.createElement("table");
        table.className = "comparison-table";
        table.innerHTML = `<thead><tr><th>Criterion</th><th>${(current.items[0] || "Item A")}</th><th>${(current.items[1] || "Item B")}</th><th>I got it</th></tr></thead>`;
        const tbody = document.createElement("tbody");
        (current.rows || []).forEach((row, index) => {
          const tr = document.createElement("tr");
          tr.innerHTML = `<td></td><td></td><td></td><td><button type="button" class="comparison-got-btn"></button></td>`;
          tr.children[0].textContent = row.criterion || "";
          tr.children[1].textContent = row.a || "";
          tr.children[2].textContent = row.b || "";
          const btn = tr.querySelector("button");
          const ticked = Boolean((current.tickedRows || [])[index]);
          btn.classList.toggle("is-ticked", ticked);
          btn.textContent = ticked ? "Ticked" : "I got it";
          btn.setAttribute("aria-pressed", String(ticked));
          btn.addEventListener("click", () => {
            current.tickedRows = Array.isArray(current.tickedRows) ? current.tickedRows : [];
            current.tickedRows[index] = !Boolean(current.tickedRows[index]);
            persistEssayDraft(session, current, true);
            renderTable();
          });
          tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        scroll.appendChild(table);
        els.optionsContainer.appendChild(scroll);
        let live = els.optionsContainer.querySelector(".comparison-live-score");
        if (!live) { live = document.createElement("div"); live.className = "comparison-live-score muted-text"; els.optionsContainer.appendChild(live); }
        live.textContent = `${tickCount()} / ${(current.rows || []).length} rows ticked`;
      };

      if (session.mode === "practice" || session.mode === "normal") {
        const modelBtn = document.createElement("button");
        modelBtn.type = "button";
        modelBtn.className = "btn btn-ghost";
        modelBtn.textContent = current.modelShown ? "Hide Model Answer" : "Show Model Answer";
        modelBtn.addEventListener("click", () => { current.modelShown = !current.modelShown; persistSession(); renderPlayer(); });
        els.optionsContainer.appendChild(modelBtn);
        if (current.modelShown) renderTable();
      }
      els.prevQuestionBtn.disabled = idx === 0;
      els.nextQuestionBtn.textContent = idx === total - 1 ? "Finish Quiz" : "Next →";
      return;
    }

    els.optionsContainer.className = "options-container";
    current.options.forEach((optText, optIdx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "option-btn";
      btn.disabled = answered;

      if (answered) {
        if (optText === current.correctAnswer) {
          btn.classList.add("is-correct");
        } else if (optText === current.selectedAnswer && !current.isCorrect) {
          btn.classList.add("is-wrong");
        }
      }

      const keySpan = document.createElement("span");
      keySpan.className = "option-key";
      keySpan.textContent = letters[optIdx] || String(optIdx + 1);

      const textSpan = document.createElement("span");
      textSpan.textContent = optText;

      btn.append(keySpan, textSpan);

      if (!answered) {
        btn.addEventListener("click", () => {
          current.selectedAnswer = optText;
          current.isCorrect = optText === current.correctAnswer;
          recordQuestionAnswer(session, current);
          persistAnswerState();
          renderPlayer();
        });
      }

      els.optionsContainer.appendChild(btn);
    });

    els.prevQuestionBtn.disabled = idx === 0;
    els.nextQuestionBtn.textContent = idx === total - 1 ? "Finish Quiz" : "Next →";
  }

  function jumpToQuestion(index) {
    if (!state.session || !Number.isInteger(index)) return;
    const targetIndex = Math.max(0, Math.min(index, state.session.questions.length - 1));
    if (targetIndex === state.session.currentIndex) return;
    state.session.currentIndex = targetIndex;
    persistSession();
    renderPlayer();
  }

  function recordQuestionAnswer(session, question) {
    const subject = state.subjects.find((item) => item.id === session.subjectId);
    if (!subject) return;

    question.t = getQuestionTopic(question.t);
    if (!subject.topicStats || typeof subject.topicStats !== "object") subject.topicStats = {};
    const storedStats = subject.topicStats[question.t];
    const stats = storedStats && typeof storedStats === "object" ? storedStats : { seen: 0, correct: 0 };
    stats.seen = (Number(stats.seen) || 0) + 1;
    stats.correct = (Number(stats.correct) || 0) + (question.isCorrect ? 1 : 0);
    subject.topicStats[question.t] = stats;

    const now = Date.now();
    touchSubject(subject, now);
    if (session.mode === "lecture-missed") {
      if (recordLectureMissedAnswer(subject, session, question, now)) triggerAutoBackup();
      return;
    }

    if (!question.isCorrect && session.lectureKey &&
      (session.mode === "normal" || session.mode === "practice")) {
      addLectureMissedQuestion(subject, session.lectureKey, question);
    }

    const questionId = getWrongBankQuestionId({ q: question.q, o: question.originalO });
    let wrongBankUpdated = false;
    if ((session.mode === "normal" || session.trackWrongAnswers) && !question.isCorrect) {
      if (!Array.isArray(subject.wrongBank)) subject.wrongBank = [];
      const index = subject.wrongBank.findIndex((item) => getWrongBankQuestionId(item) === questionId);
      const existing = index === -1 ? {} : normalizeWrongBankItem(subject.wrongBank[index]);
      const repairedWrong = repairTrueFalseItem({
        ...existing,
        ...(typeof question.type === "string" ? { type: question.type } : {}),
        q: question.q,
        o: question.originalO,
        ...(typeof question.e === "string" ? { e: question.e } : {}),
        t: question.t,
        streak: 0,
        dueAt: now,
        nextReview: now,
        updatedAt: now
      });
      const wrongItem = repairedWrong;
      if (index === -1) subject.wrongBank.push(wrongItem);
      else subject.wrongBank[index] = wrongItem;
      wrongBankUpdated = true;
    } else if (session.mode === "retry") {
      const bankItem = (subject.wrongBank || []).find((item) => getWrongBankQuestionId(item) === questionId);
      if (bankItem) {
        const normalizedItem = normalizeWrongBankItem(bankItem);
        normalizedItem.updatedAt = now;
        if (question.isCorrect) {
          normalizedItem.streak++;
          if (normalizedItem.streak >= 3) {
            subject.wrongBank = subject.wrongBank.filter((item) => getWrongBankQuestionId(item) !== questionId);
          } else {
            normalizedItem.dueAt = now + [1, 3][normalizedItem.streak - 1] * 86400000;
            normalizedItem.nextReview = normalizedItem.dueAt;
            subject.wrongBank[subject.wrongBank.indexOf(bankItem)] = normalizedItem;
          }
        } else {
          normalizedItem.streak = 0;
          normalizedItem.dueAt = now;
          normalizedItem.nextReview = now;
          subject.wrongBank[subject.wrongBank.indexOf(bankItem)] = normalizedItem;
        }
        wrongBankUpdated = true;
      }
    }
    if (wrongBankUpdated) triggerAutoBackup();
  }

  async function finishQuizSession() {
    const session = state.session;
    if (!session) return;

    if (essaySaveTimer) {
      clearTimeout(essaySaveTimer);
      essaySaveTimer = null;
      persistAnswerState();
    }
    try {
      await answerSavePromise;
    } catch (error) {
      showToast(`Unable to save quiz progress: ${error.message}`);
      return;
    }

    const total = session.questions.length;
    const correctQuestions = session.questions.filter(isQuestionCorrect);
    const wrongQuestions = session.questions.filter((q) => isQuestionAnswered(q) && !isQuestionCorrect(q));
    const skippedCount = session.questions.filter((q) => !isQuestionAnswered(q)).length;
    const missedQuestions = session.questions.filter((q) => !isQuestionCorrect(q));
    const subject = state.subjects.find((item) => item.id === session.subjectId);
    const bankNote = session.mode === "lecture-missed"
        ? `Lecture missed drill complete. ${getLectureMissedCount(subject, session.lectureKey)} questions remain for ${session.lectureTitle || "this lecture"}.`
      : session.mode === "retry"
        ? `Spaced review updated. ${subject?.wrongBank?.length || 0} items remain in the Wrong-Answer Bank.`
        : session.trackWrongAnswers && wrongQuestions.length > 0
          ? `${wrongQuestions.length} incorrect ${wrongQuestions.length === 1 ? "answer was" : "answers were"} added to the Wrong-Answer Bank${skippedCount ? `; ${skippedCount} ${skippedCount === 1 ? "question was" : "questions were"} skipped` : ""}.`
          : session.trackWrongAnswers && skippedCount > 0
            ? `${skippedCount} ${skippedCount === 1 ? "question was" : "questions were"} skipped. Skipped questions were not added to the Wrong-Answer Bank.`
            : session.trackWrongAnswers
              ? "Perfect score! No questions were added to the Wrong-Answer Bank."
              : "Practice complete. Wrong-Answer Bank unchanged.";

    try {
      await clearActiveSession();
    } catch (error) {
      showToast(`Quiz finished, but its saved session could not be cleared: ${error.message}`);
    }
    if (session.mode !== "lecture-missed") triggerAutoBackup();

    renderResults({
      session,
      total,
      correctCount: correctQuestions.length,
      wrongCount: wrongQuestions.length,
      skippedCount,
      missedQuestions,
      bankNote
    });
  }

  function renderResults({ session, total, correctCount, wrongCount, skippedCount, missedQuestions, bankNote }) {
    showView("results");

    const pct = total > 0 ? Math.round((correctCount / total) * 100) : 0;
    els.resultsModeLabel.textContent =
      session.mode === "retry"
        ? "Wrong-Bank Retry Complete"
        : session.mode === "lecture-missed"
          ? "Lecture Missed Drill Complete"
          : "Quiz Complete";
    els.resultsPercentage.textContent = `${pct}%`;
    els.resultsPercentage.style.setProperty("--pct", pct);
    els.resultsCorrectCount.textContent = String(correctCount);
    els.resultsWrongCount.textContent = String(wrongCount);
    els.resultsSkippedCount.textContent = String(skippedCount);
    els.resultsBankNote.textContent = bankNote;
    els.resultsPartBreakdown.replaceChildren();
    const mockFinal = isMockFinal(session.questions);
    els.resultsPartBreakdown.classList.toggle("hidden", !mockFinal);
    if (mockFinal) {
      const mcqQuestions = session.questions.filter((question) => getQuestionKind(question) === "mcq");
      const tfQuestions = session.questions.filter((question) => getQuestionKind(question) === "tf");
      const essayQuestions = session.questions.filter((question) => getQuestionKind(question) === "essay");
      const mcqScore = mcqQuestions.length
        ? mcqQuestions.filter(isQuestionCorrect).length / mcqQuestions.length * 20
        : 0;
      const tfScore = tfQuestions.length
        ? tfQuestions.filter(isQuestionCorrect).length / tfQuestions.length * 10
        : 0;
      const essayRowCount = essayQuestions.reduce((count, question) => count + (question.rows || []).length, 0);
      const essayTickedCount = essayQuestions.reduce((count, question) =>
        count + (question.tickedRows || []).filter(Boolean).length, 0);
      const essayScore = essayRowCount ? essayTickedCount / essayRowCount * 10 : 0;
      const totalScore = mcqScore + tfScore + essayScore;
      const formatScore = (score) => Number(score.toFixed(1)).toString();
      [
        ["MCQ", mcqScore, 20],
        ["T/F", tfScore, 10],
        ["Essay", essayScore, 10],
        ["Total", totalScore, 40]
      ].forEach(([label, score, maximum]) => {
        const card = document.createElement("div");
        card.className = "part-breakdown-card";
        const title = document.createElement("strong");
        title.textContent = label;
        const value = document.createElement("div");
        value.textContent = `${formatScore(score)} / ${maximum}`;
        card.append(title, value);
        els.resultsPartBreakdown.appendChild(card);
      });
    }

    const retryQuestions = missedQuestions.filter((question) =>
      question.type !== "essay" && question.selectedAnswer !== null && !question.isCorrect
    );
    els.resultsRetryWrongBtn.classList.toggle(
      "hidden",
      session.mode === "lecture-missed" || retryQuestions.length === 0
    );
    els.resultsRetryWrongBtn.onclick = () => {
      startQuizSession({
        subjectId: session.subjectId,
        title: `${session.title} (Retry Wrong)`,
        rawQuestions: retryQuestions.map((m) => ({
          ...(typeof m.type === "string" ? { type: m.type } : {}),
          q: m.q,
          o: m.originalO,
          ...(typeof m.e === "string" ? { e: m.e } : {}),
          ...(Object.prototype.hasOwnProperty.call(m, "t") ? { t: m.t } : {})
        })),
        mode: "practice"
      });
    };

    const resultsActions = els.resultsRetryWrongBtn.parentElement;
    resultsActions.querySelector(".results-lecture-missed-btn")?.remove();
    if (session.lectureKey) {
      const missedCount = getLectureMissedCount(
        state.subjects.find((subject) => subject.id === session.subjectId),
        session.lectureKey
      );
      if (missedCount > 0) {
        const practiceLectureBtn = document.createElement("button");
        practiceLectureBtn.type = "button";
        practiceLectureBtn.className = "btn btn-primary btn-sm results-lecture-missed-btn";
        practiceLectureBtn.textContent = `Practice ${session.lectureTitle || "Lecture"} Missed (${missedCount})`;
        practiceLectureBtn.addEventListener("click", () => {
          startLectureMissedDrill(session.subjectId, session.lectureKey, session.lectureTitle || "Lecture");
        });
        els.resultsRetryWrongBtn.after(practiceLectureBtn);
      }
    }

    els.missedList.innerHTML = "";
    if (missedQuestions.length === 0) {
      els.missedSection.classList.add("hidden");
      return;
    }

    els.missedSection.classList.remove("hidden");
    for (const m of missedQuestions) {
      const card = document.createElement("div");
      card.className = "glass-card missed-item";

      const qEl = document.createElement("p");
      qEl.className = "missed-q";
      qEl.textContent = m.q;

      const ansWrap = document.createElement("div");
      ansWrap.className = "missed-answers";

      const yours = document.createElement("div");
      yours.className = "ans-yours";
      if (m.type === "essay") {
        const ticked = (m.tickedRows || []).filter(Boolean).length;
        yours.textContent = `Your written answer: ${m.answerText || "No answer written"} · ${ticked}/${(m.rows || []).length} criteria ticked`;
        ansWrap.appendChild(yours);
      } else {
        yours.textContent = m.selectedAnswer === null ? "Your answer: Skipped" : `Your answer: ${m.selectedAnswer}`;
        const exact = document.createElement("div");
        exact.className = "ans-correct";
        exact.textContent = `Exact answer: ${m.correctAnswer}`;
        ansWrap.append(yours, exact);
      }
      card.append(qEl, ansWrap);
      const explanation = createExplanationElement(m.e, "missed-explanation");
      if (explanation) card.appendChild(explanation);
      els.missedList.appendChild(card);
    }
  }

  // Modals
  function openModal(modalEl) {
    if (!modalEl) return;
    if (!modalEl.classList.contains("hidden") && window.history.state?.modal === modalEl.id) return;
    const current = window.history.state;
    if (current?.quizForge && current.modal !== modalEl.id) {
      window.history.pushState({ ...current, modal: modalEl.id }, "", window.location.href);
    }
    modalEl.classList.remove("hidden");
  }

  function closeModal(modalEl, { historyBack = false } = {}) {
    if (!modalEl) return;
    const current = window.history.state;
    if (historyBack && current?.quizForge && current.modal === modalEl.id) {
      window.history.back();
      return;
    }
    modalEl.classList.add("hidden");
    if (current?.quizForge && current.modal === modalEl.id) {
      const replacement = { ...current };
      delete replacement.modal;
      window.history.replaceState(replacement, "", window.location.href);
    }
  }

  function openPendingQuizModal() {
    if (!state.pendingQuiz || !Array.isArray(state.pendingQuiz.questions)) return;

    const count = state.pendingQuiz.questions.length;
    els.pendingQuizSummary.textContent = `Detected ${count} ${count === 1 ? "question" : "questions"} ready to import.`;
    els.pendingLectureNumber.value = "";
    els.pendingNewSubjectInput.value = "";
    els.pendingQuizError.classList.add("hidden");

    els.pendingSubjectSelect.innerHTML = "";
    for (const subj of state.subjects) {
      const opt = document.createElement("option");
      opt.value = subj.id;
      opt.textContent = subj.name;
      els.pendingSubjectSelect.appendChild(opt);
    }

    const newOpt = document.createElement("option");
    newOpt.value = "__new__";
    newOpt.textContent = "+ Create New Subject...";
    els.pendingSubjectSelect.appendChild(newOpt);

    if (state.subjects.length === 0) {
      els.pendingSubjectSelect.value = "__new__";
      els.pendingNewSubjectWrap.classList.remove("hidden");
    } else {
      const preferredSubjectId = state.pendingQuiz.preselectedSubjectId;
      els.pendingSubjectSelect.value = state.subjects.some((subject) => subject.id === preferredSubjectId)
        ? preferredSubjectId
        : state.subjects[0].id;
      els.pendingNewSubjectWrap.classList.add("hidden");
    }

    openModal(els.modalPendingQuiz);
    requestAnimationFrame(() => els.pendingLectureNumber.focus());
  }

  function handlePlayerKeydown(event) {
    if (
      event.repeat || event.ctrlKey || event.metaKey || event.altKey ||
      views.player.classList.contains("hidden") ||
      document.querySelector(".modal-backdrop:not(.hidden)") ||
      event.target.closest?.("input, textarea, select")
    ) return;

    const key = event.key.toLowerCase();
    const optionIndex = /^[1-6]$/.test(key) ? Number(key) - 1 : /^[a-f]$/.test(key) ? key.charCodeAt(0) - 97 : -1;
    if (optionIndex >= 0) {
      const option = els.optionsContainer.querySelectorAll(".option-btn")[optionIndex];
      if (option && !option.disabled) {
        event.preventDefault();
        option.click();
      }
      return;
    }

    const button = key === "enter" || key === "arrowright"
      ? els.nextQuestionBtn
      : key === "arrowleft"
        ? els.prevQuestionBtn
        : null;
    if (button && !button.disabled) {
      event.preventDefault();
      button.click();
    }
  }

  async function copyBoosterPrompt() {
    const subject = getCurrentSubject();
    if (!subject || !subject.wrongBank?.length) return;
    const now = Date.now();
    const selected = subject.wrongBank
      .map(normalizeWrongBankItem)
      .sort((a, b) => Number(b.dueAt <= now) - Number(a.dueAt <= now) || a.streak - b.streak || a.dueAt - b.dueAt)
      .slice(0, 15)
      .map((item) => ({
        q: item.q,
        correctAnswer: item.o[0],
        ...(item.e ? { e: item.e } : {}),
        ...(item.t ? { t: item.t } : {})
      }));
    const prompt = `You are a university examiner. Use ONLY the attached lecture PDF. For EACH weak item below, write exactly 2 brand-new, high-difficulty exam questions that test the exact same concept from a different angle. Do not copy the original question or invent facts beyond the attached lecture. Ensure one unambiguous correct answer and put the correct option first.

Output ONLY a raw valid JSON array with no intro, explanations outside the JSON, or markdown. Every object must use this format: [{"q":"...","o":["correct","d1","d2","d3"],"e":"...","t":"..."}]. Include a concise lecture-heading/trap explanation in "e" and a lecture section or heading of at most 6 words in "t". For True/False items, use two options with the correct option first.

Weak items:
${JSON.stringify(selected, null, 2)}`;

    try {
      await navigator.clipboard.writeText(prompt);
      showToast("Booster prompt copied. Attach the lecture PDF in AI Studio, then paste the prompt.");
    } catch {
      showToast("Could not copy the booster prompt. Check clipboard permission and try again.");
    }
  }

  // Event Listeners
  function bindEvents() {
    document.getElementById("brand-home-btn").addEventListener("click", renderHome);
    document.getElementById("dock-home-btn").addEventListener("click", renderHome);
    document.getElementById("back-to-home-btn").addEventListener("click", () => navigateBackTo("home"));
    els.resumeActiveSessionBtn.addEventListener("click", () => {
      if (!state.session) return;
      state.currentSubjectId = state.session.subjectId;
      showView("player");
      renderPlayer();
    });
    els.discardActiveSessionBtn.addEventListener("click", async () => {
      try {
        await clearActiveSession();
        renderHome();
        showToast("Active quiz discarded.");
      } catch (error) {
        showToast(`Unable to discard active quiz: ${error.message}`);
      }
    });
    els.copyBoosterPromptBtn.addEventListener("click", copyBoosterPrompt);
    els.cloudSyncStatus.addEventListener("click", syncNow);
    els.saveCloudSyncBtn.addEventListener("click", saveCloudSyncSettings);
    document.addEventListener("visibilitychange", () => {
      if (
        !document.hidden && state.gistId && state.githubToken &&
        Date.now() - lastSyncAt > 30_000
      ) syncNow();
    });
    window.addEventListener("pagehide", () => {
      if (!essaySaveTimer) return;
      clearTimeout(essaySaveTimer);
      essaySaveTimer = null;
      persistAnswerState();
    });
    if (isExtension) {
      els.autoBackupToggle.addEventListener("change", () => {
        state.autoBackupEnabled = els.autoBackupToggle.checked;
        storageSet({ [STORAGE_KEYS.AUTO_BACKUP]: state.autoBackupEnabled }).catch((error) => {
          console.error("Unable to save auto-backup setting:", error);
        });
        if (state.autoBackupEnabled) triggerAutoBackup();
        else if (autoBackupTimer) {
          clearTimeout(autoBackupTimer);
          autoBackupTimer = null;
        }
      });
    }
    document.addEventListener("keydown", handlePlayerKeydown);

    // Close modal buttons
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-close-modal");
        closeModal(document.getElementById(id), { historyBack: true });
      });
    });

    // Add Subject
    const openAddSubject = () => {
      els.newSubjectName.value = "";
      els.addSubjectError.classList.add("hidden");
      openModal(els.modalAddSubject);
      els.newSubjectName.focus();
    };
    document.getElementById("open-add-subject-btn").addEventListener("click", openAddSubject);
    document.getElementById("empty-add-subject-btn").addEventListener("click", openAddSubject);

    els.addSubjectForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = els.newSubjectName.value.trim();
      if (!name) {
        els.addSubjectError.textContent = "Please enter a subject name.";
        els.addSubjectError.classList.remove("hidden");
        return;
      }

      const timestamp = Date.now();
      const newSubj = {
        id: generateId("subj"),
        name,
        createdAt: timestamp,
        updatedAt: timestamp,
        quizzes: [],
        wrongBank: [],
        lectureMissed: {},
        topicStats: {}
      };
      state.subjects.push(newSubj);
      await saveSubjects();
      closeModal(els.modalAddSubject);
      renderHome();
      showToast(`Created subject "${name}".`);
    });

    // Pending Quiz Intake
    els.pendingSubjectSelect.addEventListener("change", () => {
      const isNew = els.pendingSubjectSelect.value === "__new__";
      els.pendingNewSubjectWrap.classList.toggle("hidden", !isNew);
      if (isNew) els.pendingNewSubjectInput.focus();
    });

    const discardPending = async () => {
      try {
        await clearPendingQuiz();
        closeModal(els.modalPendingQuiz, { historyBack: true });
      } catch (error) {
        showToast(`Unable to discard pending quiz: ${error.message}`);
      }
    };
    document.getElementById("dismiss-pending-btn").addEventListener("click", discardPending);
    document.getElementById("cancel-pending-btn").addEventListener("click", discardPending);

    els.pendingQuizForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!state.pendingQuiz) return;

      const previousSubjects = state.subjects.map((subject) => ({
        ...subject,
        quizzes: [...(subject.quizzes || [])],
        wrongBank: [...(subject.wrongBank || [])]
      }));
      let targetSubject = null;
      if (els.pendingSubjectSelect.value === "__new__") {
        const newName = els.pendingNewSubjectInput.value.trim();
        if (!newName) {
          els.pendingQuizError.textContent = "Please enter a name for the new subject.";
          els.pendingQuizError.classList.remove("hidden");
          return;
        }
        const timestamp = Date.now();
        targetSubject = {
          id: generateId("subj"),
          name: newName,
          createdAt: timestamp,
          updatedAt: timestamp,
          quizzes: [],
          wrongBank: [],
          lectureMissed: {},
          topicStats: {}
        };
        state.subjects.push(targetSubject);
      } else {
        targetSubject = state.subjects.find((s) => s.id === els.pendingSubjectSelect.value);
      }

      if (!targetSubject) {
        els.pendingQuizError.textContent = "Please select a valid subject.";
        els.pendingQuizError.classList.remove("hidden");
        return;
      }

      const questions = state.pendingQuiz.questions;
      const lectureNumber = els.pendingLectureNumber.value.trim();
      const quizTitle = lectureNumber
        ? `Lecture ${lectureNumber}`
        : `Lecture (${new Date().toLocaleDateString()})`;

      const timestamp = Date.now();
      const newQuiz = {
        id: generateId("quiz"),
        title: quizTitle,
        createdAt: timestamp,
        updatedAt: timestamp,
        questions
      };

      targetSubject.quizzes.unshift(newQuiz);
      touchSubject(targetSubject, timestamp);
      try {
        await saveSubjects();
      } catch (error) {
        state.subjects = previousSubjects;
        els.pendingQuizError.textContent = `Unable to save quiz: ${error.message}`;
        els.pendingQuizError.classList.remove("hidden");
        return;
      }
      try {
        await clearPendingQuiz();
      } catch (error) {
        showToast(`Quiz saved, but pending import could not be cleared: ${error.message}`);
      }
      closeModal(els.modalPendingQuiz);

      const launchConfig = {
        subjectId: targetSubject.id,
        title: newQuiz.title,
        rawQuestions: newQuiz.questions,
        mode: "practice",
        trackWrongAnswers: true,
        quizId: newQuiz.id,
        lectureKey: normalizeLectureTitle(newQuiz.title),
        lectureTitle: cleanLectureTitle(newQuiz.title)
      };
      startQuizSession(launchConfig);
    });

    // Paste Quiz JSON
    document.getElementById("open-paste-json-btn").addEventListener("click", () => {
      els.pasteQuizTitle.value = "";
      els.pasteJsonTextarea.value = "";
      els.pasteJsonError.classList.add("hidden");
      openModal(els.modalPasteJson);
      els.pasteJsonTextarea.focus();
    });

    els.pasteJsonForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const subj = getCurrentSubject();
      if (!subj) return;

      const parsed = parseQuizJson(els.pasteJsonTextarea.value);
      if (!parsed) {
        els.pasteJsonError.textContent =
          'Invalid quiz JSON. Expected an array of {"q": "...", "o": ["correct", ...]} objects.';
        els.pasteJsonError.classList.remove("hidden");
        return;
      }

      const title =
        els.pasteQuizTitle.value.trim() || `Quiz #${subj.quizzes.length + 1}`;
      const timestamp = Date.now();
      subj.quizzes.unshift({
        id: generateId("quiz"),
        title,
        createdAt: timestamp,
        updatedAt: timestamp,
        questions: parsed
      });

      touchSubject(subj, timestamp);
      await saveSubjects();
      closeModal(els.modalPasteJson);
      renderSubject();
      showToast(`Saved "${title}" (${parsed.length} questions).`);
    });

    // Wrong Bank Retry
    els.retryBankBtn.addEventListener("click", () => {
      const subj = getCurrentSubject();
      if (!subj || !subj.wrongBank || subj.wrongBank.length === 0) return;
      subj.wrongBank = subj.wrongBank.map(normalizeWrongBankItem);
      startQuizSession({
        subjectId: subj.id,
        title: `${subj.name} — Wrong-Answer Bank`,
        rawQuestions: subj.wrongBank,
        mode: "retry"
      });
    });

    // Player Navigation
    els.prevQuestionBtn.addEventListener("click", () => {
      if (state.session && state.session.currentIndex > 0) jumpToQuestion(state.session.currentIndex - 1);
    });

    els.nextQuestionBtn.addEventListener("click", () => {
      if (!state.session) return;
      const isLast = state.session.currentIndex === state.session.questions.length - 1;
      if (isLast) {
        const firstUnanswered = state.session.questions.findIndex((question) => !isQuestionAnswered(question));
        const unansweredCount = state.session.questions.filter((question) => !isQuestionAnswered(question)).length;
        if (firstUnanswered !== -1 && !window.confirm(
          `You have ${unansweredCount} unanswered ${unansweredCount === 1 ? "question" : "questions"}. Submit anyway? Choose Cancel to jump to the first unanswered question.`
        )) {
          jumpToQuestion(firstUnanswered);
          return;
        }
        finishQuizSession();
      } else {
        jumpToQuestion(state.session.currentIndex + 1);
      }
    });

    let touchStart = null;
    els.questionCard.addEventListener("touchstart", (event) => {
      if (event.touches.length !== 1) {
        touchStart = null;
        return;
      }
      touchStart = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    }, { passive: true });
    els.questionCard.addEventListener("touchend", (event) => {
      if (!touchStart || !state.session || views.player.classList.contains("hidden")) return;
      const touch = event.changedTouches[0];
      const deltaX = touch.clientX - touchStart.x;
      const deltaY = touch.clientY - touchStart.y;
      touchStart = null;
      if (Math.abs(deltaX) <= 50 || Math.abs(deltaX) <= Math.abs(deltaY)) return;
      if (deltaX < 0 && state.session.currentIndex < state.session.questions.length - 1) {
        jumpToQuestion(state.session.currentIndex + 1);
      } else if (deltaX > 0 && state.session.currentIndex > 0) {
        jumpToQuestion(state.session.currentIndex - 1);
      }
    }, { passive: true });
    els.questionCard.addEventListener("touchcancel", () => { touchStart = null; }, { passive: true });

    document.getElementById("exit-quiz-btn").addEventListener("click", () => {
      navigateBackTo("subject", state.currentSubjectId);
    });

    document.getElementById("results-back-subject-btn").addEventListener("click", () => {
      state.session = null;
      navigateBackTo("subject", state.currentSubjectId);
    });

    // Settings & Backup
    document.getElementById("settings-btn").addEventListener("click", () => {
      els.importStatus.classList.add("hidden");
      els.importFileInput.value = "";
      openModal(els.modalSettings);
    });

    els.exportBackupBtn.addEventListener("click", () => {
      const today = new Date().toISOString().slice(0, 10);
      const payload = createBackupPayload();
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json"
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `quizforge-backup-${today}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    });

    els.importFileInput.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;

      const setImportStatus = (msg, ok) => {
        els.importStatus.textContent = msg;
        els.importStatus.className = `form-status ${ok ? "ok" : "err"}`;
      };

      try {
        const text = await file.text();
        const data = JSON.parse(text);
        const importedSubjects = Array.isArray(data) ? data : data?.subjects;
        const importedSession = Array.isArray(data) ? null : data?.activeSession;

        if (!Array.isArray(importedSubjects)) {
          setImportStatus("Invalid backup file: missing subjects array.", false);
          return;
        }

        const validSubjects = importedSubjects.every(
          (s) =>
            s &&
            typeof s.name === "string" &&
            Array.isArray(s.quizzes) &&
            Array.isArray(s.wrongBank || [])
        );
        if (!validSubjects) {
          setImportStatus("Invalid backup schema inside subjects.", false);
          return;
        }

        const mode =
          document.querySelector('input[name="import-mode"]:checked')?.value || "merge";
        const importTimestamp = Date.now();

        if (mode === "replace") {
          state.subjects = importedSubjects.map((s) => ({
            id: s.id || generateId("subj"),
            name: s.name,
            createdAt: s.createdAt || importTimestamp,
            updatedAt: s.updatedAt || importTimestamp,
            quizzes: (s.quizzes || []).map((quiz) => {
              const createdAt = getSafeTimestamp(quiz.createdAt, importTimestamp);
              return { ...quiz, createdAt, updatedAt: getSafeTimestamp(quiz.updatedAt, createdAt) };
            }),
            wrongBank: (s.wrongBank || []).map((item) => {
              const createdAt = getSafeTimestamp(item.createdAt, importTimestamp);
              return normalizeWrongBankItem({
                ...item,
                createdAt,
                updatedAt: getSafeTimestamp(item.updatedAt, createdAt)
              });
            }),
            lectureMissed: s.lectureMissed,
            topicStats: s.topicStats || {}
          }));
        } else {
          const byId = new Map(state.subjects.map((s) => [s.id, s]));
          for (const incoming of importedSubjects) {
            if (incoming.id && byId.has(incoming.id)) {
              const target = byId.get(incoming.id);
              let targetUpdated = false;
              const existingQuizIds = new Set(target.quizzes.map((q) => q.id));
              for (const q of incoming.quizzes || []) {
                if (!existingQuizIds.has(q.id)) {
                  const createdAt = getSafeTimestamp(q.createdAt, importTimestamp);
                  target.quizzes.push({
                    ...q,
                    createdAt,
                    updatedAt: getSafeTimestamp(q.updatedAt, createdAt)
                  });
                  existingQuizIds.add(q.id);
                  targetUpdated = true;
                }
              }
              if (!Array.isArray(target.wrongBank)) target.wrongBank = [];
              const existingWrong = new Set(target.wrongBank.map(getWrongBankQuestionId));
              for (const w of incoming.wrongBank || []) {
                const questionId = getWrongBankQuestionId(w);
                if (!existingWrong.has(questionId)) {
                  target.wrongBank.push(normalizeWrongBankItem({
                    ...w,
                    createdAt: getSafeTimestamp(w.createdAt, importTimestamp),
                    updatedAt: getSafeTimestamp(w.updatedAt, importTimestamp)
                  }));
                  existingWrong.add(questionId);
                  targetUpdated = true;
                }
              }
              if (incoming.lectureMissed && typeof incoming.lectureMissed === "object" &&
                !Array.isArray(incoming.lectureMissed)) {
                const mergedLectureMissed = mergeLectureMissedMaps(target.lectureMissed, incoming.lectureMissed);
                if (stableStringify(mergedLectureMissed) !== stableStringify(target.lectureMissed || {})) {
                  target.lectureMissed = mergedLectureMissed;
                  targetUpdated = true;
                }
              }
              if (!target.topicStats || typeof target.topicStats !== "object") target.topicStats = {};
              for (const [topic, stats] of Object.entries(incoming.topicStats || {})) {
                if (!target.topicStats[topic]) {
                  target.topicStats[topic] = stats;
                  targetUpdated = true;
                }
              }
              if (targetUpdated) touchSubject(target, importTimestamp);
            } else {
              state.subjects.push({
                id: incoming.id || generateId("subj"),
                name: incoming.name,
                createdAt: incoming.createdAt || importTimestamp,
                updatedAt: incoming.updatedAt || importTimestamp,
                quizzes: (incoming.quizzes || []).map((quiz) => {
                  const createdAt = getSafeTimestamp(quiz.createdAt, importTimestamp);
                  return { ...quiz, createdAt, updatedAt: getSafeTimestamp(quiz.updatedAt, createdAt) };
                }),
                wrongBank: (incoming.wrongBank || []).map((item) => {
                  const createdAt = getSafeTimestamp(item.createdAt, importTimestamp);
                  return normalizeWrongBankItem({
                    ...item,
                    createdAt,
                    updatedAt: getSafeTimestamp(item.updatedAt, createdAt)
                  });
                }),
                lectureMissed: incoming.lectureMissed,
                topicStats: incoming.topicStats || {}
              });
            }
          }
        }

        state.deletedQuizIds = syncMerge.mergeTimestampMaps(state.deletedQuizIds, data.deletedQuizIds);
        state.deletedSubjectIds = syncMerge.mergeTimestampMaps(state.deletedSubjectIds, data.deletedSubjectIds);
        state.subjects = syncMerge.filterTombstonedData(
          state.subjects.map(normalizeSubject), state.deletedSubjectIds, state.deletedQuizIds
        );
        await saveSubjects();
        if (
          importedSession && Array.isArray(importedSession.questions) &&
          state.subjects.some((subject) => subject.id === importedSession.subjectId)
        ) {
          state.session = importedSession;
          await saveActiveSession();
        }
        triggerAutoBackup();
        renderHome();
        setImportStatus(
          `Successfully imported ${importedSubjects.length} subject(s) (${mode} mode).`,
          true
        );
      } catch (err) {
        setImportStatus(`Failed to parse JSON: ${err.message}`, false);
      }
    });

    // Listen for new pendingQuiz arriving while tab is already open
    if (isExtension) {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== "local") return;
        if (changes[STORAGE_KEYS.PENDING_QUIZ]?.newValue) {
          state.pendingQuiz = changes[STORAGE_KEYS.PENDING_QUIZ].newValue;
          openPendingQuizModal();
        }
      });
    }
  }

  // Initialize
  async function init() {
    if ("serviceWorker" in navigator && window.location.protocol.startsWith("http")) {
      navigator.serviceWorker.register("./sw.js").catch((error) => {
        console.error("Unable to register QuizForge service worker:", error);
      });
    }
    await loadStorage();
    initializeNavigationHistory();
    els.autoBackupSetting.classList.toggle("hidden", !isExtension);
    els.autoBackupToggle.checked = state.autoBackupEnabled;
    els.gistIdInput.value = state.gistId;
    els.githubTokenInput.value = state.githubToken;
    setCloudSyncStatus(state.gistId && state.githubToken ? "Syncing..." : "Local Only");
    bindEvents();
    renderHome();
    setInterval(refreshDueCounts, 60_000);
    if (state.pendingQuiz) {
      openPendingQuizModal();
    }
    if (state.gistId && state.githubToken) syncNow();
  }

  init();
})();
