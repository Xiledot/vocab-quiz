// Isolated sentence structure analyzer module. Access is restricted to the verified test account (0202).
const FitStructure=(()=>{
  const panel=document.getElementById("fit-structure-panel"),route="#structure";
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
      saveStore(s.storageKey,msg.store);
    }
  }

  async function open(){
    if(!allowed())return FitNav.locked();
    if(active)return;
    const s=active={owner};
    await withBusy("구조 학습",async()=>{
      try{
        const student=await pronunciationId("structure/student/"+s.owner.code);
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
    active?.port?.close();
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

  return {allowed,prepare,open,reset};
})();
