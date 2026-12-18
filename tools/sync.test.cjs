const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm");
const R=require("../stepfit/core.js"),B=require("../stepfit/catalog.js");
const book=require("../stepfit/book.json");
const script=path=>fs.readFileSync(require.resolve("../"+path),"utf8");
const student={code:"one"},admin={isAdmin:true};
const pending="wordfit:stepfit:v1:pending:",id="-sf1-001-1-one";
const journal=(code="one")=>({student:code,lesson:1,step:1,rounds:[],limit:0});
const entry=(revision="first",code="one")=>({revision,log:journal(code)});
function setup(){
  const rows=new Map(),calls=[],events={},alerts=[],timers=[];
  const state={user:admin,students:[student,{code:"two"}]};
  const storage={getItem(k){return this[k]??null;},setItem(k,v){this[k]=v;},removeItem(k){delete this[k];}};
  const context=vm.createContext({
    crypto,structuredClone,StepRules:R,StepBooks:{...B,content:async()=>book},
    window:{addEventListener:(name,f)=>events[name]=f},STATE:state,CONFIG:{SUPABASE_URL:"https://example.invalid"},
    setTimeout:f=>timers.push(f),clearTimeout(){},pronunciationId:async path=>path.split("/").at(-1),
    localStorage:storage,showToast:v=>alerts.push(v),confirm:()=>true,withBusy:(_,fn)=>fn(),sbPost:async()=>true,
    sbGet:async(_,q)=>{
      const filters=new URLSearchParams(q).getAll("id");
      return structuredClone([...rows.values()].filter(r=>filters.every(f=>{
        if(f.startsWith("eq."))return r.id===f.slice(3);
        if(f.startsWith("neq."))return r.id!==f.slice(4);
        return new RegExp("^"+f.split("like.")[1].replaceAll("*",".*")+"$").test(r.id)!==f.startsWith("not.");
      })));
    },
    fetch:async(url,opts)=>{
      const body=JSON.parse(opts.body),q=new URL(url).searchParams;
      const key=body.id||q.get("id").slice(3),cur=rows.get(key);
      calls.push({key,body});
      if(opts.method==="POST"&&cur)return {ok:false,status:409};
      if(opts.method==="PATCH"){
        const field=body.id?"revision":"wfRevision",revision=cur.wrong_words[0][field];
        const eq=q.get("wrong_words->0->>"+field);
        if(eq!==(revision?"eq."+revision:"is.null")||(!body.id&&q.get("correct")!=="eq."+cur.correct))
          return {ok:true,json:async()=>[]};
      }
      rows.set(key,{...cur,...body});
      return {ok:true,json:async()=>[{id:key}]};
    }
  });
  const store=vm.runInContext(script("stepfit/store.js")+"\nStepStore",context);
  const review=vm.runInContext(script("wordfit/review.js")+"\nWordReview",context);
  return {context,rows,calls,events,alerts,state,storage,store,review,timers};
}

test("admin browsing and reconnect never touch pending drafts, even after a student switches accounts",async()=>{
  const {state,store,events,storage,calls,timers,alerts}=setup();
  state.user=student;
  await store.load();
  const l=journal();l.draft=R.begin(1,[0],true,0,book[1]);
  store.save("one:1:1",l);
  state.user=admin;
  storage[pending+id+"-two"]="corrupt";
  const before=JSON.stringify(storage);
  const db=await store.load();
  assert.equal(Object.keys(db.logs).length,0);
  await store.loadAll();
  events.online();events.pagehide();timers.forEach(f=>f());
  store.save("one:1:1",journal(),true);
  assert.equal(calls.length,0);
  assert.equal(JSON.stringify(storage),before);
  assert.equal(alerts.length,0);
});
test("student reconnect flushes only that student's journals and archives a conflicting edit once",async()=>{
  const {state,store,storage,calls,rows,events}=setup();
  const other=pending+"-sf1-001-1-two";
  storage[other]=JSON.stringify({data:entry("other","two")});
  state.user=student;
  rows.set(id,{id,wrong_words:[entry()]});
  const db=await store.load();
  rows.set(id,{id,wrong_words:[entry("new")]});
  let reloaded;store.onConflict=course=>{reloaded=course;};
  await store.save("one:1:1",db.logs["one:1:1"],true);
  assert.equal(reloaded,"godan");
  assert.equal(storage[pending+id],undefined);
  assert.equal(Object.keys(storage).filter(k=>k.includes("conflict:")).length,1);
  events.online();events.pagehide();
  assert.ok(storage[other]);
  assert.equal(calls.length,1);
  assert.equal(rows.get(id).wrong_words[0].revision,"new");
  await store.load();
  await store.save("one:1:1",journal(),true);
  assert.equal(calls.length,2);
  assert.notEqual(rows.get(id).wrong_words[0].revision,"new");
});
test("bad journals and a failed book don't discard the rest of admin history",async()=>{
  const {store,rows,context}=setup();
  rows.set(id,{id,wrong_words:[entry()]});
  const bad=entry();bad.log.rounds.push({ids:[0]});
  rows.set("broken",{id:"-sf1-002-1-two",wrong_words:[bad]});
  const get=context.sbGet;
  context.sbGet=(t,q)=>q.includes("startup")?null:get(t,q);
  const all=await store.loadAll();
  assert.equal(all.length,B.list.length-1);
  const good=all.find(d=>d.course.id==="godan");
  assert.equal(good.partial,true);
  assert.ok(good.logs["one:1:1"]);
});
test("two teachers can create and update unrelated reviews without overriding a competing decision",async()=>{
  const {store,rows}=setup();
  const a=await store.load(),b=await store.load(),c=await store.load();
  const base=structuredClone(a);
  a.review.a="add";a.extras["1:1"]=["첫째"];
  b.review.b="add";b.extras["1:1"]=["둘째"];
  c.review.a="reject";
  assert.ok(await store.teacher(a,base));
  assert.ok(await store.teacher(b,base));
  assert.equal(await store.teacher(c,base),false);
  assert.deepEqual(c.review,{a:"add",b:"add"});
  assert.deepEqual(c.extras["1:1"],["첫째","둘째"]);
  assert.equal(rows.get("-sf1-review").wrong_words[0].review.a,"add");
});
test("simultaneous quiz reviews retry by answer and apply each score change once",async()=>{
  const {review,rows}=setup();
  const row={id:"1234",student_code:"one",total:4,correct:4,wrong:0,set_name:"단어",
    wrong_words:[{wf:[0,1].map(i=>({index:i,word:"word"+i,attempt:"답",credited:true}))}]};
  rows.set(row.id,structuredClone(row));
  const saved=await Promise.all([0,1].map(i=>review.decide(structuredClone(row),i,"reject")));
  assert.deepEqual(saved,["saved","saved"]);
  assert.equal(await review.decide(row,0,"reject"),"changed");
  assert.equal(row.correct,2);
  assert.equal(row.wrong,2);
  assert.equal(review.unpack(row).wrongWords.length,2);
  assert.ok(review.unpack(row).claims.every(w=>w.decision==="reject"));
});
