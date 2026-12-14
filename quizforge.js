/**
 * QuizForge Full-Page Web App Logic
 * Uses chrome.storage.local for subjects, quizzes, wrongBank, theme, and pendingQuiz.
 */

(() => {
  const parseQuizJson = globalThis.QuizForgeParser.parseQuizJson;
  const STORAGE_KEYS = {
    SUBJECTS: "subjects",
    THEME: "theme",
    PENDING_QUIZ: "pendingQuiz",
    ACTIVE_SESSION: "activeSession"
  };

  // App State
  let state = {
    subjects: [],
    theme: "dark",
    currentSubjectId: null,
    pendingQuiz: null,
    session: null // active quiz session
  };
  let answerSavePromise = Promise.resolve();
  let sessionSavePromise = Promise.resolve();
  let backupWriteQueue = Promise.resolve();
  let backupHandlePromise = null;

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
    themeToggleBtn: document.getElementById("theme-toggle-btn"),
    themeIcon: document.getElementById("theme-icon"),
    themeLabel: document.getElementById("theme-label"),
    toastBanner: document.getElementById("toast-banner"),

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
    segCorrect: document.getElementById("seg-correct"),
    segWrong: document.getElementById("seg-wrong"),
    segRemaining: document.getElementById("seg-remaining"),
    statCorrect: document.getElementById("stat-correct"),
    statWrong: document.getElementById("stat-wrong"),
    statRemaining: document.getElementById("stat-remaining"),
    questionTypeBadge: document.getElementById("question-type-badge"),
    questionText: document.getElementById("question-text"),
    optionsContainer: document.getElementById("options-container"),
    questionExplanation: document.getElementById("question-explanation"),
    prevQuestionBtn: document.getElementById("prev-question-btn"),
    nextQuestionBtn: document.getElementById("next-question-btn"),

    // Results
    resultsModeLabel: document.getElementById("results-mode-label"),
    resultsPercentage: document.getElementById("results-percentage"),
    resultsCorrectCount: document.getElementById("results-correct-count"),
    resultsWrongCount: document.getElementById("results-wrong-count"),
    resultsBankNote: document.getElementById("results-bank-note"),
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
    linkAutoBackupBtn: document.getElementById("link-auto-backup-btn"),
    exportBackupBtn: document.getElementById("export-backup-btn"),
    importFileInput: document.getElementById("import-file-input"),
    importStatus: document.getElementById("import-status")
  };

  // Utilities
  function generateId(prefix) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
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

  function normalizeWrongBankItem(item) {
    const question = item && typeof item === "object" ? item : {};
    const streak = Number(question.streak);
    const dueAt = Number(question.dueAt);
    return {
      ...question,
      o: Array.isArray(question.o) ? question.o : [],
      t: getQuestionTopic(question.t),
      streak: Number.isFinite(streak) ? Math.max(0, Math.floor(streak)) : 0,
      dueAt: Number.isFinite(dueAt) ? dueAt : 0
    };
  }

  function normalizeSubject(subject) {
    subject = subject && typeof subject === "object" ? subject : {};
    return {
      ...subject,
      quizzes: Array.isArray(subject.quizzes) ? subject.quizzes : [],
      wrongBank: Array.isArray(subject.wrongBank) ? subject.wrongBank.map(normalizeWrongBankItem) : [],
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
  function openBackupDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("quizforge_handles", 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains("handles")) {
          request.result.createObjectStore("handles");
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Unable to open backup handle storage."));
    });
  }

  function getLinkedBackupHandle() {
    if (!backupHandlePromise) {
      backupHandlePromise = openBackupDatabase().then((database) => new Promise((resolve, reject) => {
        const request = database.transaction("handles", "readonly").objectStore("handles").get("autoBackup");
        request.onsuccess = () => {
          database.close();
          resolve(request.result || null);
        };
        request.onerror = () => {
          database.close();
          reject(request.error || new Error("Unable to read backup file handle."));
        };
      }));
    }
    return backupHandlePromise;
  }

  function storeLinkedBackupHandle(handle) {
    return openBackupDatabase().then((database) => new Promise((resolve, reject) => {
      const transaction = database.transaction("handles", "readwrite");
      transaction.objectStore("handles").put(handle, "autoBackup");
      transaction.oncomplete = () => {
        database.close();
        backupHandlePromise = Promise.resolve(handle);
        resolve();
      };
      transaction.onerror = () => {
        database.close();
        reject(transaction.error || new Error("Unable to save backup file handle."));
      };
      transaction.onabort = () => {
        database.close();
        reject(transaction.error || new Error("Backup file handle storage was aborted."));
      };
    }));
  }

  function createBackupPayload() {
    return {
      app: "QuizForge",
      version: 1,
      exportedAt: new Date().toISOString(),
      subjects: state.subjects,
      wrongBank: state.subjects.flatMap((subject) =>
        (subject.wrongBank || []).map((item) => ({ ...item, subjectId: subject.id }))
      ),
      topicStats: Object.fromEntries(state.subjects.map((subject) => [subject.id, subject.topicStats || {}])),
      activeSession: state.session
    };
  }

  async function writeLinkedBackup() {
    try {
      const handle = await getLinkedBackupHandle();
      if (!handle || await handle.queryPermission({ mode: "readwrite" }) !== "granted") return;
      const writable = await handle.createWritable();
      await writable.write(JSON.stringify(createBackupPayload(), null, 2));
      await writable.close();
    } catch {
      // Disk backups are best-effort; local extension storage remains authoritative.
    }
  }

  function scheduleDiskBackup() {
    backupWriteQueue = backupWriteQueue.catch(() => {}).then(writeLinkedBackup);
    return backupWriteQueue;
  }

  function storageSet(values) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.set(values, () => {
        const error = chrome.runtime.lastError;
        if (error) reject(new Error(error.message));
        else scheduleDiskBackup().then(resolve, resolve);
      });
    });
  }

  function storageRemove(key) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.remove(key, () => {
        const error = chrome.runtime.lastError;
        if (error) reject(new Error(error.message));
        else resolve();
      });
    });
  }

  function loadStorage() {
    return new Promise((resolve) => {
      chrome.storage.local.get(
        [STORAGE_KEYS.SUBJECTS, STORAGE_KEYS.THEME, STORAGE_KEYS.PENDING_QUIZ, STORAGE_KEYS.ACTIVE_SESSION],
        (data) => {
          state.subjects = Array.isArray(data.subjects) ? data.subjects.map(normalizeSubject) : [];
          state.theme = data.theme === "light" ? "light" : "dark";
          state.pendingQuiz = data.pendingQuiz || null;
          const activeSession = data[STORAGE_KEYS.ACTIVE_SESSION];
          state.session = activeSession && Array.isArray(activeSession.questions) && activeSession.questions.length > 0 &&
            state.subjects.some((subject) => subject.id === activeSession.subjectId)
            ? activeSession
            : null;
          if (activeSession && !state.session) {
            storageRemove(STORAGE_KEYS.ACTIVE_SESSION).then(scheduleDiskBackup).catch(() => {});
          }
          resolve();
        }
      );
    });
  }

  function saveSubjects() {
    return storageSet({ [STORAGE_KEYS.SUBJECTS]: state.subjects });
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
    await scheduleDiskBackup();
  }

  function persistSession() {
    sessionSavePromise = saveActiveSession();
    sessionSavePromise.catch((error) => console.error("Unable to save active quiz session:", error));
    return sessionSavePromise;
  }

  function persistAnswerState() {
    answerSavePromise = storageSet({
      [STORAGE_KEYS.SUBJECTS]: state.subjects,
      [STORAGE_KEYS.ACTIVE_SESSION]: state.session
    });
    sessionSavePromise = answerSavePromise;
    answerSavePromise.catch((error) => console.error("Unable to save answer progress:", error));
    return answerSavePromise;
  }

  async function linkAutoBackupFile() {
    if (typeof window.showSaveFilePicker !== "function") {
      showToast("This browser does not support linking an auto-backup file.");
      return;
    }
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: "quizforge-backup.json",
        types: [{ description: "QuizForge JSON backup", accept: { "application/json": [".json"] } }]
      });
      let permission = await handle.queryPermission({ mode: "readwrite" });
      if (permission !== "granted" && typeof handle.requestPermission === "function") {
        permission = await handle.requestPermission({ mode: "readwrite" });
      }
      if (permission !== "granted") {
        showToast("Read/write permission was not granted for the backup file.");
        return;
      }
      await storeLinkedBackupHandle(handle);
      await scheduleDiskBackup();
      showToast("Auto-backup linked. QuizForge will update this file after data changes.");
    } catch (error) {
      if (error.name !== "AbortError") showToast(`Unable to link backup file: ${error.message}`);
    }
  }

  function createExplanationElement(text, className = "") {
    if (typeof text !== "string" || !text.trim()) return null;
    const explanation = document.createElement("div");
    explanation.className = `question-explanation${className ? ` ${className}` : ""}`;
    explanation.textContent = text.trim();
    return explanation;
  }

  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    if (theme === "dark") {
      els.themeIcon.textContent = "☀️";
      els.themeLabel.textContent = "Light";
    } else {
      els.themeIcon.textContent = "🌙";
      els.themeLabel.textContent = "Dark";
    }
    storageSet({ [STORAGE_KEYS.THEME]: theme }).catch((error) => {
      console.error("Unable to save QuizForge theme:", error);
    });
  }

  // View Navigation
  function showView(viewName) {
    Object.entries(views).forEach(([key, el]) => {
      el.classList.toggle("hidden", key !== viewName);
    });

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
        state.subjects = state.subjects.filter((s) => s.id !== subj.id);
        await saveSubjects();
        renderHome();
        showToast(`Deleted "${subj.name}".`);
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
      if (subject && duePill) duePill.textContent = `${getDueCount(subject)} due`;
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

  function renderTopicAccuracy(subject) {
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
      row.className = "topic-accuracy-row";
      const info = document.createElement("div");
      const name = document.createElement("h4");
      name.className = "topic-accuracy-name";
      name.textContent = item.topic;
      const meta = document.createElement("div");
      meta.className = "topic-accuracy-meta";
      meta.textContent = `${Math.round(item.accuracy * 100)}% accuracy • ${item.seen} answered`;
      info.append(name, meta);

      const questions = getTopicQuestions(subject, item.topic);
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
          mode: "practice"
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

    for (const quiz of quizzes) {
      const row = document.createElement("div");
      row.className = "glass-card quiz-row";

      const info = document.createElement("div");
      const qTitle = document.createElement("h4");
      qTitle.className = "quiz-row-title";
      qTitle.textContent = quiz.title;

      const qMeta = document.createElement("div");
      qMeta.className = "quiz-row-meta";
      const dateStr = new Date(quiz.createdAt || Date.now()).toLocaleDateString();
      qMeta.textContent = `${quiz.questions.length} questions • Added ${dateStr}`;

      info.append(qTitle, qMeta);

      const actions = document.createElement("div");
      actions.className = "quiz-row-actions";

      const startBtn = document.createElement("button");
      startBtn.type = "button";
      startBtn.className = "btn btn-primary btn-sm";
      startBtn.textContent = "Start";
      startBtn.addEventListener("click", () => {
        startQuizSession({
          subjectId: subj.id,
          title: quiz.title,
          rawQuestions: quiz.questions,
          mode: "normal"
        });
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-danger-outline btn-sm";
      setupTwoTapDelete(delBtn, "Delete", "Confirm?", async () => {
        subj.quizzes = subj.quizzes.filter((q) => q.id !== quiz.id);
        await saveSubjects();
        renderSubject();
        showToast(`Deleted "${quiz.title}".`);
      });

      actions.append(startBtn, delBtn);
      row.append(info, actions);
      els.quizzesList.appendChild(row);
    }
  }

  // Quiz Player
  function startQuizSession({ subjectId, title, rawQuestions, mode }) {
    const now = Date.now();
    const preparedQuestions = mode === "retry"
      ? rawQuestions.map(normalizeWrongBankItem).filter((item) => item.o.length >= 2)
      : rawQuestions.map((item) => ({ ...item, t: getQuestionTopic(item.t) }));
    if (preparedQuestions.length === 0) {
      showToast("No valid questions are available to start this quiz.");
      return;
    }
    const shuffledQuestions = (mode === "retry"
      ? [
          ...shuffleArray(preparedQuestions.filter((item) => item.dueAt <= now)),
          ...shuffleArray(preparedQuestions.filter((item) => item.dueAt > now))
        ]
      : shuffleArray(preparedQuestions)
    ).map((item) => {
      const correctAnswer = item.o[0];
      const shuffledOptions = shuffleArray(item.o);
      return {
        q: item.q,
        ...(typeof item.e === "string" ? { e: item.e } : {}),
        t: getQuestionTopic(item.t),
        originalO: item.o,
        streak: item.streak || 0,
        dueAt: item.dueAt || 0,
        correctAnswer,
        options: shuffledOptions,
        selectedAnswer: null,
        isCorrect: null
      };
    });

    answerSavePromise = Promise.resolve();
    state.currentSubjectId = subjectId;
    state.session = {
      subjectId,
      title,
      mode, // "normal" | "retry" | "practice"
      questions: shuffledQuestions,
      currentIndex: 0
    };

    persistSession();
    showView("player");
    renderPlayer();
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

    // Segmented progress stats
    let correctCount = 0;
    let wrongCount = 0;
    for (const q of session.questions) {
      if (q.selectedAnswer !== null) {
        if (q.isCorrect) correctCount++;
        else wrongCount++;
      }
    }
    const remainingCount = total - correctCount - wrongCount;

    els.statCorrect.textContent = String(correctCount);
    els.statWrong.textContent = String(wrongCount);
    els.statRemaining.textContent = String(remainingCount);

    els.segCorrect.style.width = `${(correctCount / total) * 100}%`;
    els.segWrong.style.width = `${(wrongCount / total) * 100}%`;
    els.segRemaining.style.width = `${(remainingCount / total) * 100}%`;

    // Question card
    const answered = current.selectedAnswer !== null;
    els.questionTypeBadge.textContent =
      current.options.length === 2 ? "True / False" : "Multiple Choice";
    els.questionText.textContent = current.q;
    els.questionExplanation.textContent = current.e || "";
    els.questionExplanation.classList.toggle("hidden", !answered || typeof current.e !== "string" || !current.e.trim());

    els.optionsContainer.innerHTML = "";
    const letters = ["A", "B", "C", "D", "E", "F"];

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
    els.nextQuestionBtn.disabled = !answered;
    els.nextQuestionBtn.textContent = idx === total - 1 ? "Finish Quiz ✓" : "Next →";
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
    const questionId = getWrongBankQuestionId({ q: question.q, o: question.originalO });
    if (session.mode === "normal" && !question.isCorrect) {
      if (!Array.isArray(subject.wrongBank)) subject.wrongBank = [];
      const index = subject.wrongBank.findIndex((item) => getWrongBankQuestionId(item) === questionId);
      const existing = index === -1 ? {} : normalizeWrongBankItem(subject.wrongBank[index]);
      const wrongItem = {
        ...existing,
        q: question.q,
        o: question.originalO,
        ...(typeof question.e === "string" ? { e: question.e } : {}),
        t: question.t,
        streak: 0,
        dueAt: now
      };
      if (index === -1) subject.wrongBank.push(wrongItem);
      else subject.wrongBank[index] = wrongItem;
    } else if (session.mode === "retry") {
      const bankItem = (subject.wrongBank || []).find((item) => getWrongBankQuestionId(item) === questionId);
      if (bankItem) {
        const normalizedItem = normalizeWrongBankItem(bankItem);
        if (question.isCorrect) {
          normalizedItem.streak++;
          if (normalizedItem.streak >= 3) {
            subject.wrongBank = subject.wrongBank.filter((item) => getWrongBankQuestionId(item) !== questionId);
          } else {
            normalizedItem.dueAt = now + [1, 3][normalizedItem.streak - 1] * 86400000;
            subject.wrongBank[subject.wrongBank.indexOf(bankItem)] = normalizedItem;
          }
        } else {
          normalizedItem.streak = 0;
          normalizedItem.dueAt = now;
          subject.wrongBank[subject.wrongBank.indexOf(bankItem)] = normalizedItem;
        }
      }
    }
  }

  async function finishQuizSession() {
    const session = state.session;
    if (!session) return;

    try {
      await answerSavePromise;
    } catch (error) {
      showToast(`Unable to save quiz progress: ${error.message}`);
      return;
    }

    const total = session.questions.length;
    const correctQuestions = session.questions.filter((q) => q.isCorrect);
    const missedQuestions = session.questions.filter((q) => !q.isCorrect);
    const subject = state.subjects.find((item) => item.id === session.subjectId);
    const bankNote = session.mode === "practice"
      ? "Practice complete. Wrong-Answer Bank unchanged."
      : session.mode === "retry"
        ? `Spaced review updated. ${subject?.wrongBank?.length || 0} items remain in the Wrong-Answer Bank.`
        : missedQuestions.length > 0
          ? "Missed questions were added to the Wrong-Answer Bank."
          : "Perfect score! No questions were added to the Wrong-Answer Bank.";

    try {
      await clearActiveSession();
    } catch (error) {
      showToast(`Quiz finished, but its saved session could not be cleared: ${error.message}`);
    }

    renderResults({
      session,
      total,
      correctCount: correctQuestions.length,
      missedQuestions,
      bankNote
    });
  }

  function renderResults({ session, total, correctCount, missedQuestions, bankNote }) {
    showView("results");

    const pct = total > 0 ? Math.round((correctCount / total) * 100) : 0;
    els.resultsModeLabel.textContent =
      session.mode === "retry" ? "Wrong-Bank Retry Complete" : "Quiz Complete";
    els.resultsPercentage.textContent = `${pct}%`;
    els.resultsCorrectCount.textContent = String(correctCount);
    els.resultsWrongCount.textContent = String(missedQuestions.length);
    els.resultsBankNote.textContent = bankNote;

    els.resultsRetryWrongBtn.classList.toggle("hidden", missedQuestions.length === 0);
    els.resultsRetryWrongBtn.onclick = () => {
      startQuizSession({
        subjectId: session.subjectId,
        title: `${session.title} (Retry Wrong)`,
        rawQuestions: missedQuestions.map((m) => ({
          q: m.q,
          o: m.originalO,
          ...(typeof m.e === "string" ? { e: m.e } : {}),
          ...(Object.prototype.hasOwnProperty.call(m, "t") ? { t: m.t } : {})
        })),
        mode: "practice"
      });
    };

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
      yours.textContent = `Your answer: ${m.selectedAnswer}`;

      const exact = document.createElement("div");
      exact.className = "ans-correct";
      exact.textContent = `Exact answer: ${m.correctAnswer}`;

      ansWrap.append(yours, exact);
      card.append(qEl, ansWrap);
      const explanation = createExplanationElement(m.e, "missed-explanation");
      if (explanation) card.appendChild(explanation);
      els.missedList.appendChild(card);
    }
  }

  // Modals
  function openModal(modalEl) {
    modalEl.classList.remove("hidden");
  }

  function closeModal(modalEl) {
    modalEl.classList.add("hidden");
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
    document.getElementById("back-to-home-btn").addEventListener("click", renderHome);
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
    els.linkAutoBackupBtn.addEventListener("click", linkAutoBackupFile);
    document.addEventListener("keydown", handlePlayerKeydown);

    els.themeToggleBtn.addEventListener("click", () => {
      applyTheme(state.theme === "dark" ? "light" : "dark");
    });

    // Close modal buttons
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-close-modal");
        closeModal(document.getElementById(id));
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

      const newSubj = {
        id: generateId("subj"),
        name,
        createdAt: Date.now(),
        quizzes: [],
        wrongBank: [],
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
        closeModal(els.modalPendingQuiz);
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
        targetSubject = {
          id: generateId("subj"),
          name: newName,
          createdAt: Date.now(),
          quizzes: [],
          wrongBank: [],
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

      const newQuiz = {
        id: generateId("quiz"),
        title: quizTitle,
        createdAt: Date.now(),
        questions
      };

      targetSubject.quizzes.unshift(newQuiz);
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

      startQuizSession({
        subjectId: targetSubject.id,
        title: newQuiz.title,
        rawQuestions: newQuiz.questions,
        mode: "normal"
      });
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
      subj.quizzes.unshift({
        id: generateId("quiz"),
        title,
        createdAt: Date.now(),
        questions: parsed
      });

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
      if (state.session && state.session.currentIndex > 0) {
        state.session.currentIndex--;
        persistSession();
        renderPlayer();
      }
    });

    els.nextQuestionBtn.addEventListener("click", () => {
      if (!state.session) return;
      const isLast = state.session.currentIndex === state.session.questions.length - 1;
      if (isLast) {
        finishQuizSession();
      } else {
        state.session.currentIndex++;
        persistSession();
        renderPlayer();
      }
    });

    document.getElementById("exit-quiz-btn").addEventListener("click", () => {
      renderSubject();
    });

    document.getElementById("results-back-subject-btn").addEventListener("click", () => {
      state.session = null;
      renderSubject();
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

        if (mode === "replace") {
          state.subjects = importedSubjects.map((s) => ({
            id: s.id || generateId("subj"),
            name: s.name,
            createdAt: s.createdAt || Date.now(),
            quizzes: s.quizzes || [],
            wrongBank: (s.wrongBank || []).map(normalizeWrongBankItem),
            topicStats: s.topicStats || {}
          }));
        } else {
          const byId = new Map(state.subjects.map((s) => [s.id, s]));
          for (const incoming of importedSubjects) {
            if (incoming.id && byId.has(incoming.id)) {
              const target = byId.get(incoming.id);
              const existingQuizIds = new Set(target.quizzes.map((q) => q.id));
              for (const q of incoming.quizzes || []) {
                if (!existingQuizIds.has(q.id)) target.quizzes.push(q);
              }
              if (!Array.isArray(target.wrongBank)) target.wrongBank = [];
              const existingWrong = new Set(target.wrongBank.map(getWrongBankQuestionId));
              for (const w of incoming.wrongBank || []) {
                const questionId = getWrongBankQuestionId(w);
                if (!existingWrong.has(questionId)) {
                  target.wrongBank.push(normalizeWrongBankItem(w));
                  existingWrong.add(questionId);
                }
              }
              if (!target.topicStats || typeof target.topicStats !== "object") target.topicStats = {};
              for (const [topic, stats] of Object.entries(incoming.topicStats || {})) {
                if (!target.topicStats[topic]) target.topicStats[topic] = stats;
              }
            } else {
              state.subjects.push({
                id: incoming.id || generateId("subj"),
                name: incoming.name,
                createdAt: incoming.createdAt || Date.now(),
                quizzes: incoming.quizzes || [],
                wrongBank: (incoming.wrongBank || []).map(normalizeWrongBankItem),
                topicStats: incoming.topicStats || {}
              });
            }
          }
        }

        state.subjects = state.subjects.map(normalizeSubject);
        await saveSubjects();
        if (
          importedSession && Array.isArray(importedSession.questions) &&
          state.subjects.some((subject) => subject.id === importedSession.subjectId)
        ) {
          state.session = importedSession;
          await saveActiveSession();
        }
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
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local") return;
      if (changes[STORAGE_KEYS.PENDING_QUIZ]?.newValue) {
        state.pendingQuiz = changes[STORAGE_KEYS.PENDING_QUIZ].newValue;
        openPendingQuizModal();
      }
    });
  }

  // Initialize
  async function init() {
    await loadStorage();
    applyTheme(state.theme);
    bindEvents();
    renderHome();
    setInterval(refreshDueCounts, 60_000);
    if (state.pendingQuiz) {
      openPendingQuizModal();
    }
  }

  init();
})();
