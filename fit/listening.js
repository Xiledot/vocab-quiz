// Test release on static Pages. The parent owns all credentials, storage and network access.
const FitListening=(()=>{
  const panel=document.getElementById("fit-listening-panel"),route="#listening";
  const enc=new TextEncoder(),dec=new TextDecoder();
  let owner=null,active=null,pending=Promise.resolve();
  const allowed=()=>!!owner&&owner===STATE.user&&!owner.isAdmin&&!CONFIG.DEMO_MODE;
  const current=s=>s===active&&allowed()&&s.owner===owner;
  async function prepare(user,code,verified){
    const requested=location.hash===route;
    if(requested)history.replaceState(null,"",location.pathname+location.search);
    owner=null;
    if(!verified||CONFIG.DEMO_MODE||!user||user.isAdmin||user.code!==code)return false;
    // Same complete test identity as the school preview. A matching suffix isn't enough.
    if(await pronunciationId("school/student/"+code)!=="06118ade51d65d3588e4"||user!==STATE.user)return false;
    owner=user;
    return requested;
  }
  async function derive(code){
    const material=await crypto.subtle.importKey("raw",enc.encode(code),"PBKDF2",false,["deriveKey"]);
    return crypto.subtle.deriveKey({name:"PBKDF2",salt:enc.encode("fit-listening-v1"),hash:"SHA-256",iterations:600000},
      material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  }
  function decode(key,name,bytes){
    return crypto.subtle.decrypt({name:"AES-GCM",iv:bytes.slice(0,12),additionalData:enc.encode(name)},key,bytes.slice(12));
  }
  async function encode(key,name,obj){
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const bytes=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(name)},key,enc.encode(JSON.stringify(obj)));
    return btoa(Array.from([...iv,...new Uint8Array(bytes)],n=>String.fromCharCode(n)).join(""));
  }
  async function unpack(s,name,value){
    return JSON.parse(dec.decode(await decode(s.key,name,Uint8Array.from(atob(value),c=>c.charCodeAt(0)))));
  }
  async function resource(s,name,file){
    const res=await fetch("./listening/"+file,{cache:"no-store",signal:AbortSignal.timeout?.(45000)});
    if(!res.ok||!current(s))throw Error("resource");
    return decode(s.key,name,await res.arrayBuffer());
  }
  function status(s,value){
    if(current(s))s.port.postMessage({type:"saved",status:value});
  }
  // Keep local per-question drafts separate from completed, per-attempt reports.
  async function restore(s){
    const progress={attempts:{}};
    await pending;
    for(const key of Object.keys(localStorage).filter(k=>k.startsWith(s.prefix))){
      const name=key.slice(s.prefix.length);
      try{
        const payload=JSON.parse(localStorage.getItem(key));
        const value=await unpack(s,name.startsWith("attempt_")?"attempt":name,payload.data);
        if(name.startsWith("prog_"))progress[name]=value;
        else if(name==="attempt_"+value.aid){
          progress.attempts[value.aid]=value;
          if(payload.unsent)s.unsent.set(value.aid,payload);
        }
      }catch{ /* A damaged draft does not block opening the other questions. */ }
    }
    return progress;
  }
  async function upload(s,aid,payload){
    if(!allowed()||s.owner!==owner)return;
    const id=s.remote+await pronunciationId(aid);
    const ok=await sbPost("records",{id,student_code:s.student,student_name:"FIT",set_name:"듣기 학습",
      date:new Date().toISOString(),total:0,correct:0,wrong:0,
      wrong_words:[{revision:payload.revision,data:payload.data}]},true);
    if(s.unsent.get(aid)!==payload)return;
    if(ok){
      s.unsent.delete(aid);
      const key=s.prefix+"attempt_"+aid;
      if(JSON.parse(localStorage.getItem(key))?.revision===payload.revision)
        localStorage.setItem(key,JSON.stringify({...payload,unsent:false}));
    }
    status(s,s.unsent.size?"이 기기에만 저장됨":"기록 저장됨");
  }
  function sync(s,aid,payload){
    // Serialize writes for the same report so late responses cannot revert a lookup or replay.
    const work=(s.writes.get(aid)||Promise.resolve()).then(()=>upload(s,aid,payload))
      .catch(()=>status(s,"저장 상태 확인 필요"));
    s.writes.set(aid,work);
  }
  async function pull(s){
    if(s.reading)return;
    s.reading=true;
    try{
      const rows=await WordReview.pages("select=id,wrong_words&id=like."+s.remote+"*");
      const list=[];
      for(const row of rows){
        if(!current(s))return;
        if(!row.id.startsWith(s.remote))continue;
        const record=row.wrong_words?.[0];
        if(!record?.data)continue;
        try{
          const r=await unpack(s,"attempt",record.data);
          if(row.id===s.remote+await pronunciationId(r.aid))list.push(r);
        }catch{}
      }
      if(!current(s))return;
      s.port.postMessage({type:"attempts",list});
      for(const [aid,payload] of s.unsent)sync(s,aid,payload);
    }catch{status(s,"기기 기록");}
    finally{s.reading=false;}
  }
  function persist(s,name,value,aid){
    pending=pending.then(async()=>{
      const data=await encode(s.key,aid?"attempt":name,value);
      const payload={revision:crypto.randomUUID(),data,unsent:!!aid};
      try{localStorage.setItem(s.prefix+name,JSON.stringify(payload));}
      catch{status(s,"기기 저장 실패");}
      if(aid){s.unsent.set(aid,payload);sync(s,aid,payload);}
    }).catch(()=>status(s,"저장 실패"));
  }
  async function receive(s,msg){
    if(!current(s)||!msg)return;
    if(msg.type==="leave")return leave();
    if(msg.type==="refresh")return pull(s);
    if(msg.type==="progress"&&typeof msg.key==="string"&&msg.key.startsWith("prog_")&&s.ids.has(msg.key.slice(5)))
      persist(s,msg.key,msg.value);
    if(msg.type==="attempt"){
      const r=msg.record;
      if(s.ids.has(r?.pid)&&r.aid?.startsWith(r.pid+"_")&&r.end)persist(s,"attempt_"+r.aid,r,r.aid);
    }
    if(msg.type==="audio"&&Object.hasOwn(s.assets,msg.file)){
      try{
        const bytes=await resource(s,msg.file,s.assets[msg.file]);
        if(current(s))s.port.postMessage({type:"audio",file:msg.file,bytes},[bytes]);
      }catch{if(current(s))s.port.postMessage({type:"audio",file:msg.file});}
    }
  }
  async function open(){
    if(!allowed())return FitNav.locked();
    if(active)return;
    const s=active={owner,unsent:new Map(),writes:new Map()};
    await withBusy("듣기 학습",async()=>{
      try{
        s.key=await derive(s.owner.code);
        s.student=await pronunciationId("listening/student/"+s.owner.code);
        s.remote="-sf1-book-listening-v1-"+s.student+"-";
        s.prefix="fit:listening:v1:"+s.student+":";
        const [bytes,progress]=await Promise.all([resource(s,"preview","preview.bin"),restore(s)]);
        if(!current(s))return;
        const {html,files,assets}=JSON.parse(dec.decode(bytes));
        s.assets=assets;
        s.ids=new Set(files["problems/index.json"].sets.flatMap(set=>set.items));
        const frame=document.createElement("iframe"),channel=new MessageChannel();
        frame.title="듣기 학습";
        frame.setAttribute("sandbox","allow-scripts");
        frame.referrerPolicy="no-referrer";
        s.port=channel.port1;
        s.port.onmessage=({data})=>receive(s,data);
        frame.onload=()=>{
          if(!current(s))return;
          frame.contentWindow.postMessage({type:"fit-listening",progress,files},"*",[channel.port2]);
          pull(s);
        };
        frame.srcdoc=html;
        panel.append(frame);
        panel.showModal();
        if(location.hash!==route)history.pushState({fitListening:true},"",route);
      }catch{
        if(current(s)){close();showToast("듣기 학습 로드 실패");}
      }
    });
  }
  function close(){
    active?.port?.close();
    active=null;
    panel.querySelector("iframe")?.remove();
    panel.close();
  }
  function leave(){
    close();
    if(history.state?.fitListening)history.back();
  }
  function reset(){
    owner=null;
    close();
    if(location.hash===route)history.replaceState(null,"",location.pathname+location.search);
  }
  panel.addEventListener("cancel",e=>{e.preventDefault();leave();});
  window.addEventListener("popstate",()=>{
    if(allowed()&&location.hash===route&&history.state?.fitListening)open();
    else close();
  });
  window.addEventListener("online",()=>{if(active?.port&&allowed())pull(active);});
  window.addEventListener("pagehide",()=>{if(active&&allowed())doLogout();});
  return {allowed,prepare,open,reset};
})();
