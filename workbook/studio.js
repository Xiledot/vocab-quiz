// The frame has no storage or API credentials. It receives one validated revision over a port.
let lesson,workbook,folded=false,reviewOpen=null,passageOpen=false;
const testTools=document.getElementById("test-tools");
const ordinal=id=>Number(id.split("-")[1]);
function cardNumber(id){
  const n=ordinal(id);
  if(id.startsWith("1-"))return Math.ceil(n/2);
  return n;
}
function initLesson(data){
  if(SchoolDocs.validate(data).errors.length)throw Error("잘못된 학습 자료");
  lesson=data;
  for(const [word,value] of Object.entries(data.words)){
    const parts=value.split("|");
    WORD_DICT[SchoolDocs.norm(word)]={pos:parts.length>1?parts.shift().trim():"",meaning:parts.join("|").trim()};
  }
  for(const k of ["original","variant"]){
    const t=data[k];
    if(!t)continue;
    bankByTrack[k]=SchoolDocs.bank(t);
    PRE_STEP_DATA[k]={
      sentences:t.sentences.map(s=>({en:s.en,ko:esc(s.ko)})),
      coreTheme:esc(t.core),
      flow:t.flow.map((v,i)=>({step:i+1,title:esc(v),desc:""}))
    };
    READING[k]={easy:t.easy};
  }
  byId("track-variant").hidden=!data.variant;
}
document.addEventListener("click",e=>{
  if(!testTools.contains(e.target)||e.target.closest("button"))testTools.open=false;
});
function pageState(){
  const r=review||running(),step=review?.group>=5?review.group:review?reviewStep:current().step;
  return {ids:r.ids.filter(k=>bank()[k]?.step===step),
    result:k=>testMode&&!review?r.results[k]:r.results[r.ids.indexOf(k)]};
}
function unlockedDraft(){
  return !pending&&!!current()&&!(testMode&&(running().paused||running().results[current().id]));
}
function changeDraft(update){
  if(!unlockedDraft())return;
  update(draft);renderAll();
}
function clearAnswer(){
  changeDraft(d=>{d.picker=null;d.selected=[];d.fields?.fill("");d.skip=false;});
}
function submitAnswer(){
  if(!unlockedDraft()||drag)return;
  folded=false;
  if(testMode)return trialAction("submit");
  save(SchoolFlow.submit(db,bank(),current().id,SchoolTrial.values(draft),Date.now()));
}
function skipAnswer(){clearAnswer();submitAnswer();}
function chooseField(i,value){
  changeDraft(d=>{d.fields[i]=value;d.picker=null;d.skip=false;});
}
function focusField(i){
  changeDraft(d=>{d.picker=d.picker===i?null:i;});
}
function toggleFoldCard(){
  folded=!folded;renderAll();
}
function pickToken(_,idx){
  changeDraft(d=>{
    const t=d.pool.find(x=>x.origIdx===idx);
    if(!t||d.selected.some(x=>x.idx===idx))return;
    if(t.fixed){d.selected.push({idx,text:t.fixed});d.picker=null;}
    else d.picker=d.picker===idx?null:idx;
  });
}
function pickForm(_,idx,i){
  changeDraft(d=>{
    const token=d.pool.find(x=>x.origIdx===idx);
    d.selected.push({idx,text:token.options[i]});d.picker=null;
  });
}
function removeToken(_,i){changeDraft(d=>d.selected.splice(i,1));}

function tokenWorkspace(q, stageBadge, stageStep, placeholder){
  const placed=draft.selected.map((t,i)=>
    `<button type="button" class="wb-token placed" data-place="${i}" onclick="removeToken(0,${i})">${esc(t.text)}</button>`
  ).join("");
  const pool=draft.pool?.map(t=>{
    const i=t.origIdx,used=draft.selected.some(x=>x.idx===i);
    const hasForm=!t.fixed&&Array.isArray(t.options)&&t.options.length>0;
    const label=esc(t.fixed||t.base)+(hasForm?'<span class="wb-caret">▾</span>':"");
    return `<button type="button" class="wb-token ${draft.picker===i?"on":""}" ${used?"disabled":""} onclick="pickToken(0,${i})">${label}</button>`;
  }).join("")||"";
  const picker=draft.pool?.find(t=>t.origIdx===draft.picker);
  const pickerHtml=picker?`<div class="wb-picker">
    <div class="wb-picker-label">"${esc(picker.base)}"의 알맞은 형태를 고르세요</div>
    <div class="wb-picker-opts">${picker.options.map((s,i)=>
      `<button type="button" class="wb-picker-opt" onclick="pickForm(0,${picker.origIdx},${i})">${esc(s)}</button>`
    ).join("")}</div></div>`:"";
  return `<div class="wb-stage-box">
    <div class="wb-stage-bar">
      <div class="wb-stage-left">
        <span class="wb-stage-pill${stageStep==="2/2"?" is-nat":""}">${esc(stageBadge)}</span>
        ${stageStep?`<span class="wb-stage-step">${esc(stageStep)}</span>`:""}
      </div>
      <div class="wb-stage-tools">
        <button type="button" class="wb-tool-btn" onclick="clearAnswer()">초기화</button>
        <button type="button" class="wb-tool-btn warn" onclick="skipAnswer()">😅 모르겠어요</button>
      </div>
    </div>
    <div class="placed-row">${placed||`<span class="placed-placeholder">${esc(placeholder)}</span>`}</div>
    <div class="wb-pool">${pool}</div>
    ${pickerHtml}
  </div>`;
}

