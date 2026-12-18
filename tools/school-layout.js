// Present the current journal through the workbook's original per-device views.
// None of the studio demo's submission or grading functions are imported.
let workbook,folded=false,reviewOpen=null,passageOpen=false;
const missionNumbers=[0,1,2,3,4,5,6,6,7,7,8];
const ordinal=id=>Number(id.split("-")[1]);
function cardNumber(id){
  const n=ordinal(id);
  if(id.startsWith("1-"))return Math.ceil(n/2);
  if(id.startsWith("2-"))return missionNumbers[n];
  return n;
}
function pageState(){
  const round=review||running(),step=appState.activeStep;
  const ids=round.ids.filter(id=>Math.min(5,bank()[id].step)===step);
  const rows=n=>ids.filter(id=>cardNumber(id)===n);
  const result=id=>testMode&&!review?round.results[id]:round.results[round.ids.indexOf(id)];
  const q=current(),n=q?ordinal(q.id):0;
  const open=review?(reviewOpen??cardNumber(ids[0])):(folded||result(q.id)?0:cardNumber(q.id));
  const phase=review?"mastered":round.errorsOnly?"retry":"pass1";
  const state=i=>({needsRetry:!!review&&rows(i).some(id=>!result(id).ok)});
  const picked=review?[]:draft.selected.map(t=>({...t,origIdx:t.idx}));
  const pool=review?[]:draft.pool;
  const pick=draft.picker;
  const variant=appState.track==="variant";
  const lead=k=>(variant?READING[k]:READING.original).lead.map(p=>p[0]).join(" ");
  const page={ids,rows,result,open};
  if(step===1){
    const sentences={};
    page.sentences=getPreStepData().sentences.map(({en},i)=>{
      const id=i+1,lit=bank()["1-"+(id*2-1)],nat=bank()["1-"+id*2];
      sentences[id]={...state(id),literalDone:!!review,naturalDone:!!review,
        stage:n%2?"literal":"natural",literalPool:pool,naturalPool:pool,selected:picked,activePickerOrigIdx:pick};
      return {id,text:en,literal:lit.tokens,natural:nat.tokens,guide:lit.guide};
    }).filter(s=>rows(s.id).length);
    page.step1={phase,openSentenceId:open,sentences};
  }
  if(step===2){
    const content=structuredClone(getStep2Data()),m=content.missions;
    for(const [i,k] of [[0,"c1"],[1,"c2"],[7,"c10"]]){
      if(variant)m[i].fullPassage.unshift(lead(k));
    }
    if(variant){
      m[2].given=lead("c3")+" "+m[2].given;
      m[3].segments[0]=lead("c4")+" "+m[3].segments[0];
      m[4].opening=lead("c5")+" "+m[4].opening;
      m[5].wordPromptBefore=lead("c6")+" "+m[5].wordPromptBefore;
      m[5].phrasePromptBefore=lead("c7")+" "+m[5].phrasePromptBefore;
      m[6].pairPassage.s1Before=lead("c8")+" "+m[6].pairPassage.s1Before;
      m[6].oddPassageParts.unshift({text:lead("c9")+" "});
    }else{
      m[5].wordPromptAfter+=" "+lead();
      m[5].phrasePromptAfter+=" "+lead();
      m[6].pairPassage.s3After+=" "+lead();
      m[6].oddPassageParts.push({text:" "+lead()});
    }
    page.sentences=getPreStepData().sentences.map((s,i)=>({id:i+1,text:s.en}));
    const missions={};
    for(const item of m)missions[item.id]={...state(item.id),passed:!!review,wrongSlots:[],wrongQIds:[],wrongParts:[]};
    if(!review&&open){
      const ms=missions[open],a=draft.fields||[];
      const choice=i=>a[i]?draft.order[i].indexOf(a[i]):null;
      if(n===1)Object.assign(ms,{answers:a,activeSlot:pick,stepOptions:draft.order});
      if(n===2)ms.answers=Object.fromEntries(m[1].questions.map((v,i)=>[v.id,a[i]||null]));
      if(n===3)ms.selectedOrder=picked.map(t=>t.text);
      if(n===4||n===5)ms.choice=a[0]?digits.indexOf(a[0])+1:null;
      if(open===6){
        ms.wordChoice=ms.phraseChoice=null;
        const type=n===6?"word":"phrase";
        m[5][type+"Options"]=draft.order[0];ms[type+"Choice"]=choice(0);
      }
      if(open===7){
        ms.oddChoice=null;
        if(n===8)["A","B","C"].forEach((k,i)=>{m[6].pairs[k].options=draft.order[i];ms["choice"+k]=a[i];});
        else if(a[0])ms.oddChoice=digits.indexOf(a[0])+1;
      }
      if(n===10){
        [m[7].topicOptions,m[7].summaryAOptions,m[7].summaryBOptions]=draft.order;
        Object.assign(ms,{topicChoice:choice(0),summaryA:a[1]||null,summaryB:a[2]||null});
      }
    }
    content.missions=m.filter(item=>rows(item.id).length);
    page.content=content;
    page.step2={phase:review?phase:"pass1",openMissionId:open,missions,showPassage:passageOpen};
  }
  if(step===3){
    const grammar=structuredClone(getStep3Data());
    READING[appState.track].lead.forEach(([text],i)=>{
      const id=i+6,pointId="extra"+id,item=bank()["3-"+id];
      const [before,after]=text.split(item.key[0]);
      grammar.sentences.push({id,parts:[{text:before},{pointId},{text:after}]});
      grammar.points.push({id:pointId,sentenceId:id,answer:item.key[0],tag:"어법",explanation:item.guide,options:item.fields[0].options});
    });
    grammar.sentences=grammar.sentences.filter(s=>rows(s.id).length);
    grammar.points=grammar.points.filter(p=>rows(p.sentenceId).length);
    const answers={},skippedIds=[];
    grammar.sentences.forEach(s=>{
      const id="3-"+s.id;
      const values=result(id)?.answers??(n===s.id?draft.fields:[]);
      grammar.points.filter(p=>p.sentenceId===s.id).forEach((pt,i)=>{
        pt.index=i;
        if(!review&&n===s.id)pt.options=draft.order[i];
        answers[pt.id]=values[i]||null;
        if(result(id)&&!values[i])skippedIds.push(pt.id);
      });
    });
    page.grammar=grammar;page.step3={answers,skippedIds,phase,activePointId:pick};
  }
  if(step===4){
    const missions={};
    page.writing={missions:ids.map(id=>{
      const i=ordinal(id),item=bank()[id],source=getStep4Data().missions;
      missions[i]={...state(i),passed:!!review,pool,selected:picked,activePickerOrigIdx:pick};
      return {id:i,title:item.title,subtitle:(i===10?source.at(-1):source[i-1]&&i<=5?source[i-1]:source[0]).subtitle,
        korean:item.pairs[0][1],tokens:item.tokens,explanation:item.guide};
    })};
    page.step4={phase,openMissionId:open,missions};
  }
  if(step===5){
    const no=round.group-4;
    const data=structuredClone(getStep5Data().sets[no]);
    const questions={};
    data.questions=data.questions.filter(item=>rows(item.num).length);
    data.questions.forEach(item=>{
      const id=rows(item.num)[0],answer=review?result(id).answers[0]:q.id===id?draft.fields[0]:"";
      const choice=bank()[id].fields[0].options.indexOf(answer);
      questions[item.id]={choice,skipped:choice<0&&(!!review||!!draft.skip),...state(item.num)};
      const extra=lead(""+no+item.num);
      if(item.orderBlocks){
        if(variant)item.givenBox.text=extra+" "+item.givenBox.text;
        else item.orderBlocks.find(b=>b.label==="B").text+=" "+extra;
      }else if(variant)item.passageParts.unshift({text:extra+" "});
      else item.passageParts.push({text:" "+extra});
    });
    page.exam={sets:{[no]:data}};
    page.sets=testMode||past(5).length?[1,2]:[1];
    page.step5={activeSet:no,sets:{1:{},2:{},[no]:{phase:review?"mastered":"pass1",cursor:ids.indexOf(q?.id),questions}}};
  }
  return page;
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
function toggleCard(i){
  if(pending)return;
  if(review){reviewOpen=workbook.open===i?0:i;renderAll();return;}
  if(cardNumber(current().id)===i){folded=!folded;renderAll();return;}
  if(testMode){
    const id=workbook.rows(i).find(k=>!running().results[k]);
    if(!id)return;
    trialNavigate(appState.track,running().step,id);
  }
}
const toggleS1Sentence=toggleCard,toggleS2Mission=toggleCard,toggleS4Mission=toggleCard;
const resetS1Stage=clearAnswer,resetS2Mission=clearAnswer,resetS3All=clearAnswer,resetS4Mission=clearAnswer;
const giveUpS1Sentence=skipAnswer,giveUpS2Mission=skipAnswer,giveUpS4Mission=skipAnswer;
const clickS1Token=pickToken,clickS4Token=pickToken,pickS1Form=pickForm,pickS4Form=pickForm;
const removeS1Selected=removeToken,removeS4Selected=removeToken;
function toggleS2Passage(){if(review){passageOpen=!passageOpen;renderAll();}}
function toggleS2FlowSlot(i){changeDraft(d=>d.picker=d.picker===i?null:i);}
function pickS2FlowOption(i,j){chooseField(i,draft.order[i][j]);}
function selectS2OxAnswer(id,value){chooseField(getStep2Data().missions[1].questions.findIndex(x=>x.id===id),value);}
function pickS2OrderBlock(label){pickToken(0,current().key.indexOf(label));}
function removeS2OrderSlot(i){removeToken(0,i);}
function selectS2InsertSlot(n){chooseField(0,digits[n-1]);}
const selectS2Irrelevant=selectS2InsertSlot,selectS2VocabOdd=selectS2InsertSlot;
function selectS2EngBlank(_,i){chooseField(0,draft.order[0][i]);}
function selectS2VocabPair(k,v){chooseField("ABC".indexOf(k),v);}
function selectS2Topic(i){chooseField(0,draft.order[0][i]);}
function selectS2Summary(k,v){chooseField(k==="A"?1:2,v);}
function getS3TouchedCount(){
  return workbook.ids.reduce((count,id)=>{
    const values=workbook.result(id)?.answers||(id===current()?.id?draft.fields:[]);
    return count+values.filter(Boolean).length;
  },0);
}
function openS3PointPicker(id){
  const pt=workbook.grammar.points.find(p=>p.id===id);
  if(pending)return;
  if(!review&&pt.sentenceId!==ordinal(current().id)){
    if(testMode)trialNavigate(appState.track,3,"3-"+pt.sentenceId);
    return;
  }
  draft.picker=draft.picker===id?null:id;renderAll();
}
function chooseS3Option(id,v){chooseField(workbook.grammar.points.find(pt=>pt.id===id).index,v);}
function skipS3Point(id){chooseS3Option(id,"");}
function switchS5Set(n){
  if(n===workbook.step5.activeSet||!workbook.sets.includes(n))return;
  if(testMode)return trialNavigate(appState.track,n+4);
  if(!review)return;
  const row=past(n+4).at(-1);
  if(row)selectReview(row,5);else startRound(n+4);
}
function selectS5Choice(_,i){chooseField(0,draft.order[0][i]);}
function skipS5Question(){changeDraft(d=>{d.skip=!d.skip;d.fields[0]="";});}
const submitCurrentS5Question=submitAnswer,gradeS3Points=submitAnswer;

function decorateCards(root,step){
  const toggle=step===1?"toggleS1Sentence":"toggleS"+step+"Mission";
  const cards=root.querySelectorAll('[onclick^="'+toggle+'("]');
  cards.forEach(card=>{
    const n=Number(card.getAttribute("onclick").match(/\((\d+)\)/)[1]);
    const ids=workbook.rows(n);
    if(review){
      if(workbook.open===n)appendAnswers(card.lastElementChild,ids);
      return;
    }
    const submitted=ids.every(workbook.result);
    if(submitted||n!==cardNumber(current().id)){
      if(submitted||!testMode){
        card.removeAttribute("onclick");
        card.classList.add("locked-card");
        card.firstElementChild.lastElementChild.textContent=submitted?"답안 제출 완료":"잠김";
      }
      return;
    }
    card.dataset.focus="true";
    if(folded)return;
    const ws=card.lastElementChild;
    // The two halves of missions 6 and 7 now have independent submissions.
    if(step===2){
      if(n===6||n===7)ws.children[ordinal(current().id)%2?1:2].remove();
      if(appState.track==="original"&&[4,5].includes(n)){
        const example=document.createElement("p");
        example.className="reading-example";
        example.textContent=READING.original.lead.map(p=>p[0]).join(" ");
        const check=ws.querySelector('button[onclick^="checkS2"]');
        ws.insertBefore(example,check);
      }
    }
    const submit=ws.querySelector('button[onclick^="checkS2"]')||document.createElement("button");
    if(!submit.parentNode)ws.append(submit);
    submit.removeAttribute("onclick");
    submit.className="wb-submit";
    submit.disabled=false;
    submit.textContent="답 제출";
    submit.onclick=submitAnswer;
    submit.dataset.school="submit";
    ws.querySelectorAll('button[onclick^="removeS"]:not(:disabled)').forEach((el,i)=>{
      el.dataset.place=i;el.classList.add("placed");
    });
  });
}
function decorateGrammar(root){
  const g=workbook.grammar;
  if(review){
    appendAnswers(root,workbook.ids);
    return;
  }
  const grade=root.querySelector('[onclick="gradeS3Points()"]');
  grade.textContent="답 제출";grade.dataset.school="submit";
  const controls=grade.parentNode;
  controls.remove();
  g.sentences.forEach((s,i)=>{
    const row=root.firstElementChild.children[i+1],submitted=workbook.result("3-"+s.id);
    if(submitted){
      row.classList.add("locked-card");
      row.querySelectorAll("button").forEach(el=>el.disabled=true);
      row.insertAdjacentHTML("beforeend",'<p class="submitted-text">답안 제출 완료</p>');
    }else if(ordinal(current().id)===s.id){
      row.dataset.focus="true";
      row.append(controls);
    }else if(!testMode){
      row.classList.add("locked-card");
      row.querySelectorAll("button").forEach(el=>el.disabled=true);
    }
  });
}
function appendAnswers(card,ids){
  for(const id of ids){
    const q=bank()[id],saved=workbook.result(id);
    const pairs=q.pairs.map(([en,ko])=>`<p class="font-en">${tokenizeText(en)}</p><p>${esc(ko)}</p>`).join("");
    card.insertAdjacentHTML("beforeend",`<div class="response"><p>${esc(q.title)}　내 답　${answers(saved.answers)}</p>
      <details><summary>문장별 해석</summary>${pairs}</details></div>`);
  }
}
function renderWorkbook(id,mobile){
  const step=appState.activeStep,root=byId(id);
  const draw=[null,renderStep1ForDevice,renderStep2ForDevice,renderStep3ForDevice,renderStep4ForDevice,renderStep5ForDevice];
  draw[step](id,mobile);
  if(step===5){
    if(review)workbook.ids.forEach((key,i)=>appendAnswers(root.children[i+2],[key]));
    else root.querySelector('[onclick="submitCurrentS5Question()"]').dataset.school="submit";
  }else if(step===3)decorateGrammar(root);
  else decorateCards(root,step);
  if(review)root.insertAdjacentHTML("afterbegin",reviewPanel());
}

const testTools=byId("test-tools");
document.addEventListener("click",event=>{
  if(!testTools.contains(event.target)||event.target.closest("button"))testTools.open=false;
});
document.addEventListener("keydown",e=>{if(e.key==="Escape")testTools.open=false;});
