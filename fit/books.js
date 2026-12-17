const FitBooks=(()=>{
  const h=escapeHtml;
  function tools(ws,lecture){
    const el=document.querySelector("#ws-editor-wrap .ws-editor-card");
    if(!el)return;
    const raw=el.querySelector("#ws-words-input");
    if(ws){
      const total=STATE.students.filter(s=>s.allowedWs===null||s.allowedWs.includes(ws.id)).length;
      const bar=document.createElement("div");
      bar.className="fit-line fit-related";
      bar.innerHTML=`<button data-link="assign">학생 배정 (${total})</button><button data-link="examples">예문 관리</button><button data-link="worksheets">워크시트</button>`;
      bar.onclick=e=>{
        const dest=e.target.dataset.link;
        if(!dest)return;
        if(dest==="assign")FitAdmin.fromBook(ws.id);
        else FitNav.open(dest,ws.id);
      };
      el.querySelector(".ws-editor-head").after(bar);
      const grid=el.querySelector(".admin-lecture-grid");
      if(grid&&grid.children.length>10){
        const cards=[...grid.children];grid.className="fit-chapters";
        for(let i=0;i<cards.length;i+=10){
          const section=document.createElement("details");
          const group=cards.slice(i,i+10);
          section.innerHTML=`<summary>${h(formatLectureLabel(ws.lectures[i]))} ~ ${h(formatLectureLabel(ws.lectures[i+group.length-1]))}</summary><div class="admin-lecture-grid"></div>`;
          grid.append(section);section.lastElementChild.append(...group);
        }
      }
    }
    if(!raw)return;
    const table=document.createElement("div"),toggle=document.createElement("button");
    table.className="fit-rows";table.hidden=true;raw.before(table);
    toggle.className="btn btn-ghost";toggle.textContent="표로 편집";
    const bar=el.querySelector(".word-entry-tools");
    bar.prepend(toggle);
    const original=ws?.words.filter(w=>String(w.lecture||"")===String(lecture||""))||[];
    function sync(){
      raw.value=[...table.children].map(row=>{
        const [a,b]=row.querySelectorAll("input");
        return a.value.trim()||b.value.trim()?a.value.trim()+" = "+b.value.trim():"";
      }).join("\n");
      previewWordsInput();
    }
    function row(w){
      const old=original.find(x=>x.word===w.word&&x.meaning===w.meaning);
      const tr=document.createElement("div");
      tr.innerHTML=`<input aria-label="영어 단어" placeholder="영어" value="${h(w.word)}"><input aria-label="뜻" placeholder="뜻" value="${h(w.meaning)}">
        <small>${old?.example?"예문 있음":""}</small><button type="button" aria-label="발음 듣기">🔊</button><button type="button" aria-label="행 지우기">×</button>`;
      tr.lastElementChild.onclick=()=>{tr.remove();sync();};
      tr.querySelector("button").onclick=async()=>{
        const term=tr.querySelector("input").value.trim();
        window.stopVoicePreview?.();
        try{
          const url=await clipUrl(term);if(!url)throw Error();
          adminVoicePlayer=new Audio(url);await adminVoicePlayer.play();
        }catch{showToast("발음을 불러올 수 없어요.");}
      };
      table.append(tr);
    }
    table.oninput=sync;
    const add=document.createElement("button");add.className="btn btn-ghost";add.hidden=true;add.textContent="행 추가";
    add.onclick=()=>{row({});table.lastElementChild.querySelector("input").focus();};table.after(add);
    toggle.onclick=()=>{
      if(table.hidden){
        const {valid,invalid}=analyzeWordsText(raw.value,"");
        if(invalid.length)return showToast("입력 형식을 먼저 확인하세요.");
        table.replaceChildren();(valid.length?valid:[{}]).forEach(row);
      }
      table.hidden=!table.hidden;add.hidden=table.hidden;raw.hidden=!table.hidden;
      for(const child of bar.children)if(child!==toggle)child.hidden=!table.hidden;
      toggle.textContent=table.hidden?"표로 편집":"붙여넣기";
    };
    if(original.length&&original.length<=100&&lecture!=="__new__")toggle.click();
  }
  return {tools};
})();
