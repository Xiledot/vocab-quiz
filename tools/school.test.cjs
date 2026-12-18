const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const pack = require("./pack-school.cjs");

const code = "1234";
const html = "<body>워크북</body>";
const bytes = pack(html,code);
const source = fs.readFileSync(require.resolve("../fit/school.js"),"utf8");

function fixture(data = bytes) {
  const panel = {
    querySelector: key => key === "button" ? {} : panel.frame,
    append(frame) { this.frame = frame; },
    showModal() { this.open = true; },
    close() { this.open = false; },
    addEventListener() {}
  };
  const state = {user:{code,isAdmin:false}};
  const location = {hash:"#workbook",pathname:"/",search:""};
  const context = {
    crypto: require("node:crypto").webcrypto, TextEncoder, TextDecoder, AbortSignal,
    STATE:state, CONFIG:{DEMO_MODE:false}, location,
    window:{addEventListener(){}},
    document:{
      getElementById:()=>panel,
      createElement:()=>({setAttribute(k,v){this[k]=v;},remove(){delete panel.frame;}})
    },
    history:{replaceState(){location.hash="";},pushState(){}},
    fetch:async()=>({ok:true,arrayBuffer:async()=>Uint8Array.from(data).buffer}),
    FitNav:{locked(){}}
  };
  const app = vm.runInNewContext(source+"\nFitSchool",context);
  return {app,panel,state,context};
}

test("school preview opens for this verified session and clears on logout",async()=>{
  const {app,state,panel}=fixture();
  assert.equal(await app.prepare(state.user,code,true),true);
  app.open();
  assert.equal(panel.frame.sandbox,"allow-scripts");
  assert.equal(panel.frame.srcdoc,html);
  const owner=state.user;
  state.user={...owner};
  assert.equal(app.allowed(),false);
  state.user=owner;
  app.reset();
  app.open();
  assert.equal(panel.frame,undefined);
  assert.equal(app.allowed(),false);
});

test("school preview requires a live student login and the complete matching code",async()=>{
  for(const [user,verified,demo] of [
    [{code},false,false], [{code},true,true], [{code,isAdmin:true},true,false],
    [{code:"2024"+code},true,false], [{code:"2345"},true,false]
  ]){
    const {app,state,context,panel}=fixture();
    state.user=user;
    context.CONFIG.DEMO_MODE=demo;
    await app.prepare(user,user.code.slice(-4),verified);
    app.open();
    assert.equal(panel.frame,undefined);
    assert.equal(app.allowed(),false);
  }
});

test("modified workbook is rejected",async()=>{
  const bad=Buffer.from(bytes);
  bad[30]^=1;
  const {app,state}=fixture(bad);
  await app.prepare(state.user,code,true);
  assert.equal(app.allowed(),false);
});

const flow = require("./school-flow.js");
const bank = Object.fromEntries([1,2,2,3,4,5,5,6].map((step,i)=>["q"+i,{step,key:["a","b"]}]));
const right=["a","b"];
const begin=()=>flow.begin({rounds:[]},"original",1,bank,0);

test("one current question, no jump, no revision and no cross-track preview",()=>{
  let db=begin();
  assert.equal(flow.submit(db,bank,"q1",right,30),undefined);
  db=flow.submit(db,bank,"q0",["b","a"],1000);
  assert.equal(flow.submit(db,bank,"q0",right,1050),undefined);
  assert.equal(flow.begin(db,"variant",1,bank,1200),undefined);
  assert.equal(flow.begin(db,"original",5,bank,1300),undefined);
  const resumed=JSON.parse(JSON.stringify(db));
  assert.equal(flow.history(resumed,"original",1).length,0);
  assert.equal(flow.active(resumed).results[0].ok,false);
  assert.deepEqual(flow.times(flow.active(resumed),bank,5000),{1:1000,2:4000});
});

test("only complete rounds enter review and a retry leaves the first result intact",()=>{
  let db=begin();
  for(let i=0;i<5;i++)db=flow.submit(db,bank,"q"+i,i===2?[]:right,(i+1)*1000);
  const first=flow.history(db,"original",1)[0];
  assert.equal(flow.active(db),undefined);
  assert.deepEqual(flow.times(first,bank,99999),{1:1000,2:2000,3:1000,4:1000});
  const retry=flow.begin(db,"original",1,bank,7000,first);
  assert.deepEqual(flow.active(retry).ids,["q2"]);
  const result=flow.submit(retry,bank,"q2",right,9000);
  assert.equal(result.rounds[1].number,2);
  assert.equal(result.rounds[0].results[2].ok,false);
  assert.equal(result.rounds[1].results[0].ok,true);
  assert.equal(flow.begin(result,"variant",5,bank,10000),undefined);
  assert.equal(flow.begin(result,"original",6,bank,10000),undefined);
  const set=flow.begin(result,"original",5,bank,10000);
  const partial=flow.submit(set,bank,"q5",[],12000);
  assert.equal(flow.begin(partial,"original",6,bank,13000),undefined);
  const complete=flow.submit(partial,bank,"q6",right,14000);
  assert.equal(flow.begin(complete,"variant",6,bank,15000),undefined);
  assert.deepEqual(flow.active(flow.begin(complete,"original",6,bank,15000)).ids,["q7"]);
});

