const assert = require("assert");
const fs = require("fs");
const path = require("path");
const StructureCore = require("../structure/core.js");

const dataPath = path.join(__dirname, "../structure/data/passages.json");
const raw = fs.readFileSync(dataPath, "utf8");
const data = JSON.parse(raw);

assert.strictEqual(data.version, 2, "dataset version should be 2");
assert.strictEqual(data.regular.label, "정규");
assert.strictEqual(data.regular.books.length, 3, "regular should have 3 books");
assert.deepStrictEqual(
  data.regular.books.map(b => b.title),
  ["Syntax Start Up", "Syntax Build Up", "Syntax Essential"]
);

assert.strictEqual(data.naesin.label, "내신");
assert.deepStrictEqual(
  data.naesin.categories.map(c => c.title),
  ["교과서", "부교재", "모의고사", "외부지문", "기타"]
);

// Check zero middle dots across structure/
for (const rel of ["index.html", "style.css", "core.js", "app.js", "data/passages.json"]) {
  const txt = fs.readFileSync(path.join(__dirname, "../structure", rel), "utf8");
  assert.ok(!txt.includes("·"), `Middle dot found in structure/${rel}`);
}

let totalSentences = 0;
let totalQuestions = 0;

for (const book of data.regular.books) {
  assert.ok(book.sentences.length > 0, `${book.title} must have sentences`);
  for (const s of book.sentences) {
    totalSentences++;
    const qs = StructureCore.buildQuestions(s);
    assert.ok(qs.length >= 2, `${s.id} must produce at least 2 questions, got ${qs.length}`);
    for (const q of qs) {
      totalQuestions++;
      assert.ok(q.prompt && q.prompt.length > 0, `${q.id} missing prompt`);
      assert.ok(!q.prompt.includes("·"), `${q.id} has middle dot`);
      if (q.kind === "select-span") {
        assert.ok(q.span.start >= 0 && q.span.end < s.tokens.length, `${q.id} span out of bounds`);
        const ok = StructureCore.gradeGuidedAnswer(q, { start: q.span.start, end: q.span.end });
        assert.strictEqual(ok.ok, true, `${q.id} exact span must grade true`);
      } else if (q.kind === "pick-choice" || q.kind === "verbal-pattern") {
        assert.ok(q.options.includes(q.answer), `${q.id} answer ${q.answer} not in options ${q.options}`);
        const ok = StructureCore.gradeGuidedAnswer(q, q.answer);
        assert.strictEqual(ok.ok, true, `${q.id} correct choice must grade true`);
      } else if (q.kind === "pick-target") {
        const sub = q.modifies.wholeSentence ? "SENTENCE" : q.modifies.start;
        const ok = StructureCore.gradeGuidedAnswer(q, sub);
        assert.strictEqual(ok.ok, true, `${q.id} correct target must grade true`);
      }
    }
  }
}

console.log(`PASS: ${data.regular.books.length} books, ${totalSentences} sentences, ${totalQuestions} guided questions validated.`);
