const WordLibrary=(()=>{
  const $=id=>document.getElementById(id);
  const dialog=$("sf-sheet");
  let digits="",max=0;
  function counter(total){
    if(window._selectedCount!=="all"&&Number(window._selectedCount)>total){
      window._selectedCount="all";
      if(total)showToast("선택한 범위가 줄어 문제 수를 전체로 바꿨어요.");
    }
    const all=window._selectedCount==="all";
    const first=$("cnt-all"),second=$("cnt-custom");
    first.textContent=total?"전체 · "+total+"개":"전체";
    second.textContent=all?"개별 설정":"개별 · "+window._selectedCount+"개";
    second.disabled=!total;
    for(const b of [first,second]){
      const active=(b===first)===all;
      b.classList.toggle("selected",active);
      b.setAttribute("aria-pressed",String(active));
    }
    $("wf-count-hint").textContent=!total?"먼저 학습할 강을 선택하세요.":all?"선택한 범위의 모든 단어가 나와요.":total+"개 중 "+window._selectedCount+"개를 무작위로 골라요.";
  }
  function custom(){
    max=getSelectedWords($("selection-summary").dataset.wsid)?.words.length||0;
    if(!max)return;
    digits="";
    StepFit.dialog(`<h2>문제 수 설정</h2>
      <div class="wf-quantity"><output id="wf-qty" aria-live="polite"></output><span> / ${max}개</span></div>
      <p class="sf-note" id="wf-qty-note"></p>
      <div class="sf-keys">${[1,2,3,4,5,6,7,8,9,"지우기",0,"⌫"].map(k=>`<button data-qty="${k}" aria-label="${k==="⌫"?"한 자리 지우기":k}">${k}</button>`).join("")}</div>
      <button class="sf-primary" data-qty="enter" disabled>적용하기</button>`);
    dialog.querySelector(".sf-eyebrow").textContent="WORD FIT";
    digit("");
  }
  function digit(k){
    const field=$("wf-qty"),btn=dialog.querySelector('[data-qty="enter"]');
    if(!dialog.open||!field)return;
    if(k==="enter"){
      if(!btn.disabled){dialog.close();selectCount(digits);}
      return;
    }
    if(k==="지우기")digits="";
    else if(k==="⌫")digits=digits.slice(0,-1);
    else if(/^\d$/.test(k)&&digits.length<=String(max).length)digits=(digits+k).replace(/^0+(?=\d)/,"");
    field.textContent=digits||"–";
    btn.disabled=+digits<1||+digits>max;
    const note=$("wf-qty-note");
    note.classList.toggle("wf-error",!!digits&&btn.disabled);
    note.textContent=`1부터 ${max}까지 원하는 문제 수를 입력하세요.`;
    btn.textContent=btn.disabled?"적용하기":digits+"개 적용하기";
  }
  dialog.addEventListener("click",e=>{if(e.target.dataset.qty)digit(e.target.dataset.qty)});
  dialog.addEventListener("keydown",e=>{
    if(!$("wf-qty"))return;
    if(/^\d$/.test(e.key)||["Backspace","Delete","Enter"].includes(e.key)){
      e.preventDefault();
      digit(({Backspace:"⌫",Delete:"지우기",Enter:"enter"})[e.key]||e.key);
    }
  });

  const root=$("wf-reader"),pageSize=30;
  const speaker='<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14"/></svg>';
  let words=[],visible=[],page=0,hidden=false,previousScroll=0,playing;
  function open(){
    const id=$("selection-summary").dataset.wsid;
    const ws=STATE.wordsets.find(w=>w.id===id);
    const range=getSelectedWords(id);
    words=range?.words||ws.words;
    if(!words.length){showToast("단어가 없어요.");return;}
    previousScroll=window.scrollY;
    hidden=false;
    root.innerHTML=`<div class="topbar"><span class="topbar-title">단어장 보기</span>
      <button class="btn btn-ghost" data-reader="back">학습 설정으로</button></div>
      <main class="content">
        <div class="selection-section-kicker">WORD FIT</div>
        <h1>${escapeHtml(range?.label||ws.name+" 전체")}</h1>
        <div class="wf-library-tools">
          <input id="wf-query" class="wf-find" type="search" placeholder="단어 또는 뜻 검색" aria-label="단어 또는 뜻 검색">
          <button class="btn btn-ghost" data-reader="toggle" aria-pressed="false">뜻 가리기</button>
        </div>
        <div class="wf-list-meta"><strong id="wf-found"></strong><span>단어를 누르면 발음이 나와요.</span></div>
        <div id="wf-entries"></div>
        <div id="wf-pages"></div>
      </main>`;
    $("wf-query").oninput=search;
    showScreen("wf-reader");search();
  }
  function search(){
    const query=$("wf-query").value.trim().toLowerCase();
    visible=words.map((_,i)=>i).filter(i=>!query||[words[i].word,words[i].meaning].some(v=>String(v).toLowerCase().includes(query)));
    page=0;render();
  }
  function render(){
    stop();
    const pages=Math.ceil(visible.length/pageSize);
    $("wf-found").textContent=visible.length+"개 단어";
    $("wf-entries").innerHTML=visible.slice(page*pageSize,(page+1)*pageSize).map(i=>{
      const w=words[i];
      return `<div class="wf-entry">
        <button data-reader="listen" data-i="${i}" aria-label="${escapeHtml(w.word)} 발음 듣기">
          <span class="wf-speaker">${speaker}</span><span><small>${escapeHtml(formatLectureLabel(w.lecture)||String(i+1))}</small>
          <strong lang="en">${escapeHtml(w.word)}</strong></span></button>
        <button class="wf-meaning" data-reader="meaning" data-i="${i}" aria-expanded="${!hidden}">${hidden?"뜻 보기":escapeHtml(w.meaning)}</button>
      </div>`;
    }).join("")||'<p class="empty">검색 결과가 없어요.</p>';
    $("wf-pages").innerHTML=pages<2?"":`<button class="btn btn-ghost" data-reader="prev" ${page===0?"disabled":""}>이전</button>
      <span>${page+1} / ${pages}</span><button class="btn btn-ghost" data-reader="next" ${page+1===pages?"disabled":""}>다음</button>`;
  }
  function stop(){
    if(playing){playing.audio.pause();playing.button.classList.remove("speaking");playing=null;}
  }
  async function listen(button,word){
    stop();
    const audio=new Audio();
    playing={audio,button};
    button.classList.add("speaking");
    audio.onended=()=>{if(playing?.audio===audio)stop();};
    try{
      const url=await clipUrl(word);
      if(playing?.audio!==audio)return;
      if(!url)throw Error();
      audio.src=url;await audio.play();
    }catch{
      if(playing?.audio===audio){stop();showToast("지금은 이 단어의 발음을 재생할 수 없어요.");}
    }
  }
  root.addEventListener("click",e=>{
    const btn=e.target.closest("[data-reader]");
    if(!btn||btn.disabled)return;
    const {reader,i}=btn.dataset;
    if(reader==="listen")listen(btn,words[i].word);
    if(reader==="meaning"){
      const show=btn.getAttribute("aria-expanded")!=="true";
      btn.setAttribute("aria-expanded",String(show));
      btn.textContent=show?words[i].meaning:"뜻 보기";
    }
    if(reader==="toggle"){
      hidden=!hidden;
      btn.textContent=hidden?"뜻 모두 보기":"뜻 가리기";
      btn.setAttribute("aria-pressed",String(hidden));
      render();
    }
    if(reader==="prev"||reader==="next"){
      page+=reader==="prev"?-1:1;render();window.scrollTo(0,0);
    }
    if(reader==="back"){
      stop();root.replaceChildren();words=[];visible=[];
      showScreen("select-screen");window.scrollTo(0,previousScroll);
    }
  });
  document.addEventListener("visibilitychange",()=>{if(document.hidden)stop()});
  return {counter,custom,open};
})();
