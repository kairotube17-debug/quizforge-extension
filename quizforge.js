/**
 * QuizForge Full-Page Web App Logic
 * Uses chrome.storage.local for subjects, quizzes, wrongBank, theme, and pendingQuiz.
 */

(() => {
  const parseQuizJson = globalThis.QuizForgeParser.parseQuizJson;
  const STORAGE_KEYS = {
    SUBJECTS: "subjects",
    THEME: "theme",
    PENDING_QUIZ: "pendingQuiz"
  };

  // App State
  let state = {
    subjects: [],
    theme: "dark",
    currentSubjectId: null,
    pendingQuiz: null,
    session: null // active quiz session
  };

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

    // Subject
    subjectViewTitle: document.getElementById("subject-view-title"),
    subjectViewMeta: document.getElementById("subject-view-meta"),
    wrongBankCountTitle: document.getElementById("wrong-bank-count-title"),
    retryBankBtn: document.getElementById("retry-bank-btn"),
    clearBankBtn: document.getElementById("clear-bank-btn"),
    quizzesList: document.getElementById("quizzes-list"),
    subjectEmptyState: document.getElementById("subject-empty-state"),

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
  function storageSet(values) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.set(values, () => {
        const error = chrome.runtime.lastError;
        if (error) reject(new Error(error.message));
        else resolve();
      });
    });
  }

  function loadStorage() {
    return new Promise((resolve) => {
      chrome.storage.local.get(
        [STORAGE_KEYS.SUBJECTS, STORAGE_KEYS.THEME, STORAGE_KEYS.PENDING_QUIZ],
        (data) => {
          state.subjects = Array.isArray(data.subjects) ? data.subjects : [];
          state.theme = data.theme === "light" ? "light" : "dark";
          state.pendingQuiz = data.pendingQuiz || null;
          resolve();
        }
      );
    });
  }

  function saveSubjects() {
    return storageSet({ [STORAGE_KEYS.SUBJECTS]: state.subjects });
  }

  function clearPendingQuiz() {
    return new Promise((resolve, reject) => {
      chrome.storage.local.remove(STORAGE_KEYS.PENDING_QUIZ, () => {
        const error = chrome.runtime.lastError;
        if (error) {
          reject(new Error(error.message));
          return;
        }
        state.pendingQuiz = null;
        resolve();
      });
    });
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

    els.subjectsGrid.innerHTML = "";
    if (state.subjects.length === 0) {
      els.homeEmptyState.classList.remove("hidden");
      return;
    }
    els.homeEmptyState.classList.add("hidden");

    for (const subj of state.subjects) {
      const quizCount = (subj.quizzes || []).length;
      const wrongCount = (subj.wrongBank || []).length;

      const card = document.createElement("div");
      card.className = "glass-card subject-card";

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

      stats.append(quizPill, wrongPill);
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

  // Open & Render Subject View
  function openSubject(subjectId) {
    state.currentSubjectId = subjectId;
    renderSubject();
  }

  function renderSubject() {
    const subj = getCurrentSubject();
    if (!subj) {
      renderHome();
      return;
    }
    showView("subject");

    const quizzes = subj.quizzes || [];
    const wrongBank = subj.wrongBank || [];

    els.subjectViewTitle.textContent = subj.name;
    els.subjectViewMeta.textContent = `${quizzes.length} saved ${quizzes.length === 1 ? "quiz" : "quizzes"}`;

    els.wrongBankCountTitle.textContent = `${wrongBank.length} ${wrongBank.length === 1 ? "Question" : "Questions"} to Review`;
    els.retryBankBtn.disabled = wrongBank.length === 0;

    // Reset Clear Bank button cleanly
    const newClearBtn = els.clearBankBtn.cloneNode(true);
    els.clearBankBtn.replaceWith(newClearBtn);
    els.clearBankBtn = newClearBtn;
    els.clearBankBtn.disabled = wrongBank.length === 0;
    els.clearBankBtn.className = "btn btn-danger-outline";
    setupTwoTapDelete(els.clearBankBtn, "Clear Bank", "Tap again to clear", async () => {
      subj.wrongBank = [];
      await saveSubjects();
      renderSubject();
      showToast("Wrong-Answer Bank cleared.");
    });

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
    const shuffledQuestions = shuffleArray(rawQuestions).map((item) => {
      const correctAnswer = item.o[0];
      const shuffledOptions = shuffleArray(item.o);
      return {
        q: item.q,
        ...(typeof item.e === "string" ? { e: item.e } : {}),
        ...(Object.prototype.hasOwnProperty.call(item, "t") ? { t: item.t } : {}),
        originalO: item.o,
        correctAnswer,
        options: shuffledOptions,
        selectedAnswer: null,
        isCorrect: null
      };
    });

    state.currentSubjectId = subjectId;
    state.session = {
      subjectId,
      title,
      mode, // "normal" | "retry"
      questions: shuffledQuestions,
      currentIndex: 0
    };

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
          renderPlayer();
        });
      }

      els.optionsContainer.appendChild(btn);
    });

    els.prevQuestionBtn.disabled = idx === 0;
    els.nextQuestionBtn.disabled = !answered;
    els.nextQuestionBtn.textContent = idx === total - 1 ? "Finish Quiz ✓" : "Next →";
  }

  async function finishQuizSession() {
    const session = state.session;
    if (!session) return;

    const subj = state.subjects.find((s) => s.id === session.subjectId);
    const total = session.questions.length;
    const correctQuestions = session.questions.filter((q) => q.isCorrect);
    const missedQuestions = session.questions.filter((q) => !q.isCorrect);

    let bankNote = "";
    if (subj) {
      if (!Array.isArray(subj.wrongBank)) subj.wrongBank = [];

      if (session.mode === "normal") {
        // Add missed questions to wrongBank, deduplicated by question and options
        const existingByQuestion = new Map(
          subj.wrongBank.map((item) => [getWrongBankQuestionId(item), item])
        );
        let added = 0;
        for (const m of missedQuestions) {
          const questionId = getWrongBankQuestionId({ q: m.q, o: m.originalO });
          const existing = existingByQuestion.get(questionId);
          if (!existing) {
            const wrongItem = {
              q: m.q,
              o: m.originalO,
              ...(typeof m.e === "string" ? { e: m.e } : {}),
              ...(Object.prototype.hasOwnProperty.call(m, "t") ? { t: m.t } : {})
            };
            subj.wrongBank.push(wrongItem);
            existingByQuestion.set(questionId, wrongItem);
            added++;
          } else if (typeof m.e === "string" && typeof existing.e !== "string") {
            existing.e = m.e;
          }
        }
        bankNote =
          missedQuestions.length > 0
            ? `${added} new missed ${added === 1 ? "question" : "questions"} added to Wrong-Answer Bank.`
            : "Perfect score! No questions added to Wrong-Answer Bank.";
      } else if (session.mode === "retry") {
        // Retry mode: remove questions answered correctly, keep the rest
        const correctSet = new Set(
          correctQuestions.map((question) =>
            getWrongBankQuestionId({ q: question.q, o: question.originalO })
          )
        );
        subj.wrongBank = subj.wrongBank.filter((item) => !correctSet.has(getWrongBankQuestionId(item)));
        bankNote = `Removed ${correctQuestions.length} mastered ${correctQuestions.length === 1 ? "question" : "questions"} from Wrong-Answer Bank. ${subj.wrongBank.length} remaining.`;
      } else {
        bankNote = "Practice complete. Wrong-Answer Bank unchanged.";
      }
      if (session.mode !== "practice") {
        await saveSubjects();
      }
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

  // Event Listeners
  function bindEvents() {
    document.getElementById("brand-home-btn").addEventListener("click", renderHome);
    document.getElementById("back-to-home-btn").addEventListener("click", renderHome);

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
        wrongBank: []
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
          wrongBank: []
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
        renderPlayer();
      }
    });

    document.getElementById("exit-quiz-btn").addEventListener("click", () => {
      state.session = null;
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
      const payload = {
        app: "QuizForge",
        exportedAt: new Date().toISOString(),
        version: 1,
        subjects: state.subjects
      };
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
            wrongBank: s.wrongBank || []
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
                  target.wrongBank.push(w);
                  existingWrong.add(questionId);
                }
              }
            } else {
              state.subjects.push({
                id: incoming.id || generateId("subj"),
                name: incoming.name,
                createdAt: incoming.createdAt || Date.now(),
                quizzes: incoming.quizzes || [],
                wrongBank: incoming.wrongBank || []
              });
            }
          }
        }

        await saveSubjects();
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
    if (state.pendingQuiz) {
      openPendingQuizModal();
    }
  }

  init();
})();
