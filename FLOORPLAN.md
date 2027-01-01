# QuizForge — Architecture Floorplan

> Last updated: 2026-12-27 (verified directly from source files in `D:\Ai Projects\QuizForge\quizforge-extension`).

## 1. Project Overview
QuizForge is a dual-mode academic quiz tool:
- **Chrome Extension (Manifest V3)**: Integrates into Google AI Studio (`https://aistudio.google.com/*`) with a docked left-sidebar toolbar, prompt builders (standard + Oral Biology exam modes + New Variant), automatic Helium model selection, resilient JSON extraction, and one-click handoff into the full-page quiz app.
- **Standalone / PWA Quiz App**: `quizforge.html` (with `index.html` redirect, `app.webmanifest`, and `sw.js`) runs independently using `localStorage` fallback and optional two-way GitHub Gist cloud sync.

## 2. Files & Roles

| Path | Role |
|---|---|
| `manifest.json` | MV3 manifest (`QuizForge` v1.0.0), permissions, host permissions, background SW, content scripts (`parser.js`, `content.js`, `content.css`). |
| `background.js` | MV3 service worker: `openOrFocusQuizForge()`, `chrome.action.onClicked`, `chrome.runtime.onMessage` (`OPEN_QUIZFORGE`). |
| `parser.js` | `QuizForgeParser` (`parseQuizJson`, `parseQuizJsonWithDiagnostic`, `repairJson`, `parseBalancedObject`, `normalizeItem`, `stripTfPrefix`) supporting `mcq`, `tf`, and `essay`. |
| `content.js` | AI Studio content script: `injectToolbar()`, `setupSidebarDockingAndOverlayGuard()`, `findLeftSidebar()`, `computeSidebarSlot()`, `tryAutoSelectHelium()`, `buildQuizPrompt()`, `buildOralBiologySinglePrompt()`, `buildOralBiologyChapterPrompt()`, `buildOralBiologyFinalPrompt()`, `NEW_VARIANT_PROMPT`, `tryInjectTurnButton()`, `extractAfterRender()`, `saveAndOpenQuiz()`. |
| `content.css` | Styles for the docked left-sidebar toolbar and inline AI Studio turn buttons. |
| `quizforge.html` | Full-page quiz app shell (6 themes, sidebar navigation, player, results, sync & settings modals). |
| `theme-init.js` | Early synchronous theme initializer (reads `quizforge_theme` from `localStorage`, sets `data-theme` and `theme-color` meta). Supports `midnight`, `oled`, `nordic`, `forest`, `he-slide`, `light`. |
| `styles.css` | Complete CSS for `quizforge.html` across all 6 themes and mobile layouts. |
| `quizforge.js` | Core app logic: `loadStorage()`, `saveState()`, `openPendingQuizModal()`, `getLectureGroups()`, `startQuizSession()`, `renderPlayer()`, `recordQuestionAnswer()`, `finishQuizSession()`, `renderResults()`, `copyBoosterPrompt()`, `Streak` & `StreakSettings`, `triggerAutoBackup()`, `syncNow()`, `pushCloudData()`, `mergeSubjectData()`, `mergeLectureMissedMaps()`. |
| `sync-merge.js` | `QuizForgeSyncMerge` (`mergeTimedItems`, `mergeQuizItems`, `filterTombstonedData`, `mergeTimestampMaps`, `pruneAcknowledgedTombstones`, `mergeActiveSession` with `deletedSubjectIds`/`deletedQuizIds` validation via `QuizForgeCoreState`, `TOMBSTONE_RETENTION_MS` = 30 days). |
| `core-state.js` | `QuizForgeCoreState` — pure single reconciler gate (`isActiveSessionValid`, `reconcileAppState`) enforcing 5 invariants (tombstone filtering, surviving-quiz membership, no resurrection from `masteredQuestions`, `activeSession` integrity across `quizId`/`subjectId`/`retry`/`lecture-missed`, and strict `wrongBank` parity with surviving `lectureMissed`). |
| `app.webmanifest` | PWA manifest (`start_url: ./quizforge.html`, `display: standalone`, `portrait`, icons `192`/`512`). |
| `index.html` | Redirect shim to `./quizforge.html`. |
| `sw.js` | Service Worker (`quizforge-pwa-v28`) caching `APP_ASSETS` (including `./index.html`, `./theme-init.js`, `./core-state.js`, `./streak-animations.css`, `./streak-animations.js`, and all `assets/sprites/.../*.png` frames + `manifest.json`) with network-first fetch fallback. |
| `streak-animations.js` | `QuizForgeStreakAnimations` — Real Game Sprite Edition (Mario SMW, Hulk SNES, Spider-Man Arcade, Goku 3DS) loaded locally from `assets/sprites/` with `ctx.imageSmoothingEnabled = false` and WAAPI DOM card physics. |
| `assets/sprites/` | Local offline transparent PNG sprite frames (`mario/`, `hulk/`, `spidey/`, `goku/`) + `manifest.json`. |
| `streak-animations.css` | GPU-only (`transform`, `opacity`), non-blocking (`pointer-events: none`), theme-aware styles for `.qf-sk-overlay`, pixel plates, modern badges, focus edge glow, mobile safe-area offsets, and `prefers-reduced-motion`. |
| `icons/` | `icon16.png`, `icon48.png`, `icon128.png` (extension), `icon-192.png`, `icon-512.png` (PWA). |
| `tests/sync-merge.test.js` | Unit tests for `sync-merge.js` (not executed in this docs pass). |
| `tests/core-invariants.test.js` | Unit tests for `core-state.js` & `sync-merge.js` covering all 4 invariants, Lecture 10 orphan `activeSession` cleanup, remote newer-timestamp rejection, idempotence, and legacy payload compatibility. |
| `tests/streak-animations.test.js` | Unit tests for `streak-animations.js` (`isMilestoneStreak`, `getMilestoneTier`, `normalizeStreakStyle`, `pickAnimationStyle`, `getMilestoneHeadline`). |
| `README.md` | Existing project readme (stale relative to recent changes). |
| `repomix-output.xml` | Generated repo bundle (stale/large; not updated in this pass). |
| `review_bundle.txt` | Ignored local review bundle (listed in `.gitignore`). |
| `.gitignore` | Ignores `.env`, `Thumbs.db`, `.DS_Store`, `review_bundle.txt`. |

