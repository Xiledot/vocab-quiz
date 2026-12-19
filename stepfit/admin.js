(() => {
  const {esc,clock,names,gradeLabel,timeLabel,typed,kindLabel,dialog}=StepFit;
  const R=StepRules;
  const root=document.getElementById("admin-stepfit"), sheet=document.getElementById("sf-sheet");
  let db, category="regular", course="godan", view="progress", lesson=1, groups=[], list=[], showAll=false;
  const modes={progress:"학습 현황",matrix:"전체 진도",review:"참작 관리",answers:"추가 정답"};
  const student=code=>STATE.students.find(x=>x.code===code)?.name||code;
  const key=(l,r,i)=>r.id+":"+i;
  const actions={accept:"이번만 인정",add:"정답으로 추가",reject:"오답 처리"};
  const label=n=>n+db.course.unit;
  const terms=l=>l.terms||db.book[l.lesson];
  let request=0,loading=false;
  async function init(quiet=false){
    if(quiet&&(loading||!FitNav.canRefresh(root)))return;
    const catBooks=StepBooks.byCategory(category);
    if(!catBooks.length){
      db=null;
      render();
      return true;
    }
    if(!catBooks.some(b=>b.id===course))course=catBooks[0].id;
    loading=true;
    const user=STATE.user;
    const token=++request;
    if(!quiet)root.innerHTML='<div class="spinner"></div>';
    try{
      const next=await StepStore.load(view==="matrix"?null:lesson,course);
      if(token!==request||user!==STATE.user||!user?.isAdmin||(quiet&&!FitNav.canRefresh(root)))return;
      const selected=quiet&&root.querySelector("#fit-progress")?.value;
      const search=quiet&&root.querySelector("#sf-admin-name")?.value;
      db=next;
      if(db.lessons.length&&!db.lessons.includes(lesson)){lesson=db.lessons[0];return init();}
      render();
      if(selected){const el=root.querySelector("#fit-progress");el.value=selected;el.onchange();}
      if(search){const el=root.querySelector("#sf-admin-name");el.value=search;el.dispatchEvent(new Event("input"));}
      return !db.partial;
    }catch(e){
      if(token!==request||user!==STATE.user)return;
      if(!quiet||!root.querySelector("#sf-admin-list"))root.innerHTML=`<p role="status">${esc(e.message)}</p><button data-retry data-ad="refresh" class="sf-secondary">다시 시도</button>`;
      else if(!root.querySelector("[data-stale]"))root.insertAdjacentHTML("afterbegin",'<p data-stale role="status">갱신하지 못해 이전 기록을 표시합니다.</p>');
    }finally{if(token===request)loading=false;}
  }
  function claims(){
    const map=new Map();
    for(const l of Object.values(db.logs))for(const r of l.rounds){
      for(const id of Object.keys(r.claims)){
        const i=+id, decision=db.review[key(l,r,i)];
        const value=typed(terms(l),r,i,l.step);
        const groupKey=JSON.stringify([R.itemKey(l,i),l.step,R.clean(value),decision]);
        if(!map.has(groupKey))map.set(groupKey,{term:terms(l)[i],item:R.itemKey(l,i),n:l.lesson,s:l.step,i,value,decision,entries:[]});
        map.get(groupKey).entries.push({l,r,i});
      }
    }
    return [...map.values()].sort((a,b)=>Number(!!a.decision)-Number(!!b.decision));
  }
  function render(){
    const catBooks=StepBooks.byCategory(category);
    const catBar=`<div class="sf-pills" style="margin-bottom:10px">${StepBooks.categories.map(c=>
      `<button data-ad="cat" data-v="${c.id}" aria-pressed="${c.id===category}">${esc(c.title)} ${StepBooks.byCategory(c.id).length}</button>`).join("")}</div>`;
    if(!catBooks.length||!db){
      root.innerHTML=`<div class="admin-page-head"><div><div class="admin-page-title">단어 워크북</div>
        </div><button class="sf-secondary" data-ad="refresh">새로고침</button></div>
        ${catBar}
        <p class="sf-note">이 분류에 등록된 워크북이 아직 없어요.</p>`;
      return;
    }
    groups=claims();
    const count=groups.filter(g=>!g.decision).reduce((n,g)=>n+g.entries.length,0);
    root.innerHTML=`<div class="admin-page-head"><div><div class="admin-page-title">단어 워크북</div>
      </div><button class="sf-secondary" data-ad="refresh">새로고침</button></div>
      ${db.partial?'<p data-retry role="status">일부 기록을 제외하고 표시합니다.</p>':""}
      ${catBar}
      <div class="sf-courses">${catBooks.map(b=>`<button data-ad="course" data-v="${b.id}" aria-pressed="${b.id===course}">${esc(b.title)}</button>`).join("")}</div>
      <div class="sf-pills">${Object.entries(modes).map(([k,v])=>`<button data-ad="tab" data-v="${k}" aria-pressed="${view===k}">${v}${k==="review"?" "+count:""}</button>`).join("")}</div>
      <div id="sf-admin-list"></div>`;
    if(!db.lessons.length&&["matrix","progress"].includes(view)){
      document.getElementById("sf-admin-list").textContent="단어장에 등록된 강을 확인해 주세요.";return;
    }
    if(view==="matrix")matrix();else if(view==="progress")progress();else if(view==="review")review();else extras();
  }
  function matrix(){
    const el=document.getElementById("sf-admin-list");
    el.innerHTML=`<label>학생 선택<select class="form-input" id="fit-progress">${STATE.students.map((p,i)=>`<option value="${i}">${esc(p.name)}　${esc(p.code.slice(-4))}</option>`).join("")}</select></label><div id="fit-progress-list"></div>`;
    const select=document.getElementById("fit-progress");
    select.onchange=()=>{
      const p=STATE.students[select.value];if(!p)return;
      let done=0;
      const cards=db.lessons.map(n=>{
        const completed=[1,2,3].filter(s=>R.status(db.logs[p.code+":"+n+":"+s],db.review).kind==="done").length;
        if(completed===3)done++;
        return `<button data-ad="jump" data-n="${n}" class="${completed===3?"finished":""}">${label(n)}<small>${completed}/3</small></button>`;
      });
      document.getElementById("fit-progress-list").innerHTML=`<h3>${done} / ${db.lessons.length}${db.course.unit} 완료</h3><div class="fit-progress-grid">${cards.join("")}</div>`;
    };select.onchange();
  }
  function progress(){
    const students=STATE.students;
    const status=l=>l?.draft?"이어서":l?kindLabel[R.status(l,db.review).kind]:db.partial?"미확인":"미응시";
    const items=students.map(p=>{
      const logs=[1,2,3].map(s=>db.logs[p.code+":"+lesson+":"+s]);
      const completed=logs.filter(l=>status(l)==="완료").length;
      const count=logs.reduce((n,l)=>n+(l?.rounds||[]).reduce((a,r)=>a+Object.keys(r.claims).length,0),0);
      return {p,logs,completed,count};
    });
    list=items;
    document.getElementById("sf-admin-list").innerHTML=`
      <div class="sf-line sf-section"><select id="sf-admin-lesson" aria-label="범위 선택">${db.lessons.map(n=>`<option value="${n}" ${lesson===n?"selected":""}>${label(n)}</option>`).join("")}</select>
        <span>${items.filter(x=>x.completed===3).length} / ${students.length}명 완료</span></div>
      <input id="sf-admin-name" class="admin-search-field" placeholder="이름 또는 학생 코드 검색" aria-label="학생 검색">
      <p class="sf-note">단계를 누르면 회차별 점수, 시간, 답안을 볼 수 있어요.</p>
      <div class="sf-panel sf-progress-table">
        <div class="sf-admin-row sf-head"><b>학생</b><span>1단계</span><span>2단계</span><span>3단계</span><span>참작</span></div>
        ${items.map(({p,logs,completed,count},j)=>`<div class="sf-admin-row" data-student="${j}"><b>${esc(p.name)}<small>${Math.round(completed*100/3)}% 완료</small></b>
          ${logs.map((l,s)=>`<button class="sf-${R.status(l,db.review).kind}" data-ad="detail" data-i="${j}" data-s="${s}" ${!l?"disabled":""}>${l?.rounds.length?R.score(l.rounds.at(-1),db.review)+"/"+l.rounds.at(-1).ids.length+"<small>"+status(l)+"</small>":status(l)}</button>`).join("")}<span>${count}</span></div>`).join("")}
      </div>`;
    document.getElementById("sf-admin-lesson").onchange=e=>{lesson=+e.target.value;init();};
    document.getElementById("sf-admin-name").oninput=e=>{
      const q=e.target.value.trim().toLowerCase();
      root.querySelectorAll("[data-student]").forEach(row=>{
        const p=list[row.dataset.student].p;
        row.hidden=!(p.name+" "+p.code).toLowerCase().includes(q);
      });
    };
  }
  function detail(l){
    const book=terms(l);
    dialog(`<h2>${esc(student(l.student))}　${db.course.title} ${label(l.lesson)}</h2>
      <p class="sf-note">${l.step}단계　${names[l.step]}</p>
      ${l.draft?`<div class="sf-info">진행 중　${l.draft.pos+1}/${l.draft.ids.length}　${timeLabel(l.draft.limit)}</div>`:""}
      ${l.rounds.map((r,j)=>`<details class="sf-detail">
        <summary>${j+1}회　${r.full?"전체 시험":"오답 연습"}　${R.score(r,db.review)}/${r.ids.length}
          <small>${new Date(r.ended).toLocaleString("ko-KR")}<br>설정 ${timeLabel(r.limit)}　소요 ${clock(r.elapsed)} ${r.expired?"　시간 종료":""}</small>
        </summary>
        <p class="sf-note">최초 자동 채점 ${Object.values(r.grades).filter(R.valid).length}/${r.ids.length}　참작 신청 ${Object.keys(r.claims).length}개</p>
        ${r.ids.map(i=>{
          const tag=R.verdict(r,i,db.review);
          return `<p class="sf-info"><b>${esc(book[i].word)}</b>　${esc(book[i].meaning)}<br><span class="sf-${tag}">${gradeLabel[tag]}　${esc(typed(book,r,i,l.step)||"미입력")}</span></p>`;
        }).join("")}</details>`).reverse().join("")}`);
  }
  function review(){
    document.getElementById("sf-admin-list").innerHTML=`
      <div class="sf-line sf-section"><h2>${showAll?"전체 참작":"검토 전 참작"}</h2>
        <button class="sf-secondary" data-ad="all">${showAll?"검토 전만 보기":"처리 내역 포함"}</button></div>
      <p class="sf-note">학생의 참작은 바로 인정돼요. 같은 문제와 답은 한 번에 처리할 수 있어요. 추가 정답은 한글 뜻 쓰기에만 적용돼요.</p>
      <div class="sf-groups">${groups.map((g,j)=>{
        if(g.decision&&!showAll)return "";
        const term=g.term;
        return `<article class="sf-panel">
          <div class="sf-line"><small>${label(g.n)}　${g.s}단계</small><b>${actions[g.decision]||"검토 전"}</b></div>
          <h2>${esc(term.word)}</h2><p class="sf-base">기본 정답　${esc(g.s===2?term.word:term.meaning)}</p>
          <p class="sf-credit">학생 답안　${esc(g.value)}</p>
          <small>${g.entries.length}회　${esc([...new Set(g.entries.map(x=>student(x.l.student)))].join(", "))}</small>
          <div class="sf-controls">${buttons(g,j,-1)}</div>
          ${g.entries.length>1?`<details class="sf-detail"><summary>학생별로 처리</summary>${g.entries.map(({l,r},k)=>`
            <b>${esc(student(l.student))}　${l.rounds.indexOf(r)+1}회차</b><div class="sf-controls">${buttons(g,j,k)}</div>`).join("")}</details>`:""}
        </article>`;
      }).join("")||'<p class="sf-note">확인할 참작이 없어요.</p>'}</div>`;
  }
  function buttons(g,j,k){
    return Object.entries(actions).filter(([v])=>v!==g.decision&&(v!=="add"||g.s===1)).map(([v,t])=>
      `<button class="sf-secondary" data-ad="decide" data-v="${v}" data-i="${j}" data-k="${k}">${t}</button>`).join("");
  }
  function extras(){
    list=[];
    for(const [id,values] of Object.entries(db.extras)) for(const value of values)list.push({id,value});
    document.getElementById("sf-admin-list").innerHTML=`
      <p class="sf-note">승인한 뜻은 같은 범위의 해당 단어에만 적용돼요. 원본 정답과 과거 채점 기록은 유지돼요.</p>
      ${list.map(({id,value},i)=>{
        let n,k;
        try{[n,k]=db.course.source?JSON.parse(id):id.split(":");}catch{return "";}
        return `<article class="sf-panel sf-line"><div><small>${esc(label(n))}</small><b>${esc(db.course.source?k:db.book[n]?.[k]?.word||"이전 단어")}</b>
          <p class="sf-extra">${esc(value)}</p></div><div class="sf-controls"><button class="sf-secondary" data-ad="edit" data-i="${i}">수정</button><button class="sf-secondary" data-ad="remove" data-i="${i}">삭제</button></div></article>`;
      }).join("")||'<p class="sf-note">등록한 추가 정답이 없어요.</p>'}`;
  }
  root.addEventListener("click", async e=>{
    const btn=e.target.closest("[data-ad]");
    if(!btn||!STATE.user?.isAdmin)return;
    const {ad,v,i,s,k}=btn.dataset;
    if(ad==="cat"){
      category=v;
      const first=StepBooks.byCategory(category)[0];
      if(first){course=first.id;lesson=1;}
      showAll=false;
      return init();
    }
    if(ad==="course"){course=v;lesson=1;showAll=false;return init();}
    if(ad==="refresh")return init();
    if(ad==="jump"){lesson=+btn.dataset.n;view="progress";return init();}
    if(ad==="tab"){view=v;return init();}
    if(ad==="all"){showAll=!showAll;review();return;}
    if(ad==="detail") return detail(list[i].logs[s]);
    const before=structuredClone({review:db.review,extras:db.extras});
    if(ad==="decide"){
      const g=groups[i],entries=k==="-1"?g.entries:[g.entries[k]];
      if(v==="add"){
        const value=window.prompt("모든 학생에게 인정할 한글 뜻 하나를 확인하세요.",g.value)?.trim();
        if(!value||!R.clean(value))return;
        const a=db.extras[g.item]??=[];
        if(!a.some(x=>R.clean(x)===R.clean(value)))a.push(value);
      }else if(v==="reject"&&!confirm(entries.length+"건을 오답 처리할까요? 이후 다시 맞히지 않은 문제는 재학습 대상으로 돌아가요."))return;
      for(const {l,r,i} of entries)db.review[key(l,r,i)]=v;
    }else if(ad==="edit"||ad==="remove"){
      const {id,value}=list[i];
      const updated=ad==="edit"?window.prompt("추가 정답 수정",value)?.trim():null;
      if(ad==="edit"&&(!updated||!R.clean(updated)))return;
      if(ad==="remove"&&!confirm("추가 정답을 삭제할까요?"))return;
      db.extras[id]=db.extras[id].filter(x=>x!==value);
      if(updated)db.extras[id].push(updated);
    }
    const target=db,user=STATE.user,token=++request;
    loading=false;
    root.inert=true;
    try {
      const saved=await StepStore.teacher(target,before);
      if(token!==request||user!==STATE.user)return;
      render();
      showToast(saved?"검토 결과를 저장했어요.":"다른 검토 결과가 먼저 저장돼 최신 내용을 표시했어요.");
    }catch {
      Object.assign(target,before);
      if(token===request&&user===STATE.user)showToast("저장 여부를 확인하지 못했어요. 다시 시도해 주세요.");
    }
    finally {root.inert=false;}
  });
  StepFit.admin=init;
})();
