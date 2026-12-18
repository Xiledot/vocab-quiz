// The frame has no storage or API credentials. It receives one validated revision over a port.
let lesson,workbook,folded=false,reviewOpen=null,passageOpen=false;
const testTools=document.getElementById("test-tools");
const ordinal=id=>Number(id.split("-")[1]),cardNumber=ordinal;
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
  if(testMode)return trialAction("submit");
  save(SchoolFlow.submit(db,bank(),current().id,SchoolTrial.values(draft),Date.now()));
}
function skipAnswer(){clearAnswer();submitAnswer();}
function chooseField(i,value){
  changeDraft(d=>{d.fields[i]=value;d.picker=null;d.skip=false;});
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
    const token=d.pool.find(t=>t.origIdx===idx);
    d.selected.push({idx,text:token.options[i]});d.picker=null;
  });
}
function removeToken(_,i){changeDraft(d=>d.selected.splice(i,1));}
function exercise(q){
  const placed=draft.selected.map((t,i)=>`<button class="sq-btn placed" data-place="${i}" onclick="removeToken(0,${i})">${esc(t.text)}</button>`).join("");
  const pool=draft.pool?.map(t=>{
    const i=t.origIdx,used=draft.selected.some(x=>x.idx===i);
    return `<button class="sq-btn ${draft.picker===i?"on":""}" ${used?"disabled":""} onclick="pickToken(0,${i})">${esc(t.fixed||t.base)}</button>`;
  }).join("");
  const picker=draft.pool?.find(t=>t.origIdx===draft.picker);
  const input=q.tokens?`<div class="sq-row placed-row">${placed}</div><div class="sq-row">${pool}</div>
    ${picker?'<div class="sq-row">'+picker.options.map((s,i)=>`<button class="sq-btn" onclick="pickForm(0,${picker.origIdx},${i})">${esc(s)}</button>`).join("")+'</div>':""}`:
    q.fields.map((f,i)=>`<fieldset><legend>${esc(f.label||"")}</legend><div class="sq-row">
      ${draft.order[i].map((s,j)=>`<button class="sq-btn ${draft.fields[i]===s?"on":""}" onclick="chooseField(${i},draft.order[${i}][${j}])">${esc(s)}</button>`).join("")}</div></fieldset>`).join("");
  let n=0;
  const prompt=q.step===3?q.stem.replace(/_{2,}/g,()=>draft.fields[n++]||"____"):q.stem;
  return `<article data-focus class="sq-card task"><h2>${esc(q.title)}</h2><div class="reading">${esc(prompt)}</div>
    ${input}<div class="sq-row"><button class="sq-btn" onclick="clearAnswer()">초기화</button>
    <button class="sq-btn" onclick="skipAnswer()">모르겠어요</button>
    <button class="sq-btn primary" onclick="submitAnswer()">답 제출</button></div></article>`;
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
function renderWorkbook(id){
  const r=review||running(),root=byId(id);
  const sets=review?.group>=5?[5,6].map(g=>past(g).length?button("set:"+g,names[g],g===review.group?"on":""):"").join(""):"";
  root.innerHTML=(review?reviewPanel()+'<div class="sq-row">'+sets+'</div>':"")+workbook.ids.map(k=>{
    const q=bank()[k],v=workbook.result(k);
    if(review)return solution(q,v);
    if(v)return `<div class="closed-task"><b>${esc(q.title)}</b><small>답안 제출 완료</small></div>`;
    if(k===current().id)return exercise(q);
    return `<button class="closed-task" ${testMode?'onclick="trialNavigate(appState.track,'+q.step+',this.dataset.key)"':"disabled"} data-key="${k}">${esc(q.title)}</button>`;
  }).join("");
}
