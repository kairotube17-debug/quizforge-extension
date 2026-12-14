(() => {
  function findArrayEnd(text, start) {
    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let index = start; index < text.length; index++) {
      const character = text[index];
      if (inString) {
        if (escaped) escaped = false;
        else if (character === "\\") escaped = true;
        else if (character === '"') inString = false;
      } else if (character === '"') {
        inString = true;
      } else if (character === "[") {
        depth++;
      } else if (character === "]") {
        depth--;
        if (depth === 0) return index;
      }
    }

    return -1;
  }

  function removeTrailingCommas(text) {
    let result = "";
    let inString = false;
    let escaped = false;

    for (let index = 0; index < text.length; index++) {
      const character = text[index];
      if (inString) {
        result += character;
        if (escaped) escaped = false;
        else if (character === "\\") escaped = true;
        else if (character === '"') inString = false;
      } else if (character === '"') {
        inString = true;
        result += character;
      } else if (character === ",") {
        let next = index + 1;
        while (next < text.length && /\s/.test(text[next])) next++;
        if (text[next] !== "]" && text[next] !== "}") result += character;
      } else {
        result += character;
      }
    }

    return result;
  }

  function validateQuizArray(parsed) {
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return { valid: false, reason: "JSON array is empty" };
    }

    const normalized = [];
    for (let i = 0; i < parsed.length; i++) {
      const item = parsed[i];
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        return { valid: false, reason: `item ${i + 1} is not an object` };
      }
      if (typeof item.q !== "string" || !item.q.trim()) {
        return { valid: false, reason: `item ${i + 1} missing question "q"` };
      }
      if (item.q.trim().toLowerCase() === "question text") {
        return { valid: false, reason: "matched prompt template placeholder" };
      }
      if (!Array.isArray(item.o) || item.o.length < 2) {
        return { valid: false, reason: `item ${i + 1} needs at least 2 options in "o"` };
      }

      const rawOptions = [];
      for (let j = 0; j < item.o.length; j++) {
        const opt = item.o[j];
        if (typeof opt === "string" || typeof opt === "number" || typeof opt === "boolean") {
          const trimmed = String(opt).trim();
          if (!trimmed) return { valid: false, reason: `item ${i + 1} has empty option` };
          rawOptions.push(trimmed);
        } else {
          return { valid: false, reason: `item ${i + 1} has non-text option` };
        }
      }

      const dedup = new Set(rawOptions.map((o) => o.toLowerCase()));
      if (dedup.size !== rawOptions.length) {
        return { valid: false, reason: `item ${i + 1} has duplicate options` };
      }

      if (item.e !== undefined && item.e !== null && typeof item.e !== "string") {
        return { valid: false, reason: `item ${i + 1} has invalid explanation "e"` };
      }

      normalized.push({
        q: item.q.trim(),
        o: rawOptions,
        ...(typeof item.e === "string" && item.e.trim() ? { e: item.e.trim() } : {}),
        ...(Object.prototype.hasOwnProperty.call(item, "t") ? { t: item.t } : {})
      });
    }

    return { valid: true, questions: normalized };
  }

  function parseQuizJsonWithDiagnostic(rawText, { reverse = false } = {}) {
    if (typeof rawText !== "string" || !rawText.trim()) {
      return { questions: null, reason: "empty text" };
    }

    const text = rawText
      .replace(/[\u200B-\u200D\uFEFF]/g, "")
      .replace(/\u00A0/g, " ")
      .replace(/```(?:json)?\s*/gi, "")
      .replace(/```/g, "");

    const starts = [];
    for (let start = text.indexOf("["); start !== -1; start = text.indexOf("[", start + 1)) {
      starts.push(start);
    }
    if (starts.length === 0) {
      return { questions: null, reason: 'no "[" array found' };
    }
    if (reverse) starts.reverse();

    let lastReason = "no balanced JSON array [...] found";
    for (const start of starts) {
      const end = findArrayEnd(text, start);
      if (end === -1) continue;

      const candidate = text.slice(start, end + 1);
      for (const json of [candidate, removeTrailingCommas(candidate)]) {
        try {
          const parsed = JSON.parse(json);
          const check = validateQuizArray(parsed);
          if (check.valid) {
            return { questions: check.questions, reason: null };
          }
          if (check.reason !== "matched prompt template placeholder") {
            const isNestedNonObject = check.reason.includes("is not an object") && lastReason !== "no balanced JSON array [...] found";
            if (!isNestedNonObject) lastReason = `schema invalid (${check.reason})`;
          }
        } catch (err) {
          lastReason = `JSON.parse failed (${err.message})`;
        }
      }
    }

    return { questions: null, reason: lastReason };
  }

  function parseQuizJson(rawText, options) {
    return parseQuizJsonWithDiagnostic(rawText, options).questions;
  }

  globalThis.QuizForgeParser = Object.freeze({
    parseQuizJson,
    parseQuizJsonWithDiagnostic
  });
})();
