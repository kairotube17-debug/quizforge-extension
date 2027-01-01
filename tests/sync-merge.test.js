const assert = require("node:assert/strict");
const {
  filterTombstonedData,
  mergeActiveSession,
  mergeQuizItems,
  mergeTimestampMaps,
  pruneAcknowledgedTombstones,
  TOMBSTONE_RETENTION_MS
} = require("../sync-merge.js");

const deletedAt = Date.now();
const local = [{
  id: "subject-1",
  quizzes: [{ id: "quiz-2", title: "Lecture 7", updatedAt: deletedAt - 100 }]
}];
const staleRemote = [{
  id: "subject-1",
  quizzes: [
    { id: "quiz-1", title: "Lecture 7", updatedAt: deletedAt + 200 },
    { id: "quiz-2", title: "Lecture 7", updatedAt: deletedAt - 100 }
  ]
}];

const mergedTombstones = mergeTimestampMaps({ "quiz-1": deletedAt }, {});
const mergedQuizItems = mergeQuizItems(
  local[0].quizzes,
  staleRemote[0].quizzes,
  mergedTombstones
);
const subjects = filterTombstonedData([{
  id: "subject-1",
  quizzes: mergedQuizItems
}], {}, mergedTombstones);

assert.equal(subjects[0].quizzes.length, 1, "the grouped lecture count should drop from two quizzes to one");
assert.deepEqual(subjects[0].quizzes.map((quiz) => quiz.id), ["quiz-2"]);

const deletedSubject = filterTombstonedData(
  [{ id: "subject-deleted", quizzes: [{ id: "quiz-3" }] }],
  { "subject-deleted": deletedAt },
  {}
);
assert.equal(deletedSubject.length, 0, "a deleted subject must not return from stale sync data");

const expiredAt = deletedAt - TOMBSTONE_RETENTION_MS - 1;
assert.equal(
  pruneAcknowledgedTombstones({ old: expiredAt }, { deviceA: expiredAt - 1 }, deletedAt).old,
  expiredAt,
  "a tombstone must remain until every known device acknowledges it"
);
assert.deepEqual(
  pruneAcknowledgedTombstones({ old: expiredAt }, { deviceA: deletedAt }, deletedAt),
  {},
  "an old tombstone can be pruned after every known device acknowledges it"
);

console.log("Sync tombstone merge tests passed.");

// --- mergeActiveSession tests ---
const mergedSubjects = [{ id: "subj-1", name: "Anatomy" }];
const makeSession = (currentIndex, answeredCount, updatedAt = 0) => ({
  subjectId: "subj-1",
  currentIndex,
  updatedAt,
  questions: Array.from({ length: 25 }, (_, i) => ({
    q: `Q${i + 1}`,
    selectedAnswer: i < answeredCount ? "A" : null
  }))
});

// 1. Newer Phone Q23 (activeSessionUpdatedAt: 2000) overrides older PC Q11 (activeSessionUpdatedAt: 1000)
const pcSession = makeSession(10, 11, 1000);
const phoneSession = makeSession(22, 23, 2000);
const res1 = mergeActiveSession(
  { activeSession: pcSession, activeSessionUpdatedAt: 1000 },
  { activeSession: phoneSession, activeSessionUpdatedAt: 2000 },
  mergedSubjects
);
assert.equal(res1.activeSession?.currentIndex, 22);
assert.equal(res1.activeSessionUpdatedAt, 2000);

// 2. Discarded/finished quiz (activeSession: null, activeSessionUpdatedAt: 3000) overrides stale Q23 (2000) — zero resurrection!
const res2 = mergeActiveSession(
  { activeSession: null, activeSessionUpdatedAt: 3000 },
  { activeSession: phoneSession, activeSessionUpdatedAt: 2000 },
  mergedSubjects
);
assert.equal(res2.activeSession, null);
assert.equal(res2.activeSessionUpdatedAt, 3000);

// 3. Fresh empty device (activeSession: null, activeSessionUpdatedAt: 0) does NOT wipe legacy Q11 (updatedAt: 0)
const legacyPc = makeSession(10, 11, 0);
const res3 = mergeActiveSession(
  { activeSession: null, activeSessionUpdatedAt: 0 },
  { activeSession: legacyPc, activeSessionUpdatedAt: 0 },
  mergedSubjects
);
assert.equal(res3.activeSession?.currentIndex, 10);
assert.equal(res3.activeSessionUpdatedAt, 0);

