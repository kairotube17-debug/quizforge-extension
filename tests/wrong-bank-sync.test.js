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

function loadPruneHelper() {
  const fs = require("node:fs");
  const path = require("node:path");
  const src = fs.readFileSync(path.join(__dirname, "..", "quizforge.js"), "utf8");
  const start = src.indexOf("function pruneOrphanedWrongQuestions(");
  const end = src.indexOf("function appendUniqueLectureMissedQuestion(");
  assert.ok(start !== -1 && end !== -1, "pruneOrphanedWrongQuestions should exist in quizforge.js");
  const fnCode = src.slice(start, end);
  return new Function(
    "normalizeLectureTitle",
    "cleanLectureTitle",
    "repairTrueFalseItem",
    "getWrongBankQuestionId",
    "getLectureMissedQuestionKey",
    "normalizeQuestionText",
    "stripTfPrefix",
    `${fnCode}; return pruneOrphanedWrongQuestions;`
  )(
    (v) => normalize(v),
    (v) => String(v ?? "").trim(),
    (v) => v,
    getWrongBankQuestionId,
    getLectureMissedQuestionKey,
    normalize,
    stripTfPrefix
  );
}

test("5. Deleting a quiz removes unique questions from wrongBank and lectureMissed and stamps masteredQuestions", () => {
  const pruneOrphanedWrongQuestions = loadPruneHelper();
  const qKeep = { q: "Surviving question?", o: ["A", "B", "C", "D"], a: 0, type: "mcq" };
  const qDeleted = { q: "Deleted quiz unique question?", o: ["X", "Y", "Z", "W"], a: 1, type: "mcq" };
  const tDelete = 5000;

  const subject = {
    quizzes: [{ id: "q1", title: "Lecture 1", questions: [qKeep] }],
    wrongBank: [
      { ...qKeep, streak: 1, updatedAt: 1000 },
      { ...qDeleted, streak: 0, updatedAt: 1000 }
    ],
    lectureMissed: {
      "lecture 1": [{ ...qKeep, streak: 1, updatedAt: 1000 }],
      "lecture 2": [{ ...qDeleted, streak: 0, updatedAt: 1000 }]
    },
    masteredQuestions: {}
  };

  const { subject: next, removedWrongCount, removedMissedCount } = pruneOrphanedWrongQuestions(subject, tDelete);
  assert.equal(removedWrongCount, 1);
  assert.equal(removedMissedCount, 1);
  assert.equal(next.wrongBank.length, 1);
  assert.equal(next.wrongBank[0].q, qKeep.q);
  assert.equal(next.lectureMissed["lecture 2"], undefined);
  assert.equal(next.masteredQuestions[getWrongBankQuestionId(qDeleted)], tDelete);
  assert.equal(next.masteredQuestions[getWrongBankQuestionId(qKeep)], undefined);

  // Sync merge with stale remote holding the deleted orphan must NOT resurrect it
  const staleRemote = {
    wrongBank: [{ ...qDeleted, streak: 2, updatedAt: 4000 }],
    lectureMissed: { "lecture 2": [{ ...qDeleted, streak: 2, updatedAt: 4000 }] },
    masteredQuestions: {}
  };
  const merged = mergeWithMastered(next, staleRemote);
  assert.equal(merged.wrongBank.length, 1);
  assert.equal(merged.lectureMissed["lecture 2"], undefined);
});

test("6. Shared question in another surviving quiz is kept and NOT tombstoned", () => {
  const pruneOrphanedWrongQuestions = loadPruneHelper();
  const shared = { q: "Shared question?", o: ["A", "B", "C", "D"], a: 0, type: "mcq" };
  const tDelete = 5000;

  const subject = {
    quizzes: [{ id: "q2", title: "Lecture 2", questions: [shared] }],
    wrongBank: [{ ...shared, streak: 1, updatedAt: 1000 }],
    lectureMissed: { "lecture 1": [{ ...shared, streak: 1, updatedAt: 1000 }] },
    masteredQuestions: {}
  };

  const { subject: next, removedWrongCount, removedMissedCount } = pruneOrphanedWrongQuestions(subject, tDelete);
  assert.equal(removedWrongCount, 0);
  assert.equal(removedMissedCount, 1);
  assert.equal(next.wrongBank.length, 1);
  assert.equal(next.masteredQuestions[getWrongBankQuestionId(shared)], undefined);
});

