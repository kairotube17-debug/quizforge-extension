# QuizForge — Agent Rules

- Read `FLOORPLAN.md` and `docs/HISTORY.md` before starting any work.
- Never repeat a failed attempt from `docs/HISTORY.md` without stating what changed.
- Never modify unrelated projects (`D:\Tools`, `D:\sprayer-vpn-android`, `C:\Users\MN\.gemini`).
- Never run `rebuild-floorplan.ps1`.
- Never commit or push secrets, GitHub tokens, Gist IDs, or credentials.
- After ANY QuizForge code/UI edit, run all checks:
  - `node --check quizforge.js sw.js`
  - `node --test tests/*.test.js`
  - `node "D:\Ai Projects\Tools\WebDesignTools\verify-quizforge.mjs"` (for UI changes)
- Once ALL checks pass and zero secrets exist, automatically:
  1. Bump `CACHE_NAME` in `sw.js` if any frontend/PWA file changed.
  2. Update `FLOORPLAN.md` and `docs/HISTORY.md`.
  3. Commit locally and run `git push origin main` so mobile PWA stays in sync.
- Never push if any check fails or if secrets are detected.
