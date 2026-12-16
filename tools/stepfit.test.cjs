const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const R=require("../stepfit/core.js");
const book=require("../stepfit/book.json");
const index=require("../audio/index.json");
const {pronunciationId,spokenForm}=require("../pronunciation.js");

test("120 lessons, 33 prompts each, original distractors and matching Heart clips",async()=>{
  assert.equal(Object.keys(book).length,120);
  for(let n=1;n<=120;n++){
    assert.equal(book[n].length,33);
    for(const i of R.all){
      const t=book[n][i];
      assert.ok(t.word&&t.meaning);
      assert.equal(R.grade(t,1,t.meaning),"base");
      for(const ids of [t.en,t.ko]){
        assert.equal(ids.length,5);
        assert.equal(new Set(ids).size,5);
        assert.ok(ids.includes(i)&&ids.every(j=>book[n][j]));
      }
      const id=await pronunciationId(spokenForm(t.word));
      assert.ok(index[id]&&fs.statSync(__dirname+"/../audio/"+id.slice(0,2)+"/"+id+".mp3").size>0,t.word);
    }
  }
});
test("Korean meanings, approved variants, typos and unanswered items",()=>{
  const term=book[1][0];
  for(const text of ["인정하다","시인하다","허가 하다.","인정하다, 시인하다"])assert.equal(R.grade(term,1,text),"base");
  assert.equal(R.grade(term,1,"인졍하다"),"wrong");
  assert.equal(R.grade(term,1,"인졍하다",["인졍하다"]),"extra");
  assert.equal(R.grade(term,1," "),"empty");
  assert.equal(R.grade(book[1][1],1,"돌보다"),"base");
  assert.equal(R.grade({meaning:"① 보존하다, 보호하다 ② 아껴 쓰다"},1,"아껴쓰다"),"base");
  assert.equal(R.grade({meaning:"해부(학)"},1,"해부"),"base");
});
for(const step of [1,2,3])test("STEP "+step+" retries until a perfect full round",()=>{
  const log={rounds:[]},review={};
  const submit=(miss=[])=>{
    const {ids,kind}=R.status(log,review);
    const r=log.draft=R.begin(step,ids,kind!=="retry",10,book[1]);
    assert.equal(r.limit,kind==="retry"?0:10);
    for(const i of ids){
      const correct=step===1?book[1][i].meaning:i;
      const incorrect=step===1?"오타":r.choices[i].find(j=>j!==i);
      r.answers[i]=miss.includes(i)?incorrect:correct;
    }
    R.submit(log,1,step,book[1],{},1000);
    return r;
  };
  const r=submit([0,2,3]);r.claims[2]=true;
  assert.equal(R.score(r,review),31);
  assert.deepEqual(R.status(log,review).ids.sort(),[0,3]);
  submit([0]);assert.deepEqual(R.status(log,review).ids,[0]);
  review[r.id+":2"]="reject";
  assert.deepEqual(R.status(log,review).ids.sort(),[0,2]);
  submit();assert.equal(R.status(log,review).kind,"final");
  const final=submit([3]);assert.equal(final.ids.length,33);
  final.claims[3]=true;assert.equal(R.status(log,review).kind,"done");
  review[final.id+":3"]="reject";
  assert.deepEqual(R.status(log,review).ids,[3]);
  submit();assert.equal(R.status(log,review).kind,"final");
  submit();assert.equal(R.status(log,review).kind,"done");
});
