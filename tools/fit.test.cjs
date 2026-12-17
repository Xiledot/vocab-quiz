const test=require("node:test"),assert=require("node:assert/strict");
const C=require("../fit/core.js");
const ws={lectures:Array.from({length:120},(_,i)=>String(i+1))};
ws.words=ws.lectures.flatMap(lecture=>Array.from({length:30},(_,i)=>({lecture,word:lecture+"-"+i})));
test("empty, disjoint and multi-lesson selection",()=>{
  assert.equal(C.scope(ws,[]).length,0);
  const set=C.range("3,5~6",ws.lectures);
  assert.deepEqual(set,["3","5","6"]);
  assert.equal(C.scope(ws,set).length,90);
  assert.equal(C.range("5~2",ws.lectures),null);
});
test("sampling spans the whole pool and variants preserve the exact set",()=>{
  const a=C.sample(ws.words,32,true,()=>0.53);
  assert.equal(new Set(a).size,32);
  assert.ok(a.some(w=>+w.lecture>2));
  const b=C.variant(a);
  assert.notDeepEqual(a,b);
  assert.deepEqual(new Set(a),new Set(b));
  assert.equal(C.sample(a,33,true).length,0);
  assert.equal(C.sample(a,"all",false).length,32);
});
test("a repeated spelling never replaces a different example",()=>{
  const words=[{word:"bank",lecture:"1",example:"a bank"},{word:"bank",lecture:"2",example:"river bank"}];
  const d={0:{base:C.signature(words[0]),example:"The bank.",cloze:"The ____."}};
  const next=C.merge(words,d);
  assert.equal(next[1].example,"river bank");
  assert.equal(next[0].example,"The bank.");
  assert.throws(()=>C.merge(words.slice().reverse(),d));
  assert.throws(()=>C.merge(next,d));
});
test("skip questions with missing blanks, answer leaks and inflections needing review",()=>{
  assert.ok(C.valid({word:"run",example:"We run."}));
  assert.ok(!C.valid({word:"run",example:"He runs."}));
  assert.ok(!C.valid({word:"run",example:"We run.",cloze:"____ run."}));
  assert.ok(C.valid({word:"run",example:"He runs.",cloze:"He ____."}));
});
test("book edits retain each example only once within its own lesson",()=>{
  const rows=["a","b","c"].map((example,i)=>({word:"bank",meaning:example,example,lecture:i<2?"1":"2"}));
  const next=C.retainExamples(rows,"1",["changed","a","c"].map(meaning=>({word:"bank",meaning})));
  assert.deepEqual(next.map(w=>w.example),["b","a",undefined]);
});
