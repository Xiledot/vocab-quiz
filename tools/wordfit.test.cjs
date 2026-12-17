const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(require.resolve("../wordfit/review.js"),"utf8");
const word = {word:"admit", meaning:"인정하다, 시인하다", lecture:"1"};
function review(rows=[]){
  return vm.runInNewContext(source+"\nWordReview", {
    escapeHtml: String,
    sbGet: async()=>rows, CONFIG:{DEMO_MODE:true},
    normalizeCrazyMeaning: s=>s.trim().replaceAll(" ",""),
    getCrazyAcceptedMeanings: w=>w.meaning.split(", ")
  });
}

test("old mistakes stay separate from credited answers",()=>{
  const r=review();
  const old=r.unpack({wrong_words:[word]});
  assert.equal(old.wrongWords.length,1);
  assert.equal(old.claims.length,0);
  const claim={...r.item(word,1,"인졍하다","typing"), credited:true};
  const stored=r.pack({...old,claims:[claim]});
  const next=r.unpack({wrong_words:stored});
  assert.equal(next.wrongWords.length,1);
  assert.equal(next.claims[0].attempt,"인졍하다");
  assert.equal(r.hidden("-wf1-practice-x"),true);
  assert.equal(r.hidden("-sf1-review"),true);
  assert.equal(r.hidden("1234"),false);
});

test("grading cards distinguish repeated words, claims and blanks by position",()=>{
  const r=review();
  const wrongWords=[r.item(word,0,"오답","typing"),r.item(word,2,"","typing")];
  const claims=[{...r.item(word,3,"인졍하다","typing"),credited:true}];
  const html=r.gradeCards([word,word,word,word],{wrongWords,claims});
  assert.equal(html.match(/sf-incorrect/g).length,2);
  assert.equal(html.match(/sf-correct/g).length,2);
  assert.equal(html.match(/data-wf-claim/g).length,2);
  assert.doesNotMatch(html,/data-wf-claim="2"/);
  assert.match(html,/참작 취소/);
});

test("only teacher-approved typing variants count for the matching word and meaning",async()=>{
  const r=review([{id:"-wf1-extra-test",wrong_words:[{...word,attempt:"인정해주다"}]}]);
  assert.equal(r.isRight(word,"인정해주다"),false);
  await r.loadExtras();
  assert.equal(r.isRight(word,"시인하다"),true);
  assert.equal(r.isRight(word,"인정해 주다"),true);
  assert.equal(r.isRight({...word,meaning:"입장을 허락하다"},"인정해주다"),false);
  assert.equal(r.isRight(word,"인졍하다"),false);
  assert.equal(r.isRight(word,""),false);
});

const {describe}=require("../wordfit/records.js");

test("legacy study titles keep the book and split scores out of recent activity",()=>{
  const setName="[정규 학습 · BASIC] 어휘 특강(중3) 2강 · 9분 54초 · 정규 학습 24/40 · 중간 점검 1회차 35/40 · 최종 점검 40/40 · BASIC";
  const record=Object.freeze({setName});
  assert.deepEqual(describe(record),{
    title:"어휘 특강(중3) 2강",mode:"학습",format:"4지선다",duration:"9분 54초",
    detail:"9분 54초 · 학습 24/40 · 중간 점검 1회차 35/40 · 최종 점검 40/40"
  });
  assert.equal(record.setName,setName);
});

test("old and new formats preserve bracketed book names and lesson numbers",()=>{
  const title="[내신] 기출 · 어휘 Unit 16-1~Unit 19-4";
  for(const [prefix,format] of [["BASIC","4지선다"],["INTER · PAPER · 자가 채점","직접 쓰기"],["O/X · 자가 채점","O/X"],["타이핑","타이핑"],["4지선다","4지선다"]]){
    assert.deepEqual(describe({setName:`[${prefix}] ${title}`}),{title,format,mode:"테스트",detail:"",duration:""});
  }
  assert.equal(describe({setName:title}).title,title);
  for(const type of ["정규 학습 · INTER · TYPING","학습 · 타이핑"]){
    const r=describe({setName:`[${type}] ${title} · 28초 · 학습 2/3 · 최종 점검 3/3 · 타이핑`});
    assert.equal(r.title,title);
    assert.equal(r.format,"타이핑");
    assert.equal(r.duration,"28초");
    assert.equal(r.mode,"학습");
  }
});
