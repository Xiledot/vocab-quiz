const WordUI=(()=>{
  const byId=id=>document.getElementById(id);
  const layer=byId("sf-sheet");
  let pref="auto", digits="", submitting=false;
  async function adminFor(code){
    const data=new TextEncoder().encode("wordfit/pin/"+code);
    const digest=await crypto.subtle.digest("SHA-256",data);
    const hash=[...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,"0")).join("");
    return CONFIG.ADMINS.find(admin=>admin.digest===hash);
  }
  function pin(){
    digits="";
    StepFit.dialog(`<h2>로그인 코드 4자리</h2>
      <output class="wf-dots" aria-live="polite"></output>
      <div class="sf-keys">${[1,2,3,4,5,6,7,8,9,"지우기",0,"⌫"].map(k=>`<button data-pin="${k}" aria-label="${k==="⌫"?"한 자리 지우기":k}">${k}</button>`).join("")}</div>
      <button class="sf-primary" data-pin="enter" disabled>입장하기</button>`);
    layer.querySelector(".sf-eyebrow").textContent="FIT";
    change("");
  }
  async function change(k){
    if(submitting)return;
    if(k==="enter"){
      if(digits.length!==4)return;
      const code=digits;
      digits="";layer.close();submitting=true;
      try{await doLogin(code);}finally{submitting=false;}
      return;
    }
    if(k==="⌫")digits=digits.slice(0,-1);
    else if(k==="지우기")digits="";
    else if(/^\d$/.test(k))digits=(digits+k).slice(0,4);
    const dots=layer.querySelector(".wf-dots");
    dots.innerHTML=Array.from({length:4},(_,i)=>`<span>${i<digits.length?"●":""}</span>`).join("");
    dots.setAttribute("aria-label",digits.length+"자리 입력");
    layer.querySelector('[data-pin="enter"]').disabled=digits.length!==4;
  }
  byId("wf-open").onclick=pin;
  layer.addEventListener("click",e=>{if(e.target.hasAttribute("data-pin"))change(e.target.dataset.pin)});
  document.addEventListener("keydown",e=>{
    if(!byId("login-screen").classList.contains("active")||submitting||e.ctrlKey||e.metaKey||e.altKey)return;
    if(!layer.open&&/^\d$/.test(e.key))pin();
    if(!layer.open||!layer.querySelector(".wf-dots"))return;
    if(/^\d$/.test(e.key)||["Backspace","Enter","Delete"].includes(e.key)){
      e.preventDefault();
      change(({Backspace:"⌫",Enter:"enter",Delete:"지우기"})[e.key]||e.key);
    }
  });
  layer.addEventListener("close",()=>{digits="";});
  function lectures(ws){
    const counts=new Map();
    for(const word of ws.words){
      const n=String(word.lecture);
      counts.set(n,(counts.get(n)||0)+1);
    }
    const rows=ls=>`<div class="lecture-select-grid">${ls.map(l=>`<label class="lecture-option">
      <input type="checkbox" class="lec-cb" value="${escapeHtml(l)}" onchange="onLecChange()">
      <span class="lecture-option-copy"><span class="lecture-option-name">${escapeHtml(formatLectureLabel(l))}</span>
      <span class="lecture-option-count">${counts.get(String(l))||0}개</span></span></label>`).join("")}</div>`;
    if(ws.lectures.length<=10)return rows(ws.lectures);
    return `<input type="search" class="wf-find" placeholder="강 번호 또는 이름으로 찾기" aria-label="강 찾기" oninput="WordUI.find(this)">
      <div class="wf-none" hidden>해당하는 강이 없어요.</div>`+Array.from({length:Math.ceil(ws.lectures.length/10)},(_,j)=>{
      const group=ws.lectures.slice(j*10,j*10+10);
      const title=[...new Set([group[0],group.at(-1)])].map(v=>escapeHtml(formatLectureLabel(v))).join(" – ");
      return `<details class="wf-group"><summary><b>${title}</b><small></small></summary>
        <button class="lecture-all-btn" type="button" onclick="WordUI.group(this)">구간 전체 선택</button>${rows(group)}</details>`;
    }).join("");
  }
  function find(input){
    const q=input.value.trim().toLowerCase();
    const groups=[...document.querySelectorAll(".wf-group")];
    const match=label=>{
      const name=label.querySelector(".lecture-option-name").textContent.toLowerCase();
      return /^\d+$/.test(q)?name.match(/\d+/g)?.some(n=>Number(q)===Number(n)):name.includes(q);
    };
    for(const g of groups){
      if(q&&!g.hasAttribute("data-restore"))g.dataset.restore=String(g.open);
      const labels=[...g.querySelectorAll(".lecture-option")];
      for(const label of labels)label.hidden=!!q&&!match(label);
      g.hidden=labels.every(l=>l.hidden);
      g.querySelector("button").hidden=!!q;
      g.open=q?!g.hidden:g.dataset.restore==="true";
      if(!q)delete g.dataset.restore;
    }
    input.nextElementSibling.hidden=groups.some(g=>!g.hidden);
  }
  function range(lectures){
    const labels=[];
    for(let i=0;i<lectures.length;i++){
      const start=i;
      while(i+1<lectures.length&&Number(lectures[i+1])===Number(lectures[i])+1)i++;
      labels.push(formatLectureLabel(lectures[start])+(i>start?"~"+formatLectureLabel(lectures[i]):""));
    }
    return labels.join(", ");
  }
  function countGroups(){
    document.querySelectorAll(".wf-group").forEach(group=>{
      const n=group.querySelectorAll(":checked").length,total=group.querySelectorAll(".lec-cb").length;
      group.querySelector("small").textContent=n?n+"강 선택":total+"개 강";
      group.classList.toggle("picked",!!n);
      group.querySelector("button").textContent=n===total?"구간 선택 해제":"구간 전체 선택";
    });
  }
  function group(btn){
    const items=[...btn.closest("details").querySelectorAll(".lec-cb")];
    const check=items.some(i=>!i.checked);
    items.forEach(i=>i.checked=check);onLecChange();
  }
  document.addEventListener("click",e=>{
    if(e.target.closest("#study-screen,#mastery-screen,#quiz-screen,#crazy-screen")&&e.target.matches(".test-sound [data-mode]"))pref=e.target.dataset.mode;
  });
  function speak(words,current,key,hide=false){
    if(!testSound||!words[current])return;
    if(hide){clearTestWord();return;}
    if(testSound.questionKey===key)return;
    testSound.questionKey=key;
    testSound.test={words,current};
    presentTestWord(words[current].word);
  }
  function masterySound(m){
    const [words,current,hide]=({
      study:[m.queue,0,m.paperStage==="hidden"],
      review:[m.queue,0,m.paperStage==="hidden"],
      typing:[m.typingWords,m.typingIndex],
      "typing-test":[m.finalTypingWords,m.finalTypingIndex],
      "self-test":[m.selfTestWords,m.selfTestIndex,m.selfTestStage==="hidden"]
    })[m.phase]||[];
    if(!words?.[current]){window.endTestSound?.();return;}
    if(!testSound)startTestSound("mastery-screen",{words,current},pref);
    speak(words,current,[m.phase,m.reviewed,m.typingRound,m.testAttempts,current].join(":"),hide);
  }
  function reset(){pref="auto";digits="";}
  return {adminFor,lectures,find,range,countGroups,group,speak,masterySound,sound:()=>pref,reset};
})();
