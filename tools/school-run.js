const bankByTrack={original:schoolBank("original"),variant:schoolBank("variant")};
const byId=id=>document.getElementById(id);
const names=["","해석","내용","어법","서술형","1세트","2세트"];
const tracks={original:"원문",variant:"변형"};
const fmt=ms=>[Math.floor(ms/60000),Math.floor(ms/1000)%60].map(n=>String(n).padStart(2,"0")).join(":");
let testMode=false,afterSave=null;
let db,port,pending,review=null,reviewStep=0,draft,drag;
const bank=()=>bankByTrack[appState.track];
const running=()=>db&&(testMode?SchoolTrial.current(db):SchoolFlow.active(db));
const past=group=>SchoolFlow.history(db,appState.track,group);
const current=()=>{const r=running();return r&&bank()[testMode?SchoolTrial.idOf(r):r.ids[r.results.length]];};
const esc=s=>String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const answers=a=>a.map(t=>esc(t||"미응답")).join(" ")||"미응답";
function failed(){
  const modal=byId("save-error");
  if(!modal.open)modal.showModal();
}
function save(next,then=null){
  if(!next||pending)return;
  afterSave=then;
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
      const {testAccount,...journal}=data;
      testMode=testAccount===true;
      db=testMode?SchoolTrial.setup(journal,bankByTrack,Date.now()):journal;
      if(testMode){
        const notice=document.createElement("div");
        notice.id="trial-notice";
        notice.textContent="테스트 계정이라 학생용과 기능이 다릅니다.";
        document.body.prepend(notice);
      }
      appState.savedWords=new Set(db.words||[]);
      renderVocabLists();
      byId("studio-workspace").removeAttribute("hidden");
      if(running())resume();
      else goHome();
    }else if(data==="saved"&&pending){
      const finished=running(),then=afterSave;afterSave=null;
      db=pending;pending=null;
      document.body.classList.remove("saving");
      if(then)return then();
      if(running())resume();
      else selectReview(db.rounds.at(-1),finished?.group===1?1:5);
    }
  };
});
// Keep the test controls completely separate from the normal admission and grading rules.
function trialNavigate(track,step,id,retry){
  if(!testMode||pending||!db||drag)return;
  const now=Date.now(),next=SchoolTrial.checkpoint(db,draft,now);
  const other=next.trial.work[SchoolTrial.key(track,step)];
  if(step==="pre"||!step){
    const show=()=>{
      fresh();review=null;draft=null;
      appState.track=track;appState.activeStep=step;appState.preLineByLine=false;
      renderAll();
    };
    if(!running())return show();
    next.trial.open=null;
    return save(next,show);
  }
  const bank=bankByTrack[track],last=SchoolFlow.history(db,track,SchoolTrial.groupOf(step)).at(-1);
  if(other&&!other.ids.some(k=>bank[k].step===step)){
    // An errors-only retry may not contain every step. Show the full earlier review.
    const full=SchoolFlow.history(db,track,1).findLast(row=>!row.errorsOnly);
    if(full)return trialReview(full,step);
    return;
  }
  if(!other&&last&&retry===undefined)return trialReview(last,Math.min(step,5));
  save(SchoolTrial.visit(next,track,step,bank,now,id,retry));
}
function trialReview(row,step){
  if(!testMode||!row||pending)return;
  const next=SchoolTrial.checkpoint(db,draft,Date.now());
  const index=db.rounds.indexOf(row);
  next.trial.open=null;
  const show=()=>{
    appState.track=row.track;
    selectReview(db.rounds[index],step);
  };
  if(running())save(next,show);
  else show();
}
function trialControls(q){
  const r=running(),id=q.id,done=r.results[id];
  const part=r.ids.filter(k=>bank()[k].step===q.step);
  const remaining=part.filter(k=>!r.results[k]);
  const sets=q.step>=5?[5,6].map(g=>button("jump:"+g,names[g],g===q.step?"on":"")).join(""):"";
  const options=part.map((k,i)=>`<option value="${k}" ${id===k?"selected":""}>${i+1}번${r.results[k]?"　제출":""}</option>`).join("");
  const menu=`<div class="trial-bar">${sets}<select aria-label="문항 이동" data-jump>${options}</select>
    ${done?"":button("pause","일시정지")}
    ${past(r.group).length?button("history","기록"):""}</div>`;
  if(r.paused)return `<article class="sq-card trial-pause"><h2>일시정지</h2>
    <p>${tracks[r.track]}　${names[r.step]}　${part.indexOf(id)+1}번</p>
    <div class="sq-row">${button("resume","이어하기","primary")}${button("back-pre","지문으로")}${button("back-home","학습 선택")}</div></article>`;
  if(done)return menu+`<article class="sq-card"><h2>${q.title}</h2>${q.stem}<p>제출한 답　${answers(done.answers)}</p>
    ${button("next-open","미제출 문제로","primary")}</article>`;
  const ready=remaining.length>1&&remaining.every(k=>{
    const v=k===id?draft:r.drafts[k];
    return v&&SchoolTrial.values(v).filter(Boolean).length===bank()[k].key.length;
  });
  return menu+`<div class="trial-bar auto-fill">${button("fill","정답 채우기")}${remaining.length>1?button("fill-step","단계 전체 채우기"):""}
    ${ready?button("submit-step","단계 제출","primary"):""}</div>`+question(q);
}
function trialAction(act,i){
  const r=running(),track=appState.track;
  if(act==="jump")return trialNavigate(track,i);
  if(act==="history")return trialReview(past(i||r.group).at(-1),r?Math.min(5,r.step):i===1?1:5);
  if(act==="continue"){
    const saved=db.trial.work[SchoolTrial.key(track,i)];
    return trialNavigate(track,saved.step);
  }
  if(!r||drag)return;
  if(act==="back-pre")return trialNavigate(track,"pre");
  if(act==="back-home")return trialNavigate(track,0);
  const now=Date.now(),q=current();
  if(act==="next-open"){
    const id=r.ids.find(k=>!r.results[k]);
    return trialNavigate(track,bank()[id].step,id);
  }
  if(act==="resume")return trialNavigate(track,r.step);
  if(r.paused||r.results[q.id])return;
  if(act==="pause"){
    const next=SchoolTrial.checkpoint(db,draft,now);
    SchoolTrial.current(next).paused=true;
    return save(next);
  }
  if(act==="fill"||act==="fill-step"){
    if(act==="fill-step")for(const id of r.ids){
      if(!r.results[id]&&bank()[id].step===r.step)r.drafts[id]=SchoolTrial.fill(bank()[id]);
    }
    Object.assign(draft,SchoolTrial.fill(q),{picker:null});
    renderAll();
  }
  if(act==="submit"||act==="submit-step"){
    return save(SchoolTrial.submit(SchoolTrial.checkpoint(db,draft,now),bank(),act==="submit-step",now));
  }
}
function trialLinks(){
  const links=[];
  for(const group of [1,5,6]){
    const saved=db.trial.work[SchoolTrial.key(appState.track,group)];
    if(saved)links.push(button("continue:"+group,names[saved.step]+" 이어하기"));
    if(past(group).length)links.push(button("history:"+group,(group===1?"학습":names[group])+" 기록"));
  }
  return links.length?'<div class="trial-bar">'+links.join("")+"</div>":"";
}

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
  if(testMode&&r.drafts[q.id])Object.assign(draft,structuredClone(r.drafts[q.id]));
  renderAll();
}
function goHome(){
  if(testMode)return trialNavigate(appState.track,0);
  if(!db||pending||running())return;
  fresh();review=null;appState.activeStep=0;
  renderAll();
}
function enterTrack(key){
  if(testMode)return trialNavigate(key,"pre");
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
  if(testMode)return trialNavigate(appState.track,step);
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
  if(testMode){
    const id=wrong?review.ids.find((k,i)=>!review.results[i].ok):null;
    return trialNavigate(appState.track,id?bank()[id].step:group,null,wrong?review:null);
  }
  if(pending||running())return;
  if(!review&&(appState.activeStep!=="pre"||group!==1||!byId("begin-study").open))return;
  byId("begin-study").close();
  save(SchoolFlow.begin(db,appState.track,group,bank(),Date.now(),wrong?review:null));
}
function isVocabUnlocked(){return !running()&&(!!review||appState.activeStep==="pre");}
function tick(){
  if(!running())return;
  const totals=testMode?SchoolTrial.duration(running(),Date.now()):SchoolFlow.times(running(),bank(),Date.now());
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
  const r=review, rows=past(r.group), times=r.elapsed||SchoolFlow.times(r,bank()), score=r.results.filter(v=>v.ok).length;
  const step=r.group===1?reviewStep:r.group;
  const sets=testMode&&r.group!==1?'<div class="sq-row">'+[5,6].map(g=>button("jump:"+g,names[g],g===r.group?"on":"")).join("")+"</div>":r.group===1||!past(6).length?"":'<div class="sq-row">'+[5,6].filter(g=>past(g).length).map(g=>button("set:"+g,names[g],g===r.group?"on":"")).join("")+"</div>";
  const selector=rows.map((row,i)=>`<option value="${i}" ${row===r?"selected":""}>${row.number}회차 ${row.errorsOnly?"오답":"전체"}　${new Date(row.start).toLocaleDateString("ko-KR")}</option>`).join("");
  const scores=Object.entries(times).map(([n,ms])=>{
    const results=r.results.filter((res,i)=>bank()[r.ids[i]].step===+n);
    if(+n>=5)return `<b>${fmt(ms)}</b>`;
    return button("part:"+n,`${names[n]} ${results.filter(x=>x.ok).length}/${results.length}<br>${fmt(ms)}`,+n===step?"on":"");
  }).join("");
  const next=r.group===1?button("exam","문제풀이","primary"):r.group===5&&!past(6).length?button("start:6","2세트 시작","primary"):"";
  const inProgress=testMode&&db.trial.work[SchoolTrial.key(r.track,r.group)];
  const repeat=inProgress?button("continue:"+r.group,"이어하기"):button("start:"+r.group,"다시 풀기")+(score<r.ids.length?button("retry","오답만 풀기"):"");
  let html=`<section class="sq-card">${sets}<div class="sq-row"><h2>정답 확인　${score}/${r.ids.length}</h2><select aria-label="회차">${selector}</select></div>
    <div class="sq-row results">${scores}</div><div class="sq-row">${repeat}${next}</div></section>`;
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
  if(testMode)byId(id).insertAdjacentHTML("afterbegin",trialLinks());
}
function renderAll(){
  if(!db)return;
  const step=appState.activeStep,run=running();
  updateStepHeaderUI();
  const active=!!run;
  const clock=byId("study-time");
  clock.className=active?"run-clock":"hidden";
  byId("tab-home").hidden=active&&!testMode;
  if(testMode)byId("tab-home").textContent=active?"선택":"학습 선택";
  ["tab-home","track-original","track-variant"].forEach(id=>byId(id).disabled=active&&!testMode);
  byId("tab-step-pre").disabled=!testMode&&step!=="pre";
  for(let i=1;i<=5;i++){
    const enabled=step==="pre"?i===1:review&&(i===5||review.group!==1||review.ids.some(id=>bank()[id].step===i));
    byId("tab-step"+i).disabled=!testMode&&(active||!enabled);
  }
  byId("saved-list").hidden=!isVocabUnlocked();
  const content=active?(testMode?trialControls(current()):question(current())):review?reviewPanel():"";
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
  if(testMode&&running()&&event.target.matches("select[data-jump]")){
    return trialNavigate(appState.track,running().step,event.target.value);
  }
  if(review&&event.target.matches(".sq-card select")){
    const row=past(review.group)[+event.target.value];
    selectReview(row,Math.min(5,bank()[row.ids[0]].step));
  }
});
document.addEventListener("click",event=>{
  const b=event.target.closest("[data-school]");
  if(!b||pending||!db)return;
  const [act,x,y]=b.dataset.school.split(":"),i=Number(x),j=Number(y);
  if(testMode&&["jump","history","continue","back-pre","back-home","next-open","resume","pause","fill","fill-step","submit","submit-step"].includes(act))return trialAction(act,i);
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
  if(!q||testMode&&(running().paused||running().results[q.id]))return;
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
