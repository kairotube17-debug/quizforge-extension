const assert = require("node:assert/strict");
const {
  filterTombstonedData,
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
