/**
 * QuizForge Content Script for Google AI Studio (https://aistudio.google.com/*)
 * 1. Injects a collapsible floating Prompt Injector Toolbar.
 * 2. Watches model responses with MutationObserver for valid {q, o} quiz JSON arrays.
 * 3. Injects an "Open in QuizForge" button to save pendingQuiz and open quizforge.html.
 */

(() => {
  if (window.__quizForgeInjected) return;
  window.__quizForgeInjected = true;

  const TOOLBAR_ID = "quizforge-toolbar";
  const parseQuizJson = globalThis.QuizForgeParser.parseQuizJson;
  const SUBJECTS_STORAGE_KEY = "subjects";
  const SELECTED_SUBJECT_STORAGE_KEY = "lastSelectedSubjectId";
  let savedSubjects = [];
  let selectedSubjectId = "";

  function storageSet(values) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.set(values, () => {
        const error = chrome.runtime.lastError;
        if (error) reject(new Error(error.message));
        else resolve();
      });
    });
  }

  function saveSelectedSubject(subjectId) {
    if (subjectId) {
      storageSet({ [SELECTED_SUBJECT_STORAGE_KEY]: subjectId }).catch((error) => {
        console.error("Unable to save selected QuizForge subject:", error);
      });
    }
  }

  function isOralBiologySubject(subject) {
    return Boolean(subject?.name && /oral\s*bio/i.test(subject.name));
  }

  function buildQuizPrompt(questionCount, includeTrueFalse) {
    const n = Math.max(5, Math.min(60, Number(questionCount) || 35));
    const tfRule = includeTrueFalse
      ? "Mix ~70% 4-option multiple choice and ~30% True/False questions."
      : "All questions must be 4-option multiple choice.";

    return `I am a university professor writing an exam for my students. From the attached lecture file, create exactly ${n} high-difficulty questions. Rules: professional academic/university exam style focusing on deep understanding and 'between the lines' details. Use ONLY the provided slides; strictly no external information or internet data. Clear, simple, uncomplicated English. No explanations or definitions in parentheses. Do not ask about small text inside diagrams. Shuffle the questions; do NOT follow the slide order. ${tfRule} Answers must be extremely concise (maximum 5-8 words) and copied verbatim as stated in the lecture, with no paraphrasing. Include "t" as the lecture section or heading (maximum 6 words). Output ONLY a raw valid JSON array with no extra text: [{"q": "question text", "o": ["exact correct answer", "plausible distractor 1", "plausible distractor 2", "plausible distractor 3"], "t": "Lecture heading"}] (for True/False use 2 options in "o" with the correct one first).`;
  }

  function buildOralBiologyPrompt(questionCount) {
    const n = Math.max(5, Math.min(60, Number(questionCount) || 30));
    const mcqCount = Math.round(n * (2 / 3));
    const tfCount = n - mcqCount;

    return `You are a university examiner in a Faculty of Dentistry writing an Oral Biology exam in the exact style of one specific doctor. Generate a quiz from the attached lecture(s).

OUTPUT
- Generate exactly ${n} questions = ${mcqCount} MCQ (4 options) + ${tfCount} True/False (True, False).
- Shuffle: never follow slide order. If several lectures are attached, mix them and give each lecture a fair share of questions.
- Explanation per question ("e"): max 2 short lines = lecture heading + the trap used.
- Output ONLY a raw valid JSON array immediately with no intro, no meta-talk, and no markdown outside the JSON: [{"q": "question text", "o": ["correct answer", "distractor 1", "distractor 2", "distractor 3"], "e": "Lecture heading + trap used (max 2 short lines)", "t": "Lecture section or heading (max 6 words)"}] (for True/False use 2 options in "o" with the correct one first).

SCOPE
- Use ONLY the attached lecture(s) for facts, correct answers and distractors. No outside information, even if you know it is true.
- Cover every section of every lecture. If a lecture has clinical or applied pages (clinical considerations, disorders, correlations), at least 25% of its questions come from them.
- Focus on bold, colored and headline text, on lists, functions, and on comparisons between similar structures, cells, stages, types or layers. Ignore small text inside diagrams and images.
- Use numbers, ages, weeks or sizes only when they are bold or highlighted.
- If a past exam is attached, copy its style and reuse its tested facts with new wording and new distractors, but only where the lecture covers the same topic.

DIFFICULTY
Medium. No obscure trivia. The challenge is telling similar things apart, not memorizing tiny details. Clear, simple academic English like a real university exam.

MCQ TYPES (mix them)
1. Stage/timing: "At which stage/phase/age does X occur, appear, change or get disturbed?"
2. Sequence: "Which occurs first / next / last?"
3. Identify the structure, cell, tissue or type from its function or description.
4. Composition: "X is composed of which cells/layers/components?" with pair options.
5. Origin/derivative: "Which structures develop from X?" / "What is the origin of Y?"
6. Discrimination: "Which describes X in stage/type/condition Y?" where every option is a TRUE feature of a different structure, stage or type from the lecture and only one fits.
7. Short clinical scenario (a patient or a defect) -> ask for the cause, the disturbed stage or the structure involved.
8. Location/direction: inner/outer, proximal/distal, superficial/deep, coronal/apical, buccal/lingual.
9. Function: "What is the function of X?" / "Which is responsible for Y?"

DISTRACTOR RULES
- All options are real terms from the lecture(s), plausible, similar in length and grammar. No "all/none of the above". No definitions or explanations in parentheses.
- Build wrong options only from the lecture itself, using: a one-word swap (inner/outer, increase/decrease, proximal/distal, before/after, early/late, partial/complete, primary/secondary, organic/inorganic, cause/effect); a look-alike structure from the same lecture; a TRUE fact that belongs to a different stage, layer, cell or type.
- The correct answer must be supported by a lecture sentence. It may be lightly reworded or reversed (ask for the cause instead of the effect). Answer length is free (2-15 words).
- Balance the position of the correct option.

TRUE/FALSE RULES
- About 50% False.
- False = a true lecture sentence with ONE key word changed (subtle, same structure), or the right fact attached to the wrong structure/stage. True = near-verbatim from the lecture.
- One idea per statement. Absolute words (must, only, entire, all, always, easily) mostly in false statements. No double negatives.

SELF-CHECK BEFORE OUTPUT
- Exactly one option is correct according to the lecture, and every other option is clearly wrong according to the lecture.
- The answer cannot be guessed from option length or wording.
- Delete any question that needs outside knowledge.`;
  }

  function setCountForSubject(subjectId) {
    const subject = savedSubjects.find((item) => item.id === subjectId);
    const countInput = document.getElementById("qf-question-count");
    if (countInput) countInput.value = isOralBiologySubject(subject) ? "30" : "35";
  }

  function syncToolbarSubjects(subjects = savedSubjects, preferredId = selectedSubjectId, persist = true) {
    savedSubjects = Array.isArray(subjects) ? subjects.filter((item) => item && typeof item.id === "string") : [];
    const subjectSelect = document.getElementById("qf-subject-select");
    if (!subjectSelect) return;

    const previousId = selectedSubjectId;
    subjectSelect.innerHTML = "";
    if (savedSubjects.length === 0) {
      const emptyOption = document.createElement("option");
      emptyOption.value = "";
      emptyOption.textContent = "No saved subjects";
      subjectSelect.appendChild(emptyOption);
      selectedSubjectId = "";
    } else {
      savedSubjects.forEach((subject) => {
        const option = document.createElement("option");
        option.value = subject.id;
        option.textContent = subject.name || "Untitled subject";
        subjectSelect.appendChild(option);
      });
      const nextId = savedSubjects.some((subject) => subject.id === preferredId)
        ? preferredId
        : savedSubjects[0].id;
      selectedSubjectId = nextId;
      subjectSelect.value = nextId;
    }

    if (selectedSubjectId !== previousId || !document.getElementById("qf-question-count").dataset.subjectInitialized) {
      setCountForSubject(selectedSubjectId);
      document.getElementById("qf-question-count").dataset.subjectInitialized = "true";
    }

    if (persist && selectedSubjectId) {
      saveSelectedSubject(selectedSubjectId);
    }
  }

  function loadSavedSubjects() {
    chrome.storage.local.get([SUBJECTS_STORAGE_KEY, SELECTED_SUBJECT_STORAGE_KEY], (data) => {
      syncToolbarSubjects(data[SUBJECTS_STORAGE_KEY], data[SELECTED_SUBJECT_STORAGE_KEY] || "");
    });
  }

  function isElementVisible(el) {
    if (!el || el.disabled) return false;
    if (el.closest(`#${TOOLBAR_ID}`)) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 40 || rect.height < 18) return false;
    const style = window.getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0";
  }

  function findPromptInput() {
    const preferredSelectors = [
      'ms-prompt-input-wrapper textarea',
      'ms-autosize-textarea textarea',
      'textarea[aria-label*="Type" i]',
      'textarea[aria-label*="prompt" i]',
      'textarea[placeholder]',
      'div[contenteditable="true"][role="textbox"]',
      'textarea',
      '[contenteditable="true"]'
    ];

    for (const selector of preferredSelectors) {
      const candidates = Array.from(document.querySelectorAll(selector)).filter(isElementVisible);
      if (candidates.length > 0) {
        // Prefer the widest/lowest visible prompt input on screen
        candidates.sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width);
        return candidates[0];
      }
    }
    return null;
  }

  function insertTextIntoElement(el, text) {
    el.focus();

    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
      const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const valueSetter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
      if (valueSetter) {
        valueSetter.call(el, text);
      } else {
        el.value = text;
      }
      el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    }

    if (el.isContentEditable) {
      try {
        document.execCommand("selectAll", false, null);
        const inserted = document.execCommand("insertText", false, text);
        if (!inserted) {
          el.textContent = text;
        }
      } catch {
        el.textContent = text;
      }
      el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    }

    return false;
  }

  function injectToolbar() {
    if (document.getElementById(TOOLBAR_ID)) return;

    const toolbar = document.createElement("aside");
    toolbar.id = TOOLBAR_ID;
    toolbar.setAttribute("aria-label", "QuizForge Toolbar");

    toolbar.innerHTML = `
      <div class="qf-tb-header">
        <div class="qf-tb-brand">
          <span class="qf-tb-dot"></span>
          <span>QuizForge</span>
        </div>
        <button type="button" class="qf-tb-toggle" title="Collapse/Expand" aria-label="Toggle QuizForge toolbar">−</button>
      </div>
      <div class="qf-tb-body">
        <div class="qf-tb-row qf-tb-subject-row">
          <label for="qf-subject-select">Subject</label>
          <select id="qf-subject-select" class="qf-tb-select" aria-label="Quiz subject">
            <option value="">Loading subjects…</option>
          </select>
        </div>
        <div class="qf-tb-row">
          <label for="qf-question-count">Questions (5–60)</label>
          <input id="qf-question-count" class="qf-tb-input" type="number" min="5" max="60" value="35" />
        </div>
        <label class="qf-tb-check-label">
          <input id="qf-include-tf" type="checkbox" />
          <span>Include ~30% True/False</span>
        </label>
        <button type="button" id="qf-insert-btn" class="qf-tb-btn">Insert Quiz Prompt</button>
        <button type="button" id="qf-open-last-btn" class="qf-tb-btn qf-tb-btn-secondary">Open Last Quiz</button>
        <div id="qf-tb-status" class="qf-tb-status" role="status" aria-live="polite"></div>
      </div>
    `;

    document.body.appendChild(toolbar);

    const toggleBtn = toolbar.querySelector(".qf-tb-toggle");
    const countInput = toolbar.querySelector("#qf-question-count");
    const subjectSelect = toolbar.querySelector("#qf-subject-select");
    const tfCheckbox = toolbar.querySelector("#qf-include-tf");
    const insertBtn = toolbar.querySelector("#qf-insert-btn");
    const openLastBtn = toolbar.querySelector("#qf-open-last-btn");
    const statusEl = toolbar.querySelector("#qf-tb-status");

    let statusTimer = null;
    function setStatus(msg, type = "") {
      statusEl.textContent = msg;
      statusEl.className = "qf-tb-status" + (type ? ` ${type}` : "");
      if (statusTimer) clearTimeout(statusTimer);
      if (msg) {
        statusTimer = setTimeout(() => {
          statusEl.textContent = "";
          statusEl.className = "qf-tb-status";
        }, 4000);
      }
    }

    toggleBtn.addEventListener("click", () => {
      const collapsed = toolbar.classList.toggle("qf-collapsed");
      toggleBtn.textContent = collapsed ? "+" : "−";
    });

    countInput.addEventListener("blur", () => {
      const val = Math.max(5, Math.min(60, Number(countInput.value) || 35));
      countInput.value = String(val);
    });

    subjectSelect.addEventListener("change", () => {
      selectedSubjectId = subjectSelect.value;
      setCountForSubject(selectedSubjectId);
      saveSelectedSubject(selectedSubjectId);
    });

    insertBtn.addEventListener("click", () => {
      const n = Math.max(5, Math.min(60, Number(countInput.value) || 35));
      countInput.value = String(n);
      const includeTF = tfCheckbox.checked;
      const selectedSubject = savedSubjects.find((subject) => subject.id === selectedSubjectId);
      const promptText = isOralBiologySubject(selectedSubject)
        ? buildOralBiologyPrompt(n)
        : buildQuizPrompt(n, includeTF);

      const target = findPromptInput();
      if (!target) {
        setStatus("Prompt box not found. Click the chat input first.", "qf-err");
        return;
      }

      const ok = insertTextIntoElement(target, promptText);
      if (ok) {
        setStatus(`Inserted ${n}-question ${isOralBiologySubject(selectedSubject) ? "Oral Biology " : ""}prompt${includeTF && !isOralBiologySubject(selectedSubject) ? " (with T/F)" : ""}.`, "qf-ok");
      } else {
        setStatus("Unable to insert into prompt box.", "qf-err");
      }
    });

    openLastBtn.addEventListener("click", async () => {
      const latestQuiz = findLatestVisibleQuiz();
      if (!latestQuiz) {
        setStatus("No valid quiz JSON found in this chat.", "qf-err");
        return;
      }

      try {
        await saveAndOpenQuiz(latestQuiz);
        setStatus(`Opening quiz with ${latestQuiz.length} questions.`, "qf-ok");
      } catch (error) {
        console.error("Unable to open the latest QuizForge quiz:", error);
        setStatus("Unable to open the quiz. Please try again.", "qf-err");
      }
    });
  }

  const TURN_SELECTORS = 'ms-chat-turn, [data-turn-role], .chat-turn-container, [data-message-author-role="assistant"], [data-role="assistant"], .model-prompt-container, ms-cmark-node';
  const ACTION_CONTROL_RE = /copy|content_copy|thumb[_\s-]*up|thumb[_\s-]*down|thumbs?\s+(?:up|down)|good response|bad response|upvote|downvote|like|dislike/i;
  const USER_PROMPT_RE = /(?:You are a university professor\b|I am a university professor writing an exam\b|You are a university examiner in a Faculty of Dentistry\b|Generate exactly\s+\d+\s+high-difficulty questions\b|Generate a quiz from (?:the )?attached lecture)/i;
  const INJECTED_SELECTOR = '[data-qf-injected="true"]';

  function getComposedParent(node) {
    if (node?.parentElement) return node.parentElement;
    const root = node?.getRootNode?.();
    return root?.host || null;
  }

  function composedClosest(node, selector) {
    for (let current = node?.nodeType === Node.ELEMENT_NODE ? node : getComposedParent(node); current; current = getComposedParent(current)) {
      if (current.matches?.(selector)) return current;
    }
    return null;
  }

  function queryAllDeep(root, selector) {
    const matches = [];
    const seen = new Set();
    const visit = (node) => {
      if (node?.nodeType === Node.ELEMENT_NODE && node.matches(selector) && !seen.has(node)) {
        seen.add(node);
        matches.push(node);
      }
      if (node?.nodeType === Node.ELEMENT_NODE && node.shadowRoot) visit(node.shadowRoot);
      for (const child of node?.childNodes || []) visit(child);
    };
    visit(root);
    return matches;
  }

  function isDeepElementVisible(element) {
    for (let current = element; current; current = getComposedParent(current)) {
      if (current.nodeType !== Node.ELEMENT_NODE) continue;
      if (current.hidden || current.getAttribute("aria-hidden") === "true") return false;
      const style = window.getComputedStyle(current);
      if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse" || style.opacity === "0") return false;
    }
    return true;
  }

  function getDeepText(root) {
    let text = "";
    const assignedNodes = new Set();
    const appendBlockBreak = () => {
      if (text && !/[\s]$/.test(text)) text += "\n";
    };
    const visit = (node) => {
      if (node?.nodeType === Node.TEXT_NODE) {
        text += node.nodeValue || "";
        return;
      }
      if (node?.nodeType === Node.ELEMENT_NODE) {
        if (!isDeepElementVisible(node) || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(node.tagName)) return;
        const style = window.getComputedStyle(node);
        const isBlock = /^(block|flow-root|flex|grid|table|table-row|table-cell|list-item)/.test(style.display);
        if (isBlock) appendBlockBreak();

        if (node.localName === "slot") {
          const assigned = node.assignedNodes({ flatten: true });
          if (assigned.length) {
            assigned.forEach((assignedNode) => {
              assignedNodes.add(assignedNode);
              visit(assignedNode);
            });
          } else {
            node.childNodes.forEach(visit);
          }
        } else if (node.shadowRoot) {
          node.shadowRoot.childNodes.forEach(visit);
        } else {
          node.childNodes.forEach((child) => {
            if (!assignedNodes.has(child)) visit(child);
          });
        }

        if (isBlock) appendBlockBreak();
        return;
      }
      if (node?.nodeType === Node.DOCUMENT_NODE || node?.nodeType === Node.DOCUMENT_FRAGMENT_NODE) {
        node.childNodes.forEach(visit);
      }
    };
    visit(root);
    return text.trim();
  }

  function parseContainerQuiz(container) {
    const text = getDeepText(container);
    if (!text.includes('"q"') || !text.includes('"o"')) return null;
    return parseQuizJson(text);
  }

  function isUserTurn(turn) {
    if (!turn) return true;
    if (composedClosest(turn, '[data-turn-role="user"], [data-message-author-role="user"], [data-role="user"]')) return true;

    const text = getDeepText(turn);
    // A valid quiz wins over prompt-like words inside question text.
    if (parseQuizJson(text)) return false;
    return USER_PROMPT_RE.test(text);
  }

  function getActionControls(root) {
    const elements = queryAllDeep(root, 'button, [role="button"], mat-icon');
    const controls = new Set();
    for (const element of elements) {
      const label = [
        element.getAttribute("aria-label") || "",
        element.getAttribute("title") || "",
        getDeepText(element)
      ].join(" ");
      if (!ACTION_CONTROL_RE.test(label)) continue;
      const button = composedClosest(element, 'button, [role="button"]');
      controls.add(button || element);
    }
    return Array.from(controls);
  }

  function getResponseContainers() {
    const containers = new Set(queryAllDeep(document, TURN_SELECTORS));
    const actionElements = queryAllDeep(document, 'button, [role="button"], mat-icon')
      .filter((element) => ACTION_CONTROL_RE.test([
        element.getAttribute("aria-label") || "",
        element.getAttribute("title") || "",
        getDeepText(element)
      ].join(" ")));

    for (const action of actionElements) {
      let ancestor = getComposedParent(action);
      for (let depth = 0; ancestor && depth < 10 && ancestor !== document.body; depth += 1, ancestor = getComposedParent(ancestor)) {
        if (ancestor.matches?.(TURN_SELECTORS)) {
          containers.add(ancestor);
          break;
        }
        if (!isUserTurn(ancestor) && parseContainerQuiz(ancestor)) {
          containers.add(ancestor);
          break;
        }
      }
    }

    return Array.from(containers)
      .filter((turn) => !isUserTurn(turn))
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
  }

  function isVisibleResponse(container) {
    if (!container || !container.isConnected || isUserTurn(container) || !isDeepElementVisible(container)) return false;
    const rect = container.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function findLatestVisibleQuiz() {
    const containers = getResponseContainers();
    for (let index = containers.length - 1; index >= 0; index -= 1) {
      const container = containers[index];
      if (!isVisibleResponse(container)) continue;
      const parsed = parseContainerQuiz(container);
      if (parsed) return parsed;
    }
    return null;
  }

  function saveAndOpenQuiz(questions) {
    return storageSet({
      pendingQuiz: {
        questions,
        createdAt: Date.now(),
        source: "aistudio",
        preselectedSubjectId: selectedSubjectId || null
      }
    }).then(() => new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ type: "OPEN_QUIZFORGE" }, () => {
        const error = chrome.runtime.lastError;
        if (error) reject(new Error(error.message));
        else resolve();
      });
    }));
  }

  function findActionBar(container) {
    const controls = getActionControls(container);
    if (controls.length < 2) return null;
    let ancestor = getComposedParent(controls[0]);
    for (let depth = 0; ancestor && depth < 10 && ancestor !== container; depth += 1, ancestor = getComposedParent(ancestor)) {
      const containedControls = getActionControls(ancestor);
      if (containedControls.length >= 2 && controls.every((control) => {
        for (let current = control; current; current = getComposedParent(current)) {
          if (current === ancestor) return true;
          if (current === container) break;
        }
        return false;
      })) return ancestor;
    }
    return null;
  }

  function styleShadowLaunchButton(button) {
    Object.assign(button.style, {
      minHeight: "32px",
      margin: "0 0 0 8px",
      padding: "6px 10px",
      border: "1px solid #0099ff",
      borderRadius: "7px",
      background: "#0099ff",
      color: "#ffffff",
      font: "600 12px Roboto, Arial, sans-serif",
      whiteSpace: "nowrap",
      cursor: "pointer"
    });
  }

  function makeLaunchButton(container, parsed) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "qf-launch-btn qf-launch-inline";
    button.textContent = "Open in QuizForge";
    button.setAttribute("data-qf-injected", "true");
    button.addEventListener("click", () => {
      const freshParsed = parseContainerQuiz(container) || parsed;
      saveAndOpenQuiz(freshParsed).catch((error) => {
        console.error("Unable to save pending QuizForge quiz:", error);
      });
    });
    return button;
  }

  function appendFallbackLaunch(container, button) {
    const wrap = document.createElement("div");
    wrap.className = "qf-launch-wrap";
    wrap.setAttribute("data-qf-injected", "true");
    wrap.appendChild(button);

    const root = container.shadowRoot || container;
    if (root instanceof ShadowRoot || root.getRootNode() instanceof ShadowRoot) {
      Object.assign(wrap.style, {
        display: "flex",
        alignItems: "center",
        marginTop: "12px",
        padding: "8px",
        border: "1px solid #2e323b",
        borderRadius: "9px",
        background: "#1b1d22"
      });
      styleShadowLaunchButton(button);
    }
    root.appendChild(wrap);
  }

  function scanResponsesForQuizJson() {
    const containers = getResponseContainers();
    for (const container of containers) {
      if (queryAllDeep(container, INJECTED_SELECTOR).length || composedClosest(getComposedParent(container), INJECTED_SELECTOR)) continue;
      const containingTurn = composedClosest(getComposedParent(container), TURN_SELECTORS);
      if (containingTurn && queryAllDeep(containingTurn, INJECTED_SELECTOR).length) continue;
      const parsed = parseContainerQuiz(container);
      if (!parsed) continue;

      const button = makeLaunchButton(container, parsed);
      const actionBar = findActionBar(container);
      if (actionBar) {
        if (actionBar.getRootNode() instanceof ShadowRoot) styleShadowLaunchButton(button);
        actionBar.appendChild(button);
      }
      else appendFallbackLaunch(container, button);
    }
  }

  function startObserver() {
    let debounceTimer = null;
    const observer = new MutationObserver(() => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        injectToolbar();
        scanResponsesForQuizJson();
      }, 450);
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });

    setInterval(() => {
      injectToolbar();
      scanResponsesForQuizJson();
    }, 2000);
  }

  // Initialize
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes[SUBJECTS_STORAGE_KEY]) {
      loadSavedSubjects();
    } else if (changes[SELECTED_SUBJECT_STORAGE_KEY]) {
      syncToolbarSubjects(savedSubjects, changes[SELECTED_SUBJECT_STORAGE_KEY].newValue || "", false);
    }
  });
  injectToolbar();
  loadSavedSubjects();
  scanResponsesForQuizJson();
  startObserver();
})();
