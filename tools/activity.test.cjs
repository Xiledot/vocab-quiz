const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const StepRules=require("../stepfit/core.js");
const book=require("../stepfit/book.json");
const script=name=>fs.readFileSync(require.resolve("../wordfit/"+name+".js"),"utf8");
const context=vm.createContext({
  StepRules,WordRecords:require("../wordfit/records.js"),getRecordTimestamp:r=>Date.parse(r.date),
  StepFit:{typed:(b,r,i)=>r.answers[i]},formatMasteryDuration:t=>t/1000+"초"
});
const review=vm.runInContext(script("review")+"\nWordReview",context);
const A=vm.runInContext(script("activity")+"\nActivity",context);
const base={id:"record",student_code:"1234",date:"2026-01-02T11:30:00",set_name:"[타이핑] Test",total:10,correct:9,wrong_words:[]};
const claim={word:"admit",attempt:"인졍하다",meaning:"인정하다",credited:true};

test("report reads all pages, fails closed on a missing page",async()=>{
  const rows=Array.from({length:702},(_,id)=>({id}));
  context.CONFIG={DEMO_MODE:false};
  context.sbGet=async(_,query)=>{
    const start=Number(new URLSearchParams(query).get("offset"));
    return rows.slice(start,start+200);
  };
  const result=await review.pages("select=*");
  assert.equal(result.length,702);
  assert.equal(result.at(-1).id,701);
  context.sbGet=async(_,query)=>query.includes("offset=0")?rows.slice(0,200):null;
  await assert.rejects(review.pages("select=*"));
});
test("WORD FIT historical details and original score survive a reviewed claim",()=>{
  const old=A.word({...base,set_name:"[정규 학습 · BASIC] 교재 2강 · 9분 54초 · 정규 학습 6/10 · 중간 점검 1회차 8/10 · 최종 점검 9/10 · BASIC"});
  assert.equal(old.first,6);
  assert.equal(old.last,9);
  assert.equal(old.steps[1].value,8);
  assert.equal(old.elapsed,594000);
  assert.equal(old.missing,true);
  const metrics={elapsed:123000};
  const wrong_words=review.pack({metrics,claims:[claim],wrongWords:[]});
  const item=A.word({...base,correct:10,wrong_words});
  assert.equal(item.first,9);
  assert.equal(item.last,10);
  assert.equal(item.wrong.length,0);
  const rejected={...claim,credited:false,decision:"reject"};
  const after=A.word({...base,wrong_words:review.pack({metrics,wrongWords:[rejected],claims:[rejected]})});
  assert.equal(after.first,9);
  assert.equal(after.last,9);
  assert.equal(after.elapsed,123000);
  assert.equal(A.frequent([after,item])[0].count,1);
});
test("practice claims do not count as whole tests or affect the average",()=>{
  const practice=A.word({...base,id:"-wf1-practice-a",correct:1,total:1,wrong_words:[{wf:[claim]}]});
  const s=A.stats([practice,A.word(base)]);
  assert.equal(s.pending,1);
  assert.equal(s.count,1);
  assert.equal(s.questions,10);
  assert.equal(s.first,"90%");
  assert.equal(s.elapsed,null);
  assert.equal(s.last,"—");
});
test("STEP rounds respect date filters and chronology, never use a retry for a full score",()=>{
  const l={student:"1234",lesson:1,step:1,rounds:[]};
  for(let j=0;j<3;j++){
    const r=l.draft=StepRules.begin(1,j===1?[2]:StepRules.all,j!==1,0,book[1]);
    for(const i of r.ids)r.answers[i]=j===0&&i<3?"unknown":book[1][i].meaning;
    StepRules.submit(l,1,1,book[1],{},60000);
    r.ended=new Date(2026,0,j+1,11).getTime();
    if(!j){r.claims[0]=true;r.claims[1]=true;}
  }
  const events=A.workbook({book,logs:{l},review:{[l.rounds[0].id+":0"]:"accept"}}).reverse();
  assert.equal(A.group(events).length,1);
  const [combined]=A.group(events);
  assert.equal(combined.first,30);
  assert.equal(combined.last,33);
  assert.equal(combined.steps[1].total,1);
  assert.equal(combined.elapsed,180000);
  assert.equal(A.stats(events).pending,1);
  assert.equal(A.stats(events).days,3);
  assert.equal(A.stats(events).first,"91%");
  assert.equal(A.stats(events).questions,67);
  assert.equal(A.frequent(events).length,1);
  const before=A.filter(events,{program:"STEP FIT",to:"2026-01-02"});
  assert.equal(A.group(before)[0].last,32);
  const retry=A.filter(events,{type:"오답 재시험"});
  assert.equal(retry.length,1);
  assert.equal(A.stats(retry).first,"—");
  const onlyTest=A.filter(events,{type:"테스트"});
  assert.equal(A.group(onlyTest)[0].elapsed,120000);
});
test("Monday week start, date boundaries and parent report isolate the selected pupil",()=>{
  assert.equal(A.range("week",new Date(2026,0,4))[0],"2025-12-29");
  assert.equal(A.range("yesterday",new Date(2026,0,1))[1],"2025-12-31");
  const f={code:"1234",from:"2026-01-02",to:"2026-01-02"};
  const events=A.filter([A.word(base),A.word({...base,student_code:"4321",correct:0}),A.word({...base,date:"2026-01-03T00:00:00"})],f);
  assert.equal(events.length,1);
  const text=A.report("예시",f,events);
  assert.match(text,/최초 평균 정답률 90%/);
  assert.doesNotMatch(text,/1234|최종 평균|총 학습 시간/);
});
