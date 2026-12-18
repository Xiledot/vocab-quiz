const bankByTrack={original:schoolBank("original"),variant:schoolBank("variant")};
const byId=id=>document.getElementById(id);
const names=["","해석","내용","어법","서술형","1세트","2세트"];
const tracks={original:"원문",variant:"변형"};
const fmt=ms=>[Math.floor(ms/60000),Math.floor(ms/1000)%60].map(n=>String(n).padStart(2,"0")).join(":");
let db,port,pending,review=null,reviewStep=0,draft,drag;
const bank=()=>bankByTrack[appState.track];
const running=()=>db&&SchoolFlow.active(db);
const past=group=>SchoolFlow.history(db,appState.track,group);
const current=()=>{const r=running();return r&&bank()[r.ids[r.results.length]];};
const esc=s=>String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const answers=a=>a.map(t=>esc(t||"미응답")).join(" ")||"미응답";
function failed(){
  const modal=byId("save-error");
  if(!modal.open)modal.showModal();
}
function save(next){
  if(!next||pending)return;
  pending={...next,words:[...appState.savedWords]};
  document.body.classList.add("saving");
  port.postMessage(pending);
}
window.addEventListener("message",event=>{
  if(event.source!==parent||event.data!=="fit-school"||port||!event.ports[0])return;
  port=event.ports[0];
  port.onmessage=({data})=>{
    if(data==="error")return failed();
    if(!db&&data.rounds){
      byId("studio-header").removeAttribute("hidden");
      db=data;
      appState.savedWords=new Set(db.words||[]);
      renderVocabLists();
      byId("studio-workspace").removeAttribute("hidden");
      if(running())resume();
      else goHome();
    }else if(data==="saved"&&pending){
      const finished=SchoolFlow.active(db);
      db=pending;pending=null;
      document.body.classList.remove("saving");
      if(running())resume();
      else selectReview(db.rounds.at(-1),finished?.group===1?1:5);
    }
  };
});
function fresh(){
  appState.drawMode=false;
  syncDrawUI();clearDrawing();closeWordPopover();closeVocabSheet();
  drag=null;
  window.scrollTo(0,0);
}
function resume(){
  fresh();review=null;
  const r=running();
  appState.track=r.track;
  const q=current();
  appState.activeStep=Math.min(5,q.step);
  draft={selected:[],picker:null,fields:q.fields?.map(()=>""),order:q.fields?.map(f=>f.shuffle?shuffleArray(f.options):f.options),
    pool:q.tokens?buildShuffledTokenPool(q.tokens):null};
  renderAll();
}
function goHome(){
  if(!db||pending||running())return;
  fresh();review=null;appState.activeStep=0;
  renderAll();
}
function enterTrack(key){
  if(!db||pending||running())return;
  fresh();appState.track=key;
  const last=db.rounds.filter(r=>r.track===key).at(-1);
  if(last)return selectReview(last,last.group===1?1:5);
  review=null;appState.activeStep="pre";appState.preLineByLine=false;
  renderAll();
}
function selectReview(r,step){
  if(pending||running()||!r||!db.rounds.includes(r))return;
  if(r.group===1&&!r.ids.some(id=>bank()[id].step===step))step=bank()[r.ids[0]].step;
  fresh();review=r;reviewStep=step;appState.activeStep=step;
  renderAll();
}
function switchStep(step){
  if(pending||!db||running())return;
  if(appState.activeStep==="pre"){
    if(step===1)byId("begin-study").showModal();
    return;
  }
  if(!review||step==="pre")return;
  if(step===5&&!past(5).length)return startRound(5);
  const group=step===5?5:1;
  selectReview((review.group===1)===(group===1)?review:past(group).at(-1),step);
}
function startRound(group,wrong=false){
  if(pending||running())return;
  if(!review&&(appState.activeStep!=="pre"||group!==1||!byId("begin-study").open))return;
  byId("begin-study").close();
  save(SchoolFlow.begin(db,appState.track,group,bank(),Date.now(),wrong?review:null));
}
function isVocabUnlocked(){return !running()&&(!!review||appState.activeStep==="pre");}
function tick(){
  if(!running())return;
  const totals=SchoolFlow.times(running(),bank(),Date.now());
  document.querySelectorAll(".run-clock").forEach(el=>el.textContent=fmt(totals[current().step]));
}
const button=(action,label,style="")=>`<button type="button" class="sq-btn ${style}" data-school="${action}">${label}</button>`;
function tokenBox(){
  const chosen=draft.selected.map(({text},i)=>`<button type="button" class="sq-btn placed" data-place="${i}" data-school="remove:${i}">${esc(text)}</button>`).join("");
  const available=draft.pool.filter(t=>!draft.selected.some(s=>s.idx===t.origIdx)).map(t=>
    button("pick:"+t.origIdx,esc(t.fixed||t.base)+(t.options?" ▾":""),t.origIdx===draft.picker?"on":"")).join("");
  const picker=draft.pool.find(t=>t.origIdx===draft.picker);
  return `<div class="sq-row arrange">${chosen}</div><div class="sq-row">${available}</div>`+
    (picker?'<div class="sq-row forms">'+picker.options.map((v,i)=>button("form:"+i,esc(v))).join("")+'</div>':"");
}
function question(q){
  const body=q.tokens?tokenBox():q.fields.map((f,i)=>
    `<fieldset><legend>${f.label}</legend><div class="sq-row">${draft.order[i].map((v,j)=>button("choose:"+i+":"+j,esc(v),v===draft.fields[i]?"on":"")).join("")}</div></fieldset>`).join("");
  return `<article class="sq-card"><h2>${q.title}</h2>${q.stem}${body}</article>
    <div class="sq-actions">${button("submit","답 제출","primary")}</div>`;
}
function reviewPanel(){
  const r=review, rows=past(r.group), times=SchoolFlow.times(r,bank()), score=r.results.filter(v=>v.ok).length;
  const step=r.group===1?reviewStep:r.group;
  const sets=r.group===1||!past(6).length?"":'<div class="sq-row">'+[5,6].filter(g=>past(g).length).map(g=>button("set:"+g,names[g],g===r.group?"on":"")).join("")+"</div>";
  const selector=rows.map((row,i)=>`<option value="${i}" ${row===r?"selected":""}>${row.number}회차 ${row.errorsOnly?"오답":"전체"}　${new Date(row.start).toLocaleDateString("ko-KR")}</option>`).join("");
  const scores=Object.entries(times).map(([n,ms])=>{
    const results=r.results.filter((res,i)=>bank()[r.ids[i]].step===+n);
    if(+n>=5)return `<b>${fmt(ms)}</b>`;
    return button("part:"+n,`${names[n]} ${results.filter(x=>x.ok).length}/${results.length}<br>${fmt(ms)}`,+n===step?"on":"");
  }).join("");
  const next=r.group===1?button("exam","문제풀이","primary"):r.group===5&&!past(6).length?button("start:6","2세트 시작","primary"):"";
  let html=`<section class="sq-card">${sets}<div class="sq-row"><h2>정답 확인　${score}/${r.ids.length}</h2><select aria-label="회차">${selector}</select></div>
    <div class="sq-row results">${scores}</div><div class="sq-row">${button("start:"+r.group,"다시 풀기")}${score<r.ids.length?button("retry","오답만 풀기"):""}${next}</div></section>`;
  r.ids.forEach((id,i)=>{
    const q=bank()[id],res=r.results[i];
    if(q.step!==step)return;
    const pairHtml=q.pairs.map(([en,ko])=>`<p class="reading">${tokenizeText(en)}</p><p>${ko}</p>`).join("");
    const detail=q.fields?q.fields.map((f,j)=>`<div><b>${f.label}</b><p>내 답　${answers([res.answers[j]])}</p><p class="solution">정답　${esc(f.answer)}</p></div>`).join(""):`<p>내 답　${answers(res.answers)}</p><p class="solution">정답　${answers(q.key)}</p>`;
    html+=`<article class="sq-card ${res.ok?"right":"wrong"}"><h2>${res.ok?"정답":"오답"}　${q.title}</h2>
      ${q.step===2||q.step>=5?"<details><summary>문제 보기</summary>"+q.stem+"</details>":q.stem}
      ${detail}<div class="guide">${q.guide}</div>
      <details ${q.pairs.length===1?"open":""}><summary>문장별 해석</summary>${pairHtml}</details></article>`;
  });
  return html;
}
function renderReading(id,mobile){
  renderPreStepForDevice(id,mobile);
  const intro=READING[appState.track]?.easy;
  if(typeof intro!=="string"||!intro.trim())return;
  const card=document.createElement("section");
  card.className="sq-card easy";
  card.textContent=intro;
  byId(id).prepend(card);
}
function renderAll(){
  if(!db)return;
  const step=appState.activeStep,run=running();
  updateStepHeaderUI();
  const active=!!run;
  const clock=byId("study-time");
  clock.className=active?"run-clock":"hidden";
  byId("tab-home").hidden=active;
  ["tab-home","track-original","track-variant"].forEach(id=>byId(id).disabled=active);
  byId("tab-step-pre").disabled=step!=="pre";
  for(let i=1;i<=5;i++){
    const enabled=step==="pre"?i===1:review&&(i===5||review.group!==1||review.ids.some(id=>bank()[id].step===i));
    byId("tab-step"+i).disabled=active||!enabled;
  }
  byId("saved-list").hidden=!isVocabUnlocked();
  const content=active?question(current()):review?reviewPanel():"";
  for(const mode of ["tablet","mobile"]){
    const mobile=mode==="mobile",id=mode+"-content",get=s=>byId(mode+"-"+s);
    if(step===0)renderHomeForDevice(id,mobile);
    else if(step==="pre")renderReading(id,mobile);
    else{
      byId(id).innerHTML=content;
      const phase=get("phase-badge");
      phase.className="hidden";
      get("step-badge").textContent=step===5?names[run?.group||review.group]:"STEP "+step;
      get("header-title").textContent=step===5?"문제풀이":names[step];
      get("progress-row").classList.toggle("hidden",!active);
      if(active){
        const ids=run.ids.filter(id=>bank()[id].step===current().step), n=ids.indexOf(current().id)+1;
        get("progress-bar").style.width=(100*n/ids.length)+"%";
        get("progress-text").textContent=n+" / "+ids.length;
      }
    }
  }
  tick(); requestAnimationFrame(resizeDrawCanvas);
}
document.addEventListener("change",event=>{
  if(review&&event.target.matches(".sq-card select")){
    const row=past(review.group)[+event.target.value];
    selectReview(row,Math.min(5,bank()[row.ids[0]].step));
  }
});
document.addEventListener("click",event=>{
  const b=event.target.closest("[data-school]");
  if(!b||pending||!db)return;
  const [act,x,y]=b.dataset.school.split(":"),i=Number(x),j=Number(y);
  if(act==="begin")return startRound(1);
  if(review){
    if(act==="part"&&i<5)return selectReview(review,i);
    if(act==="set")return selectReview(past(i).at(-1),5);
    if(act==="exam")return switchStep(5);
    if(act==="retry")return startRound(review.group,true);
    if(act==="start")return startRound(i);
    return;
  }
  const q=current();
  if(!q)return;
  if(act==="submit"){
    if(drag)return;
    const values=q.tokens?draft.selected.map(t=>t.text):draft.fields;
    return save(SchoolFlow.submit(db,bank(),q.id,values,Date.now()));
  }
  if(act==="choose")draft.fields[i]=draft.order[i][j];
  else if(act==="pick"){
    const t=draft.pool.find(t=>t.origIdx===i);
    if(t.fixed){draft.selected.push({idx:i,text:t.fixed});draft.picker=null;}
    else draft.picker=draft.picker===i?null:i;
  }else if(act==="form"){
    const t=draft.pool.find(t=>t.origIdx===draft.picker);
    draft.selected.push({idx:t.origIdx,text:t.options[i]});draft.picker=null;
  }else if(act==="remove")draft.selected.splice(i,1);
  else return;
  renderAll();
});

