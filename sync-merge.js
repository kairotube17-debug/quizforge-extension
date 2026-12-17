((root, factory) => {
  const syncMerge = factory();
  if (typeof module === "object" && module.exports) module.exports = syncMerge;
  else root.QuizForgeSyncMerge = syncMerge;
})(globalThis, () => {
  const TOMBSTONE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

  function normalizeTimestampMap(source) {
    const normalized = {};
    if (!source || typeof source !== "object" || Array.isArray(source)) return normalized;
    for (const [id, rawTimestamp] of Object.entries(source)) {
      const timestamp = Number(rawTimestamp);
      if (id && Number.isFinite(timestamp) && timestamp >= 0) normalized[id] = timestamp;
    }
    return normalized;
  }

  function mergeTimestampMaps(...sources) {
    const merged = {};
    for (const source of sources) {
      for (const [id, timestamp] of Object.entries(normalizeTimestampMap(source))) {
        merged[id] = Math.max(merged[id] || 0, timestamp);
      }
    }
    return merged;
  }

  function getSafeTimestamp(value) {
    const timestamp = Number(value);
    return Number.isFinite(timestamp) && timestamp >= 0 ? timestamp : 0;
  }

  function mergeTimedItems(localItems, remoteItems, getKey) {
    const items = new Map();
    for (const item of [...(localItems || []), ...(remoteItems || [])]) {
      const key = getKey(item);
      if (!key) continue;
      const previous = items.get(key);
      if (!previous || getSafeTimestamp(item.updatedAt) > getSafeTimestamp(previous.updatedAt)) {
        items.set(key, item);
      }
    }
    return [...items.values()];
  }

  function getQuizId(quiz) {
    if (quiz?.id) return String(quiz.id);
    return `quiz:${String(quiz?.title || "")}:${getSafeTimestamp(quiz?.createdAt)}`;
  }

  function mergeQuizItems(localItems, remoteItems, deletedQuizIds) {
    const deletedQuizzes = normalizeTimestampMap(deletedQuizIds);
    return mergeTimedItems(localItems, remoteItems, (quiz) => quiz?.id
      ? `id:${quiz.id}`
      : `fallback:${String(quiz?.title || "").toLowerCase()}:${getSafeTimestamp(quiz?.createdAt)}`
    ).filter((quiz) => !Object.prototype.hasOwnProperty.call(deletedQuizzes, getQuizId(quiz)));
  }

  function filterTombstonedData(subjects, deletedSubjectIds, deletedQuizIds) {
    const deletedSubjects = normalizeTimestampMap(deletedSubjectIds);
    const deletedQuizzes = normalizeTimestampMap(deletedQuizIds);
    return (Array.isArray(subjects) ? subjects : []).filter((subject) =>
      subject && !Object.prototype.hasOwnProperty.call(deletedSubjects, String(subject.id || ""))
    ).map((subject) => ({
      ...subject,
      quizzes: (Array.isArray(subject.quizzes) ? subject.quizzes : []).filter((quiz) =>
        !Object.prototype.hasOwnProperty.call(deletedQuizzes, getQuizId(quiz))
      )
    }));
  }

  function pruneAcknowledgedTombstones(tombstones, deviceAcks, now = Date.now()) {
    const normalizedTombstones = normalizeTimestampMap(tombstones);
    const acknowledgements = normalizeTimestampMap(deviceAcks);
    const knownDevices = Object.keys(acknowledgements);
    if (knownDevices.length === 0) return normalizedTombstones;

    for (const [id, deletedAt] of Object.entries(normalizedTombstones)) {
      const oldEnough = now - deletedAt >= TOMBSTONE_RETENTION_MS;
      const acknowledgedByAllDevices = knownDevices.every((deviceId) => acknowledgements[deviceId] >= deletedAt);
      if (oldEnough && acknowledgedByAllDevices) delete normalizedTombstones[id];
    }
    return normalizedTombstones;
  }

  return {
    TOMBSTONE_RETENTION_MS,
    filterTombstonedData,
    mergeQuizItems,
    mergeTimedItems,
    mergeTimestampMaps,
    normalizeTimestampMap,
    pruneAcknowledgedTombstones
  };
});