## 3. Architecture & Communication Flow
1. **AI Studio -> Extension Storage -> Quiz App**:
   `content.js` + `parser.js` -> `chrome.storage.local` (`pendingQuiz`, `subjects`, `lastSelectedSubjectId`, `oralBiologyMode`) -> `chrome.runtime.sendMessage({ type: "OPEN_QUIZFORGE" })` -> `background.js` (`openOrFocusQuizForge()`) -> `quizforge.html` + `quizforge.js` (`openPendingQuizModal()`).
2. **Live Sync Between Tabs**:
   `chrome.storage.onChanged` keeps `quizforge.js` and `content.js` synchronized on subject/mode updates.

## 4. Permissions & Host Access (`manifest.json`)
- **Permissions**:
  - `storage`: persist subjects, quizzes, pending quiz, active session, sync metadata, and preferences.
  - `tabs`: query/focus/create the `quizforge.html` tab.
  - `unlimitedStorage`: allow large quiz banks without quota failures.
  - `downloads`: write auto-backup JSON to `QuizForge/quizforge-autobackup.json`.
- **Host Permissions**:
  - `https://aistudio.google.com/*`: inject `parser.js`, `content.js`, `content.css`.
  - `https://api.github.com/*`: GitHub Gist API read/write for cloud sync.
  - `https://gist.githubusercontent.com/*`: fetch raw Gist sync payload (`quizforge-sync.json`).

