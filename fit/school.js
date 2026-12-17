// The preview is unlocked only for this login. Never persist decoded HTML or
// pass a PIN to the embedded document, URL, history state or web storage.
const FitSchool=(()=>{
  const panel=document.getElementById("fit-school-panel");
  const route="#workbook";
  let owner=null,content="";
  const allowed=()=>!!owner&&owner===STATE.user&&!owner.isAdmin&&!!content;

  async function unlock(bytes,code){
    const cryptoKey=await crypto.subtle.importKey("raw",new TextEncoder().encode(code),"PBKDF2",false,["deriveKey"]);
    const key=await crypto.subtle.deriveKey({
      name:"PBKDF2",hash:"SHA-256",iterations:600000,salt:bytes.slice(0,16)
    },cryptoKey,{name:"AES-GCM",length:256},false,["decrypt"]);
    const html=await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes.slice(16,28)},key,bytes.slice(28));
    return new TextDecoder().decode(html);
  }
  async function prepare(user,code,verified){
    const requested=location.hash===route;
    if(requested)history.replaceState(null,"",location.pathname+location.search);
    if(!verified||CONFIG.DEMO_MODE||!user||user!==STATE.user||user.isAdmin||user.code!==code)return;
    try{
      const response=await fetch("./workbook/preview.bin",{cache:"no-store",signal:AbortSignal.timeout?.(10000)});
      if(!response.ok)throw Error("preview");
      const html=await unlock(await response.arrayBuffer(),code);
      if(STATE.user!==user)return;
      owner=user;
      content=html;
      return requested;
    }catch(e){
      // A different four-digit student account cannot unlock the preview.
      if(e.name!=="OperationError"&&requested)showToast("내신 학습을 불러올 수 없어요. 다시 로그인해 주세요.");
    }
  }
  function open(){
    if(!allowed())return FitNav.locked();
    if(panel.open)return;
    const frame=document.createElement("iframe");
    frame.title="내신 학습";
    frame.setAttribute("sandbox","allow-scripts");
    frame.referrerPolicy="no-referrer";
    frame.srcdoc=content;
    panel.append(frame);
    panel.showModal();
    if(location.hash!==route)history.pushState({fitSchool:true},"",route);
  }
  function close(){
    panel.querySelector("iframe")?.remove();
    panel.close();
  }
  function leave(){
    close();
    if(history.state?.fitSchool)history.back();
  }
  function reset(){
    owner=null;content="";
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
