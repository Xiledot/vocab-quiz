const Materials=(()=>{
  const $=id=>document.getElementById(id),h=escapeHtml,C=FitCore;
  const sheet=$("admin-worksheets"),examples=$("admin-examples");
  const book=id=>STATE.wordsets.find(w=>w.id===id);
  const option=(v,t,s)=>`<option value="${h(v)}" ${String(s)===String(v)?"selected":""}>${h(t)}</option>`;
  const choices=(id,label,items,value)=>`<label>${label}<select id="${id}">${Object.entries(items).map(([v,t])=>option(v,t,value)).join("")}</select></label>`;
  const action=(key,label,cls="")=>`<button class="btn ${cls||"btn-ghost"}" data-tool="${key}">${label}</button>`;
  function picker(ws){
    return `<div class="fit-picker"><input type="search" placeholder="교재 검색" aria-label="교재 검색">
      <select aria-label="교재 분류" class="fit-kind">${option("","전체 분류","")}${CATEGORIES.map(t=>option(t,t,"")).join("")}</select>
      <select class="fit-book" aria-label="교재 선택">${STATE.wordsets.map(w=>option(w.id,w.name,ws.id)).join("")}</select></div>`;
  }
  function bindPicker(root,onselect){
    root.querySelectorAll(".fit-picker").forEach((box,j)=>{
      const search=box.querySelector("input"),kind=box.querySelector(".fit-kind"),select=box.querySelector(".fit-book");
      function update(){
        const q=search.value.trim().toLowerCase();
        const matches=STATE.wordsets.filter(w=>(!kind.value||kind.value===canonicalCategory(w.category))&&[w.name,w.category,...w.lectures].join(" ").toLowerCase().includes(q));
        select.innerHTML=option("",matches.length?"교재 선택 ("+matches.length+")":"검색 결과 없음","")+matches.map(w=>option(w.id,w.name,"")).join("");
        select.size=Math.min(6,matches.length+1);
      }
      search.oninput=kind.onchange=update;
      select.onchange=()=>{if(select.value)onselect(select.value,j);};
      search.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing&&select.options.length===2)onselect(select.options[1].value,j);};
    });
  }
  const defaults={type:"wordbook",layout:"2",questionDensity:"normal",answerStyle:"compact",orderMode:"keep",
    includeAnswerSheet:true,titlePreset:"default",customTitle:"",count:"all"};
  let opts={...defaults},parts=[],pairs=[],current=0,html="",pool=[],selected=[],selection;
  const part=ws=>({id:ws.id,lectures:ws.lectures.slice()});
  const test=()=>["word_to_meaning","meaning_to_word"].includes(opts.type);
  function worksheets(id){
    if(!STATE.wordsets.length){sheet.innerHTML='<div class="empty">등록된 단어장이 없어요.</div>';return;}
    if(id&&book(id))parts=[part(book(id))];
    parts=parts.filter(p=>book(p.id));
    if(!parts.length)parts=[part(STATE.wordsets[0])];
    sheet.innerHTML=`<div class="fit-head"><h2>워크시트</h2><div>${action("preset","양식 저장")}${action("load","양식 불러오기")}${action("reset","초기화")}</div></div>
      <div class="fit-paper"><section class="fit-panel fit-options">
      ${parts.map((p,j)=>{
        const w=book(p.id);
        p.lectures=w.lectures.filter(l=>p.lectures.includes(l));
        return `<div class="fit-source" data-j="${j}"><div class="fit-head"><h3>${h(w.name)}</h3>${parts.length>1?action("remove","빼기"):""}</div>
        ${picker(w)}
        ${!w.lectures.length?"":`<details class="fit-ranges" ${w.lectures.length<=10?"open":""}><summary></summary>
          <div class="fit-line"><input class="fit-range" placeholder="예) 1~5, 8" aria-label="강 범위">${action("range","적용")}</div>
          <label><input type="checkbox" class="fit-all"> 전체 선택</label>
          <div class="fit-checks">${w.lectures.map(l=>`<label><input class="worksheet-lec-cb" type="checkbox" value="${h(l)}" ${p.lectures.includes(l)?"checked":""}>${h(formatLectureLabel(l))}</label>`).join("")}</div></details>`}</div>`;
      }).join("")}
      ${action("more","＋ 교재 추가")}
      ${choices("worksheet-type","출력 형식",{wordbook:"단어와 뜻 목록",word_to_meaning:"영어 보고 뜻 쓰기",meaning_to_word:"뜻 보고 영어 쓰기",answer_key:"정답지"},opts.type)}
      <label>문제 수</label><div class="fit-line">${action("allCount","전체",opts.count==="all"?"btn-primary":"")}<input id="worksheet-count" type="number" min="1" step="1" placeholder="직접 입력" aria-label="문제 수 직접 입력" value="${opts.count==="all"?"":h(opts.count)}"></div>
      ${choices("worksheet-orderMode","배열 방식",{keep:"순서대로",shuffle:"무작위"},opts.orderMode)}
      <label id="fit-answer"><input id="worksheet-includeAnswerSheet" type="checkbox" ${opts.includeAnswerSheet?"checked":""}> 정답지 함께 출력</label>
      <details><summary>상세 설정</summary>
        ${choices("worksheet-layout","열 개수",{1:"1열",2:"2열",3:"3열"},opts.layout)}
        ${choices("worksheet-questionDensity","간격",{wide:"넉넉하게",normal:"보통",compact:"좁게"},opts.questionDensity)}
        ${choices("worksheet-answerStyle","정답지",{compact:"압축형",basic:"기본형"},opts.answerStyle)}
        ${choices("worksheet-titlePreset","제목",{default:"기본 제목",word_test:"단어 테스트",check_sheet:"단어 확인지",memory_check:"암기 점검",vocab_test:"어휘 테스트",custom:"직접 입력"},opts.titlePreset)}
        <input id="worksheet-customTitle" placeholder="제목 직접 입력" aria-label="제목 직접 입력" value="${h(opts.customTitle)}">
      </details></section>
      <section class="fit-preview"><div class="fit-head"><h3 id="fit-total"></h3><div>${action("shuffle","새로 섞기")}${action("version","B형 만들기")}${action("copy","복사")}${action("print","인쇄","btn-primary")}</div></div>
        <iframe title="인쇄 미리보기" id="worksheet-preview-frame"></iframe></section></div>`;
    bindPicker(sheet,(id,j)=>{
      if(parts.some((p,i)=>p.id===id&&i!==j))showToast("이미 선택한 교재예요.");
      else parts[j]=part(book(id));
      worksheets();
    });
    preview();
  }
  function preview(force=false){
    const labels=[],all=[];
    sheet.querySelectorAll(".fit-source").forEach((box,j)=>{
      const p=parts[j],w=book(p.id);
      const words=C.scope(w,p.lectures);
      const range=p.lectures.length===w.lectures.length?"전체":WordUI.range(p.lectures)||"선택 없음";
      labels.push({name:w.name,range});
      if(box.querySelector("summary")){
        const cb=box.querySelector(".fit-all");
        cb.checked=p.lectures.length===w.lectures.length;
        cb.indeterminate=!cb.checked&&!!p.lectures.length;
        box.querySelector("summary").textContent=range+" ("+words.length+"개)";
      }
      all.push(...words);
    });
    const n=opts.count==="all"?all.length:Number(opts.count);
    if(force||n!==selected.length||pool.length!==all.length||all.some((w,i)=>pool[i]!==w)){
      pool=all;selected=C.sample(pool,opts.count,opts.orderMode==="shuffle");current=0;pairs=[selected];
    }
    $("fit-answer").hidden=!test();
    $("worksheet-customTitle").hidden=opts.titlePreset!=="custom";
    $("worksheet-count").max=all.length;
    sheet.querySelector('[data-tool="allCount"]').classList.toggle("btn-primary",opts.count==="all");
    const valid=selected.length&&parts.every(p=>!book(p.id).lectures.length||p.lectures.length);
    const version=sheet.querySelector('[data-tool="version"]');
    version.hidden=!test()||n<2;
    if(!test())current=0;
    version.textContent=pairs[1]?(current?"A형 보기":"B형 보기"):"B형 만들기";
    sheet.querySelectorAll('[data-tool="print"],[data-tool="copy"]').forEach(b=>b.disabled=!valid);
    if(!valid){
      selection=null;html="";$("worksheet-preview-frame").srcdoc="";
      $("fit-total").textContent=!all.length||!parts.every(p=>p.lectures.length||!book(p.id).lectures.length)?"교재마다 강을 선택하세요.":"1~"+all.length+"개 사이로 입력하세요.";
      return;
    }
    const ws={name:labels.length===1?labels[0].name:"혼합 교재"};
    const lectureLabel=labels.map(x=>(labels.length>1?x.name+" ":"")+x.range).join(", ");
    const variant=pairs[1]&&test()?(current?"B형":"A형"):"";
    selection={...opts,ws,words:pairs[current],total:n,lectureLabel,title:ws.name+" "+lectureLabel,variant};
    $("fit-total").textContent=variant+" "+n+" / "+all.length+"개";
    html=buildWorksheetDocument(selection);
    $("worksheet-preview-frame").srcdoc=html;
  }
  sheet.oninput=e=>{
    const t=e.target;
    if(!["worksheet-count","worksheet-customTitle"].includes(t.id))return;
    opts[t.id.slice(10)]=t.value;preview();
  };
  sheet.onchange=e=>{
    const t=e.target,box=t.closest(".fit-source");
    if(box&&t.type==="checkbox"){
      const list=[...box.querySelectorAll(".worksheet-lec-cb")];
      if(t.matches(".fit-all"))list.forEach(c=>c.checked=t.checked);
      parts[+box.dataset.j].lectures=list.filter(c=>c.checked).map(c=>c.value);preview();
    }else if(t.id.startsWith("worksheet-")){
      opts[t.id.slice(10)]=t.type==="checkbox"?t.checked:t.value;
      preview(t.id==="worksheet-orderMode");
    }
  };
  sheet.onclick=e=>{
    const b=e.target.closest("[data-tool]");
    if(!b)return;
    const j=Number(b.closest(".fit-source")?.dataset.j);
    switch(b.dataset.tool){
      case "allCount":opts.count="all";$("worksheet-count").value="";preview();break;
      case "more":{
        const w=STATE.wordsets.find(w=>!parts.some(p=>p.id===w.id));
        if(!w)return showToast("추가할 교재가 없어요.");
        parts.push(part(w));worksheets();break;
      }
      case "remove":parts.splice(j,1);worksheets();break;
      case "range":{
        const box=b.closest(".fit-source"),list=C.range(box.querySelector(".fit-range").value,book(parts[j].id).lectures);
        if(!list)return showToast("강 번호를 확인하세요.");
        parts[j].lectures=list;
        box.querySelectorAll(".worksheet-lec-cb").forEach(t=>t.checked=list.includes(t.value));
        preview();break;
      }
      case "preset":lset("paper-layout",opts);showToast("이 기기에 양식을 저장했어요.");break;
      case "load":{
        const preset=lget("paper-layout");
        if(!preset)return showToast("이 기기에 저장된 양식이 없어요.");
        opts={...defaults,...preset};pool=[];worksheets();break;
      }
      case "reset":opts={...defaults};pool=[];parts=[part(book(parts[0].id))];worksheets();break;
      case "shuffle":opts.orderMode="shuffle";$("worksheet-orderMode").value="shuffle";preview(true);break;
      case "version":if(selection){pairs[1]??=C.variant(selected);current=1-current;preview();}break;
      case "copy":if(selection)clipCopy((selection.variant?selection.variant+"\n":"")+buildWorksheetText(selection),"복사했어요.");break;
      case "print":{
        if(!selection||!html)return;
        const win=window.open("","_blank");
        if(!win)return showToast("인쇄할 수 있도록 팝업을 허용해 주세요.");
        win.document.open();win.document.write(html);win.document.close();
        win.document.fonts.ready.then(()=>{win.focus();win.print();});break;
      }
    }
  };


  let saving=false,ws,draft,idx,filter="",lecture="",query="",visible=[],offset=0;
  const key=()=>"example-draft-"+ws.id;
  function edit(i){return {...ws.words[i],...draft[i]};}
  function state(w){
    if(!w.example?.trim())return "미작성";
    if(!w.cloze?.trim())return C.blank(w.word,w.example)?"빈칸 미생성":"확인 필요";
    return C.valid(w)?"작성 완료":"확인 필요";
  }
  function examplesPage(id){
    if(saving)return;
    const next=book(id)||book(ws?.id)||STATE.wordsets[0];
    if(!next){examples.innerHTML='<div class="empty">등록된 단어장이 없어요.</div>';return;}
    if(ws?.id!==next.id){idx=0;filter=lecture=query="";offset=0;}
    if(ws!==next){ws=next;draft=lget(key())||{};}
    examples.innerHTML=`<div class="fit-head"><h2>예문 관리</h2><div id="fit-save"></div></div>
      ${picker(ws)}
      <div class="fit-line"><select id="fit-lec" aria-label="강 선택">${option("","전체 강",lecture)}${ws.lectures.map(l=>option(l,formatLectureLabel(l),lecture)).join("")}</select>
      <input id="fit-query" type="search" value="${h(query)}" placeholder="단어 또는 뜻 검색" aria-label="단어 또는 뜻 검색"></div>
      <div class="fit-line" id="fit-states"></div>
      <div class="fit-edit"><div class="fit-panel" id="fit-terms"></div><section class="fit-panel" id="fit-editor"></section></div>
      <details class="fit-panel"><summary>예문 일괄 입력</summary><p>현재 검색 결과 순서대로 한 줄에 예문 하나를 붙여 넣으세요. 빈 줄은 건너뛰어요.</p>
      <textarea id="fit-bulk" placeholder="예문 또는 예문과 빈칸 문장을 탭으로 구분"></textarea>
      <div class="fit-line">${action("paste","일괄 적용")}${action("autoAll","빈칸 일괄 생성")}${action("discard","임시 변경 취소")}</div></details>`;
    bindPicker(examples,id=>examplesPage(id));
    $("fit-query").oninput=e=>{query=e.target.value;refresh(true);};
    $("fit-lec").onchange=e=>{lecture=e.target.value;refresh(true);};
    refresh();
  }
  function refresh(first=false){
    const counts={"전체":0,"미작성":0,"빈칸 미생성":0,"확인 필요":0,"작성 완료":0};
    visible=[];
    ws.words.forEach((w,i)=>{
      if(lecture&&String(w.lecture)!==lecture||!(w.word+" "+w.meaning).toLowerCase().includes(query.trim().toLowerCase()))return;
      const s=state(edit(i));counts[s]++;counts["전체"]++;
      if(!filter||s===filter)visible.push(i);
    });
    $("fit-states").innerHTML=Object.entries(counts).map(([s,n])=>`<button data-state="${s}" class="btn ${(filter||"전체")===s?"btn-primary":"btn-ghost"}">${s} ${n}</button>`).join("");
    if(first||!visible.includes(idx))idx=visible[0];
    renderEditor();
  }
  function saved(){
    const n=Object.keys(draft).length;
    $("fit-save").innerHTML=`<small>${n?"변경 "+n+"개":"변경 없음"}</small>${action("save","변경사항 저장","btn-primary")}`;
  }
  function renderEditor(){
    saved();
    const pos=visible.indexOf(idx);
    offset=Math.floor(Math.max(pos,0)/15)*15;
    $("fit-terms").innerHTML=visible.slice(offset,offset+15).map(i=>{
      const w=edit(i);
      return `<button data-term="${i}" aria-pressed="${i===idx}"><b>${h(w.word)}</b><small>${h(formatLectureLabel(w.lecture))}　${state(w)}${draft[i]?" *":""}</small></button>`;
    }).join("")+(visible.length>15?`<div class="fit-line">${action("prevPage","이전")}${offset/15+1} / ${Math.ceil(visible.length/15)}${action("nextPage","다음")}</div>`:"");
    const editor=$("fit-editor");
    if(pos<0){editor.innerHTML='<div class="empty">해당하는 단어가 없어요.</div>';return;}
    const w=edit(idx);
    editor.innerHTML=`<div class="fit-head"><h2>${h(w.word)}</h2><small>${pos+1} / ${visible.length}</small></div>
      <p>${h(w.meaning)}</p><label>원문 예문<textarea class="example-input">${h(w.example)}</textarea></label>
      ${action("auto","빈칸 생성")}<label>빈칸 예문<textarea class="cloze-input">${h(w.cloze)}</textarea></label>
      <div class="fit-line">${action("prev","이전 단어")}${action("next","다음 단어")}${action("saveNext","저장 후 다음","btn-primary")}</div>
      <div class="fit-sample"></div>`;
    sample();
  }
  function sample(){
    const w=edit(idx),valid=C.valid(w);
    const box=examples.querySelector(".fit-sample");
    box.innerHTML=valid?`<small>시험 미리보기</small><p>${h(w.cloze||C.blank(w.word,w.example))}</p><strong>${h(w.word)}</strong>`:"출제 전 원문과 빈칸을 확인하세요.";
  }
  function change(i,example,cloze){
    const w=ws.words[i];
    if(example===(w.example||"")&&cloze===(w.cloze||""))delete draft[i];
    else draft[i]={base:draft[i]?.base||C.signature(w),example,cloze};
  }
  function persist(){
    lset(key(),draft);saved();
    if(Object.keys(draft).length&&!lget(key()))showToast("임시 저장 공간이 부족해요. 변경사항을 저장해 주세요.");
  }
  examples.oninput=e=>{
    if(!e.target.matches(".example-input,.cloze-input"))return;
    change(idx,examples.querySelector(".example-input").value,examples.querySelector(".cloze-input").value);
    persist();sample();
    examples.querySelector('[data-term][aria-pressed="true"] small').textContent=formatLectureLabel(ws.words[idx].lecture)+"　"+state(edit(idx))+(draft[idx]?" *":"");
  };
  async function save(next){
    if(!Object.keys(draft).length){if(next!=null){idx=next;renderEditor();}return;}
    const target=ws,updates=draft;
    saving=true;examples.inert=true;
    try{
      const fresh=(await sbGet("wordsets","select=id,words&id=eq."+encodeURIComponent(ws.id)))?.find(r=>r.id===ws.id);
      if(!fresh)throw Error("교재를 불러오지 못했어요. 변경사항은 유지됩니다.");
      if(ws!==target||draft!==updates||!STATE.user?.isAdmin)return;
      const words=C.merge(fresh.words,updates);
      if(!await sbPatch("wordsets",{id:ws.id},{words}))throw Error("저장하지 못했어요. 다시 시도하세요.");
      if(ws!==target||draft!==updates)return;
      ws.words=words;draft={};lremove(key());clearCache("wordsets");
      if(next!=null)idx=next;
      refresh();showToast("예문을 저장했어요.");
    }catch(e){showToast(e.message);}
    finally{saving=false;examples.inert=false;}
  }
  examples.onclick=e=>{
    const b=e.target.closest("button");if(!b)return;
    const {state,term,tool}=b.dataset,pos=visible.indexOf(idx);
    if(state){filter=state==="전체"?"":state;refresh(true);return;}
    if(term!=null){idx=+term;renderEditor();return;}
    if(tool==="save"||tool==="saveNext")return save(tool==="saveNext"?visible[pos+1]:null);
    if(tool==="discard"){
      if(!confirm("이 교재에서 아직 저장하지 않은 예문 변경을 취소할까요?"))return;
      draft={};lremove(key());refresh();return;
    }
    if(tool==="paste"){
      const lines=$("fit-bulk").value.trimEnd().split(/\r?\n/);
      if(lines.length>visible.length)return showToast("선택한 단어 수보다 입력한 줄이 많아요.");
      if(!confirm("검색 결과의 첫 단어부터 "+lines.length+"줄을 순서대로 적용할까요?"))return;
      lines.forEach((line,j)=>{
        if(!line.trim())return;
        const [sentence,blank=""]=line.split("\t");
        change(visible[j],sentence.trim(),blank.trim());
      });
      $("fit-bulk").value="";persist();refresh();return;
    }
    if(tool==="auto"||tool==="autoAll"){
      let n=0;
      for(const i of tool==="auto"?[idx]:visible){
        const w=edit(i);
        if(tool!=="auto"&&w.cloze?.trim())continue;
        const c=C.blank(w.word,w.example);
        if(c){change(i,w.example,c);n++;}
      }
      persist();refresh();showToast(n?n+"개 생성했어요.":"원문과 단어의 형태를 확인하세요.");return;
    }
    const target={prev:pos-1,next:pos+1,prevPage:offset-15,nextPage:offset+15}[tool];
    if(visible[target]!=null){idx=visible[target];renderEditor();}
  };
  function reset(){ws=null;draft=null;pool=[];parts=[];opts={...defaults};examples.replaceChildren();sheet.replaceChildren();}
  return {worksheets,examples:examplesPage,reset};
})();