test("PRE-STEP uses each track's reading example in both layouts and skips absent text",()=>{
  const runtime=fs.readFileSync(require.resolve("./school-run.js"),"utf8");
  const cards=[];
  const context={
    schoolBank:()=>({}),resizeDrawCanvas(){},document:{addEventListener(){},createElement:()=>({append(h,p){this.title=h.textContent;this.body=p.textContent;}}),
      getElementById:id=>({lastElementChild:{previousElementSibling:"summary"},insertBefore:(card,ref)=>cards.push([id,card.title,card.body,ref])})},
    window:{addEventListener(){}},appState:{},renderPreStepForDevice(){cards.length=0;},
    READING:{original:{easy:"구름 예시"},variant:{easy:"해류 예시"}}
  };
  const draw=vm.runInNewContext(runtime+"\nrenderReading",context);
  for(const id of ["mobile-content","tablet-content"]){
    for(const track of ["original","variant"]){
      context.appState.track=track;
      draw(id,id==="mobile-content");
      assert.deepEqual(cards,[[id,"쉽게 이해하기",context.READING[track].easy,"summary"]]);
    }
  }
  context.READING.variant={};
  draw("tablet-content",false);
  assert.equal(cards.length,0);
});

const trial=vm.runInNewContext(fs.readFileSync(require.resolve("./school-trial.js"),"utf8")+"\nSchoolTrial",
  {SchoolFlow:flow,structuredClone});
const banks={original:bank,variant:bank};
test("test account preserves legacy progress and pauses both its draft and clock across reloads",()=>{
  const previous=flow.submit(begin(),bank,"q0",right,1000);
  const db=trial.setup(previous,banks,2500);
  const r=trial.current(db);
  assert.equal(trial.idOf(r),"q1");
  assert.equal(r.results.q0.ok,true);
  assert.equal(trial.duration(r,3500)[2],2500);
  const saved=trial.checkpoint(db,{fields:["b",""]},4000);
  trial.current(saved).paused=true;
  const loaded=trial.setup(JSON.parse(JSON.stringify(saved)),banks,50000);
  assert.equal(trial.duration(trial.current(loaded),50000)[2],3000);
  trial.visit(loaded,"original",2,bank,50000);
  assert.equal(trial.duration(trial.current(loaded),51000)[2],4000);
  assert.deepEqual(trial.current(loaded).drafts.q1.fields,["b",""]);
  assert.equal(previous.rounds[0].results.length,1);
});

test("test account navigation keeps tracks and sets independent, filling does not submit",()=>{
  let db=trial.setup({rounds:[]},banks,0);
  trial.visit(db,"original",6,bank,0);
  const draft=trial.fill({...bank.q7,tokens:[{},{}]});
  assert.equal(trial.values(draft).join(" "),"a b");
  db=trial.checkpoint(db,draft,1000);
  trial.visit(db,"variant",6,bank,2000);
  assert.equal(trial.current(db).drafts.q7,undefined);
  trial.visit(db,"original",6,bank,3000);
  assert.equal(db.rounds.length,0);
  assert.equal(trial.current(db).results.q7,undefined);
  db=trial.submit(trial.checkpoint(db,trial.current(db).drafts.q7,4000),bank,false,4000);
  assert.equal(db.rounds[0].results[0].ok,true);
  assert.equal(db.rounds[0].elapsed[6],2000);
  assert.equal(trial.current(db),undefined);
  assert.equal(flow.history(db,"original",6).length,1);
  assert.equal(flow.history(db,"variant",6).length,0);
});

test("test account can submit one step out of order without overwriting an earlier answer",()=>{
  let db=trial.setup({rounds:[]},banks,0);
  trial.visit(db,"original",2,bank,0);
  const r=trial.current(db);
  r.drafts.q1=trial.fill(bank.q1);
  r.drafts.q2=trial.fill(bank.q2);
  db=trial.submit(trial.checkpoint(db,r.drafts.q1,1000),bank,true,1000);
  const next=trial.current(db);
  assert.equal(trial.idOf(next),"q3");
  assert.equal(next.results.q1.ok,true);
  assert.equal(next.results.q2.ok,true);
  assert.equal(next.results.q0,undefined);
  trial.visit(db,"original",2,bank,1200,"q1");
  assert.equal(trial.submit(trial.checkpoint(db,{fields:["",""]},1500),bank,false,1500),undefined);
  assert.equal(trial.current(db).results.q1.ok,true);
});

