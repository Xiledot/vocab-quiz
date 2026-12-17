// One STEP FIT journal per book / student / lesson / step in the existing records table.
// Reserved IDs sort below the legacy timestamp IDs. No student names or raw
// student codes are copied into these records. Only the teacher writes reviews.
const StepStore = (() => {
  const prefix="wordfit:stepfit:v1:", pending=prefix+"pending:", demo=id=>prefix+StepBooks.local(id);
  const claimed="STEP FIT · 참작";
  const queues=new Map(), codes=new Map(), revisions=new Map();
  const empty=()=>({logs:{},review:{},extras:{}});
  const pad=n=>String(n).padStart(3,"0");
  const journalId=(l,student)=>StepBooks.prefix(l.course)+pad(l.lesson)+"-"+l.step+"-"+student;
  // Older clients only understand payload.log and must skip newer workbooks.
  const journal=payload=>payload?.entry??payload?.log;
  const storageKeys=p=>Object.keys(localStorage).filter(k=>k.startsWith(p));
  function localLoad(course){
    const base=demo(course.id);
    const db=empty();
    for(const k of storageKeys(base)){
      const value=JSON.parse(localStorage.getItem(k));
      if(k===base+"teacher")Object.assign(db,value);
      else db.logs[k.slice(base.length)]=value;
    }
    return db;
  }

  async function read(query){
    const rows=[];
    for(let offset=0;;offset+=200){
      const batch=await sbGet("records",query+"&select=id,wrong_words&order=id&limit=200&offset="+offset);
      if(!batch)throw Error("학습 기록을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.");
      rows.push(...batch);
      if(batch.length<200)return rows;
    }
  }
  // Use a revision check so another device cannot silently replace newer work.
  async function write(id,payload,previous){
    const l=journal(payload), r=l?.rounds.at(-1);
    const count=r?.ids.length||0, score=r?StepRules.score(r,{}):0;
    const row={id,student_code:l?.student||"STEP-FIT",student_name:"STEP FIT",
      set_name:!l?"STEP FIT · 검토":l.rounds.some(x=>Object.keys(x.claims).length)?claimed:"STEP FIT",
      total:count,correct:score,wrong:count-score,date:new Date().toISOString(),wrong_words:[payload]};
    const q=previous?"&id=eq."+id+"&wrong_words->0->>revision=eq."+encodeURIComponent(previous):"";
    const response=await fetch(CONFIG.SUPABASE_URL+"/rest/v1/records?select=id"+q,{
      method:previous?"PATCH":"POST",keepalive:JSON.stringify(row).length<14000,
      headers:{apikey:CONFIG.SUPABASE_KEY,Authorization:"Bearer "+CONFIG.SUPABASE_KEY,
        "Content-Type":"application/json",Prefer:"return=representation"},
      body:JSON.stringify(row)
    });
    if(response.ok&&(await response.json())[0]?.id===id)return;
    if(response.ok||response.status===409){
      const saved=(await read("id=eq."+id))[0]?.wrong_words?.[0];
      if(saved?.revision===payload.revision)return; // An earlier response was lost.
      throw Error("다른 기기에서 기록이 바뀌었어요. 새로고침해 주세요.");
    }
    throw Error("저장 실패 · 연결되면 다시 시도할게요.");
  }
  function queue(id){
    if(!queues.has(id))queues.set(id,{});
    return queues.get(id);
  }
  function flush(id){
    const q=queue(id);
    clearTimeout(q.timer);
    if(q.active)return q.active;
    q.active=(async()=>{
      while(localStorage.getItem(pending+id)){
        const item=JSON.parse(localStorage.getItem(pending+id));
        await write(id,item.data,item.previous);
        revisions.set(id,item.data.revision);
        const newer=JSON.parse(localStorage.getItem(pending+id));
        if(!newer)break;
        if(newer.data.revision===item.data.revision)localStorage.removeItem(pending+id);
        else{
          newer.previous=item.data.revision;
          localStorage.setItem(pending+id,JSON.stringify(newer));
        }
      }
    })().catch(e=>{
      showToast(e.message.includes("기기")?e.message:"기기에 저장했어요. 연결 후 다시 동기화할게요.");
      if(!e.message.includes("기기"))q.timer=setTimeout(()=>flush(id),15000);
    }).finally(()=>{q.active=null;});
    return q.active;
  }
  function save(key,log,immediate=false){
    if(CONFIG.DEMO_MODE){localStorage.setItem(demo(log.course)+key,JSON.stringify(log));return;}
    const student=codes.get(log.student),id=journalId(log,student),q=queue(id);
    if(!student)throw Error("학생 정보가 없어요.");
    const data={revision:crypto.randomUUID(),[log.terms?"entry":"log"]:{...log,student}};
    localStorage.setItem(pending+id,JSON.stringify({data,previous:revisions.get(id)}));
    clearTimeout(q.timer);
    if(immediate||!log.draft)flush(id);
    else q.timer=setTimeout(()=>flush(id),1200);
  }
  // Reject unexpected data before interpolating any journal numbers in the UI.
  function validLog(l,course,book){
    if((l.course||"godan")!==course.id)return false;
    if(course.source&&(!Array.isArray(l.terms)||!l.terms.length||l.terms.some(t=>!t||typeof t.word!=="string"||typeof t.meaning!=="string")))return false;
    const size=(course.source?l.terms:book[l.lesson])?.length;
    if(!size)return false;
    const item=i=>Number.isInteger(i)&&i>=0&&i<size;
    const minutes=m=>Number.isSafeInteger(m)&&m>=0&&m%5===0;
    const round=r=>r&&Array.isArray(r.ids)&&r.ids.every(item)&&minutes(r.limit)&&item(r.pos)
      &&Object.values(r.choices).every(a=>Array.isArray(a)&&a.every(item))
      &&Object.keys(r.claims).every(i=>item(+i))
      &&Object.values(r.grades||{}).every(g=>["empty","base","extra","wrong"].includes(g));
    return l&&Number.isInteger(l.lesson)&&l.lesson>=1&&[1,2,3].includes(l.step)
      &&minutes(l.limit)&&Array.isArray(l.rounds)&&l.rounds.every(round)&&(!l.draft||round(l.draft));
  }
  async function syncLoad(n,course,book){
    const namespace=StepBooks.prefix(course.id),teacherId=namespace+"review";
    const belongs=id=>id.startsWith(namespace)&&(!!course.source||!id.startsWith("-sf1-book-"));
    const db=empty(), user=STATE.user;
    const students=user.isAdmin?STATE.students:[user];
    const lookup=new Map();
    await Promise.all(students.map(async ({code})=>{
      const hash=await pronunciationId("stepfit/student/"+code);
      codes.set(code,hash);lookup.set(hash,code);
    }));
    const own=codes.get(user.code);
    const unsent=storageKeys(pending).map(k=>k.slice(pending.length)).filter(id=>belongs(id)&&(user.isAdmin||id.endsWith("-"+own)));
    await Promise.all(unsent.map(flush));
    // The combined history reads all lessons, including earlier rounds in each journal.
    const scope="id=like."+namespace+"*"+(user.isAdmin?"":"-"+own)+(course.source?"":"&id=not.like.-sf1-book-*");
    const query=user.isAdmin?scope+(n===null?"&id=neq."+teacherId:
      "&or=(id.like."+namespace+pad(n)+"-*,set_name.eq."+encodeURIComponent(claimed)+")"):
      scope;
    const [rows,teacherRows]=await Promise.all([read(query),read("id=eq."+teacherId)]);
    const teacher=teacherRows[0]?.wrong_words?.[0];
    if(teacher)Object.assign(db,{review:teacher.review,extras:teacher.extras,revision:teacher.revision});
    for(const {id,wrong_words} of rows){
      const data=wrong_words?.[0], l=journal(data);
      if(!belongs(id)||!l||!lookup.has(l.student))continue;
      if(!validLog(l,course,book)||id!==journalId(l,l.student))throw Error("학습 기록 형식을 확인해 주세요.");
      const student=lookup.get(l.student);
      revisions.set(id,data.revision);
      db.logs[student+":"+l.lesson+":"+l.step]={...l,student};
    }
    for(const id of unsent){
      const item=JSON.parse(localStorage.getItem(pending+id));
      if(!item)continue;
      const l=journal(item.data),student=lookup.get(l.student);
      if(item.previous!==revisions.get(id)) {
        // Keep a recovery copy but use the newer server journal.
        localStorage.setItem(prefix+"conflict:"+id,JSON.stringify(item));
        localStorage.removeItem(pending+id);
        showToast("다른 기기에서 저장한 최신 기록을 불러왔어요.");
      }else if(student)db.logs[student+":"+l.lesson+":"+l.step]={...l,student};
    }
    return db;
  }
  async function load(n=1,id="godan",reportOnly=false){
    const course=StepBooks.find(id);
    const book=reportOnly&&course.source?{}:await StepBooks.content(course);
    const db=CONFIG.DEMO_MODE?localLoad(course):await syncLoad(n,course,book);
    // Source-based logs carry their own word list, even if the source is later removed.
    const lessons=[...new Set([...Object.keys(book).map(Number),...Object.values(db.logs).map(l=>l.lesson)])].sort((a,b)=>a-b);
    const result={...db,course,book,lessons};
    if(n===null)return result;
    for(const [key,l] of Object.entries(db.logs)){
      const r=l.draft;
      if(r?.limit&&Date.now()>=r.deadline){
        StepRules.submit(l,l.lesson,l.step,l.terms||book[l.lesson],db.extras,r.limit*60000,true);
        if(CONFIG.DEMO_MODE||!STATE.user?.isAdmin)save(key,l);
      }
    }
    return result;
  }
  async function teacher(db){
    const teacherId=StepBooks.prefix(db.course.id)+"review";
    const value={review:db.review,extras:db.extras};
    if(CONFIG.DEMO_MODE){localStorage.setItem(demo(db.course.id)+"teacher",JSON.stringify(value));return;}
    const revision=crypto.randomUUID();
    await write(teacherId,{...value,revision},db.revision);
    db.revision=revision;
  }
  for(const event of ["online","pagehide"])window.addEventListener(event,()=>{
    if(!CONFIG.DEMO_MODE)for(const key of storageKeys(pending))flush(key.slice(pending.length));
  });
  const loadAll=()=>Promise.all(StepBooks.list.map(b=>load(null,b.id,true)));
  return {load,loadAll,save,teacher};
})();
