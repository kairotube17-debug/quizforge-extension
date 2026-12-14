(() => {
  // Parses question objects one by one, so one damaged item never rejects the whole quiz.
  const OBJECT_START = /\{\s*"(?:q|o|t|e)"\s*:/g;

  // Fixes what page rendering or the model commonly breaks: lost or invalid escapes,
  // inner quotes, raw line breaks inside strings, and trailing commas.
  function repairJson(text) {
    let out = "";
    let inString = false;
    const nextSignificant = (from) => {
      let i = from;
      while (i < text.length && /\s/.test(text[i])) i++;
      return text[i];
    };

    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (!inString) {
        if (c === '"') inString = true;
        if (c === "," && /[\]}]/.test(nextSignificant(i + 1) || "")) continue;
        out += c;
      } else if (c === "\\") {
        const next = text[i + 1] || "";
        if (next && '"\\/bfnrtu'.includes(next)) {
          out += c + next;
          i++;
        } else {
          out += "\\\\";
        }
      } else if (c === '"') {
        const next = nextSignificant(i + 1);
        if (next === undefined || ",:]}".includes(next)) {
          inString = false;
          out += c;
        } else {
          out += '\\"';
        }
      } else {
        out += c < " " ? " " : c;
      }
    }
    return out;
  }

  function parseObject(segment) {
    const ends = [];
    for (let i = segment.indexOf("}"); i !== -1 && ends.length < 20; i = segment.indexOf("}", i + 1)) {
      ends.push(i + 1);
    }
    for (const transform of [(s) => s, repairJson]) {
      for (const end of ends) {
        try {
          return { value: JSON.parse(transform(segment.slice(0, end))), end };
        } catch {
          // Try the next closing brace.
        }
      }
    }
    return null;
  }

  function normalizeItem(item) {
    if (!item || typeof item.q !== "string" || !item.q.trim()) return { reason: 'missing "q"' };
    if (item.q.trim().toLowerCase() === "question text") return { placeholder: true };
    if (!Array.isArray(item.o)) return { reason: 'missing "o"' };

    const seen = new Set();
    const options = [];
    for (const option of item.o) {
      if (!["string", "number", "boolean"].includes(typeof option)) continue;
      const value = String(option).trim();
      if (value && !seen.has(value.toLowerCase())) {
        seen.add(value.toLowerCase());
        options.push(value);
      }
    }
    if (options.length < 2) return { reason: "fewer than 2 distinct options" };

    return {
      question: {
        q: item.q.trim(),
        o: options,
        ...(typeof item.e === "string" && item.e.trim() ? { e: item.e.trim() } : {}),
        ...(Object.prototype.hasOwnProperty.call(item, "t") ? { t: item.t } : {})
      }
    };
  }

  function parseQuizJsonWithDiagnostic(rawText) {
    if (typeof rawText !== "string" || !rawText.trim()) {
      return { questions: null, reason: "empty text", skipped: 0 };
    }

    const text = rawText.replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\u00A0/g, " ");
    const starts = Array.from(text.matchAll(OBJECT_START), (match) => match.index);
    const groups = [];
    let previousEnd = 0;
    let skipped = 0;
    let lastReason = "";

    for (let i = 0; i < starts.length; i++) {
      const parsed = parseObject(text.slice(starts[i], starts[i + 1] ?? text.length));
      const item = parsed ? normalizeItem(parsed.value) : { reason: "unreadable JSON object" };
      if (item.placeholder) continue;
      if (!item.question) {
        lastReason = item.reason;
        skipped++;
        if (groups.length) groups[groups.length - 1].skipped++;
        continue;
      }
      // A "[" right before an object marks the start of a new quiz array.
      if (!groups.length || /\[\s*$/.test(text.slice(previousEnd, starts[i]))) {
        groups.push({ questions: [], skipped: 0 });
      }
      groups[groups.length - 1].questions.push(item.question);
      previousEnd = starts[i] + parsed.end;
    }

    const latest = groups[groups.length - 1];
    if (latest) return { questions: latest.questions, reason: null, skipped: latest.skipped };

    return {
      questions: null,
      reason: skipped ? `${skipped} question object(s) found, none valid (${lastReason})` : "no question objects found",
      skipped
    };
  }

  function parseQuizJson(rawText) {
    return parseQuizJsonWithDiagnostic(rawText).questions;
  }

  globalThis.QuizForgeParser = Object.freeze({
    parseQuizJson,
    parseQuizJsonWithDiagnostic
  });
})();
