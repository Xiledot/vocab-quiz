const fs=require("node:fs"), path=require("node:path");
const asset=file=>fs.readFileSync(path.join(__dirname,file),"utf8");

function vocabulary(){
  const words={};
  let pos;
  for(const line of asset("school-words.txt").trim().split(/\r?\n/)){
    const space=line.indexOf(" ");
    if(space<0){pos=line;continue;}
    const meaning=line.slice(space+1);
    for(const key of line.slice(0,space).split(",")){
      if(!pos||!meaning||words[key])throw Error("단어 뜻 확인 "+key);
      words[key]={pos,meaning};
    }
  }
  return "Object.assign(WORD_DICT,"+JSON.stringify(words)+");";
}

// Retain the author's data, vocabulary tools, PRE-STEP and writing canvas.
// Exclude the demo, answer-on-click handlers and old navigation from the student build.
module.exports=function build(html){
  function excerpt(first,next){
    const a=html.indexOf(first),b=html.indexOf(next,a+1);
    if(a<0||b<0)throw Error("워크북 형식 오류 "+first);
    return html.slice(a,b);
  }
  if(!html.includes("const READING ="))throw Error("문장별 해석 데이터가 필요합니다.");
  const head=html.slice(0,html.indexOf('<div id="next-modal"'))
    .replace(/<button id="btn-demo-complete"[\s\S]*?(?=<button onclick="toggleStudioHeader)/,
      `<time id="study-time" class="hidden"></time>
       <details id="test-tools" hidden><summary>테스트 도구</summary><div></div></details>
       <button id="saved-list" onclick="openVocabSheet()" class="px-2.5 py-1.5 rounded-xl border text-[11px] font-bold">단어장</button>`)
    .replace('<header id="studio-header"', '<header hidden id="studio-header"')
    .replace('<main id="studio-workspace"', '<main hidden id="studio-workspace"')
    .replace(/<p [^>]*>1차 풀이 후[^<]*<\/p>/,"");
  const header=excerpt("function updateStepHeaderUI","function renderHomeForDevice")
    .replace("curTrack().step5.activeSet","(running()?.group||review?.group||5)-4")
    .replace(/.*getElementById\('btn-demo-complete'\).*/,"");
  const pre=excerpt("function renderHomeForDevice","function toggleDemoPass1Complete")
    .replace('p-3.5 ${koText}', 'p-3.5 passage-ko ${koText}')
    .replace("STEP 1 해석 잡기 시작하기 →","다음 단계")
    .replace(/<p [^>]*>💡 모르는 영어[^<]*<\/p>/,"");
  // Only import presentation functions. The original callbacks are implemented
  // by school-layout.js against the current draft, entry locks and submission rules.
  const exercises=[
    excerpt("function buildS1CompletedBox","function toggleS2Passage"),
    excerpt("function buildS2FullPassageBox","function getS3TouchedCount"),
    excerpt("function renderStep3ForDevice","function toggleS4Mission"),
    excerpt("function renderStep4ForDevice","function switchS5Set"),
    excerpt("function renderS5Parts","function openNextModal")
  ].join("\n")
    .replace('>${modelSent}</p>', '>${modelSent}</p><p class="model-translation">${esc(mission.korean)}</p>')
    .replace('mt-1.5 font-sans">${sent.id}', 'grammar-index font-sans">${sent.id}')
    .replace('class="flex-1 min-w-0 font-en ${isMobile', 'class="grammar-text flex-1 min-w-0 font-en ${isMobile')
    .replaceAll("curTrack()","workbook")
    .replaceAll("getPassageData()","workbook.sentences")
    .replaceAll("getStep2Data()","workbook.content")
    .replaceAll("getStep3Data()","workbook.grammar")
    .replaceAll("getStep4Data()","workbook.writing")
    .replaceAll("getStep5Data()","workbook.exam")
    .replace("[1, 2].map(no", "workbook.sets.map(no")
    .replace("if (p.text !== undefined)", "if (p.text !== undefined && !p.sentNum)")
    .replace("tokenizeText(p.text || '')","tokenizeText((p.text || '')+(p.errWord || '')+(p.afterErr || ''))")
    .replace('<b class="text-indigo-700 mr-1">${p.sentNum}</b>', '<b class="text-indigo-700 mr-1">${p.sentNum}</b>${reveal && p.errWord ? tokenizeText(p.text) : ""}')
    .replace("q.choicePairs ? '' : q.choices[q.answer]", "q.choicePairs ? q.choices[q.answer][p.blank==='(A)'?'a':'b'] : q.choices[q.answer]")
    .replace('>${ch}</span></button>', '>${ch.replace(/^[①②③④⑤]\\s*/, "")}</span></button>');
  return [
    head,
    `<dialog id="begin-study"><h2>해석을 시작하면 지문 학습으로 돌아갈 수 없어요.</h2>
      <div class="sq-row"><button class="sq-btn" onclick="this.closest('dialog').close()">취소</button>
      <button class="sq-btn primary" data-school="begin">시작하기</button></div></dialog>
      <dialog id="trial-reset"><h2></h2><p>진행 중인 답안과 시간은 초기화돼요. 완료한 회차와 저장한 단어는 남아요.</p>
      <div class="sq-row"><button class="sq-btn" onclick="this.closest('dialog').close()">취소</button>
      <button class="sq-btn primary" data-school="confirm-reset">초기화</button></div></dialog>
      <dialog id="save-error"><h2>기록을 확인할 수 없어요. 내신 학습을 다시 열어 주세요.</h2></dialog>`,
    excerpt('<div id="toast-box"',"function curTrack()"),
    excerpt("function buildShuffledTokenPool","function createInitialS1Sentence"),
    excerpt("let toastTimer","function goHome"),
    excerpt("function togglePreViewMode","function updateStepHeaderUI"),
    header,pre,exercises,
    vocabulary(),asset("school-vocab.js"),
    excerpt("function handleWordClick","function updateSharedProgressUI")
      .replaceAll("renderVocabLists(); renderAll();","renderVocabLists(); renderAll(); save(db,()=>{});"),
    excerpt("let isDrawing","function renderAll()"),
    asset("school-bank.js"),asset("school-flow.js"),asset("school-trial.js"),asset("school-run.js"),
    "</script></body></html>"
  ].join("\n");
};
