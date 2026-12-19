// Isolated sentence structure analyzer module. Access is restricted to the verified test account (0202).
// Per-student progress syncs to Supabase `records` under `-sf1-book-structure-v1-*` (isolated from WordFit/StepFit).
const FitStructure=(()=>{
  const panel=document.getElementById("fit-structure-panel"),route="#structure";
  const REMOTE_PREFIX="-sf1-book-structure-v1-";
  let owner=null,active=null;
  const allowed=()=>!!owner&&owner===STATE.user&&!owner.isAdmin&&!CONFIG.DEMO_MODE;
  const current=s=>s===active&&allowed()&&s.owner===owner;

  async function prepare(user,code,verified){
    const requested=location.hash===route;
    if(requested)history.replaceState(null,"",location.pathname+location.search);
    owner=null;
    if(!verified||CONFIG.DEMO_MODE||!user||user.isAdmin||user.code!==code)return false;
    // Same complete test identity verification as FitListening / FitSchool / FitGrammar (0202 only).
    if(await pronunciationId("school/student/"+code)!=="06118ade51d65d3588e4"||user!==STATE.user)return false;
    owner=user;
    return requested;
  }

  async function loadText(url){
    const res=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout?.(15000)});
    if(!res.ok)throw Error("structure-resource:"+url);
    return res.text();
  }

  function readStore(key){
    try{
      const raw=localStorage.getItem(key);
      if(!raw)return {progress:{},free:{text:"",sentences:[],annotations:{},saved:[]}};
      const parsed=JSON.parse(raw);
      return parsed&&typeof parsed==="object"?parsed:{progress:{},free:{text:"",sentences:[],annotations:{},saved:[]}};
    }catch{return {progress:{},free:{text:"",sentences:[],annotations:{},saved:[]}};}
  }

  function saveStore(key,data){
    try{localStorage.setItem(key,JSON.stringify(data));}catch{}
  }

  function sanitizeProgress(raw){
    const out={};
    if(!raw||typeof raw!=="object")return out;
    for(const [sid,rec] of Object.entries(raw)){
      if(!rec||typeof rec!=="object")continue;
      const outcomes=Array.isArray(rec.outcomes)?rec.outcomes.map(v=>v===true?true:v===false?false:null):[];
      const mistakes=Array.isArray(rec.mistakes)?rec.mistakes.slice(0,20).map(m=>({
        tag:String(m?.tag||""),
        prompt:String(m?.prompt||""),
        myAnswer:String(m?.myAnswer||""),
        rightAnswer:String(m?.rightAnswer||"")
      })):[];
      const spans=Array.isArray(rec.spans)?rec.spans.slice(0,25):[];
      const totalQ=Number(rec.totalQ)||outcomes.length;
      const correctQ=Number.isFinite(Number(rec.correctQ))?Number(rec.correctQ):outcomes.filter(Boolean).length;
      if(!rec.completed&&!outcomes.length&&!rec.step)continue;
      out[sid]={
        completed:!!rec.completed,
        step:Number(rec.step)||0,
        outcomes,
        mistakes,
        spans,
        totalQ,
        correctQ,
        updatedAt:String(rec.updatedAt||"")
      };
    }
    return out;
  }

  function summarizeProgress(progress){
    let totalQ=0,correctQ=0,completed=0;
    for(const rec of Object.values(progress||{})){
      if(!rec)continue;
      if(rec.completed)completed++;
      const t=Number(rec.totalQ)||(Array.isArray(rec.outcomes)?rec.outcomes.length:0);
      const c=Number.isFinite(Number(rec.correctQ))?Number(rec.correctQ):(Array.isArray(rec.outcomes)?rec.outcomes.filter(Boolean).length:0);
      totalQ+=t;
      correctQ+=c;
    }
    return {completed,totalQ,correctQ,wrongQ:Math.max(0,totalQ-correctQ)};
  }

  function mergeProgressMaps(localMap,remoteMap,resets){
    const merged={...(localMap||{})};
    const rResets=resets&&typeof resets==="object"?resets:{};
    let remoteAhead=false,localAhead=false;

    for(const [sid,resetAt] of Object.entries(rResets)){
      const l=merged[sid];
      if(l&&String(resetAt)>String(l.updatedAt||"")){
        delete merged[sid];
        remoteAhead=true;
      }
    }
    for(const [sid,r] of Object.entries(remoteMap||{})){
      const l=merged[sid];
      if(!l||String(r.updatedAt||"")>String(l.updatedAt||"")){
        merged[sid]=r;
        remoteAhead=true;
      }
    }
    for(const [sid,l] of Object.entries(merged)){
      const r=(remoteMap||{})[sid];
      const resetAt=rResets[sid]||"";
      if(String(l.updatedAt||"")>String(resetAt)&&(!r||String(l.updatedAt||"")>String(r.updatedAt||""))){
        localAhead=true;
      }
    }
    return {merged,remoteAhead,localAhead};
  }

  function sendStatus(s,status){
    if(current(s))s.port?.postMessage({type:"sync-status",status});
  }

  async function pushRemote(s,progressObj){
    if(typeof sbPost!=="function"||CONFIG.DEMO_MODE||!s.remoteId)return false;
    const clean=sanitizeProgress(progressObj);
    const sum=summarizeProgress(clean);
    const now=new Date().toISOString();
    const row={
      id:s.remoteId,
      student_code:s.student,
      student_name:"FIT",
      set_name:"구조 학습",
      date:now,
      total:sum.totalQ,
      correct:sum.correctQ,
      wrong:sum.wrongQ,
      wrong_words:[{
        version:1,
        revision:typeof crypto?.randomUUID==="function"?crypto.randomUUID():String(Date.now()),
        updatedAt:now,
        completedCount:sum.completed,
        progress:clean,
        resets:s.resets||{}
      }]
    };
    const ok=await sbPost("records",row,true);
    sendStatus(s,ok?"기록 저장됨":"기기 저장됨");
    return ok;
  }

  function queuePush(s,progressObj,immediate=false){
    if(typeof sbPost!=="function"||CONFIG.DEMO_MODE)return;
    s.latestProgress=progressObj;
    clearTimeout(s.pushTimer);
    const run=()=>{
      const snap=s.latestProgress;
      s.latestProgress=null;
      if(!snap)return;
      sendStatus(s,"저장 중...");
      s.writeQueue=(s.writeQueue||Promise.resolve())
        .then(()=>pushRemote(s,snap))
        .catch(()=>sendStatus(s,"기기 저장됨"));
    };
    if(immediate)run();
    else s.pushTimer=setTimeout(run,650);
  }

  async function pullRemote(s){
    if(typeof sbGet!=="function"||CONFIG.DEMO_MODE||!s.remoteId)return;
    try{
      const rows=await sbGet("records","select=id,wrong_words&id=eq."+encodeURIComponent(s.remoteId));
      if(!current(s)||!Array.isArray(rows))return;
      const payload=rows[0]?.wrong_words?.[0];
      if(!payload||typeof payload!=="object"){
        const localProg=sanitizeProgress(s.store?.progress);
        if(Object.keys(localProg).length)queuePush(s,localProg,true);
        return;
      }
      const remoteProg=sanitizeProgress(payload.progress);
      const resets=payload.resets&&typeof payload.resets==="object"?payload.resets:{};
      s.resets=resets;
      const localProg=sanitizeProgress(s.store?.progress);
      const {merged,remoteAhead,localAhead}=mergeProgressMaps(localProg,remoteProg,resets);
      if(remoteAhead){
        s.store.progress=merged;
        saveStore(s.storageKey,s.store);
        if(current(s))s.port?.postMessage({type:"merge-progress",progress:merged,resets});
      }
      if(localAhead){
        queuePush(s,merged,true);
      }else if(Object.keys(merged).length){
        sendStatus(s,"기록 동기화됨");
      }
    }catch{
      sendStatus(s,"기기 저장됨");
    }
  }

  function assemble(template,css,coreJs,appJs){
    const safeCss=css.replace(/<\/style/gi,"<\\/style");
    const safeJs=(coreJs+"\n"+appJs).replace(/<\/script/gi,"<\\/script");
    return template
      .replace("<!-- FIT_STRUCTURE_STYLE -->",()=>"<style>"+safeCss+"</style>")
      .replace("<!-- FIT_STRUCTURE_SCRIPT -->",()=>"<script>"+safeJs+"</script>");
  }

  function receive(s,msg){
    if(!current(s)||!msg)return;
    if(msg.type==="leave")return leave();
    if(msg.type==="save"&&msg.store&&typeof msg.store==="object"){
      s.store=msg.store;
      saveStore(s.storageKey,msg.store);
      queuePush(s,msg.store.progress||{},!!msg.immediate);
    }
  }

  async function open(){
    if(!allowed())return FitNav.locked();
    if(active)return;
    const s=active={owner,resets:{},writeQueue:Promise.resolve()};
    await withBusy("구조 학습",async()=>{
      try{
        const student=await pronunciationId("structure/student/"+s.owner.code);
        s.student=student;
        s.remoteId=REMOTE_PREFIX+student;
        s.storageKey="fit:structure:v1:"+student+":store";
        const [template,css,coreJs,appJs,dataRaw]=await Promise.all([
          loadText("./structure/index.html"),
          loadText("./structure/style.css"),
          loadText("./structure/core.js"),
          loadText("./structure/app.js"),
          loadText("./structure/data/passages.json")
        ]);
        if(!current(s))return;
        const dataset=JSON.parse(dataRaw);
        const store=readStore(s.storageKey);
        s.store=store;
        const frame=document.createElement("iframe");
        const channel=new MessageChannel();
        frame.title="구조 학습";
        frame.setAttribute("sandbox","allow-scripts");
        frame.referrerPolicy="no-referrer";
        s.port=channel.port1;
        s.port.onmessage=({data})=>receive(s,data);
        frame.onload=()=>{
          if(!current(s))return;
          frame.contentWindow.postMessage({type:"fit-structure",dataset,store},"*",[channel.port2]);
          pullRemote(s);
        };
        frame.srcdoc=assemble(template,css,coreJs,appJs);
        panel.append(frame);
        panel.showModal();
        if(location.hash!==route)history.pushState({fitStructure:true},"",route);
      }catch{
        if(current(s)){close();showToast("구조 학습 로드 실패");}
      }
    });
  }

  function close(){
    if(active){
      if(active.pushTimer){
        clearTimeout(active.pushTimer);
        active.pushTimer=null;
        if(active.latestProgress)pushRemote(active,active.latestProgress);
      }
      active.port?.close();
    }
    active=null;
    panel.querySelector("iframe")?.remove();
    if(panel.open)panel.close();
  }

  function leave(){
    close();
    if(history.state?.fitStructure)history.back();
  }

  function reset(){
    owner=null;
    close();
    if(location.hash===route)history.replaceState(null,"",location.pathname+location.search);
  }

  panel.addEventListener("cancel",e=>{e.preventDefault();leave();});
  window.addEventListener("popstate",()=>{
    if(allowed()&&location.hash===route&&history.state?.fitStructure)open();
    else close();
  });
  window.addEventListener("pagehide",()=>{if(active&&allowed())doLogout();});

  return {allowed,prepare,open,reset,REMOTE_PREFIX};
})();