function grammarExercise(q, num){
  let n=0;
  const activeIdx=typeof draft.picker==="number"?draft.picker:-1;
  const sentHtml=esc(q.stem).replace(/_{2,}/g,()=>{
    const idx=n++;
    const val=draft.fields[idx]||"";
    const cls=activeIdx===idx?"active":val?"filled":"";
    const lbl=q.fields[idx]?.label||"";
    return `<button type="button" class="wb-blank-btn ${cls}" onclick="focusField(${idx})">${val?esc(val):(lbl?esc(lbl)+" ____":"____")}</button>`;
  });
  const fieldsHtml=q.fields.map((f,i)=>`<fieldset class="wb-field">
    ${f.label?`<legend>${esc(f.label)} 어법 선택</legend>`:""}
    <div class="wb-choice-row">${draft.order[i].map((s,j)=>
      `<button type="button" class="wb-choice-btn ${draft.fields[i]===s?"on":""}" onclick="chooseField(${i},draft.order[${i}][${j}])">${esc(s)}</button>`
    ).join("")}</div></fieldset>`).join("");
  return `<article data-focus class="wb-card">
    <div class="wb-card-head">
      <div class="wb-card-title"><span class="wb-num">${num}</span><h2>${esc(q.title)}</h2></div>
      <div class="wb-stage-tools">
        <button type="button" class="wb-tool-btn" onclick="clearAnswer()">초기화</button>
        <button type="button" class="wb-tool-btn warn" onclick="skipAnswer()">😅 모르겠어요</button>
      </div>
    </div>
    <div class="wb-grammar-sent">${sentHtml}</div>
    <div class="wb-fields">${fieldsHtml}</div>
    <button type="button" class="wb-submit-full" onclick="submitAnswer()">답 제출</button>
  </article>`;
}

function exercise(q){
  const num=cardNumber(q.id);
  if(q.step===1){
    const isLit=ordinal(q.id)%2===1;
    const badge=isLit?"1단계 / 직역 (영어 어순)":"2단계 / 의역 (자연스럽게)";
    const stepFrac=isLit?"1/2":"2/2";
    return `<article data-focus class="wb-card">
      <div class="wb-card-head">
        <div class="wb-card-title"><span class="wb-num">${num}</span><h2>문장 ${num}</h2></div>
        <button type="button" class="wb-fold" onclick="toggleFoldCard()">${folded?"펼치기 ▼":"접기 ▲"}</button>
      </div>
      <div class="wb-sentence">${esc(q.stem)}</div>
      ${folded?"":tokenWorkspace(q,badge,stepFrac,"아래 블록을 순서대로 눌러 문장을 조립하세요.")}
      ${folded?"":`<button type="button" class="wb-submit-full" onclick="submitAnswer()">답 제출</button>`}
    </article>`;
  }
  if(q.step===3)return grammarExercise(q,num);
  if(q.step===4){
    return `<article data-focus class="wb-card">
      <div class="wb-card-head">
        <div class="wb-card-title"><span class="wb-num">${num}</span><h2>${esc(q.title)}</h2></div>
      </div>
      <div class="wb-ko-prompt">${esc(q.stem)}</div>
      ${tokenWorkspace(q,"영문 어순 배열","","아래 블록을 순서대로 눌러 영문장을 조립하세요.")}
      <button type="button" class="wb-submit-full" onclick="submitAnswer()">답 제출</button>
    </article>`;
  }
  // STEP 2 (content) & STEP 5/6 (sets)
  const bodyHtml=q.tokens
    ? tokenWorkspace(q,"순서 배열","","아래 블록을 순서대로 눌러 배열하세요.")
    : `<div class="wb-fields">${q.fields.map((f,i)=>`<fieldset class="wb-field">
        ${f.label?`<legend>${esc(f.label)}</legend>`:""}
        <div class="wb-choice-row">${draft.order[i].map((s,j)=>
          `<button type="button" class="wb-choice-btn ${draft.fields[i]===s?"on":""}" onclick="chooseField(${i},draft.order[${i}][${j}])">${esc(s)}</button>`
        ).join("")}</div></fieldset>`).join("")}</div>`;
  return `<article data-focus class="wb-card">
    <div class="wb-card-head">
      <div class="wb-card-title"><span class="wb-num">${num}</span><h2>${esc(q.title)}</h2></div>
      ${q.tokens?"":`<div class="wb-stage-tools">
        <button type="button" class="wb-tool-btn" onclick="clearAnswer()">초기화</button>
        <button type="button" class="wb-tool-btn warn" onclick="skipAnswer()">😅 모르겠어요</button>
      </div>`}
    </div>
    ${q.stem?`<div class="wb-passage">${esc(q.stem)}</div>`:""}
    ${bodyHtml}
    <button type="button" class="wb-submit-full" onclick="submitAnswer()">답 제출</button>
  </article>`;
}

