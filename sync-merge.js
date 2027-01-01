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

  function normalizeSessionTs(value) {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  }

  function countAnsweredQuestions(session) {
    if (!session || !Array.isArray(session.questions)) return 0;
    let count = 0;
    for (const q of session.questions) {
      if (!q || typeof q !== "object") continue;
      const hasMcqOrTf = q.selectedAnswer !== null && q.selectedAnswer !== undefined;
      const hasEssayText = typeof q.answerText === "string" && q.answerText.trim().length > 0;
      const hasTickedRows = Array.isArray(q.tickedRows) && q.tickedRows.length > 0;
      if (hasMcqOrTf || hasEssayText || hasTickedRows) {
        count += 1;
      }
    }
    return count;
  }

  function mergeActiveSession(local, remote, mergedSubjects = [], deletedSubjectIds = {}, deletedQuizIds = {}) {
    const localSession = local?.activeSession &&
      typeof local.activeSession === "object" &&
      Array.isArray(local.activeSession.questions) &&
      local.activeSession.questions.length > 0
      ? local.activeSession
      : null;

    const remoteSession = remote?.activeSession &&
      typeof remote.activeSession === "object" &&
      Array.isArray(remote.activeSession.questions) &&
      remote.activeSession.questions.length > 0
      ? remote.activeSession
      : null;

    const localTs = Math.max(
      normalizeSessionTs(local?.activeSessionUpdatedAt),
      normalizeSessionTs(localSession?.updatedAt)
    );
    const remoteTs = Math.max(
      normalizeSessionTs(remote?.activeSessionUpdatedAt),
      normalizeSessionTs(remoteSession?.updatedAt)
    );

    let winner;
    if (remoteTs > localTs) {
      winner = { activeSession: remoteSession, activeSessionUpdatedAt: remoteTs };
    } else if (localTs > remoteTs) {
      winner = { activeSession: localSession, activeSessionUpdatedAt: localTs };
    } else {
      if (localSession && remoteSession) {
        const localAnswered = countAnsweredQuestions(localSession);
        const remoteAnswered = countAnsweredQuestions(remoteSession);
        if (remoteAnswered > localAnswered) {
          winner = { activeSession: remoteSession, activeSessionUpdatedAt: remoteTs };
        } else if (localAnswered > remoteAnswered) {
          winner = { activeSession: localSession, activeSessionUpdatedAt: localTs };
        } else {
          const localIdx = Number.isFinite(Number(localSession.currentIndex)) ? Number(localSession.currentIndex) : 0;
          const remoteIdx = Number.isFinite(Number(remoteSession.currentIndex)) ? Number(remoteSession.currentIndex) : 0;
          winner = remoteIdx > localIdx
            ? { activeSession: remoteSession, activeSessionUpdatedAt: remoteTs }
            : { activeSession: localSession, activeSessionUpdatedAt: localTs };
        }
      } else if ((localSession || remoteSession) && localTs === 0) {
        winner = {
          activeSession: localSession || remoteSession,
          activeSessionUpdatedAt: 0
        };
      } else {
        winner = { activeSession: null, activeSessionUpdatedAt: localTs };
      }
    }

    const coreState = globalThis.QuizForgeCoreState || (typeof require === "function"
      ? (() => { try { return require("./core-state.js"); } catch { return null; } })()
      : null);
    if (winner.activeSession) {
      const valid = coreState && typeof coreState.isActiveSessionValid === "function"
        ? coreState.isActiveSessionValid(
            winner.activeSession,
            mergedSubjects,
            deletedSubjectIds,
            deletedQuizIds,
            { getQuizId }
          )
        : !Array.isArray(mergedSubjects) || mergedSubjects.some((s) => s && s.id === winner.activeSession.subjectId);
      if (!valid) {
        return {
          activeSession: null,
          activeSessionUpdatedAt: winner.activeSessionUpdatedAt
        };
      }
    }

    return {
      activeSession: winner.activeSession || null,
      activeSessionUpdatedAt: normalizeSessionTs(winner.activeSessionUpdatedAt)
    };
  }

  return {
    TOMBSTONE_RETENTION_MS,
    filterTombstonedData,
    mergeActiveSession,
    mergeQuizItems,
    mergeTimedItems,
    mergeTimestampMaps,
    normalizeTimestampMap,
    pruneAcknowledgedTombstones
  };
});
