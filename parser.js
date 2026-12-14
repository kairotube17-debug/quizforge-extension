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

  function parseQuizJson(rawText) {
    if (typeof rawText !== "string" || !rawText.trim()) return null;
    const text = rawText
      .replace(/[\u200B-\u200D\uFEFF]/g, "")
      .replace(/\u00A0/g, " ")
      .replace(/```(?:json)?\s*/gi, "")
      .replace(/```/g, "");

    for (let start = text.indexOf("["); start !== -1; start = text.indexOf("[", start + 1)) {
      const end = findArrayEnd(text, start);
      if (end === -1) continue;

      const candidate = text.slice(start, end + 1);
      for (const json of [candidate, removeTrailingCommas(candidate)]) {
        try {
          const parsed = JSON.parse(json);
          if (!Array.isArray(parsed) || parsed.length === 0) continue;

          const valid = parsed.every((item) => {
            if (!item || typeof item !== "object" || Array.isArray(item)) return false;
            if (
              typeof item.q !== "string" ||
              !item.q.trim() ||
              item.q.trim().toLowerCase() === "question text"
            ) return false;
            if (!Array.isArray(item.o) || item.o.length < 2) return false;
            if (!item.o.every((option) => typeof option === "string" && option.trim())) return false;
            if (item.e !== undefined && item.e !== null && typeof item.e !== "string") return false;
            const options = item.o.map((option) => option.trim().toLowerCase());
            return new Set(options).size === options.length;
          });
          if (!valid) continue;

          return parsed.map((item) => ({
            q: item.q.trim(),
            o: item.o.map((option) => option.trim()),
            ...(typeof item.e === "string" && item.e.trim() ? { e: item.e.trim() } : {}),
            ...(Object.prototype.hasOwnProperty.call(item, "t") ? { t: item.t } : {})
          }));
        } catch {
          // Check the next balanced array candidate.
        }
      }
    }

    return null;
  }

  globalThis.QuizForgeParser = Object.freeze({ parseQuizJson });
})();
