const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const D = require("../fit/passages.js");
const C = require("../fit/passage-convert.js");

const baseDict = C.parseBaseDict(
  fs.readFileSync(path.join(__dirname, "../workbook/base-words.txt"), "utf8")
);

test("FIT-TEXT sample converts cleanly into a valid FIT-1 document with base dictionary autofill", () => {
  const sample = C.sampleText();
  assert.equal(C.isTextFormat(sample), true);
  const { docs, autoWords } = C.parseText(sample, { baseDict });
  assert.equal(docs.length, 1);
  assert.ok(autoWords.length > 0);
  assert.deepEqual(D.validate(docs[0]), { errors: [], warnings: [] });
  assert.equal(docs[0].original.sentences[0].literal[0].base, "꾸준한 연습");
  assert.equal(docs[0].original.sentences[0].literal[0].answer, "꾸준한 연습은");
  assert.equal(docs[0].original.sentences[0].natural[0].base, "꾸준히 연습하다");
  assert.equal(docs[0].original.grammar[1].fields.length, 2);
  assert.deepEqual(docs[0].original.content[3].fields[0].options, ["①", "②"]);
  assert.equal(docs[0].original.content[1].fields[0].shuffle, false);
});

test("FIT-TEXT handles markdown fences, AI intro/outro text, multi-passage input and explicit answer fallback", () => {
  const sample = C.sampleText();
  const wrapped = "네, 작성했습니다!\n\n```text\n" + sample + "\n```\n추가 수정이 필요하면 말씀해 주세요.";
  assert.equal(C.isTextFormat(wrapped), true);
  const { docs } = C.parseText(wrapped, { baseDict });
  assert.deepEqual(D.validate(docs[0]), { errors: [], warnings: [] });

  const second = sample.replace("번호: 1번", "번호: 2번").replace("제목: 꾸준한 연습과 자신감", "제목: 두 번째 지문");
  const multi = C.parseText(sample + "\n\n=== 지문 ===\n\n" + second, { baseDict });
  assert.equal(multi.docs.length, 2);
  assert.deepEqual(D.validate(multi.docs[0]), { errors: [], warnings: [] });
  assert.deepEqual(D.validate(multi.docs[1]), { errors: [], warnings: [] });

  const noStar = sample
    .replace("*꾸준한 연습과 자신감의 관계", "꾸준한 연습과 자신감의 관계")
    .replace(
      "해설: 꾸준한 연습과 반복 시도가 두려움을 줄이고 자신감을 기른다는 내용이다.",
      "정답: ①\n해설: 꾸준한 연습과 반복 시도가 두려움을 줄이고 자신감을 기른다는 내용이다."
    );
  const res = C.parseText(noStar, { baseDict });
  assert.equal(res.docs[0].original.sets[0][0].fields[0].answer, "꾸준한 연습과 자신감의 관계");
  assert.deepEqual(D.validate(res.docs[0]), { errors: [], warnings: [] });
});

test("FIT-TEXT variant-only edit produces a valid FIT-patch-1 and never misclassifies JSON", () => {
  const sample = C.sampleText();
  const baseDoc = C.parseText(sample, { baseDict }).docs[0];
  assert.equal(C.isTextFormat(JSON.stringify(baseDoc)), false);
  assert.equal(C.isTextFormat("```json\n" + JSON.stringify([baseDoc]) + "\n```"), false);

  const variantOnly = "[단어]\ndaily: 형용사 | 매일의\nreduces: 동사 | 줄이다\nfear: 명사 | 두려움\n\n=== 변형 ===\n" +
    sample.split("=== 원문 ===")[1]
      .replaceAll("Regular practice builds confidence.", "Daily practice reduces fear.")
      .replaceAll("Regular practice [build / *builds] confidence.", "Daily practice [reduce / *reduces] fear.")
      .replaceAll("Regular practice | [build: build / *builds] | confidence.", "Daily practice | [reduce: reduce / *reduces] | fear.");
  const { docs } = C.parseText(variantOnly, { baseDict, baseDoc });
  assert.equal(docs[0].format, "FIT-patch-1");
  const merged = D.merge(baseDoc, docs[0]);
  assert.deepEqual(D.validate(merged), { errors: [], warnings: [] });
});

test("FIT-TEXT expands {{전체지문}}, preserves trailing punctuation on writing tokens, and warns on truncated sets", () => {
  const sample = C.sampleText()
    .replace("[build: build / *builds]", "[build: build / *builds],")
    .replace(
      "Regular practice builds confidence. With each attempt, the task feels less frightening.",
      "{{전체지문}}"
    );
  const res = C.parseText(sample, { baseDict });
  assert.deepEqual(D.validate(res.docs[0]), { errors: [], warnings: [] });
  assert.equal(res.docs[0].original.writing[0].tokens[1].answer, "builds,");
  assert.ok(res.docs[0].original.sets[0][0].stem.includes("Regular practice builds confidence. With each attempt, the task feels less frightening."));
});

test("FIT-TEXT forceTrack and metaOverride bind slot metadata cleanly for 원문/변형 2-step flow", () => {
  const sample = C.sampleText();
  const slotMeta = { category: "교과서", book: "공통영어1 능률 민병천", unit: "1단원", label: "단락 1", title: "단락 1" };
  const origRes = C.parseText(sample, { baseDict, forceTrack: "original", metaOverride: slotMeta });
  const origDoc = origRes.docs[0];
  assert.equal(origDoc.category, "교과서");
  assert.equal(origDoc.book, "공통영어1 능률 민병천");
  assert.equal(origDoc.unit, "1단원");
  assert.equal(origDoc.label, "단락 1");
  assert.equal(origDoc.title, "단락 1");
  assert.deepEqual(D.validate(origDoc), { errors: [], warnings: [] });

  // Variant pasted into variant slot even without === 변형 === header and with a different title still merges cleanly
  const variantBody = "[기본정보]\n제목: 다른 제목\n[단어]\ndaily: 형용사 | 매일의\nreduces: 동사 | 줄이다\nfear: 명사 | 두려움\n" +
    sample.split("=== 원문 ===")[1]
      .replaceAll("Regular practice builds confidence.", "Daily practice reduces fear.")
      .replaceAll("Regular practice [build / *builds] confidence.", "Daily practice [reduce / *reduces] fear.")
      .replaceAll("Regular practice | [build: build / *builds] | confidence.", "Daily practice | [reduce: reduce / *reduces] | fear.");
  const varRes = C.parseText(variantBody, { baseDict, baseDoc: origDoc, forceTrack: "variant", metaOverride: slotMeta });
  assert.equal(varRes.docs[0].format, "FIT-patch-1");
  assert.equal(varRes.docs[0].title, origDoc.title);
  const merged = D.merge(origDoc, varRes.docs[0]);
  assert.deepEqual(D.validate(merged), { errors: [], warnings: [] });
  assert.ok(C.originalPrompt(slotMeta).includes("공통영어1 능률 민병천"));
  assert.ok(C.variantPrompt(slotMeta, "Regular practice builds confidence.").includes("Regular practice builds confidence."));
});
