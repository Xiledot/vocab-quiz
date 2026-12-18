const {test}=require("node:test");
const assert=require("node:assert/strict");
const D=require("../fit/passages.js");
const flow=require("./school-flow.js");

function fixture(){
  const field={options:["O","X"],answer:"O",shuffle:false};
  const grammar={title:"문장 1",stem:"Birds ____.",guide:"복수 주어",fields:[{options:["fly","flies"],answer:"fly"}]};
  const exam={title:"주제",stem:"주제를 고르세요.",fields:[{options:["새","꽃","달","물"],answer:"새"}],guide:"주어가 새입니다."};
  return {format:"FIT-1",category:"외부지문",book:"연습",label:"1",title:"Birds",words:{birds:"새들",fly:"날다"},
    original:{easy:"새가 날아요.",core:"새의 비행",flow:["주제"],
      sentences:[{en:"Birds fly.",ko:"새가 난다.",guide:"주어와 동사",literal:["새가","난다."],natural:["새가","난다."]}],
      content:Array.from({length:8},(_,i)=>({title:"내용 "+i,stem:"새가 난다.",fields:[structuredClone(field)],guide:"본문과 일치"})),
      grammar:[grammar],writing:[{title:"영작",stem:"새가 난다.",tokens:["Birds",{base:"fly",options:["fly.","flies."],answer:"fly."}],guide:"복수 주어"}],
      sets:[[exam],[structuredClone(exam)]]}};
}
test("FIT import, category and identity handle pasted text, arrays and omitted units",()=>{
  const doc=fixture();
  assert.deepEqual(D.parse("```json\n"+JSON.stringify(doc)+"\n```"),[doc]);
  assert.deepEqual(D.parse(JSON.stringify([doc,doc])),[doc,doc]);
  assert.throws(()=>D.parse('{"__proto__":true}'));
  assert.throws(()=>D.parse('[]'));
  assert.equal(D.identity(doc),D.identity({...doc,unit:" ",label:" 1 "}));
  for(const category of D.categories)assert.deepEqual(D.validate({...doc,category}),{errors:[],warnings:[]});
  assert(D.validate({...doc,category:"미분류"}).errors.length);
});
test("FIT rejects invalid keys, questions, roles of tokens, number of sets and reused passages",()=>{
  for(const change of [
    t=>t.content.pop(),t=>t.grammar[0].stem="No blanks",t=>t.grammar.pop(),
    t=>t.sets.pop(),t=>t.sets[0][0].fields[0].options.pop(),t=>t.content[0].fields[0].options.push("X"),
    t=>t.content[0].fields[0].answer="1",t=>t.content[0]={title:"순서",stem:"(A) (B)",tokens:["A","A"],guide:"순서"},
    t=>t.writing[0].tokens[1].fixed="bypass",t=>t.content[1].pairs=[["no translation"]],
    t=>t.sentences[0].guide="",t=>t.content[0].fields=[null]
  ]){
    const doc=fixture();change(doc.original);
    assert(D.validate(doc).errors.length,change.toString());
  }
  const doc=fixture();
  doc.variant=structuredClone(doc.original);
  assert(D.validate(doc).errors.some(s=>s.startsWith("variant")));
  delete doc.words.fly;
  assert.match(D.validate(doc).warnings[0],/fly/);
});
test("partial edits preserve old attempts and unmodified sections",()=>{
  const doc=fixture(),before=structuredClone(doc);
  const patch={format:"FIT-patch-1",title:"Birds",original:{easy:"비행 설명"},words:{bird:"새"}};
  const next=D.merge(doc,patch);
  assert.equal(next.words.bird,"새");
  assert.equal(next.words.fly,"날다");
  assert.equal(next.original.easy,"비행 설명");
  assert.deepEqual(next.original.sets,doc.original.sets);
  assert.deepEqual(doc,before);
  assert.throws(()=>D.merge(null,patch));
  assert.throws(()=>D.merge(doc,{...patch,original:{grammer:[]}}));
  next.original.grammar[0].fields[0].answer="flies";
  assert.match(D.validate(next).warnings[0],/grammar/);
  assert.throws(()=>D.merge(doc,{...patch,title:"wrong"}));
});
function checkRound(t){
  const bank=D.bank(t);
  let db={rounds:[]},n=0;
  assert.equal(flow.begin(db,"original",5,bank,n),undefined);
  for(const group of [1,5,6]){
    db=flow.begin(db,"original",group,bank,++n);
    const round=flow.active(db);
    for(const id of round.ids){
      const q=bank[id];
      db=flow.submit(db,bank,id,q.key,++n);
      assert.equal(flow.submit(db,bank,id,q.key,n),undefined);
    }
    assert(flow.history(db,"original",group)[0].results.every(x=>x.ok));
  }
  return Object.keys(bank).length;
}
test("a one-sentence lesson produces two translation tasks and plays in order through set two",()=>{
  const t=fixture().original;
  assert.equal(checkRound(t),14);
  assert.deepEqual(D.bank(t)["4-1"].key,["Birds","fly."]);
});
test("both full example tracks are valid and playable",{skip:!process.env.FIT_ADMIN_CODE},()=>{
  const crypto=require("node:crypto"),fs=require("node:fs");
  const decrypt=(key,aad,b)=>{
    const decipher=crypto.createDecipheriv("aes-256-gcm",key,b.subarray(0,12));
    decipher.setAAD(Buffer.from(aad));decipher.setAuthTag(b.subarray(-16));
    return Buffer.concat([decipher.update(b.subarray(12,-16)),decipher.final()]);
  };
  const key=crypto.pbkdf2Sync(process.env.FIT_ADMIN_CODE,"fit-school-admin-v1:admin",600000,32,"sha256");
  const master=decrypt(key,"admin",Buffer.from(require("../workbook/keys.json").admin,"base64"));
  const doc=JSON.parse(decrypt(master,"example",fs.readFileSync(require.resolve("../workbook/sample.bin"))));
  assert.deepEqual(D.validate(doc),{errors:[],warnings:[]});
  assert.equal(checkRound(doc.original),47);
  assert.equal(checkRound(doc.variant),63);
});
