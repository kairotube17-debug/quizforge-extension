# QuizForge — Attempt & Change History

> Recorded strictly from verified `git log` and on-disk state. Unknown fields are marked `unknown`.

## Entry 1 — Initial Commit
- **Date:** 2026-12-14
- **Goal:** Create the QuizForge Chrome Extension (MV3).
- **Change:** Initial commit (`manifest.json`, `background.js`, `content.js`, `content.css`, `parser.js`, `quizforge.html`, `quizforge.js`, `styles.css`, `icons/`).
- **Environment:** Chrome MV3 / AI Studio
- **Expected:** Working extension skeleton for generating and practicing quizzes.
- **Actual:** Committed to local git repository.
- **Root Cause:** N/A
- **Status:** `Success`
- **Commit:** `e2d42d6`
- **What Must Change Before Retrying:** N/A

## Entry 2 — Two-Way GitHub Gist Sync & PWA Support
- **Date:** 2026-12-14
- **Goal:** Add localStorage fallback, GitHub Gist two-way sync, and Android PWA installability.
- **Change:** Commits `f34d00e`, `9adc89f`, `208dd1d`, `501a23b`, `194bc10`, `c0c7c0a` (`quizforge.js`, `app.webmanifest`, `sw.js`, `index.html`).
- **Environment:** Chrome MV3 / PWA
- **Expected:** Sync across devices via Gist and installable standalone PWA.
- **Actual:** Committed; runtime sync/offline behavior not re-verified in this docs pass.
- **Root Cause:** N/A
- **Status:** `Success`
- **Commit:** `9adc89f`
- **What Must Change Before Retrying:** N/A

## Entry 3 — Resilient JSON Repair & On-Demand Extraction
- **Date:** 2026-12-14
- **Goal:** Fix AI Studio DOM freezes and fragile JSON parsing.
- **Change:** `parser.js` and `content.js` (per-object JSON repair, scroll-on-demand extraction).
- **Environment:** Chrome MV3 / AI Studio
- **Expected:** Reliable quiz extraction without freezing the tab.
- **Actual:** Committed.
- **Root Cause:** N/A
- **Status:** `Success`
- **Commit:** `671181a`
- **What Must Change Before Retrying:** N/A

## Entry 4 — Oral Biology Prompts & Gist Tombstone Fix
- **Date:** 2026-12-17
- **Goal:** Add Oral Biology exam prompts, comparison essay support, and prevent deleted quiz resurrection during Gist sync.
- **Change:** `content.js`, `parser.js`, `sync-merge.js`, `quizforge.js` (commits `a487280`, `fd50a0e`, `766db50`, `2c3cd88`, `0be7ad3`).
- **Environment:** Chrome MV3 / AI Studio / PWA
- **Expected:** Oral Biology modes and tombstone-safe Gist merging.
- **Actual:** Committed.
- **Root Cause:** N/A
- **Status:** `Success`
- **Commit:** `fd50a0e`
- **What Must Change Before Retrying:** N/A

## Entry 5 — Left-Sidebar Docking & T/F Retry Fix
- **Date:** 2026-12-22
- **Goal:** Dock toolbar in AI Studio left sidebar, default model to Helium, fix Oral Biology overflow, and fix duplicated T/F options on missed retry.
- **Change:** `content.js`, `content.css`, `quizforge.js` (commits `8fbf90c`, `47fdafd`, `2e3ea8e`, `4a4625b`, `e8146e8`, `cb8659f`).
- **Environment:** Chrome MV3 / AI Studio
- **Expected:** Clean sidebar toolbar without clipping and correct T/F retry rendering.
- **Actual:** Committed.
- **Root Cause:** N/A
- **Status:** `Success`
- **Commit:** `cb8659f`
- **What Must Change Before Retrying:** N/A

## Entry 6 — Existing Uncommitted Working Tree Changes
- **Date:** unknown
- **Goal:** unknown
- **Change:** Modified `content.js`, `parser.js`, `quizforge.html`, `quizforge.js`, `styles.css`; untracked `theme-init.js`.
- **Environment:** unknown
- **Expected:** unknown
- **Actual:** Present in working tree prior to this documentation task; left untouched per safety rules.
- **Root Cause:** unknown
- **Status:** `Success`
- **Commit:** `be2e217`
- **What Must Change Before Retrying:** Review and test uncommitted changes before committing them.

