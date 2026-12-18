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

  async function read(query,allowPartial=false){
    const rows=[];
    for(let offset=0;;offset+=200){
      const batch=await sbGet("records",query+"&select=id,wrong_words&order=id&limit=200&offset="+offset);
      if(!batch&&allowPartial&&rows.length){rows.partial=true;return rows;}
      if(!batch)throw Error("학습 기록을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.");
      rows.push(...batch);
      if(batch.length<200)return rows;
    }
  }
  // Use a revision check so another device cannot silently replace newer work.
  class Conflict extends Error {
    constructor(saved){super("기록이 갱신됐어요.");this.saved=saved;}
  }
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
      throw new Conflict(saved);
    }
    throw Error("저장 실패 · 연결되면 다시 시도할게요.");
  }
  function queue(id){
    if(!queues.has(id))queues.set(id,{});
    return queues.get(id);
  }
  const owns=id=>{
    const user=STATE.user, hash=user&&!user.isAdmin&&codes.get(user.code);
    return !!hash&&id.endsWith("-"+hash);
  };
  function archive(id,item){
    // Keep every displaced version until it can be recovered, even across reloads.
    const raw=JSON.stringify(item);
    localStorage.setItem(prefix+"conflict:"+id+":"+item.data.revision,raw);
    if(localStorage.getItem(pending+id)===raw)localStorage.removeItem(pending+id);
  }
  function flush(id){
    if(!owns(id))return;
    const user=STATE.user,q=queue(id);
    clearTimeout(q.timer);
    if(q.active)return q.active;
    q.active=(async()=>{
      while(user===STATE.user&&owns(id)){
        const item=JSON.parse(localStorage.getItem(pending+id));
        if(!item)break;
        const log=journal(item.data);
        if(!log||log.student!==codes.get(user.code)||journalId(log,log.student)!==id)return;
        try{await write(id,item.data,item.previous);}
        catch(e){
          if(!(e instanceof Conflict))throw e;
          archive(id,item);
          const latest=JSON.parse(localStorage.getItem(pending+id));
          if(latest&&latest.data.revision===q.latest)archive(id,latest);
          if(user===STATE.user){
            q.stale=true;
            showToast("기기 답안은 따로 보관했어요. 최신 기록을 불러옵니다.");
            StepStore.onConflict?.(log.course||"godan");
          }
          return;
        }
        if(user!==STATE.user)return;
        revisions.set(id,item.data.revision);
        const newer=JSON.parse(localStorage.getItem(pending+id));
        if(!newer)break;
        if(newer.data.revision===item.data.revision)localStorage.removeItem(pending+id);
        else if(newer.data.revision===q.latest){
          newer.previous=item.data.revision;
          localStorage.setItem(pending+id,JSON.stringify(newer));
        }else break; // A different tab owns the new draft.
      }
    })().catch(()=>{
      if(user!==STATE.user)return;
      showToast("기기에 저장했어요. 연결 후 다시 동기화할게요.");
      q.timer=setTimeout(()=>flush(id),15000);
    }).finally(()=>{q.active=null;});
    return q.active;
  }
  function save(key,log,immediate=false){
    if(!STATE.user||STATE.user.isAdmin||STATE.user.code!==log.student)return;
    if(CONFIG.DEMO_MODE){localStorage.setItem(demo(log.course)+key,JSON.stringify(log));return;}
    const student=codes.get(log.student),id=journalId(log,student),q=queue(id);
    if(!student)throw Error("학생 정보가 없어요.");
    if(q.stale)return;
    const data={revision:crypto.randomUUID(),[log.terms?"entry":"log"]:{...log,student}};
    const old=JSON.parse(localStorage.getItem(pending+id));
    if(old&&old.data.revision!==q.latest)archive(id,old);
    q.latest=data.revision;
    localStorage.setItem(pending+id,JSON.stringify({data,previous:revisions.get(id)}));
    clearTimeout(q.timer);
    if(immediate||!log.draft)return flush(id);
    q.timer=setTimeout(()=>flush(id),1200);
  }
  const object=v=>v&&typeof v==="object"&&!Array.isArray(v);
  const validTeacher=t=>typeof t?.revision==="string"&&!!t.revision&&object(t.review)&&object(t.extras)
    &&Object.values(t.review).every(v=>["add","accept","reject"].includes(v))
    &&Object.values(t.extras).every(a=>Array.isArray(a)&&a.every(x=>typeof x==="string"));
  // Reject unexpected data before interpolating any journal numbers in the UI.
  function validLog(l,course,book){
    if((l.course||"godan")!==course.id)return false;
    if(course.source&&(!Array.isArray(l.terms)||!l.terms.length||l.terms.some(t=>!t||typeof t.word!=="string"||typeof t.meaning!=="string")))return false;
    const size=(course.source?l.terms:book[l.lesson])?.length;
    if(!size)return false;
    const item=i=>Number.isInteger(i)&&i>=0&&i<size;
    const minutes=m=>Number.isSafeInteger(m)&&m>=0&&m%5===0;
    const round=r=>r&&typeof r.id==="string"&&Array.isArray(r.ids)&&r.ids.length&&r.ids.every(item)&&minutes(r.limit)&&item(r.pos)&&r.pos<r.ids.length
      &&object(r.answers)&&object(r.choices)&&object(r.claims)
      &&Object.values(r.choices).every(a=>Array.isArray(a)&&a.every(item))
      &&Object.keys(r.claims).every(i=>item(+i))
      &&Object.values(r.grades||{}).every(g=>["empty","base","extra","wrong"].includes(g));
    return l&&Number.isInteger(l.lesson)&&l.lesson>=1&&[1,2,3].includes(l.step)
      &&minutes(l.limit)&&Array.isArray(l.rounds)&&l.rounds.every(r=>round(r)&&object(r.grades)&&r.ids.every(i=>Object.hasOwn(r.grades,i)))&&(!l.draft||round(l.draft));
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
    if(user!==STATE.user)throw Error("계정이 변경됐어요.");
    const unsent=user.isAdmin?[]:storageKeys(pending).map(k=>k.slice(pending.length)).filter(id=>belongs(id)&&owns(id));
    await Promise.all(unsent.map(flush));
    // The combined history reads all lessons, including earlier rounds in each journal.
    const scope="id=like."+namespace+"*"+(user.isAdmin?"":"-"+own)+(course.source?"":"&id=not.like.-sf1-book-*");
    const query=user.isAdmin?scope+(n===null?"&id=neq."+teacherId:
      "&or=(id.like."+namespace+pad(n)+"-*,set_name.eq."+encodeURIComponent(claimed)+")"):
      scope;
    const [rows,teacherRows]=await Promise.all([read(query,user.isAdmin),read("id=eq."+teacherId)]);
    if(user!==STATE.user)throw Error("계정이 변경됐어요.");
    if(rows.partial)db.partial=true;
    const teacher=teacherRows[0]?.wrong_words?.[0];
    if(teacherRows.length&&!validTeacher(teacher))throw Error("검토 기록을 불러오지 못했어요.");
    if(!user.isAdmin)for(const id of revisions.keys()){
      if(owns(id)&&belongs(id))revisions.delete(id);
    }
    if(teacher)Object.assign(db,{review:teacher.review,extras:teacher.extras,revision:teacher.revision});
    for(const row of rows){
      const {id,wrong_words}=row||{};
      const data=wrong_words?.[0], l=journal(data);
      if(typeof id==="string"&&!belongs(id))continue;
      if(!l||typeof l.student!=="string"||!validLog(l,course,book)||id!==journalId(l,l.student)){
        if(!user.isAdmin)throw Error("학습 기록 형식을 확인해 주세요.");
        db.partial=true;
        continue;
      }
      if(!lookup.has(l.student))continue;
      const student=lookup.get(l.student);
      if(!user.isAdmin)revisions.set(id,data.revision);
      db.logs[student+":"+l.lesson+":"+l.step]={...l,student};
    }
    if(!user.isAdmin)for(const [id,q] of queues){
      if(belongs(id)&&owns(id))q.stale=false;
    }
    for(const id of unsent){
      const item=JSON.parse(localStorage.getItem(pending+id));
      if(!item)continue;
      const l=journal(item.data),student=lookup.get(l.student);
      if(item.previous!==revisions.get(id)) {
        // Keep a recovery copy but use the newer server journal.
        archive(id,item);
        showToast("다른 기기에서 저장한 최신 기록을 불러왔어요.");
      }else if(student){
        queue(id).latest=item.data.revision;
        db.logs[student+":"+l.lesson+":"+l.step]={...l,student};
      }
    }
    return db;
  }
  async function load(n=1,id="godan",reportOnly=false){
    const user=STATE.user,course=StepBooks.find(id);
    const book=reportOnly&&course.source?{}:await StepBooks.content(course);
    if(!user||user!==STATE.user)throw Error("계정이 변경됐어요.");
    const db=CONFIG.DEMO_MODE?localLoad(course):await syncLoad(n,course,book);
    // Source-based logs carry their own word list, even if the source is later removed.
    const lessons=[...new Set([...Object.keys(book).map(Number),...Object.values(db.logs).map(l=>l.lesson)])].sort((a,b)=>a-b);
    const result={...db,course,book,lessons};
    if(n===null||user.isAdmin||user!==STATE.user)return result;
    for(const [key,l] of Object.entries(db.logs)){
      const r=l.draft;
      if(r?.limit&&Date.now()>=r.deadline){
        StepRules.submit(l,l.lesson,l.step,l.terms||book[l.lesson],db.extras,r.limit*60000,true);
        save(key,l);
      }
    }
    return result;
  }
  // Reviews share a row per book. Reapply just this edit to the latest revision.
  function merge(base,edited,current){
    const review={...current.review},extras={...current.extras};
    for(const [key,value] of Object.entries(edited.review)){
      if(base.review[key]===value)continue;
      if(review[key]!==base.review[key]&&review[key]!==value)return null;
      review[key]=value;
    }
    for(const [key,list] of Object.entries(edited.extras)){
      const old=base.extras[key]||[],now=extras[key]||[];
      const removed=old.filter(x=>!list.includes(x)),added=list.filter(x=>!old.includes(x));
      if(!removed.length&&!added.length)continue;
      if(removed.some(x=>!now.includes(x)))return null;
      extras[key]=[...new Set([...now.filter(x=>!removed.includes(x)),...added])];
    }
    return {review,extras};
  }
  async function teacher(db,base=empty()){
    const user=STATE.user,teacherId=StepBooks.prefix(db.course.id)+"review";
    let current={review:db.review,extras:db.extras,revision:db.revision};
    for(let attempt=0;attempt<4;attempt++){
      if(!user?.isAdmin||user!==STATE.user)throw Error("관리자 로그인이 필요해요.");
      if(CONFIG.DEMO_MODE){localStorage.setItem(demo(db.course.id)+"teacher",JSON.stringify(current));return true;}
      const update={...current,revision:crypto.randomUUID()};
      try{
        await write(teacherId,update,current.revision);
        Object.assign(db,update);
        return true;
      }catch(e){
        if(!(e instanceof Conflict)||!validTeacher(e.saved))throw e;
        const merged=merge(base,db,e.saved);
        if(!merged||attempt===3){
          Object.assign(db,{review:e.saved.review,extras:e.saved.extras,revision:e.saved.revision});
          return false;
        }
        current={...merged,revision:e.saved.revision};
      }
    }
  }
  for(const event of ["online","pagehide"])window.addEventListener(event,()=>{
    if(!CONFIG.DEMO_MODE&&STATE.user&&!STATE.user.isAdmin)
      for(const key of storageKeys(pending))flush(key.slice(pending.length));
  });
  async function loadAll(){
    const results=await Promise.allSettled(StepBooks.list.map(b=>load(null,b.id,true)));
    return results.filter(r=>r.status==="fulfilled").map(r=>r.value);
  }
  return {load,loadAll,save,teacher};
})();