## 5. Storage, Backups & GitHub Gist Sync
- **`chrome.storage.local` keys**: `subjects`, `pendingQuiz`, `activeSession`, `autoBackupEnabled`, `gistId`, `githubToken`, `deletedQuizIds`, `deletedSubjectIds`, `syncDeviceAcks`, `lastSelectedSubjectId`, `oralBiologyMode`, `includeTrueFalse`.
- **`localStorage` keys**: `quizforge_theme`, `quizforge_streak_settings`, plus JSON fallback copies of storage keys when running outside the extension (PWA/standalone mode).
- **Auto-Backup**: `triggerAutoBackup()` calls `chrome.downloads.download` to overwrite `QuizForge/quizforge-autobackup.json` using a `Blob` object URL (revoked on completion/interruption or timeout); runs on quiz finish, subject deletion, and backup import (not per question), and pauses for the session with a toast if canceled by the browser's "Ask where to save" dialog.
- **GitHub Gist Two-Way Sync**: `syncNow()` and `pushCloudData()` sync `quizforge-sync.json` via GitHub Gist API using `QuizForgeSyncMerge` tombstone filtering (`deletedQuizIds`, `deletedSubjectIds`, `syncDeviceAcks`, 30-day retention) and `mergeActiveSession()` (`activeSession` + `activeSessionUpdatedAt` LWW with zero-resurrection tombstone).

## 6. How to Run & Test
- **Chrome Extension (MV3)**: Open `chrome://extensions/`, enable Developer mode, click **Load unpacked**, select `D:\Ai Projects\QuizForge\quizforge-extension`. Open `https://aistudio.google.com/` to test toolbar injection/extraction and click the toolbar icon to open `quizforge.html`.
- **PWA / Standalone**: Serve `D:\Ai Projects\QuizForge\quizforge-extension` over HTTP(S) and open `index.html` or `quizforge.html` to test `app.webmanifest` and `sw.js`.

## 7. Current Status
- **Verified on disk**: All core files, `icons/`, `assets/sprites/`, and `.git` history (UI fixes: `.player-nav` inside `.player-main`, removed `due for review` / `due` UI, added `#subject-view-total-questions`, and bumped `sw.js` to `quizforge-pwa-v15`).
- **Unverified runtime areas**: Extension loading in Chrome, live AI Studio DOM injection/extraction, GitHub Gist sync round-trip, PWA offline caching, and `tests/sync-merge.test.js` were NOT executed during this documentation pass.

## 8. Known Issues & Technical Debt
- `content.js`: duplicate `setCountForSubject(subjectId)`, unused `findLatestQuiz()`, `#qf-ob-mode-wrap` `hidden` vs `.qf-hidden`, and `setStatus()` Oral Biology `n` message (all resolved 2026-12-27).
- `quizforge.js`: `mergeSubjectData()` merges `lectureMissed` via `mergeLectureMissedMaps(latest.lectureMissed, earlier.lectureMissed)` (fixed 2026-12-27; retry mastery sync, T/F prefix key alignment, `loadStorage()` dedupe logging, and `lectureMissed` orphan cleanup on quiz delete also applied).
- `quizforge.js`: `triggerAutoBackup()` now uses a `Blob` object URL instead of a `data:` URI (fixed 2026-12-27; removed per-question calls in `recordQuestionAnswer()` and added `USER_CANCELED` session pause).
- `quizforge.js`: `githubToken` is stored in plaintext in `chrome.storage.local` / `localStorage` fallback.
- `sw.js`: `APP_ASSETS` (`quizforge-pwa-v10`) includes `./theme-init.js` and `./index.html`.
- `README.md` and `repomix-output.xml` are stale relative to recent commits.