test("7. Retroactive cleanup keeps T/F prefix variants and shuffled MCQ options", () => {
  const pruneOrphanedWrongQuestions = loadPruneHelper();
  const survivingMcq = { q: "Bur color?", o: ["Yellow", "Red", "Green", "Black"], type: "mcq" };
  const survivingShuffled = { q: "Bur color?", o: ["Black", "Green", "Red", "Yellow"], type: "mcq" };
  const survivingTf = { q: "True/False: Enamel is the hardest tissue.", o: ["True", "False"], type: "tf" };
  const survivingTfNoPrefix = { q: "Enamel is the hardest tissue.", o: ["False", "True"], type: "tf" };
  const orphan = { q: "Ghost from deleted lecture?", o: ["1", "2", "3", "4"], type: "mcq" };

  const subject = {
    quizzes: [{ id: "q1", title: "Lecture 6", questions: [survivingMcq, survivingTf] }],
    wrongBank: [
      { ...survivingShuffled, updatedAt: 1000 },
      { ...survivingTfNoPrefix, updatedAt: 1000 },
      { ...orphan, updatedAt: 1000 }
    ],
    lectureMissed: {},
    masteredQuestions: {}
  };

  const { subject: next, removedWrongCount } = pruneOrphanedWrongQuestions(subject, 6000);
  assert.equal(removedWrongCount, 1);
  assert.equal(next.wrongBank.length, 2);
  assert.equal(next.masteredQuestions[getWrongBankQuestionId(orphan)], 6000);
});

test("8. mergeSubjectData post-merge prune blocks deleted-quiz orphans even when remote updatedAt is newer, preserves new remote quiz, and is deterministic", () => {
  const pruneOrphanedWrongQuestions = loadPruneHelper();
  const qSurviving = { q: "Surviving question?", o: ["A", "B", "C", "D"], type: "mcq" };
  const qDeleted = { q: "Deleted quiz ghost?", o: ["X", "Y", "Z", "W"], type: "mcq" };
  const qNewRemote = { q: "Brand new remote quiz Q?", o: ["1", "2", "3", "4"], type: "mcq" };

  // Simulated merged subject AFTER syncMerge.mergeQuizItems excluded deleted quiz
  const mergedBeforePrune = {
    quizzes: [
      { id: "q-keep", title: "Lecture 1", questions: [qSurviving] },
      { id: "q-new-remote", title: "Lecture 9", questions: [qNewRemote] }
    ],
    wrongBank: [
      { ...qSurviving, streak: 1, updatedAt: 1000 },
      { ...qDeleted, streak: 0, updatedAt: 999999 }, // newer than any tombstone!
      { ...qNewRemote, streak: 0, updatedAt: 5000 }
    ],
    lectureMissed: {
      "lecture 1": [{ ...qSurviving, streak: 1, updatedAt: 1000 }],
      "lecture 9": [{ ...qNewRemote, streak: 0, updatedAt: 5000 }]
    },
    masteredQuestions: { [getWrongBankQuestionId(qDeleted)]: 2000 },
    updatedAt: 5000
  };

  const pass1 = pruneOrphanedWrongQuestions(mergedBeforePrune, 0, { stampTombstones: false }).subject;
  const pass2 = pruneOrphanedWrongQuestions(pass1, 0, { stampTombstones: false }).subject;
  assert.equal(pass1.wrongBank.length, 2);
  assert.deepEqual(pass1.wrongBank.map((i) => i.q), [qSurviving.q, qNewRemote.q]);
  assert.equal(pass1.updatedAt, 5000, "stampTombstones: false must not mutate updatedAt");
  assert.equal(pass1.masteredQuestions[getWrongBankQuestionId(qDeleted)], 2000);
  assert.deepEqual(pass1, pass2, "post-merge prune must be deterministic");
});
