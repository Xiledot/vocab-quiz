// The preview is unlocked only for this login. Never persist decoded HTML or
// pass a PIN to the embedded document, URL, history state or web storage.
const FitSchool=(()=>{
  const panel=document.getElementById("fit-school-panel");
  const route="#workbook";
  let owner=null,content="",journalKey=null,connection=null;
  const allowed=()=>!!owner&&owner===STATE.user&&!owner.isAdmin&&!!content;

  async function unlock(bytes,code){
    const cryptoKey=await crypto.subtle.importKey("raw",new TextEncoder().encode(code),"PBKDF2",false,["deriveKey"]);
    const key=await crypto.subtle.deriveKey({
      name:"PBKDF2",hash:"SHA-256",iterations:600000,salt:bytes.slice(0,16)
    },cryptoKey,{name:"AES-GCM",length:256},false,["decrypt"]);
    const html=await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes.slice(16,28)},key,bytes.slice(28));
    const storageKey=await crypto.subtle.deriveKey({
      name:"PBKDF2",hash:"SHA-256",iterations:600000,salt:new TextEncoder().encode("fit-school-journal-v1")
    },cryptoKey,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
    return {html:new TextDecoder().decode(html),storageKey};
  }
  async function prepare(user,code,verified){
    const requested=location.hash===route;
    if(requested)history.replaceState(null,"",location.pathname+location.search);
    if(!verified||CONFIG.DEMO_MODE||!user||user!==STATE.user||user.isAdmin||user.code!==code)return;
    try{
      const response=await fetch("./workbook/preview.bin",{cache:"no-store",signal:AbortSignal.timeout?.(10000)});
      if(!response.ok)throw Error("preview");
      const {html,storageKey}=await unlock(await response.arrayBuffer(),code);
      if(STATE.user!==user)return;
      owner=user;
      content=html;
      journalKey=storageKey;
      return requested;
    }catch(e){
      // A different four-digit student account cannot unlock the preview.
      if(e.name!=="OperationError"&&requested)showToast("내신 학습을 불러올 수 없어요. 다시 로그인해 주세요.");
    }
  }
  // Keep this journal separate from word/test reports. No student identity or
  // answer text is sent to storage in the clear. A stale window cannot overwrite a submission.
  async function connect(frame){
    const current=()=>allowed()&&panel.querySelector("iframe")===frame;
    const channel=new MessageChannel(), port=channel.port1;
    const valid=()=>current()&&connection===port;
    connection=port;
    frame.contentWindow.postMessage("fit-school","*",[channel.port2]);
    try{
      const student=await pronunciationId("school/student/"+owner.code);
      const id="-sf1-book-school-v1-"+student;
      const rows=await sbGet("records","select=wrong_words&id=eq."+id);
      if(!Array.isArray(rows))throw Error();
      const rec=rows[0]?.wrong_words?.[0];
      let revision=rec?.revision, journal={rounds:[]};
      if(rows.length){
        if(!revision||!rec.data)throw Error();
        const bytes=Uint8Array.from(atob(rec.data),c=>c.charCodeAt(0));
        const result=await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes.slice(0,12)},journalKey,bytes.slice(12));
        journal=JSON.parse(new TextDecoder().decode(result));
        if(!Array.isArray(journal.rounds))throw Error();
      }
      if(!valid())return;
      let busy=false;
      port.onmessage=async({data})=>{
        if(!valid()||busy||!data?.rounds)return;
        busy=true;
        try{
          const iv=crypto.getRandomValues(new Uint8Array(12));
          const bytes=await crypto.subtle.encrypt({name:"AES-GCM",iv},journalKey,new TextEncoder().encode(JSON.stringify(data)));
          const encoded=btoa(Array.from([...iv,...new Uint8Array(bytes)],b=>String.fromCharCode(b)).join(""));
          const next=crypto.randomUUID();
          const payload={revision:next,data:encoded};
          const row={id,student_code:student,student_name:"FIT",set_name:"내신 학습",
            date:new Date().toISOString(),total:0,correct:0,wrong:0,wrong_words:[payload]};
          if(!valid())return;
          const match=revision?"&id=eq."+id+"&wrong_words->0->>revision=eq."+revision:"";
          const response=await fetch(CONFIG.SUPABASE_URL+"/rest/v1/records?select=id"+match,{
            method:revision?"PATCH":"POST",headers:{apikey:CONFIG.SUPABASE_KEY,
              Authorization:"Bearer "+CONFIG.SUPABASE_KEY,"Content-Type":"application/json",Prefer:"return=representation"},
            body:JSON.stringify(row),signal:AbortSignal.timeout?.(15000),keepalive:encoded.length<48000
          });
          if(!response.ok||(await response.json())[0]?.id!==id)throw Error();
          revision=next;
          changes?.postMessage("updated");
          if(valid())port.postMessage("saved");
        }catch{if(valid())port.postMessage("error");}
        finally{busy=false;}
      };
      // Only a verified full student identity may enable the test controls.
      // Never take this flag from saved progress or from the iframe.
      port.postMessage({...journal,testAccount:student==="06118ade51d65d3588e4"});
    }catch{if(valid())port.postMessage("error");}
  }
  // Invalidate stale PRE-STEP and review screens in other tabs of this browser.
  const changes=typeof BroadcastChannel==="function"?new BroadcastChannel("fit-school-v1"):null;
  if(changes)changes.onmessage=()=>{if(panel.open&&allowed())leave();};
  function open(){
    if(!allowed())return FitNav.locked();
    if(panel.open)return;
    const frame=document.createElement("iframe");
    frame.title="내신 학습";
    frame.setAttribute("sandbox","allow-scripts");
    frame.referrerPolicy="no-referrer";
    frame.onload=()=>{if(allowed()&&panel.querySelector("iframe")===frame)connect(frame);};
    frame.srcdoc=content;
    panel.append(frame);
    panel.showModal();
    if(location.hash!==route)history.pushState({fitSchool:true},"",route);
  }
  function close(){
    connection?.close();connection=null;
    panel.querySelector("iframe")?.remove();
    panel.close();
  }
  function leave(){
    close();
    if(history.state?.fitSchool)history.back();
  }
  function reset(){
    owner=null;content="";journalKey=null;
    close();
    if(location.hash===route)history.replaceState(null,"",location.pathname+location.search);
  }
  panel.querySelector("button").onclick=leave;
  panel.addEventListener("cancel",e=>{e.preventDefault();leave();});
  window.addEventListener("popstate",()=>{
    if(allowed()&&location.hash===route&&history.state?.fitSchool)open();
    else close();
  });
  window.addEventListener("pagehide",()=>{if(owner&&panel.open)doLogout();});
  return {allowed,prepare,open,reset};
})();