## 9. Attempt Index (see `docs/HISTORY.md`)
- `e2d42d6` (2026-12-14) — Initial commit: QuizForge Chrome Extension (`Success`)
- `9adc89f` (2026-12-14) — Add automatic two-way GitHub Gist cloud sync (`Success`)
- `208dd1d`–`c0c7c0a` (2026-12-14) — Android PWA setup, fullscreen display, status bar theme color (`Success`)
- `671181a` (2026-12-14) — Resilient per-object JSON repair & scroll-on-demand extraction (`Success`)
- `a487280` (2026-12-17) — Oral Biology exam prompts & comparison essay support (`Success`)
- `fd50a0e` (2026-12-17) — Fix deleted quiz resurrection during Gist sync merge (`Success`)
- `8fbf90c`–`cb8659f` (2026-12-22) — Left-sidebar docking, Helium default, Oral Biology overflow & T/F retry fix (`Success`)
- `be2e217` (2026-12-27) — Committed verified Entry 6 UI, themes, streak, parser, and sidebar updates (`content.js`, `parser.js`, `quizforge.html`, `styles.css`, `theme-init.js`) (`Success`)
- `docs-baseline` (2026-12-27) — Created `FLOORPLAN.md`, `docs/HISTORY.md`, `AGENTS.md` (`Success`)
- `wrong-bank-sync` (2026-12-27) — Fixed `mergeSubjectData()` `lectureMissed` merge, `retry` -> `lectureMissed` mastery sync, T/F prefix key alignment + `loadStorage()` dedupe logging, and `lectureMissed` orphan cleanup on quiz delete (`Success`)
- `ui-polish-v6` (2026-12-27) — Compact mobile header (no logo), Saved Quizzes sort control (`Lecture #`, `Date Newest/Oldest`), collapsible `Topic Accuracy` accordion, `quizforge-pwa-v6`, and `D:\Ai Projects\Tools\WebDesignTools` visual test harness (`Success`)
- `mobile-bottom-bar-v7` (2026-12-27) — Moved mobile `.topbar` to fixed bottom navigation bar (no name/logo, hidden in `#view-player`), hardened auto-sync (`saveState()`, `persistAnswerState()`, `finishQuizSession()`, `visibilitychange` flush), updated `AGENTS.md` auto-push workflow (<25 lines), added `WebDesignTools` Antigravity plugin metadata, and bumped `sw.js` to `quizforge-pwa-v7` (`Success`)
- `generic-prompt-tf-default` (2026-12-27) — Updated generic `buildQuizPrompt()` with Doctor-emphasis filter and strict extras exclusion, defaulted `#qf-include-tf` to `true` and persisted `includeTrueFalse` in `chrome.storage.local`; Oral Biology prompts and `NEW_VARIANT_PROMPT` untouched (`Success`)
- `custom-dropdown-concentric-v10` (2026-12-27) — Replaced native `<select>` popups (`#quiz-sort-select`, `#pending-subject-select`) with accessible theme-aware custom listbox dropdowns (`initCustomSelect` / `syncCustomSelect`), added `color-scheme: dark` to AI Studio toolbar selects, applied concentric border radii across `styles.css` & `content.css`, updated `WEB_DESIGN_CHECKLIST.md` and `verify-quizforge.mjs`, and bumped `sw.js` to `quizforge-pwa-v10` (`Success`)
- `content-debt-and-pending-dropdown-check` (2026-12-27) — Cleaned low-risk `content.js` debt (removed duplicate `setCountForSubject()` & unused `findLatestQuiz()`, switched `#qf-ob-mode-wrap` to `.qf-hidden`, fixed `setStatus()` Oral Biology label), synced `FLOORPLAN.md` Sections 7–8, and extended `verify-quizforge.mjs` to test `#pending-subject-select` positioning and keyboard nav on Desktop & Mobile (`Success`)
- `streak-animations-v11` (2026-12-27) — Added `streak-animations.js` & `streak-animations.css` (8 Retro Pixel + 3 Modern Motion + Random + Off), `<optgroup>` support in `initCustomSelect()`, wired `#streak-style-select` & `#streak-preview-btn` in `#panel-streaks`, added `tests/streak-animations.test.js`, and bumped `sw.js` to `quizforge-pwa-v11` (`Success`)
- `streak-animations-hd-v12` (2026-12-27) — Overhauled `streak-animations.js` & `streak-animations.css` into 8 high-detail HD 2D cel-shaded Canvas character/action scenes interacting with `#question-card`, `.question-navigator`, `.question-map button`, and `#explanation-panel` via WAAPI (`fill: "none"`), added legacy ID migration, smart Preview modal close inside `#view-player`, and bumped `sw.js` to `quizforge-pwa-v12` (`Success`)
- `streak-animations-real-sprites-v13` (2026-12-27) — Replaced all procedural character drawings with real local game sprite frames in `assets/sprites/` (border flood-fill cleaned from the 6 user-provided sheets), wired 4 real hero scenes (`mario-run`, `hulk-smash`, `spidey-swing`, `goku-beam`) + `minimal-focus` + `random` + `off`, deleted `tmp-sprites/`, and bumped `sw.js` to `quizforge-pwa-v13` (`Success`)
- `ui-fixes-v15` (2026-12-27) — Moved `.player-nav` inside `.player-main` (flex column `gap: 16px`), removed `due for review` / `due` UI while preserving underlying `dueAt` data, added `#subject-view-total-questions` summing all saved quizzes, and bumped `sw.js` to `quizforge-pwa-v15` (`Success`)
- `lecture-source-pill-v16` (2026-12-27) — Added `.lecture-source-pill` inside `#question-card > .question-meta` in `retry` mode (`[MCQ] [📖 Lecture X] [Mastery: X/3]`), persisted `lectureTitle` on future wrong answers with fallback lookup across `lectureMissed` and `group.quizzes` for existing items, and bumped `sw.js` to `quizforge-pwa-v16` (`Success`)
- `mobile-question-map-v17` (2026-12-30) — Mobile-only (`<= 768px`) single-row horizontal swipeable `.question-map` with horizontal pill auto-center in `renderPlayer()`, `minmax(0, 1fr)` grid guard at `<= 900px`, removed conflicting `640px` overrides, desktop 5-column grid unchanged, and bumped `sw.js` to `quizforge-pwa-v17` (`Success`)
- `mobile-player-nav-fixed-v18` (2026-12-30) — Mobile-only (`<= 768px`) locked `.player-nav` `position: fixed` full-width edge-to-edge with `padding-bottom: calc(92px + env(safe-area-inset-bottom, 0px))` on `#view-player`, removed conflicting sticky block at `640px`, desktop unchanged, and bumped `sw.js` to `quizforge-pwa-v18` (`Success`)
- `generic-prompt-v2` (2026-12-31) — Updated generic `buildQuizPrompt(questionCount, includeTrueFalse)` in `content.js` with strict dynamic `${questionCount}` and conditional `formatRule`, `falseExplainClause`, and `tfJsonNote` clauses; Oral Biology prompts, `NEW_VARIANT_PROMPT`, and `sw.js` untouched (`Success`)
- `operative-prompt` (2027-01-01) — Added `isOperativeSubject()` and `buildOperativePrompt()` in `content.js` locked to Operative Dentistry subjects only (Dr. Hanan Soliman 30-question JSON prompt); Oral Biology, generic `buildQuizPrompt()`, `NEW_VARIANT_PROMPT`, and `sw.js` untouched (`Success`)
- `sync-error-observability-v21` (2027-01-01) — Fixed `stableStringify()` `undefined` handling, removed custom auth headers on `gist.githubusercontent.com` `raw_url` fetch, added redacted `lastSyncError` logging/tooltip/manual-click toast in `syncNow()`, added `stableStringify` round-trip test, and bumped `sw.js` to `quizforge-pwa-v21` (`Success`)
- `gist-truncated-raw-url-v22` (2027-01-01) — Fixed `syncNow()` to fetch `file.raw_url` (`cache: "no-store"`) when `file.truncated` is true or `SyntaxError` fallback, minified `pushCloudData()` JSON payload, added unit assertions in `tests/sync-merge.test.js`, and bumped `sw.js` to `quizforge-pwa-v22` (`Success`)
- `operative-tf-toggle` (2027-01-01) — Added dynamic `includeTrueFalse` toggle support to `buildOperativePrompt()` in `content.js` reusing `#qf-include-tf` (`Include T/F` label for Operative, hides `Qs` input only); replaces the 4 T/F items with 4 MCQ definition/EXCEPT questions when unchecked (`Success`)
- `operative-diagrams-rule` (2027-01-01) — Added explicit diagrams/images exclusion rule inside `buildOperativePrompt()` (`# SOURCE`) in `content.js` allowing diagram details only when explicitly included or mentioned in the doctor's recording (`Success`)
- `lecture-missed-clear-tombstone-v20` (2026-12-31) — Added `lectureMissedClearedAt` per-lecture tombstone timestamp map in `quizforge.js` (`normalizeSubject`, `mergeSubjectData`, Clear button handler) so clearing a lecture's missed questions persists across Gist sync merges while still allowing newly missed questions (`updatedAt > clearedAt`), and bumped `sw.js` to `quizforge-pwa-v20` (`Success`)
- `bidi-explanations-v23` (2027-01-01) — Added `detectTextDirection()`, `splitBidiBlocks()`, and `renderBidiBlocks()` in `quizforge.js`, wired into `renderExplanationPanel()` and `createExplanationElement()`, added isolated RTL/LTR `.bidi-block` and `unicode-bidi: plaintext` rules in `styles.css`, and bumped `sw.js` to `quizforge-pwa-v23` (`Success`)
- `wrong-bank-orphan-prune-v24` (2027-01-01) — Added `pruneOrphanedWrongQuestions()` in `quizforge.js`, wired into quiz deletion and retroactive `loadStorage()` cleanup with `masteredQuestions` tombstones to prevent Gist resurrection, added 3 unit tests in `tests/wrong-bank-sync.test.js`, and bumped `sw.js` to `quizforge-pwa-v24` (`Success`)
- `wrong-bank-merge-invariant-v25` (2027-01-01) — Added `{ stampTombstones = true }` option to `pruneOrphanedWrongQuestions()`, ran post-merge deterministic prune (`stampTombstones: false`) inside `mergeSubjectData()` after `quizzes` merge, updated lecture `Clear` handler to also remove from `wrongBank` (unless shared) and stamp `masteredQuestions`, added test #8, and bumped `sw.js` to `quizforge-pwa-v25` (`Success`)
- `core-state-reconciler-v26` (2027-01-01) — Added `core-state.js` (`QuizForgeCoreState`: `isActiveSessionValid`, `reconcileAppState`) enforcing all 4 invariants (tombstones, surviving-quiz membership, no resurrection from `masteredQuestions`, and `activeSession` integrity including `quizId`/`retry`/`lecture-missed`), wired into `quizforge.html`, `sync-merge.js`, `quizforge.js` (`loadStorage`, `deleteQuiz`, `deleteSubject`, lecture `Clear`, `mergeQuizData`), added one-time `quizforge_last_good_snapshot` rollback helper, added `tests/core-invariants.test.js`, and bumped `sw.js` to `quizforge-pwa-v26` (`Success`)
- `wrong-bank-parity-v27` (2027-01-01) — Added Invariant 5 to `core-state.js` enforcing strict `wrongBank` parity with surviving `lectureMissed` items (`44 -> 34` in `Operative`, stamping `masteredQuestions` when `stampTombstones: true`), ensured `recordQuestionAnswer()` derives fallback `lectureKey` from `session.title` when missing, added test #9 in `tests/core-invariants.test.js`, and bumped `sw.js` to `quizforge-pwa-v27` (`Success`)
- `sync-rate-limit-fix-v28` (2027-01-01) — Added GitHub Gist `403`/`429` circuit breaker (`syncBackoffUntil`, `getRateLimitDelayMs`, `parseGitHubError`), `canonicalContentOnly()` to eliminate `deviceAcks`-only spurious `PATCH` loops, increased `scheduleAutoPush()` and `visibilitychange` throttles to `15_000` ms, added unit tests in `tests/sync-merge.test.js`, and bumped `sw.js` to `quizforge-pwa-v28` (`Success`)
