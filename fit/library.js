const PassageLibrary=(()=>{
  const D=SchoolDocs,S=PassageStore,C=typeof SchoolConvert!=="undefined"?SchoolConvert:null,$=id=>document.getElementById(id);
  let baseDict=null,baseDictPromise=null;
  async function loadBaseDict(){
    if(baseDict)return baseDict;
    if(!C)return {};
    baseDictPromise??=fetch("./workbook/base-words.txt").then(r=>r.ok?r.text():"").then(t=>baseDict=C.parseBaseDict(t)).catch(()=>baseDict={});
    return baseDictPromise;
  }
  const root=$("admin-school"),panel=$("fit-passage-panel"),student=$("sf-screen");
  const h=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const btn=(act,text,id="",cls="")=>{
    const c=cls===true?" primary":cls?" "+cls:"";
    return `<button type="button" class="lib-btn${c}" data-lib="${act}" data-id="${h(id)}">${h(text)}</button>`;
  };
  const opt=(id,name,value)=>`<option value="${h(id)}" ${value===id?"selected":""}>${h(name)}</option>`;
  const uuid=()=>crypto.randomUUID(),at=v=>new Date(v.at).toLocaleString("ko-KR");
  const tabs={lessons:"지문 관리",books:"교재 관리",assign:"학생 배정",archive:"보관함"};
  let data,tab="lessons",cat="",book="",unit="",edit="",slotId="",slotTrack="original",slotDoc=null,queue=[],issues=[],base,port,token=0,busy=false,trialCodes=new Set();
  const lesson=id=>data.lessons.find(l=>l.id===id);
  const volume=id=>data.books.find(b=>b.id===id);
  const meta=l=>({book:volume(l.book).name,category:volume(l.book).category,unit:l.unit,label:l.label,title:l.title});
  const buttonRow=(html)=>'<div class="lib-row">'+html+'</div>';
  const empty=t=>'<p class="lib-empty">'+h(t)+'</p>';
  const catRow=(v,action="cat")=>buttonRow(["",...D.categories].map(c=>btn(action,c||"전체",c,c===v)).join(""));
  const checked=key=>[...root.querySelectorAll('input[name="'+key+'"]:checked')].map(x=>x.value);
  const score=r=>r.results.filter(x=>x.ok).length+"/"+r.ids.length;
  const groupName=g=>g===1?"STEP 1~4":(g-4)+"세트";
  const done=(v,j)=>["original",...(v.variant?["variant"]:[])].every(t=>[1,5,6].every(g=>
    j?.rounds.some(r=>r.track===t&&r.group===g&&!r.errorsOnly&&r.results.length===r.ids.length)));
  const unitKey=(bookId,u)=>bookId+"::"+u;
  const splitUnitKey=k=>{const i=k.indexOf("::");return i<0?[k,""]:[k.slice(0,i),k.slice(i+2)];};
  function bookUnits(b){
    const list=[...(Array.isArray(b.units)?b.units:[])];
    for(const l of data.lessons){
      if(l.book===b.id&&!l.archived&&l.unit&&!list.includes(l.unit))list.push(l.unit);
    }
    return list;
  }
  function reset(){
    token++;busy=root.inert=false;shelfRows=[];logs.clear();close();S.reset();root.replaceChildren();data=base=slotDoc=null;
    queue=[];issues=[];tab="lessons";cat=book=unit=edit=slotId="";slotTrack="original";
  }
  async function admin(){
    if(!STATE.user?.isAdmin)return;
    const request=++token;
    root.innerHTML=empty("불러오는 중…");
    try{
      const snapshot=await S.load();
      if(request!==token)return;
      const tCodes=new Set();
      await Promise.all(STATE.students.map(async p=>{
        if(await S.isTrialCode(p.code))tCodes.add(p.code);
      }));
      if(request!==token)return;
      trialCodes=tCodes;
      // Automatically unassign the test account if it was previously assigned to any lesson
      if(tCodes.size&&snapshot.lessons.some(l=>l.students?.some(c=>tCodes.has(c)))){
        for(const l of snapshot.lessons)if(Array.isArray(l.students))l.students=l.students.filter(c=>!tCodes.has(c));
        try{data=await S.save(snapshot,[]);}catch{data=snapshot;}
      }else{
        data=snapshot;
      }
      if(request!==token)return;
      draw();
    }catch{
      if(request===token)root.innerHTML=empty("내신 자료를 불러오지 못했어요.")+btn("reload","다시 시도");
    }
  }
  function draw(){
    if(!data||!STATE.user?.isAdmin)return;
    slotId="";slotDoc=null;edit="";base=null;
    root.innerHTML=`<div class="fit-head"><h2>내신 관리</h2><div>
      ${btn("publish",data.published?"배정 학생 공개 중":"테스트 계정만 공개")}
      ${btn("reload","새로고침")}</div></div>
      <nav class="lib-row">${Object.entries(tabs).map(([k,t])=>btn("tab",t,k,k===tab)).join("")}</nav>
      <section id="lib-view"></section>`;
    $("lib-view").innerHTML=tab==="assign"?assignment():tab==="books"?books():lessons();
  }
  function books(){
    return `<form id="lib-add" class="fit-panel lib-row"><select id="lib-category" aria-label="대분류">${D.categories.map(c=>opt(c,c,cat)).join("")}</select>
      <input id="lib-name" required placeholder="교재 이름 (예: 공통영어1 능률 민병천)" aria-label="교재 이름"><button class="lib-btn primary">교재 추가</button></form>`+
      (data.books.map(b=>{
        const units=bookUnits(b);
        const cnt=data.lessons.filter(l=>l.book===b.id&&!l.archived).length;
        return `<article class="lib-card"><div><small>${h(b.category)}</small><h3>${h(b.name)}</h3><small>단원 ${units.length}개 / 단락 ${cnt}개</small></div>
        ${buttonRow(btn("show","단원 / 단락 관리",b.id,true)+btn("addUnit","＋ 단원 추가",b.id)+btn("rename","이름 수정",b.id))}</article>`;
      }).join("")||empty("등록된 교재가 없어요. 위에서 교재를 먼저 추가해 보세요."));
  }
  function renderSlotRow(l){
    const latest=l.versions.at(-1);
    const hasOrig=!!latest;
    const hasVar=!!latest?.variant;
    const extraTitle=l.title&&l.title!==l.label?`<span>${h(l.title)}</span>`:"";
    return `<div class="lib-slot-row">
      <div class="lib-slot-main">
        <button type="button" class="lib-slot-title" data-lib="openSlot" data-id="${h(l.id)}">
          <span class="lib-slot-label">${h(l.label)}</span>
          ${extraTitle}
        </button>
        <div class="lib-slot-badges">
          <button type="button" class="lib-pill ${hasOrig?"done":"todo"}" data-lib="openSlotOrig" data-id="${h(l.id)}">원문 ${hasOrig?"완료":"미등록"}</button>
          <button type="button" class="lib-pill ${hasVar?"done":"todo"}" data-lib="openSlotVar" data-id="${h(l.id)}">변형 ${hasVar?"완료":"미등록"}</button>
          ${hasOrig?`<small>v${l.versions.length} / 배정 ${l.students.length}명</small>`:`<small>단락을 눌러 원문과 변형을 입력하세요</small>`}
        </div>
      </div>
      <div class="lib-slot-actions">
        ${btn("openSlot","원문 / 변형 입력",l.id,"sm accent")}
        ${hasOrig
          ? btn("preview","미리보기",l.id,"sm")+btn("assign","배정",l.id,"sm primary")+btn("versions","이력",l.id,"sm")+btn("export","JSON",l.id,"sm")+btn("archive","보관",l.id,"sm")
          : btn("deleteSlot","삭제",l.id,"sm danger")}
      </div>
    </div>`;
  }
  function lessons(){
    const archived=tab==="archive";
    const visibleBooks=data.books.filter(b=>!cat||b.category===cat);
    const selectedBook=book?visibleBooks.find(b=>b.id===book):null;
    if(book&&!selectedBook){book="";unit="";}
    const filterUnits=selectedBook?bookUnits(selectedBook):[...new Set(data.lessons.filter(l=>!!l.archived===archived&&visibleBooks.some(b=>b.id===l.book)&&l.unit).map(l=>l.unit))];
    if(unit&&!filterUnits.includes(unit))unit="";

    const toolbar=`<section class="fit-panel">${catRow(cat)}<div class="lib-row">
      <select id="lib-book" aria-label="교재"><option value="">전체 교재</option>${visibleBooks.map(b=>opt(b.id,b.name,book)).join("")}</select>
      <select id="lib-unit" aria-label="단원"><option value="">전체 단원</option>${filterUnits.map(u=>opt(u,u,unit)).join("")}</select>
      ${archived?"":btn("new","＋ 일괄 등록","",true)+btn("prompt","원문 프롬프트 복사")+btn("variantPrompt","변형 프롬프트 복사")+
        '<a class="lib-btn" href="./workbook/AI-SIMPLE-GUIDE.md" download>간편 양식 지침서</a>'+
        btn("sample","예시 불러오기")+btn("example","예시 JSON")}
      </div></section>`;

    if(archived){
      const list=data.lessons.filter(l=>!!l.archived&&visibleBooks.some(b=>b.id===l.book)&&(!book||l.book===book)&&(!unit||l.unit===unit));
      return toolbar+(list.map(l=>{
        const b=volume(l.book);
        const hasOrig=l.versions.length>0;
        return `<article class="lib-card"><div><small>${h([b.category,b.name,l.unit,l.label].filter(Boolean).join(" / "))}</small><h3>${h(l.title)}</h3>
          <small>버전 ${l.versions.length} / 배정 ${l.students.length}명</small></div>
          ${buttonRow((hasOrig?btn("preview","미리보기",l.id)+btn("versions","이력 및 진도",l.id)+btn("export","JSON",l.id):"")+btn("archive","복원",l.id,true))}</article>`;
      }).join("")||empty("보관한 지문이 없어요."));
    }

    const booksToShow=selectedBook?[selectedBook]:visibleBooks;
    if(!booksToShow.length){
      return toolbar+empty("등록된 교재가 없어요. '교재 관리'에서 교재를 먼저 추가하거나 '＋ 일괄 등록'을 눌러주세요.");
    }

    const body=booksToShow.map(b=>{
      const units=bookUnits(b);
      const bookLessons=data.lessons.filter(l=>!l.archived&&l.book===b.id);
      const noUnitLessons=bookLessons.filter(l=>!l.unit);
      const unitNames=unit?[unit]:[...units,...(noUnitLessons.length||!units.length?[""]:[])];

      const unitBlocks=unitNames.map(u=>{
        const slots=bookLessons.filter(l=>(l.unit||"")===u);
        const uk=unitKey(b.id,u);
        return `<div class="lib-unit-box">
          <div class="lib-unit-head">
            <h4>${h(u||"단원 미지정")} <small>(단락 ${slots.length}개)</small></h4>
            <div class="lib-slot-actions">
              ${btn("addSlot","＋ 단락 추가",uk,"sm primary")}
              ${btn("addSlots","단락 여러 개 추가",uk,"sm")}
              ${u?btn("renameUnit","단원명 수정",uk,"sm")+(slots.length?"":btn("deleteUnit","단원 삭제",uk,"sm danger")):""}
            </div>
          </div>
          <div class="lib-slot-list">
            ${slots.map(renderSlotRow).join("")||'<p style="margin:6px 0 2px;font-size:13px;color:#786d5d">아직 단락이 없어요. 위에서 단락을 추가해 보세요.</p>'}
          </div>
        </div>`;
      }).join("");

      return `<section class="lib-book-box">
        <div class="lib-book-head">
          <div><small>${h(b.category)}</small><h3>${h(b.name)}</h3></div>
          <div class="lib-slot-actions">
            ${btn("addUnit","＋ 단원 추가",b.id,"sm primary")}
            ${btn("rename","교재명 수정",b.id,"sm")}
          </div>
        </div>
        ${unitBlocks}
      </section>`;
    }).join("");

    return toolbar+body;
  }

  async function slotEditor(id,track="original"){
    const l=lesson(id);
    if(!l)return draw();
    const b=volume(l.book);
    slotId=id;edit=id;slotTrack=track;queue=[];issues=[];
    const latest=l.versions.at(-1);
    if(latest){
      if(!slotDoc||slotDoc._rev!==latest.rev){
        const loaded=await S.material(latest);
        Object.assign(loaded,meta(l));
        slotDoc=loaded;
        slotDoc._rev=latest.rev;
      }
    }else{
      slotDoc=null;
    }
    base=slotDoc?structuredClone(slotDoc):null;
    if(base)delete base._rev;
    renderSlotEditor();
  }

  function renderSlotEditor(){
    const l=lesson(slotId);
    if(!l)return draw();
    const b=volume(l.book);
    const hasOrig=!!slotDoc?.original?.sentences?.length;
    const hasVar=!!slotDoc?.variant?.sentences?.length;
    const isVar=slotTrack==="variant";
    const origCount=slotDoc?.original?.sentences?.length||0;
    const varCount=slotDoc?.variant?.sentences?.length||0;

    $("lib-view").innerHTML=`<section class="fit-panel">
      <div class="fit-head">
        <div>
          <small>${h([b.category,b.name,l.unit||"단원 미지정"].join(" / "))}</small>
          <h3>${h(l.label)} ${l.title&&l.title!==l.label?"/ "+h(l.title):""}</h3>
        </div>
        <div class="lib-slot-actions">
          ${hasOrig?btn("preview","미리보기",l.id,"sm")+btn("assign","배정",l.id,"sm"):""}
          ${btn("cancel","← 목록으로","","sm")}
        </div>
      </div>

      <div class="lib-slot-meta">
        <label>단원<input id="slot-meta-unit" value="${h(l.unit||"")}" placeholder="예: 1단원" list="slot-unit-list"></label>
        <label>단락 이름<input id="slot-meta-label" value="${h(l.label||"")}" placeholder="예: 단락 1"></label>
        ${btn("saveSlotMeta","단락 정보 저장",l.id,"sm")}
        <datalist id="slot-unit-list">${bookUnits(b).map(u=>`<option value="${h(u)}">`).join("")}</datalist>
      </div>

      <div class="lib-track-tabs">
        <button type="button" class="lib-track-tab${!isVar?" active":""}" data-lib="slotTab" data-id="original">
          <span>1. 원문 (원형)</span>
          <span class="lib-pill ${hasOrig?"done":"todo"}">${hasOrig?"완료 / "+origCount+"문장":"미등록"}</span>
        </button>
        <button type="button" class="lib-track-tab${isVar?" active":""}" data-lib="slotTab" data-id="variant">
          <span>2. 변형</span>
          <span class="lib-pill ${hasVar?"done":"todo"}">${hasVar?"완료 / "+varCount+"문장":"미등록"}</span>
        </button>
      </div>

      ${isVar&&!hasOrig?`
        <div class="lib-slot-guide">
          먼저 <b>1. 원문 (원형)</b>을 저장해야 변형을 추가할 수 있어요. 원문을 저장하면 변형 프롬프트에 원문 지문이 자동으로 포함됩니다.
          <div class="lib-row">${btn("slotTab","1. 원문 입력으로 이동","original",true)}</div>
        </div>
      `:`
        <div class="lib-slot-guide">${isVar
          ?"<b>2단계 (변형):</b> <b>변형 프롬프트 복사</b>를 누르면 저장된 원문 영어 지문이 프롬프트 하단에 자동으로 포함됩니다. 외부 AI에 그대로 붙여넣고 받은 변형 결과를 아래에 넣어 <b>변환 / 검수</b> 후 저장하세요."
          :"<b>1단계 (원문):</b> <b>원문 프롬프트 복사</b>를 누르면 이 단락의 교재 / 단원 / 번호가 자동 입력된 프롬프트가 복사됩니다. 외부 AI에 원문과 함께 보내고 받은 결과를 아래에 붙여넣어 <b>변환 / 검수</b> 후 저장하세요."
        }</div>
        <div class="lib-row">
          ${isVar
            ? btn("slotPromptVariant","변형 프롬프트 복사 (원문 자동 포함)","","accent")
            : btn("slotPromptOriginal","원문 프롬프트 복사","","accent")}
          <label class="lib-btn">파일 선택<input hidden type="file" id="lib-files" accept=".json,.txt,.md,application/json,text/plain"></label>
          ${btn("check","변환 / 검수","",true)}
          ${btn("toJson","JSON으로 보기")}
          ${(isVar?hasVar:hasOrig)?btn("loadSlotJson","저장된 JSON 불러오기"):""}
          ${btn("copy","오류 복사")}
        </div>
        <div id="lib-info" class="lib-row" hidden></div>
        <textarea id="lib-source" aria-label="${isVar?"변형":"원문"} 간편 양식 또는 JSON" spellcheck="false" placeholder="${isVar?"외부 AI에서 받은 변형 간편 양식(=== 변형 ===) 또는 JSON을 붙여넣으세요":"외부 AI에서 받은 원문 간편 양식(=== 원문 ===) 또는 JSON을 붙여넣으세요"}"></textarea>
        <div id="lib-result" aria-live="polite"></div>
      `}
    </section>`;
  }

  function editor(doc,id=""){
    slotId="";slotDoc=null;edit=id;base=doc;queue=[];issues=[];
    $("lib-view").innerHTML=`<section class="fit-panel">
      <div class="fit-head"><h3>${id?"지문 수정":"지문 일괄 등록"}</h3>${btn("cancel","목록")}</div>
      <div class="lib-row"><label class="lib-btn">파일 선택 (양식/JSON)<input hidden type="file" id="lib-files" accept=".json,.txt,.md,application/json,text/plain" multiple></label>
      ${btn("check","변환 / 검수","",true)}${btn("toJson","JSON으로 보기")}${btn("sampleText","간편 양식 예시")}${btn("prompt","원문 프롬프트 복사")}${btn("variantPrompt","변형 프롬프트 복사")}${btn("copy","오류 복사")}</div>
      <div id="lib-info" class="lib-row" hidden></div>
      <textarea id="lib-source" aria-label="지문 양식 또는 JSON" spellcheck="false" placeholder="외부 AI 간편 양식(텍스트) 또는 FIT-1 JSON을 붙여넣으세요"></textarea>
      <div id="lib-result" aria-live="polite"></div></section>`;
    if(doc){$("lib-source").value=JSON.stringify(doc,null,2);return inspect();}
  }

  async function inspect(files){
    issues=[];queue=[];
    const info=$("lib-info");
    if(info){info.hidden=true;info.replaceChildren();}
    const dict=await loadBaseDict();
    if(!$("lib-result"))return;
    const inSlot=!!slotId;
    const curSlot=inSlot?lesson(slotId):null;
    const slotMeta=curSlot?meta(curSlot):null;
    const used=new Set(data.lessons.filter(l=>l.id!==edit).map(l=>D.identity(meta(l))));
    const rows=[];
    for(const [name,src] of files||[["입력",$("lib-source").value]]){
      try{
        let docs,converted=false,autoWords=[],convWarnings=[];
        if(C&&C.isTextFormat(src)){
          const parseOpts={baseDict:dict,baseDoc:base||null};
          if(inSlot){
            parseOpts.forceTrack=slotTrack;
            parseOpts.metaOverride=slotMeta;
          }
          const res=C.parseText(src,parseOpts);
          docs=res.docs;autoWords=res.autoWords;convWarnings=res.warnings||[];converted=true;
        }else{
          docs=D.parse(src);
        }
        for(const [i,input] of docs.entries()){
          if(inSlot&&input?.format==="FIT-patch-1"&&base)input.title=base.title;
          let doc=D.merge(base||null,input);
          if(inSlot&&doc?.format==="FIT-1"){
            doc.category=slotMeta.category;
            doc.book=slotMeta.book;
            doc.unit=slotMeta.unit;
            doc.label=slotMeta.label;
            doc.title=slotMeta.label;
            if(slotTrack==="original"&&base?.variant&&!doc.variant)doc.variant=structuredClone(base.variant);
          }
          if(!inSlot&&doc?.format==="FIT-1"&&docs.length===1&&(!files||files.length===1)&&info){
            info.hidden=false;
            info.innerHTML=`<label>대분류<select data-meta="category"><option value="">선택</option>${D.categories.map(c=>opt(c,c,doc.category)).join("")}</select></label>`+
              Object.entries({book:"교재",unit:"단원",label:"지문 번호",title:"제목"}).map(([k,t])=>
                `<label>${t}<input data-meta="${k}" value="${h(doc[k])}" ${k==="book"?'list="lib-book-options"':""}></label>`).join("")+
              '<datalist id="lib-book-options">'+data.books.map(b=>opt(b.name,b.category)).join("")+'</datalist>';
            info.oninput=event=>{
              if(!event.target.dataset.meta)return;
              doc[event.target.dataset.meta]=event.target.value;
              $("lib-source").value=JSON.stringify(doc,null,2);
              queue=[];issues=[];$("lib-result").replaceChildren();
            };
          }
          const {errors,warnings}=D.validate(doc);
          if(edit&&(docs.length>1||files?.length>1))errors.push("수정은 한 번에 한 지문만 가능해요.");
          if(inSlot&&slotTrack==="variant"&&!doc.variant)errors.push("변형 과정(=== 변형 ===) 내용이 없어요.");
          if(!errors.length){
            const key=D.identity(doc);
            if(used.has(key))errors.push("교재와 단원에 같은 지문 번호가 있어요. 수정 또는 보관함을 확인해 주세요.");
            used.add(key);
          }
          const title=name+" ["+(i+1)+"]  "+(doc?.title||"제목 없음");
          const allWarnings=[...warnings,...(i===0?convWarnings:[])];
          const detail=[...errors.map(e=>"오류  "+e),...allWarnings.map(w=>"확인  "+w)];
          if(detail.length)issues.push(title+"\n"+detail.join("\n"));
          const idx=queue.length;
          if(!errors.length)queue.push(doc);
          const convNote=converted?`<p class="lib-conv-note">간편 양식 자동 변환 완료${autoWords.length?" (기본 사전 "+autoWords.length+"단어 자동 보완)":""}</p>`:"";
          rows.push(`<div class="lib-check"><b>${h(title)}</b>${errors.length?"":btn("inspect","미리보기",idx)}
            ${convNote}
            ${!errors.length?`<p>${h([doc.category,doc.book,doc.unit,doc.label].filter(Boolean).join(" / "))}　원문 ${doc.original.sentences.length}문장 / 변형 ${doc.variant?.sentences.length||0}문장</p>`:""}
            <pre class="${errors.length?"err":""}">${h(detail.join("\n"))}</pre></div>`);
        }
      }catch(e){issues.push(name+"  "+e.message);rows.push('<p class="err">'+h(name+"  "+e.message)+'</p>');}
    }
    const saveLabel=inSlot?(slotTrack==="variant"?"변형 저장":"원문 저장"):(edit?"새 버전 저장":queue.length+"개 등록");
    $("lib-result").innerHTML=rows.join("")+(queue.length===rows.length&&queue.length?btn("register",saveLabel,"",true):"");
  }

  async function register(){
    const next=structuredClone(data),changes=[];
    for(const doc of queue){
      let b=next.books.find(b=>b.category===doc.category&&b.name===doc.book.trim());
      if(!b){b={id:uuid(),category:doc.category,name:doc.book.trim(),units:[]};next.books.push(b);}
      const u=doc.unit?.trim()||"";
      if(u){
        b.units=Array.isArray(b.units)?b.units:[];
        if(!b.units.includes(u))b.units.push(u);
      }
      const l=edit?next.lessons.find(x=>x.id===edit):{id:uuid(),versions:[],students:[]};
      Object.assign(l,{book:b.id,title:doc.title.trim(),unit:u,label:doc.label.trim()});
      if(!edit)next.lessons.push(l);
      changes.push({id:l.id,doc});
    }
    if(edit&&lesson(edit)?.students.length&&!confirm("배정 학생에게 새 버전을 적용할까요? 이전 기록은 보존돼요."))return;
    const savedInSlot=slotId;
    const savedTrack=slotTrack;
    const savedDoc=queue[0];
    const user=STATE.user,result=await S.save(next,changes);
    if(user!==STATE.user)return;
    data=result;queue=[];issues=[];
    if(savedInSlot&&lesson(savedInSlot)){
      const updated=lesson(savedInSlot);
      slotDoc=structuredClone(savedDoc);
      slotDoc._rev=updated.versions.at(-1)?.rev;
      base=structuredClone(savedDoc);
      if(savedTrack==="original"&&!updated.versions.at(-1)?.variant){
        slotTrack="variant";
        renderSlotEditor();
        showToast("원문을 저장했어요! 이제 변형을 입력할 수 있어요.");
      }else{
        renderSlotEditor();
        showToast(savedTrack==="variant"?"변형을 저장했어요!":"원문을 저장했어요!");
      }
      return;
    }
    edit="";base=null;draw();showToast("저장했어요.");
  }

  async function commit(next,changes,toastMsg="저장했어요."){
    const user=STATE.user,result=await S.save(next,changes);
    if(user!==STATE.user)return;
    data=result;queue=[];base=null;draw();showToast(toastMsg);
  }

  function assignment(id){
    const assignable=STATE.students.filter(p=>!trialCodes.has(p.code));
    const classes=[...new Set(assignable.map(p=>FitAdmin.group(p.code)).filter(Boolean))];
    const students=assignable.map(p=>`<label data-group="${h(FitAdmin.group(p.code))}">
      <input type="checkbox" name="pupil" value="${h(p.code)}">${h(p.name)} <small>${h(p.code.slice(-4))}</small></label>`).join("");
    const list=data.books.map(b=>{
      const ls=data.lessons.filter(l=>!l.archived&&l.versions.length&&l.book===b.id);
      if(!ls.length)return "";
      return `<div class="lib-tree"><label><input type="checkbox" data-tree> ${h(b.name)} <small>${h(b.category)}</small></label>
        ${[...new Set(ls.map(l=>l.unit))].map(u=>`<div class="lib-tree"><label><input type="checkbox" data-tree> ${h(u||"단원 없음")}</label>
        ${ls.filter(l=>l.unit===u).map(l=>`<label><input type="checkbox" name="doc" value="${l.id}" ${id===l.id?"checked":""}>${h(l.title&&l.title!==l.label?l.label+" "+l.title:l.label)} <small>${l.students.length}명</small></label>`).join("")}</div>`).join("")}</div>`;
    }).join("");
    return `<div class="lib-cols"><section class="fit-panel"><h3>학생 선택</h3>
      <div class="lib-row"><select id="lib-class" aria-label="반 선택"><option value="">반 선택</option>${classes.map(c=>opt(c,c)).join("")}</select>
      ${btn("all","전체 선택")}${btn("none","선택 해제")}</div><div class="lib-people">${students}</div></section>
      <section class="fit-panel"><h3>지문 선택</h3><div class="lib-row"><select id="lib-copy" aria-label="배정 목록 복사"><option value="">학생 배정 목록 불러오기</option>
        ${assignable.map(p=>opt(p.code,p.name+" "+p.code.slice(-4))).join("")}</select></div>${list||empty("원문이 등록된 지문이 없어요.")}</section></div>
      <div class="lib-row fit-panel"><b id="lib-count"></b>${btn("add","선택 배정","",true)}${btn("remove","배정 해제")}</div>`;
  }
  function count(){
    if(!$("lib-count"))return;
    const people=checked("pupil"),docs=checked("doc");
    $("lib-count").textContent=people.length+"명　"+docs.length+"개 지문";
    root.querySelectorAll("[data-tree]").forEach(box=>{
      const inputs=[...box.closest(".lib-tree").querySelectorAll("[name=doc]")];
      box.checked=inputs.every(el=>el.checked);box.indeterminate=!box.checked&&inputs.some(el=>el.checked);
    });
    for(const el of root.querySelectorAll("[name=pupil]")){
      const total=docs.filter(id=>lesson(id).students.includes(el.value)).length;
      el.parentNode.classList.toggle("is-assigned",!!total);
      el.parentNode.dataset.status=total?"배정 "+total:"";
    }
  }
  function selectPeople(match){
    root.querySelectorAll("[name=pupil]").forEach(el=>el.checked=match(el));
    count();
  }
  async function versions(l){
    $("lib-view").innerHTML=buttonRow(btn("cancel","목록"))+l.versions.map((v,i)=>`<article class="lib-card"><div><h3>${h(l.title)}　v${i+1}${v.variant?" (원문+변형)":" (원문)"}</h3><small>${at(v)}</small></div>
      ${buttonRow(btn("revision","미리보기",v.rev)+btn("download","JSON",v.rev)+btn("scores","학생 진도",v.rev))}</article>`).reverse().join("")+'<section id="lib-scores"></section>';
  }
  async function scores(v){
    const area=$("lib-scores");
    area.innerHTML=empty("불러오는 중…");
    const roster=await S.report(v);
    if(!area.isConnected)return;
    const assigned=data.lessons.find(l=>l.versions.at(-1)?.rev===v.rev)?.students||[];
    const all=roster.map(({student:p,value:j,failed})=>{
      if(failed)return empty(p.name+" 조회 실패");
      if(!j&&!assigned.includes(p.code))return "";
      const status=!j?"미시작":done(v,j)?"완료":"진행 중";
      const rounds=(j?.rounds||[]).map(r=>`<p>${r.track==="original"?"원문":"변형"}　${groupName(r.group)}　${h(r.number)}회${r.errorsOnly?" 오답":""}　${r.results.length===r.ids.length?score(r):"진행 중"}　${new Date(r.start).toLocaleDateString("ko-KR")}</p>`);
      return `<article class="lib-card"><h3>${h(p.name)}　${status}</h3><div>${rounds.join("")}</div></article>`;
    });
    area.innerHTML=all.join("")||empty("저장된 기록이 없어요.");
  }
  function download(doc){
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([JSON.stringify(doc,null,2)],{type:"application/json"}));
    a.download=doc.title+".json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  }
  async function action(act,id){
    if(act==="reload")return admin();
    const next=structuredClone(data),l=lesson(id);
    if(act==="tab"){tab=id;if(tab!=="lessons"){cat=unit=book="";}draw();count();return;}
    if(act==="cancel"){draw();return;}
    if(act==="cat"){cat=id;book=unit="";draw();return;}
    if(act==="show"){tab="lessons";cat=volume(id).category;book=id;unit="";draw();return;}
    if(act==="new")return editor();
    if(act==="prompt")return C?clipCopy(C.originalPrompt(),"원문 전용 프롬프트를 복사했어요."):showToast("변환기를 불러오지 못했어요.");
    if(act==="variantPrompt")return C?clipCopy(C.variantPrompt(),"변형 전용 프롬프트를 복사했어요."):showToast("변환기를 불러오지 못했어요.");

    // Book -> Unit -> Paragraph management
    if(act==="addUnit"){
      const b=next.books.find(v=>v.id===id);
      if(!b)return;
      const name=prompt(b.name+" - 추가할 단원 이름 (예: 1단원, Lesson 1)")?.trim();
      if(!name)return;
      b.units=bookUnits(b);
      if(b.units.includes(name))return showToast("이미 같은 단원 이름이 있어요.");
      b.units.push(name);
      if(tab==="books"){tab="lessons";cat=b.category;book=b.id;}
      unit=name;
      return commit(next,[],"단원을 추가했어요.");
    }
    if(act==="renameUnit"){
      const [bookId,oldName]=splitUnitKey(id);
      const b=next.books.find(v=>v.id===bookId);
      if(!b||!oldName)return;
      const name=prompt("단원 이름 수정",oldName)?.trim();
      if(!name||name===oldName)return;
      const cur=bookUnits(b);
      if(cur.includes(name))return showToast("이미 같은 단원 이름이 있어요.");
      b.units=cur.map(u=>u===oldName?name:u);
      for(const row of next.lessons)if(row.book===bookId&&row.unit===oldName)row.unit=name;
      if(unit===oldName)unit=name;
      return commit(next,[],"단원 이름을 수정했어요.");
    }
    if(act==="deleteUnit"){
      const [bookId,oldName]=splitUnitKey(id);
      const b=next.books.find(v=>v.id===bookId);
      if(!b||!oldName)return;
      if(next.lessons.some(row=>!row.archived&&row.book===bookId&&row.unit===oldName))return showToast("단락이 있는 단원은 삭제할 수 없어요.");
      if(!confirm(`'${oldName}' 단원을 삭제할까요?`))return;
      b.units=bookUnits(b).filter(u=>u!==oldName);
      if(unit===oldName)unit="";
      return commit(next,[],"단원을 삭제했어요.");
    }
    if(act==="addSlot"){
      const [bookId,uName]=splitUnitKey(id);
      const b=next.books.find(v=>v.id===bookId);
      if(!b)return;
      const existing=next.lessons.filter(x=>!x.archived&&x.book===bookId&&(x.unit||"")===uName);
      const defLabel="단락 "+(existing.length+1);
      const label=prompt((uName||b.name)+" - 추가할 단락 이름 (예: 단락 1, 31번)",defLabel)?.trim();
      if(!label)return;
      if(existing.some(x=>x.label.trim()===label))return showToast("이 단원에 같은 단락 이름이 이미 있어요.");
      if(uName){
        b.units=bookUnits(b);
        if(!b.units.includes(uName))b.units.push(uName);
      }
      next.lessons.push({id:uuid(),book:bookId,unit:uName,label,title:label,versions:[],students:[]});
      return commit(next,[],"단락을 추가했어요.");
    }
    if(act==="addSlots"){
      const [bookId,uName]=splitUnitKey(id);
      const b=next.books.find(v=>v.id===bookId);
      if(!b)return;
      const raw=prompt((uName||b.name)+" - 단락을 몇 개 추가할까요? (예: 3 또는 5)","3")?.trim();
      if(!raw)return;
      const n=Number(raw);
      if(!Number.isInteger(n)||n<1||n>20)return showToast("1~20 사이의 숫자를 입력해 주세요.");
      const existing=next.lessons.filter(x=>!x.archived&&x.book===bookId&&(x.unit||"")===uName);
      const usedLabels=new Set(existing.map(x=>x.label.trim()));
      let seq=existing.length+1,added=0;
      if(uName){
        b.units=bookUnits(b);
        if(!b.units.includes(uName))b.units.push(uName);
      }
      while(added<n){
        const label="단락 "+seq++;
        if(usedLabels.has(label))continue;
        usedLabels.add(label);
        next.lessons.push({id:uuid(),book:bookId,unit:uName,label,title:label,versions:[],students:[]});
        added++;
      }
      return commit(next,[],`단락 ${added}개를 추가했어요.`);
    }
    if(act==="deleteSlot"){
      if(!l||l.versions.length)return showToast("등록된 지문은 보관 기능을 사용해 주세요.");
      if(!confirm(`'${l.label}' 빈 단락을 삭제할까요?`))return;
      next.lessons=next.lessons.filter(x=>x.id!==id);
      return commit(next,[],"빈 단락을 삭제했어요.");
    }

    // Slot Editor (원문 / 변형)
    if(act==="openSlot"||act==="openSlotOrig")return slotEditor(id,"original");
    if(act==="openSlotVar")return slotEditor(id,"variant");
    if(act==="slotTab"){
      slotTrack=id==="variant"?"variant":"original";
      queue=[];issues=[];
      renderSlotEditor();
      return;
    }
    if(act==="saveSlotMeta"){
      const target=next.lessons.find(x=>x.id===slotId);
      if(!target)return;
      const newUnit=$("slot-meta-unit").value.trim();
      const newLabel=$("slot-meta-label").value.trim();
      if(!newLabel)return showToast("단락 이름을 입력해 주세요.");
      if(next.lessons.some(x=>x.id!==slotId&&!x.archived&&x.book===target.book&&(x.unit||"")===newUnit&&x.label.trim()===newLabel)){
        return showToast("같은 단원에 이미 동일한 단락 이름이 있어요.");
      }
      const b=next.books.find(v=>v.id===target.book);
      if(newUnit&&b){
        b.units=bookUnits(b);
        if(!b.units.includes(newUnit))b.units.push(newUnit);
      }
      target.unit=newUnit;target.label=newLabel;target.title=newLabel;
      const user=STATE.user,result=await S.save(next,[]);
      if(user!==STATE.user)return;
      data=result;
      if(slotDoc){slotDoc.unit=newUnit;slotDoc.label=newLabel;slotDoc.title=newLabel;}
      if(base){base.unit=newUnit;base.label=newLabel;base.title=newLabel;}
      renderSlotEditor();
      showToast("단락 정보를 저장했어요.");
      return;
    }
    if(act==="slotPromptOriginal"){
      const cur=lesson(slotId);
      if(!cur||!C)return;
      const m=meta(cur);
      m.title=m.label;
      return clipCopy(C.originalPrompt(m),"이 단락용 원문 프롬프트를 복사했어요.");
    }
    if(act==="slotPromptVariant"){
      const cur=lesson(slotId);
      if(!cur||!C||!slotDoc?.original?.sentences?.length)return showToast("먼저 원문을 저장해 주세요.");
      const origText=slotDoc.original.sentences.map(s=>s.en).filter(Boolean).join(" ");
      return clipCopy(C.variantPrompt(meta(cur),origText),"원문이 포함된 변형 프롬프트를 복사했어요.");
    }
    if(act==="loadSlotJson"){
      if(!slotDoc)return;
      const cleanDoc=structuredClone(slotDoc);
      delete cleanDoc._rev;
      $("lib-source").value=JSON.stringify(cleanDoc,null,2);
      return inspect();
    }

    if(act==="sampleText"){
      if(!C)return;
      if(!$("lib-source"))editor();
      $("lib-source").value=C.sampleText();
      return inspect();
    }
    if(act==="toJson"){
      const src=$("lib-source")?.value||"";
      if(!src.trim())return showToast("먼저 양식을 입력해 주세요.");
      if(!C||!C.isTextFormat(src))return showToast("이미 JSON 형식이거나 간편 양식이 아니에요.");
      const dict=await loadBaseDict();
      const parseOpts={baseDict:dict,baseDoc:base||null};
      if(slotId){parseOpts.forceTrack=slotTrack;parseOpts.metaOverride=meta(lesson(slotId));}
      const {docs}=C.parseText(src,parseOpts);
      $("lib-source").value=JSON.stringify(docs.length===1?docs[0]:docs,null,2);
      return inspect();
    }
    if(act==="sample")return editor(await S.sample());
    if(act==="example")return download(await S.sample());
    if(act==="check"){
      const files=$("lib-files")?.files;
      if(files&&files.length>1)return inspect(await Promise.all([...files].map(async f=>[f.name,await f.text()])));
      return inspect();
    }
    if(act==="copy")return issues.length?clipCopy(issues.join("\n\n"),"검수 내용을 복사했어요."):showToast("복사할 오류가 없어요.");
    if(act==="inspect")return open(queue[id]);
    if(act==="register")return register();
    if(act==="publish"){
      if(!confirm(data.published?"다시 테스트 계정만 열까요?":"배정한 학생에게만 내신 학습을 공개할까요?"))return;
      next.published=!next.published;return commit(next);
    }
    if(act==="rename"||act==="book"){
      const b=act==="rename"?next.books.find(v=>v.id===id):{id:uuid(),category:$("lib-category").value,units:[]};
      const name=(act==="rename"?prompt("교재 이름",b.name):$("lib-name").value)?.trim();
      if(!name)return;
      if(next.books.some(v=>v.id!==b.id&&v.category===b.category&&v.name===name))return showToast("같은 이름의 교재가 있어요.");
      b.name=name;if(act==="book")next.books.push(b);
      return commit(next);
    }
    if(act==="archive"){
      if(!l.archived&&!confirm("보관하면 학생 목록에서 숨겨져요. 보관할까요?"))return;
      next.lessons.find(x=>x.id===id).archived=!l.archived;return commit(next);
    }
    if(act==="assign"){tab="assign";draw();$("lib-view").innerHTML=assignment(id);count();return;}
    if(act==="all"||act==="none")return selectPeople(()=>act==="all");
    if(act==="add"||act==="remove"){
      const people=checked("pupil"),docs=checked("doc");
      if(!people.length||!docs.length)return showToast("학생과 지문을 선택해 주세요.");
      if(act==="remove"&&!confirm("선택한 학생의 지문 배정을 해제할까요?"))return;
      for(const row of next.lessons)if(docs.includes(row.id)){
        row.students=act==="add"?[...new Set([...row.students,...people])]:row.students.filter(c=>!people.includes(c));
      }
      await commit(next);
      root.querySelectorAll("[name=doc]").forEach(box=>box.checked=docs.includes(box.value));
      selectPeople(box=>people.includes(box.value));return;
    }
    if(act==="versions")return versions(l);
    const v=l?l.versions.at(-1):data.lessons.flatMap(x=>x.versions).find(v=>v.rev===id);
    if(act==="scores")return scores(v);
    if(v){
      const doc=await S.material(v);
      if(l)Object.assign(doc,meta(l));
      if(act==="edit")return slotEditor(id,"original");
      if(act==="preview"||act==="revision")return open(doc);
      if(act==="export"||act==="download")return download(doc);
    }
  }
  async function run(fn){
    if(busy||!STATE.user?.isAdmin)return;
    const user=STATE.user;
    busy=root.inert=true;
    try{await fn();}
    catch(e){if(STATE.user===user)showToast(e.message||"처리 실패");}
    finally{if(STATE.user===user)busy=root.inert=false;}
  }
  root.addEventListener("submit",e=>{e.preventDefault();run(()=>action("book"));});
  root.addEventListener("click",e=>{
    const b=e.target.closest("[data-lib]");
    if(b)run(()=>action(b.dataset.lib,b.dataset.id));
  });
  root.addEventListener("input",e=>{
    if(e.target.id==="lib-source"){if($("lib-info"))$("lib-info").hidden=true;queue=[];issues=[];if($("lib-result"))$("lib-result").replaceChildren();if($("lib-files"))$("lib-files").value="";}
  });
  root.addEventListener("change",e=>{
    const el=e.target;
    if(el.id==="lib-files"&&el.files.length)return run(async()=>{
      const files=await Promise.all([...el.files].map(async f=>[f.name,await f.text()]));
      if(!el.isConnected)return;
      $("lib-source").value=files.length===1?files[0][1]:"";
      await inspect(files);
    });
    if(el.id==="lib-book"){book=el.value;unit="";return draw();}
    if(el.id==="lib-unit"){unit=el.value;return draw();}
    if(el.id==="lib-class")selectPeople(box=>!!el.value&&box.parentNode.dataset.group===el.value);
    if(el.matches("[data-tree]"))el.closest(".lib-tree").querySelectorAll("[name=doc]").forEach(b=>b.checked=el.checked);
    if(el.id==="lib-copy")root.querySelectorAll("[name=doc]").forEach(b=>b.checked=lesson(b.value).students.includes(el.value));
    count();
  });
  let shelfRows=[],logs=new Map(),filter="",onClose;
  function renderShelf(){
    const visible=shelfRows.filter(l=>!filter||l.category===filter);
    const groups=new Map();
    for(const l of visible){
      const key=l.category+" / "+l.book;
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(l);
    }
    const cards=[...groups].map(([key,rows])=>{
      const complete=rows.filter(l=>done(l.version,logs.get(l.version.rev))).length;
      const items=[...new Set(rows.map(l=>l.unit))].map(u=>`<div class="lib-unit">${u?"<h4>"+h(u)+"</h4>":""}
        ${rows.filter(l=>l.unit===u).map(l=>{
          const j=logs.get(l.version.rev);
          return `<button data-lib="study" data-id="${h(l.id)}"><span>${h(l.title&&l.title!==l.label?l.label+"　"+l.title:l.label)}</span><small>${done(l.version,j)?"완료":j?"진행 중":"시작"}　›</small></button>`;
        }).join("")}</div>`).join("");
      return `<section class="lib-volume"><h3>${h(key)}</h3><small>${complete} / ${rows.length} 완료</small>${items}</section>`;
    });
    if(FitSchool.allowed()&&(!filter||filter==="기타"))cards.push('<section class="lib-volume"><h3>기타 / 기존 예시</h3><div class="lib-unit">'+btn("legacy","예시 지문 열기")+'</div></section>');
    student.innerHTML=`<main class="fit-hub library"><header><button class="fit-back" data-act="menu" aria-label="FIT 홈">‹</button><h1>내신 학습</h1>
      <button class="fit-exit" data-act="exit">나가기</button></header><section>${catRow(filter,"filter")}${cards.join("")||empty("배정된 지문이 없어요.")}</section></main>`;
    showScreen("sf-screen");
  }
  async function shelf(){
    const user=STATE.user;
    if(!user||user.isAdmin)return;
    if(S.trialMode()&&FitSchool.allowed())return FitSchool.open();
    filter="";
    await withBusy("내신 학습",async()=>{
      try{
        const rows=await S.refresh();
        const history=rows.length?await S.progress().catch(()=>new Map()):new Map();
        if(user!==STATE.user)return;
        shelfRows=rows;logs=history;renderShelf();
      }catch{if(user===STATE.user){if(FitSchool.allowed())FitSchool.open();else showToast("내신 자료 조회 실패");}}
    });
  }
  student.addEventListener("click",async e=>{
    const el=e.target.closest("[data-lib]");
    if(!el||!STATE.user||STATE.user.isAdmin)return;
    const {lib,id}=el.dataset;
    if(lib==="filter"){filter=id;renderShelf();}
    if(lib==="legacy")FitSchool.open();
    const user=STATE.user;
    if(lib==="study")await withBusy("지문 열기",async()=>{
      try{
        const row=(await S.refresh()).find(l=>l.id===id);
        if(!row)throw Error("현재 배정되지 않은 지문이에요.");
        const [doc,record]=await Promise.all([S.material(row.version),S.journal(row.version)]);
        if(STATE.user===user)open(doc,record,row.version.rev);
      }catch(e){showToast(e.message);}
    });
  });
  function open(doc,record,rev){
    const user=STATE.user;
    if(!user||panel.open||(!user.isAdmin&&!record))return;
    const frame=document.createElement("iframe"),channel=new MessageChannel();
    frame.title=doc.title;frame.referrerPolicy="no-referrer";
    frame.setAttribute("sandbox","allow-scripts");
    panel.querySelector("b").textContent=(record?"":"미리보기　")+doc.title;
    port=channel.port1;
    const valid=()=>user===STATE.user&&port===channel.port1;
    port.onmessage=async({data:next})=>{
      if(!valid()||!Array.isArray(next?.rounds))return;
      try{
        if(record){
          await record.write(next);
          if(valid())logs.set(rev,next);
        }
        if(valid())port.postMessage("saved");
      }catch{if(valid())port.postMessage("error");}
    };
    frame.onload=()=>{
      if(!valid())return;
      frame.contentWindow.postMessage("fit-school","*",[channel.port2]);
      port.postMessage({...(record?.value||{rounds:[]}),material:doc,testAccount:!record||S.trialMode()});
    };
    frame.src="./workbook/studio.html";panel.append(frame);panel.showModal();
    if(record)onClose=()=>{if(user===STATE.user)renderShelf();};
    history.pushState({fitPassage:true},"","#passage");
  }
  function close(){
    port?.close();port=null;
    panel.querySelector("iframe")?.remove();panel.close();
    onClose=null;
  }
  function leave(){if(history.state?.fitPassage)history.back();else close();}
  panel.querySelector("button").onclick=leave;
  panel.addEventListener("cancel",e=>{e.preventDefault();leave();});
  window.addEventListener("popstate",()=>{if(panel.open){const after=onClose;close();after?.();}});
  window.addEventListener("pagehide",()=>{if(panel.open)doLogout();});
  return {reset,admin,shelf};
})();
