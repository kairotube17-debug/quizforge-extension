/**
 * QuizForge Content Script for Google AI Studio (https://aistudio.google.com/*)
 * 1. Injects a collapsible floating Prompt Injector Toolbar.
 * 2. Watches model responses with MutationObserver for valid {q, o} quiz JSON arrays.
 * 3. Injects a "🚀 Open in QuizForge" button to save pendingQuiz and open quizforge.html.
 */

(() => {
  if (window.__quizForgeInjected) return;
  window.__quizForgeInjected = true;

  const TOOLBAR_ID = "quizforge-toolbar";

  function buildQuizPrompt(questionCount, includeTrueFalse) {
    const n = Math.max(5, Math.min(60, Number(questionCount) || 35));
    const tfRule = includeTrueFalse
      ? "Mix ~70% 4-option multiple choice and ~30% True/False questions."
      : "All questions must be 4-option multiple choice.";

    return `I am a university professor writing an exam for my students. From the attached lecture file, create exactly ${n} high-difficulty questions. Rules: professional academic/university exam style focusing on deep understanding and 'between the lines' details. Use ONLY the provided slides; strictly no external information or internet data. Clear, simple, uncomplicated English. No explanations or definitions in parentheses. Do not ask about small text inside diagrams. Shuffle the questions; do NOT follow the slide order. ${tfRule} Answers must be extremely concise (maximum 5-8 words) and copied verbatim as stated in the lecture, with no paraphrasing. Output ONLY a raw valid JSON array with no extra text: [{"q": "question text", "o": ["exact correct answer", "plausible distractor 1", "plausible distractor 2", "plausible distractor 3"]}] (for True/False use 2 options in "o" with the correct one first).`;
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
        <div class="qf-tb-row">
          <label for="qf-question-count">Questions (5–60)</label>
          <input id="qf-question-count" class="qf-tb-input" type="number" min="5" max="60" value="35" />
        </div>
        <label class="qf-tb-check-label">
          <input id="qf-include-tf" type="checkbox" />
          <span>Include ~30% True/False</span>
        </label>
        <button type="button" id="qf-insert-btn" class="qf-tb-btn">Insert Quiz Prompt</button>
        <div id="qf-tb-status" class="qf-tb-status" role="status" aria-live="polite"></div>
      </div>
    `;

    document.body.appendChild(toolbar);

    const toggleBtn = toolbar.querySelector(".qf-tb-toggle");
    const countInput = toolbar.querySelector("#qf-question-count");
    const tfCheckbox = toolbar.querySelector("#qf-include-tf");
    const insertBtn = toolbar.querySelector("#qf-insert-btn");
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

    insertBtn.addEventListener("click", () => {
      const n = Math.max(5, Math.min(60, Number(countInput.value) || 35));
      countInput.value = String(n);
      const includeTF = tfCheckbox.checked;
      const promptText = buildQuizPrompt(n, includeTF);

      const target = findPromptInput();
      if (!target) {
        setStatus("Prompt box not found. Click the chat input first.", "qf-err");
        return;
      }

      const ok = insertTextIntoElement(target, promptText);
      if (ok) {
        setStatus(`Inserted ${n}-question prompt${includeTF ? " (with T/F)" : ""}.`, "qf-ok");
      } else {
        setStatus("Unable to insert into prompt box.", "qf-err");
      }
    });
  }

  /**
   * Leniently extract and validate a quiz JSON array from raw text.
   * Strips markdown code fences and any surrounding prose.
   */
  function parseQuizJson(rawText) {
    if (!rawText || typeof rawText !== "string") return null;

    let cleaned = rawText.trim();
    // Strip markdown code fences if present
    cleaned = cleaned.replace(/```(?:json)?\s*/gi, "").replace(/```/g, "").trim();

    const firstBracket = cleaned.indexOf("[");
    const lastBracket = cleaned.lastIndexOf("]");
    if (firstBracket === -1 || lastBracket === -1 || lastBracket <= firstBracket) {
      return null;
    }

    const slice = cleaned.slice(firstBracket, lastBracket + 1);
    const candidates = [
      slice,
      slice.replace(/,\s*([\]}])/g, "$1") // remove trailing commas
    ];

    for (const candidate of candidates) {
      try {
        const parsed = JSON.parse(candidate);
        if (!Array.isArray(parsed) || parsed.length === 0) continue;

        const valid = parsed.every(
          (item) =>
            item &&
            typeof item === "object" &&
            typeof item.q === "string" &&
            item.q.trim().length > 0 &&
            Array.isArray(item.o) &&
            item.o.length >= 2 &&
            item.o.every((opt) => typeof opt === "string" && opt.trim().length > 0)
        );
        if (!valid) continue;

        // Ignore the example template inside our own prompt
        const isPromptTemplate =
          parsed.length === 1 &&
          parsed[0].q.trim().toLowerCase() === "question text" &&
          parsed[0].o[0].trim().toLowerCase() === "exact correct answer";
        if (isPromptTemplate) continue;

        return parsed.map((item) => ({
          q: item.q.trim(),
          o: item.o.map((opt) => opt.trim())
        }));
      } catch {
        // Try next candidate
      }
    }

    return null;
  }

  function isUserTurn(el) {
    return Boolean(
      el.closest('[data-turn-role="user"]') ||
      el.closest(".user-prompt-container") ||
      el.closest("textarea") ||
      el.closest('[contenteditable="true"]') ||
      el.closest(`#${TOOLBAR_ID}`)
    );
  }

  function getResponseContainers() {
    const turnSelectors = [
      'ms-chat-turn[data-turn-role="model"]',
      ".model-prompt-container",
      "ms-chat-turn",
      "ms-cmark-node"
    ];

    for (const sel of turnSelectors) {
      const found = Array.from(document.querySelectorAll(sel));
      if (found.length > 0) {
        return found.filter((el) => !isUserTurn(el));
      }
    }

    // Fallback: look at <pre> blocks
    return Array.from(document.querySelectorAll("pre")).filter((el) => !isUserTurn(el));
  }

  function scanResponsesForQuizJson() {
    const containers = getResponseContainers();

    for (const container of containers) {
      // Avoid attaching inside nested children if a parent already has it
      if (container.querySelector(".qf-launch-wrap") || container.closest(".qf-launch-wrap")) {
        continue;
      }

      const text = container.innerText || container.textContent || "";
      if (!text.includes('"q"') || !text.includes('"o"')) continue;

      const parsed = parseQuizJson(text);
      if (!parsed) continue;

      // Also skip if a child already got a launch button
      const wrap = document.createElement("div");
      wrap.className = "qf-launch-wrap";
      wrap.innerHTML = `
        <span class="qf-launch-meta">QuizForge ready: <strong>${parsed.length}</strong> questions</span>
        <button type="button" class="qf-launch-btn">🚀 Open in QuizForge</button>
      `;

      const btn = wrap.querySelector(".qf-launch-btn");
      btn.addEventListener("click", () => {
        // Re-parse latest container text in case streaming finished after initial attach
        const freshText = container.innerText || container.textContent || "";
        const freshParsed = parseQuizJson(freshText) || parsed;

        chrome.storage.local.set(
          {
            pendingQuiz: {
              questions: freshParsed,
              createdAt: Date.now(),
              source: "aistudio"
            }
          },
          () => {
            chrome.runtime.sendMessage({ type: "OPEN_QUIZFORGE" });
          }
        );
      });

      container.appendChild(wrap);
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
  }

  // Initialize
  injectToolbar();
  scanResponsesForQuizJson();
  startObserver();
})();
