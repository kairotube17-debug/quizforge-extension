const test = require("node:test");
const assert = require("node:assert/strict");
const { isActiveSessionValid, reconcileAppState } = require("../core-state.js");
const { mergeActiveSession } = require("../sync-merge.js");

function makeQuestion(q, options = ["A", "B", "C", "D"], extra = {}) {
  return { q, o: options, a: 0, type: "mcq", ...extra };
}

function getWrongKey(item) {
  const norm = (v) => String(v ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  const opts = Array.isArray(item.o) ? item.o.map(norm).sort() : [];
  return JSON.stringify([norm(item.q), opts]);
}

test("1. Deleting Lecture 10 while activeSession.quizId === 'lecture-10' clears activeSession and bumps activeSessionUpdatedAt", () => {
  const q10 = makeQuestion("What is cavity varnish?");
  const q9 = makeQuestion("What is dentin bonding?");
  const deleteTs = 50000;

  const stateBeforeDelete = {
    subjects: [{
      id: "subj-op",
      name: "Operative Dentistry",
      quizzes: [
        { id: "lecture-9", title: "Lecture 9", createdAt: 1000, questions: [q9] },
        { id: "lecture-10", title: "Lecture 10", createdAt: 2000, questions: [q10] }
      ],
      wrongBank: [],
      lectureMissed: {},
      masteredQuestions: {}
    }],
    deletedQuizIds: { "lecture-10": deleteTs },
    deletedSubjectIds: {},
    activeSession: {
      subjectId: "subj-op",
      quizId: "lecture-10",
      title: "Lecture 10",
      currentIndex: 15,
      updatedAt: 40000,
      questions: Array.from({ length: 30 }, (_, i) => makeQuestion(`L10 Q${i + 1}`))
    },
    activeSessionUpdatedAt: 40000
  };

  const result = reconcileAppState(stateBeforeDelete, {}, { now: deleteTs, stampTombstones: true });

  assert.equal(result.stats.clearedSession, true);
  assert.equal(result.activeSession, null);
  assert.equal(result.activeSessionUpdatedAt, deleteTs);
  assert.deepEqual(result.subjects[0].quizzes.map((q) => q.id), ["lecture-9"]);
});

test("2. Deleting a subject while its quiz is active immediately clears activeSession", () => {
  const deleteTs = 70000;
  const q1 = makeQuestion("Enamel composition?");

  const stateAfterDelete = {
    subjects: [{
      id: "subj-oral",
      name: "Oral Biology",
      quizzes: [{ id: "quiz-1", title: "Lecture 1", questions: [q1] }],
      wrongBank: [],
      lectureMissed: {},
      masteredQuestions: {}
    }],
    deletedSubjectIds: { "subj-oral": deleteTs },
    deletedQuizIds: {},
    activeSession: {
      subjectId: "subj-oral",
      quizId: "quiz-1",
      currentIndex: 3,
      questions: [q1]
    },
    activeSessionUpdatedAt: 10000
  };

  const result = reconcileAppState(stateAfterDelete, {}, { now: deleteTs, stampTombstones: true });

  assert.equal(result.subjects.length, 0);
  assert.equal(result.stats.clearedSession, true);
  assert.equal(result.activeSession, null);
  assert.equal(result.activeSessionUpdatedAt, deleteTs);
});

test("3. loadStorage/reconcileAppState drops orphaned activeSession whose quizId was already deleted (Lecture 10 case)", () => {
  const q5 = makeQuestion("Surviving L5 question?");
  const loadedState = {
    subjects: [{
      id: "subj-op",
      name: "Operative Dentistry",
      quizzes: [{ id: "lecture-5", title: "Lecture 5", questions: [q5] }],
      wrongBank: [],
      lectureMissed: {},
      masteredQuestions: {}
    }],
    deletedQuizIds: {},
    deletedSubjectIds: {},
    activeSession: {
      subjectId: "subj-op",
      quizId: "lecture-10",
      title: "Lecture 10",
      currentIndex: 15,
      updatedAt: 12000,
      questions: Array.from({ length: 30 }, (_, i) => makeQuestion(`L10 Q${i + 1}`))
    },
    activeSessionUpdatedAt: 12000
  };

  assert.equal(
    isActiveSessionValid(loadedState.activeSession, loadedState.subjects, {}, {}),
    false
  );

  const reconciled = reconcileAppState(loadedState, {}, { now: 99000, stampTombstones: true });
  assert.equal(reconciled.stats.clearedSession, true);
  assert.equal(reconciled.activeSession, null);
  assert.equal(reconciled.activeSessionUpdatedAt, 99000);
});

test("4. mergeActiveSession rejects remote activeSession (even with NEWER updatedAt) if quizId is deleted or missing", () => {
  const mergedSubjects = [{
    id: "subj-op",
    name: "Operative Dentistry",
    quizzes: [{ id: "lecture-9", title: "Lecture 9", questions: [makeQuestion("Q9")] }]
  }];

  const remoteDeletedQuizSession = {
    activeSession: {
      subjectId: "subj-op",
      quizId: "lecture-10",
      currentIndex: 15,
      updatedAt: 999999,
      questions: [makeQuestion("Q10")]
    },
    activeSessionUpdatedAt: 999999
  };

  const resDeleted = mergeActiveSession(
    { activeSession: null, activeSessionUpdatedAt: 1000 },
    remoteDeletedQuizSession,
    mergedSubjects,
    {},
    { "lecture-10": 5000 }
  );
  assert.equal(resDeleted.activeSession, null);

  const resMissing = mergeActiveSession(
    { activeSession: null, activeSessionUpdatedAt: 1000 },
    remoteDeletedQuizSession,
    mergedSubjects,
    {},
    {}
  );
  assert.equal(resMissing.activeSession, null);
});

test("5. reconcileAppState drops orphan wrongBank & lectureMissed, keeps shared questions, and drops mastered items", () => {
  const shared = makeQuestion("Shared concept across lectures?");
  const orphan = makeQuestion("Deleted lecture unique question?");
  const mastered = makeQuestion("Already mastered 3/3 question?");
  const masteredKey = getWrongKey(mastered);
  const now = 50000;

  const input = {
    subjects: [{
      id: "subj-1",
      name: "Operative",
      quizzes: [{ id: "q2", title: "Lecture 2", questions: [shared, mastered] }],
      wrongBank: [
        { ...shared, streak: 1, updatedAt: 1000 },
        { ...orphan, streak: 0, updatedAt: 2000 },
        { ...mastered, streak: 2, updatedAt: 3000 }
      ],
      lectureMissed: {
        "lecture 1": [{ ...shared, streak: 1, updatedAt: 1000 }],
        "lecture 2": [
          { ...shared, streak: 1, updatedAt: 1000 },
          { ...mastered, streak: 2, updatedAt: 3000 }
        ],
        "lecture 10": [{ ...orphan, streak: 0, updatedAt: 2000 }]
      },
      masteredQuestions: { [masteredKey]: 4000 }
    }],
    deletedQuizIds: {},
    deletedSubjectIds: {},
    activeSession: null,
    activeSessionUpdatedAt: 0
  };

  const result = reconcileAppState(input, {}, { now, stampTombstones: true });
  const subj = result.subjects[0];

  assert.equal(subj.wrongBank.length, 1);
  assert.equal(subj.wrongBank[0].q, shared.q);
  assert.deepEqual(Object.keys(subj.lectureMissed), ["lecture 2"]);
  assert.equal(subj.lectureMissed["lecture 2"].length, 1);
  assert.equal(subj.lectureMissed["lecture 2"][0].q, shared.q);
  assert.equal(subj.masteredQuestions[getWrongKey(orphan)], now);
  assert.equal(subj.masteredQuestions[getWrongKey(shared)], undefined);
  assert.equal(subj.masteredQuestions[masteredKey], 4000);
});

test("6. Idempotence: reconcileAppState(reconcileAppState(state)) equals reconcileAppState(state) with zero timestamp drift", () => {
  const qKeep = makeQuestion("Surviving question?");
  const qGone = makeQuestion("Orphan question?");

  const rawState = {
    subjects: [{
      id: "subj-1",
      name: "Operative",
      quizzes: [
        { id: "q-keep", title: "Lecture 1", questions: [qKeep] },
        { id: "q-deleted", title: "Lecture 10", questions: [qGone] }
      ],
      wrongBank: [
        { ...qKeep, streak: 1, updatedAt: 1000 },
        { ...qGone, streak: 0, updatedAt: 1000 }
      ],
      lectureMissed: {
        "lecture 1": [{ ...qKeep, streak: 1, updatedAt: 1000 }],
        "lecture 10": [{ ...qGone, streak: 0, updatedAt: 1000 }]
      },
      masteredQuestions: {}
    }],
    deletedQuizIds: { "q-deleted": 5000 },
    deletedSubjectIds: {},
    activeSession: {
      subjectId: "subj-1",
      quizId: "q-deleted",
      currentIndex: 10,
      questions: [qGone]
    },
    activeSessionUpdatedAt: 2000
  };

  const pass1 = reconcileAppState(rawState, {}, { now: 6000, stampTombstones: true });
  const pass2 = reconcileAppState(
    {
      subjects: pass1.subjects,
      deletedQuizIds: rawState.deletedQuizIds,
      deletedSubjectIds: rawState.deletedSubjectIds,
      activeSession: pass1.activeSession,
      activeSessionUpdatedAt: pass1.activeSessionUpdatedAt
    },
    {},
    { now: 99999, stampTombstones: true }
  );

  assert.deepEqual(pass2.subjects, pass1.subjects);
  assert.equal(pass2.activeSession, pass1.activeSession);
  assert.equal(pass2.activeSessionUpdatedAt, pass1.activeSessionUpdatedAt);
  assert.deepEqual(pass2.stats, {
    clearedSession: false,
    removedWrongCount: 0,
    removedMissedCount: 0
  });
});

test("7. Legacy compatibility: old quizforge-sync.json missing activeSessionUpdatedAt, masteredQuestions, or lectureTitle reconciles cleanly", () => {
  const q1 = makeQuestion("Legacy question 1?");
  const legacyPayload = {
    version: 1,
    subjects: [{
      id: "subj-legacy",
      name: "Anatomy",
      quizzes: [{ id: "legacy-q1", title: "Head and Neck", questions: [q1] }],
      wrongBank: [{ q: q1.q, o: q1.o, a: 0 }],
      lectureMissed: { "head and neck": [{ q: q1.q, o: q1.o, a: 0 }] }
    }],
    activeSession: {
      subjectId: "subj-legacy",
      quizId: "legacy-q1",
      currentIndex: 0,
      questions: [q1]
    }
  };

  const result = reconcileAppState(legacyPayload, {}, { now: 0, stampTombstones: false });
  assert.equal(result.subjects.length, 1);
  assert.equal(result.subjects[0].quizzes.length, 1);
  assert.equal(result.subjects[0].wrongBank.length, 1);
  assert.ok(result.activeSession);
  assert.equal(result.activeSession.quizId, "legacy-q1");
  assert.equal(result.activeSessionUpdatedAt, 0);
});

test("8. retry and lecture-missed activeSessions invalidate when their backing wrongBank or lectureMissed is empty", () => {
  const q1 = makeQuestion("Missed Q1?");
  const subjectWithNoMissed = [{
    id: "subj-1",
    name: "Operative",
    quizzes: [{ id: "q1", title: "Lecture 1", questions: [q1] }],
    wrongBank: [],
    lectureMissed: {},
    masteredQuestions: {}
  }];

  assert.equal(
    isActiveSessionValid(
      { subjectId: "subj-1", mode: "retry", questions: [q1] },
      subjectWithNoMissed
    ),
    false
  );
  assert.equal(
    isActiveSessionValid(
      { subjectId: "subj-1", mode: "lecture-missed", lectureKey: "lecture 1", questions: [q1] },
      subjectWithNoMissed
    ),
    false
  );
});

test("9. Invariant 5: Operative parity drops wrongBank from 44 to 34 when 10 extra items exist in surviving Lecture 8 quizzes", () => {
  const makeBatch = (prefix, count) =>
    Array.from({ length: count }, (_, i) => makeQuestion(`${prefix} Q${i + 1}?`));

  const l1Missed = makeBatch("L1", 11);
  const l2Missed = makeBatch("L2", 11);
  const l3Missed = makeBatch("L3", 9);
  const l8Missed = makeBatch("L8M", 3);
  const l8Extra = makeBatch("L8X", 10);
  const active34 = [...l1Missed, ...l2Missed, ...l3Missed, ...l8Missed];
  const now = 88000;

  const state = {
    subjects: [{
      id: "subj-op",
      name: "Operative Dentistry",
      quizzes: [
        { id: "q-l1", title: "Lecture 1", questions: l1Missed },
        { id: "q-l2", title: "Lecture 2", questions: l2Missed },
        { id: "q-l3", title: "Lecture 3", questions: l3Missed },
        { id: "q-l8a", title: "Lecture 8 — Quiz 1", questions: [...l8Missed, ...l8Extra.slice(0, 5)] },
        { id: "q-l8b", title: "Lecture 8 — Quiz 2", questions: l8Extra.slice(5) }
      ],
      wrongBank: [...active34, ...l8Extra].map((q) => ({ ...q, streak: 0, updatedAt: 1000 })),
      lectureMissed: {
        "lecture 1": l1Missed.map((q) => ({ ...q, streak: 0, updatedAt: 1000 })),
        "lecture 2": l2Missed.map((q) => ({ ...q, streak: 0, updatedAt: 1000 })),
        "lecture 3": l3Missed.map((q) => ({ ...q, streak: 0, updatedAt: 1000 })),
        "lecture 8": l8Missed.map((q) => ({ ...q, streak: 0, updatedAt: 1000 }))
      },
      masteredQuestions: {}
    }],
    deletedQuizIds: {},
    deletedSubjectIds: {},
    activeSession: null,
    activeSessionUpdatedAt: 0
  };

  assert.equal(state.subjects[0].wrongBank.length, 44);
  const pass1 = reconcileAppState(state, {}, { now, stampTombstones: true });
  assert.equal(pass1.subjects[0].wrongBank.length, 34);
  assert.equal(pass1.stats.removedWrongCount, 10);
  for (const extra of l8Extra) {
    assert.equal(pass1.subjects[0].masteredQuestions[getWrongKey(extra)], now);
  }

  const pass2 = reconcileAppState(
    {
      subjects: pass1.subjects,
      deletedQuizIds: {},
      deletedSubjectIds: {},
      activeSession: pass1.activeSession,
      activeSessionUpdatedAt: pass1.activeSessionUpdatedAt
    },
    {},
    { now: now + 5000, stampTombstones: true }
  );
  assert.deepEqual(pass2.subjects, pass1.subjects);
  assert.equal(pass2.stats.removedWrongCount, 0);
});