// Pointer capture keeps a dragged token under a finger even between wrapped rows.
document.addEventListener("pointerdown",e=>{
  const el=e.target.closest("[data-place]");
  if(!el||pending||!running()||!e.isPrimary||e.button!==0)return;
  el.setPointerCapture(e.pointerId);
  drag={el,x:e.clientX,y:e.clientY,from:+el.dataset.place,to:+el.dataset.place,pointer:e.pointerId};
});
document.addEventListener("pointermove",e=>{
  if(!drag||drag.pointer!==e.pointerId)return;
  const {el,x,y}=drag,dx=e.clientX-x,dy=e.clientY-y;
  if(!drag.moved&&Math.hypot(dx,dy)<6)return;
  drag.moved=true;
  el.style.transform="translate("+dx+"px,"+dy+"px)";
  el.classList.add("moving");
  const items=[...el.parentElement.children];
  let best=Infinity;
  for(const item of items){
    item.classList.remove("destination");
    const rect=item.getBoundingClientRect();
    const cx=rect.left+rect.width/2-(item===el?dx:0);
    const cy=rect.top+rect.height/2-(item===el?dy:0);
    const distance=Math.hypot(e.clientX-cx,1.6*(e.clientY-cy));
    if(distance<best){best=distance;drag.to=+item.dataset.place;}
  }
  if(drag.from!==drag.to)items[drag.to].classList.add("destination");
});
function dropToken(e){
  if(!drag||drag.pointer!==e.pointerId)return;
  const {from,to,moved}=drag;
  drag=null;
  if(!moved)return;
  if(e.type==="pointerup"&&!pending)draft.selected.splice(to,0,draft.selected.splice(from,1)[0]);
  renderAll();
}
document.addEventListener("pointerup",dropToken);
document.addEventListener("pointercancel",dropToken);
document.addEventListener("keydown",e=>{
  const el=e.target.closest("[data-place]");
  if(!el||pending||!["ArrowLeft","ArrowRight"].includes(e.key))return;
  e.preventDefault();
  const i=+el.dataset.place,next=i+(e.key==="ArrowLeft"?-1:1),container=el.closest("section");
  if(next<0||next>=draft.selected.length)return;
  draft.selected.splice(next,0,draft.selected.splice(i,1)[0]);
  renderAll();
  container.querySelector('[data-place="'+next+'"]').focus();
});
window.addEventListener("click",e=>{
  if(!byId("word-popover").contains(e.target)&&!e.target.closest(".word-token"))closeWordPopover();
});
window.addEventListener("resize",resizeDrawCanvas);
window.addEventListener("DOMContentLoaded",()=>{
  for(const track of Object.keys(bankByTrack)){
    PRE_STEP_DATA[track].sentences.push(...READING[track].lead.map(([en,ko])=>({en,ko})));
  }
  setupDrawEvents();
  setViewMode(matchMedia("(max-width:640px)").matches?"mobile":"tablet");
  setInterval(tick,500);
});
