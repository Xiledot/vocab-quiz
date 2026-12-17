const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm");
const R=require("../stepfit/core.js"), B=require("../stepfit/catalog.js");
const original=require("../stepfit/book.json");
const words=Array.from({length:40},(_,i)=>({lecture:"1",word:"term "+i,meaning:"뜻 "+i}));
const source=B.find("buildup");

test("all three middle school wordsets and the original workbook have independent storage",()=>{
  const ids=["startup","buildup","jumpup","godan"];
  const books=ids.map(id=>B.find(id));
  assert.equal(new Set(books.map(b=>b.source||b.file)).size,ids.length);
  assert.equal(new Set(ids.map(B.prefix)).size,ids.length);
  assert.equal(new Set(ids.map(B.local)).size,ids.length);
  assert.ok(books.slice(0,3).every(b=>b.source&&b.unit==="강"));
});

test("source lessons follow the wordset without copying metadata",()=>{
  const book=B.fromWords([...words,{lecture:"8",word:" test ",meaning:"시험",example:"a test"}]);
  assert.deepEqual(Object.keys(book),["1","8"]);
  assert.equal(book[1].length,40);
  assert.deepEqual(book[8],[{word:"test",meaning:"시험"}]);
  assert.equal(B.prefix("godan"),"-sf1-");
  assert.notEqual(B.prefix(source.id),B.prefix("godan"));
  assert.notEqual(B.local(source.id),B.local("godan"));
});
for(const step of [1,2,3])test("40 prompts, one retry and a complete final round in step "+step,()=>{
  const terms=B.fromWords(words)[1];
  terms[0].meaning="돌보다, 보살피다";
  terms[1].meaning="보살피다";
  const log={terms,lesson:1,step,rounds:[]};
  for(const n of [40,1,40]){
    const {ids,kind}=R.status(log);
    assert.equal(ids.length,n);
    const r=log.draft=R.begin(step,ids,kind!=="retry",5,terms);
    for(const i of ids){
      if(step>1){
        assert.ok(r.choices[i].includes(i));
        assert.equal(new Set(r.choices[i]).size,5);
        assert.ok(!r.choices[i].includes(0)||!r.choices[i].includes(1));
      }
      if(i!==39||log.rounds.length)r.answers[i]=step===1?terms[i].meaning:i;
    }
    R.submit(log,1,step,terms,{},1000);
  }
  assert.equal(R.status(log).kind,"done");
  assert.equal(R.score(log.rounds.at(-1),{}),40);
});

test("old and new journals, drafts and teacher decisions round-trip through separate server IDs",async()=>{
  const rows=new Map(),storage={};
  const user={code:"student"};
  const state={students:[user],user,wordsets:[{id:source.source,words:structuredClone(words)}]};
  const context=vm.createContext({
    crypto,StepRules:R,StepBooks:{...B,content:async c=>c.source?B.fromWords(state.wordsets[0].words):original},
    window:{addEventListener(){}},STATE:state,CONFIG:{SUPABASE_URL:"https://example.invalid"},
    setTimeout,clearTimeout,pronunciationId:async()=>"hash",localStorage:{
      setItem:(k,v)=>storage[k]=v,getItem:k=>storage[k]??null,removeItem:k=>delete storage[k]
    },
    showToast:assert.fail,
    sbGet:async(_,query)=>{
      const filters=new URLSearchParams(query).getAll("id");
      return [...rows.values()].filter(r=>filters.every(f=>{
        if(f.startsWith("eq."))return r.id===f.slice(3);
        if(f.startsWith("neq."))return r.id!==f.slice(4);
        return new RegExp("^"+f.split("like.")[1].replaceAll("*",".*")+"$").test(r.id)!==f.startsWith("not.");
      }));
    },
    fetch:async (url,init)=>{
      const row=JSON.parse(init.body);
      if(init.method==="PATCH"){
        const rev=rows.get(row.id).wrong_words[0].revision;
        assert.equal(new URL(url).searchParams.get("wrong_words->0->>revision"),"eq."+rev);
      }else assert.ok(!rows.has(row.id));
      rows.set(row.id,row);
      return {ok:true,json:async()=>[{id:row.id}]};
    }
  });
  const store=vm.runInContext(fs.readFileSync(require.resolve("../stepfit/store.js"),"utf8")+"\nStepStore",context);
  const key=user.code+":1:1";
  for(const {id,source:wordset} of B.list){
    const db=await store.load(1,id);
    const log={student:user.code,lesson:1,step:1,rounds:[],limit:0};
    if(wordset)Object.assign(log,{course:id,terms:db.book[1]});
    log.draft=R.begin(1,R.status(log).ids,true,0,db.book[1]);
    store.save(key,log,true);
    const resumed=(await store.load(1,id)).logs[key];
    assert.equal(resumed.draft.ids.length,wordset?40:33);
    const r=R.submit(resumed,1,1,db.book[1],{},500);
    r.claims[0]=true;
    store.save(key,resumed,true);
    await store.load(1,id);
  }
  assert.ok(rows.has("-sf1-001-1-hash"));
  assert.equal(rows.size,B.list.length);
  state.wordsets[0].words.reverse();
  state.user={isAdmin:true};
  const db=await store.load(null,source.id);
  assert.equal(db.logs[key].terms[0].word,"term 0");
  assert.equal(db.book[1][0].word,"term 39");
  db.extras[R.itemKey(db.logs[key],0)]=["추가"];
  await store.teacher(db);
  const after=await store.loadAll();
  for(const d of after){
    assert.equal(d.logs[key].course||"godan",d.course.id);
    assert.equal(Object.keys(d.extras).length,d.course.id===source.id?1:0);
  }
  assert.equal(Object.keys(storage).length,0);
});