// 4. Equal timestamp (0 === 0) picks the session with more answered questions / higher currentIndex
const res4 = mergeActiveSession(
  { activeSession: makeSession(10, 11, 0), activeSessionUpdatedAt: 0 },
  { activeSession: makeSession(22, 23, 0), activeSessionUpdatedAt: 0 },
  mergedSubjects
);
assert.equal(res4.activeSession?.currentIndex, 22);

// 5. Orphaned activeSession whose subjectId is deleted/missing from mergedSubjects resolves to null
const res5 = mergeActiveSession(
  { activeSession: { subjectId: "subj-deleted", currentIndex: 5, questions: [{ q: "Q1" }] }, activeSessionUpdatedAt: 5000 },
  { activeSession: null, activeSessionUpdatedAt: 0 },
  mergedSubjects
);
assert.equal(res5.activeSession, null);
assert.equal(res5.activeSessionUpdatedAt, 5000);

// 6. Legacy payload missing activeSession / activeSessionUpdatedAt merges cleanly without errors
const res6 = mergeActiveSession({}, {}, mergedSubjects);
assert.equal(res6.activeSession, null);
assert.equal(res6.activeSessionUpdatedAt, 0);

console.log("Active session merge tests passed.");

// Verify stableStringify handles undefined object fields and array entries like JSON.stringify
{
  const fs = require("fs");
  const path = require("path");
  const quizforgeSrc = fs.readFileSync(path.join(__dirname, "..", "quizforge.js"), "utf8");
  const match = quizforgeSrc.match(/function stableStringify\(value\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(match, "stableStringify should exist in quizforge.js");
  const stableStringify = new Function("return " + match[0])();
  const sample = {
    version: 1,
    activeSessionUpdatedAt: 1000,
    activeSession: {
      subjectId: "s1",
      questions: [{ q: "Q1", type: "mcq", o: ["A", "B", undefined], extra: undefined }],
      answers: [null, "draft essay", undefined],
      optionalField: undefined
    }
  };
  const serialized = stableStringify(sample);
  const parsed = JSON.parse(serialized);
  assert.deepStrictEqual(parsed, JSON.parse(JSON.stringify(sample)));
  assert.strictEqual(Object.prototype.hasOwnProperty.call(parsed.activeSession, "optionalField"), false);
  assert.strictEqual(parsed.activeSession.answers[2], null);
  console.log("stableStringify round-trip test passed.");
}

// Verify truncated Gist file uses raw_url and minified JSON payload is smaller & round-trips cleanly
{
  const fs = require("fs");
  const path = require("path");
  const quizforgeSrc = fs.readFileSync(path.join(__dirname, "..", "quizforge.js"), "utf8");
  assert.ok(quizforgeSrc.includes("if (file?.content && !file.truncated)"), "syncNow should skip truncated file.content");
  assert.ok(quizforgeSrc.includes('fetch(rawUrl.href, { cache: "no-store" })'), "raw_url fetch should disable cache");
  assert.ok(quizforgeSrc.includes('"quizforge-sync.json": { content: JSON.stringify(payload) }'), "pushCloudData should minify JSON");

  const truncatedFile = {
    truncated: true,
    content: '{"subjects":[{"q":"cut',
    raw_url: "https://gist.githubusercontent.com/user/id/raw/quizforge-sync.json"
  };
  const untruncatedFile = {
    truncated: false,
    content: '{"version":1,"subjects":[]}'
  };
  assert.strictEqual(Boolean(truncatedFile?.content && !truncatedFile.truncated), false);
  assert.strictEqual(Boolean(untruncatedFile?.content && !untruncatedFile.truncated), true);
  assert.deepStrictEqual(JSON.parse(untruncatedFile.content), { version: 1, subjects: [] });

  const samplePayload = { version: 1, subjects: [{ id: "s1", name: "Operative", quizzes: [{ id: "q1", title: "L1" }] }] };
  const minified = JSON.stringify(samplePayload);
  const pretty = JSON.stringify(samplePayload, null, 2);
  assert.ok(minified.length < pretty.length, "minified payload should be strictly smaller than pretty-printed JSON");
  assert.deepStrictEqual(JSON.parse(minified), samplePayload);
  console.log("Truncated Gist raw_url & minified payload tests passed.");
}

// Verify canonicalContentOnly ignores deviceAcks-only diffs & getRateLimitDelayMs parses headers safely
{
  const fs = require("fs");
  const path = require("path");
  const quizforgeSrc = fs.readFileSync(path.join(__dirname, "..", "quizforge.js"), "utf8");

  assert.ok(quizforgeSrc.includes("function canonicalContentOnly(data)"), "canonicalContentOnly should exist in quizforge.js");
  assert.ok(quizforgeSrc.includes("let syncBackoffUntil = 0;"), "syncBackoffUntil circuit breaker should exist");
  assert.ok(quizforgeSrc.includes("15_000"), "scheduleAutoPush / visibilitychange throttle should use 15_000 ms");

  const canonicalMatch = quizforgeSrc.match(/function canonicalContentOnly\(data\)\s*\{[\s\S]*?\n  \}/);
  const stableMatch = quizforgeSrc.match(/function stableStringify\(value\)\s*\{[\s\S]*?\n  \}/);
  const delayMatch = quizforgeSrc.match(/function getRateLimitDelayMs\(response\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(canonicalMatch && stableMatch && delayMatch, "helpers should be extractable from quizforge.js");

  const stubCanonicalCloudData = (data) => ({
    version: Number(data?.version) || 1,
    subjects: data?.subjects || [],
    deletedQuizIds: data?.deletedQuizIds || {},
    deletedSubjectIds: data?.deletedSubjectIds || {},
    deviceAcks: data?.deviceAcks || {},
    activeSession: data?.activeSession || null,
    activeSessionUpdatedAt: Number(data?.activeSessionUpdatedAt) || 0
  });
  const canonicalContentOnly = new Function("canonicalCloudData", "return " + canonicalMatch[0])(stubCanonicalCloudData);
  const stableStringify = new Function("return " + stableMatch[0])();
  const getRateLimitDelayMs = new Function(
    "RATE_LIMIT_MIN_MS",
    "RATE_LIMIT_MAX_MS",
    "RATE_LIMIT_DEFAULT_MS",
    "return " + delayMatch[0]
  )(15_000, 300_000, 60_000);

  // 1. Differing only in deviceAcks timestamps yields equal canonicalContentOnly strings
  const payloadA = {
    version: 1,
    subjects: [{ id: "s1", name: "Operative", quizzes: [{ id: "q1", title: "L1" }] }],
    deletedQuizIds: {},
    deletedSubjectIds: {},
    deviceAcks: { clientA: 1000 },
    activeSession: { subjectId: "s1", currentIndex: 22, questions: [{ q: "Q1" }] },
    activeSessionUpdatedAt: 2000
  };
  const payloadB = {
    ...payloadA,
    deviceAcks: { clientA: 999999, clientB: 500000 }
  };
  assert.strictEqual(
    stableStringify(canonicalContentOnly(payloadA)),
    stableStringify(canonicalContentOnly(payloadB)),
    "deviceAcks-only difference must NOT trigger a PATCH upload"
  );

  // 2. Real change in activeSession (Q23 -> Q24) yields different canonicalContentOnly strings
  const payloadC = {
    ...payloadA,
    activeSession: { subjectId: "s1", currentIndex: 23, questions: [{ q: "Q1" }] },
    activeSessionUpdatedAt: 3000
  };
  assert.notStrictEqual(
    stableStringify(canonicalContentOnly(payloadA)),
    stableStringify(canonicalContentOnly(payloadC)),
    "activeSession change must trigger a PATCH upload"
  );

  // 3. Rate-limit backoff helper parses Retry-After, x-ratelimit-reset, and defaults safely
  const mockResp = (headersMap) => ({ headers: { get: (k) => headersMap[k] ?? null } });
  assert.strictEqual(getRateLimitDelayMs(mockResp({ "Retry-After": "90" })), 90_000);
  assert.strictEqual(getRateLimitDelayMs(mockResp({ "Retry-After": "5" })), 15_000, "should clamp minimum to 15s");
  assert.strictEqual(getRateLimitDelayMs(mockResp({ "Retry-After": "999" })), 300_000, "should clamp maximum to 300s");
  const resetFutureSec = String(Math.floor((Date.now() + 45_000) / 1000));
  const resetDelay = getRateLimitDelayMs(mockResp({ "x-ratelimit-remaining": "0", "x-ratelimit-reset": resetFutureSec }));
  assert.ok(resetDelay >= 15_000 && resetDelay <= 60_000, `expected reset delay in [15s, 60s], got ${resetDelay}`);
  assert.strictEqual(getRateLimitDelayMs(mockResp({})), 60_000, "should default to 60_000 ms");

  console.log("canonicalContentOnly & rate-limit backoff tests passed.");
}
