const assert = require("node:assert/strict");
require("../parser.js");

const { parseQuizJson } = globalThis.QuizForgeParser;

// Case 1: Same question text + SAME options -> deduplicated to 1
const dupInput = JSON.stringify([
  { q: "Which nerve supplies the masseter?", o: ["Mandibular", "Maxillary", "Facial", "Vagus"] },
  { q: "Which nerve supplies the masseter?", o: ["Mandibular", "Maxillary", "Facial", "Vagus"] }
]);
const dupResult = parseQuizJson(dupInput);
assert.equal(dupResult.length, 1, "Exact duplicate (same q + same options) should be deduplicated");

// Case 2: Same question text + DIFFERENT options -> kept as 2
const diffOptionsInput = JSON.stringify([
  { q: "Which of the following is true?", o: ["Enamel is vascular", "Dentin is avascular", "Pulp is acellular", "Cementum is innervated"] },
  { q: "Which of the following is true?", o: ["Enamel is the hardest tissue", "Dentin has no tubules", "Cementum has Haversian canals", "Pulp has no fibroblasts"] }
]);
const diffOptionsResult = parseQuizJson(diffOptionsInput);
assert.equal(diffOptionsResult.length, 2, "Same question text with different options must NOT be deduplicated");

console.log("Parser dedupe tests passed.");
