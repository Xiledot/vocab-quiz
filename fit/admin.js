const FitAdmin=(()=>{
  const $=id=>document.getElementById(id),h=escapeHtml,A=Activity;
  const dash=$("admin-dashboard"),root=$("admin-students"),dlg=$("fit-dialog");
  const btn=(k,t,v="",style="btn-ghost")=>`<button type="button" data-manage="${k}" data-v="${h(v)}" class="btn ${style}">${h(t)}</button>`;
  const primary=(k,t,v)=>btn(k,t,v,"btn-primary");
  const option=(v,t)=>`<option value="${h(v)}">${h(t)}</option>`;
  const student=c=>STATE.students.find(s=>s.code===c);
  const label=e=>e.program==="STEP FIT"?"워크북 "+e.step+"단계":e.form.replaceAll(" · ","　");
  const score=e=>A.score(e.first,e.total)+(e.last!=null?" → "+A.score(e.last,e.total):"");
  const date=e=>e.day?e.day.slice(5)+" "+A.time(e.at):"날짜 미상";
  let groups=new Map(),chosen=new Set(),last=new Map(),busy=false,serial=0,draft,filter="",roster=[],loaded=false;
  async function classes(){
    const map=new Map();
    try{
      const data=await WordReview.pages("select=id,student_code,wrong_words&id=like.-wf1-class-*");
      if(!STATE.user?.isAdmin)return;
      for(const r of data)if(String(r.id).startsWith("-wf1-class-"))map.set(r.student_code,String(r.wrong_words?.[0]?.group||""));
      groups=map;loaded=true;
    }catch{loaded=false;showToast("반 정보를 불러오지 못했어요.");}
  }
  function reset(){
    serial++;loading=partial=false;groups.clear();last.clear();chosen.clear();filter="";loaded=false;
    dlg.close();dlg.replaceChildren();root.replaceChildren();dash.replaceChildren();draft=null;
  }
  function recent(s){
    const e=last.get(s.code);
    return e?`<strong>${h(e.title)}</strong><small>${h(label(e))}　${score(e)}　${date(e)}</small>`:partial?"미확인":"기록 없음";
  }
  let loading=false,partial=false;
  async function dashboard(quiet=false,forRoster=false){
    const target=forRoster?root:dash;
    if(quiet&&(loading||!FitNav.canRefresh(target)))return;
    loading=true;
    const active=++serial;
    if(!quiet)dash.innerHTML='<div class="lh-empty">오늘의 학습 현황을 불러오고 있어요.</div>';
    try{
      const next=await LearningHistory.snapshot();
      if(active!==serial||!STATE.user?.isAdmin||(quiet&&!FitNav.canRefresh(target)))return;
      const {events}=next;
      partial=next.partial;
      const known=new Map(STATE.students.map(s=>[s.code,s]));
      const valid=events.filter(e=>known.has(e.code));
      const attempts=valid.filter(e=>!e.practice);
      const today=A.day(new Date());
      const daily=A.group(attempts.filter(e=>e.day===today));
      const done=new Set(daily.map(e=>e.code));
      const pending=events.flatMap(e=>e.claims.filter(c=>!c.decision).map(c=>({e,c})));
      last.clear();
      for(const e of A.group(attempts))if(!last.has(e.code))last.set(e.code,e);
      const inactive=STATE.students.filter(s=>!done.has(s.code)).sort((a,b)=>(last.get(a.code)?.at||0)-(last.get(b.code)?.at||0));
      $("fit-pending").textContent=pending.length||"";
      const stats=[["roster","전체 학생",STATE.students.length],["active","오늘 학습",done.size],["empty",partial?"오늘 미확인":"오늘 기록 없음",inactive.length],["review","참작 대기",pending.length]];
      dash.innerHTML=`<div class="fit-head"><h2>${new Date().toLocaleDateString("ko-KR",{month:"long",day:"numeric",weekday:"long"})}</h2><div>${btn("refresh","새로고침")}${btn("register","학생 등록")}${btn("new","단어장 등록")}${primary("worksheets","워크시트 제작")}</div></div>
      ${partial?'<p data-retry role="status">일부 기록을 불러오지 못해 확인된 기록만 표시합니다.</p>':""}
      <div class="fit-stats">${stats.map(([k,t,n])=>`<button data-manage="${k}"><span>${t}</span><b>${n}</b></button>`).join("")}</div>
      <section class="fit-panel"><div class="fit-head"><h3>최근 학습</h3>${btn("records","전체 보기")}</div>
      ${daily.length?'<div class="fit-recent fit-cols"><span>학생</span><span>학습 범위</span><span>유형</span><span>최초 → 최종</span><span>소요 시간</span><span>제출</span></div>':""}
      ${daily.slice(0,8).map(e=>`<button class="fit-recent" data-manage="person" data-v="${h(e.code)}"><b>${h(known.get(e.code).name)}</b><span>${h(e.title)}</span><span>${h(label(e))}</span><strong>${score(e)}</strong><span>${Number.isFinite(e.elapsed)?formatMasteryDuration(e.elapsed):"—"}</span><time>${A.time(e.at)}</time></button>`).join("")||'<div class="lh-empty">오늘 제출된 기록이 없어요.</div>'}</section>
      <div class="fit-split"><section class="fit-panel"><div class="fit-head"><h3>참작 대기</h3>${btn("review","검토하기")}</div>
        ${pending.slice(0,6).map(({e,c})=>`<button class="fit-mini" data-manage="review"><b>${h(known.get(e.code)?.name||"이전 학생")}</b><span>${h(c.word)}</span><small>${date(e)}</small></button>`).join("")||'<div class="lh-empty">검토할 답안이 없어요.</div>'}</section>
        <section class="fit-panel"><div class="fit-head"><h3>${partial?"오늘 기록 미확인":"오늘 기록이 없는 학생"}</h3>${btn("empty","전체 보기")}</div>
        ${inactive.slice(0,6).map(s=>`<button class="fit-mini" data-manage="person" data-v="${h(s.code)}"><b>${h(s.name)}</b><small>${last.has(s.code)?"최근 "+date(last.get(s.code)):partial?"미확인":"아직 기록 없음"}</small></button>`).join("")||'<div class="lh-empty">모두 학습했어요.</div>'}</section></div>`;
      if(forRoster&&$("fit-roster")){
        root.querySelectorAll("[data-recent]").forEach(el=>{
          const s=student(el.dataset.recent);
          if(s)el.innerHTML=recent(s);
        });
      }else if(!quiet&&$("fit-roster"))list();
      return !partial;
    }catch(e){
      if(active!==serial)return;
      console.error(e);
      if(quiet&&dash.querySelector(".fit-stats")){
        if(!dash.querySelector("[data-stale]"))dash.insertAdjacentHTML("afterbegin",'<p data-stale role="status">갱신하지 못해 이전 기록을 표시합니다.</p>');
      }else dash.innerHTML='<div data-retry>학습 기록을 불러오지 못했어요. '+btn("refresh","다시 시도")+'</div>';
    }finally{if(active===serial)loading=false;}
  }
  function students(arg){
    chosen.clear();
    const names=[...new Set(STATE.students.map(s=>groups.get(s.code)).filter(Boolean))].sort();
    if(!names.includes(filter))filter="";
    root.innerHTML=`<div class="fit-head"><h2>학생 관리</h2><div>${btn("refreshStudents","새로고침")}${primary("register","학생 등록")}</div></div>
      <div id="fit-add" class="fit-line fit-panel" hidden><input id="new-s-code" placeholder="학생 코드 (끝 4자리로 로그인)"><input id="new-s-name" placeholder="이름"><button id="new-student-save" class="btn btn-primary" onclick="addStudent()">등록</button></div>
      <section class="fit-panel"><div class="fit-line"><input id="fit-search" type="search" aria-label="학생 검색" placeholder="이름 또는 학생 코드">
        <select id="fit-class" aria-label="반 선택">${option("","전체 반")}${names.map(n=>option(n,n)).join("")}${option("-","반 미지정")}</select>
        <select id="fit-assigned" aria-label="배정 상태"><option value="">전체 학생</option><option value="yes">배정 완료</option><option value="no">미배정</option></select>
        ${btn("group","반 지정")}${primary("bulk","선택 배정")}</div>
        <div class="fit-line"><label><input type="checkbox" id="fit-check"> 검색 결과 전체</label><strong id="fit-n"></strong>${btn("clear","선택 해제")}</div>
        <div class="fit-row fit-cols"><span></span><span>학생</span><span>반</span><span>배정</span><span>최근 학습</span><span>관리</span></div><div id="fit-roster"></div></section>`;
    $("fit-class").value=filter;
    $("fit-search").oninput=list;
    $("fit-assigned").onchange=list;
    $("fit-class").onchange=e=>{filter=e.target.value;chosen.clear();list();};
    $("fit-check").onchange=e=>{for(const s of roster)e.target.checked?chosen.add(s.code):chosen.delete(s.code);list();};
    list();
    if(arg==="add")$("fit-add").hidden=false;
    if(arg?.book)fromBook(arg.book);
  }
  function list(){
    const q=$("fit-search").value.toLowerCase().trim(),status=$("fit-assigned").value;
    roster=STATE.students.filter(s=>(s.name+" "+s.code).toLowerCase().includes(q)&&(!filter||(groups.get(s.code)||"-")===filter)&&(!status||status===(s.allowedWs?.length===0?"no":"yes")));
    $("fit-roster").innerHTML=roster.map(s=>`<div class="fit-row">
      <label><input type="checkbox" data-pupil="${h(s.code)}" aria-label="${h(s.name)} 선택" ${chosen.has(s.code)?"checked":""}></label>
      <button data-manage="person" data-v="${h(s.code)}"><b>${h(s.name)} ›</b><small>${h(s.code.slice(-4))}</small></button>
      <span>${h(groups.get(s.code)||"미지정")}</span><span>${s.allowedWs===null?"전체 허용":s.allowedWs.length?s.allowedWs.length+"개":"미배정"}</span>
      <div data-recent="${h(s.code)}">${recent(s)}</div><div>${btn("assign","배정",s.code)}${btn("profile","정보",s.code)}</div></div>`).join("")||'<div class="lh-empty">해당하는 학생이 없어요.</div>';
    $("fit-roster").onchange=e=>{const c=e.target.dataset.pupil;if(c){e.target.checked?chosen.add(c):chosen.delete(c);count();}};
    count();
  }
  function count(){
    $("fit-n").textContent=roster.length+"명 중 "+roster.filter(s=>chosen.has(s.code)).length+"명 선택 (총 "+chosen.size+"명)";
    $("fit-check").checked=!!roster.length&&roster.every(s=>chosen.has(s.code));
  }
  function modal(title,html,footer){
    dlg.innerHTML=`<div class="fit-head"><h2>${h(title)}</h2>${btn("close","닫기")}</div>${html}<footer>${footer}</footer>`;
    if(!dlg.open)dlg.showModal();
  }
  function targets(codes){return codes.map(c=>student(c)?.name).join(", ");}
  async function patch(codes,values){
    const failed=[];
    for(const code of codes){
      const changes=values(student(code));
      if(changes&&!await sbPatch("students",{code},changes))failed.push(code);
    }
    clearCache("students");await loadStudents(true);
    dlg.close();students();
    const link=document.querySelector('#ws-editor-wrap [data-link="assign"]');
    if(link)link.textContent="학생 배정 ("+STATE.students.filter(s=>s.allowedWs===null||s.allowedWs.includes(editingWsId)).length+")";
    showToast(failed.length?"저장 실패 "+targets(failed):"저장했어요.");
  }
  function assign(codes){
    const single=codes.length===1?student(codes[0]):null;
    draft={codes,mode:single?single.allowedWs===null?"all":"replace":"add",ids:new Set(single?.allowedWs||[])};
    const recent=lget("fit-recent")||[];
    const books=STATE.wordsets.slice().sort((a,b)=>recent.includes(a.id)===recent.includes(b.id)?0:recent.includes(a.id)?-1:1);
    modal(single?single.name+" 학생 단어장 배정":"단어장 일괄 배정",
      `<p>${h(targets(codes))}</p><div class="fit-line"><select id="fit-mode" aria-label="배정 방식">
        ${single?"":'<option value="add">기존 배정에 추가</option><option value="remove">기존 배정에서 해제</option>'}
        ${option("replace",single?"선택 배정":"선택한 교재로 교체")}${option("all","전체 허용")}</select>
        <select id="fit-copy" aria-label="배정 복사">${option("","다른 학생에게서 복사")}${STATE.students.filter(s=>!codes.includes(s.code)).map(s=>option(s.code,s.name+" "+s.code.slice(-4))).join("")}</select></div>
        <div id="fit-lists" class="fit-split"><section><h3>교재 찾기</h3>
          <div class="fit-line"><input id="fit-q1" type="search" placeholder="교재 검색"><select id="fit-cat">${option("","전체 분류")}${CATEGORIES.map(c=>option(c,c)).join("")}</select></div><div id="fit-free"></div></section>
          <section><h3 id="fit-chosen"></h3><div class="fit-line"><input type="search" id="fit-q2" placeholder="선택한 교재 검색"></div><div id="fit-owned"></div></section></div><p id="fit-diff"></p>`,primary("apply","변경사항 저장"));
    $("fit-mode").value=draft.mode;
    function render(){
      $("fit-lists").hidden=draft.mode==="all";
      $("fit-chosen").textContent=(draft.mode==="remove"?"해제할 교재 ":"선택한 교재 ")+draft.ids.size+"개";
      const old=single?.allowedWs||[];
      $("fit-diff").textContent=draft.mode==="all"?"앞으로 등록될 교재도 모두 공개돼요.":single&&single.allowedWs!==null?
        "추가 "+[...draft.ids].filter(id=>!old.includes(id)).length+"개　해제 "+old.filter(id=>!draft.ids.has(id)).length+"개":
        {replace:"선택한 교재만 허용해요.",add:"기존 배정을 유지하고 추가해요.",remove:"전체 허용 학생은 남은 교재만 선택 배정으로 변경돼요."}[draft.mode];
      for(const owned of [false,true]){
        const q=$(owned?"fit-q2":"fit-q1").value.trim().toLowerCase();
        $(owned?"fit-owned":"fit-free").innerHTML=books.filter(w=>draft.ids.has(w.id)===owned&&(!q||[w.name,w.category,...w.lectures].join(" ").toLowerCase().includes(q))&&(owned||!$("fit-cat").value||canonicalCategory(w.category)===$("fit-cat").value))
          .map(w=>`<button class="fit-mini" data-pick="${h(w.id)}"><span>${h(w.name)}<small>${h(w.category)}　${w.words.length}개</small></span><b>${owned?"×":"＋"}</b></button>`).join("")||'<div class="lh-empty">교재 없음</div>';
      }
    }
    $("fit-mode").onchange=e=>{draft.mode=e.target.value;render();};
    $("fit-copy").onchange=e=>{const s=student(e.target.value);if(!s)return;draft.mode=$("fit-mode").value=s.allowedWs===null?"all":"replace";draft.ids=new Set(s.allowedWs||[]);render();};
    $("fit-q1").oninput=$("fit-q2").oninput=$("fit-cat").onchange=render;
    $("fit-lists").onclick=e=>{const id=e.target.closest("[data-pick]")?.dataset.pick;if(!id)return;
      if(draft.ids.has(id))draft.ids.delete(id);else draft.ids.add(id);render();};
    render();
  }
  function fromBook(id){
    const w=book(id);
    draft={id};
    modal(w.name+" 배정",`<input type="search" id="fit-find-student" placeholder="이름 또는 반 검색"><div class="fit-people">${STATE.students.map(s=>`<label><input type="checkbox" value="${h(s.code)}" ${s.allowedWs===null||s.allowedWs.includes(id)?"checked":""} ${s.allowedWs===null?"disabled":""}> ${h(s.name)}　${h(groups.get(s.code))} ${s.allowedWs===null?"전체 허용":""}</label>`).join("")}</div>`,primary("toStudents","변경사항 저장"));
    $("fit-find-student").oninput=e=>dlg.querySelectorAll("label").forEach(l=>l.hidden=!l.textContent.includes(e.target.value.trim()));
  }
  function book(id){return STATE.wordsets.find(w=>w.id===id);}

  async function handle(e){
    const b=e.target.closest("[data-manage]");
    if(!b||!STATE.user?.isAdmin||busy)return;
    const {manage:k,v}=b.dataset;
    if(["group","bulk"].includes(k)&&!chosen.size)return showToast("학생을 먼저 선택하세요.");
    switch(k){
      case "close":dlg.close();return;
      case "refresh":return dashboard();
      case "refreshStudents":await Promise.all([loadStudents(true),classes(),dashboard()]);students();return;
      case "register":if(dash.contains(b))return FitNav.open("students","add");
        $("fit-add").hidden=!$("fit-add").hidden;$("new-s-code").focus();return;
      case "new":FitNav.open("wordsets");showWsEditor(null,null);return;
      case "worksheets":case "records":case "review":return FitNav.open(k);
      case "person":return FitNav.open("records",{code:v});
      case "active":case "empty":return FitNav.open("records",{status:k});
      case "roster":return FitNav.open("students");
      case "clear":chosen.clear();list();return;
      case "assign":return assign([v]);
      case "bulk":return assign([...chosen]);
      case "group":
        if(!loaded)return showToast("반 정보를 새로고침해 주세요.");
        modal("반 지정",`<p>${h(targets([...chosen]))}</p><input id="fit-group" list="fit-groups" placeholder="반 이름 (비우면 미지정)"><datalist id="fit-groups">${[...new Set(groups.values())].map(g=>option(g,g)).join("")}</datalist>`,primary("saveGroup","반 저장"));return;
      case "profile":{
        const s=student(v);
        modal("학생 정보",`<small>학생 코드 ${h(s.code)}</small><label>이름<input id="fit-name" value="${h(s.name)}"></label>`,btn("delete","학생 삭제",v,"btn-danger")+primary("rename","이름 저장",v));return;
      }
    }
    busy=true;dlg.inert=true;
    try{
      if(k==="delete"){dlg.close();await removeStudent(v);}
      if(k==="rename"&&$("fit-name").value.trim())await patch([v],()=>({name:$("fit-name").value.trim()}));
      if(k==="saveGroup"){
        const group=$("fit-group").value.trim();
        if(group==="-"||!group&&!confirm("선택한 학생의 반 지정을 해제할까요?"))return;
        const data=await Promise.all([...chosen].map(async code=>({id:"-wf1-class-"+await pronunciationId("fit/group/"+code),
          student_code:code,student_name:"FIT",set_name:"반 지정",total:0,correct:0,wrong:0,wrong_words:[{group}],date:new Date().toISOString()})));
        if(!await sbPost("records",data,true))return showToast("반 저장에 실패했어요.");
        for(const c of chosen)groups.set(c,group);
        dlg.close();filter=group;students();showToast("반을 저장했어요.");
      }
      if(k==="toStudents"){
        const changes=new Map([...dlg.querySelectorAll("input[type=checkbox]:enabled")].filter(c=>c.defaultChecked!==c.checked).map(c=>[c.value,c.checked]));
        if(!changes.size){dlg.close();return;}
        await patch([...changes.keys()],s=>({allowed_ws:changes.get(s.code)?[...s.allowedWs,draft.id]:s.allowedWs.filter(id=>id!==draft.id)}));
      }
      if(k==="apply"){
        const {codes,ids,mode}=draft;
        if((mode==="remove"||mode==="add")&&!ids.size)return alert("먼저 교재를 선택해 주세요.");
        if(mode==="remove"&&codes.some(c=>student(c).allowedWs===null)&&!confirm("전체 허용 학생도 선택한 교재를 제외한 현재 단어장만 볼 수 있게 바꿀까요?"))return;
        if(mode==="all"&&!confirm("앞으로 추가되는 단어장까지 모두 허용할까요?"))return;
        if(mode==="replace"&&(!ids.size||codes.length>1)&&!confirm(codes.length+"명의 기존 배정을 선택한 "+ids.size+"개로 교체할까요?"))return;
        if(mode!=="all")lset("fit-recent",[...ids].slice(-6));
        await patch(codes,s=>{
          if(mode==="add"&&s.allowedWs===null)return null;
          const old=s.allowedWs??STATE.wordsets.map(w=>w.id);
          const allowed_ws=mode==="all"?null:mode==="add"?[...new Set([...old,...ids])]:mode==="remove"?old.filter(id=>!ids.has(id)):[...ids];
          return {allowed_ws};
        });
      }
    }finally{busy=false;dlg.inert=false;}
  }
  for(const el of [root,dlg,dash])el.addEventListener("click",handle);
  return {dashboard,students,classes,reset,fromBook,group:code=>groups.get(code)||""};
})();
