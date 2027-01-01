/**
 * QuizForge Content Script for Google AI Studio (https://aistudio.google.com/*)
 * 1. Injects a collapsible floating Prompt Injector Toolbar.
 * 2. Extracts a quiz from recent model responses only when the user requests it.
 */

(() => {
  if (window.__quizForgeInjected) return;
  window.__quizForgeInjected = true;

  const TOOLBAR_ID = "quizforge-toolbar";
  const NEW_VARIANT_PROMPT = "Generate a NEW variant quiz from the same attached PDF following the exact same rules, counts, difficulty, traps, and raw JSON format from your first instructions. Do NOT repeat any question or exact tested fact from the previous quiz above. If the lecture runs short of completely unused facts, test remaining details, flip different elements for T/F, or build new clinical angles. Output ONLY the raw JSON array in one code block.";
  const { parseQuizJsonWithDiagnostic } = globalThis.QuizForgeParser;
  const SUBJECTS_STORAGE_KEY = "subjects";
  const SELECTED_SUBJECT_STORAGE_KEY = "lastSelectedSubjectId";
  let savedSubjects = [];
  let selectedSubjectId = "";
  let setToolbarStatus = () => {};
  let syncSubjectVisibility = () => {};

  function isContextInvalidated(error) {
    return /Extension context invalidated/i.test(String(error && error.message || error));
  }

  function storageSet(values) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.set(values, () => {
        const error = chrome.runtime.lastError;
        if (error) reject(new Error(error.message));
        else resolve();
      });
    });
  }

  function saveSelectedSubject(subjectId) {
    if (subjectId) {
      storageSet({ [SELECTED_SUBJECT_STORAGE_KEY]: subjectId }).catch((error) => {
        if (!isContextInvalidated(error)) {
          console.error("Unable to save selected QuizForge subject:", error);
        }
      });
    }
  }

  function isOralBiologySubject(subject) {
    return Boolean(subject?.name && /oral\s*bio/i.test(subject.name));
  }

  function isOperativeSubject(subject) {
    return Boolean(subject?.name && /operative/i.test(subject.name));
  }

  function buildQuizPrompt(questionCount, includeTrueFalse) {
    const formatRule = includeTrueFalse
      ? "Mix ~70% 4-option multiple choice and ~30% True/False questions."
      : "Use 100% 4-option multiple choice questions. Do NOT include any True/False questions.";
    const falseExplainClause = includeTrueFalse
      ? " (and for False statements, state what is actually true)"
      : "";
    const tfJsonNote = includeTrueFalse
      ? '\n(for True/False use 2 options in "o" with the correct one first).'
      : "";

    return `I am a university professor writing a final exam for my students. From the attached lecture slides (and the attached recording/transcript or focus notes, if provided), create exactly ${questionCount} high-difficulty questions.

Rules:
- Core source rule: Rely strictly on the attached slides as your primary source. Use zero external information, internet data, or outside textbooks.
- Doctor-emphasis filter (ONLY when a recording/transcript or focus notes are attached): Scan it strictly for concepts, warnings, common mistakes, or "why" points that the doctor EXPLICITLY emphasized, repeated multiple times, or directly told students to focus on/know. Make sure those emphasized/repeated points are covered within the ${questionCount} questions.
- Strict exclusion of extras: DO NOT create questions from extra verbal additions, off-slide tangents, casual analogies, side stories, or minor facts mentioned only in passing by the doctor. Ignore all administrative talk (exam dates, grading, schedules, attendance).
- Remaining questions: After covering the doctor-emphasized/repeated points, fill the rest of the ${questionCount} questions with deep, high-difficulty, "between the lines" details from the attached slides. (If no transcript/notes are attached, pull all ${questionCount} questions strictly from the slides.)
- Style & format: Professional academic/university exam style in clear, simple, uncomplicated English. Do not ask about small text inside diagrams. Shuffle the questions; do NOT follow the slide order. ${formatRule}
- Concise answers: Answers must be extremely concise (maximum 5-8 words). For slide-based facts, copy the answer verbatim as stated in the slide with no paraphrasing. If an explicitly emphasized/repeated point clarifies something not phrased verbatim on a slide, state it faithfully and concisely without fluff.
- Fields:
  - "t": Lecture section or heading (maximum 6 words).
  - "e": Brief explanation (1-2 short sentences) stating the exact fact proving the correct answer${falseExplainClause}. For questions drawn directly from a point the doctor emphasized/repeated beyond the exact wording of the slide, start "e" with "[Doctor emphasized] ". Keep explanations strictly grounded in the provided files.
- Keep "no explanations or definitions in parentheses" strictly enforced inside "q" and "o".
- Output ONLY a raw valid JSON array with no extra text:
[{"q": "question text", "o": ["exact correct answer", "plausible distractor 1", "plausible distractor 2", "plausible distractor 3"], "t": "Lecture heading", "e": "Brief explanation"}]${tfJsonNote}`;
  }

  function buildOralBiologySinglePrompt(addComparison) {
    return `ROLE
You are the Oral Biology examiner at a Faculty of Dentistry. You wrote the attached past exams. Write a practice quiz in exactly your own style, difficulty and traps.

ENVIRONMENT
- Attached: one lecture PDF (and past exams, if any). Read every page fully, including text inside images. Bold and colored text, lists and "Clinical considerations" pages are what you test.
- Output ONLY one raw valid JSON array in ONE code block. No HTML, no prose, no markdown outside the code block.
- Do not ask me questions, do not write a plan, do not summarize. Output only the JSON code block.
- Run the SELF-CHECK silently before writing the JSON.

COUNTS
30 items = 20 MCQ (4 options) + 10 True/False. No essay, unless I write "add comparison" (then add 1 comparison as a separate last part).
Shuffle everything. Never follow slide order.

VARIETY
Silently list every testable fact in the lecture (bold, colored, headline, list item, number, clinical point). Then pick the items at random from that list, guided by the run number. Different run numbers must give mostly different questions. Every heading must be covered at least once.

SCOPE
- Facts, answers and distractors come ONLY from the attached lecture. No outside knowledge, even if it is true.
- About 30% of items come from clinical / applied pages.
- Use numbers, percentages, sizes and ages exactly as written in the lecture. If the lecture has numbers, at least 3 items test a number.
- Ignore small text inside diagrams and images.

PAST EXAMS (only if attached)
About 30% of items are re-worded versions of past-exam questions whose topic appears in this lecture: same concept, same trap, new wording, at least 2 new distractors. Never copy a past question word for word. Start the explanation with [PAST] or [NEW]. Ignore past questions about topics that are not in this lecture.

MCQ DESIGN
- 40% direct recall: "What is the origin / percentage / thickness / function / importance of X?", "Which of the following cells / fibers / layers ...?"
- 30% clinical scenario: a patient, a radiograph, a cavity preparation, a restoration or aging. Base it on a clinical page. Ask for the cause, mechanism, stage, name or structure.
- 20% discrimination: "Which of the following describes X accurately?" Every option is a TRUE feature of a different structure, stage or type from the lecture. Only one belongs to X.
- 10% reasoning: "How can you explain ...?", "Why ...?", "What is the aim of ...?"
- No "EXCEPT" or "NOT" questions.

OPTION DESIGN (use all of these)
1. Same-family list: four members of one list from the lecture.
2. Fixed frame with one word changed (for example a direction or a location).
3. 2x2 combinations: each option mixes two attributes, only one combination is correct.
4. Close or overlapping numbers taken from the same lecture.
5. Pair options for composition questions.
6. Superlatives: highest, lowest, first, last.
Options are 1-12 words, same grammar, similar length. The correct option is never the longest. Balance the position of the correct option. No "all/none of the above". No definitions in parentheses.
If the lecture classifies something in a specific way, follow the lecture's own classification.

TRUE/FALSE DESIGN
- One idea per statement, 8-20 words, written like a lecture bullet. About 50% False.
- True = near-verbatim lecture sentence.
- False = the same sentence with ONE key element changed (structure, direction, more/less, percentage, type, stage, cause/effect, time).
- Absolute words (only, all, entire, always) appear in both true and false statements. Never use them as a clue. No double negatives.

DIFFICULTY
40% easy recall, 40% medium discrimination, 20% hard application. Simple academic English like a real exam.

EXPLANATION
Max 2 lines: [PAST]/[NEW] + lecture heading. Then the trap used.

OUTPUT FORMAT (JSON FOR QUIZFORGE)
Output a single valid JSON array inside one \`\`\`json code block.
- Put the exact correct answer FIRST in "o" (index 0). QuizForge automatically shuffles MCQ options on display and locks True/False display order to True / False.
- MCQ object: {"type":"mcq","part":"MCQ","q":"...","o":["exact correct answer","distractor 1","distractor 2","distractor 3"],"e":"[PAST]/[NEW] + lecture heading. Trap used.","t":"Lecture heading"}
- True/False object: {"type":"tf","part":"True/False","q":"...","o":["True","False"],"e":"[PAST]/[NEW] + lecture heading. Trap used.","t":"Lecture heading"} (use ["False","True"] when the statement is False so the correct answer is still at index 0)
- Comparison object (ONLY if I write "add comparison"): {"type":"essay","part":"Comparison","q":"Compare between the followings: [A] vs [B] regarding ([criterion 1], [criterion 2], [criterion 3]).","items":["A","B"],"criteria":["criterion 1","criterion 2","criterion 3"],"rows":[{"criterion":"criterion 1","a":"max 8 words","b":"max 8 words"}],"e":"[PAST]/[NEW] + lecture heading","t":"Lecture heading"}
- Keep JSON strictly valid (escape inner quotes as \", no trailing commas, no raw newlines inside strings).

SELF-CHECK
- Exactly one option is correct according to the lecture and the others are wrong according to the lecture.
- Every False statement is false according to the lecture itself.
- Delete any item that needs outside knowledge.
- The answer cannot be guessed from length, wording or position.
- Counts match exactly.

${addComparison ? "\nadd comparison" : ""}`.trim();
  }

  function buildOralBiologyChapterPrompt() {
    return `ROLE
You are the Oral Biology examiner at a Faculty of Dentistry. You wrote the attached past exams. Write a chapter-level practice exam in exactly your own style, difficulty and traps.

ENVIRONMENT
- Attached: several lecture PDFs of ONE chapter (and past exams, if any). Read every page fully, including text inside images. Bold and colored text, lists and "Clinical considerations" pages are what you test.
- Output ONLY one raw valid JSON array in ONE code block. No HTML, no prose, no markdown outside the code block.
- Do not ask me questions, do not write a plan, do not summarize. Output only the JSON code block.
- Run the SELF-CHECK silently before writing the JSON.

COUNTS
Part 1: 30 MCQ (4 options). Part 2: 20 True/False. Part 3: 2 comparison essays. Total = 50 questions + 2 comparisons.
Shuffle MCQ and T/F. Never follow slide order. Give each lecture a fair share based on its length, and at least 3 items per lecture.

VARIETY
Silently list every testable fact in each lecture (bold, colored, headline, list item, number, clinical point). Then pick items at random from that list, guided by the run number. Different run numbers must give mostly different questions. Every heading must be covered at least once.

SCOPE
- Facts, answers and distractors come ONLY from the attached lectures. No outside knowledge, even if it is true.
- About 30% of items come from clinical / applied pages.
- Include at least 8 items that compare similar structures across different lectures of the chapter.
- Use numbers, percentages, sizes and ages exactly as written. At least 10% of items test a number.
- Ignore small text inside diagrams and images.

PAST EXAMS (only if attached)
About 30% of MCQ and T/F items are re-worded versions of past-exam questions whose topic appears in these lectures: same concept, same trap, new wording, at least 2 new distractors. Never copy a past question word for word. Start the explanation with [PAST] or [NEW]. Ignore past questions about topics that are not in these lectures.

MCQ DESIGN
- 40% direct recall: "What is the origin / percentage / thickness / function / importance of X?", "Which of the following cells / fibers / layers ...?"
- 30% clinical scenario: a patient, a radiograph, a cavity preparation, a restoration, aging, or a drug/disease effect. Base it on a clinical page. Ask for the cause, mechanism, stage, name or structure.
- 20% discrimination: "Which of the following describes X accurately?" Every option is a TRUE feature of a different structure, stage or type from the lectures. Only one belongs to X.
- 10% reasoning: "How can you explain ...?", "Why ...?", "What is the aim of ...?"
- No "EXCEPT" or "NOT" questions.

OPTION DESIGN (use all of these)
1. Same-family list: four members of one list from the lectures (types, fibers, cells, layers, theories).
2. Fixed frame with one word changed (for example a direction or a location).
3. 2x2 combinations: each option mixes two attributes, only one combination is correct.
4. Close or overlapping numbers taken from the same lecture.
5. Pair options for composition questions.
6. Superlatives: highest, lowest, first, last.
Options are 1-12 words, same grammar, similar length. The correct option is never the longest. Balance the position of the correct option. No "all/none of the above". No definitions in parentheses.
If the lectures classify something in a specific way, follow the lectures' own classification.

TRUE/FALSE DESIGN
- One idea per statement, 8-20 words, written like a lecture bullet. About 50% False.
- True = near-verbatim lecture sentence.
- False = the same sentence with ONE key element changed (structure, direction, more/less, percentage, type, stage, cause/effect, time).
- Absolute words (only, all, entire, always) appear in both true and false statements. Never use them as a clue. No double negatives.

COMPARISON ESSAY DESIGN
- Format: "Compare between the followings: [A] vs [B] regarding ([criterion 1], [criterion 2], [criterion 3])."
- A and B are two members of one family in the lectures (types, groups, stages). Use 2 to 4 criteria such as origin, time of incidence, stimulus, location, thickness, diameter, direction, function.
- Model answer = a table row per criterion, exact lecture wording, max 8 words per cell.

DIFFICULTY
40% easy recall, 40% medium discrimination, 20% hard application. Simple academic English like a real exam.

EXPLANATION
Max 2 lines: [PAST]/[NEW] + lecture name and heading. Then the trap used.

OUTPUT FORMAT (JSON FOR QUIZFORGE)
Output a single valid JSON array inside one \`\`\`json code block containing ALL 52 items (keep formatting compact if needed so nothing is truncated).
- Put the exact correct answer FIRST in "o" (index 0). QuizForge automatically shuffles MCQ options on display and locks True/False display order to True / False.
- Part 1 MCQ: {"type":"mcq","part":"Part 1: MCQ","q":"...","o":["exact correct answer","distractor 1","distractor 2","distractor 3"],"e":"[PAST]/[NEW] + lecture name and heading. Trap used.","t":"Lecture heading"}
- Part 2 T/F: {"type":"tf","part":"Part 2: True/False","q":"...","o":["True","False"],"e":"[PAST]/[NEW] + lecture name and heading. Trap used.","t":"Lecture heading"} (use ["False","True"] when False so index 0 is correct)
- Part 3 Comparisons: {"type":"essay","part":"Part 3: Comparisons","q":"Compare between the followings: [A] vs [B] regarding ([criterion 1], [criterion 2], [criterion 3]).","items":["A","B"],"criteria":["criterion 1","criterion 2","criterion 3"],"rows":[{"criterion":"criterion 1","a":"max 8 words","b":"max 8 words"}],"e":"[PAST]/[NEW] + lecture name and heading","t":"Lecture heading"}
- Keep JSON strictly valid (escape inner quotes as \", no trailing commas, no raw newlines inside strings).

SELF-CHECK
- Exactly one option is correct according to the lectures and the others are wrong according to the lectures.
- Every False statement is false according to the lectures themselves.
- Delete any item that needs outside knowledge.
- The answer cannot be guessed from length, wording or position.
- Counts match exactly.`.trim();
  }

  function buildOralBiologyFinalPrompt() {
    return `ROLE
You are the Oral Biology examiner at a Faculty of Dentistry. You wrote the attached past exams, including the real final. Write ONE complete mock final exam that matches your real final in format, mark distribution, question style, traps and difficulty. It must be a NEW exam, not a copy.

ENVIRONMENT
- Attached: the whole-course lecture PDF (and past exams, if any). Read every page fully, including text inside images. Bold and colored text, lists and "Clinical considerations" pages are what you test.
- Output ONLY one raw valid JSON array in ONE code block. No HTML, no prose, no markdown outside the code block. If the output is very long, keep the JSON compact and do not shorten the question count.
- Do not ask me questions, do not write a plan, do not summarize. Output only the JSON code block.
- Run the SELF-CHECK silently before writing the JSON.

EXAM FORMAT (same as the real final, 40 marks)
Question Num 1 : MCQ [20 Marks] = 40 MCQ, 4 options, 0.5 mark each.
Question Num 2 : T & F [10 Marks] = 20 True/False, 0.5 mark each.
Question Num 3 : Essay [10 Marks] = 3 comparisons. Format: "Compare between the followings: [A] vs [B] regarding ([criterion 1], [criterion 2], [criterion 3])." The 10 marks are split equally over all criteria rows of the 3 comparisons.
Use these exact part headings in the "part" field of each JSON item.

VARIETY (this exam must be different every time)
1. Silently list every testable fact in every lecture (bold, colored, headline, list item, number, clinical point). Make sure this list is at least 3 times larger than the number of items needed.
2. Pick the items from that list at random, guided by the run number. Different run numbers must give mostly different questions, options and comparisons.
3. If I say "new variant" in the same chat, do not reuse any fact used in the previous variant.
4. Never copy a past-exam question word for word. A past-exam concept may appear again, but with new wording and at least 2 new distractors.

COVERAGE
- Give every lecture a share of questions proportional to its length, and at least 2 items per lecture. Cover every major heading of the course.
- About 30% of MCQ and T/F items come from clinical / applied pages.
- At least 4 MCQ and 2 T/F test a number exactly as written in the lectures (percentage, thickness, size, age).
- The 3 comparisons come from 3 different lectures. Each compares two members of one family (types, groups, stages, fibers) with 2 to 4 criteria.
- Facts, answers and distractors come ONLY from the attached lectures. No outside knowledge, even if it is true. Ignore small text inside diagrams and images.
- If past exams are attached: about 30% of MCQ and T/F items are re-worded versions of past-exam concepts whose topic appears in the lectures. Start the explanation with [PAST] or [NEW].

MCQ DESIGN (40 questions)
- About 16 direct recall: "What is the origin / percentage / thickness / function / importance of X?", "Which of the following cells / fibers / layers ...?", "Which of the following is a ... of X?"
- About 12 clinical scenarios: "A patient came to the clinic complaining from ..., how can you explain this condition?", "In the clinic during cavity preparation in a ...-year-old patient, you noticed ... Why ...?", "On examining a radiograph of ... you noticed ... What is this?", "What is your last choice to treat ...?" Base each one on a clinical page. Ask for the cause, mechanism, stage, name or structure.
- About 8 discrimination: "Which of the following describes X accurately?" / "How can you describe X correctly?" Every option is a TRUE feature of a different structure, stage or type. Only one belongs to X.
- About 4 reasoning: "Why was this theory considered inconvenient?", "How can you explain ...?", "What is the aim of ...?"
- No "EXCEPT" or "NOT" questions.

OPTION DESIGN (use all of these across the exam)
1. Same-family list: four members of one list from the lectures (fiber groups, types of dentin, cells, layers, theories).
2. Fixed frame with one word changed (for example "Oblique toward the distal / cervical / mesial / occlusal").
3. 2x2 combinations: each option mixes two attributes (for example "40 microns in height with the nucleus at the basal part"), only one combination is correct.
4. Close or overlapping numbers taken from the same lecture (for example 30-35%, 30%, 50-55%, 40-45%).
5. Pair options for composition questions.
6. Superlatives: highest, lowest, first, last, most.
Options are 1-12 words, same grammar, similar length. The correct option is never the longest. Balance the position of the correct option across A-D. No "all/none of the above". No definitions in parentheses.
If the lectures classify something in a specific way (for example which fibers belong to which group), follow the lectures' own classification and make sure only one option fits.

TRUE/FALSE DESIGN (20 statements)
- One idea per statement, 8-20 words, written like a lecture bullet. Exactly 10 True and 10 False, in random order.
- True = near-verbatim lecture sentence.
- False = the same sentence with ONE key element changed: a structure (premolars/molars), a direction, a comparison (thicker/thinner, more/less), a percentage, a type or name, a stage, a cause/effect, a time (before/after, permanent/deciduous).
- Absolute words (only, all, entire, always, must) appear in BOTH true and false statements. Never use them as a clue. No double negatives.

COMPARISON ESSAY DESIGN
- Model answer = one table row per criterion, exact lecture wording, max 8 words per cell.
- QuizForge renders each comparison with a text box to write your answer, a "Show model answer" button, and a tick box per criterion row ("I got it").

DIFFICULTY
About 40% easy recall, 40% medium discrimination, 20% hard application. Simple academic English like a real exam. No trivia from tiny text.

EXPLANATION (MCQ and T/F)
Max 2 lines: [PAST]/[NEW] + lecture name and heading. Then the trap used.

OUTPUT FORMAT (JSON FOR QUIZFORGE)
Output a single valid JSON array inside one \`\`\`json code block containing ALL 63 items in order (40 MCQ, 20 T/F, 3 Essays). Use compact single-line objects so the output does not truncate.
- Put the exact correct answer FIRST in "o" (index 0). QuizForge automatically shuffles MCQ options on display and locks True/False display order to True / False.
- Question Num 1 (40 items): {"type":"mcq","part":"Question Num 1 : MCQ [20 Marks]","marks":0.5,"q":"...","o":["exact correct answer","distractor 1","distractor 2","distractor 3"],"e":"[PAST]/[NEW] + lecture name and heading. Trap used.","t":"Lecture heading"}
- Question Num 2 (20 items): {"type":"tf","part":"Question Num 2 : T & F [10 Marks]","marks":0.5,"q":"...","o":["True","False"],"e":"[PAST]/[NEW] + lecture name and heading. Trap used.","t":"Lecture heading"} (use ["False","True"] when False so index 0 is correct)
- Question Num 3 (3 items): {"type":"essay","part":"Question Num 3 : Essay [10 Marks]","q":"Compare between the followings: [A] vs [B] regarding ([criterion 1], [criterion 2], [criterion 3]).","items":["A","B"],"criteria":["criterion 1","criterion 2","criterion 3"],"rows":[{"criterion":"criterion 1","a":"max 8 words","b":"max 8 words"}],"e":"[PAST]/[NEW] + lecture name and heading","t":"Lecture heading"}
- Keep JSON strictly valid (escape inner quotes as \", no trailing commas, no raw newlines inside strings).

SELF-CHECK
- Exactly one option is correct according to the lectures and every other option is wrong according to the lectures.
- Every False statement is false according to the lectures themselves.
- Delete and replace any item that needs outside knowledge.
- The answer cannot be guessed from length, wording or position.
- Counts match exactly: 40 MCQ, 20 T/F (10 True / 10 False), 3 comparisons.`.trim();
  }

  function buildOperativePrompt(includeTrueFalse = true) {
    const tfStepLine = includeTrueFalse
      ? '- 4 True or False (use 2 options in "o": ["True", "False"] or ["False", "True"] with the correct one first)'
      : "- 0 True or False (do NOT include any True/False questions; replace those 4 with 4 extra 4-option MCQ definition or EXCEPT/NOT questions)";
    const tfOutputNote = includeTrueFalse
      ? '\n(for True/False use 2 options in "o" with the correct one first).'
      : "";
    const optionsFieldLine = includeTrueFalse
      ? '- "o": Array of options with the exact correct answer FIRST (4 options for MCQ, 2 options ["True","False"] or ["False","True"] for True/False). Do NOT put "a.", "b.", "c.", "d." prefixes inside "o".'
      : '- "o": Array of 4 options with the exact correct answer FIRST. Do NOT put "a.", "b.", "c.", "d." prefixes inside "o".';

    return `# ROLE
You are Dr. Hanan Soliman, writing the MCQ section of her Operative Dentistry exam on the attached lecture. The goal is questions a student cannot tell apart from her real ones.

# SOURCE
The attached lecture is your ONLY source of facts. It includes slide content and notes from her recording ("Doctor's Emphasis", "تعديل", "سؤال امتحان", "مهم", "ناخد بالنا").
- Diagrams & images rule: Do NOT create questions from labels, text, or details inside diagrams, figures, or drawings UNLESS the doctor explicitly said in the recording that the diagram is included or mentioned that specific fact in her recording.

# HER REAL QUESTIONS (copy the style, wording and difficulty)

E1. The exertion of force in a static tooth-to-tooth relationship resulting in accelerated loss of tooth structure is called:
a. Clenching  b. Attrition  c. Bruxism  d. Abrasion

E2. ............ includes the procedures undertaken to prevent any signs and symptoms of the disease before it occurs.
a. Prevention  b. Diagnosis  c. Treatment  d. Interception

E3. The intercuspal width of an ideal class I cavity (occlusal) preparation for amalgam should be:
a. 3/4  b. 1/2  c. 1/5  d. 1/4 intercuspal distance

E4. The mesial and distal wall in class I cavity preparation for amalgam should be:
a. Converge occlusally  b. Diverge cervically  c. Diverge occlusally  d. Either converge or diverge gingivally

E5. All of the following are parts of dental burs except:
a. Shank  b. Shoulder  c. Head  d. Neck

E6. Why is the gingival cavosurface margin beveled in a class II cavity for amalgam restoration?
a. To move the cavosurface away from the contact  b. To remove the unsupported enamel rods
c. To get a lap joint on the cavosurface angle  d. To get burnishable thickness of amalgam

E7. A 30 year old male patient came to you as the approximal-occlusal amalgam restoration you placed recently has undergone bulk fracture. What is the most likely factor to have caused this?
a. The amalgam was too deep (>1.5 mm)  b. The internal axio-pulpal line angle was too sharp
c. The cavo-surface angle was 90°  d. Retention grooves were placed in the gingival floor

E8. When the four No. formula of a hand instrument is 13-95-8-14, no. 13 refers to:
a. 13 mm of bur length  b. 13 mm of bur width  c. 1.3 mm of blade width  d. 1.3 mm of blade length

E9. Proximal axial grooves in proximal box of compound class II is considered as a main retentive means established during cavity design.
a. True  b. False

E10. Pins are inserted into:
a. Enamel  b. Dentin  c. Enamel and dentin (DEJ)  d. Cementum

# HER HABITS
- Simple, short English, very close to the lecture's wording.
- Often gives the definition first and asks for the term.
- The 4 options are "siblings" from one family (outline / resistance / retention / convenience form; shank / nib / blade / shaft).
- Traps depend on one word or unit: beyond vs above DEJ, occlusal vs gingival, converge vs diverge, pulpal vs axial, static vs dynamic, mm vs tenth of mm.
- A true statement becomes false by removing a condition or changing one word.
- She repeats the points she stressed in the lecture.

# STEP 1 (do this before writing, do not print it)
List every testable point and rank it:
A = she stressed it or said it may come in the exam
B = definitions, classifications, numbers, comparisons, exceptions
C = other details
Write at least 20 questions from A and B. Cover the whole lecture, not only its beginning.

# STEP 2: write exactly 30 questions
- 8 definition -> term
- 4 short direct ("The ideal ... is:")
- 4 numbers / units
${tfStepLine}
- 3 EXCEPT / NOT
- 3 Why / How
- 3 short clinical scenarios (age, tooth, complaint)
- 1 applying a classification, code or formula to an example
If the lecture has no material for a type (for example no numbers), replace it with definition or EXCEPT questions. Never invent facts to fill a type.

# STEP 3: check every question before printing
1. Exactly one option is correct. Test each wrong option against the whole lecture.
2. A line in the lecture proves the answer. If none, replace the question.
3. No two questions test the same point, and no question reveals another's answer.
4. The correct option is not usually the longest one.
5. In the JSON array, ALWAYS put the exact correct answer as the FIRST element in "o" (index 0); QuizForge will shuffle the options automatically.
6. If the slide and her speech disagree, ask it only if the options make clear one correct answer, and mention the conflict in "e".

# IF I ALSO ATTACH HER PAST EXAMS
First include every past question that belongs to this lecture's topic, marked [PAST] at the start of "q", counted within the 30. Their answer keys contain mistakes: take the answer from the lecture.

# QUIZFORGE JSON OUTPUT
Output ONLY a raw valid JSON array with no extra text, no markdown code fences, and no headings before or after:
[{"q": "question text", "o": ["exact correct answer", "plausible distractor 1", "plausible distractor 2", "plausible distractor 3"], "t": "Lecture heading", "e": "Proof line quoted from the lecture | Short explanation in Egyptian Arabic, including why the tempting option is wrong."}]${tfOutputNote}

Fields:
- "q": The exact question text in Dr. Hanan Soliman's style (no hints, no answers). Prefix with "[PAST] " only if taken from her attached past exams.
${optionsFieldLine}
- "t": Lecture section or heading (maximum 6 words).
- "e": Exact proof line quoted from the lecture, followed by " | ", followed by a short explanation in Egyptian Arabic including why the tempting option is wrong (and mention any slide vs. speech conflict if present).`.trim();
  }

  function setCountForSubject(subjectId) {
    const subject = savedSubjects.find((item) => item.id === subjectId);
    const countInput = document.getElementById("qf-question-count");
    if (countInput) countInput.value = (isOralBiologySubject(subject) || isOperativeSubject(subject)) ? "30" : "35";
  }

  function syncToolbarSubjects(subjects = savedSubjects, preferredId = selectedSubjectId, persist = true) {
    savedSubjects = Array.isArray(subjects) ? subjects.filter((item) => item && typeof item.id === "string") : [];
    const subjectSelect = document.getElementById("qf-subject-select");
    if (!subjectSelect) return;

    const previousId = selectedSubjectId;
    subjectSelect.innerHTML = "";
    if (savedSubjects.length === 0) {
      const emptyOption = document.createElement("option");
      emptyOption.value = "";
      emptyOption.textContent = "No saved subjects";
      subjectSelect.appendChild(emptyOption);
      selectedSubjectId = "";
    } else {
      savedSubjects.forEach((subject) => {
        const option = document.createElement("option");
        option.value = subject.id;
        option.textContent = subject.name || "Untitled subject";
        subjectSelect.appendChild(option);
      });
      const nextId = savedSubjects.some((subject) => subject.id === preferredId)
        ? preferredId
        : savedSubjects[0].id;
      selectedSubjectId = nextId;
      subjectSelect.value = nextId;
    }

    if (selectedSubjectId !== previousId || !document.getElementById("qf-question-count").dataset.subjectInitialized) {
      setCountForSubject(selectedSubjectId);
      document.getElementById("qf-question-count").dataset.subjectInitialized = "true";
    }

    if (persist && selectedSubjectId) {
      saveSelectedSubject(selectedSubjectId);
    }

    syncSubjectVisibility();
    updateToolbarPosition();
  }

  function loadSavedSubjects() {
    chrome.storage.local.get([SUBJECTS_STORAGE_KEY, SELECTED_SUBJECT_STORAGE_KEY], (data) => {
      syncToolbarSubjects(data[SUBJECTS_STORAGE_KEY], data[SELECTED_SUBJECT_STORAGE_KEY] || "");
    });
  }

  function isElementVisible(el) {
    if (!el || el.disabled) return false;
    if (el.closest(`#${TOOLBAR_ID}`)) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 40 || rect.height < 18) return false;
    const style = window.getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0";
  }

  function findPromptInput() {
    const preferredSelectors = [
      'ms-prompt-input-wrapper textarea',
      'ms-autosize-textarea textarea',
      'textarea[aria-label*="Type" i]',
      'textarea[aria-label*="prompt" i]',
      'textarea[placeholder]',
      'div[contenteditable="true"][role="textbox"]',
      'textarea',
      '[contenteditable="true"]'
    ];

    for (const selector of preferredSelectors) {
      const candidates = Array.from(document.querySelectorAll(selector)).filter(isElementVisible);
      if (candidates.length > 0) {
        // Prefer the widest/lowest visible prompt input on screen
        candidates.sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width);
        return candidates[0];
      }
    }
    return null;
  }

  function insertTextIntoElement(el, text) {
    el.focus();

    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
      const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const valueSetter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
      if (valueSetter) {
        valueSetter.call(el, text);
      } else {
        el.value = text;
      }
      el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    }

    if (el.isContentEditable) {
      try {
        document.execCommand("selectAll", false, null);
        const inserted = document.execCommand("insertText", false, text);
        if (!inserted) {
          el.textContent = text;
        }
      } catch {
        el.textContent = text;
      }
      el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    }

    return false;
  }

  function insertPromptIntoComposer(text) {
    const target = findPromptInput();
    return target ? insertTextIntoElement(target, text) : null;
  }

  function injectToolbar() {
    if (document.getElementById(TOOLBAR_ID)) return;

    const toolbar = document.createElement("aside");
    toolbar.id = TOOLBAR_ID;
    toolbar.setAttribute("aria-label", "QuizForge Toolbar");

    toolbar.innerHTML = `
      <div class="qf-tb-header">
        <div class="qf-tb-brand">
          <span class="qf-tb-dot"></span>
          <span>QuizForge</span>
        </div>
        <button type="button" class="qf-tb-toggle" title="Collapse/Expand" aria-label="Toggle QuizForge toolbar">−</button>
      </div>
      <div class="qf-tb-body">
        <div class="qf-tb-row qf-tb-subject-row">
          <label for="qf-subject-select">Subject</label>
          <select id="qf-subject-select" class="qf-tb-select" aria-label="Quiz subject">
            <option value="">Loading subjects…</option>
          </select>
        </div>
        <div class="qf-tb-row qf-tb-generic-row">
          <div class="qf-tb-qs-group">
            <label for="qf-question-count" title="Questions (5-60)">Qs</label>
            <input id="qf-question-count" class="qf-tb-input" type="number" min="5" max="60" value="35" title="Questions (5-60)" aria-label="Questions (5-60)" />
          </div>
          <label class="qf-tb-check-label qf-tb-generic-tf">
            <input id="qf-include-tf" type="checkbox" checked />
            <span>~30% T/F</span>
          </label>
        </div>
        <div id="qf-ob-mode-wrap" class="qf-ob-controls qf-hidden">
          <label for="qf-ob-mode">Oral Biology Mode</label>
          <select id="qf-ob-mode" class="qf-tb-select">
            <option value="single">Single Lecture (20/10)</option>
            <option value="chapter">Full Chapter</option>
            <option value="final">Mock Final Exam</option>
          </select>
          <label id="qf-ob-add-wrap" class="qf-tb-check-label">
            <input id="qf-ob-add-comparison" type="checkbox" />
            <span>Add 1 comparison</span>
          </label>
        </div>
        <div class="qf-tb-actions">
          <button type="button" id="qf-insert-btn" class="qf-tb-btn">Insert Quiz Prompt</button>
          <button type="button" id="qf-new-variant-btn" class="qf-tb-btn qf-tb-btn-secondary">New Variant</button>
        </div>
        <div id="qf-tb-status" class="qf-tb-status" role="status" aria-live="polite"></div>
      </div>
    `;

    document.body.appendChild(toolbar);

    const toggleBtn = toolbar.querySelector(".qf-tb-toggle");
    const countInput = toolbar.querySelector("#qf-question-count");
    const subjectSelect = toolbar.querySelector("#qf-subject-select");
    const tfCheckbox = toolbar.querySelector("#qf-include-tf");
    const obWrap = toolbar.querySelector("#qf-ob-mode-wrap");
    const obMode = toolbar.querySelector("#qf-ob-mode");
    const obAddWrap = toolbar.querySelector("#qf-ob-add-wrap");
    const obAddComparison = toolbar.querySelector("#qf-ob-add-comparison");
    const insertBtn = toolbar.querySelector("#qf-insert-btn");
    const newVariantBtn = toolbar.querySelector("#qf-new-variant-btn");
    const statusEl = toolbar.querySelector("#qf-tb-status");

    let statusTimer = null;
    function setStatus(msg, type = "") {
      statusEl.textContent = msg;
      statusEl.className = "qf-tb-status" + (type ? ` ${type}` : "");
      if (statusTimer) clearTimeout(statusTimer);
      if (msg) {
        statusTimer = setTimeout(() => {
          statusEl.textContent = "";
          statusEl.className = "qf-tb-status";
        }, type === "qf-err" ? 10000 : 4000);
      }
    }
    setToolbarStatus = setStatus;

    toggleBtn.addEventListener("click", () => {
      const collapsed = toolbar.classList.toggle("qf-collapsed");
      toggleBtn.textContent = collapsed ? "+" : "−";
      scheduleLayoutSync();
    });

    countInput.addEventListener("blur", () => {
      const val = Math.max(5, Math.min(60, Number(countInput.value) || 35));
      countInput.value = String(val);
    });

    tfCheckbox.checked = true;
    tfCheckbox.addEventListener("change", () => {
      storageSet({ includeTrueFalse: tfCheckbox.checked }).catch((error) => {
        if (!isContextInvalidated(error)) {
          console.error("Unable to save includeTrueFalse preference:", error);
        }
      });
    });

    if (chrome?.storage?.local) {
      chrome.storage.local.get(["oralBiologyMode", "includeTrueFalse"], (data) => {
        if (data.oralBiologyMode) obMode.value = data.oralBiologyMode;
        tfCheckbox.checked = typeof data.includeTrueFalse === "boolean" ? data.includeTrueFalse : true;
        syncSubjectVisibility();
        updateToolbarPosition();
      });
    }

    function setToolbarElementVisible(el, visible) {
      if (!el) return;
      el.classList.toggle("qf-hidden", !visible);
      el.hidden = !visible;
    }

    syncSubjectVisibility = () => {
      const selectedSubject = savedSubjects.find((subject) => subject.id === selectedSubjectId);
      const isOral = isOralBiologySubject(selectedSubject);
      const isOperative = isOperativeSubject(selectedSubject);
      const genericRow = toolbar.querySelector(".qf-tb-generic-row");
      const qsGroup = toolbar.querySelector(".qf-tb-qs-group");
      const tfLabelSpan = toolbar.querySelector(".qf-tb-generic-tf span");

      toolbar.classList.toggle("qf-subject-oral", isOral);
      setToolbarElementVisible(genericRow, !isOral);
      setToolbarElementVisible(qsGroup, !isOral && !isOperative);
      if (tfLabelSpan) tfLabelSpan.textContent = isOperative ? "Include T/F" : "~30% T/F";
      setToolbarElementVisible(obWrap, isOral);
      setToolbarElementVisible(obAddWrap, isOral && obMode.value === "single");
    };
    syncSubjectVisibility();
    updateToolbarPosition();

    subjectSelect.addEventListener("change", () => {
      selectedSubjectId = subjectSelect.value;
      setCountForSubject(selectedSubjectId);
      saveSelectedSubject(selectedSubjectId);
      syncSubjectVisibility();
      updateToolbarPosition();
    });
    obMode.addEventListener("change", () => {
      syncSubjectVisibility();
      updateToolbarPosition();
      chrome?.storage?.local?.set?.({ oralBiologyMode: obMode.value });
    });

    insertBtn.addEventListener("click", () => {
      const n = Math.max(5, Math.min(60, Number(countInput.value) || 35));
      countInput.value = String(n);
      const includeTF = tfCheckbox.checked;
      const selectedSubject = savedSubjects.find((subject) => subject.id === selectedSubjectId);
      let promptText;
      if (isOralBiologySubject(selectedSubject)) {
        chrome?.storage?.local?.set?.({ oralBiologyMode: obMode.value });
        promptText = obMode.value === "chapter"
          ? buildOralBiologyChapterPrompt()
          : obMode.value === "final"
            ? buildOralBiologyFinalPrompt()
            : buildOralBiologySinglePrompt(obAddComparison.checked);
      } else if (isOperativeSubject(selectedSubject)) {
        promptText = buildOperativePrompt(includeTF);
      } else {
        promptText = buildQuizPrompt(n, includeTF);
      }

      const ok = insertPromptIntoComposer(promptText);
      if (ok === null) {
        setStatus("Prompt box not found. Click the chat input first.", "qf-err");
        return;
      }

      if (ok) {
        if (isOralBiologySubject(selectedSubject)) {
          const modeLabel = obMode.value === "chapter" ? "Chapter" : obMode.value === "final" ? "Mock Final" : "Single Lecture";
          setStatus(`Inserted Oral Biology (${modeLabel}) prompt.`, "qf-ok");
        } else if (isOperativeSubject(selectedSubject)) {
          setStatus(`Inserted Operative Dentistry (30-question${includeTF ? ", with T/F" : ", MCQ only"}) prompt.`, "qf-ok");
        } else {
          setStatus(`Inserted ${n}-question prompt${includeTF ? " (with T/F)" : ""}.`, "qf-ok");
        }
      } else {
        setStatus("Unable to insert into prompt box.", "qf-err");
      }
    });

    newVariantBtn.addEventListener("click", () => {
      try {
        const ok = insertPromptIntoComposer(NEW_VARIANT_PROMPT);
        if (ok) {
          setStatus("New Variant prompt inserted.", "qf-ok");
        } else if (ok === null) {
          setStatus("Prompt box not found. Click the chat input first.", "qf-err");
        } else {
          setStatus("Unable to insert into prompt box.", "qf-err");
        }
      } catch (error) {
        if (!isContextInvalidated(error)) {
          console.error("Unable to insert the New Variant prompt:", error);
        }
        setStatus(isContextInvalidated(error) ? "Extension updated. Refresh this tab and try again." : "Unable to insert into prompt box.", "qf-err");
      }
    });
  }

  function isElementDisplayed(el) {
    if (!el || !el.isConnected) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const style = window.getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0";
  }

  function rectsIntersect(a, b) {
    return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  }

  function findLeftSidebar() {
    const selectors = [
      "ms-navbar",
      "ms-nav",
      "mat-sidenav",
      "nav[aria-label]",
      "nav",
      "aside"
    ];
    const seen = new Set();
    const candidates = [];
    const minHeight = Math.max(300, window.innerHeight * 0.45);

    for (const selector of selectors) {
      for (const el of document.querySelectorAll(selector)) {
        if (seen.has(el)) continue;
        seen.add(el);
        if (el.id === TOOLBAR_ID || el.closest(`#${TOOLBAR_ID}`)) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width < 140 || rect.width > 360) continue;
        if (rect.height < minHeight) continue;
        if (rect.left > 24 || rect.top > 120) continue;
        const style = window.getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") continue;
        if (!el.querySelector("a, button, [role='menuitem'], [role='link']")) continue;
        candidates.push({ el, rect, selectorIndex: selectors.indexOf(selector) });
      }
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => {
      if (a.selectorIndex !== b.selectorIndex) return a.selectorIndex - b.selectorIndex;
      return a.rect.width - b.rect.width;
    });
    return candidates[0].el;
  }

  function computeSidebarSlot(sidebar) {
    const sidebarRect = sidebar.getBoundingClientRect();
    const insetX = 8;
    const width = Math.round(Math.max(120, sidebarRect.width - insetX * 2));
    const left = Math.round(sidebarRect.left + insetX);

    const items = Array.from(sidebar.querySelectorAll("a, button, [role='menuitem'], [role='link']"))
      .filter((el) => !el.closest(`#${TOOLBAR_ID}`) && isElementDisplayed(el))
      .map((el) => ({
        el,
        rect: el.getBoundingClientRect(),
        text: (el.textContent || "").trim()
      }))
      .filter((item) => item.rect.height >= 16 && item.rect.height <= 96 && item.rect.right > sidebarRect.left && item.rect.left < sidebarRect.right);

    const splitY = sidebarRect.top + sidebarRect.height * 0.68;
    let docItemBottom = 0;
    for (const item of items) {
      if (/documentation|\bdocs\b/i.test(item.text) && item.rect.bottom <= sidebarRect.top + sidebarRect.height * 0.78) {
        docItemBottom = Math.max(docItemBottom, item.rect.bottom);
      }
    }

    let topNavBottom = docItemBottom;
    if (!topNavBottom) {
      for (const item of items) {
        if (item.rect.bottom <= splitY) {
          topNavBottom = Math.max(topNavBottom, item.rect.bottom);
        }
      }
    }
    if (!topNavBottom) {
      topNavBottom = sidebarRect.top + Math.min(280, sidebarRect.height * 0.45);
    }

    let bottomIconsTop = sidebarRect.bottom - 6;
    const bottomItems = items.filter(
      (item) => item.rect.top >= topNavBottom + 20 && (item.rect.top >= splitY - 40 || item.rect.bottom >= sidebarRect.bottom - 220)
    );
    if (bottomItems.length > 0) {
      bottomIconsTop = Math.min(...bottomItems.map((item) => item.rect.top));
    }

    const top = Math.round(topNavBottom + 6);
    const rawAvailable = Math.floor(bottomIconsTop - top - 6);
    const maxHeight = Math.max(120, rawAvailable);
    return { left, top, width, maxHeight, rawAvailable };
  }

  let observedSidebar = null;
  let sidebarResizeObserver = null;
  let layoutRafId = null;
  let lastObservedUrl = "";
  let currentNewChatVisitId = 0;

  function updateToolbarPosition() {
    const toolbar = document.getElementById(TOOLBAR_ID);
    if (!toolbar) return;

    const sidebar = findLeftSidebar();
    if (sidebar !== observedSidebar && sidebarResizeObserver) {
      if (observedSidebar) {
        try { sidebarResizeObserver.unobserve(observedSidebar); } catch {}
      }
      observedSidebar = sidebar;
      if (observedSidebar) {
        try { sidebarResizeObserver.observe(observedSidebar); } catch {}
      }
    }

    if (!sidebar) {
      toolbar.classList.add("qf-sidebar-unavailable");
      toolbar.style.left = "";
      toolbar.style.top = "";
      toolbar.style.right = "";
      toolbar.style.bottom = "";
      toolbar.style.width = "";
      toolbar.style.height = "";
      toolbar.style.maxHeight = "";
      return;
    }

    const slot = computeSidebarSlot(sidebar);
    if (slot.rawAvailable < 64) {
      toolbar.classList.add("qf-sidebar-unavailable");
      toolbar.style.left = "";
      toolbar.style.top = "";
      toolbar.style.right = "";
      toolbar.style.bottom = "";
      toolbar.style.width = "";
      toolbar.style.height = "";
      toolbar.style.maxHeight = "";
      return;
    }

    toolbar.classList.remove("qf-sidebar-unavailable");
    const isCollapsed = toolbar.classList.contains("qf-collapsed");
    const nextLeft = `${slot.left}px`;
    const nextTop = `${slot.top}px`;
    const nextWidth = `${slot.width}px`;
    const nextMaxHeight = `${slot.maxHeight}px`;
    if (toolbar.style.left !== nextLeft) toolbar.style.left = nextLeft;
    if (toolbar.style.top !== nextTop) toolbar.style.top = nextTop;
    if (toolbar.style.right !== "auto") toolbar.style.right = "auto";
    if (toolbar.style.bottom !== "auto") toolbar.style.bottom = "auto";
    if (toolbar.style.width !== nextWidth) toolbar.style.width = nextWidth;
    if (toolbar.style.maxHeight !== nextMaxHeight) toolbar.style.maxHeight = nextMaxHeight;
    if (toolbar.style.height !== "") toolbar.style.height = "";

    const headerEl = toolbar.querySelector(".qf-tb-header");
    const bodyEl = toolbar.querySelector(".qf-tb-body");
    if (bodyEl) {
      const headerHeight = headerEl ? headerEl.getBoundingClientRect().height : 29;
      const bodyMaxHeight = isCollapsed ? "" : `${Math.max(60, Math.floor(slot.maxHeight - headerHeight - 2))}px`;
      if (bodyEl.style.maxHeight !== bodyMaxHeight) bodyEl.style.maxHeight = bodyMaxHeight;
    }
  }

  function updateOverlayOverlap() {
    const toolbar = document.getElementById(TOOLBAR_ID);
    if (!toolbar) return;

    const toolbarRect = toolbar.getBoundingClientRect();
    if (toolbarRect.width <= 0 || toolbarRect.height <= 0) {
      toolbar.classList.remove("qf-overlay-hidden");
      return;
    }

    let overlapping = false;
    const panes = document.querySelectorAll(".cdk-overlay-pane");
    for (const pane of panes) {
      if (pane.closest(`#${TOOLBAR_ID}`) || toolbar.contains(pane)) continue;
      if (!isElementDisplayed(pane)) continue;
      const paneRect = pane.getBoundingClientRect();
      if (rectsIntersect(toolbarRect, paneRect)) {
        overlapping = true;
        break;
      }
    }

    toolbar.classList.toggle("qf-overlay-hidden", overlapping);
  }

  function syncToolbarLayout() {
    updateToolbarPosition();
    updateOverlayOverlap();
  }

  function scheduleLayoutSync() {
    if (layoutRafId !== null) return;
    layoutRafId = window.requestAnimationFrame(() => {
      layoutRafId = null;
      syncToolbarLayout();
    });
  }

  function isNewChatUrl(urlString = window.location.href) {
    try {
      const url = new URL(urlString);
      return /^\/(?:u\/\d+\/)?prompts\/new_chat\/?$/.test(url.pathname);
    } catch {
      return false;
    }
  }

  function findModelSelectorButton() {
    const preferredSelectors = [
      "ms-model-selector button",
      "[data-test-id*='model' i] button",
      "button.model-selector-card",
      "button[aria-label*='model' i]"
    ];

    for (const selector of preferredSelectors) {
      const candidates = Array.from(document.querySelectorAll(selector))
        .filter((el) => !el.closest(`#${TOOLBAR_ID}`) && isElementDisplayed(el));
      if (candidates.length > 0) return candidates[0];
    }

    const panelButtons = Array.from(
      document.querySelectorAll("ms-right-panel button, ms-run-settings button, [class*='run-settings' i] button")
    ).filter((el) => !el.closest(`#${TOOLBAR_ID}`) && isElementDisplayed(el));

    return panelButtons.find((btn) => /gemini|helium|hydrogen|flash|pro|learnlm|gemma/i.test(btn.textContent || "")) || null;
  }

  function findHeliumOption() {
    const overlayRoots = Array.from(
      document.querySelectorAll(".cdk-overlay-pane, [role='dialog'], [role='listbox'], mat-dialog-container, ms-model-carousel")
    ).filter((el) => !el.closest(`#${TOOLBAR_ID}`) && isElementDisplayed(el));

    const itemSelector = "button, [role='option'], [role='menuitem'], ms-model-card, .model-option, a";
    const strongMatches = [];
    const fallbackMatches = [];

    for (const root of overlayRoots) {
      for (const el of root.querySelectorAll(itemSelector)) {
        if (!isElementDisplayed(el)) continue;
        const text = (el.textContent || "").replace(/\s+/g, " ").trim();
        if (!/helium/i.test(text)) continue;
        const entry = { el, len: text.length };
        if (/gemini\s*(?:\d+(?:\.\d+)?\s*)?helium/i.test(text)) {
          strongMatches.push(entry);
        } else {
          fallbackMatches.push(entry);
        }
      }
    }

    const pool = strongMatches.length > 0 ? strongMatches : fallbackMatches;
    if (pool.length === 0) return null;
    pool.sort((a, b) => a.len - b.len);
    return pool[0].el;
  }

  function waitForCondition(getter, timeoutMs, intervalMs) {
    return new Promise((resolve) => {
      const start = Date.now();
      const check = () => {
        try {
          const result = getter();
          if (result) {
            resolve(result);
            return;
          }
        } catch {}
        if (Date.now() - start >= timeoutMs) {
          resolve(null);
          return;
        }
        setTimeout(check, intervalMs);
      };
      check();
    });
  }

  async function tryAutoSelectHelium(visitId) {
    try {
      const selectorBtn = await waitForCondition(() => {
        if (visitId !== currentNewChatVisitId || !isNewChatUrl()) return "CANCEL";
        return findModelSelectorButton();
      }, 10000, 300);

      if (!selectorBtn || selectorBtn === "CANCEL") return;
      if (visitId !== currentNewChatVisitId || !isNewChatUrl()) return;

      const currentLabel = [
        selectorBtn.textContent || "",
        selectorBtn.getAttribute("aria-label") || "",
        selectorBtn.getAttribute("title") || ""
      ].join(" ");
      if (/helium/i.test(currentLabel)) return;

      selectorBtn.click();

      const heliumOption = await waitForCondition(() => {
        if (visitId !== currentNewChatVisitId || !isNewChatUrl()) return "CANCEL";
        return findHeliumOption();
      }, 2500, 150);

      if (!heliumOption || heliumOption === "CANCEL") {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
        return;
      }

      heliumOption.click();

      await new Promise((resolve) => setTimeout(resolve, 200));
      const stillOpen = document.querySelector(".cdk-overlay-pane ms-model-card, .cdk-overlay-pane [role='listbox'], mat-dialog-container");
      if (stillOpen && isElementDisplayed(stillOpen)) {
        const closeBtn = stillOpen.closest(".cdk-overlay-pane, mat-dialog-container")?.querySelector(
          "button[aria-label*='close' i], button[aria-label*='dismiss' i]"
        );
        if (closeBtn && isElementDisplayed(closeBtn)) {
          closeBtn.click();
        } else {
          document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
        }
      }
    } catch {}
  }

  function handleUrlChange() {
    const currentUrl = window.location.href;
    if (currentUrl === lastObservedUrl) return;
    const prevUrl = lastObservedUrl;
    lastObservedUrl = currentUrl;
    scheduleLayoutSync();

    if (isNewChatUrl(currentUrl) && (!prevUrl || !isNewChatUrl(prevUrl))) {
      currentNewChatVisitId += 1;
      tryAutoSelectHelium(currentNewChatVisitId);
    }
  }

  function setupSidebarDockingAndOverlayGuard() {
    syncToolbarLayout();

    if (typeof ResizeObserver === "function") {
      sidebarResizeObserver = new ResizeObserver(() => scheduleLayoutSync());
      sidebarResizeObserver.observe(document.documentElement);
      if (observedSidebar) {
        try { sidebarResizeObserver.observe(observedSidebar); } catch {}
      }
    }

    window.addEventListener("resize", scheduleLayoutSync, { passive: true });
    window.addEventListener("popstate", handleUrlChange, { passive: true });

    let overlayTimer = null;
    const observer = new MutationObserver((mutations) => {
      const toolbar = document.getElementById(TOOLBAR_ID);
      const hasExternalMutation = mutations.some((mutation) => {
        if (!toolbar) return true;
        return mutation.target !== toolbar && !toolbar.contains(mutation.target);
      });
      if (!hasExternalMutation) return;

      if (window.location.href !== lastObservedUrl) {
        handleUrlChange();
      }
      if (overlayTimer) return;
      overlayTimer = setTimeout(() => {
        overlayTimer = null;
        scheduleLayoutSync();
      }, 60);
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style", "aria-expanded", "hidden"]
    });

    handleUrlChange();
  }

  const MODEL_TURN_SELECTOR = "ms-chat-turn";
  const FALLBACK_MODEL_TURN_SELECTOR = '[data-turn-role="model"], .model-prompt-container';
  const USER_TURN_SELECTOR = '[data-turn-role="user"], [data-message-author-role="user"], [data-role="user"]';
  const EXCLUDED_TEXT_SELECTOR = 'ms-thought-chunk, button, mat-icon, [role="toolbar"], .line-number, .line-numbers';
  const ACTION_LABEL_RE = /edit|copy|content_copy|thumb[_\s-]*(?:up|down)|thumbs?\s+(?:up|down)|good response|bad response/i;

  function formatLaunchError(error) {
    const message = error?.message || "";
    if (/context invalidated/i.test(message)) {
      return "Extension updated. Refresh this tab and try again.";
    }
    return message ? `Unable to open quiz: ${message}` : "Unable to open the quiz. Please try again.";
  }

  function isUserTurn(turn) {
    if (!turn || turn.closest(`#${TOOLBAR_ID}`)) return true;
    if (turn.matches(USER_TURN_SELECTOR) || turn.closest(USER_TURN_SELECTOR)) return true;
    if (turn.querySelector('[data-turn-role="model"], .model-prompt-container')) return false;
    return Boolean(turn.querySelector(`${USER_TURN_SELECTOR}, .user-prompt-container`));
  }

  function getModelTurns() {
    const primary = Array.from(document.querySelectorAll(MODEL_TURN_SELECTOR));
    const candidates = primary.length > 0
      ? primary
      : Array.from(document.querySelectorAll(FALLBACK_MODEL_TURN_SELECTOR));
    return candidates.filter((turn) => !isUserTurn(turn));
  }

  function getCleanElementText(el) {
    if (!el) return "";
    if (!el.querySelector(EXCLUDED_TEXT_SELECTOR) && !el.querySelector(`#${TOOLBAR_ID}`)) {
      return el.textContent || "";
    }
    const clone = el.cloneNode(true);
    clone.querySelectorAll(`${EXCLUDED_TEXT_SELECTOR}, #${TOOLBAR_ID}`).forEach((node) => node.remove());
    return clone.textContent || "";
  }

  // Returns the source that yields the most questions.
  function parseBest(texts) {
    let best = { questions: null, reason: "no question objects found", skipped: 0 };
    for (const text of texts) {
      const result = parseQuizJsonWithDiagnostic(text);
      if (result.questions) {
        if (!best.questions || result.questions.length > best.questions.length) best = result;
      } else if (!best.questions && result.skipped) {
        best = result;
      }
    }
    return best;
  }

  function extractQuizFromTurn(turn) {
    const codeBlocks = Array.from(turn.querySelectorAll("ms-code-block, pre"))
      .filter((el) => !el.closest("ms-thought-chunk"))
      .reverse();
    const fromCode = parseBest(codeBlocks.map(getCleanElementText));
    if (fromCode.questions?.length) return fromCode;
    // innerText skips thoughts only when they are collapsed, so it is the last resort.
    const fromTurn = parseBest([getCleanElementText(turn)]);
    if (fromTurn.questions?.length) return fromTurn;
    const fromInner = parseBest([turn.innerText || ""]);
    return fromInner.questions?.length ? fromInner : (fromTurn.skipped ? fromTurn : fromInner);
  }

  // AI Studio may unload off-screen turns, so bring the turn into view and retry once.
  async function extractAfterRender(turn) {
    const result = extractQuizFromTurn(turn);
    if (result.questions) return result;
    turn.scrollIntoView({ block: "center" });
    await new Promise((resolve) => setTimeout(resolve, 500));
    return extractQuizFromTurn(turn);
  }

  function formatOpenStatus(result) {
    const skipped = result.skipped ? ` (${result.skipped} invalid skipped)` : "";
    return `Opening quiz with ${result.questions.length} questions${skipped}.`;
  }

  function findTurnActionRow(turn) {
    const buttons = Array.from(turn.querySelectorAll('button, [role="button"]'))
      .filter((button) => !button.closest("ms-code-block"));
    const actionButtons = buttons.filter((button) => ACTION_LABEL_RE.test([
      button.getAttribute("aria-label") || "",
      button.getAttribute("title") || "",
      button.textContent || ""
    ].join(" ")));
    if (actionButtons.length === 0) return null;

    const markedRows = Array.from(turn.querySelectorAll('[role="toolbar"], [class*="action" i], [class*="toolbar" i]'))
      .filter((row) => !row.matches('button, [role="button"]') && !row.closest("ms-code-block") && actionButtons.some((button) => row.contains(button)));
    if (markedRows.length > 0) return markedRows[markedRows.length - 1];

    let row = actionButtons[0].parentElement;
    while (row && row !== turn) {
      if (actionButtons.every((button) => row.contains(button))) return row;
      row = row.parentElement;
    }
    return null;
  }

  function injectInlineLaunchButton(turn) {
    if (turn.querySelector('[data-qf-injected="true"]')) return;

    const button = document.createElement("button");
    button.type = "button";
    button.className = "qf-launch-btn qf-launch-inline";
    button.textContent = "Open in QuizForge";
    button.setAttribute("data-qf-injected", "true");
    button.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      button.disabled = true;
      button.textContent = "Opening...";
      try {
        const result = await extractAfterRender(turn);
        if (!result.questions) {
          setToolbarStatus(result.reason, "qf-err");
          return;
        }
        await saveAndOpenQuiz(result.questions);
        setToolbarStatus(formatOpenStatus(result), "qf-ok");
      } catch (error) {
        if (!isContextInvalidated(error)) {
          console.error("Unable to save pending QuizForge quiz:", error);
        }
        setToolbarStatus(formatLaunchError(error), "qf-err");
      } finally {
        button.disabled = false;
        button.textContent = "Open in QuizForge";
      }
    });

    const actionRow = findTurnActionRow(turn);
    if (actionRow) {
      actionRow.appendChild(button);
      return;
    }

    const wrapper = document.createElement("div");
    wrapper.className = "qf-launch-wrap";
    wrapper.setAttribute("data-qf-injected", "true");
    wrapper.appendChild(button);
    turn.appendChild(wrapper);
  }

  // Cheap text test only. Full parsing happens on click, so streaming causes no lag.
  function tryInjectTurnButton(turn) {
    if (!turn || !turn.isConnected || isUserTurn(turn)) return;
    if (turn.querySelector('[data-qf-injected="true"]')) return;
    const text = turn.textContent || "";
    if (/"q"\s*:/.test(text) && (/"o"\s*:/.test(text) || (/"criteria"\s*:/.test(text) && /"rows"\s*:/.test(text)))) injectInlineLaunchButton(turn);
  }

  function scanRecentTurns(limit = 4) {
    const turns = getModelTurns();
    const start = Math.max(0, turns.length - limit);
    for (let index = turns.length - 1; index >= start; index -= 1) {
      tryInjectTurnButton(turns[index]);
    }
  }

  function setupInlineButtonInjection() {
    scanRecentTurns(6);

    let mutationTimer = null;
    const observer = new MutationObserver(() => {
      if (mutationTimer) return;
      mutationTimer = setTimeout(() => {
        mutationTimer = null;
        scanRecentTurns(4);
      }, 350);
    });
    observer.observe(document.body, { childList: true, subtree: true });

    let pendingTurn = null;
    let hoverTimer = null;
    document.body.addEventListener("mouseover", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const turn = target?.closest(`${MODEL_TURN_SELECTOR}, ${FALLBACK_MODEL_TURN_SELECTOR}`);
      if (!turn || isUserTurn(turn) || turn.querySelector('[data-qf-injected="true"]') || pendingTurn === turn) return;

      pendingTurn = turn;
      if (hoverTimer) clearTimeout(hoverTimer);
      hoverTimer = setTimeout(() => {
        const turnToCheck = pendingTurn;
        pendingTurn = null;
        hoverTimer = null;
        tryInjectTurnButton(turnToCheck);
      }, 100);
    }, { passive: true });
  }

  function saveAndOpenQuiz(questions) {
    if (!chrome?.runtime?.id) {
      return Promise.reject(new Error("Extension context invalidated."));
    }
    return storageSet({
      pendingQuiz: {
        questions,
        createdAt: Date.now(),
        source: "aistudio",
        preselectedSubjectId: selectedSubjectId || null
      }
    }).then(() => new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ type: "OPEN_QUIZFORGE" }, (response) => {
        const error = chrome.runtime.lastError;
        if (error) reject(new Error(error.message));
        else if (response && response.ok === false) reject(new Error(response.error || "Unable to open QuizForge tab."));
        else resolve(response);
      });
    }));
  }

  // Initialize
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes[SUBJECTS_STORAGE_KEY]) {
      loadSavedSubjects();
    } else if (changes[SELECTED_SUBJECT_STORAGE_KEY]) {
      syncToolbarSubjects(savedSubjects, changes[SELECTED_SUBJECT_STORAGE_KEY].newValue || "", false);
    }
  });
  injectToolbar();
  setupSidebarDockingAndOverlayGuard();
  loadSavedSubjects();
  setupInlineButtonInjection();
})();
