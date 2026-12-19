// Admin-only view for per-student sentence structure (구조 학습) records stored under `-sf1-book-structure-v1-*`.
const FitStructureAdmin=(()=>{
  const PREFIX=typeof FitStructure!=="undefined"&&FitStructure.REMOTE_PREFIX?FitStructure.REMOTE_PREFIX:"-sf1-book-structure-v1-";
  const $=id=>document.getElementById(id);
  const h=v=>escapeHtml(String(v??""));

  let dataset=null;
  let sentenceMap=new Map();
  let recordsByCode=new Map(); // student.code -> { remoteId, studentHash, date, progress, resets }
  let groupsByCode=new Map();  // student.code -> className
  let loading=false,serial=0,busyReset=false;

  const ui={
    query:"",
    cls:"",
    sort:"recent",        // "recent" | "done" | "name"
    onlyActive:false,
    selectedCode:null,
    bookTab:"start-up",   // "start-up" | "build-up" | "essential" | "mistakes"
    selectedSentId:null
  };

  function reset(){
    serial++;
    loading=false;
    busyReset=false;
    recordsByCode.clear();
    groupsByCode.clear();
    ui.selectedCode=null;
    ui.selectedSentId=null;
    ui.query="";
    ui.cls="";
    ui.onlyActive=false;
    const root=$("admin-structure");
    if(root)root.replaceChildren();
  }

  async function ensureDataset(){
    if(dataset)return dataset;
    const res=await fetch("./structure/data/passages.json",{cache:"no-store",signal:AbortSignal.timeout?.(15000)});
    if(!res.ok)throw Error("구조 학습 교재 데이터를 불러오지 못했어요.");
    dataset=await res.json();
    sentenceMap.clear();
    for(const book of dataset?.regular?.books||[]){
      for(const s of book.sentences||[]){
        sentenceMap.set(s.id,{...s,bookId:book.id,bookTitle:book.title});
      }
    }
    return dataset;
  }

  function formatWhen(iso){
    if(!iso)return "기록 없음";
    const d=new Date(iso);
    if(Number.isNaN(d.getTime()))return "기록 없음";
    const mm=String(d.getMonth()+1).padStart(2,"0");
    const dd=String(d.getDate()).padStart(2,"0");
    const hh=String(d.getHours()).padStart(2,"0");
    const mi=String(d.getMinutes()).padStart(2,"0");
    return `${mm}.${dd} ${hh}:${mi}`;
  }

  function computeStudentStats(code){
    const rec=recordsByCode.get(code);
    const prog=rec?.progress||{};
    const books=dataset?.regular?.books||[];
    const perBook={};
    let totalDone=0,totalAttempted=0,totalQ=0,correctQ=0,mistakeSents=0,latestAt=rec?.date||"";

    for(const b of books){
      let done=0,attempted=0,perfect=0;
      for(const s of b.sentences||[]){
        const r=prog[s.id];
        if(!r)continue;
        const outcomes=Array.isArray(r.outcomes)?r.outcomes:[];
        const hasWork=r.completed||outcomes.length>0||r.step>0;
        if(!hasWork)continue;
        attempted++;
        totalAttempted++;
        if(r.completed){
          done++;
          totalDone++;
          const mCount=Array.isArray(r.mistakes)?r.mistakes.length:0;
          if(mCount===0)perfect++;
          else mistakeSents++;
        }
        const t=Number(r.totalQ)||outcomes.length;
        const c=Number.isFinite(Number(r.correctQ))?Number(r.correctQ):outcomes.filter(Boolean).length;
        totalQ+=t;
        correctQ+=c;
        if(r.updatedAt&&String(r.updatedAt)>String(latestAt))latestAt=r.updatedAt;
      }
      perBook[b.id]={done,attempted,perfect,total:(b.sentences||[]).length};
    }
    const accuracy=totalQ?Math.round((correctQ/totalQ)*100):null;
    const totalSentences=books.reduce((n,b)=>n+(b.sentences?.length||0),0);
    return {perBook,totalDone,totalAttempted,totalSentences,totalQ,correctQ,accuracy,mistakeSents,latestAt};
  }

  async function loadData(){
    const root=$("admin-structure");
    if(!root||!STATE.user?.isAdmin)return;
    const active=++serial;
    loading=true;
    root.innerHTML='<div class="lh-empty">구조 학습 기록을 불러오고 있어요.</div>';
    try{
      const [ds,rows,classRows]=await Promise.all([
        ensureDataset(),
        WordReview.pages("select=id,student_code,date,total,correct,wrong,wrong_words&id=like."+PREFIX+"*"),
        WordReview.pages("select=id,student_code,wrong_words&id=like.-wf1-class-*").catch(()=>[])
      ]);
      if(active!==serial||!STATE.user?.isAdmin)return;

      groupsByCode.clear();
      for(const r of classRows||[]){
        if(String(r.id).startsWith("-wf1-class-")){
          groupsByCode.set(String(r.student_code),String(r.wrong_words?.[0]?.group||""));
        }
      }

      const byHash=new Map();
      for(const r of rows||[]){
        if(!String(r.id||"").startsWith(PREFIX))continue;
        const hash=String(r.id).slice(PREFIX.length);
        const payload=r.wrong_words?.[0];
        if(!payload||typeof payload!=="object")continue;
        byHash.set(hash,{
          remoteId:r.id,
          studentHash:hash,
          date:payload.updatedAt||r.date||"",
          progress:payload.progress&&typeof payload.progress==="object"?payload.progress:{},
          resets:payload.resets&&typeof payload.resets==="object"?payload.resets:{}
        });
      }

      recordsByCode.clear();
      await Promise.all((STATE.students||[]).map(async s=>{
        const hash=await pronunciationId("structure/student/"+s.code);
        const found=byHash.get(hash);
        if(found)recordsByCode.set(s.code,found);
      }));
      if(active!==serial||!STATE.user?.isAdmin)return;

      if(ui.selectedCode&&!STATE.students.some(s=>s.code===ui.selectedCode)){
        ui.selectedCode=null;
        ui.selectedSentId=null;
      }
      render();
    }catch(e){
      if(active!==serial)return;
      console.error(e);
      root.innerHTML='<div data-retry>구조 학습 기록을 불러오지 못했어요. <button type="button" class="btn btn-ghost" data-st-act="refresh">다시 시도</button></div>';
    }finally{
      if(active===serial)loading=false;
    }
  }

  function renderList(){
    const students=STATE.students||[];
    const books=dataset?.regular?.books||[];
    const enriched=students.map(s=>({
      student:s,
      cls:groupsByCode.get(s.code)||"",
      stats:computeStudentStats(s.code)
    }));

    const activeCount=enriched.filter(x=>x.stats.totalAttempted>0).length;
    const sumDone=enriched.reduce((n,x)=>n+x.stats.totalDone,0);
    const sumQ=enriched.reduce((n,x)=>n+x.stats.totalQ,0);
    const sumCorrect=enriched.reduce((n,x)=>n+x.stats.correctQ,0);
    const avgAcc=sumQ?Math.round((sumCorrect/sumQ)*100)+"%":"—";

    const classNames=[...new Set(enriched.map(x=>x.cls).filter(Boolean))].sort();
    const q=ui.query.trim().toLowerCase();

    const filtered=enriched.filter(x=>{
      if(q&&!(x.student.name+" "+x.student.code).toLowerCase().includes(q))return false;
      if(ui.cls==="-"&&x.cls)return false;
      if(ui.cls&&ui.cls!=="-"&&x.cls!==ui.cls)return false;
      if(ui.onlyActive&&x.stats.totalAttempted===0)return false;
      return true;
    }).sort((a,b)=>{
      if(ui.sort==="done")return b.stats.totalDone-a.stats.totalDone||String(b.stats.latestAt).localeCompare(String(a.stats.latestAt));
      if(ui.sort==="name")return a.student.name.localeCompare(b.student.name,"ko");
      // recent
      const atDiff=String(b.stats.latestAt||"").localeCompare(String(a.stats.latestAt||""));
      if(atDiff!==0)return atDiff;
      return b.stats.totalDone-a.stats.totalDone||a.student.name.localeCompare(b.student.name,"ko");
    });

    return `
      <div class="fit-head">
        <h2>구조 학습 기록</h2>
        <div><button type="button" class="btn btn-ghost" data-st-act="refresh">새로고침</button></div>
      </div>

      <div class="fit-stats st-adm-stats">
        <div><span>전체 학생</span><b>${students.length}</b></div>
        <div><span>구조 학습 참여</span><b>${activeCount}</b></div>
        <div><span>총 완료 문장</span><b>${sumDone}</b></div>
        <div><span>전체 정답률</span><b>${avgAcc}</b></div>
      </div>

      <section class="fit-panel">
        <div class="fit-line">
          <input id="st-adm-search" type="search" placeholder="이름 또는 학생 코드" value="${h(ui.query)}" aria-label="학생 검색">
          <select id="st-adm-class" aria-label="반 선택">
            <option value="" ${ui.cls===""?"selected":""}>전체 반</option>
            ${classNames.map(n=>`<option value="${h(n)}" ${ui.cls===n?"selected":""}>${h(n)}</option>`).join("")}
            <option value="-" ${ui.cls==="-"?"selected":""}>반 미지정</option>
          </select>
          <select id="st-adm-sort" aria-label="정렬">
            <option value="recent" ${ui.sort==="recent"?"selected":""}>최근 학습순</option>
            <option value="done" ${ui.sort==="done"?"selected":""}>완료 문장순</option>
            <option value="name" ${ui.sort==="name"?"selected":""}>이름순</option>
          </select>
          <label class="st-adm-check">
            <input type="checkbox" id="st-adm-only" ${ui.onlyActive?"checked":""}> 기록 있는 학생만
          </label>
        </div>

        <div class="st-adm-head">
          <span>학생</span>
          <span>반</span>
          ${books.map(b=>`<span>${h(b.title.replace("Syntax ",""))}</span>`).join("")}
          <span>정답률</span>
          <span>최근 학습</span>
        </div>

        <div class="st-adm-list">
          ${filtered.length?filtered.map(({student:s,cls,stats})=>`
            <button type="button" class="st-adm-row ${stats.totalAttempted>0?"has-rec":""}" data-st-act="open-student" data-code="${h(s.code)}">
              <span class="st-adm-name"><b>${h(s.name)}</b><small>${h(String(s.code).slice(-4))}</small></span>
              <span class="st-adm-cls">${h(cls||"미지정")}</span>
              ${books.map(b=>{
                const bp=stats.perBook[b.id]||{done:0,total:0};
                return `<span class="st-adm-book"><small class="st-adm-m-lbl">${h(b.title.replace("Syntax ",""))}</small><strong class="${bp.done>0?"is-on":""}">${bp.done} / ${bp.total}</strong></span>`;
              }).join("")}
              <span class="st-adm-acc">${stats.accuracy!==null?`<b>${stats.accuracy}%</b>`:"—"}</span>
              <span class="st-adm-when">${h(formatWhen(stats.latestAt))}</span>
            </button>
          `).join(""):'<div class="lh-empty">해당하는 학생이 없어요.</div>'}
        </div>
      </section>
    `;
  }

  function renderDetail(){
    const s=(STATE.students||[]).find(x=>x.code===ui.selectedCode);
    if(!s){ui.selectedCode=null;return renderList();}
    const cls=groupsByCode.get(s.code)||"미지정";
    const stats=computeStudentStats(s.code);
    const rec=recordsByCode.get(s.code);
    const prog=rec?.progress||{};
    const books=dataset?.regular?.books||[];

    const mistakeEntries=[];
    for(const b of books){
      for(const sent of b.sentences||[]){
        const r=prog[sent.id];
        if(r&&Array.isArray(r.mistakes)&&r.mistakes.length>0){
          mistakeEntries.push({book:b,sent,r});
        }
      }
    }

    const activeBook=books.find(b=>b.id===ui.bookTab)||books[0];
    const selSent=ui.selectedSentId?sentenceMap.get(ui.selectedSentId):null;
    const selRec=selSent?prog[selSent.id]:null;

    // Group active book sentences by unit -> point
    const grouped=[];
    if(ui.bookTab!=="mistakes"&&activeBook){
      for(const sent of activeBook.sentences||[]){
        let ug=grouped.find(g=>g.unit===sent.unit);
        if(!ug){ug={unit:sent.unit,points:[]};grouped.push(ug);}
        let pg=ug.points.find(p=>p.point===sent.point);
        if(!pg){pg={point:sent.point,items:[]};ug.points.push(pg);}
        pg.items.push(sent);
      }
    }

    return `
      <div class="fit-head">
        <div class="st-adm-crumb">
          <button type="button" class="btn btn-ghost" data-st-act="back-list">‹ 학생 목록</button>
          <h2>${h(s.name)} <small style="font-size:14px;color:var(--muted);font-weight:700">${h(String(s.code).slice(-4))} / ${h(cls)}</small></h2>
        </div>
        <div><button type="button" class="btn btn-ghost" data-st-act="refresh">새로고침</button></div>
      </div>

      <div class="fit-stats st-adm-stats">
        <div><span>총 완료 문장</span><b>${stats.totalDone} / ${stats.totalSentences}</b></div>
        <div><span>오답 있는 문장</span><b>${mistakeEntries.length}</b></div>
        <div><span>평균 정답률</span><b>${stats.accuracy!==null?stats.accuracy+"%":"—"}</b></div>
        <div><span>최근 학습</span><b style="font-size:17px">${h(formatWhen(stats.latestAt))}</b></div>
      </div>

      <section class="fit-panel">
        <div class="st-adm-tabs">
          ${books.map(b=>{
            const bp=stats.perBook[b.id]||{done:0,total:0};
            return `<button type="button" class="st-adm-tab ${ui.bookTab===b.id?"active":""}" data-st-act="book-tab" data-tab="${h(b.id)}">
              ${h(b.title)} <span>${bp.done}/${bp.total}</span>
            </button>`;
          }).join("")}
          <button type="button" class="st-adm-tab ${ui.bookTab==="mistakes"?"active":""}" data-st-act="book-tab" data-tab="mistakes">
            오답 있는 문장 <span>${mistakeEntries.length}</span>
          </button>
        </div>

        ${selSent?renderSentenceDetailBox(s,selSent,selRec):""}

        ${ui.bookTab==="mistakes"?`
          ${mistakeEntries.length?`
            <div class="st-adm-m-list">
              ${mistakeEntries.map(({book,sent,r})=>{
                const totalQ=Number(r.totalQ)||(r.outcomes?.length||0);
                const correctQ=Number.isFinite(Number(r.correctQ))?Number(r.correctQ):(r.outcomes||[]).filter(Boolean).length;
                return `
                  <button type="button" class="st-adm-m-item ${ui.selectedSentId===sent.id?"active":""}" data-st-act="pick-sent" data-sid="${h(sent.id)}">
                    <div class="st-adm-m-top">
                      <span class="st-adm-pill">${h(book.title)} ${h(sent.num)}번</span>
                      <span class="st-adm-pill warn">오답 ${r.mistakes.length}개 (${correctQ}/${totalQ})</span>
                      <small>${h(formatWhen(r.updatedAt))}</small>
                    </div>
                    <div class="st-adm-en">${h(sent.text)}</div>
                  </button>
                `;
              }).join("")}
            </div>
          `:'<div class="lh-empty">오답이 기록된 문장이 없어요.</div>'}
        `:`
          <div class="st-adm-legend">
            <span><i class="dot ok"></i>완벽 완료</span>
            <span><i class="dot warn"></i>완료 (오답 있음)</span>
            <span><i class="dot prog"></i>진행 중</span>
            <span><i class="dot none"></i>미풀이</span>
          </div>
          <div class="st-adm-units">
            ${grouped.map(ug=>`
              <div class="st-adm-unit">
                <h4>${h(ug.unit)}</h4>
                ${ug.points.map(pg=>`
                  <div class="st-adm-point">
                    <div class="st-adm-point-lbl">${h(pg.point)}</div>
                    <div class="st-adm-grid">
                      ${pg.items.map(sent=>{
                        const r=prog[sent.id];
                        let clsName="none",mark="";
                        if(r?.completed){
                          const hasErr=Array.isArray(r.mistakes)&&r.mistakes.length>0;
                          clsName=hasErr?"warn":"ok";
                          mark=hasErr?"! ":"✓ ";
                        }else if(r&&((r.outcomes&&r.outcomes.length)||r.step>0)){
                          clsName="prog";
                          mark="… ";
                        }
                        return `<button type="button" class="st-adm-tile ${clsName} ${ui.selectedSentId===sent.id?"selected":""}" data-st-act="pick-sent" data-sid="${h(sent.id)}" title="${h(sent.text)}">
                          ${mark}${h(sent.num)}
                        </button>`;
                      }).join("")}
                    </div>
                  </div>
                `).join("")}
              </div>
            `).join("")}
          </div>
        `}
      </section>
    `;
  }

  function renderSentenceDetailBox(student,sent,r){
    const hasWork=!!r&&(r.completed||(r.outcomes&&r.outcomes.length)||r.step>0);
    const outcomes=Array.isArray(r?.outcomes)?r.outcomes:[];
    const totalQ=Number(r?.totalQ)||outcomes.length;
    const correctQ=Number.isFinite(Number(r?.correctQ))?Number(r.correctQ):outcomes.filter(Boolean).length;
    const mistakes=Array.isArray(r?.mistakes)?r.mistakes:[];

    return `
      <div class="st-adm-detail">
        <div class="st-adm-detail-head">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <strong>${h(sent.bookTitle)} ${h(sent.num)}번</strong>
            <span class="st-adm-pill">${h(sent.point)}</span>
            ${hasWork
              ? `<span class="st-adm-pill ${r.completed?(mistakes.length?"warn":"ok"):"prog"}">${r.completed?`완료 (${correctQ}/${totalQ} 정답)`:`진행 중 (${outcomes.length}문항)`}</span>`
              : '<span class="st-adm-pill">미풀이</span>'}
            ${r?.updatedAt?`<small style="color:var(--muted)">${h(formatWhen(r.updatedAt))}</small>`:""}
          </div>
          <div style="display:flex;gap:6px">
            ${hasWork?`<button type="button" class="btn btn-danger" data-st-act="reset-sent" data-code="${h(student.code)}" data-sid="${h(sent.id)}" ${busyReset?"disabled":""}>이 문장 초기화</button>`:""}
            <button type="button" class="btn btn-ghost" data-st-act="close-sent">닫기</button>
          </div>
        </div>
        <div class="st-adm-en" style="margin-top:8px">${h(sent.text)}</div>
        <div class="st-adm-ko">${h(sent.ko)}</div>
        ${hasWork?(
          mistakes.length?`
            <div class="st-adm-mistakes">
              <h5>틀린 문항 (${mistakes.length}개)</h5>
              ${mistakes.map(m=>`
                <div class="st-adm-m-row">
                  <b>${h(m.tag)}</b> — ${h(m.prompt)}<br>
                  학생 답: <span>${h(m.myAnswer)}</span> → <strong class="ok-txt">정답: ${h(m.rightAnswer)}</strong>
                </div>
              `).join("")}
            </div>
          `:`<div class="st-adm-perfect">${r.completed?"✓ 오답 없이 모든 문항을 맞혔습니다.":"현재까지 오답이 없습니다."}</div>`
        ):""}
      </div>
    `;
  }

  async function resetStudentSentence(code,sid){
    if(busyReset||!STATE.user?.isAdmin)return;
    const rec=recordsByCode.get(code);
    if(!rec)return;
    const sent=sentenceMap.get(sid);
    if(!confirm(`${sent?sent.num+"번 ":""}문장 기록을 초기화할까요? 학생 기기에서도 다시 풀 수 있게 됩니다.`))return;
    busyReset=true;
    render();
    try{
      const nextProg={...(rec.progress||{})};
      delete nextProg[sid];
      const nextResets={...(rec.resets||{}),[sid]:new Date().toISOString()};
      let totalQ=0,correctQ=0,completedCount=0;
      for(const v of Object.values(nextProg)){
        if(!v)continue;
        if(v.completed)completedCount++;
        const t=Number(v.totalQ)||(v.outcomes?.length||0);
        const c=Number.isFinite(Number(v.correctQ))?Number(v.correctQ):(v.outcomes||[]).filter(Boolean).length;
        totalQ+=t;correctQ+=c;
      }
      const now=new Date().toISOString();
      const row={
        id:rec.remoteId,
        student_code:rec.studentHash,
        student_name:"FIT",
        set_name:"구조 학습",
        date:now,
        total:totalQ,
        correct:correctQ,
        wrong:Math.max(0,totalQ-correctQ),
        wrong_words:[{
          version:1,
          revision:typeof crypto?.randomUUID==="function"?crypto.randomUUID():String(Date.now()),
          updatedAt:now,
          completedCount,
          progress:nextProg,
          resets:nextResets
        }]
      };
      const ok=await sbPost("records",row,true);
      if(!ok)throw Error("reset-failed");
      rec.progress=nextProg;
      rec.resets=nextResets;
      rec.date=now;
      showToast("문장 기록을 초기화했어요.");
    }catch{
      showToast("초기화에 실패했어요. 다시 시도해 주세요.");
    }finally{
      busyReset=false;
      render();
    }
  }

  function render(){
    const root=$("admin-structure");
    if(!root||!dataset)return;
    root.innerHTML=ui.selectedCode?renderDetail():renderList();
  }

  function bind(){
    const root=$("admin-structure");
    if(!root||root.dataset.stBound)return;
    root.dataset.stBound="1";
    root.addEventListener("input",e=>{
      if(e.target.id==="st-adm-search"){ui.query=e.target.value;render();const el=$("st-adm-search");if(el){el.focus();el.setSelectionRange(el.value.length,el.value.length);}}
    });
    root.addEventListener("change",e=>{
      if(e.target.id==="st-adm-class"){ui.cls=e.target.value;render();}
      else if(e.target.id==="st-adm-sort"){ui.sort=e.target.value;render();}
      else if(e.target.id==="st-adm-only"){ui.onlyActive=e.target.checked;render();}
    });
    root.addEventListener("click",e=>{
      const b=e.target.closest("[data-st-act]");
      if(!b||b.disabled)return;
      const act=b.dataset.stAct;
      if(act==="refresh")return loadData();
      if(act==="open-student"){
        ui.selectedCode=b.dataset.code;
        ui.selectedSentId=null;
        ui.bookTab="start-up";
        render();
        window.scrollTo(0,0);
        return;
      }
      if(act==="back-list"){
        ui.selectedCode=null;
        ui.selectedSentId=null;
        render();
        window.scrollTo(0,0);
        return;
      }
      if(act==="book-tab"){
        ui.bookTab=b.dataset.tab;
        ui.selectedSentId=null;
        render();
        return;
      }
      if(act==="pick-sent"){
        ui.selectedSentId=ui.selectedSentId===b.dataset.sid?null:b.dataset.sid;
        render();
        return;
      }
      if(act==="close-sent"){
        ui.selectedSentId=null;
        render();
        return;
      }
      if(act==="reset-sent"){
        return resetStudentSentence(b.dataset.code,b.dataset.sid);
      }
    });
  }

  async function open(){
    bind();
    if(loading)return;
    await loadData();
  }

  return {open,reset};
})();
