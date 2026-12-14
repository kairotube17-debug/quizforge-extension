# QuizForge — Chrome Extension (Manifest V3)

**QuizForge** integrates directly with [Google AI Studio](https://aistudio.google.com/) to generate high-difficulty academic quizzes from your lecture files and launch them in an interactive, full-page study app built right inside the extension.

## Features

- **AI Studio Prompt Injector**: Collapsible floating toolbar on `aistudio.google.com` with configurable question count (`5–60`, default `35`) and an optional `~30% True/False` toggle.
- **Automatic Response Detector**: Watches AI Studio model responses and injects a **🚀 Open in QuizForge** button whenever valid `{q, o}` quiz JSON is detected.
- **Full-Page QuizForge Web App**:
  - **Subject Organization**: Group quizzes by course/subject with two-tap delete protection.
  - **Interactive Quiz Player**: Supports 4-option MCQ and 2-option True/False, shuffles questions and options on every run, provides instant green/red feedback, Back/Next navigation, and a live segmented progress bar (Correct / Wrong / Remaining).
  - **Wrong-Answer Bank**: Missed questions are automatically saved per subject; Retry mode removes questions once answered correctly.
  - **Manual JSON Fallback**: Paste Quiz JSON directly inside any subject.
  - **Dark & Light Themes + Backup**: Premium glassmorphism dark mode by default, light mode toggle, and JSON Export/Import (merge or replace).

## How to Load the Unpacked Extension in Chrome

1. Download or clone this repository to your computer.
2. Open Google Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** using the toggle in the top-right corner.
4. Click **Load unpacked** in the top-left corner.
5. Select the `quizforge-extension` folder (the folder containing `manifest.json`).
6. Visit `https://aistudio.google.com/`, attach a lecture PDF/slides, use the **QuizForge** floating toolbar to insert the exam prompt, and click **🚀 Open in QuizForge** on the generated response.

## Project Structure

- `manifest.json` — Chrome Extension Manifest V3 configuration
- `background.js` — Service worker for opening/focusing `quizforge.html`
- `content.js` & `content.css` — Google AI Studio prompt injector & response detector
- `quizforge.html`, `quizforge.js`, `styles.css` — Full-page QuizForge web app
- `icons/` — Extension icons (`16x16`, `48x48`, `128x128`)
