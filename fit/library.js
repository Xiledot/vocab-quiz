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
  const btn=(act,text,id="",on=false)=>`<button type="button" class="lib-btn${on?" primary":""}" data-lib="${act}" data-id="${h(id)}">${h(text)}</button>`;
  const opt=(id,name,value)=>`<option value="${h(id)}" ${value===id?"selected":""}>${h(name)}</option>`;
  const uuid=()=>crypto.randomUUID(),at=v=>new Date(v.at).toLocaleString("ko-KR");
  const tabs={lessons:"지문 관리",books:"교재 관리",assign:"학생 배정",archive:"보관함"};
  let data,tab="lessons",cat="",book="",unit="",edit="",queue=[],issues=[],base,port,token=0,busy=false;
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
  function reset(){
    token++;busy=root.inert=false;shelfRows=[];logs.clear();close();S.reset();root.replaceChildren();data=base=null;
    queue=[];issues=[];tab="lessons";cat=book=unit=edit="";
  }
  async function admin(){
    if(!STATE.user?.isAdmin)return;
    const request=++token;
    root.innerHTML=empty("불러오는 중…");
    try{
      const snapshot=await S.load();
      if(request!==token)return;
      data=snapshot;draw();
    }catch{
      if(request===token)root.innerHTML=empty("내신 자료를 불러오지 못했어요.")+btn("reload","다시 시도");
    }
  }
  function draw(){
    if(!data||!STATE.user?.isAdmin)return;
    root.innerHTML=`<div class="fit-head"><h2>내신 관리</h2><div>
      ${btn("publish",data.published?"배정 학생 공개 중":"테스트 계정만 공개")}
      ${btn("reload","새로고침")}</div></div>
      <nav class="lib-row">${Object.entries(tabs).map(([k,t])=>btn("tab",t,k,k===tab)).join("")}</nav>
      <section id="lib-view"></section>`;
    $("lib-view").innerHTML=tab==="assign"?assignment():tab==="books"?books():lessons();
  }
  function books(){
    return `<form id="lib-add" class="fit-panel lib-row"><select id="lib-category" aria-label="대분류">${D.categories.map(c=>opt(c,c,cat)).join("")}</select>
      <input id="lib-name" required placeholder="교재 이름" aria-label="교재 이름"><button class="lib-btn primary">교재 추가</button></form>`+
      data.books.map(b=>`<article class="lib-card"><div><small>${h(b.category)}</small><h3>${h(b.name)}</h3><small>지문 ${data.lessons.filter(l=>l.book===b.id).length}개</small></div>
      ${buttonRow(btn("rename","이름 수정",b.id)+btn("show","지문 보기",b.id))}</article>`).join("");
  }
  function lessons(){
    const archived=tab==="archive",books=data.books.filter(b=>!cat||b.category===cat);
    const list=data.lessons.filter(l=>!!l.archived===archived&&books.some(b=>b.id===l.book)&&(!book||l.book===book));
    const units=[...new Set(list.map(l=>l.unit).filter(Boolean))];
    if(!units.includes(unit))unit="";
    return `<section class="fit-panel">${catRow(cat)}<div class="lib-row">
      <select id="lib-book" aria-label="교재"><option value="">전체 교재</option>${books.map(b=>opt(b.id,b.name,book)).join("")}</select>
      <select id="lib-unit" aria-label="단원"><option value="">전체 단원</option>${units.map(u=>opt(u,u,unit)).join("")}</select>
      ${archived?"":btn("new","＋ 지문 등록","",true)+btn("prompt","AI 프롬프트 복사")+btn("variantPrompt","변형 프롬프트 복사")+
        '<a class="lib-btn" href="./workbook/AI-SIMPLE-GUIDE.md" download>간편 양식 지침서</a>'+
        btn("sample","예시 불러오기")+
        '<a class="lib-btn" href="./workbook/AI-GUIDE.md" download>JSON 지침서</a>'+btn("example","예시 JSON")}
      </div></section>`+
      (list.filter(l=>!unit||l.unit===unit).map(l=>{
        const b=volume(l.book);
        return `<article class="lib-card"><div><small>${h([b.category,b.name,l.unit,l.label].filter(Boolean).join("　"))}</small><h3>${h(l.title)}</h3>
          <small>버전 ${l.versions.length}　배정 ${l.students.length}명</small></div>
          ${buttonRow(btn("preview","미리보기",l.id)+btn("versions","이력 및 진도",l.id)+btn("export","JSON",l.id)+
          (archived?btn("archive","복원",l.id):btn("edit","수정",l.id)+btn("assign","배정",l.id,true)+btn("archive","보관",l.id)))}</article>`;
      }).join("")||empty(archived?"보관한 지문이 없어요.":"등록된 지문이 없어요."));
  }
  function editor(doc,id=""){
    edit=id;base=doc;queue=[];issues=[];
    $("lib-view").innerHTML=`<section class="fit-panel">
      <div class="fit-head"><h3>${id?"지문 수정":"지문 등록"}</h3>${btn("cancel","목록")}</div>
      <div class="lib-row"><label class="lib-btn">파일 선택 (양식/JSON)<input hidden type="file" id="lib-files" accept=".json,.txt,.md,application/json,text/plain" multiple></label>
      ${btn("check","변환 / 검수","",true)}${btn("toJson","JSON으로 보기")}${btn("sampleText","간편 양식 예시")}${btn("prompt","AI 프롬프트 복사")}${btn("variantPrompt","변형 프롬프트 복사")}${btn("copy","오류 복사")}</div>
      <div id="lib-info" class="lib-row" hidden></div>
      <textarea id="lib-source" aria-label="지문 양식 또는 JSON" spellcheck="false" placeholder="외부 AI 간편 양식(텍스트) 또는 FIT-1 JSON을 붙여넣으세요"></textarea>
      <div id="lib-result" aria-live="polite"></div></section>`;
    if(doc){$("lib-source").value=JSON.stringify(doc,null,2);return inspect();}
  }
  async function inspect(files){
    issues=[];queue=[];
    const info=$("lib-info");
    info.hidden=true;info.replaceChildren();
    const dict=await loadBaseDict();
    if(!$("lib-result"))return;
    const used=new Set(data.lessons.filter(l=>l.id!==edit).map(l=>D.identity(meta(l))));
    const rows=[];
    for(const [name,src] of files||[["입력",$("lib-source").value]]){
      try{
        let docs,converted=false,autoWords=[],convWarnings=[];
        if(C&&C.isTextFormat(src)){
          const res=C.parseText(src,{baseDict:dict,baseDoc:edit?base:null});
          docs=res.docs;autoWords=res.autoWords;convWarnings=res.warnings||[];converted=true;
        }else{
          docs=D.parse(src);
        }
        for(const [i,input] of docs.entries()){
          const doc=D.merge(edit?base:null,input);
          if(doc?.format==="FIT-1"&&docs.length===1&&(!files||files.length===1)){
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
            ${!errors.length?`<p>${h([doc.category,doc.book,doc.unit,doc.label].filter(Boolean).join("　"))}　원문 ${doc.original.sentences.length}문장　변형 ${doc.variant?.sentences.length||0}문장</p>`:""}
            <pre class="${errors.length?"err":""}">${h(detail.join("\n"))}</pre></div>`);
        }
      }catch(e){issues.push(name+"  "+e.message);rows.push('<p class="err">'+h(name+"  "+e.message)+'</p>');}
    }
    $("lib-result").innerHTML=rows.join("")+(queue.length===rows.length&&queue.length?btn("register",edit?"새 버전 저장":queue.length+"개 등록","",true):"");
  }
  async function register(){
    const next=structuredClone(data),changes=[];
    for(const doc of queue){
      let b=next.books.find(b=>b.category===doc.category&&b.name===doc.book.trim());
      if(!b){b={id:uuid(),category:doc.category,name:doc.book.trim()};next.books.push(b);}
      const l=edit?next.lessons.find(x=>x.id===edit):{id:uuid(),versions:[],students:[]};
      Object.assign(l,{book:b.id,title:doc.title.trim(),unit:doc.unit?.trim()||"",label:doc.label.trim()});
      if(!edit)next.lessons.push(l);
      changes.push({id:l.id,doc});
    }
    if(edit&&lesson(edit).students.length&&!confirm("배정 학생에게 새 버전을 적용할까요? 이전 기록은 보존돼요."))return;
    await commit(next,changes);
  }
  async function commit(next,changes){
    const user=STATE.user,result=await S.save(next,changes);
    if(user!==STATE.user)return;
    data=result;cat=book=unit=edit="";queue=[];base=null;draw();showToast("저장했어요.");
  }
  function assignment(id){
    const classes=[...new Set(STATE.students.map(p=>FitAdmin.group(p.code)).filter(Boolean))];
    const students=STATE.students.map(p=>`<label data-group="${h(FitAdmin.group(p.code))}">
      <input type="checkbox" name="pupil" value="${h(p.code)}">${h(p.name)} <small>${h(p.code.slice(-4))}</small></label>`).join("");
    const list=data.books.map(b=>{
      const ls=data.lessons.filter(l=>!l.archived&&l.book===b.id);
      if(!ls.length)return "";
      return `<div class="lib-tree"><label><input type="checkbox" data-tree> ${h(b.name)} <small>${h(b.category)}</small></label>
        ${[...new Set(ls.map(l=>l.unit))].map(u=>`<div class="lib-tree"><label><input type="checkbox" data-tree> ${h(u||"단원 없음")}</label>
        ${ls.filter(l=>l.unit===u).map(l=>`<label><input type="checkbox" name="doc" value="${l.id}" ${id===l.id?"checked":""}>${h(l.label+" "+l.title)} <small>${l.students.length}명</small></label>`).join("")}</div>`).join("")}</div>`;
    }).join("");
    return `<div class="lib-cols"><section class="fit-panel"><h3>학생 선택</h3>
      <div class="lib-row"><select id="lib-class" aria-label="반 선택"><option value="">반 선택</option>${classes.map(c=>opt(c,c)).join("")}</select>
      ${btn("all","전체 선택")}${btn("none","선택 해제")}</div><div class="lib-people">${students}</div></section>
      <section class="fit-panel"><h3>지문 선택</h3><div class="lib-row"><select id="lib-copy" aria-label="배정 목록 복사"><option value="">학생 배정 목록 불러오기</option>
        ${STATE.students.map(p=>opt(p.code,p.name+" "+p.code.slice(-4))).join("")}</select></div>${list||empty("지문을 먼저 등록해 주세요.")}</section></div>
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
    $("lib-view").innerHTML=buttonRow(btn("cancel","목록"))+l.versions.map((v,i)=>`<article class="lib-card"><div><h3>${h(l.title)}　v${i+1}</h3><small>${at(v)}</small></div>
      ${buttonRow(btn("revision","미리보기",v.rev)+btn("download","JSON",v.rev)+btn("scores","학생 진도",v.rev))}</article>`).reverse().join("")+'<section id="lib-scores"></section>';
  }
  async function scores(v){
    const area=$("lib-scores");
    area.innerHTML=empty("불러오는 중…");
    const roster=await S.report(v);
    if(!area.isConnected)return;
    const assigned=data.lessons.find(l=>l.versions.at(-1).rev===v.rev)?.students||[];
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
    if(act==="tab"){tab=id;cat=unit=book="";draw();count();return;}
    if(act==="cancel"){draw();return;}
    if(act==="cat"){cat=id;book=unit="";draw();return;}
    if(act==="show"){tab="lessons";cat=volume(id).category;book=id;unit="";draw();return;}
    if(act==="new")return editor();
    if(act==="prompt")return C?clipCopy(C.aiPrompt(),"외부 AI용 간편 양식 프롬프트를 복사했어요."):showToast("변환기를 불러오지 못했어요.");
    if(act==="variantPrompt")return C?clipCopy(C.variantPrompt(),"변형 과정 추가용 프롬프트를 복사했어요."):showToast("변환기를 불러오지 못했어요.");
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
      const {docs}=C.parseText(src,{baseDict:dict,baseDoc:edit?base:null});
      $("lib-source").value=JSON.stringify(docs.length===1?docs[0]:docs,null,2);
      return inspect();
    }
    if(act==="sample")return editor(await S.sample());
    if(act==="example")return download(await S.sample());
    if(act==="check"){
      const files=$("lib-files").files;
      if(files.length>1)return inspect(await Promise.all([...files].map(async f=>[f.name,await f.text()])));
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
      const b=act==="rename"?next.books.find(v=>v.id===id):{id:uuid(),category:$("lib-category").value};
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
      if(act==="edit")return editor(doc,id);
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
    if(e.target.id==="lib-source"){$("lib-info").hidden=true;queue=[];issues=[];$("lib-result").replaceChildren();$("lib-files").value="";}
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
          return `<button data-lib="study" data-id="${h(l.id)}"><span>${h(l.label)}　${h(l.title)}</span><small>${done(l.version,j)?"완료":j?"진행 중":"시작"}　›</small></button>`;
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
