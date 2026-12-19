const FitNav=(()=>{
  const icons={
    plan:"M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M7 3v4m10-4v4M3 10h18m-13 5 3 3 5-5",
    vocab:"M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5Q16 3 12 6v14",
    listen:"M3 15v-3a9 9 0 0 1 18 0v3M3 14q0-2 2-2h2v8H5q-2 0-2-2zm18 0q0-2-2-2h-2v8h2q2 0 2-2z",
    school:"M2 9l10-5 10 5-10 5zM6 11v6q6 5 12 0v-6m4-2v8",
    grammar:"M4 6h16M4 12h10M4 18h7m6-4 3 3 5-5",
    structure:"M8 4H5v16h3m8-16h3v16h-3M9 9h6M9 15h4",
    words:"M5 3h14v18H6a2 2 0 0 1-2-2V5q0-2 2-2M4 19q0-2 2-2h13M8 7h7m-7 4h4",
    workbook:"M4 3h16v18H4zM8 3v18M2 8h4m-4 8h4m5-4 2 2 4-5",
    wrong:"M4 20l4-1L21 6l-3-3L5 16zM14 7l3 3M3 4l6 6m-6 0 6-6m4 16h8"
  };
  const icon=k=>`<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" aria-hidden="true"><path d="${icons[k]}"/></svg>`;
  function menu(sub=false){
    const items=sub?[["words","단어장 학습"],["workbook","단어 워크북"],["wrong","나의 오답 단어장"]]:
      [["plan","학습 계획표",true],["vocab","단어 학습"],["listen","듣기 학습",!FitListening.allowed()],["school","내신 학습",!(FitSchool.allowed()||PassageStore.assigned())],["grammar","어법 학습",!(typeof FitGrammar!=="undefined"&&FitGrammar.allowed())],["structure","구조 학습",!(typeof FitStructure!=="undefined"&&FitStructure.allowed())]];
    return `<main class="fit-hub"><header>${sub?'<button class="fit-back" data-act="menu" aria-label="처음으로">‹</button>':'<b class="fit-logo">FIT</b>'}
      ${sub?'<h1>단어 학습</h1>':`<strong>${escapeHtml(STATE.user.name)}</strong>`}
      <button class="fit-exit" data-act="exit">나가기</button></header>
      <div>${items.map(([k,t,locked])=>`<button class="fit-tile fit-${k}" data-act="${locked?"locked":k}" ${locked?'aria-label="'+t+' 구현 예정"':""}>
      <i>${icon(k)}</i><b>${t}</b><span aria-hidden="true">${locked?"🔒":"›"}</span></button>`).join("")}</div></main>`;
  }
  function locked(){
    StepFit.dialog('<h2 class="fit-lock">🔒 추후 구현 예정입니다.</h2><button class="sf-primary" data-act="close">확인</button>');
    document.querySelector("#sf-sheet .sf-eyebrow").textContent="FIT";
  }
  const labels={dashboard:"대시보드",students:"학생 관리",plan:"학습 계획표",records:"학습 기록",review:"참작 관리",wordsets:"단어장 관리",stepfit:"단어 워크북",worksheets:"워크시트",examples:"예문 관리",audio:"발음 관리",listen:"듣기 관리",school:"내신 관리",structure:"구조 학습 기록",settings:"설정"};
  const groups={"학습 운영":["dashboard","students","plan","records","review"],"단어 학습":["wordsets","stepfit","worksheets","examples","audio"],"다른 학습":["listen","school","structure"]};
  const sidebar=document.querySelector(".admin-sidebar");
  const nav=sidebar.querySelector(".admin-tabs");
  const entry=k=>`<button class="admin-tab" data-tab="${k}" data-title="${labels[k]}">${labels[k]}${["plan","listen"].includes(k)?"　🔒":k==="review"?'<span id="fit-pending"></span>':""}</button>`;
  nav.innerHTML=Object.entries(groups).map(([label,keys])=>`<details open><summary>${label}</summary>${keys.map(entry).join("")}</details>`).join("")+entry("settings");
  function toggle(on){
    sidebar.classList.toggle("fit-open",on);
    document.getElementById("fit-menu").setAttribute("aria-expanded",String(on));
  }
  document.getElementById("fit-menu").onclick=()=>toggle(!sidebar.classList.contains("fit-open"));
  document.getElementById("fit-shade").onclick=()=>toggle(false);
  document.addEventListener("keydown",e=>{if(e.key==="Escape")toggle(false);});
  nav.onclick=e=>{const b=e.target.closest("[data-tab]");if(b)open(b.dataset.tab);};
  let stamp,checking=false;
  function open(name,arg){
    stamp=null;
    toggle(false);
    if(["plan","listen"].includes(name))return locked();
    const b=nav.querySelector('[data-tab="'+name+'"]');
    if(!b||!STATE.user?.isAdmin)return;
    const group=b.closest("details");
    if(group)group.open=true;
    window.stopVoicePreview?.();
    nav.querySelectorAll("[data-tab]").forEach(t=>t.classList.toggle("active",t===b));
    const target=name==="review"?"records":name;
    document.querySelectorAll(".admin-content > div").forEach(el=>el.style.display=el.id==="admin-"+target?"block":"none");
    document.getElementById("admin-current-title").textContent=labels[name];
    window.scrollTo(0,0);
    switch(name){
      case "dashboard":return FitAdmin.dashboard();
      case "students":return FitAdmin.students(arg);
      case "records":return LearningHistory.open(false,arg);
      case "review":return LearningHistory.open(false,{review:true});
      case "wordsets":return renderAdminWordsets();
      case "school":return PassageLibrary.admin();
      case "structure":return FitStructureAdmin.open();
      case "stepfit":return StepFit.admin();
      case "worksheets":return Materials.worksheets(arg);
      case "examples":return Materials.examples(arg);
      case "audio":return renderAdminAudio();
      case "settings":return renderAdminSettings();
    }
  }
  function canRefresh(root){
    return STATE.user?.isAdmin&&!document.hidden&&root.style.display==="block"&&!root.inert
      &&!document.querySelector("dialog[open]")&&!root.querySelector("details[open],input:focus,textarea:focus,select:focus");
  }
  async function refresh(){
    const user=STATE.user,tab=nav.querySelector(".admin-tab.active")?.dataset.tab;
    if(checking||!user?.isAdmin||!["dashboard","students","review","records","stepfit"].includes(tab))return;
    const root=document.getElementById("admin-"+(tab==="review"?"records":tab));
    if(!canRefresh(root))return;
    checking=true;
    try{
      // After a successful refresh, skip answer sheets until a record changes.
      let version=null;
      try{
        const rows=await WordReview.pages("select=id,date,correct,wrong,step:wrong_words->0->>revision,quiz:wrong_words->0->>wfRevision&id=not.like.-wf1-extra-*&id=not.like.-wf1-class-*");
        version=JSON.stringify([tab,Activity.day(new Date()),rows]);
      }catch{} // A full read can still recover individual books.
      if(user!==STATE.user||!canRefresh(root)||tab!==nav.querySelector(".admin-tab.active")?.dataset.tab)return;
      if(version&&version===stamp&&!root.querySelector("[data-stale],[data-retry]"))return;
      const ok=await (tab==="stepfit"?StepFit.admin(true):
        tab==="review"||tab==="records"?LearningHistory.open(true,{},true):FitAdmin.dashboard(true,tab==="students"));
      if(user===STATE.user&&canRefresh(root))stamp=ok?version:null;
    }finally{checking=false;}
  }
  setInterval(refresh,30000);
  document.addEventListener("visibilitychange",refresh);
  window.addEventListener("online",refresh);
  function reset(){stamp=null;toggle(false);}
  return {menu,locked,open,toggle,canRefresh,reset};
})();
