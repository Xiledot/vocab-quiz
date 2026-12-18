// Admin-only view. Journal data stays in memory and is discarded on logout.
const LearningHistory=(()=>{
  const A=Activity,root=document.getElementById("admin-records");
  const esc=v=>escapeHtml(String(v??""));
  const periods={today:"오늘",yesterday:"어제",week:"이번 주",month:"이번 달",custom:"기간 선택",all:"전체"};
  const tabs={log:"학습 이력",calendar:"캘린더",wrong:"오답 분석",claims:"참작 내역"};
  const statuses={accept:"이번만 인정",add:"정답 추가",reject:"오답 처리"};
  const size=25;
  const when=e=>e.day?e.day.slice(2).replaceAll("-",".")+" "+A.time(e.at):"날짜 미상";
  const clock=t=>Number.isFinite(t)?formatMasteryDuration(t):"—";
  const pct=(n,t)=>t?Math.round(100*n/t)+"%":"";
  const btn=(act,label,value="",active=false,cls="")=>
    `<button type="button" class="lh-btn ${cls}" data-do="${act}" data-val="${esc(value)}" ${active?'aria-pressed="true"':""}>${esc(label)}</button>`;
  const empty=t=>`<div class="lh-empty">${esc(t)}</div>`;
  const select=(name,label,list)=>`<select aria-label="${label}" data-filter="${name}">${["",...list].map(v=>
    `<option value="${v}" ${f[name]===v?"selected":""}>${v==="WORD FIT"?"단어장 학습":v==="STEP FIT"?"단어 워크북":v||label}</option>`).join("")}</select>`;
  let token=0,db,rows,events,people,registered,f,tab,page,status,query,month,selected,claims,shown,beforePerson;
  let loading=false,partial=false;
  function reset(){
    loading=partial=false;
    token++;
    root.replaceChildren();
    root.inert=false;
    db=rows=events=people=registered=claims=shown=f=null;
    tab="log";status="all";query=selected="";page=0;beforePerson=false;
  }
  function period(kind){
    const [from,to]=A.range(kind);
    Object.assign(f,{kind,from,to});
    selected="";month=(to||A.day(new Date())).slice(0,7);
  }
  function collect(next=[...rows.map(A.word),...A.workbook(db)]){
    events=next.sort((a,b)=>b.at-a.at);
    document.getElementById("fit-pending").textContent=pending(events)||"";
    people=new Map(STATE.students.map(s=>[String(s.code),s.name]));
    registered=new Set(people.keys());
    for(const r of rows)if(!people.has(String(r.student_code)))people.set(String(r.student_code),r.student_name||"이전 학생");
  }
  // One unavailable workbook or malformed record must not hide the other results.
  async function snapshot(){
    const [words,books]=await Promise.allSettled([
      WordReview.pages("select=*&id=not.like.-sf1-*&id=not.like.-wf1-extra-*&id=not.like.-wf1-class-*",true),
      StepStore.loadAll()
    ]);
    const data=words.value||[],step=books.value||[],unique=new Map();
    if(words.status==="rejected"&&!step.length)throw Error("학습 기록 조회 실패");
    let partial=words.status==="rejected"||!!data.partial||step.length!==StepBooks.list.length||step.some(d=>d.partial);
    for(const row of data){
      if(!row?.id){partial=true;continue;}
      if(WordReview.hidden(row.id)&&!String(row.id).startsWith("-wf1-practice-"))continue;
      try{
        const event=A.word(row);
        if(event.wrong.some(w=>!w?.word)||event.claims.some(w=>!w.word)){partial=true;continue;}
        unique.set(row.id,{row,event});
      }catch{partial=true;}
    }
    const valid=[...unique.values()];
    return {rows:valid.map(x=>x.row),db:step,events:[...valid.map(x=>x.event),...A.workbook(step)],partial};
  }
  async function open(keep=false,args={},quiet=false){
    if(!STATE.user?.isAdmin||(quiet&&(loading||!FitNav.canRefresh(root))))return;
    if(!keep||!f){
      reset();
      f={program:"",type:"",code:""};period(args.code||args.review?"all":"today");
      f.code=args.code||"";f.review=args.review;f.queue="pending";status=args.status||"all";
    }
    const id=++token;
    loading=true;
    if(!quiet)root.innerHTML='<div class="lh-empty" role="status">학습 기록을 불러오는 중…</div>';
    try{
      const next=await snapshot();
      if(id!==token||!STATE.user?.isAdmin||(quiet&&!FitNav.canRefresh(root)))return;
      ({rows,db,partial}=next);
      collect(next.events);
      if(!people.has(f.code))f.code="";
      if(quiet&&["today","yesterday","week","month"].includes(f.kind)&&A.range(f.kind)[1]!==f.to)period(f.kind);
      draw();
      return !partial;
    }catch(err){
      if(id!==token)return;
      if(quiet&&root.querySelector("#lh-body")){
        if(!root.querySelector("[data-stale]"))root.insertAdjacentHTML("afterbegin",'<p data-stale role="status">갱신하지 못해 이전 기록을 표시합니다.</p>');
      }else root.innerHTML='<div data-retry>'+empty("기록을 불러오지 못했어요.")+btn("refresh","다시 불러오기")+'</div>';
      console.error(err);
    }finally{if(id===token)loading=false;}
  }
  function toolbar(){
    if(f.review)return `<div class="lh-head"><h2>참작 관리</h2>${btn("refresh","새로고침")}</div>
      <div class="lh-filters"><div class="lh-set">${Object.entries({pending:"검토 대기",accept:"승인 완료",reject:"오답 처리",add:"추가 정답"}).map(([k,t])=>btn("queue",t,k,k===f.queue)).join("")}</div>
      ${select("program","전체 프로그램",["WORD FIT","STEP FIT"])}</div>`;

    const person=f.code?people.get(f.code):"";
    return `<div class="lh-head">
      <div>${f.code?btn("back","← 전체 학생"):""}
        <h2>${person?esc(person.replace(/ 학생$/,""))+" 학생":"학습 기록"}</h2>
        <p>${A.period(f)}　${f.code?"학생별 학습 기록":"학생 이름을 누르면 회차별 결과와 오답을 볼 수 있어요."}</p></div>
      <div class="lh-tools">${btn("refresh","새로고침")}${btn("copy","현재 기록 복사")}${f.code?btn("parent","학부모용 복사","",false,"lh-primary"):""}</div>
      </div>
      <div class="lh-filters">
        <div class="lh-set">${Object.entries(periods).map(([k,v])=>btn("period",v,k,k===f.kind)).join("")}</div>
        <div class="lh-tools">${select("program","전체 프로그램",["WORD FIT","STEP FIT"])}${select("type","전체 유형",["학습","테스트","오답 재시험"])}</div>
        ${f.kind==="custom"?`<form id="lh-dates"><input type="date" name="start" aria-label="시작일" required value="${f.from}"> – <input type="date" name="end" aria-label="종료일" required value="${f.to}">${btn("dates","적용")}</form>`:""}
      </div>`;
  }
  function stats(cards){
    return `<div class="lh-stats">${cards.map(([key,label,n])=>{
      const tag=key?"button":"div";
      return `<${tag} class="lh-stat ${key==="pending"&&n?"lh-alert":""}" ${key?'data-do="status" data-val="'+key+'" aria-pressed="'+(status===key)+'"':""}><span>${label}</span><strong>${n}</strong></${tag}>`;
    }).join("")}</div>`;
  }
  const pending=items=>items.reduce((n,e)=>n+e.claims.filter(w=>!w.decision).length,0);
  function paged(items,render){
    if(!items.length)return empty("해당하는 기록이 없어요.");
    const max=Math.ceil(items.length/size);
    page=Math.min(page,max-1);
    return items.slice(page*size,page*size+size).map(render).join("")+(max<=1?"":`
      <div class="lh-pager">${page?btn("page","이전",-1):""}<b>${page+1} / ${max}</b>${page+1<max?btn("page","다음",1):""}</div>`);
  }
  function draw(){
    if(!STATE.user?.isAdmin)return;
    claims=[];
    root.innerHTML=toolbar()+(partial?'<p data-retry role="status">일부 기록을 불러오지 못해 확인된 기록만 표시합니다.</p>':'')+'<div id="lh-body"></div>';
    body();
  }
  function body(){
    claims=[];
    const area=document.getElementById("lh-body");
    const filtered=A.filter(events,f);
    if(f.review){
      const rows=filtered.map(e=>({...e,claims:e.claims.filter(w=>(w.decision||"pending")===f.queue)})).filter(e=>e.claims.length);
      shown=rows;
      area.innerHTML=`<div class="lh-line"><h3>${rows.reduce((sum,r)=>sum+r.claims.length,0)}건</h3></div>`+reviewList(rows,false,true);
      return;
    }
    if(f.code){
      const s=A.stats(filtered);
      area.innerHTML=stats([[null,"학습 일수",s.days+"일"],[null,"최초 평균",s.first],[null,"최종 평균",s.last],[null,s.missing?"기록된 시간":"총 학습 시간",clock(s.elapsed)]])+
        `<p class="lh-note">제출 ${s.count}회　누적 ${s.questions}문항 (반복 포함)　평균은 오답 재시험을 제외하고 해당 점수가 있는 기록만 계산해요.${s.missing?" 시간 미기록 "+s.missing+"건.":""}</p>
        <div class="lh-tabs">${Object.entries(tabs).map(([k,v])=>btn("tab",v+(k==="claims"&&s.pending?" "+s.pending:""),k,k===tab)).join("")}</div>`;
      shown=filtered;
      if(tab==="calendar")area.insertAdjacentHTML("beforeend",calendar(filtered));
      if(tab==="wrong"){
        const wrong=A.frequent(filtered);
        area.insertAdjacentHTML("beforeend",`<p class="lh-note">저장된 오답을 영어 단어별로 합산해요. 참작으로 인정된 답은 제외해요.${filtered.some(e=>e.missing)?" 과거 학습의 중간 오답은 저장되지 않았어요.":""}</p>
          <div class="lh-panel">${paged(wrong,w=>`<div class="lh-freq"><strong lang="en">${esc(w.word)}</strong><span>${esc([...w.meanings].join(" / "))}</span><b>${w.count}회</b></div>`)}</div>`);
      }else if(tab==="claims")area.insertAdjacentHTML("beforeend",reviewList(filtered,false));
      else area.insertAdjacentHTML("beforeend",historyList(shown));
      return;
    }
    const byCode=new Map();
    for(const e of filtered){
      if(!byCode.has(e.code))byCode.set(e.code,[]);
      byCode.get(e.code).push(e);
    }
    const q=query.trim().toLowerCase();
    const students=[];
    for(const [code,name] of people){
      if(!registered.has(code)&&!byCode.has(code))continue;
      if(!(name+" "+code).toLowerCase().includes(q))continue;
      const data=byCode.get(code)||[];
      const records=A.group(data.filter(e=>!e.practice));
      const wait=pending(data);
      students.push({name,code,data,wait,records,latest:records[0]});
    }
    students.sort((a,b)=>(b.latest?.at??-1)-(a.latest?.at??-1)||a.name.localeCompare(b.name,"ko"));
    const active=students.filter(s=>s.latest).length;
    const list=students.filter(s=>status==="all"||status==="active"&&s.latest||status==="empty"&&!s.latest||status==="pending"&&s.wait);
    shown=list.flatMap(s=>s.data);
    if(!area.querySelector("#lh-query")){
      area.innerHTML=`<div id="lh-student-stats"></div><div class="lh-line"><h3></h3>
        <input id="lh-query" type="search" aria-label="학생 이름 또는 코드 검색" placeholder="학생 이름 또는 코드 검색" value="${esc(query)}"></div>
        <div id="lh-rows"></div>`;
    }
    area.querySelector("#lh-student-stats").innerHTML=stats([["all","전체 학생",students.length],["active","기록 있음",active],["empty",partial?"미확인":"기록 없음",students.length-active],["pending","참작 검토 대기",pending(students.flatMap(s=>s.data))]]);
    area.querySelector("h3").innerHTML=`${status==="pending"?"참작 검토":"학생별 현황"} <small>${list.length}명</small>`;
    area.querySelector("#lh-rows").innerHTML=status==="pending"?reviewList(shown,true):`<div class="lh-panel">
        <div class="lh-grid lh-labels"><span>학생</span><span>최근 학습 범위</span><span>유형</span><span>최초</span><span>최종</span><span>소요 시간</span><span>참작 대기</span></div>
        ${paged(list,studentRow)}</div>
        <p class="lh-note">선택한 조건에서 가장 최근에 제출한 결과예요. 단어장 열람과 진행 중인 학습은 포함하지 않아요. ‘—’는 해당 기록이 없다는 뜻이에요.</p>`;
  }
  function studentRow({code,name,latest:e,records,wait}){
    return `<button class="lh-grid lh-person" data-do="person" data-val="${esc(code)}">
      <span><strong>${esc(name)} ›</strong><small>${esc(code.slice(-4))}${registered.has(code)?"":"　이전 학생"}</small></span>
      ${e?`<span><strong>${esc(e.title)}</strong><small>${when(e)}${records.length>1?"　외 "+(records.length-1)+"건":""}</small></span>
      <span>${tag(e)}<small>${esc(e.form)}</small></span>
      <span data-label="최초">${A.score(e.first,e.total)}</span><span data-label="최종">${A.score(e.last,e.total)}</span>
      <span data-label="소요">${clock(e.elapsed)}</span>`:`<span class="lh-none">${partial?"미확인":"기록 없음"}</span>`}
      <span class="${wait?"lh-wait":""}" data-label="참작">${wait?wait+"건":"—"}</span></button>`;
  }
  function tag(e){return `<b class="lh-tag ${e.program==="STEP FIT"?"lh-step":""}">${e.program==="STEP FIT"?"단어 워크북":"단어장 학습"}</b>`;}
  function historyList(items){
    return paged(A.group(items),e=>`<article class="lh-panel lh-log">
      <div class="lh-line"><div>${tag(e)} <b>${esc(e.form)}</b></div><small>${when(e)}　${clock(e.elapsed)}</small></div>
      <h3>${esc(e.title)}</h3>
      <div class="lh-path">${e.steps.map(step=>`<div>
        <small>${esc(step.label)}</small><strong>${A.score(step.value,step.total)} <small>${pct(step.value,step.total)}</small></strong>
        ${step.at?`<small>${when(stampFor(step.at))}　${clock(step.elapsed)}${step.raw!==step.value?"　최초 "+step.raw+"/"+step.total:""}</small>`:""}</div>`).join("")}</div>
      ${e.missing?'<p class="lh-note">이전 학습은 중간 오답 단어가 저장되지 않았어요.</p>':""}
      ${e.wrong.length?`<details><summary>오답 ${e.wrong.length}개</summary>${e.wrong.map(w=>answer(w,false)).join("")}</details>`:""}
      ${e.claims.length?`<details><summary>참작 ${e.claims.length}개　검토 대기 ${pending([e])}개</summary>${e.claims.map(w=>answer(w,true)).join("")}</details>`:""}
      </article>`);
  }
  function stampFor(at){return {at,day:A.day(new Date(at))};}
  function answer(w,review){
    const i=review?claims.push(w)-1:null;
    return `<div class="lh-answer">
      <div><strong lang="en">${esc(w.word)}</strong><small>${esc(w.stage)}</small></div>
      <div>학생 답　${esc(w.attempt?.replaceAll?.(" · ","　")??(w.timedOut?"시간 초과":"미기록"))||"미입력"}<small>정답　${esc(w.answer||w.meaning)}</small></div>
      ${review?`<div class="lh-tools" data-index="${i}">${w.decision?`<b>${esc(statuses[w.decision])}</b>`:
        btn("decide","이번만 인정","accept")+(w.mode==="typing"?btn("decide","정답 추가","add"):"")+btn("decide","오답 처리","reject",false,"lh-danger")}</div>`:""}
    </div>`;
  }
  function reviewList(items,onlyPending,showNames=false){
    const pairs=items.flatMap(e=>e.claims.filter(w=>!onlyPending||!w.decision).map(w=>({e,w})));
    pairs.sort((a,b)=>Number(!!a.w.decision)-Number(!!b.w.decision)||b.e.at-a.e.at);
    return pairs.length?paged(pairs,({e,w})=>`<article class="lh-panel lh-log">
      <div class="lh-line"><div>${onlyPending||showNames?btn("person",people.get(e.code)+" ›",e.code):""} ${tag(e)} ${esc(e.title)}　${esc(e.form)}</div>
      <small>${when(e)}</small></div>${answer(w,true)}</article>`):empty("해당하는 참작 내역이 없어요.");
  }
  function calendar(items){
    const start=A.date(month+"-01"),startDay=(start.getDay()+6)%7;
    const end=new Date(start.getFullYear(),start.getMonth()+1,0);
    const counts=new Map();
    for(const e of items)if(!e.practice)counts.set(e.day,(counts.get(e.day)||0)+1);
    shown=items.filter(e=>selected?e.day===selected:e.day.startsWith(month));
    let cells="";
    for(let i=1;i<=end.getDate();i++){
      const key=month+"-"+String(i).padStart(2,"0"),n=counts.get(key)||0;
      const outside=f.from&&key<f.from||f.to&&key>f.to;
      cells+=`<button data-do="day" data-val="${key}" ${i===1?'style="grid-column:'+(startDay+1)+'"':""}
        aria-pressed="${selected===key}" class="${n?"lh-has":""}" ${outside?"disabled":""}>${i}<small>${n?n+"회":"　"}</small></button>`;
    }
    return `<div class="lh-panel lh-log"><div class="lh-line">${btn("shift","‹ 이전 달",-1)}<b>${month.replace("-","년 ")}월</b>${btn("shift","다음 달 ›",1)}</div>
      <div class="lh-calendar">${[..."월화수목금토일"].map(v=>"<b>"+v+"</b>").join("")}${cells}</div></div>
      <div class="lh-line"><h3>${selected||month} 기록</h3>${selected?btn("day","선택 해제"):""}</div>`;
  }
  async function decide(w,value){
    if(!w||w.decision||!Object.hasOwn(statuses,value))return;
    if(w.row)return WordReview.decide(w.row,w.index,value);
    if(value==="reject"&&!confirm("오답으로 처리할까요? 이후에 다시 맞히지 않은 문제는 재학습 대상으로 돌아가요."))return;
    const source=db.find(d=>d.course.id===w.course);
    const next={...source,review:{...source.review,[w.key]:value},extras:{...source.extras}};
    if(value==="add"){
      const answer=prompt("같은 교재와 범위의 이 단어에 추가할 뜻을 확인하세요.",w.attempt)?.trim();
      if(!answer||!StepRules.clean(answer))return;
      const list=source.extras[w.item]||[];
      if(!list.some(v=>StepRules.clean(v)===StepRules.clean(answer)))next.extras[w.item]=[...list,answer];
    }
    const saved=await StepStore.teacher(next,source);
    Object.assign(source,next);
    return saved?"saved":"changed";
  }
  function copy(){
    const lines=[...shown].sort((a,b)=>b.at-a.at).map(e=>
      [when(e),people.get(e.code),e.program==="STEP FIT"?"단어 워크북":"단어장 학습",e.title,e.form,...e.steps.map(s=>s.label+" "+A.score(s.value,s.total)),clock(e.elapsed),
        "오답 "+(e.wrong.map(w=>w.word).join(", ")||"없음"),"참작 "+e.claims.length+"건"].join(" | "));
    if(!lines.length)return showToast("복사할 기록이 없어요.");
    clipCopy(lines.join("\n"),"현재 기록을 복사했어요.");
  }
  root.addEventListener("click",async ev=>{
    const b=ev.target.closest("[data-do]");
    if(!b||!STATE.user?.isAdmin||b.disabled||root.inert)return;
    const {do:act,val}=b.dataset;
    if(act==="queue"){f.queue=val;page=0;draw();return;}
    if(act==="person"&&f.review)return FitNav.open("records",{code:val});
    if(act==="refresh")return open(true);
    if(act==="parent"&&f.code){
      const scope=tab==="calendar"&&selected?{...f,from:selected,to:selected}:f;
      return clipCopy(A.report(people.get(f.code),scope,A.filter(events,scope)),"학부모용 요약을 복사했어요.");
    }
    if(act==="copy")return copy();
    if(act==="dates")return b.closest("form").requestSubmit();
    if(act==="decide"){
      const id=++token;
      loading=false;
      root.inert=true;
      try{
        const result=await decide(claims[b.parentElement.dataset.index],val);
        if(result&&id===token){
          if(result==="removed"){root.inert=false;return open(true);}
          collect();body();
          if(result==="saved")showToast("검토 결과를 저장했어요.");
          if(result==="changed")showToast("다른 검토 결과가 먼저 저장돼 최신 내용을 표시했어요.");
        }
      }catch{if(id===token)showToast("저장 여부를 확인하지 못했어요. 다시 시도해 주세요.");}
      finally{if(id===token)root.inert=false;}
      return;
    }
    if(act==="page"){
      page+=Number(val);body();
      document.querySelector("#lh-body .lh-line, #lh-body .lh-tabs")?.scrollIntoView({block:"start"});
      return;
    }
    page=0;
    if(act==="status"){status=val;body();return;}
    if(act==="person"||act==="back"){
      if(act==="person"){beforePerson={...f};f.code=val;}
      else if(beforePerson){f=beforePerson;month=(f.to||A.day(new Date())).slice(0,7);}
      else f.code="";
      tab="log";selected="";
      window.scrollTo(0,0);
    }
    if(act==="tab"){
      tab=val;
      if(tab==="calendar"&&(f.kind==="today"||f.kind==="yesterday")){
        month=f.from.slice(0,7);setMonth(0);
      }
    }
    if(act==="day")selected=selected===val?"":val;
    if(act==="shift")setMonth(Number(val));
    if(act==="period"){
      selected="";
      if(val==="custom"){
        if(!f.from)period("month");
        f.kind="custom";
      }else period(val);
    }
    draw();
  });
  function setMonth(diff){
    const d=A.date(month+"-01");
    d.setMonth(d.getMonth()+diff);
    f.from=A.day(d);
    month=f.from.slice(0,7);
    d.setMonth(d.getMonth()+1,0);
    f.to=A.day(d);
    f.kind="custom";selected="";
  }
  root.addEventListener("submit",ev=>{
    ev.preventDefault();
    const data=new FormData(ev.target);
    const from=data.get("start"),to=data.get("end");
    if(from>to)return showToast("시작일을 종료일보다 앞에 지정해 주세요.");
    Object.assign(f,{from,to,kind:"custom"});
    page=0;selected="";month=to.slice(0,7);draw();
  });
  root.addEventListener("change",ev=>{
    const field=ev.target.dataset.filter;
    if(field){f[field]=ev.target.value;page=0;body();}
  });
  root.addEventListener("input",ev=>{
    if(ev.target.id!=="lh-query")return;
    query=ev.target.value;page=0;
    body();
  });
  reset();
  return {open,reset,snapshot};
})();