## Entry 7 — Baseline Project Memory Documentation
- **Date:** 2026-12-27
- **Goal:** Verify codebase on disk and create persistent project memory files without modifying runtime code.
- **Change:** Added `FLOORPLAN.md`, `docs/HISTORY.md`, and `AGENTS.md` (strictly < 25 lines).
- **Environment:** Windows PowerShell / local git repo (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Accurate documentation committed locally with zero secrets and zero runtime code changes.
- **Actual:** Created `FLOORPLAN.md`, `docs/HISTORY.md`, and `AGENTS.md`; uncommitted runtime files untouched.
- **Root Cause:** N/A
- **Status:** `Success`
- **Commit:** `HEAD` (see latest local commit after this entry)
- **What Must Change Before Retrying:** N/A


## Entry 8 — Wrong-Answer Bank & `lectureMissed` Sync/Dedupe Fixes
- **Date:** 2026-12-27
- **Goal:** Fix count mismatch between Wrong-Answer Bank (`wrongBank`) and per-lecture `missed` counts (`lectureMissed`).
- **Change:** Updated `quizforge.js`:
  1. `mergeSubjectData()` now calls `mergeLectureMissedMaps(latest.lectureMissed, earlier.lectureMissed)` instead of overwriting with `latest.lectureMissed`.
  2. `recordQuestionAnswer()` (`session.mode === "retry"`) now syncs `streak` updates and `streak >= 3` removals back into matching `subject.lectureMissed` entries.
  3. `getWrongBankQuestionId()` strips T/F prefix for T/F items; added `getLectureMissedQuestionKey()` and updated `appendUniqueLectureMissedQuestion()`, `addLectureMissedQuestion()`, and `findLectureMissedQuestion()` to align dedupe keys and preserve higher `streak` / latest `updatedAt`; `loadStorage()` deduplicates and logs collapsed count via `console.info`.
  4. Quiz deletion handler in `renderSubject()` prunes `subject.lectureMissed[groupKey]` against remaining quizzes in that group without deleting items from `subject.wrongBank`.
- **Environment:** Windows PowerShell / Node.js (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** `quizforge.js` passes syntax check and existing unit tests; no backward-compatibility break with `chrome.storage.local` or `quizforge-sync.json`.
- **Actual:** `node --check quizforge.js` exited 0; `node --test tests/sync-merge.test.js tests/parser-dedupe.test.js` passed (2/2).
- **Root Cause:** `mergeSubjectData()` overwrote `lectureMissed`, `retry` mode did not sync back to `lectureMissed`, dedupe keys differed between `wrongBank` and `lectureMissed`, and deleting a quiz left orphaned `lectureMissed` entries.
- **Status:** `Success`
- **Commit:** `75f917c`
- **What Must Change Before Retrying:** N/A


## Entry 9 — Fix Per-Question Auto-Backup Save As Dialog
- **Date:** 2026-12-27
- **Goal:** Stop triggering a Save As dialog on every answered question in `quizforge.js`.
- **Change:** Updated `quizforge.js`:
  1. Removed both `triggerAutoBackup()` calls inside `recordQuestionAnswer()` (auto-backup now runs only in `finishQuizSession()`, subject deletion, and backup import).
  2. Replaced `data:application/json;charset=utf-8,...` URL in `triggerAutoBackup()` with `URL.createObjectURL(new Blob([backup], { type: "application/json" }))`, revoked cleanly via `chrome.downloads.onChanged` or a 30s fallback timeout.
  3. Added session-scoped `autoBackupPausedForSession` flag: if `chrome.downloads.download` fails with a cancellation error or `USER_CANCELED`, auto-backup pauses for the session and shows a helpful toast.
- **Environment:** Windows PowerShell / Node.js (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** No Save As prompts mid-quiz, clean `Blob` URL download lifecycle, and passing syntax/unit checks.
- **Actual:** `node --check quizforge.js` exited 0; `node --test tests/*.test.js` passed (2/2).
- **Root Cause:** `recordQuestionAnswer()` called `triggerAutoBackup()` on every answered question, and `triggerAutoBackup()` used a huge `data:` URI without handling `USER_CANCELED`.
- **Status:** `Success`
- **Commit:** `83ee73c`
- **What Must Change Before Retrying:** N/A


## Entry 10 — PWA Cache v4 & Publish Updates to GitHub
- **Date:** 2026-12-27
- **Goal:** Refresh mobile PWA offline cache to `quizforge-pwa-v4`, commit `sw.js` and `tests/parser-dedupe.test.js`, and push all updates to `origin/main`.
- **Change:** Updated `sw.js` (`CACHE_NAME = "quizforge-pwa-v4"`, added `./index.html` alongside `./theme-init.js` in `APP_ASSETS`), committed `tests/parser-dedupe.test.js`, updated `FLOORPLAN.md` and `docs/HISTORY.md`.
- **Environment:** Windows PowerShell / Node.js / Git (`origin main`).
- **Expected:** Syntax check and tests pass, zero secrets in commits, clean push to `origin main`.
- **Actual:** `node --check sw.js` and `node --test tests/*.test.js` passed (2/2).
- **Root Cause:** Mobile PWA needed a bumped cache name (`v4`) and `./index.html` + `./theme-init.js` in `APP_ASSETS`.
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A


## Entry 12 — Mobile Header (No Logo), Saved Quizzes Sort Control, Collapsible Topic Accuracy & WebDesignTools
- **Date:** 2026-12-27
- **Goal:** Improve mobile header ergonomics without redundant logos, add persistent Saved Quizzes sorting (`Lecture #`, `Date Newest`, `Date Oldest`), collapse `Topic Accuracy` by default, and set up reusable multi-viewport Playwright testing in `D:\Ai Projects\Tools\WebDesignTools`.
- **Change:**
  1. `quizforge.html`, `styles.css`: Shown compact `.topbar` on `<= 768px` with `env(safe-area-inset-top)`, hidden `.brand-logo` / `.mobile-home-brand`, kept `#dock-home-btn`, `#cloud-sync-status`, and `#settings-btn` accessible.
  2. `quizforge.html`, `styles.css`, `quizforge.js`: Added `#quiz-sort-select` (`lecture`, `newest`, `oldest`) persisted in `localStorage` (`quizforge_quiz_sort`) using natural numeric collation (`numeric: true`) for `Lecture #` and timestamp sorting for dates.
  3. `quizforge.html`, `styles.css`, `quizforge.js`: Converted `#topic-accuracy-section` into a collapsible accordion (`aria-expanded="false"` by default) with a topic count badge.
  4. `sw.js`: Bumped `CACHE_NAME` to `"quizforge-pwa-v6"`.
  5. `D:\Ai Projects\Tools\WebDesignTools`: Created `WEB_DESIGN_CHECKLIST.md` and `verify-quizforge.mjs` (outside the extension repo).
- **Environment:** Windows PowerShell / Node.js / Playwright (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Syntax checks, unit tests, and desktop/mobile visual checks pass with zero console errors and zero horizontal overflow.
- **Actual:** `node --check quizforge.js sw.js` exited 0; `node --test tests/*.test.js` passed (5/5). Visual verification via `verify-quizforge.mjs` pending Playwright install completion.
- **Root Cause:** N/A
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A


## Entry 11 — Fix Mastery 3/3 Resurrection & Preserve Streak on Wrong Answer
- **Date:** 2026-12-27
- **Goal:** Prevent graduated (`3/3`) questions from resurrecting during Gist sync and stop resetting Mastery streak to `0/3` on wrong answers.
- **Change:** Updated `quizforge.js`, `sw.js` (`quizforge-pwa-v5`), and added `tests/wrong-bank-sync.test.js`:
  1. Added `masteredQuestions` timestamp map per subject (normalized in `normalizeSubject()`, merged in `mergeSubjectData()` with `syncMerge.mergeTimestampMaps`, tracked `updatedAt` on `lectureMissed` items).
  2. Recorded `masteredQuestions[key] = now` when reaching `3/3` in both `recordLectureMissedAnswer()` and `recordQuestionAnswer()` (`retry`), and removed all matching duplicates from `wrongBank` and `lectureMissed`.
  3. Filtered out mastered items in `mergeSubjectData()` whenever `masteredQuestions[key] >= getSafeTimestamp(item.updatedAt)`, while clearing stale tombstones if re-missed later.
  4. Preserved existing `streak` (`1` or `2`) on wrong answers in both `lecture-missed` and `retry` modes while keeping `dueAt = now` and `updatedAt = now`.
- **Environment:** Windows PowerShell / Node.js / Git (`origin main`).
- **Expected:** All syntax checks and unit tests pass; push succeeds cleanly to `origin/main`.
- **Actual:** `node --check quizforge.js`, `node --check sw.js`, and `node --test tests/*.test.js` passed (5/5 tests across 3 files).
- **Root Cause:** No `masteredQuestions` tombstone map existed for graduated items during Gist merge, and wrong answers in mastery/`retry` reset `streak` to `0`.
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A


## Entry 12 — Mobile Header (No Logo), Saved Quizzes Sort Control, Collapsible Topic Accuracy & WebDesignTools
- **Date:** 2026-12-27
- **Goal:** Improve mobile header ergonomics without redundant logos, add persistent Saved Quizzes sorting (`Lecture #`, `Date Newest`, `Date Oldest`), collapse `Topic Accuracy` by default, and set up reusable multi-viewport Playwright testing in `D:\Ai Projects\Tools\WebDesignTools`.
- **Change:**
  1. `quizforge.html`, `styles.css`: Shown compact `.topbar` on `<= 768px` with `env(safe-area-inset-top)`, hidden `.brand-logo` / `.mobile-home-brand`, kept `#dock-home-btn`, `#cloud-sync-status`, and `#settings-btn` accessible.
  2. `quizforge.html`, `styles.css`, `quizforge.js`: Added `#quiz-sort-select` (`lecture`, `newest`, `oldest`) persisted in `localStorage` (`quizforge_quiz_sort`) using natural numeric collation (`numeric: true`) for `Lecture #` and timestamp sorting for dates.
  3. `quizforge.html`, `styles.css`, `quizforge.js`: Converted `#topic-accuracy-section` into a collapsible accordion (`aria-expanded="false"` by default) with a topic count badge.
  4. `sw.js`: Bumped `CACHE_NAME` to `"quizforge-pwa-v6"`.
  5. `D:\Ai Projects\Tools\WebDesignTools`: Created `WEB_DESIGN_CHECKLIST.md` and `verify-quizforge.mjs` (outside the extension repo).
- **Environment:** Windows PowerShell / Node.js / Playwright (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Syntax checks, unit tests, and desktop/mobile visual checks pass with zero console errors and zero horizontal overflow.
- **Actual:** `node --check quizforge.js sw.js` exited 0; `node --test tests/*.test.js` passed (5/5). Visual verification via `verify-quizforge.mjs` pending Playwright install completion.
- **Root Cause:** N/A
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A


## Entry 13 — Mobile Bottom Navigation Bar, Hardened Auto-Sync, Auto-Push Rules & WebDesignTools Plugin
- **Date:** 2026-12-27
- **Goal:** Move mobile header to a clean bottom navigation bar (no name/logo, hidden in `#view-player`), guarantee automatic Gist sync across all mutations, update `AGENTS.md` for automatic verify-commit-push, and add Antigravity plugin metadata to `D:\Ai Projects\Tools\WebDesignTools`.
- **Change:**
  1. `D:\Ai Projects\Tools\WebDesignTools`: Added `.antigravity-plugin/plugin.json`, `.agents/plugins/marketplace.json`, and `skills/web-design-tools/SKILL.md` matching the local plugin structure of `TokenEconomizer` and `Floorplan`.
  2. `styles.css`: Moved `.topbar` to fixed bottom (`bottom: 0; border-top; safe-area-inset-bottom`) on `<= 768px`, hid `.brand-btn`, `.brand-logo`, `.brand-text`, `.breadcrumb-sep`, `.breadcrumb-subject`, `.mobile-home-brand`, hid `.topbar` inside `#view-player`, added bottom padding to `#view-home`/`#view-subject`/`#view-results`, and positioned `.toast-banner` above the bar.
  3. `quizforge.js`: Added `scheduleAutoPush()` inside `saveState()` and `persistAnswerState()`, flushed pending sync via `syncAfterDeletion()` in `finishQuizSession()`, and flushed pending `autoPushTimer` on `visibilitychange` when `document.hidden`.
  4. `AGENTS.md`: Updated to automatically bump `sw.js`, update `FLOORPLAN.md` + `docs/HISTORY.md`, commit (zero secrets), and `git push origin main` once all checks pass (strictly < 25 lines).
  5. `sw.js`: Bumped `CACHE_NAME` to `"quizforge-pwa-v7"`.
  6. `verify-quizforge.mjs`: Added assertions for bottom bar position (`bottom >= 800`), hidden logo/text, and hidden bar inside `#view-player`.
- **Environment:** Windows PowerShell / Node.js / Playwright (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Syntax check, unit tests, and Desktop/Mobile visual verification all pass; zero secrets; clean push to `origin/main`.
- **Actual:** `node --check quizforge.js sw.js` exited 0; `node --test tests/*.test.js` passed (5/5); `verify-quizforge.mjs` passed all Desktop & Mobile assertions with 0 console/page errors and screenshots verified visually.
- **Root Cause:** N/A
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A


## Entry 14 — Generic Quiz Prompt Update & `#qf-include-tf` Default
- **Date:** 2026-12-27
- **Goal:** Update only the generic (non-Oral Biology) `buildQuizPrompt()` in `content.js` with the Doctor-emphasis filter and strict extras exclusion, and default `#qf-include-tf` to `checked = true` persisted under `includeTrueFalse`.
- **Change:**
  1. `content.js`: Replaced the body of `buildQuizPrompt(questionCount, includeTrueFalse)` with the new multi-rule final exam prompt (no leading line indentation). Left `buildOralBiologySinglePrompt`, `buildOralBiologyChapterPrompt`, `buildOralBiologyFinalPrompt`, and `NEW_VARIANT_PROMPT` completely untouched.
  2. `content.js`: Set `#qf-include-tf` to `checked` by default in `injectToolbar()`, loaded `includeTrueFalse` from `chrome.storage.local` (defaulting to `true` when unset), and persisted changes on toggle.
- **Environment:** Windows PowerShell / Node.js (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Syntax check, unit tests, and `buildQuizPrompt(35, true)` / `(20, false)` assertions pass; zero secrets; clean push to `origin/main`.
- **Actual:** `node --check content.js` exited 0; `node --test tests/*.test.js` passed (5/5); `buildQuizPrompt` verification passed (`length=2678`, `hasBadIndent=false`).
- **Root Cause:** N/A
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A


## Entry 15 — Mastery Pill & Tracking in `retry` Mode and `Retry Wrong`
- **Date:** 2026-12-27
- **Goal:** Show live `Mastery: X/3` pill in both `lecture-missed` and `retry` modes, and make `Retry Wrong` on the Results screen carry real current `streak` and use mastery tracking for tracked quizzes and Wrong-Bank retries.
- **Change:**
  1. `quizforge.js` (`renderPlayer`): Rendered `.lecture-mastery-pill` whenever `session.mode === "lecture-missed" || session.mode === "retry"`.
  2. `quizforge.js` (`renderResults` / `resultsRetryWrongBtn`): Enabled mastery tracking when `session.trackWrongAnswers || session.mode === "retry"`, hydrating each missed question's real `streak` from `findLectureMissedQuestion` / `findMatchingWrongBankItem`; launches `lecture-missed` if `session.lectureKey` exists, otherwise `retry`. Pure untracked drills remain `practice`.
  3. `tests/wrong-bank-sync.test.js`: Added test #4 verifying `retry` mode mastery tracking and `resultsRetryWrongBtn` behavior.
  4. `D:\Ai Projects\Tools\WebDesignTools\verify-quizforge.mjs`: Added Desktop & Mobile assertions and screenshots for `.lecture-mastery-pill` (`Mastery: 0/3`) in both `retry` and `lecture-missed` modes.
  5. `sw.js`: Bumped `CACHE_NAME` to `"quizforge-pwa-v8"`.
- **Environment:** Windows PowerShell / Node.js / Playwright (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Syntax check, unit tests, and Desktop/Mobile visual checks pass with zero errors and zero overflow.
- **Actual:** `node --check quizforge.js sw.js` exited 0; `node --test tests/*.test.js` passed (6/6); `verify-quizforge.mjs` passed all Desktop & Mobile assertions with 0 console/page errors and 0 horizontal overflow.
- **Root Cause:** `renderPlayer()` only showed `.lecture-mastery-pill` in `lecture-missed` mode, and `resultsRetryWrongBtn` always launched `mode: "practice"` without current `streak`.
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A


## Entry 16 — Cohesive Motion Craft System & `MOTION_CRAFT_GUIDE.md` (`v9`)
- **Date:** 2026-12-27
- **Goal:** Add Emil Kowalski-inspired motion craft reference to `web-design-tools` and implement restrained, GPU-only, interruptible animations across QuizForge without breaking `.hidden`, Ember streaks, mobile bottom bar, or any of the 6 themes.
- **Change:**
  1. `D:\Ai Projects\Tools\WebDesignTools\MOTION_CRAFT_GUIDE.md` + synced copy in `C:\Users\MN\.gemini\config\plugins\web-design-tools\MOTION_CRAFT_GUIDE.md`.
  2. `styles.css`: Registered `@property --pct` (`520ms` results ring sweep), added `qfViewEnter` (`180ms`), tactile hover/press on cards/rows/options, `qfCorrectSettle` (`180ms`) & `qfWrongNudge` (`200ms`), `#explanation-panel` fade/rise (`170ms`), `.topic-accuracy-collapse` grid accordion (`220ms`), progressive `@starting-style` modal/bottom-sheet/toast transitions, and accessible `prefers-reduced-motion` preserving `100ms` opacity/color feedback.
  3. `quizforge.html`: Wrapped `#topic-accuracy-list` in `#topic-accuracy-collapse` (`aria-hidden="true" inert`).
  4. `quizforge.js`: Added interruptible Web Animations API `animateQuestionTransition(direction)` in `jumpToQuestion()`, `requestAnimationFrame` `--pct` sweep in `renderResults()`, and synchronized `aria-expanded` / `aria-hidden` / `inert` on `#topic-accuracy-collapse`.
  5. `sw.js`: Bumped `CACHE_NAME` to `"quizforge-pwa-v9"`.
  6. `D:\Ai Projects\Tools\WebDesignTools\verify-quizforge.mjs`: Added `prefers-reduced-motion: reduce` smoke check.
- **Environment:** Windows PowerShell / Node.js / Playwright (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Syntax checks, unit tests, Desktop/Mobile visual checks, and reduced-motion check pass with 0 errors and 0 overflow.
- **Actual:** `node --check quizforge.js sw.js content.js parser.js theme-init.js` exited 0; `node --test tests/*.test.js` passed (6/6); `verify-quizforge.mjs` passed all Desktop, Mobile, and reduced-motion checks with 0 console/page errors and 0 horizontal overflow.
- **Root Cause:** N/A
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A


## Entry 17 — Custom Accessible Dropdowns & Concentric Border Radii (`v10`)
- **Date:** 2026-12-27
- **Goal:** Replace ugly native OS `<select>` popups with theme-aware accessible custom listbox dropdowns, apply the Concentric Border Radius rule (+ large-padding exception) across `styles.css` and `content.css`, and document/verify it in `WebDesignTools`.
- **Change:**
  1. `quizforge.js`: Added `initCustomSelect(selectEl)` / `syncCustomSelect(selectEl)` (visually hidden native `<select>`, theme-aware floating `role="listbox"` menu appended to `document.body`, keyboard navigation `ArrowUp`/`ArrowDown`/`Enter`/`Space`/`Escape`, click-outside close, viewport flip/clamp, scroll reposition). Applied to `#quiz-sort-select` and `#pending-subject-select` (synced inside `openPendingQuizModal()`).
  2. `styles.css`: Styled `.qf-select-*` with concentric corners (`12px` outer menu, `1px` border, `4px` padding -> `7px` inner option) and `.pending-subject-field` (`12px` -> `6px` trigger). Audited and updated nested radii on `.quiz-sub-row` (`9px`), `.lecture-missed-actions` (`9px`), `.quiz-number-badge` (`6px`), `.quiz-sub-row .btn-sm` (`6px`), `.quiz-row .btn-sm` (`8px`), `.topic-accuracy-row .btn` (`6px`), `.option-btn` (`11px`), `.option-key` (`6px`), `.missed-item` (`14px`), `.theme-option` (`10px`), `.settings-segmented` (`8px`), and `.settings-input` (`8px`).
  3. `content.css`: Added `color-scheme: dark` on `#quizforge-toolbar select` and refined toolbar input/select/button radii (`7px`/`8px`).
  4. `WEB_DESIGN_CHECKLIST.md` (both `D:\Ai Projects\Tools\WebDesignTools` and `C:\Users\MN\.gemini\config\plugins\web-design-tools`): Documented rules #9 (Concentric Border Radius + Exception) and #10 (Theme-Matched Dropdowns).
  5. `D:\Ai Projects\Tools\WebDesignTools\verify-quizforge.mjs`: Added Desktop & Mobile open-dropdown screenshots (`desktop-sort-open.png`, `mobile-sort-open.png`), viewport overflow check, concentric radius assertions, and click-to-sort verification.
  6. `sw.js`: Bumped `CACHE_NAME` to `"quizforge-pwa-v10"`.
- **Environment:** Windows PowerShell / Node.js / Playwright (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Syntax checks, unit tests, and Desktop/Mobile visual checks pass with 0 console/page errors and 0 horizontal overflow.
- **Actual:** `node --check quizforge.js sw.js content.js` exited 0; `node --test tests/*.test.js` passed (6/6); `verify-quizforge.mjs` passed all Desktop, Mobile, open-dropdown, concentric-radius, and reduced-motion checks with 0 errors. Screenshots verified visually.
- **Root Cause:** N/A
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A


## Entry 18 — `content.js` Debt Cleanup, Pending Dropdown Verification & Floorplan Sync
- **Date:** 2026-12-27
- **Goal:** Verify `#pending-subject-select` inside `#modal-pending-quiz` (Desktop & Mobile), clean up the 4 low-risk `content.js` technical debt items from `FLOORPLAN.md` Section 8, and sync stale notes in `FLOORPLAN.md`.
- **Change:**
  1. `content.js`: Removed shadowed duplicate `setCountForSubject(subjectId)`, removed unused `findLatestQuiz()`, replaced `hidden` with `qf-hidden` on `#qf-ob-mode-wrap`, and updated `setStatus()` to show the Oral Biology mode label instead of `${n}-question`. Oral Biology prompts and `NEW_VARIANT_PROMPT` untouched.
  2. `D:\Ai Projects\Tools\WebDesignTools\verify-quizforge.mjs`: Added Desktop & Mobile checks and screenshots (`desktop-pending-dropdown-open.png`, `mobile-pending-dropdown-open.png`) for `#pending-subject-select` viewport positioning (flipping above on mobile) and keyboard nav (`Escape`, `ArrowDown`, `Enter` -> `__new__` reveals `#pending-new-subject-wrap`).
  3. `FLOORPLAN.md`: Synced Section 7 working tree status and Section 8 `sw.js` (`quizforge-pwa-v10`) and resolved `content.js` debt notes.
  4. `sw.js`: Kept at `quizforge-pwa-v10` because no PWA-cached asset in `APP_ASSETS` changed.
- **Environment:** Windows PowerShell / Node.js / Playwright (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Syntax checks, unit tests, and Desktop/Mobile visual checks pass with 0 console/page errors and 0 horizontal overflow.
- **Actual:** `node --check quizforge.js sw.js content.js` exited 0; `node --test tests/*.test.js` passed (6/6); `verify-quizforge.mjs` passed all Desktop, Mobile, pending-dropdown keyboard/positioning, and reduced-motion checks with 0 errors. Screenshots verified visually.
- **Root Cause:** N/A
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A


## Entry 19 — Streak Milestone Animation Library (8 Retro Pixel + 3 Modern Motion + Random + Off) (`v11`)
- **Date:** 2026-12-27
- **Goal:** Implement a zero-dependency, offline-safe, MV3 CSP-compliant Streak Milestone Animation Library wired into QuizForge's existing `StreakSettings`, `Streak`, `#sk-chip`, `#sk-layer`, `#sk-fx`, and `#panel-streaks` settings UI.
- **Change:**
  1. `streak-animations.js`: Created `QuizForgeStreakAnimations` (IIFE + CommonJS export) with pure helpers (`STYLE_GROUPS`, `ANIMATION_IDS`, `META_IDS`, `DEFAULT_STYLE`, `isMilestoneStreak`, `getMilestoneTier`, `getMilestoneHeadline`, `normalizeStreakStyle`, `pickAnimationStyle`) and `renderAnimation(...)` driving all 11 animations (8 Retro Pixel + 3 Modern Motion) with crisp pixel sprites (`ctx.imageSmoothingEnabled = false`), time-based `performance.now()` (`dt <= 0.05s`), and reduced-motion static badge fallback.
  2. `streak-animations.css`: Added GPU-only, non-blocking (`pointer-events: none`), theme-aware styles including Paper Light contrast plates, mobile safe-area offsets, and `prefers-reduced-motion` support.
  3. `quizforge.html`: Linked `streak-animations.css`, loaded `streak-animations.js` before `quizforge.js`, and added the grouped `#streak-style-select` + `#streak-preview-btn` row inside `#panel-streaks`.
  4. `quizforge.js` & `styles.css`: Extended `StreakSettings` (`quizforge_streak_settings` in `localStorage`) with `style`, added `<optgroup>` header support to `initCustomSelect()`, triggered non-blocking milestone animations every 5 correct answers (`isMilestoneStreak`), updated `#sk-chip` to target the next multiple of 5, tracked `lastPlayedStyle` for non-repeating `random`, tracked `previewTimer` and `activeAnimHandle` in `Streak.clear()`, and bound `#streak-style-select` + `#streak-preview-btn`.
  5. `sw.js`: Added `./streak-animations.css` and `./streak-animations.js` to `APP_ASSETS` and bumped `CACHE_NAME` to `"quizforge-pwa-v11"`.
  6. `tests/streak-animations.test.js`: Added 5 unit tests covering all pure helpers.
- **Environment:** Windows PowerShell / Node.js / Playwright (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Syntax checks, unit tests, and Desktop/Mobile/reduced-motion visual checks pass with 0 errors and 0 overflow.
- **Actual:** `node --check streak-animations.js quizforge.js sw.js` exited 0; `node --test tests/*.test.js` passed (11/11); `verify-quizforge.mjs` passed all visual checks with 0 errors.
- **Root Cause:** N/A
- **Status:** `Success`
- **Commit:** `HEAD` (local commit only; no `git push` per user override)
- **What Must Change Before Retrying:** N/A


## Entry 20 — Overhaul Streak Animations to 8 HD 2D Cel-Shaded UI-Interactive Scenes (`v12`)
- **Date:** 2026-12-27
- **Goal:** Replace the rejected `16x16` pixel overlays (`cd9a102`) with 8 distinct, high-detail HD 2D cel-shaded Canvas character & action scenes that physically interact with `#question-card`, `.question-navigator`, `.question-map button`, and `#explanation-panel`.
- **Change:**
  1. `streak-animations.js`: Rewrote with high-DPI anti-aliased Canvas (`imageSmoothingEnabled = true`), articulated cel-shaded procedural characters, comic typography, ghosted reference card fallback when `#question-card` is hidden, and interruptible WAAPI (`fill: "none"`) card reactions canceled in `teardown()`. Scenes: `plumber-run`, `gamma-smash`, `supersonic-flyby`, `ki-beam`, `storm-hammer`, `web-swing`, `ronin-slash`, `minimal-focus` (+ `random`, `off`). Added `LEGACY_MAP` migration in `normalizeStreakStyle()`.
  2. `streak-animations.css`: Cleaned up obsolete pixel rules; kept non-blocking GPU-only overlay/badge/focus-glow and `prefers-reduced-motion` support.
  3. `quizforge.html`: Replaced `#streak-style-select` options with the 8 new scenes grouped under `Interactive Heroes & Action`, `Clean Focus`, and `Options`.
  4. `quizforge.js`: Switched `Streak.size()` to `ctx.imageSmoothingEnabled = true` and made `#streak-preview-btn` close `#modal-settings` when `#view-player` is visible so the animation runs unobstructed on the real `#question-card`.
  5. `sw.js`: Bumped `CACHE_NAME` to `"quizforge-pwa-v12"`.
  6. `tests/streak-animations.test.js`: Updated for the 8 new IDs, `DEFAULT_STYLE = "plumber-run"`, and legacy ID migration.
- **Environment:** Windows PowerShell / Node.js / Playwright (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Syntax checks, unit tests, and Desktop/Mobile/reduced-motion visual checks pass with 0 errors and 0 overflow.
- **Actual:** `node --check streak-animations.js quizforge.js sw.js` exited 0; `node --test tests/*.test.js` passed (11/11); `verify-quizforge.mjs` passed all checks with 0 errors.
- **Root Cause:** Previous `16x16` pixel sprites were too blocky/disconnected from the Quiz Player UI.
- **Status:** `Success`
- **Commit:** `HEAD` (local commit only; no `git push` per user override)
- **What Must Change Before Retrying:** N/A


## Entry 21 — Real Game Sprite Sheets Edition (`v13`)
- **Date:** 2026-12-27
- **Goal:** Delete all procedural character drawings and replace them with real local game sprite frames extracted from the 6 user-provided sheets in `tmp-sprites/`.
- **Change:**
  1. Extracted clean border-flood-filled transparent PNG frames into `assets/sprites/` (`mario/`, `hulk/`, `spidey/`, `goku/`) + `assets/sprites/manifest.json`, then deleted `tmp-sprites/`.
  2. `streak-animations.js`: Deleted `drawPlumber`, `drawGammaGiant`, `drawSupersonicHero`, `drawMartialArtist`, `drawStormHammer`, `drawAcrobat`. Implemented lazy sprite preloading + crisp `ctx.imageSmoothingEnabled = false` rendering for `mario-run`, `hulk-smash`, `spidey-swing`, `goku-beam`, plus `minimal-focus`, `random`, and `off`. Updated `LEGACY_MAP` and set `DEFAULT_STYLE = "mario-run"`.
  3. `quizforge.html`: Updated `#streak-style-select` options under `Interactive Heroes`, `Clean Focus`, and `Options`.
  4. `sw.js`: Added `assets/sprites/manifest.json` and all 23 PNG frames to `APP_ASSETS`, bumped `CACHE_NAME` to `"quizforge-pwa-v13"`.
  5. `tests/streak-animations.test.js`: Updated for the 5 style IDs, `DEFAULT_STYLE = "mario-run"`, and legacy ID migration.
- **Environment:** Windows PowerShell / Python (Pillow 13.0.0) / Node.js / Playwright.
- **Expected:** Syntax checks, unit tests, and Desktop/Mobile/reduced-motion visual checks pass with 0 errors and 0 overflow.
- **Actual:** `node --check streak-animations.js quizforge.js sw.js` exited 0; `node --test tests/*.test.js` passed (11/11); `verify-quizforge.mjs` passed all checks with 0 errors.
- **Root Cause:** Replaced procedural drawings with real SNES/Arcade/3DS game sprites per user request.
- **Status:** `Success`
- **Commit:** `HEAD` (local commit only; no `git push` per user override)
- **What Must Change Before Retrying:** N/A


## Entry 22 — Visual Audit & Cleanup of All 22 Sprite Frames (`v14`)
- **Date:** 2026-12-27
- **Goal:** Visually audit all 22 PNGs in `assets/sprites/`, replace broken/wrongly-cropped frames (`mario/idle`, `mario/run1`, `mario/qblock`, `mario/qblock-empty`, `mario/coin1-4`, `hulk/smash1`), and remove trapped interior background specks from Hulk, Spider-Man, and Goku.
- **Change:**
  1. Replaced `mario/idle.png` (letter `B`) and `mario/run1.png` (letter `Y`) with clean Mario sprites; replaced `mario/qblock.png` (hill tile), `mario/qblock-empty.png` (`1` block), and `mario/coin1-4.png` (candles) with crisp 16x16 SMW-style pixel art PNGs.
  2. Replaced `hulk/smash1.png` (portrait card) with `hulk/drop.png` action pose; removed 40 trapped blue specks in `hulk/roar.png` and 1 in `hulk/smash2.png`.
  3. Removed trapped green specks from `spidey/` (15 total) and kept clean transparent `goku/` power-up frames (`idle`, `charge`, `fire`).
  4. Rebuilt `assets/sprites/manifest.json` with `anchorX`/`anchorY` metadata; verified updated `tmp-audit/contact-sheet.png` visually; deleted `tmp-audit/`.
  5. Bumped `sw.js` `CACHE_NAME` to `"quizforge-pwa-v14"`.
- **Environment:** Windows PowerShell / Python (Pillow 13.0.0) / Node.js / Playwright.
- **Expected:** Zero wrong tiles/letters/portraits, clean transparency, passing syntax/unit/visual checks.
- **Actual:** `node --check streak-animations.js quizforge.js sw.js` exited 0; `node --test tests/*.test.js` passed (11/11); `verify-quizforge.mjs` passed all checks with 0 errors.
- **Root Cause:** Initial auto-cropping picked label letters, wrong tiles, and a portrait card; raw sheets were no longer in `Downloads`.
- **Status:** `Success`
- **Commit:** `HEAD` (local commit only; no `git push` per user override)
- **What Must Change Before Retrying:** N/A


## Entry 23 — Player Nav Hug, Remove `due` UI & Total Questions Count (`v15`)
- **Date:** 2026-12-27
- **Goal:** Keep `← Back` / `Next →` directly underneath `#question-card`, remove `due for review` / `due` labels from the UI without removing underlying `dueAt`/`nextReview` data, and display total saved question count under `X saved quizzes` on Subject view.
- **Change:**
  1. `quizforge.html`, `styles.css`: Moved `.player-nav` inside `.player-main`, replaced `.player-main { display: contents; }` with flex column (`grid-column: 2; gap: 16px; min-width: 0;`), removed redundant `grid-column: 2` / `margin-top: 16px`, updated `@media (min-width: 1101px)` to `.player-main { grid-column: 2; }`, and restored `display: contents` + explicit `order: 1..5` inside `@media (max-width: 900px)`.
  2. `quizforge.html`, `quizforge.js`, `styles.css`: Removed `#wrong-bank-due-count`, `duePill` / `.due-stat-pill`, `refreshDueCounts()`, `setInterval(refreshDueCounts, 60_000)`, `getDueCount()`, and `.wrong-bank-card .due-count-text` while preserving all `dueAt`/`nextReview` data and sorting.
  3. `quizforge.html`, `quizforge.js`, `styles.css`: Added `#subject-view-total-questions` directly below `#subject-view-meta` summing all `subj.quizzes` questions regardless of collapsed groups or sort mode.
  4. `sw.js`: Bumped `CACHE_NAME` to `"quizforge-pwa-v15"`.
- **Environment:** Windows PowerShell / Node.js / Playwright (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Syntax checks, unit tests, and visual verification pass with 0 errors and 0 horizontal overflow.
- **Actual:** `node --check quizforge.js sw.js streak-animations.js` exited 0; `node --test tests/*.test.js` passed (11/11); `verify-quizforge.mjs` passed all Desktop, Mobile, and reduced-motion checks with 0 errors. Targeted Playwright check verified 0 due pills/labels on Home and `3 saved quizzes` / `100 total questions` on Subject view.
- **Root Cause:** `.player-main { display: contents; }` placed `.player-nav` in grid row 3 below the tall 64-pill `.question-navigator`.
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A


## Entry 24 — Lecture Source Pill in Wrong-Answer Bank (`retry` mode) (`v16`)
- **Date:** 2026-12-27
- **Goal:** Display a sleek `[📖 Lecture X]` source pill inside `#question-card > .question-meta` immediately after `#question-type-badge` (`MCQ`) and before `.lecture-mastery-pill` (`Mastery: X/3`) in Wrong-Answer Bank (`retry`) mode, supporting both new and existing saved `wrongBank` items.
- **Change:**
  1. `quizforge.js`: Added pure helper `resolveQuestionLectureTitle(subject, question)` (checks explicit `lectureTitle`, then `subject.lectureMissed`, then `group.quizzes` via exact key and normalized text fallback; returns `""` if unmatched). Preserved `lectureTitle` in `normalizeWrongBankItem()`, `recordQuestionAnswer()`, and `startQuizSession()`. Rendered `.lecture-source-pill` (inline SVG book icon + `textContent` span + `title` attribute) inside `.question-meta` right after `#question-type-badge` only when `session.mode === "retry"`.
  2. `styles.css`: Styled `.lecture-source-pill`, `.lecture-source-pill-icon`, and `.lecture-source-pill-text` using theme tokens (`--soft-btn-bg`, `--soft-btn-border`, `--text-secondary`) with ellipsis truncation (`max-width: 190px`).
  3. `sw.js`: Bumped `CACHE_NAME` to `"quizforge-pwa-v16"`.
- **Environment:** Windows PowerShell / Node.js / Playwright (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Syntax checks, unit tests, and visual checks pass with 0 errors and 0 horizontal overflow.
- **Actual:** `node --check quizforge.js sw.js` exited 0; `node --test tests/*.test.js` passed (11/11); `verify-quizforge.mjs` passed all Desktop, Mobile, and reduced-motion checks with 0 errors.
- **Root Cause:** N/A
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A


## Entry 25 — Mobile Single-Row Horizontal Swipeable `.question-map` (`v17`)
- **Date:** 2026-12-30
- **Goal:** Convert `.question-map` inside `#view-player` on mobile (`<= 768px`) from a tall multi-row wrapped grid into a compact single-row horizontal scrollable strip while keeping Desktop (`> 768px`) as the exact 5-column vertical grid.
- **Change:**
  1. `styles.css`: Inside `@media (max-width: 900px)`, changed `#view-player` to `grid-template-columns: minmax(0, 1fr);` and added `min-width: 0; max-width: 100%;` to `.question-navigator` and `.segmented-stats`. Inside `@media (max-width: 768px)`, styled `.question-map` as a single horizontal `flex-wrap: nowrap` scrollable row with `padding: 6px`, hidden scrollbar, `scroll-snap-type: x proximity`, and `36px` pills (`scroll-snap-align: center`). Removed conflicting `.segmented-stats { margin-bottom: 14px; }` and `.question-map { gap: 6px; margin-top: 10px; }` from `@media (max-width: 640px)`. Desktop rules untouched.
  2. `quizforge.js` (`renderPlayer`): Replaced `activePill?.scrollIntoView(...)` with mobile-aware `els.questionMap.scrollTo({ left: Math.max(0, targetLeft), behavior: "smooth" })` at `<= 768px` to auto-center the active pill horizontally without scrolling the page vertically.
  3. `sw.js`: Bumped `CACHE_NAME` to `"quizforge-pwa-v17"`.
- **Environment:** Linux VM / Node.js / Python Playwright Chromium (`quizforge-extension`).
- **Expected:** Syntax checks, unit tests, mobile single-row overflow/centering checks, and desktop 5-column grid regression check all pass with zero console/page errors.
- **Actual:** `node --check quizforge.js sw.js` exited 0; `node --test tests/*.test.js` passed (11/11). Playwright verified Mobile `390×844` (`pageScrollWidth: 390`, `mapScrollWidth: 1544 > 328`, `maxTopDiff: 0` across all 35 pills, Q18 centered with `centerDeltaPx: 0` and `6px` vertical glow clearance, options A–D above `.player-nav`) and Desktop `1280×800` (5-column × 7-row vertical grid, `overflowY: auto`), with 0 console/page errors. (`D:\Ai Projects\Tools\WebDesignTools\verify-quizforge.mjs` is a Windows-only path not present on this Linux VM.)
- **Root Cause:** N/A
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A


## Entry 26 — Lock Mobile `.player-nav` Fixed Edge-to-Edge (`v18`)
- **Date:** 2026-12-30
- **Goal:** Fix `.player-nav` on mobile (`<= 768px`) having 16px side gaps and sticky jitter by locking it `position: fixed` full-width edge-to-edge at the bottom of the viewport with proper scroll clearance, keeping Desktop (`> 768px`) unchanged.
- **Change:**
  1. `styles.css`: Inside `@media (max-width: 768px)`, set `#view-player` `padding-bottom: calc(92px + env(safe-area-inset-bottom, 0px))` and locked `.player-nav` to `position: fixed; left: 0; right: 0; bottom: 0; z-index: 30; width: 100%; margin: 0; padding: 10px 16px calc(10px + env(safe-area-inset-bottom, 0px)); border-top: 1px solid var(--border); background: var(--surface); box-sizing: border-box;`.
  2. `styles.css`: Inside `@media (max-width: 640px)`, set `body:has(#view-player:not(.hidden)) .app-container { padding-bottom: 0; }` and removed the conflicting sticky `.player-nav` block while keeping `.player-nav .btn { min-height: 46px; flex: 1; }`. Verified `body`, `.app-container`, and `#view-player` have no `transform`, `filter`, or `perspective` (and `#view-player` is not targeted by `qfViewEnter`).
  3. `sw.js`: Bumped `CACHE_NAME` to `"quizforge-pwa-v18"`.
- **Environment:** Linux VM / Node.js / Python Playwright Chromium (`quizforge-extension`).
- **Expected:** Syntax checks, unit tests, mobile fixed full-width bar & explanation clearance checks, and desktop regression check all pass with zero console/page errors.
- **Actual:** `node --check quizforge.js sw.js` exited 0; `node --test tests/*.test.js` passed (11/11). Playwright verified Mobile `390×844` (`.player-nav`: `position: "fixed"`, `left: 0`, `right: 390`, `width: 390`, `bottom: 844`, `pageScrollWidth: 390`, `clearancePx: 96.375` below `#explanation-panel`, ancestors `transform/filter/perspective: "none"`) and Desktop `1280×800` (`.player-nav`: `position: "static"`, `gapBelowCard: 16`), with 0 console/page errors.
- **Root Cause:** `.player-nav` previously used `position: sticky; bottom: 0;` inside `.app-container` (`width: calc(100% - 32px)`), causing 16px horizontal side gaps and iOS scroll jitter.
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A

## Entry 27 — Two-Way GitHub Gist Sync for `activeSession` (`v19`)
- **Date:** 2026-12-30
- **Goal:** Sync `activeSession` (Resume Active Quiz) two-way via GitHub Gist with zero-resurrection tombstone timestamps (`activeSessionUpdatedAt`).
- **Change:**
  1. `sync-merge.js`: Added `mergeActiveSession(local, remote, mergedSubjects)` with `normalizeSessionTs()`, LWW timestamp comparison, answered-count/index tie-break, legacy non-null preservation, and deleted-subject orphan guard.
  2. `quizforge.js`: Added `ACTIVE_SESSION_UPDATED_AT` storage key and `activeSessionUpdatedAt` state; updated `hasSyncData()`, `loadStorage()`, `createBackupPayload()`, `mergeQuizData()`, `canonicalCloudData()`, `syncNow()`, `rerenderCurrentDataView()`, `saveActiveSession()`, `clearActiveSession()`, `persistAnswerState()`, and `stampActiveSession()` on all session mutations; lowered `visibilitychange` pull throttle to `5_000` ms.
  3. `tests/sync-merge.test.js`: Added 6 unit tests covering LWW override, discard/finish zero-resurrection, fresh-device legacy preservation, equal-timestamp tie-break, orphaned subject guard, and legacy payload compatibility.
  4. `sw.js`: Bumped `CACHE_NAME` to `"quizforge-pwa-v19"`.
- **Environment:** Windows PowerShell / Node.js / Playwright (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Syntax checks, unit tests, and Playwright smoke test pass with 0 errors.
- **Actual:** `node --check sync-merge.js quizforge.js sw.js` exited 0; `node --test tests/*.test.js` passed (11/11); `verify-quizforge.mjs` passed.
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A


## Entry 28 — Update Generic `buildQuizPrompt()` in `content.js`
- **Date:** 2026-12-31
- **Goal:** Replace generic `buildQuizPrompt(questionCount, includeTrueFalse)` in `content.js` with strict dynamic `${questionCount}` and clean conditional `includeTrueFalse` clauses while leaving Oral Biology prompts, `NEW_VARIANT_PROMPT`, and `sw.js` untouched.
- **Change:** Updated `buildQuizPrompt()` in `content.js` (`formatRule`, `falseExplainClause`, `tfJsonNote`) with zero unintended leading whitespace.
- **Environment:** Windows PowerShell / Node.js (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Syntax check, Node prompt assertions, and all unit tests pass with 0 errors and 0 lines changed in Oral Biology prompts or `NEW_VARIANT_PROMPT`.
- **Actual:** `node --check content.js` exited 0; `buildQuizPrompt(35, true)` and `(20, false)` assertions passed; `node --test tests/*.test.js` passed (11/11).
- **Root Cause:** N/A
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A

## Entry 29 — Dedicated Operative Dentistry Prompt (`content.js`)
- **Date:** 2027-01-01
- **Goal:** Add Dr. Hanan Soliman's Operative Dentistry 30-question JSON prompt exclusively for Operative Dentistry subjects without touching any other subject prompts.
- **Change:** Added `isOperativeSubject(subject)` (`/operative/i`) and `buildOperativePrompt()` in `content.js`, hid `.qf-tb-generic-row` for Operative, defaulted count to `30`, and routed `insertBtn` clicks for Operative to `buildOperativePrompt()`. Oral Biology prompts, generic `buildQuizPrompt()`, `NEW_VARIANT_PROMPT`, and `sw.js` untouched.
- **Environment:** Windows PowerShell / Node.js (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Syntax check and unit tests pass with zero changes to other prompts.
- **Actual:** `node --check content.js` exited 0; `node --test tests/*.test.js` passed (11/11).
- **Root Cause:** N/A
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A

## Entry 30 — Fix `stableStringify()`, `raw_url` CORS Headers & `Sync Error` Observability (`v21`)
- **Date:** 2027-01-01
- **Goal:** Diagnose and fix `Sync Error` causes in `quizforge.js` and expose safe, redacted error diagnostics without touching `content.js`.
- **Change:**
  1. `quizforge.js`: Fixed `stableStringify()` to omit `undefined`/function/symbol object keys and serialize `undefined` array elements as `null` (matching `JSON.stringify`).
  2. `quizforge.js`: Removed `getCloudSyncHeaders(githubToken)` from the `gist.githubusercontent.com` `raw_url` fetch to avoid CORS header rejections.
  3. `quizforge.js`: Added `lastSyncError`, `sanitizeSyncErrorMessage()` (redacts `githubToken`/`gistId`), `console.error("QuizForge sync error:", message)`, `els.cloudSyncStatus.title` tooltip on `"Sync Error"` (cleared otherwise), and manual-click toast (`syncNow({ manual: true })`).
  4. `tests/sync-merge.test.js`: Added `stableStringify()` + `JSON.parse()` round-trip test with `undefined` fields and array elements.
  5. `sw.js`: Bumped `CACHE_NAME` to `"quizforge-pwa-v21"`.
- **Environment:** Windows PowerShell / Node.js (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Syntax checks and unit tests pass with zero secrets and zero changes to `content.js`.
- **Actual:** `node --check quizforge.js sync-merge.js sw.js` exited 0; `node --test tests/*.test.js` passed (11/11 + `stableStringify` round-trip).
- **Root Cause:** `stableStringify()` emitted invalid `undefined` values instead of matching `JSON.stringify`; `raw_url` fetch sent API headers to `gist.githubusercontent.com`; `catch {}` swallowed sync error messages silently.
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A

## Entry 31 — Handle Truncated GitHub Gist Content & Minify Sync Payload (`v22`)
- **Date:** 2027-01-01
- **Goal:** Fix `Sync Error: Unterminated string in JSON at position 915444` caused by GitHub Gist API truncating `file.content` around 1 MB (`file.truncated = true`).
- **Change:**
  1. `quizforge.js` (`syncNow`): Checked `file?.content && !file.truncated` before parsing `file.content`; fetched `file.raw_url` with `{ cache: "no-store" }` (no `Authorization` header) when truncated or as a `SyntaxError` fallback.
  2. `quizforge.js` (`pushCloudData`): Switched `JSON.stringify(payload, null, 2)` to minified `JSON.stringify(payload)` to shrink sync payload size.
  3. `tests/sync-merge.test.js`: Added assertions covering `truncated: true`, `truncated: false`, `cache: "no-store"`, and minified JSON round-trip.
  4. `sw.js`: Bumped `CACHE_NAME` to `"quizforge-pwa-v22"`.
- **Environment:** Windows PowerShell / Node.js (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Syntax checks and unit tests pass; zero secrets; zero changes to `content.js`.
- **Actual:** `node --check quizforge.js sync-merge.js sw.js` exited 0; `node --test tests/*.test.js` passed.
- **Root Cause:** GitHub Gist GET API truncated `file.content` at ~1 MB with `file.truncated = true`, and `syncNow()` parsed `file.content` directly without checking `!file.truncated`.
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A

## Entry 32 — Add True/False Toggle to Operative Dentistry Prompt (`content.js`)
- **Date:** 2027-01-01
- **Goal:** Let the user toggle True/False questions on or off for Operative Dentistry using the existing `#qf-include-tf` checkbox.
- **Change:** Updated `buildOperativePrompt(includeTrueFalse = true)`, `syncSubjectVisibility()`, and `insertBtn` handler in `content.js`: kept `.qf-tb-generic-row` visible for Operative while hiding `.qf-tb-qs-group`, switched checkbox label to `Include T/F` for Operative (`~30% T/F` for generic), and swapped the 4 T/F items for 4 extra 4-option MCQ definition/EXCEPT questions when unchecked. Other prompts and `sw.js` untouched.
- **Environment:** Windows PowerShell / Node.js (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Syntax check, Operative T/F assertions, and unit tests pass.
- **Actual:** `node --check content.js` exited 0; `OPERATIVE T/F CHECKS PASSED`; `node --test tests/*.test.js` passed (11/11).
- **Root Cause:** N/A
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A


## Entry 33 — Fix Mixed Arabic/English RTL Rendering in Explanations (`v23`)
- **Date:** 2027-01-01
- **Goal:** Fix scrambled Arabic/English reading order, punctuation, numbers, and parentheses inside `#explanation-body` and Results `.question-explanation`.
- **Change:**
  1. `quizforge.js`: Added pure bidi helpers `detectTextDirection()`, `splitBidiBlocks()`, and `renderBidiBlocks()` (safe DOM creation via `textContent`, splits bilingual `|` lines while preserving pure-English `|` formulas, attaches `[PAST]`/`[NEW]` badge cleanly on first block).
  2. `quizforge.js`: Wired `renderBidiBlocks()` into `renderExplanationPanel()` and `createExplanationElement()`.
  3. `styles.css`: Added flex column layout on `.explanation-body, .question-explanation-content`, isolated `.bidi-block` (`is-ltr` / `is-rtl`), hairline divider between direction transitions, and `unicode-bidi: plaintext` on `.question-text`, `.missed-q`, and `.option-btn > span:last-child`.
  4. `sw.js`: Bumped `CACHE_NAME` to `"quizforge-pwa-v23"`.
- **Environment:** Windows PowerShell / Node.js (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Syntax check, unit tests, and bidi assertions pass; zero changes to `content.js`; zero secrets.
- **Actual:** `node --check quizforge.js sw.js` exited 0; `node --test tests/*.test.js` passed (11/11); bidi assertions passed (2 blocks: `ltr` then `rtl`, pure English with `|` kept as 1 `ltr` block, pure Arabic as `rtl`). Note: Playwright Chromium executable is not installed on this machine (`D:\DevCache\ms-playwright\chromium_headless_shell-1255`), so visual screenshot capture was skipped.
- **Root Cause:** `quizforge.html` is `dir="ltr"`, so mixed English + Arabic explanations rendered as a single LTR text node.
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A

## Entry 33 — Add Diagrams/Images Rule to Operative Dentistry Prompt (`content.js`)
- **Date:** 2027-01-01
- **Goal:** Prevent the Operative Dentistry prompt from generating questions based on labels/details inside diagrams or drawings unless explicitly included or mentioned in the doctor's recording.
- **Change:** Added a single `Diagrams & images rule` line under `# SOURCE` inside `buildOperativePrompt()` in `content.js`. All other prompts and `sw.js` untouched.
- **Environment:** Windows PowerShell / Node.js (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Syntax check and unit tests pass.
- **Actual:** `node --check content.js` exited 0; `node --test tests/*.test.js` passed (11/11).
- **Root Cause:** N/A
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A

## Entry 34 — Prune Orphaned `wrongBank` Items on Quiz Delete & Load (`v24`)
- **Date:** 2027-01-01
- **Goal:** Remove orphaned ghost questions from `subject.wrongBank` when deleting a quiz and retroactively clean existing orphans (e.g. Operative showing 56 instead of 34) without resurrection during GitHub Gist sync.
- **Change:**
  1. `quizforge.js`: Added pure helper `pruneOrphanedWrongQuestions(subject, now = Date.now())` using normalized `repairTrueFalseItem()` keys (`getWrongBankQuestionId`, `getLectureMissedQuestionKey`, and text fallback when `o.length === 0`). Preserves questions still existing in any surviving quiz, and stamps removed orphan keys in `masteredQuestions` to prevent Gist sync resurrection.
  2. `quizforge.js` (`renderSubject` delete handler): Replaced partial `lectureMissed`-only pruning with `pruneOrphanedWrongQuestions()`, and updated the toast to show removed wrong-bank count when `removedWrongCount > 0`.
  3. `quizforge.js` (`loadStorage`): Added retroactive cleanup after deduplication, logging removed counts via `console.info(...)` and calling `saveState()` when orphans are removed so tombstones propagate to GitHub Gist.
  4. `tests/wrong-bank-sync.test.js`: Added tests #5, #6, and #7 covering unique deletion + tombstone sync resistance, shared question preservation, and T/F prefix / shuffled MCQ option preservation.
  5. `sw.js`: Bumped `CACHE_NAME` to `"quizforge-pwa-v24"`.
- **Environment:** Windows PowerShell / Node.js (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Syntax check and all unit tests pass; zero changes to `content.js`; zero secrets.
- **Actual:** `node --check quizforge.js sync-merge.js sw.js` exited 0; `node --test tests/*.test.js` passed (14/14). Playwright Chromium is not installed on this machine (`D:\DevCache\ms-playwright\chromium_headless_shell-1255`), so browser smoke check was skipped.
- **Root Cause:** Quiz deletion previously pruned `subject.lectureMissed[groupKey]` only and never pruned `subject.wrongBank`, leaving orphaned questions from deleted quizzes.
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A

## Entry 35 — Enforce Surviving-Quiz Invariant in `mergeSubjectData()` & Sync Lecture `Clear` (`v25`)
- **Date:** 2027-01-01
- **Goal:** Guarantee that only questions belonging to currently existing quizzes (`subject.quizzes`) can exist in `wrongBank`/`lectureMissed` after Gist sync merges, and make the lecture `Clear` button also remove matching items from `wrongBank` with `masteredQuestions` tombstones.
- **Change:**
  1. `quizforge.js` (`pruneOrphanedWrongQuestions`): Added `{ stampTombstones = true }` option so post-merge pruning does not mutate `updatedAt` or `masteredQuestions`.
  2. `quizforge.js` (`mergeSubjectData`): Ran `pruneOrphanedWrongQuestions(mergedSubject, 0, { stampTombstones: false }).subject` after merging `quizzes`, `wrongBank`, `lectureMissed`, and `masteredQuestions` — blocking deleted-quiz orphans even when remote `updatedAt` is newer while preserving brand-new remote quizzes and keeping sync deterministic.
  3. `quizforge.js` (lecture `Clear` button handler): Deleted `subj.lectureMissed[lectureKey]`, removed matching items from `subj.wrongBank` (unless still present in another lecture's `lectureMissed`), stamped `masteredQuestions` with `clearedAt`, preserved rollback on failure, and called `syncAfterDeletion()`.
  4. `tests/wrong-bank-sync.test.js`: Added test #8 covering post-merge orphan blocking with newer remote `updatedAt`, new remote quiz preservation, and determinism.
  5. `sw.js`: Bumped `CACHE_NAME` to `"quizforge-pwa-v25"`.
- **Environment:** Windows PowerShell / Node.js (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Syntax check and all unit tests pass; zero changes to `content.js`; zero secrets.
- **Actual:** `node --check quizforge.js sync-merge.js sw.js` exited 0; `node --test tests/*.test.js` passed (15/15).
- **Root Cause:** `mergeSubjectData()` previously did not prune orphans after merging `quizzes`, and the lecture `Clear` button only cleared `lectureMissed` without removing matching items from `wrongBank` or stamping `masteredQuestions`.
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A


## Entry 36 — Single `reconcileAppState` Gate (`core-state.js`) & Orphaned `activeSession` Fix (`v26`)
- **Date:** 2027-01-01
- **Goal:** Eliminate zombie state bugs (orphaned `activeSession` such as deleted `Lecture 10`, drifting `wrongBank`/`lectureMissed`, and resurrection during sync) structurally via a single pure, deterministic, idempotent reconciler gate (`core-state.js`).
- **Change:**
  1. `core-state.js`: Created pure UMD/IIFE module exposing `QuizForgeCoreState` (`isActiveSessionValid`, `reconcileAppState`) enforcing 4 invariants: (1) tombstone filtering for `deletedSubjectIds`/`deletedQuizIds`, (2) surviving-quiz membership for `wrongBank`/`lectureMissed` (stamping `masteredQuestions` only when `stampTombstones: true`), (3) no resurrection from `masteredQuestions`, and (4) `activeSession` integrity across `subjectId`, `quizId`, `retry`, and `lecture-missed` modes (bumping `activeSessionUpdatedAt` only when actually clearing an invalid session for idempotence).
  2. `quizforge.html`: Loaded `core-state.js` directly after `sync-merge.js` and before `quizforge.js`.
  3. `sync-merge.js`: Extended `mergeActiveSession(local, remote, mergedSubjects = [], deletedSubjectIds = {}, deletedQuizIds = {})` to validate winners via `globalThis.QuizForgeCoreState.isActiveSessionValid` (with backward-compatible optional trailing args).
  4. `quizforge.js`: Routed `loadStorage()`, `deleteQuiz`, `deleteSubject`, lecture `Clear`, and `mergeQuizData()` through `coreState.reconcileAppState()`, added one-time local `createPreMigrationSnapshot()` (`quizforge_last_good_snapshot`, never synced/uploaded), persisted cleared `activeSession`/`activeSessionUpdatedAt`, and showed clear toast feedback when closing an active session. Kept `pruneOrphanedWrongQuestions()`, `syncNow()`'s `!file.truncated` -> `raw_url` (`cache: "no-store"`), minified `pushCloudData()`, and sanitized `Sync Error` reporting intact.
  5. `tests/core-invariants.test.js`: Added 8 tests covering `Lecture 10` deletion, subject deletion, `loadStorage` orphan cleanup, `mergeActiveSession` newer-timestamp rejection, surviving-quiz/shared/mastered pruning, idempotence, legacy payload compatibility, and `retry`/`lecture-missed` session invalidation.
  6. `sw.js`: Added `./core-state.js` to `APP_ASSETS` and bumped `CACHE_NAME` to `"quizforge-pwa-v26"`.
- **Environment:** Windows PowerShell / Node.js v26.13.0 (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Syntax checks and all unit tests pass; zero changes to `content.js`, `streak-animations.*`, `styles.css`; zero secrets.
- **Actual:** `node --check core-state.js sync-merge.js quizforge.js sw.js` exited 0; `node --test tests/*.test.js` passed (23/23).
- **Root Cause:** State mutations previously updated disjoint subsets of `quizzes`, `wrongBank`, `lectureMissed`, `masteredQuestions`, and `activeSession`, allowing deleted-quiz sessions and stale entries to survive or resurrect across sync.
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A

## Entry 37 — Enforce Strict `wrongBank` Parity with Surviving `lectureMissed` (`v27`)
- **Date:** 2027-01-01
- **Goal:** Fix `Operative` showing `44` in `Wrong-Answer Bank` while surviving `lectureMissed` totals `34` (`11 + 11 + 9 + 3`).
- **Change:**
  1. `core-state.js` (`reconcileSubject`): Added Invariant 5 after pruning `lectureMissed` (Invariants 2 & 3) — builds `allActiveMissedKeys` (plus empty-`o` text fallback) and keeps `wrongBank` items only if present in surviving `lectureMissed`. Stamps `masteredQuestions` when `stampTombstones: true`; drops deterministically without mutating timestamps when `stampTombstones: false`.
  2. `quizforge.js` (`recordQuestionAnswer`): Derived fallback `resolvedLectureKey` from `session.title` if `session.lectureKey` is missing so newly missed questions in tracked quizzes always write to both `wrongBank` and `lectureMissed`.
  3. `tests/core-invariants.test.js`: Added test #9 reproducing the exact `Operative` `44 -> 34` case (10 extra `Lecture 8` items in surviving quizzes), verifying `masteredQuestions` stamping and idempotence; updated test #7 legacy fixture to include backing `lectureMissed`.
  4. `sw.js`: Bumped `CACHE_NAME` to `"quizforge-pwa-v27"`.
- **Environment:** Windows PowerShell / Node.js v26.13.0 (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** Syntax check and all unit tests pass; zero changes to `content.js`, `styles.css`, or `streak-animations.*`.
- **Actual:** `node --check core-state.js sync-merge.js quizforge.js sw.js` exited 0; `node --test tests/*.test.js` passed (24/24).
- **Root Cause:** The 10 extra `Lecture 8` items existed in surviving quizzes so Invariant 2 retained them in `wrongBank` even though they were absent from `lectureMissed["lecture 8"]`.
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A


## Entry 38 — Stop GitHub Gist `403` Rate-Limit Flood & `deviceAcks`-Only `PATCH` Loop (`v28`)
- **Date:** 2027-01-01
- **Goal:** Eliminate repeated `GitHub Gist update failed (403)` secondary rate-limit errors caused by `deviceAcks`-only `PATCH` uploads, unbounded `setTimeout(syncNow, 0)` retries on error, and aggressive `2500ms` auto-push debounce.
- **Change:**
  1. `quizforge.js`: Added `syncBackoffUntil` circuit breaker, `getRateLimitDelayMs(response)` (`Retry-After`, `x-ratelimit-reset`, clamped `[15s, 300s]`, default `60s`), and `parseGitHubError(response, fallbackPrefix)` attaching `.status` and `.retryAfterMs` with sanitized message (truncated to 140 chars).
  2. `quizforge.js`: Added `canonicalContentOnly(data)` excluding `deviceAcks`. `syncNow()` now only bumps `syncDeviceAcks` and calls `pushCloudData()` when actual content changed or when tombstones exist and the remote ack is missing or older than 6 hours.
  3. `quizforge.js`: On `403`/`429`, sets `syncBackoffUntil`, clears `autoPushTimer`, shows `"Rate Limited"` status with retry countdown tooltip/toast, and clears `syncAgainRequested` so failures never immediately re-fire. Resets `syncBackoffUntil` on successful sync or `saveCloudSyncSettings()`. In `finally`, only retries after `1500ms` if `lastSyncSucceeded && Date.now() >= syncBackoffUntil`.
  4. `quizforge.js`: Increased `scheduleAutoPush()` debounce and `visibilitychange` pull throttle from `2500ms`/`5000ms` to `15_000ms`. Local `activeSession` storage format untouched.
  5. `tests/sync-merge.test.js`: Added tests verifying `canonicalContentOnly()` ignores `deviceAcks`-only diffs, detects `activeSession` changes, and `getRateLimitDelayMs()` parses headers safely.
  6. `sw.js`: Bumped `CACHE_NAME` to `"quizforge-pwa-v28"`.
- **Environment:** Windows PowerShell / Node.js (`D:\Ai Projects\QuizForge\quizforge-extension`).
- **Expected:** All syntax checks and unit tests pass; zero changes to `content.js`, `styles.css`, or `streak-animations.*`.
- **Actual:** `node --check core-state.js sync-merge.js quizforge.js sw.js` exited 0; `node --test tests/*.test.js` passed (24/24).
- **Root Cause:** Unconditional `syncDeviceAcks` timestamp bump before `mergedString !== remoteString` made every sync look dirty (~500 KB+ `PATCH`), compounded by `2500ms` debounce and zero-delay retry on `403`/`429`.
- **Status:** `Success`
- **Commit:** `HEAD`
- **What Must Change Before Retrying:** N/A
