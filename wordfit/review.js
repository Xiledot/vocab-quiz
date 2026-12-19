// Keep the original attempt and the teacher's decision in the same record.
// Legacy wrong_words entries stay readable without any data migration.
const WordReview=(()=>{
  const esc=v=>escapeHtml(String(v??""));
  const key=w=>JSON.stringify([String(w.word).toLowerCase().trim(),w.meaning]);
  const extras=new Map();
  const pendingId="-wf1-practice-",extraId="-wf1-extra-";
  const hidden=id=>String(id).startsWith("-wf1-")||String(id).startsWith("-sf1-");
  function pack(rec){
    const meta={};
    if(rec.claims?.length)meta.wf=rec.claims;
    if(rec.metrics)meta.wfMetrics=rec.metrics;
    return Object.keys(meta).length?[meta,...rec.wrongWords]:rec.wrongWords||[];
  }
  function unpack(row){
    const list=Array.isArray(row.wrong_words)?row.wrong_words:[];
    const claims=list[0]?.wf,metrics=list[0]?.wfMetrics;
    return {metrics,claims:Array.isArray(claims)?claims:[],wrongWords:Array.isArray(claims)||metrics?list.slice(1):list};
  }
  async function pages(query,allowPartial=false){
    const rows=[];
    for(let offset=0;;offset+=200){
      const batch=await sbGet("records",query+"&order=id.desc&limit=200&offset="+offset);
      if(!batch&&allowPartial&&rows.length){rows.partial=true;return rows;}
      if(!batch)throw Error("참작 기록을 불러오지 못했어요.");
      rows.push(...batch);
      if(CONFIG.DEMO_MODE||batch.length<200)return rows;
    }
  }
  async function loadExtras(){
    const data=await pages("select=id,wrong_words&id=like."+extraId+"*");
    extras.clear();
    for(const row of data){
      if(!String(row.id).startsWith(extraId))continue;
      const w=row.wrong_words[0];
      if(!w?.attempt)continue;
      if(!extras.has(key(w)))extras.set(key(w),[]);
      extras.get(key(w)).push(w.attempt);
    }
  }
  const isExtra=(w,a)=>!!a&&(extras.get(key(w))||[]).some(v=>normalizeCrazyMeaning(v)===normalizeCrazyMeaning(a));
  const isRight=(w,a)=>!!a&&(getCrazyAcceptedMeanings(w).includes(normalizeCrazyMeaning(a))||isExtra(w,a));
  const item=(w,index,attempt,mode)=>({word:w.word,meaning:w.meaning,lecture:w.lecture||"",index,attempt,mode});
  function gradeCards(words,rec,answers=[]){
    const grades=new Map();
    for(const w of rec.wrongWords){
      const i=w.index??words.findIndex(x=>masteryWordKey(x)===masteryWordKey(w));
      grades.set(i,w);
    }
    for(const w of rec.claims||[])grades.set(w.index,w);
    return `<section class="sf wf-review"><h2>정답 확인</h2>
      ${words.map((word,i)=>{
        const w=grades.get(i), a=w?.attempt??answers[i]?.answer;
        const credited=w?.credited,extra=answers[i]?.extra;
        const tag=credited?"참작 인정":w?a?"오답":"미입력":extra?"추가 정답":"정답";
        const color=credited?"credit":w?"wrong":extra?"extra":"base";
        return `<article class="sf-panel sf-answer ${!w||credited?"sf-correct":"sf-incorrect"}">
          <div class="sf-line"><b>${i+1}. ${esc(word.word)}</b><span class="sf-badge sf-${color}">${tag}</span></div>
          ${w||a?`<p class="sf-${color}">내 답　${esc(a||"미입력")}</p>`:""}
          <p class="sf-base">정답　${esc(word.meaning)}</p>
          ${w&&a?`<button class="sf-secondary" data-wf-claim="${i}" aria-pressed="${!!credited}">${credited?"참작 취소":"참작하기"}</button>`:""}
        </article>`;
      }).join("")}</section>`;
  }
  function toggle(rec,i){
    const claims=rec.claims||[],old=claims.find(w=>w.index===i);
    const w=old||rec.wrongWords.find(w=>w.index===i);
    if(!w?.attempt||w.decision)return null;
    const next={...rec,claims:claims.filter(x=>x.index!==i),wrongWords:rec.wrongWords.filter(x=>x.index!==i)};
    if(old)next.wrongWords.push({...w,credited:false});else next.claims.push({...w,credited:true});
    next.wrong=next.wrongWords.length;
    next.correct=next.total-next.wrong;
    return next;
  }
  function bindResult(el,rec,typing){
    el.querySelectorAll("[data-wf-claim]").forEach(btn=>btn.onclick=async()=>{
      const i=+btn.dataset.wfClaim,next=toggle(rec,i);
      if(!next)return;
      const word=[...rec.wrongWords,...rec.claims||[]].find(w=>w.index===i);
      const y=window.scrollY;
      await withBusy("참작 저장 중…",async()=>{
        let current;
        if(!CONFIG.DEMO_MODE){
          const fresh=await sbGet("records","select=*&id=eq."+encodeURIComponent(rec.id));
          current=fresh?.[0];
          if(!current||current.student_code!==STATE.user?.code||unpack(current).claims.some(c=>c.decision)
            ||JSON.stringify(unpack(current).claims.map(identity))!==JSON.stringify((rec.claims||[]).map(identity))){
            showToast("선생님 검토 여부를 확인한 후 다시 시도하세요.");return;
          }
        }
        if(!await saveRecord(next,current)){showToast("저장에 실패했어요. 다시 시도하세요.");return;}
        Object.assign(rec,next);
        const state=typing?STATE.crazy:STATE.quiz;
        state.correct=next.correct;
        state.wrongList=next.wrongWords;
        if(typing){
          state.answers[i].isCorrect=next.claims.some(c=>c.index===i);
          renderCrazyTypingResult(rec);
        }else renderResult(rec);
        window.scrollTo(0,y);
        await updateWrong(rec.studentCode,word,!word.credited);
      });
    });
  }
  async function updateWrong(code,w,remove){
    const mine=STATE.user?.code===code;
    let ok;
    if(remove){
      const existing=STATE.wrongWords.find(x=>x.word===w.word&&x.meaning===w.meaning);
      if(!mine||!existing||w.wasWrong)return;
      ok=await sbDelete("wrong_words",{student_code:code,word:w.word,meaning:w.meaning,date:existing.date});
    }else{
      ok=await sbPost("wrong_words",{student_code:code,word:w.word,meaning:w.meaning,lecture:w.lecture||"",date:new Date().toLocaleString("ko-KR")},true);
    }
    if(!ok)showToast("오답 단어장 동기화에 실패했어요.");
    if(mine)await loadWrongWords(true);
    return ok;
  }

  async function savePractice(name,claims){
    if(!claims.length)return true;
    return sbPost("records",{id:pendingId+crypto.randomUUID(),student_code:STATE.user.code,student_name:STATE.user.name,
      set_name:name,total:claims.length,correct:claims.length,wrong:0,wrong_words:[{wf:claims}],date:new Date().toLocaleString("ko-KR")});
  }
  function practiceButton(){
    return `<button type="button" class="wf-claim" onpointerdown="event.preventDefault()" onclick="WordReview.practice(this)">참작하기</button>`;
  }
  async function practice(btn){
    const s=STATE.mastery,typing=s.phase==="typing";
    const mode=typing?"typing":s.masteryStrategy==="typing"?"easy":s.masteryStrategy;
    const word=typing?s.typingWords[s.typingIndex]:s.queue[0];
    const answer=typing?s.typingFeedback?.answer:mode==="basic"?s.basicChoices[s.basicFeedback?.index]?.meaning:"X 자가 채점";
    if(!word||!answer||btn.disabled)return;
    btn.disabled=true;
    const claim={...item(word,0,answer,mode),credited:true};
    const name="학습 · "+studyModeLabel(mode)+" · "+s.setName;
    const ok=await withBusy("참작 저장 중…",()=>savePractice(name,[claim]));
    if(!ok){btn.disabled=false;showToast("저장에 실패했어요. 다시 시도하세요.");return;}
    if(typing?s.typingRound===1:s.phase==="study"&&!s.initialStudySeenKeys.includes(masteryWordKey(word)))s.firstCredits++;
    showToast("참작으로 인정했어요. 선생님이 확인할 수 있어요.");
    if(typing){
      s.typingWrongWords=s.typingWrongWords.filter(w=>masteryWordKey(w)!==masteryWordKey(word));
      s.typingCorrect++;s.typingFeedback.isCorrect=true;
      Object.assign(s.typingAnswers.at(-1),{isCorrect:true,credited:true});advanceMasteryTypingPractice();
    }else{
      if(mode==="basic"){s.basicFeedback.isCorrect=true;advanceMasteryBasic();}
      else if(mode==="paper")markMasteryPaper(true);
      else markMasteryWord(true);
    }
  }

  // A final check must resolve claims before its wrong-answer loop starts.
  function finalReview(){
    const m=STATE.mastery,rec=m.wfCheck,el=document.getElementById("mastery-content");
    delete el.dataset.typingLayout;
    setMobileTypingMode(false);window.endTestSound?.();
    el.innerHTML=`<div class="sf"><section class="sf-hero"><div class="sf-eyebrow">학습　최종 점검</div>
      <h1>${rec.correct} / ${rec.total}</h1>오답 ${rec.wrong}개　참작 ${rec.claims.length}개</section></div>
      ${gradeCards(rec.words,rec)}
      <div class="sf sf-bottom"><button class="sf-primary" id="wf-proceed">${rec.wrong?"오답 복습하기":"학습 완료"}</button></div>`;
    el.querySelectorAll("[data-wf-claim]").forEach(btn=>btn.onclick=()=>{
      const y=window.scrollY;
      m.wfCheck=toggle(rec,+btn.dataset.wfClaim);
      saveMasteryDraft();finalReview();window.scrollTo(0,y);
    });
    byId("wf-proceed").onclick=async()=>{
      if(rec.wrong&&rec.claims.length){
        const ok=await withBusy("참작 저장 중…",()=>savePractice("학습 · 중간 점검 · "+m.setName,rec.claims));
        if(!ok){showToast("저장하지 못했어요. 다시 시도하세요.");return;}
      }
      m.wfCredits=rec.wrong?[]:rec.claims;
      m.wfCheck=null;
      Object.assign(STATE.quiz,{words:rec.words,wrongList:rec.wrongWords,correct:rec.correct,context:"mastery"});
      await finishMasteryQuiz(true);
    };
  }
  const byId=id=>document.getElementById(id);
  function beginCheck(q){
    const m=STATE.mastery;
    m.wfCheck={words:q.words,wrongWords:q.wrongList,claims:[],total:q.words.length,correct:q.correct,wrong:q.wrongList.length};
    m.phase="wf-check";saveMasteryDraft();showScreen("mastery-screen");renderMastery();
  }
  let adminRows=[],history=false;
  async function admin(){
    const root=byId("admin-wfreview");
    root.innerHTML='<div class="spinner"></div>';
    try{
      const rows=await pages("select=*&wrong_words->0->wf=not.is.null");
      if(!STATE.user?.isAdmin)return;
      adminRows=rows.filter(row=>unpack(row).claims.length);
      if(CONFIG.DEMO_MODE)adminRows.reverse();
      drawAdmin();
    }catch(e){root.textContent=e.message;}
  }
  function drawAdmin(){
    const root=byId("admin-wfreview"),cards=[];
    let pending=0;
    adminRows.forEach((row,i)=>unpack(row).claims.forEach((w,j)=>{
      if(!w.decision)pending++;
      if(w.decision&&!history)return;
      const status={accept:"이번만 인정",reject:"오답 처리",add:"정답 추가"}[w.decision]||"검토 전";
      cards.push(`<article class="sf-panel">
        <div class="sf-line"><strong>${esc(row.student_name)}</strong><span class="sf-badge sf-${w.decision==="reject"?"wrong":"credit"}">${status}</span></div>
        <small>${esc(row.set_name)}  ${esc(row.date)}</small>
        <h2>${esc(w.word)}</h2><p class="sf-base">정답　${esc(w.meaning)}</p>
        <p class="sf-credit">학생 답　${esc(w.attempt)}</p>
        ${w.decision?"":`<div class="wf-controls" data-row="${i}" data-claim="${j}">
          <button class="sf-secondary" data-decision="accept">이번만 인정</button>
          ${w.mode==="typing"?'<button class="sf-secondary" data-decision="add">정답으로 추가</button>':""}
          <button class="sf-secondary" data-decision="reject">오답 처리</button></div>`}
        </article>`);
    }));
    root.innerHTML=`<div class="admin-page-head"><div><div class="admin-page-title">단어장 참작</div>
      <p class="admin-page-desc">미검토 ${pending}건　오답 처리하면 점수와 오답 단어장에 반영돼요.</p></div>
      <button class="sf-secondary" onclick="WordReview.admin()">새로고침</button></div>
      <div class="sf-pills"><button id="wf-history" aria-pressed="${history}">${history?"미검토만 보기":"처리 내역 포함"}</button></div>
      <div class="sf-groups wf-review">${cards.join("")||'<p class="sf-note">확인할 참작이 없어요.</p>'}</div>`;
    byId("wf-history").onclick=()=>{history=!history;drawAdmin();};
    root.querySelectorAll("[data-decision]").forEach(btn=>btn.onclick=async()=>{
      const {row,claim}=btn.parentNode.dataset;
      if(await decide(adminRows[row],claim,btn.dataset.decision))drawAdmin();
    });
  }
  const identity=w=>[w.index,w.word,w.meaning,w.attempt,w.mode,w.lecture];
  // Old records have no revision. The first writer claims that version atomically.
  async function patch(current,changes){
    if(CONFIG.DEMO_MODE)return sbPatch("records",{id:current.id},changes);
    const revision=current.wrong_words?.[0]?.wfRevision;
    const meta=changes.wrong_words[0];
    if(meta?.wf||meta?.wfMetrics)meta.wfRevision=crypto.randomUUID();
    const query="id=eq."+encodeURIComponent(current.id)+"&correct=eq."+Number(current.correct)
      +"&wrong_words->0->>wfRevision="+(revision?"eq."+encodeURIComponent(revision):"is.null");
    const res=await fetch(CONFIG.SUPABASE_URL+"/rest/v1/records?select=id&"+query,{
      method:"PATCH",headers:{apikey:CONFIG.SUPABASE_KEY,Authorization:"Bearer "+CONFIG.SUPABASE_KEY,
        "Content-Type":"application/json",Prefer:"return=representation"},
      body:JSON.stringify(changes)
    });
    if(!res.ok)throw Error("검토 저장 실패");
    return (await res.json())[0]?.id===current.id;
  }
  async function decide(saved,claim,decision){
    const user=STATE.user,original=unpack(saved).claims[claim];
    if(!user?.isAdmin||!original||original.decision||!["accept","add","reject"].includes(decision))return;
    const practice=String(saved.id).startsWith(pendingId);
    if(decision==="reject"&&!confirm("오답 처리하고 학생의 오답 단어장에 넣을까요?"))return;
    const value=decision==="add"?prompt("같은 단어와 뜻에 추가할 정답을 확인하세요.",original.attempt)?.trim():"";
    if(decision==="add"&&!normalizeCrazyMeaning(value))return;
    return withBusy("검토 저장 중…",async()=>{
      for(let attempt=0;attempt<=3;attempt++){
        const fresh=await sbGet("records","select=*&id=eq."+encodeURIComponent(saved.id));
        if(user!==STATE.user)return;
        if(!fresh)throw Error("검토 조회 실패");
        const current=fresh.find(r=>r.id===saved.id);
        if(!current)return "removed";
        const rec=unpack(structuredClone(current));
        const w=rec.claims.find(c=>JSON.stringify(identity(c))===JSON.stringify(identity(original)));
        if(!w||w.decision||attempt===3){
          Object.assign(saved,current);
          return "changed";
        }
        w.decision=decision;
        const changes={};
        if(decision==="reject"){
          w.credited=false;
          rec.wrongWords.push({...w});
          changes.correct=Math.max(0,current.correct-1);
          changes.wrong=current.total-changes.correct;
          if(!practice&&/^\[(?:정규 )?학습/.test(current.set_name))changes.set_name=current.set_name.replace(/최종 점검 \d+\//,"최종 점검 "+changes.correct+"/");
        }
        changes.wrong_words=pack(rec);
        if(!await patch(current,changes))continue;
        Object.assign(saved,current,changes);
        if(decision==="add"){
          const id=extraId+await pronunciationId(key(w)+normalizeCrazyMeaning(value));
          const ok=await sbPost("records",{id,student_code:"WORD-FIT",student_name:"WORD FIT",set_name:"WORD FIT · 추가 정답",
            total:0,correct:0,wrong:0,date:new Date().toISOString(),wrong_words:[{word:w.word,meaning:w.meaning,attempt:value}]},true);
          if(!ok){showToast("참작은 저장됐지만 추가 정답 등록에 실패했어요.");return "partial";}
        }
        if(decision==="reject"&&!await updateWrong(saved.student_code,w,false))return "partial";
        return "saved";
      }
    });
  }
  return {hidden,pack,unpack,pages,decide,patch,item,loadExtras,isRight,isExtra,gradeCards,bindResult,practiceButton,practice,beginCheck,finalReview,admin};
})();
