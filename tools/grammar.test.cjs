const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const GrammarCore = require("../grammar/core.js");
const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");

test("grammar requires verified 0202 test identity and locks all other accounts", async () => {
  const source = read("fit/grammar.js");
  const panel = { open: false, close() { this.open = false; }, querySelector() {}, addEventListener() {} };
  const student = { code: "0202", isAdmin: false };
  const STATE = { user: student };
  const CONFIG = { DEMO_MODE: false };
  const hash = source.match(/!=="([a-f0-9]{20})"/)[1];
  let lockedCalls = 0;
  const app = vm.runInNewContext(source + "\nFitGrammar", {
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
    [{ code: "1111", isAdmin: false }, true, false],
    [{ code: "2020", isAdmin: false }, true, false]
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

test("pattern5 dataset has 3 tracks x 5 steps x 10 valid items and grades cleanly", () => {
  const unit = JSON.parse(read("grammar/data/pattern5.json"));
  assert.equal(unit.tracks.length, 3);
  assert.deepEqual(unit.tracks.map(t => t.id), ["middle", "high-school", "high-csat"]);

  const seen = new Set();
  for (const track of unit.tracks) {
    assert.ok(track.concept.cards.length >= 4);
    assert.equal(track.steps.length, 5);
    for (const [idx, step] of track.steps.entries()) {
      assert.equal(step.step, idx + 1);
      assert.equal(step.items.length, 10, `${track.id} step ${step.step}`);
      for (const item of step.items) {
        assert.ok(!seen.has(item.id), `duplicate ${item.id}`);
        seen.add(item.id);
        if (item.type === "roles") {
          const o = item.chunks.findIndex(c => c.role === "O");
          const oc = item.chunks.findIndex(c => c.role === "OC");
          assert.equal(GrammarCore.gradeItem(item, { o, oc }).ok, true);
          assert.equal(GrammarCore.gradeItem(item, { o: oc, oc: o }).ok, false);
        } else if (item.type === "choice" || item.type === "voice") {
          assert.ok(item.options.includes(item.answer));
          assert.equal(GrammarCore.gradeItem(item, item.answer).ok, true);
          assert.equal(GrammarCore.gradeItem(item, "__wrong__").ok, false);
        } else if (item.type === "error") {
          assert.equal(GrammarCore.gradeItem(item, item.wrongMark).ok, true);
          assert.equal(GrammarCore.gradeItem(item, item.wrongMark === 1 ? 2 : 1).ok, false);
        } else if (item.type === "transform" || item.type === "write") {
          for (const ans of item.answers) {
            assert.equal(GrammarCore.gradeItem(item, "  " + ans.toUpperCase() + ". ").ok, true);
          }
          assert.equal(GrammarCore.gradeItem(item, "totally wrong").ok, false);
        } else if (item.type === "order") {
          const shuffled = GrammarCore.shuffleTokens(item.tokens, item.id);
          assert.equal(shuffled.length, item.tokens.length);
          assert.ok(!shuffled.every((t, i) => t.origIdx === i));
          assert.equal(GrammarCore.gradeItem(item, item.tokens).ok, true);
          assert.equal(GrammarCore.gradeItem(item, item.tokens.slice().reverse()).ok, false);
        }
      }
    }
  }
  assert.equal(seen.size, 150);
});
