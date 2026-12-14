/**
 * QuizForge Background Service Worker (Manifest V3)
 * Opens or focuses the full-page QuizForge web app tab.
 */

const QUIZFORGE_URL = chrome.runtime.getURL("quizforge.html");

async function openOrFocusQuizForge() {
  try {
    const tabs = await chrome.tabs.query({ url: `${QUIZFORGE_URL}*` });
    if (tabs.length > 0) {
      const targetTab = tabs[0];
      if (targetTab.windowId !== undefined) {
        await chrome.windows.update(targetTab.windowId, { focused: true });
      }
      await chrome.tabs.update(targetTab.id, { active: true });
      return { ok: true, action: "focused", tabId: targetTab.id };
    }
    const created = await chrome.tabs.create({ url: QUIZFORGE_URL });
    return { ok: true, action: "created", tabId: created.id };
  } catch (err) {
    console.error("QuizForge: Failed to open/focus tab", err);
    return { ok: false, error: err.message };
  }
}

chrome.action.onClicked.addListener(() => {
  openOrFocusQuizForge();
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message && message.type === "OPEN_QUIZFORGE") {
    openOrFocusQuizForge().then(sendResponse);
    return true; // Keep message channel open for async response
  }
  return false;
});
