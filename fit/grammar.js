// Isolated grammar preview module. Access is restricted to the verified test account (0202).
const FitGrammar=(()=>{
  const panel=document.getElementById("fit-grammar-panel"),route="#grammar";
  let owner=null,active=null;
  const allowed=()=>!!owner&&owner===STATE.user&&!owner.isAdmin&&!CONFIG.DEMO_MODE;
  const current=s=>s===active&&allowed()&&s.owner===owner;

  async function prepare(user,code,verified){
    const requested=location.hash===route;
    if(requested)history.replaceState(null,"",location.pathname+location.search);
    owner=null;
    if(!verified||CONFIG.DEMO_MODE||!user||user.isAdmin||user.code!==code)return false;
    // Same complete test identity verification as FitListening / FitSchool (0202 only).
    if(await pronunciationId("school/student/"+code)!=="06118ade51d65d3588e4"||user!==STATE.user)return false;
    owner=user;
    return requested;
  }

  async function loadText(url){
    const res=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout?.(15000)});
    if(!res.ok)throw Error("grammar-resource:"+url);
    return res.text();
  }

  function readProgress(key){
    try{
      const raw=localStorage.getItem(key);
      if(!raw)return {tracks:{}};
      const parsed=JSON.parse(raw);
      return parsed&&typeof parsed==="object"?parsed:{tracks:{}};
    }catch{return {tracks:{}};}
  }

  function saveProgress(key,data){
    try{localStorage.setItem(key,JSON.stringify(data));}catch{}
  }

  function assemble(template,css,coreJs,appJs){
    const safeCss=css.replace(/<\/style/gi,"<\\/style");
    const safeJs=(coreJs+"\n"+appJs).replace(/<\/script/gi,"<\\/script");
    return template
      .replace("<!-- FIT_GRAMMAR_STYLE -->",()=>"<style>"+safeCss+"</style>")
      .replace("<!-- FIT_GRAMMAR_SCRIPT -->",()=>"<script>"+safeJs+"</script>");
  }

  function receive(s,msg){
    if(!current(s)||!msg)return;
    if(msg.type==="leave")return leave();
    if(msg.type==="save"&&msg.progress&&typeof msg.progress==="object"){
      saveProgress(s.storageKey,msg.progress);
    }
  }

  async function open(){
    if(!allowed())return FitNav.locked();
    if(active)return;
    const s=active={owner};
    await withBusy("어법 학습",async()=>{
      try{
        const student=await pronunciationId("grammar/student/"+s.owner.code);
        s.storageKey="fit:grammar:v1:"+student+":progress";
        const [template,css,coreJs,appJs,unitRaw]=await Promise.all([
          loadText("./grammar/index.html"),
          loadText("./grammar/style.css"),
          loadText("./grammar/core.js"),
          loadText("./grammar/app.js"),
          loadText("./grammar/data/pattern5.json")
        ]);
        if(!current(s))return;
        const unit=JSON.parse(unitRaw);
        const progress=readProgress(s.storageKey);
        const frame=document.createElement("iframe");
        const channel=new MessageChannel();
        frame.title="어법 학습";
        frame.setAttribute("sandbox","allow-scripts");
        frame.referrerPolicy="no-referrer";
        s.port=channel.port1;
        s.port.onmessage=({data})=>receive(s,data);
        frame.onload=()=>{
          if(!current(s))return;
          frame.contentWindow.postMessage({type:"fit-grammar",unit,progress},"*",[channel.port2]);
        };
        frame.srcdoc=assemble(template,css,coreJs,appJs);
        panel.append(frame);
        panel.showModal();
        if(location.hash!==route)history.pushState({fitGrammar:true},"",route);
      }catch{
        if(current(s)){close();showToast("어법 학습 로드 실패");}
      }
    });
  }

  function close(){
    active?.port?.close();
    active=null;
    panel.querySelector("iframe")?.remove();
    if(panel.open)panel.close();
  }

  function leave(){
    close();
    if(history.state?.fitGrammar)history.back();
  }

  function reset(){
    owner=null;
    close();
    if(location.hash===route)history.replaceState(null,"",location.pathname+location.search);
  }

  panel.addEventListener("cancel",e=>{e.preventDefault();leave();});
  window.addEventListener("popstate",()=>{
    if(allowed()&&location.hash===route&&history.state?.fitGrammar)open();
    else close();
  });
  window.addEventListener("pagehide",()=>{if(active&&allowed())doLogout();});

  return {allowed,prepare,open,reset};
})();