function solution(q,r){
  const text=q.key.map((v,j)=>q.fields&&q.fields[j].label?esc(q.fields[j].label)+"　"+esc(v):esc(v));
  const pairs=q.step===1||q.step===4?"":`<details><summary>문장별 해석</summary>${q.pairs.map(([en,ko])=>`<p class="reading">${esc(en)}</p><p>${esc(ko)}</p>`).join("")}</details>`;
  return `<details class="solution ${r.ok?"right":"wrong"}"><summary>${r.ok?"정답":"오답"}　${esc(q.title)}</summary>
    ${q.step!==4?`<p class="reading">${esc(q.stem)}</p>`:""}
    <p>내 답　${answers(r.answers)}</p><b>${q.step===4?"모범답안":"정답"}</b>
    <p>${text.join(q.fields?"<br>":" ")}</p>${q.step===4?"<p>"+esc(q.stem)+"</p>":""}
    <div class="response">${esc(q.guide)}</div>${pairs}</details>`;
}

function renderStep1Cards(){
  const curId=current()?.id;
  // Group 1-1 & 1-2 under 문장 1, 1-3 & 1-4 under 문장 2, etc.
  const groups=[];
  const map=new Map();
  for(const k of workbook.ids){
    const num=cardNumber(k);
    if(!map.has(num)){const g={num,ids:[]};map.set(num,g);groups.push(g);}
    map.get(num).ids.push(k);
  }
  return groups.map(g=>{
    if(g.ids.includes(curId))return exercise(bank()[curId]);
    const doneCount=g.ids.filter(k=>!!workbook.result(k)).length;
    const allDone=doneCount===g.ids.length;
    const jumpKey=g.ids.find(k=>!workbook.result(k))||g.ids[0];
    const status=allDone?"답안 제출 완료":doneCount>0?`1/2 완료`:testMode?"풀기 ▼":"대기";
    return `<button type="button" class="closed-task${allDone?" is-done":""}" ${testMode&&!allDone?`onclick="trialNavigate(appState.track,1,'${jumpKey}')"`: "disabled"}>
      <span class="closed-task-left"><span class="wb-num ${allDone?"is-done":"is-locked"}">${g.num}</span><span>문장 ${g.num}</span></span>
      <small>${status}</small></button>`;
  }).join("");
}

function renderWorkbook(id){
  const r=review||running(),root=byId(id);
  const sets=review?.group>=5?[5,6].map(g=>past(g).length?button("set:"+g,names[g],g===review.group?"on":""):"").join(""):"";
  const header=review?reviewPanel()+'<div class="sq-row">'+sets+'</div>':"";
  if(!review&&current()?.step===1){
    root.innerHTML=header+renderStep1Cards();
    return;
  }
  root.innerHTML=header+workbook.ids.map(k=>{
    const q=bank()[k],v=workbook.result(k);
    if(review)return solution(q,v);
    const num=cardNumber(k);
    if(v)return `<div class="closed-task is-done"><span class="closed-task-left"><span class="wb-num is-done">${num}</span><span>${esc(q.title)}</span></span><small>답안 제출 완료</small></div>`;
    if(k===current().id)return exercise(q);
    return `<button type="button" class="closed-task" ${testMode?'onclick="trialNavigate(appState.track,'+q.step+',this.dataset.key)"':"disabled"} data-key="${k}">
      <span class="closed-task-left"><span class="wb-num is-locked">${num}</span><span>${esc(q.title)}</span></span>
      <small>${testMode?"풀기 ▼":"대기"}</small></button>`;
  }).join("");
}
