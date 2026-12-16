const StepFit = (() => {
  const R=StepRules, $=id=>document.getElementById(id), root=$("sf-screen"), sheet=$("sf-sheet");
  const names=["","한글 뜻 쓰기","영어 단어 고르기","우리말 뜻 고르기"];
  const prompt=["","우리말 뜻을 하나 이상 입력하세요.","알맞은 영어 단어를 고르세요.","알맞은 우리말 뜻을 고르세요."];
  const num=n=>String(n).padStart(3,"0");
  const esc=value=>escapeHtml(String(value??""));
  const clock=ms=>[Math.floor(ms/60000),Math.floor(ms/1000)%60].map(v=>String(v).padStart(2,"0")).join(":");
  const timeLabel=m=>m?m+"분":"제한 없음";
  const kindLabel={start:"시작",resume:"이어서",retry:"오답",final:"최종",done:"완료"};
  const gradeLabel={base:"기본 정답",extra:"추가 정답",wrong:"오답",credit:"참작 인정",empty:"미입력"};
  const lessonRows=Array.from({length:120},(_,i)=>i+1);
  const steps=[1,2,3];
  const tabs=["전체","진행 중","완료","미완료"];
  let db, lesson=1, step=1, log, key, limit=0, filter=0, sound="auto", lastScroll=0;
  let volumes=new Set(), timer, anchor, elapsedBefore, running=false, epoch=0;
  function sessionKey(n,s) {return STATE.user.code+":"+n+":"+s;}
  function get(n,s) {return db.logs[sessionKey(n,s)];}
  const state=l=>R.status(l,db.review);
  function save(immediate=false){
    log.updated=Date.now();
    db.logs[key]=log;
    try { StepStore.save(key,log,immediate); }
    catch { showToast("진도 저장에 실패했어요. 기기의 저장 공간을 확인하세요."); }
  }
  function top(title,action="menu",label="뒤로"){
    return `<div class="topbar"><button class="sf-back" data-act="${action}" aria-label="${label}">‹</button>
      <span class="topbar-title">${title}</span><button class="btn btn-ghost" data-act="exit">나가기</button></div>`;
  }
  let playback;
  function stopAudio(){
    if(playback){playback.pause();playback=null;}
  }
  async function listen(i){
    stopAudio();
    const clip=playback=new Audio();
    try{
      const url=await clipUrl(terms()[i].word);
      if(clip!==playback)return;
      if(!url)throw Error();
      clip.src=url;
      await clip.play();
    }catch{if(clip===playback)showToast("발음을 재생할 수 없어요.");}
  }
  function screen(inner){
    stopAudio();
    clearInterval(timer);
    running=false;
    if(sheet.open) sheet.close();
    root.innerHTML=inner;
    showScreen("sf-screen");
  }
  function reset(){
    stopAudio();
    clearInterval(timer);
    epoch++; running=false; db=log=null; filter=0; volumes.clear(); lastScroll=0; sound="auto";
    if(sheet.open) sheet.close();
    root.replaceChildren();
    $("admin-stepfit").replaceChildren();
  }
  function menu(){
    screen(`<div class="topbar"><span class="topbar-title">WORD FIT</span><button class="btn btn-ghost" data-act="exit">나가기</button></div>
      <main class="sf-wrap sf-hub">
        <div class="sf-eyebrow">VOCABULARY TRAINING</div>
        <h1>${esc(STATE.user.name.replace(/ 학생$/,""))} 학생,<br>어떤 학습을 할까요?</h1>
        <button class="sf-program" data-act="words">
          <span class="sf-art sf-cards" aria-hidden="true"><i></i><i></i><i>Aa</i></span>
          <span class="sf-brand">WORD <em>FIT</em></span><b>단어 학습과 테스트</b>
          <small>자율 학습 · 정규 학습 · 테스트</small><span class="sf-arrow">→</span>
        </button>
        <button class="sf-program sf-green" data-act="workbook">
          <span class="sf-art sf-stairs" aria-hidden="true"><i>1</i><i>2</i><i>3</i></span>
          <span class="sf-brand">STEP <em>FIT</em></span><b>고단끝 VOCA 워크북</b>
          <small>120과 · 단계별 만점 도전</small><span class="sf-arrow">→</span>
        </button>
        <button class="sf-link" data-act="history">나의 STEP FIT 기록 →</button>
      </main>`);
  }
  async function openBook(history=false){
    const token=++epoch;
    await withBusy("워크북을 펼치는 중…",async()=>{
      try{
        const result=await StepStore.load();
        if(token!==epoch) return;
        db=result;
        const recent=logs()[0];
        if(!volumes.size) volumes.add(recent?Math.floor((recent.lesson-1)/10):0);
        window.loadAudioIndex?.().catch(()=>{});
        if(history) myHistory(); else home();
      }catch(e){showToast(e.message);}
    });
  }
  function logs(){
    return Object.values(db.logs).filter(l=>l.student===STATE.user.code).sort((a,b)=>b.updated-a.updated);
  }
  function home(focus=0){
    for(const l of logs()){
      const r=l.draft;
      if(r?.limit&&Date.now()>=r.deadline){
        R.submit(l,l.lesson,l.step,db.book[l.lesson],db.extras,r.limit*60000,true);
        StepStore.save(sessionKey(l.lesson,l.step),l);
      }
    }
    const statuses=lessonRows.map(n=>steps.map(s=>state(get(n,s)).kind));
    const done=statuses.filter(a=>a.every(k=>k==="done")).length;
    const active=statuses.filter(a=>a.some(k=>k!=="start")&&!a.every(k=>k==="done")).length;
    const recent=logs().find(l=>state(l).kind!=="done");
    const next=statuses.findIndex(a=>a.includes("start"));
    const n=recent?.lesson || (next>=0?next+1:1);
    const s=recent?.step || (next>=0?statuses[next].indexOf("start")+1:1);
    const progress=Math.round(done/120*100);
    screen(top("STEP FIT")+ `<main class="sf-wrap">
      <section class="sf-hero">
        <div class="sf-eyebrow">VOCABULARY WORKBOOK</div>
        <div class="sf-line"><h1>고단끝 VOCA</h1><strong>${progress}%</strong></div>
        <div class="sf-track"><i style="width:${progress}%"></i></div>
        <div class="sf-line"><span>120과 중 ${done}과 완료</span><span>진행 중 ${active}과</span></div>
      </section>
      <button class="sf-panel sf-next" data-act="choose" data-n="${n}" data-s="${s}">
        <span class="sf-eyebrow">${recent?"이어서 학습하기":done===120?"전 과 완료 · 다시 도전":"다음 학습"}</span>
        <b>${num(n)}과 · STEP ${s}</b>
        <small>${names[s]} · ${actionTitle(get(n,s))}</small><span class="sf-arrow">→</span>
      </button>
      <div class="sf-line sf-section"><h2>전체 학습 목록</h2><button class="sf-secondary" data-act="find">과 번호 찾기</button></div>
      <div class="sf-pills">${tabs.map((t,i)=>`<button data-act="filter" data-i="${i}" aria-pressed="${filter===i}">${t}</button>`).join("")}</div>
      <div id="sf-volumes"></div>
      <button class="sf-link" data-act="history">나의 STEP FIT 기록 →</button>
      <button class="sf-link" data-act="workbook">학습 기록 새로고침</button>
    </main>`);
    function row(n){
      const kinds=statuses[n-1], complete=kinds.every(k=>k==="done");
      if((filter===1&&(complete||kinds.every(k=>k==="start")))||(filter===2&&!complete)||(filter===3&&complete)) return "";
      return `<div class="sf-row" id="sf-lesson-${n}"><b>${num(n)}과</b>${kinds.map((k,i)=>
        `<button class="sf-${k}" data-act="choose" data-n="${n}" data-s="${i+1}" aria-label="${n}과 STEP ${i+1} ${kindLabel[k]}">${k==="done"?"✓ ":""}${kindLabel[k]}</button>`).join("")}</div>`;
    }
    $("sf-volumes").innerHTML=Array.from({length:12},(_,v)=>{
      const list=lessonRows.slice(v*10,v*10+10);
      const rows=list.map(row).join("");
      if(!rows) return "";
      const count=list.filter(n=>statuses[n-1].every(k=>k==="done")).length;
      return `<details class="sf-volume" data-v="${v}" ${volumes.has(v)||filter?"open":""}>
        <summary><small>VOL. ${String(v+1).padStart(2,"0")}</small><b>${num(list[0])}–${num(list[9])}과</b><span>${count===10?"✓ ":""}${count}/10</span></summary>
        <div class="sf-row sf-head"><span>과</span><span>STEP 1</span><span>STEP 2</span><span>STEP 3</span></div>${rows}
      </details>`;
    }).join("")||'<p class="sf-note">해당하는 과가 없어요.</p>';
    root.querySelectorAll("details").forEach(el=>el.ontoggle=()=>{if(!filter)volumes[el.open?"add":"delete"](+el.dataset.v)});
    if(focus) {
      const el=$("sf-lesson-"+focus);
      el.classList.add("sf-target");el.scrollIntoView({block:"center"});
    }else window.scrollTo(0,lastScroll);
  }
  function dialog(html){
    sheet.innerHTML=`<div class="sf-line"><div class="sf-eyebrow">STEP FIT</div><button data-act="close" class="sf-x" aria-label="닫기">×</button></div>`+html;
    if(!sheet.open) sheet.showModal();
  }
  function find(){
    dialog(`<h2>과 번호를 입력하세요</h2><output id="sf-code" aria-live="polite"></output>
      <div class="sf-keys">${[1,2,3,4,5,6,7,8,9,"지우기",0,"⌫"].map(v=>`<button data-act="digit" data-digit="${v}">${v}</button>`).join("")}</div>
      <button class="sf-primary" data-act="jump" id="sf-go" disabled>1~120과 중 선택</button>`);
  }
  function digit(value){
    const code=$("sf-code"), btn=$("sf-go");
    if(!code)return;
    let v=code.textContent;
    v=value==="지우기"?"":value==="⌫"?v.slice(0,-1):(v+value).slice(0,3);
    code.textContent=v;btn.disabled=!(+v>0&&+v<=120);
    btn.textContent=btn.disabled?"1~120과 중 선택":num(+v)+"과로 이동";
  }
  function actionTitle(l) {
    if(l?.reviewing)return l.reveal?"채점 결과 보기":"정답 확인";
    const a=state(l);
    return {start:"테스트 시작하기",resume:(l?.draft?.pos+1)+"번부터 이어하기",retry:"오답 "+a.ids.length+"문제 다시 풀기",final:"최종 33문제 도전하기",done:"다시 도전하기"}[a.kind];
  }
  function select(n,s){
    lastScroll=window.scrollY;
    lesson=n;step=s;key=sessionKey(n,s);
    log=db.logs[key]||{student:STATE.user.code,lesson,step,rounds:[],limit:0};
    limit=state(log).kind==="done"&&!log.reviewing?0:log.limit;
    if(log.draft?.limit && Date.now()>=log.draft.deadline) {finish(true);return;}
    settings();
  }
  function settings(){
    const a=state(log),editable=["start","done"].includes(a.kind)&&!log.reviewing;
    const drill=log.draft?!log.draft.full:a.kind==="retry";
    const allowed=drill?0:limit;
    dialog(`<small>고단끝 VOCA · ${num(lesson)}과</small>
      <h2>STEP ${step} · ${names[step]}</h2>
      <p class="sf-note">${prompt[step]}</p>
      <div class="sf-line sf-info"><b>${log.reviewing?"제출 완료":a.ids.length+"문제"}</b><span>전체 33문제 만점 시 완료</span></div>
      ${log.reviewing?"":editable?`
        <h3>시험 시간 설정</h3>
        <div class="sf-times">${[0,5,10,15,20].map(m=>`<button aria-pressed="${limit===m}" data-act="time" data-m="${m}">${timeLabel(m)}</button>`).join("")}</div>
        <div class="sf-adjust"><button data-act="time" data-m="${Math.max(0,limit-5)}" aria-label="5분 줄이기">−</button><b>${timeLabel(limit)}</b><button data-act="time" data-m="${limit+5}" aria-label="5분 늘리기">＋</button></div>
        <small>전체 시험에만 적용돼요. 오답은 시간 제한 없이 풀어요.</small>`:
        `<p class="sf-note">${drill?"오답 연습 · 제한 없음<br>다음 전체 시험 · "+timeLabel(limit):"시험 시간 · "+timeLabel(allowed)}${log.draft?.limit?"<br>나가 있는 동안에도 제한 시간이 흘러요.":""}</p>`}
      ${step===2&&!log.reviewing?'<small>영어 단어의 발음은 채점 후 들을 수 있어요.</small>':""}
      ${step!==2&&!log.reviewing?`<div class="sf-line sf-sound"><b>미국식 발음</b><div class="sf-pills">${["auto","on","off"].map((v,i)=>`<button data-act="sound" data-pref="${v}" aria-pressed="${v===sound}">${["자동","ON","OFF"][i]}</button>`).join("")}</div></div>`:""}
      ${log.rounds.length?`<h3>최근 응시 기록</h3>${log.rounds.slice(-3).map((r,i)=>roundLine(log,r,log.rounds.indexOf(r))).join("")}`:""}
      <button class="sf-primary" data-act="start">${actionTitle(log)}</button>`);
  }
  const terms=()=>db.book[lesson];
  function start(){
    if(log.reviewing){if(!log.reveal){log.reveal=true;save();}result();return;}
    if(!log.draft){
      const a=state(log);
      if(["done","start"].includes(a.kind))log.limit=limit;
      const full=a.kind!=="retry";
      log.draft=R.begin(step,a.ids,full,log.limit,terms());
      if(log.draft.limit) log.draft.deadline=log.draft.started+limit*60000;
    }
    const r=log.draft;
    if(r.limit&&Date.now()>=r.deadline){finish(true);return;}
    screen(`<div class="topbar"><span class="topbar-title">${num(lesson)}과 · STEP ${step}</span>
      <button class="btn btn-ghost" data-act="leave">저장 후 나가기</button></div>
      <main class="sf-wrap sf-test"><div class="sf-line"><b id="sf-progress"></b><b id="sf-clock"></b></div>
      <div class="sf-track"><i id="sf-fill"></i></div><div id="sf-question"></div></main>`);
    anchor=Date.now();elapsedBefore=r.elapsed;running=true;
    if(step!==2)window.startTestSound?.("sf-screen",{words:r.ids.map(i=>terms()[i]),current:r.pos},sound);
    question();checkpoint(true);tick();if(running)timer=setInterval(tick,250);
  }
  function elapsed(){
    const r=log.draft;
    return r.limit?Math.max(0,Date.now()-r.started):elapsedBefore+Math.max(0,Date.now()-anchor);
  }
  function checkpoint(immediate=false){
    if(!running)return;
    log.draft.elapsed=elapsed();save(immediate===true);
  }
  function tick(){
    if(!running)return;
    const r=log.draft, left=r.deadline-Date.now();
    if(r.limit&&left<=0){finish(true);return;}
    const el=$("sf-clock");
    el.textContent=r.limit?"남은 시간 "+clock(left+999):"경과 "+clock(elapsed());
    el.className=r.limit&&left<31000?"sf-red":r.limit&&left<61000?"sf-amber":"";
  }
  function question(){
    const r=log.draft, i=r.ids[r.pos], t=terms()[i],total=r.ids.length;
    const title=step===2?t.meaning:t.word;
    $("sf-progress").textContent=(r.full?"전체 시험":"오답 연습")+" · "+(r.pos+1)+" / "+total;
    $("sf-fill").style.width=(r.pos+1)*100/total+"%";
    const buttons=r.choices[i]?.map((id,j)=>`
        <button class="sf-choice" data-act="chooseAnswer" data-id="${id}" aria-pressed="${r.answers[i]===id}">
          <span>${j+1}</span>${esc(terms()[id][step===2?"word":"meaning"])}
        </button>`).join("");
    $("sf-question").innerHTML=`
      <section class="sf-prompt"><small>${prompt[step]}</small>
        <h2 class="${step===2?"":"sf-english"}">${esc(title)}</h2>
      </section>
      ${step===1?`<input id="sf-input" maxlength="160" lang="ko" placeholder="우리말 뜻 입력" aria-label="우리말 뜻" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="next">`:buttons}
      <div class="sf-nav"><button class="sf-secondary" data-act="prev" ${r.pos?"":"disabled"}>이전</button>
        <button class="sf-primary" data-act="next">${r.pos===total-1?"제출하기":"다음 문제 →"}</button></div>`;
    if(step===1){
      const input=$("sf-input");input.value=r.answers[i]||"";
      input.oninput=()=>{
        if(!running)return;
        if(r.limit&&Date.now()>=r.deadline){finish(true);return;}
        r.answers[i]=input.value;checkpoint();
      };
      input.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing&&e.keyCode!==229){e.preventDefault();move(1);}};
      input.focus({preventScroll:true});
    }
    if(step!==2){
      if(typeof testSound!=="undefined"&&testSound)testSound.test.current=r.pos;
      window.presentTestWord?.(t.word);
    }
    window.scrollTo(0,0);
    checkpoint();
  }
  function move(delta){
    if(!running)return;
    const r=log.draft;
    if(r.limit&&Date.now()>=r.deadline){finish(true);return;}
    if(r.pos+delta>=r.ids.length) {
      const empty=r.ids.filter(i=>!String(r.answers[i]??"").trim());
      if(empty.length){
        dialog(`<h2>미입력 ${empty.length}문제</h2><p class="sf-note">미입력은 오답 처리되고 참작할 수 없어요.</p>
          <button data-act="fill" data-i="${r.ids.indexOf(empty[0])}" class="sf-primary">빈 문제로 이동</button>
          <button data-act="submit" class="sf-link">그대로 제출하기</button>`);
      }else finish(false);
    }else{
      r.pos=Math.max(0,r.pos+delta);
      question();
    }
  }
  function finish(expired){
    if(!log?.draft)return;
    const r=log.draft;
    expired=expired||(r.limit>0&&Date.now()>=r.deadline);
    const used=expired?r.limit*60000:elapsed();
    running=false;clearInterval(timer);
    R.submit(log,lesson,step,terms(),db.extras,used,expired);
    save();gate();
  }
  function gate(){
    const r=log.rounds.at(-1);
    screen(`<main class="sf-wrap sf-center"><div class="sf-panel">
      <div class="sf-eyebrow">${num(lesson)}과 · STEP ${step}</div>
      <h1>${r.expired?"시간이 종료됐어요":"테스트를 마쳤어요"}</h1>
      <p class="sf-note">${r.ids.length}문제 · ${clock(r.elapsed)} 소요${r.expired?" · 자동 제출":""}</p>
      <button class="sf-primary" data-act="reveal">정답 확인</button><button class="sf-link" data-act="home">목록으로</button>
    </div></main>`);
  }
  function typed(book,r,i,s){
    const a=r.answers[i];
    if(s===1)return String(a||"").trim();
    return book[a]?.[s===2?"word":"meaning"]||"";
  }
  function roundLine(l,r,j){
    const value=R.score(r,db.review);
    if(l.reviewing&&!l.reveal&&r===l.rounds.at(-1))return `<div class="sf-line sf-attempt"><span>${j+1}회 · 제출 완료</span><small>${clock(r.elapsed)}</small><b>정답 확인 전</b></div>`;
    return `<div class="sf-line sf-attempt"><span>${j+1}회 · ${r.full?"전체":"오답"}${r.expired?" · 시간 종료":""}</span><small>${timeLabel(r.limit)} / ${clock(r.elapsed)}</small><b>${value}/${r.ids.length}</b></div>`;
  }
  function answerCard(r,i,j,canClaim){
    const item=terms()[i], tag=R.verdict(r,i,db.review);
    const decision=db.review[r.id+":"+i];
    const alternatives=db.extras[lesson+":"+i]||[];
    return `<article class="sf-panel sf-answer" id="sf-a-${i}">
      <div class="sf-line"><b>${j+1}. ${esc(item.word)}</b><span class="sf-badge sf-${tag}">${gradeLabel[tag]}</span></div>
      ${step===2?`<p>문제　${esc(item.meaning)} <button class="sf-listen" data-act="listen" data-i="${i}">발음 듣기</button></p>`:""}
      <p class="sf-${tag}">내 답　${esc(typed(terms(),r,i,step)||"미입력")}</p>
      <p class="sf-base">기본 정답　${esc(step===2?item.word:item.meaning)}</p>
      ${step===1&&alternatives.length?`<p class="sf-extra">추가 정답　${esc(alternatives.join(", "))}</p>`:""}
      ${decision?`<small>선생님 검토 · ${decision==="reject"?"오답 처리":decision==="add"?"정답 추가":"이번만 인정"}</small>`:
      (canClaim&&r.grades[i]==="wrong"?
       `<button class="sf-secondary" data-act="claim" data-i="${i}" aria-pressed="${!!r.claims[i]}">${r.claims[i]?"참작 취소":"참작하기"}</button>`:"")}
    </article>`;
  }
  function result(index=log.rounds.length-1,history=false){
    const r=log.rounds[index],total=r.ids.length,correct=R.score(r,db.review);
    const done=state(log).kind==="done", count=Object.keys(r.claims).filter(i=>R.valid(R.verdict(r,i,db.review))).length;
    const actions=history?`<button class="sf-primary" data-act="history">기록으로 돌아가기</button>`:
      `<button class="sf-primary" data-act="continue">${done?(step===3?"학습 완료 · 목록으로":"완료 · STEP "+(step+1)+" 보기"):actionTitle({...log,reviewing:false})}</button>
      <button class="sf-link" data-act="home">학습 목록으로</button>`;
    const attempts=log.rounds;
    screen(top("STEP FIT",history?"history":"home")+`<main class="sf-wrap">
      <section class="sf-hero">
        <div class="sf-eyebrow">${num(lesson)}과 · STEP ${step} · ${index+1}회차</div>
        <div class="sf-line"><h1>${r.full&&correct===total?"만점 달성":r.full?"전체 시험":"오답 연습"}</h1><strong>${correct}/${total}</strong></div>
        <span>오답 ${total-correct}개 · 참작 ${count}개 · ${clock(r.elapsed)} 소요${r.expired?" · 시간 종료":""}</span>
      </section>
      ${done&&!history?`<section class="sf-panel sf-stats">
        <b>최초 ${Object.values(attempts[0].grades).filter(R.valid).length}/33</b><b>전체 ${attempts.filter(x=>x.full).length}회</b>
        <b>오답 ${attempts.filter(x=>!x.full).length}회</b><b>총 ${clock(attempts.reduce((t,x)=>t+x.elapsed,0))}</b></section>`:""}
      <h2 class="sf-section">정답 확인</h2>
      ${history?"":'<p class="sf-note">맞는 뜻인데 오답이 됐다면 참작을 누르세요. 선생님이 나중에 확인해요.</p>'}
      ${r.ids.map((i,j)=>answerCard(r,i,j,!history&&log.reviewing)).join("")}
      <div class="sf-bottom">${actions}</div>
    </main>`);
  }
  function myHistory(){
    const rows=logs().flatMap(l=>l.rounds.map((r,j)=>({l,r,j}))).sort((a,b)=>b.r.ended-a.r.ended);
    screen(top("나의 STEP FIT 기록")+`<main class="sf-wrap"><h1>최근 학습 기록</h1>
      ${rows.map(({l,r,j})=>`<button class="sf-panel sf-hist" data-act="past" data-n="${l.lesson}" data-s="${l.step}" data-i="${j}">
        <strong>${num(l.lesson)}과 · STEP ${l.step}</strong> <small>${new Date(r.ended).toLocaleString("ko-KR")}</small>
        ${roundLine(l,r,j)}</button>`).join("")||'<p class="sf-note">아직 제출한 시험이 없어요.</p>'}
      <button class="sf-primary" data-act="home">워크북으로</button></main>`);
  }
  function act(event){
    const btn=event.target.closest("[data-act]");
    if(running&&event.target.dataset.mode)sound=event.target.dataset.mode;
    if(!btn||btn.disabled)return;
    const {act,n,s,i,m,pref,digit:d,id}=btn.dataset;
    if(running&&log.draft.limit&&Date.now()>=log.draft.deadline){finish(true);return;}
    switch(act){
      case "menu":menu();break;
      case "exit":doLogout();break;
      case "workbook":openBook();break;
      case "words":goHome();break;
      case "history":openBook(true);break;
      case "home":
        if(log?.reviewing&&log.reveal&&root.querySelector('[data-act="continue"]')){
          log.reviewing=false;save();
        }
        home();break;
      case "leave":checkpoint(true);home();break;
      case "past":
        lesson=+n;step=+s;key=sessionKey(lesson,step);log=get(lesson,step);limit=log.limit;
        if(+i===log.rounds.length-1&&log.reviewing){
          if(log.reveal)result();else gate();
        }else result(+i,true);
        break;
      case "filter":filter=+i;lastScroll=window.scrollY;home();break;
      case "find":find();break;
      case "digit":digit(d);break;
      case "jump":{
        const target=+$("sf-code").textContent;
        filter=0;volumes.add(Math.floor((target-1)/10));home(target);break;
      }
      case "choose":select(+n,+s);break;
      case "close":sheet.close();break;
      case "time":limit=+m;settings();break;
      case "sound":sound=pref;settings();break;
      case "start":start();break;
      case "prev":move(-1);break;
      case "next":move(1);break;
      case "fill":sheet.close();log.draft.pos=+i;question();break;
      case "submit":finish(false);break;
      case "chooseAnswer":{
        const r=log.draft;
        r.answers[r.ids[r.pos]]=+id;
        root.querySelectorAll(".sf-choice").forEach(el=>el.setAttribute("aria-pressed",String(el===btn)));
        checkpoint();break;
      }
      case "reveal":log.reveal=true;save();result();break;
      case "listen":listen(+i);break;
      case "claim":{
        const r=log.rounds.at(-1);
        if(!log.reviewing||r.grades[i]!=="wrong"||db.review[r.id+":"+i])return;
        if(r.claims[i]) delete r.claims[i]; else r.claims[i]=true;
        const y=window.scrollY;save();result();window.scrollTo(0,y);break;
      }
      case "continue":{
        log.reviewing=false;save();
        if(state(log).kind==="done"){
          home();
          if(step<3)select(lesson,step+1);
        }else start();
        break;
      }
    }
  }
  sheet.addEventListener("click",act);
  root.addEventListener("click",act);
  sheet.addEventListener("keydown",e=>{
    if(!$("sf-code"))return;
    if(/^[0-9]$/.test(e.key)||e.key==="Backspace"){e.preventDefault();digit(e.key==="Backspace"?"⌫":e.key);}
    if(e.key==="Enter"){e.preventDefault();$("sf-go").click();}
  });
  window.addEventListener("pagehide",()=>checkpoint(true));
  document.addEventListener("visibilitychange",()=>{if(running)document.hidden?checkpoint(true):tick()});
  return {menu,reset,esc,num,clock,names,gradeLabel,timeLabel,typed,dialog,kindLabel};
})();
window.StepFit=StepFit;
