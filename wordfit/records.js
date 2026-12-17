// Older records encode a mode, book title and each attempt in set_name.
// Keep the stored text intact and only abbreviate its presentation.
const WordRecords=(()=>{
  const names={EASY:"O/X",BASIC:"4지선다",TYPING:"타이핑",PAPER:"직접 쓰기","카드 숙지":"O/X","타이핑 숙지":"타이핑","Crazy 뜻 타이핑":"타이핑"};
  function describe(record){
    const raw=String(record.setName||"").trim();
    const prefix=raw.match(/^\[((?:정규 )?학습(?:\s*·[^\]]+)?|(?:INTER\s*·\s*)?(?:TYPING|PAPER|BASIC|EASY|타이핑|직접 쓰기|4지선다|O\/X)(?:\s*·\s*자가 채점)?|(?:타이핑 |카드 )?숙지|Crazy 뜻 타이핑)\]\s*/i);
    const heading=prefix?.[1]||"";
    const study=/학습|숙지/.test(heading);
    const type=heading.split(/\s*·\s*/).find(t=>names[t]||["O/X","4지선다","타이핑","직접 쓰기"].includes(t));
    const format=names[type]||type||"";
    const body=raw.slice(prefix?.[0].length||0);
    const parts=study?body.split(/\s+·\s+(?=\d+\s*(?:시간|분|초)|(?:정규 )?학습 \d+\/|연습 \d+\/|중간 점검|최종 )/):[body];
    const title=parts.shift()||"단어장";
    const duration=parts[0]?.match(/^\d+\s*(?:시간|분|초)(?:\s*\d+\s*(?:분|초))*/)?.[0]||"";
    const mode=study?"학습":title.includes("오답 재시험")?"재시험":title.endsWith("예문 테스트")?"예문 테스트":"테스트";
    const detail=parts.join(" · ").replace(/\s*·\s*(?:INTER\s*·\s*)?(?:EASY|BASIC|TYPING|PAPER|타이핑|직접 쓰기|O\/X|4지선다)(?: 자가 채점)?$/i,"").replace(/정규 학습/g,"학습");
    return {title,mode,format,duration,detail};
  }
  function summary(record,showScore=true){
    if(!record)return '<span class="admin-table-sub">학습 기록 없음</span>';
    const {title,mode,format,duration}=describe(record);
    const date=String(record.date||"").replace(/(\d{1,2}:\d\d):\d\d(\s*(?:AM|PM))?$/,"$1$2");
    return `<div class="wf-recent">
      <div class="wf-recent-head"><strong>${escapeHtml(title)}</strong>
      ${showScore?`<b>${Number(record.correct)}/${Number(record.total)}</b>`:""}</div>
      <div class="wf-recent-meta"><span>${escapeHtml([mode,format].filter(Boolean).join(" · "))}</span>
        ${duration?`<span>${escapeHtml(duration)}</span>`:""}<time>${escapeHtml(date)}</time></div>
    </div>`;
  }
  return {describe,summary};
})();
if(typeof module!=="undefined")module.exports=WordRecords;
