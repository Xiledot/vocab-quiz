const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const StructureCore = require("../structure/core.js");
const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");

test("structure requires verified 0202 test identity and locks all other accounts", async () => {
  const source = read("fit/structure.js");
  const panel = { open: false, close() { this.open = false; }, querySelector() {}, addEventListener() {} };
  const student = { code: "0202", isAdmin: false };
  const STATE = { user: student };
  const CONFIG = { DEMO_MODE: false };
  const hash = source.match(/!=="([a-f0-9]{20})"/)[1];
  let lockedCalls = 0;
  const app = vm.runInNewContext(source + "\nFitStructure", {
    STATE, CONFIG,
    document: { getElementById: () => panel },
    window: { addEventListener() {} },
    location: { hash: "", pathname: "/", search: "" },
    history: { replaceState() {}, pushState() {}, back() {} },
    FitNav: { locked() { lockedCalls++; } },
    pronunciationId: async text => text === "school/student/0202" ? hash : "different"
  });

  for (const [user, verified, demo] of [
    [student, false, false],
    [student, true, true],
    [{ code: "0202", isAdmin: true }, true, false],
    [{ code: "990202", isAdmin: false }, true, false],
    [{ code: "1111", isAdmin: false }, true, false]
  ]) {
    STATE.user = user;
    CONFIG.DEMO_MODE = demo;
    await app.prepare(user, user.code.slice(-4), verified);
    assert.equal(app.allowed(), false);
  }

  STATE.user = student;
  CONFIG.DEMO_MODE = false;
  await app.open();
  assert.equal(lockedCalls, 1);

  await app.prepare(student, student.code, true);
  assert.equal(app.allowed(), true);

  STATE.user = { ...student };
  assert.equal(app.allowed(), false);

  STATE.user = student;
  app.reset();
  assert.equal(app.allowed(), false);
});

test("structure spans support nested modifier layers, exact grading, and passage integrity", () => {
  let spans = [];
  spans = StructureCore.addSpan(spans, "S", 0, 5);
  spans = StructureCore.addSpan(spans, "ADJ", 2, 5);
  spans = StructureCore.addSpan(spans, "ADV", 6, 8);
  assert.equal(spans.length, 3);
  // Tapping exact duplicate toggles it off
  spans = StructureCore.addSpan(spans, "ADV", 8, 6);
  assert.equal(spans.length, 2);

  const sents = StructureCore.splitSentences("Mr. Kim gave us homework. We finished it! Really?");
  assert.equal(sents.length, 3);

  const data = JSON.parse(read("structure/data/passages.json"));
  assert.deepEqual(data.tracks.map(t => t.id), ["middle", "high"]);
  let totalSentences = 0;
  for (const track of data.tracks) {
    assert.equal(track.passages.length, 4);
    for (const p of track.passages) {
      for (const s of p.sentences) {
        totalSentences++;
        const perfect = StructureCore.gradeSpans(s.stage1, s.stage1);
        assert.equal(perfect.exact, true);
        assert.equal(perfect.accuracy, 100);
        for (const v of s.stage2) {
          const vPerfect = StructureCore.gradeSpans(v.spans, v.spans);
          assert.equal(vPerfect.exact, true);
        }
      }
    }
  }
  assert.equal(totalSentences, 32);
});