test("test navigation skips locked answers and distinguishes next from first unanswered",()=>{
  let db=trial.setup({rounds:[]},banks,0);
  trial.visit(db,"original",2,bank,0,"q2");
  let r=trial.current(db);
  assert.equal(trial.destinations(r).next,"q3");
  assert.equal(trial.destinations(r).first,"q0");
  db=trial.submit(trial.checkpoint(db,{fields:right},1),bank,false,1);
  trial.visit(db,"original",2,bank,2,"q2");
  r=trial.current(db);
  assert.equal(trial.idOf(r),"q1");
  assert.equal(trial.destinations(r).next,"q3");
  assert.equal(r.results.q2.ok,true);
});

test("test restart clears only this track's work and retains completed attempts and words",()=>{
  const db=trial.setup({rounds:[],words:["diagram"]},banks,0);
  trial.visit(db,"variant",1,bank,0);
  trial.visit(db,"original",1,bank,1);
  trial.visit(db,"original",5,bank,2);
  db.rounds.push({track:"original",group:1});
  const clean=trial.restart(db,"original");
  assert.equal(trial.current(clean),undefined);
  assert.deepEqual(Object.keys(clean.trial.work),["variant-1"]);
  assert.equal(clean.trial.restartAt.original,1);
  assert.equal(clean.rounds,db.rounds);
  assert.deepEqual(clean.words,["diagram"]);
  assert.equal(Object.keys(db.trial.work).length,3);
});

test("a test session saved on a submitted problem resumes at the open question in that step",()=>{
  const db=trial.setup({rounds:[]},banks,0);
  trial.visit(db,"original",2,bank,0);
  const r=trial.current(db);
  r.results.q1={answers:["x","b"],ok:false};
  r.since=null;
  const next=trial.setup(JSON.parse(JSON.stringify(db)),banks,500);
  assert.equal(trial.idOf(trial.current(next)),"q2");
  assert.equal(trial.current(next).since,500);
  assert.equal(trial.current(next).results.q1.answers[0],"x");
});

test("retired original prompts stay out of retries without changing historical scores",()=>{
  const bank={"4-10":{step:4,key:["topic"]}};
  const old={track:"original",group:1,ids:["4-6","4-10"],start:0,results:[
    {answers:["old"],ok:false,at:10},{answers:[],ok:false,at:25}
  ]};
  const db={rounds:[old]};
  flow.syncOriginal(db,bank);
  assert.deepEqual(old.ids,["4-6","4-10"]);
  assert.deepEqual(flow.times(old,bank),{4:25});
  assert.deepEqual(flow.active(flow.begin(db,"original",1,bank,30,old)).ids,["4-10"]);
});

test("test sessions on a retired prompt resume the remaining work with earlier answers intact",()=>{
  const oldBank={"1-11":{step:1},"1-12":{step:1},"2-4":{step:2,key:["slot"]}};
  const bank={"2-4":oldBank["2-4"]};
  const db=trial.setup({rounds:[]},{original:oldBank},0);
  trial.visit(db,"original",1,oldBank,0,"1-12");
  trial.current(db).results["1-11"]={answers:["saved"],ok:true};
  const next=trial.setup(db,{original:bank},100);
  assert.equal(trial.idOf(trial.current(next)),"2-4");
  const done=trial.submit(trial.checkpoint(next,{fields:["slot"]},120),bank,false,120);
  assert.deepEqual(Array.from(done.rounds[0].ids),["1-11","2-4"]);
  assert.equal(done.rounds[0].results[0].answers[0],"saved");
  assert.equal(done.rounds[0].results[1].ok,true);
});

test("review keeps submitted answers but avoids a second translation in steps 1 and 4",()=>{
  const layout=fs.readFileSync(require.resolve("./school-layout.js"),"utf8");
  const questions={};
  const draw=vm.runInNewContext(layout+"\nworkbook={result:()=>({answers:['submitted']})};appendAnswers",{
    document:{addEventListener(){}},byId:()=>({}),bank:()=>questions,
    answers:a=>a.join(" "),esc:String,tokenizeText:String
  });
  for(const step of [1,2,3,4,5,6]){
    questions.item={step,title:"prompt",pairs:[["sentence","해석"]]};
    let markup="";
    draw({insertAdjacentHTML:(position,html)=>{markup+=html;}},["item"]);
    assert.match(markup,/submitted/);
    assert.equal(markup.includes("문장별 해석"),step!==1&&step!==4);
  }
});

test("workbook footer puts unanswered on the left and next on the right even when disabled",()=>{
  const runtime=fs.readFileSync(require.resolve("./school-run.js"),"utf8");
  const draw=vm.runInNewContext(runtime+"\ntrialFooter",{
    schoolBank:()=>({}),document:{addEventListener(){}},window:{addEventListener(){}},
    resizeDrawCanvas(){},SchoolTrial:trial
  });
  for(const id of ["q0","q1","q2"]){
    const markup=draw({step:1,position:{1:id},ids:["q0","q1","q2"],results:{}});
    assert.match(markup,/미제출 문제<\/button><button[^>]*>다음 문제/);
  }
});
