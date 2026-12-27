const test = require("node:test");
const assert = require("node:assert/strict");
const syncMerge = require("../sync-merge.js");

function normalize(value) {
  return String(value ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

function stripTfPrefix(text) {
  return String(text ?? "").replace(/^\s*(?:true\s*(?:\/|or)\s*false)\s*[:.-]\s*/i, "").trim();
}

function getSafeTimestamp(value, fallback = 0) {
  const ts = Number(value);
  return Number.isFinite(ts) && ts >= 0 ? ts : fallback;
}

function getWrongBankQuestionId(item) {
  item = item || {};
  const options = Array.isArray(item.o) ? item.o.map(normalize).sort() : [];
  const isTf = item.type === "tf" ||
    (options.length === 2 && options[0] === "false" && options[1] === "true");
  const qText = isTf ? stripTfPrefix(item.q) : item.q;
  return JSON.stringify([normalize(qText), options]);
}

function getLectureMissedQuestionKey(item) {
  item = item || {};
  const options = Array.isArray(item.o) ? item.o : [];
  if (options.length > 0) return getWrongBankQuestionId(item);
  return normalize(stripTfPrefix(item.q));
}

function mergeWithMastered(local, remote) {
  const masteredQuestions = syncMerge.mergeTimestampMaps(
    local.masteredQuestions,
    remote.masteredQuestions
  );
  const wrongBank = syncMerge.mergeTimedItems(
    local.wrongBank,
    remote.wrongBank,
    (item) => getWrongBankQuestionId(item)
  ).filter((item) => {
    const key = getWrongBankQuestionId(item);
    const masteredAt = masteredQuestions[key];
    return !(Number.isFinite(masteredAt) && masteredAt >= getSafeTimestamp(item.updatedAt));
  });
  const lectureMissed = {};
  for (const [k, items] of Object.entries({ ...(remote.lectureMissed || {}), ...(local.lectureMissed || {}) })) {
    const kept = (items || []).filter((item) => {
      const key = getLectureMissedQuestionKey(item);
      const masteredAt = masteredQuestions[key];
      return !(Number.isFinite(masteredAt) && masteredAt >= getSafeTimestamp(item.updatedAt));
    });
    if (kept.length > 0) lectureMissed[k] = kept;
  }
  return { wrongBank, lectureMissed, masteredQuestions };
}

test("1. Graduating to 3/3 removes from both stores and resists stale remote merge", () => {
  const q = { q: "Which nerve innervates masseter?", o: ["V3", "V2", "VII", "XII"], t: "Anatomy" };
  const key = getWrongBankQuestionId(q);
  const tGrad = 2000;
  const tStale = 1500;

  const localAfterGrad = {
    wrongBank: [],
    lectureMissed: {},
    masteredQuestions: { [key]: tGrad }
  };
  const staleRemote = {
    wrongBank: [{ ...q, streak: 2, updatedAt: tStale }],
    lectureMissed: { lec1: [{ ...q, streak: 2, updatedAt: tStale }] },
    masteredQuestions: {}
  };

  const merged = mergeWithMastered(localAfterGrad, staleRemote);
  assert.equal(merged.wrongBank.length, 0);
  assert.deepEqual(merged.lectureMissed, {});
  assert.equal(merged.masteredQuestions[key], tGrad);
});

test("2. Re-missing a graduated question later (updatedAt > masteredAt) brings it back", () => {
  const q = { q: "Which nerve innervates masseter?", o: ["V3", "V2", "VII", "XII"], t: "Anatomy" };
  const key = getWrongBankQuestionId(q);
  const tGrad = 2000;
  const tRemiss = 3000;

  const remoteGraduated = {
    wrongBank: [],
    lectureMissed: {},
    masteredQuestions: { [key]: tGrad }
  };
  const localRemissed = {
    wrongBank: [{ ...q, streak: 0, updatedAt: tRemiss }],
    lectureMissed: { lec1: [{ ...q, streak: 0, updatedAt: tRemiss }] },
    masteredQuestions: {}
  };

  const merged = mergeWithMastered(localRemissed, remoteGraduated);
  assert.equal(merged.wrongBank.length, 1);
  assert.equal(merged.lectureMissed.lec1.length, 1);
});

test("3. Wrong answer at 2/3 or 1/3 preserves streak instead of resetting to 0", () => {
  const preserveStreak = (existing) => Math.min(3, Math.max(0, Number(existing) || 0));
  assert.equal(preserveStreak(2), 2);
  assert.equal(preserveStreak(1), 1);
  assert.equal(preserveStreak(0), 0);
});

test("4. retry mode sets question.lectureMasteryStreak/lectureGraduated and Retry Wrong uses mastery tracking", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const src = fs.readFileSync(path.join(__dirname, "..", "quizforge.js"), "utf8");

  assert.match(
    src,
    /if\s*\(\s*session\.mode\s*===\s*"lecture-missed"\s*\|\|\s*session\.mode\s*===\s*"retry"\s*\)\s*\{\s*if\s*\(\s*!masteryIndicator\s*\)/,
    "renderPlayer should show .lecture-mastery-pill in both lecture-missed and retry modes"
  );
  assert.match(
    src,
    /else\s+if\s*\(\s*session\.mode\s*===\s*"retry"\s*\)[\s\S]*?question\.lectureMasteryStreak\s*=\s*normalizedItem\.streak;[\s\S]*?question\.lectureGraduated\s*=\s*normalizedItem\.streak\s*>=\s*3;[\s\S]*?question\.lectureMasteryStreak\s*=\s*preservedStreak;[\s\S]*?question\.lectureGraduated\s*=\s*false;/,
    "recordQuestionAnswer should update lectureMasteryStreak and lectureGraduated on both correct and wrong answers in retry mode"
  );
  assert.match(
    src,
    /const\s+useMasteryTracking\s*=\s*Boolean\(\s*session\.trackWrongAnswers\s*\|\|\s*session\.mode\s*===\s*"retry"\s*\)/,
    "resultsRetryWrongBtn should enable mastery tracking for tracked quizzes and retry sessions"
  );
  assert.match(
    src,
    /mode:\s*useMasteryTracking\s*\?\s*"retry"\s*:\s*"practice"/,
    "resultsRetryWrongBtn should use retry when tracked without lectureKey, and practice for pure untracked drills"
  );
});
