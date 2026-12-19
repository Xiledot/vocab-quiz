// Separate encrypted documents in the existing FIT records store. One immutable
// document per revision, one catalog pointer, one journal per student/revision.
// The current four-digit FIT login is a pilot gate, not server authorization.
const PassageStore=(()=>{
  const prefix="-sf1-book-library-v1-",catalog=prefix+"catalog";
  const enc=new TextEncoder(),dec=new TextDecoder();
  const raw=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
  function b64(bytes){
    let s="";
    for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384));
    return btoa(s);
  }
  const aes=bytes=>crypto.subtle.importKey("raw",bytes,"AES-GCM",false,["encrypt","decrypt"]);
  async function derive(secret,salt){
    const source=await crypto.subtle.importKey("raw",enc.encode(secret),"PBKDF2",false,["deriveKey"]);
    return crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",iterations:600000,salt:enc.encode(salt)},
      source,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  }
  async function seal(key,name,value){
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const body=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(name)},key,enc.encode(JSON.stringify(value)));
    const out=new Uint8Array(body.byteLength+12);out.set(iv);out.set(new Uint8Array(body),12);
    return b64(out);
  }
  const decrypt=(key,name,bytes)=>crypto.subtle.decrypt({name:"AES-GCM",iv:bytes.slice(0,12),additionalData:enc.encode(name)},key,bytes.slice(12));
  const unseal=async(key,name,value)=>JSON.parse(dec.decode(await decrypt(key,name,raw(value))));
  let session;
  const active=s=>!!s&&s===session&&s.owner===STATE.user&&!CONFIG.DEMO_MODE;
  function check(s,admin=false){
    if(!active(s)||admin&&!s.owner.isAdmin)throw Error("다시 로그인해 주세요.");
  }
  const person=code=>pronunciationId("school/student/"+code);
  const trial="06118ade51d65d3588e4";
  const trialMode=()=>active(session)&&session.hash===trial;
  function studentKey(s,code){
    if(!s.keys.has(code))s.keys.set(code,derive(code,"fit-library-student-v1"));
    return s.keys.get(code);
  }
  async function get(id){
    const rows=await sbGet("records","select=id,wrong_words&id=eq."+id);
    if(!Array.isArray(rows))throw Error("내신 자료를 불러올 수 없어요.");
    const row=rows.find(x=>x.id===id);
    if(row&&!row.wrong_words?.[0]?.revision)throw Error("자료 형식을 확인해 주세요.");
    return row?.wrong_words[0];
  }
  async function put(s,id,key,value,previous,extras={}){
    const revision=crypto.randomUUID(),data=await seal(key,id,value);
    const row={id,student_code:"FIT",student_name:"FIT",set_name:"내신 학습",date:new Date().toISOString(),
      correct:0,wrong:0,total:0,wrong_words:[{revision,data,...extras}]};
    const query=previous?"&id=eq."+id+"&wrong_words->0->>revision=eq."+encodeURIComponent(previous):"";
    check(s);
    const res=await fetch(CONFIG.SUPABASE_URL+"/rest/v1/records?select=id"+query,{
      method:previous?"PATCH":"POST",headers:{apikey:CONFIG.SUPABASE_KEY,Authorization:"Bearer "+CONFIG.SUPABASE_KEY,
        "Content-Type":"application/json",Prefer:"return=representation"},body:JSON.stringify(row)
    });
    if(res.ok&&(await res.json())[0]?.id===id)return revision;
    if(res.ok||res.status===409)throw Error("새 변경이 있어 저장하지 않았어요. 새로고침 후 확인해 주세요.");
    throw Error("내신 자료 저장 실패");
  }
  function reset(){session=null;}
  async function prepare(owner,code,verified){
    reset();
    if(!verified||CONFIG.DEMO_MODE||!owner||owner!==STATE.user)return;
    const s=session={owner,keys:new Map(),shelf:[]};
    if(owner.isAdmin){
      s.master=(async()=>{
        const keys=await (await fetch("./workbook/keys.json",{cache:"no-store"})).json();
        const key=await derive(code,"fit-school-admin-v1:"+owner.code);
        return aes(await decrypt(key,owner.code,raw(keys[owner.code])));
      })();
      s.master.catch(()=>{});
    }else{
      s.hash=await person(owner.code);
      await refresh();
    }
  }
  async function refresh(){
    const s=session;check(s);
    if(s.owner.isAdmin)throw Error("학생 전용");
    if(s.hash===trial){s.shelf=[];return s.shelf;}
    const index=await get(catalog);check(s);
    const grant=index?.grants?.[s.hash];
    s.shelf=grant?await unseal(await studentKey(s,s.owner.code),catalog+s.hash,grant):[];
    return s.shelf;
  }
  const assigned=()=>active(session)&&session.shelf.length>0;
  async function load(){
    const s=session;check(s,true);
    const master=await s.master,index=await get(catalog);check(s,true);
    const data=index?await unseal(master,catalog,index.data):{books:[],lessons:[],published:false};
    s.revision=index?.revision;
    s.data=data;
    return structuredClone(data);
  }
  async function sample(){
    const s=session;check(s,true);
    const bytes=await (await fetch("./workbook/sample.bin",{cache:"no-store"})).arrayBuffer();
    check(s,true);
    return JSON.parse(dec.decode(await decrypt(await s.master,"example",bytes)));
  }
  async function save(data,changes=[]){
    const s=session;check(s,true);
    if(!s.data||s.saving)throw Error("내신 자료를 다시 확인해 주세요.");
    s.saving=true;
    try{
      const next=structuredClone(data);
      for(const {id,doc} of changes){
        const report=SchoolDocs.validate(doc);
        if(report.errors.length)throw Error(report.errors[0]);
        const item=next.lessons.find(l=>l.id===id);
        const bytes=crypto.getRandomValues(new Uint8Array(32)),rev=crypto.randomUUID();
        await put(s,prefix+rev,await aes(bytes),doc);
        item.versions.push({rev,key:b64(bytes),at:Date.now(),variant:!!doc.variant});
      }
      const grants={};
      const trialCodes=new Set();
      await Promise.all(STATE.students.map(async p=>{
        if(await person(p.code)===trial)trialCodes.add(p.code);
      }));
      for(const l of next.lessons){
        if(Array.isArray(l.students))l.students=l.students.filter(c=>!trialCodes.has(c));
      }
      const users=STATE.students.filter(p=>!trialCodes.has(p.code)&&next.lessons.some(l=>!l.archived&&l.versions.length&&l.students.includes(p.code)));
      await Promise.all(users.map(async p=>{
        const hash=await person(p.code);
        if(!next.published||hash===trial)return;
        const lessons=next.lessons.filter(l=>!l.archived&&l.versions.length&&l.students.includes(p.code)).map(l=>{
          const book=next.books.find(b=>b.id===l.book);
          const {id,label,unit,title}=l;
          return {id,label,unit,title,book:book.name,category:book.category,version:l.versions.at(-1)};
        });
        grants[hash]=await seal(await studentKey(s,p.code),catalog+hash,lessons);
      }));
      check(s,true);
      s.revision=await put(s,catalog,await s.master,next,s.revision,{grants});
      s.data=next;
      return structuredClone(next);
    }finally{s.saving=false;}
  }
  async function material(version){
    const s=session;check(s);
    if(!s.owner.isAdmin&&!s.shelf.some(l=>l.version.rev===version.rev))throw Error("배정되지 않은 지문");
    const id=prefix+version.rev;
    const doc=await unseal(await aes(raw(version.key)),id,(await get(id)).data);
    check(s);
    const {errors}=SchoolDocs.validate(doc);
    if(errors.length)throw Error(errors[0]);
    return doc;
  }
  async function progress(){
    const s=session;check(s);
    const base=prefix+"progress-"+s.hash+"-",map=new Map();
    const rows=await WordReview.pages("select=id,wrong_words&id=like."+base+"*");
    check(s);
    for(const row of rows){
      if(!row.id.startsWith(base))continue;
      const rev=row.id.slice(base.length);
      if(!s.shelf.some(l=>l.version.rev===rev))continue;
      try{map.set(rev,await unseal(await studentKey(s,s.owner.code),row.id,row.wrong_words[0].data));}catch{}
    }
    return map;
  }
  async function report(version){
    const s=session;check(s,true);
    const base=prefix+"progress-",suffix="-"+version.rev;
    const rows=await WordReview.pages("select=id,wrong_words&id=like."+base+"*"+suffix);
    check(s,true);
    const index=new Map(rows.map(row=>[row.id,row]));
    return Promise.all(STATE.students.map(async student=>{
      const id=base+await person(student.code)+suffix,row=index.get(id);
      if(!row)return {student};
      try{
        const value=await unseal(await studentKey(s,student.code),id,row.wrong_words[0].data);
        return {student,value};
      }catch{return {student,failed:true};}
    }));
  }
  async function journal(version,code=STATE.user.code){
    const s=session;check(s);
    if(!s.owner.isAdmin&&(code!==s.owner.code||!s.shelf.some(l=>l.version.rev===version.rev)))throw Error("배정 확인 필요");
    const id=prefix+"progress-"+await person(code)+"-"+version.rev;
    const key=await studentKey(s,code),row=await get(id);
    let rev=row?.revision;
    const value=row?await unseal(key,id,row.data):{rounds:[]};
    check(s);
    return {value,async write(updated){
      check(s);
      if(s.owner.isAdmin||!Array.isArray(updated.rounds))throw Error("학생 전용");
      rev=await put(s,id,key,updated,rev);
    }};
  }
  const isTrialCode=async code=>await person(code)===trial;
  return {prepare,reset,trialMode,isTrialCode,refresh,assigned,load,save,material,journal,progress,report,sample};
})();
