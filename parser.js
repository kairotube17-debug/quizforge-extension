(() => {
  // Per-object recovery keeps one damaged item from rejecting the whole quiz.

  function stripTfPrefix(text) {
    return String(text ?? "").replace(/^(?:true\s*(?:or|\/)\s*false|t\s*\/\s*f)\s*[:\-–—.]\s*/i, "");
  }

  function repairJson(text) {
    let out = "";
    let inString = false;
    let escaped = false;
    const nextSignificant = (from) => {
      let i = from;
      while (i < text.length && /\s/.test(text[i])) i++;
      return text[i];
    };

    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (!inString) {
        if (c === '"') { inString = true; escaped = false; }
        if (c === "," && /[\]}]/.test(nextSignificant(i + 1) || "")) continue;
        if (c === "\r" || c === "\n") continue;
        out += c;
        continue;
      }
      if (escaped) {
        out += c;
        escaped = false;
      } else if (c === "\\") {
        const next = text[i + 1] || "";
        if (next && '"\\/bfnrtu'.includes(next)) {
          out += c;
          escaped = true;
        } else {
          out += "\\\\";
        }
      } else if (c === '"') {
        const next = nextSignificant(i + 1);
        if (next === undefined || ",:]}.".includes(next)) {
          inString = false;
          out += c;
        } else {
          out += '\\"';
        }
      } else {
        out += c.charCodeAt(0) < 32 ? " " : c;
      }
    }
    return out;
  }

  function parseBalancedObject(text, start) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    let end = -1;
    for (let i = start; i < text.length; i++) {
      const c = text[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (c === "\\") escaped = true;
        else if (c === '"') inString = false;
        continue;
      }
      if (c === '"') inString = true;
      else if (c === "{") depth++;
      else if (c === "}") {
        depth--;
        if (depth === 0) { end = i + 1; break; }
      }
    }
    if (end < 0) end = text.length;
    const segment = text.slice(start, end);
    for (const transform of [(s) => s, repairJson]) {
      try { return { value: JSON.parse(transform(segment)), end }; } catch { /* continue */ }
    }
    return { value: null, end };
  }

  function parseItemsFromQuestionText(q) {
    const match = String(q).match(/Compare between the followings:\s*(.+?)\s+vs\s+(.+?)\s+regarding/i);
    if (!match) return ["Item A", "Item B"];
    return [match[1].trim(), match[2].replace(/\s+regarding.*$/i, "").trim()];
  }

  function normalizeItem(item) {
    if (!item || typeof item !== "object") return { reason: "invalid object" };

    const isEssay = item.type === "essay" || (Array.isArray(item.rows) && item.rows.length > 0 && !Array.isArray(item.o));
    if (isEssay) {
      const q = typeof item.q === "string" ? item.q.trim() : "";
      const placeholder = /^(?:question text|Compare between the followings:\s*\[A\]\s+vs\s+\[B\])$/i.test(q);
      if (!q || placeholder) return { reason: "placeholder or missing essay question", placeholder: /placeholder|Compare/i.test(q) };

      let rows = Array.isArray(item.rows) ? item.rows : [];
      rows = rows.map((row) => {
        if (!row || typeof row !== "object") return null;
        const criterion = typeof row.criterion === "string" ? row.criterion.trim() : "";
        const a = typeof row.a === "string" ? row.a.trim() : "";
        const b = typeof row.b === "string" ? row.b.trim() : "";
        return criterion && (a || b) ? { criterion, a, b } : null;
      }).filter(Boolean);

      if (!rows.length && Array.isArray(item.criteria)) {
        rows = item.criteria.filter((value) => typeof value === "string" && value.trim()).map((criterion) => ({ criterion: criterion.trim(), a: "", b: "" }));
      }
      if (!rows.length) return { reason: "essay missing valid rows" };

      const items = Array.isArray(item.items)
        ? item.items.filter((value) => typeof value === "string" && value.trim()).map((value) => value.trim())
        : [];
      if (items.length < 2) parseItemsFromQuestionText(q).forEach((value, index) => { items[index] = items[index] || value; });
      if (items.length < 2) items.push("Item A", "Item B");

      const criteria = Array.isArray(item.criteria)
        ? item.criteria.filter((value) => typeof value === "string" && value.trim()).map((value) => value.trim())
        : rows.map((row) => row.criterion);

      const question = {
        type: "essay", q,
        items: items.slice(0, 2),
        criteria,
        rows
      };
      if (typeof item.part === "string" && item.part.trim()) question.part = item.part.trim();
      if (typeof item.t === "string" && item.t.trim()) question.t = item.t.trim();
      if (typeof item.e === "string" && item.e.trim()) question.e = item.e.trim();
      if (typeof item.marks === "number" && Number.isFinite(item.marks)) question.marks = item.marks;
      return { question };
    }

    if (typeof item.q !== "string" || !item.q.trim()) return { reason: 'missing "q"' };
    const q = item.q.trim();
    if (/^question text$/i.test(q)) return { placeholder: true };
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

    const normalized = options.map((value) => value.toLowerCase());
    const type = item.type === "tf" || (options.length === 2 && normalized.includes("true") && normalized.includes("false")) ? "tf" : "mcq";
    if (type === "tf") {
      const correct = options[0].toLowerCase() === "false" ? "False" : "True";
      options.splice(0, options.length, correct, correct === "True" ? "False" : "True");
    }

    const question = { type, q: type === "tf" ? stripTfPrefix(q) : q, o: options };
    if (typeof item.e === "string" && item.e.trim()) question.e = item.e.trim();
    if (typeof item.t === "string" && item.t.trim()) question.t = item.t.trim();
    if (typeof item.part === "string" && item.part.trim()) question.part = item.part.trim();
    if (typeof item.marks === "number" && Number.isFinite(item.marks)) question.marks = item.marks;
    return { question };
  }

  function parseQuizJsonWithDiagnostic(rawText) {
    if (typeof rawText !== "string" || !rawText.trim()) return { questions: null, reason: "empty text", skipped: 0 };
    const text = rawText.replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\u00A0/g, " ");
    const questions = [];
    const seenQuestions = new Set();
    let skipped = 0;
    let lastReason = "";

    for (let i = 0; i < text.length;) {
      const brace = text.indexOf("{", i);
      if (brace === -1) break;
      const parsed = parseBalancedObject(text, brace);
      if (!parsed.value) {
        i = parsed.end;
        continue;
      }
      const item = normalizeItem(parsed.value);
      i = parsed.end;

      if (item.placeholder) continue;
      if (!item.question) {
        skipped++;
        lastReason = item.reason || "unreadable item";
        continue;
      }
      const normalizeText = (v) => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");
      const keyParts = [normalizeText(item.question.type), normalizeText(item.question.q)];
      if (Array.isArray(item.question.o)) {
        keyParts.push(item.question.o.map(normalizeText).sort().join("\x1f"));
      }
      if (Array.isArray(item.question.rows)) {
        keyParts.push(item.question.rows.map((r) => `${normalizeText(r.criterion)}:${normalizeText(r.a)}:${normalizeText(r.b)}`).join("\x1f"));
      }
      if (item.question.code !== undefined) keyParts.push(`code:${normalizeText(item.question.code)}`);
      if (item.question.image !== undefined) keyParts.push(`image:${normalizeText(item.question.image)}`);
      const key = keyParts.join("\x1e");
      if (seenQuestions.has(key)) continue;
      seenQuestions.add(key);
      questions.push(item.question);
    }

    if (questions.length) return { questions, reason: null, skipped };
    return { questions: null, reason: skipped ? `${skipped} item object(s) found, none valid (${lastReason})` : "no question objects found", skipped };
  }

  globalThis.QuizForgeParser = Object.freeze({
    parseQuizJson: (rawText) => parseQuizJsonWithDiagnostic(rawText).questions,
    parseQuizJsonWithDiagnostic,
    repairJson
  });
})();
