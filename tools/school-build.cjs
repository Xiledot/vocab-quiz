const fs=require("node:fs"), path=require("node:path");
const asset=file=>fs.readFileSync(path.join(__dirname,file),"utf8");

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
      '<button id="saved-list" onclick="openVocabSheet()">단어장</button>')
    .replace('<header id="studio-header"', '<header hidden id="studio-header"')
    .replace('<main id="studio-workspace"', '<main hidden id="studio-workspace"')
    .replace(/<p [^>]*>1차 풀이 후[^<]*<\/p>/,"");
  const header=excerpt("function updateStepHeaderUI","function renderHomeForDevice")
    .replace("curTrack().step5.activeSet","1")
    .replace(/.*getElementById\('btn-demo-complete'\).*/,"");
  const pre=excerpt("function renderHomeForDevice","function toggleDemoPass1Complete")
    .replace("passageCard + summaryCard", "'<section class=\"sq-card easy\">'+data.easy+'</section>' + passageCard + summaryCard")
    .replace("STEP 1 해석 잡기 시작하기 →","다음 단계")
    .replace(/<p [^>]*>💡 모르는 영어[^<]*<\/p>/,"");
  return [
    head,
    `<dialog id="begin-study"><h2>해석을 시작하면 지문 학습으로 돌아갈 수 없어요.</h2>
      <div class="sq-row"><button class="sq-btn" onclick="this.closest('dialog').close()">취소</button>
      <button class="sq-btn primary" data-school="begin">시작하기</button></div></dialog>
      <dialog id="save-error"><h2>기록을 확인할 수 없어요. 내신 학습을 다시 열어 주세요.</h2></dialog>`,
    excerpt('<div id="toast-box"',"function curTrack()"),
    excerpt("function buildShuffledTokenPool","function createInitialS1Sentence"),
    excerpt("let toastTimer","function goHome"),
    excerpt("function togglePreViewMode","function updateStepHeaderUI"),
    header,pre,
    excerpt("function tokenizeText","function updateSharedProgressUI"),
    excerpt("let isDrawing","function renderAll()"),
    asset("school-bank.js"),asset("school-flow.js"),asset("school-run.js"),
    "</script></body></html>"
  ].join("\n");
};
