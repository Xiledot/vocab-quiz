// Build teacher reports from submitted work. Filtering precedes grouping so
// a later retest never changes the dates or the totals of an earlier period.
const Activity = (()=>{
  const pad=n=>String(n).padStart(2,"0");
  const day=d=>[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join("-");
  const date=s=>new Date(s+"T12:00:00");
  const time=t=>{const d=new Date(t);return pad(d.getHours())+":"+pad(d.getMinutes());};
  function range(kind,now=new Date()){
    const start=new Date(now),end=new Date(now);
    if(kind==="yesterday"){start.setDate(start.getDate()-1);end.setDate(end.getDate()-1);}
    if(kind==="week")start.setDate(start.getDate()-(start.getDay()+6)%7);
    if(kind==="month")start.setDate(1);
    if(kind==="all")return ["",""];
    return [day(start),day(end)];
  }
  const stamp=at=>({at,day:at?day(new Date(at)):""});
  const score=(value,total)=>Number.isFinite(value)&&total>0?value+"/"+total:"—";
  function duration(text){
    if(!text)return null;
    const part=unit=>Number(text.match(new RegExp("(\\d+)\\s*"+unit))?.[1]||0);
    return ((part("시간")*60+part("분"))*60+part("초"))*1000;
  }
  function word(row){
    const {metrics,claims,wrongWords}=WordReview.unpack(row);
    const practice=String(row.id).startsWith("-wf1-practice-");
    const info=WordRecords.describe({setName:row.set_name});
    const study=info.mode==="학습"||practice;
    const type=study?"학습":/^(오답 재시험|오답 단어 테스트)/.test(info.title)?"오답 재시험":"테스트";
    const total=practice?0:Number(row.total),correct=Number(row.correct);
    const initial=info.detail.match(/(?:학습|연습) (\d+)\s*\//);
    const checks=metrics?.checks||Array.from(info.detail.matchAll(/(?:중간 점검(?: \d+회차)?|최종 점검) (\d+)\//g),m=>Number(m[1]));
    const first=practice?null:study?metrics?.first??(initial?+initial[1]:null)
      :Math.max(0,correct-claims.filter(w=>w.decision!=="reject").length);
    const last=!practice&&(study||claims.length)?correct:null;
    const steps=[];
    if(first!=null)steps.push({label:study?"최초 학습":"최초 채점",value:first,total});
    if(study)checks.slice(0,-1).forEach((value,i)=>steps.push({label:(i+1)+"차 점검",value,total}));
    if(last!=null)steps.push({label:study?"최종 점검":"참작 반영",value:last,total});
    return {...stamp(getRecordTimestamp(row)),program:"WORD FIT",code:String(row.student_code),type,
      title:practice?info.title.replace(/^(?:정규 |자율 )?학습 · /,""):info.title,
      form:practice?"연습 중 참작":[type,info.format].filter(Boolean).join("　"),
      first,last,total,steps,elapsed:metrics?.elapsed??duration(info.duration),practice,
      missing:study&&!practice&&!metrics?.mistakes,
      wrong:[...(metrics?.mistakes||[]),...wrongWords],
      claims:claims.map((w,index)=>({...w,index,row}))};
  }

  function workbook(db){
    if(Array.isArray(db))return db.flatMap(workbook);
    const course=db.course||{id:"godan",title:"고단끝",unit:"과"};
    const events=[];
    for(const l of Object.values(db.logs)){
      const book=l.terms||db.book[l.lesson];
      let cycle;
      for(const [j,r] of l.rounds.entries()){
        if(!cycle)cycle={};
        const form=l.step+"단계　"+(r.full?"전체 시험":"오답 재시험");
        const stage=(j+1)+"회　"+form;
        const attempt=i=>({word:book[i].word,meaning:book[i].meaning,
          answer:l.step===2?book[i].word:book[i].meaning,stage,
          attempt:StepFit.typed(book,r,i,l.step)});
        const claims=r.ids.filter(i=>r.claims[i]).map(i=>({...attempt(i),key:r.id+":"+i,
          decision:db.review[r.id+":"+i],course:course.id,item:StepRules.itemKey(l,i),mode:l.step===1?"typing":"choice"}));
        const total=r.ids.length,correct=StepRules.score(r,db.review);
        const first=r.ids.filter(i=>StepRules.valid(r.grades[i])).length;
        events.push({...stamp(r.ended),program:"STEP FIT",type:r.full?"테스트":"오답 재시험",form,
          code:String(l.student),title:course.title+" "+l.lesson+course.unit,cycle,step:l.step,round:j,
          first,last:claims.length?correct:null,total,elapsed:r.elapsed,
          steps:[{label:stage+(r.expired?"　시간 종료":""),value:correct,total,raw:first,at:r.ended,elapsed:r.elapsed}],
          wrong:StepRules.errors(r,db.review).map(attempt),claims});
        if(r.full&&correct===total)cycle=null;
      }
    }
    return events;
  }
  function group(events){
    const cycles=new Map(),out=[];
    for(const e of events){
      if(!e.cycle){out.push(e);continue;}
      if(!cycles.has(e.cycle))cycles.set(e.cycle,[]);
      cycles.get(e.cycle).push(e);
    }
    for(const list of cycles.values()){
      list.sort((a,b)=>a.round-b.round);
      // A range may start halfway through a cycle, with a short drill.
      const fullStart=list.findIndex(e=>e.type==="테스트");
      if(fullStart<0){out.push(...list);continue;}
      out.push(...list.splice(0,fullStart));
      const first=list[0],latest=list.at(-1);
      if(list.length===1){out.push(first);continue;}
      const full=list.filter(e=>e.type==="테스트");
      out.push({...first,...stamp(latest.at),last:full.length>1?(full.at(-1).last??full.at(-1).first):first.last,
        form:first.step+"단계　"+list.length+"회",
        steps:list.flatMap(e=>e.steps),wrong:list.flatMap(e=>e.wrong),claims:list.flatMap(e=>e.claims),
        elapsed:list.reduce((n,e)=>n+e.elapsed,0)});
    }
    return out.sort((a,b)=>b.at-a.at);
  }
  function filter(events,f){
    return events.filter(e=>(!f.from||e.day>=f.from)&&(!f.to||e.day&&e.day<=f.to)
      &&(!f.program||e.program===f.program)&&(!f.type||e.type===f.type)
      &&(!f.code||e.code===f.code));
  }
  function stats(events){
    const attempts=events.filter(e=>!e.practice);
    const timed=attempts.filter(e=>Number.isFinite(e.elapsed));
    const main=group(attempts).filter(e=>e.type!=="오답 재시험");
    function average(key){
      const rows=main.filter(e=>Number.isFinite(e[key])&&e.total>0);
      return rows.length?Math.round(rows.reduce((s,e)=>s+e[key]/e.total,0)*100/rows.length)+"%":"—";
    }
    return {days:new Set(attempts.map(e=>e.day).filter(Boolean)).size,count:attempts.length,
      questions:attempts.reduce((n,e)=>n+e.total,0),first:average("first"),last:average("last"),
      elapsed:timed.length?timed.reduce((n,e)=>n+e.elapsed,0):null,missing:attempts.length-timed.length,
      pending:events.reduce((n,e)=>n+e.claims.filter(c=>!c.decision).length,0)};
  }
  function frequent(events){
    const map=new Map();
    for(const e of events)for(const w of e.wrong){
      const key=String(w.word).trim().toLowerCase();
      if(!map.has(key))map.set(key,{word:w.word,meanings:new Set(),count:0});
      const item=map.get(key);
      item.count++;
      if(w.meaning)item.meanings.add(w.meaning);
    }
    return [...map.values()].sort((a,b)=>b.count-a.count||String(a.word).localeCompare(String(b.word)));
  }
  const period=f=>f.from===f.to?f.from||"전체 기간":f.from+" ~ "+f.to;
  function report(name,f,events){
    const s=stats(events);
    const lines=[name.replace(/ 학생$/,"")+" 학생 어휘 학습 현황",period(f)+"　"+(f.program==="STEP FIT"?"단어 워크북":f.program?"단어장 학습":"전체 프로그램")+"　"+(f.type||"전체 유형")];
    if(!s.count)return [...lines,"선택한 조건에 해당하는 학습·시험 제출 기록이 없습니다."].join("\n");
    lines.push("학습 일수 "+s.days+"일　학습 및 시험 "+s.count+"회","누적 풀이 "+s.questions+"문항 (반복 포함)");
    if(s.first!=="—")lines.push("최초 평균 정답률 "+s.first);
    if(s.last!=="—")lines.push("최종 평균 정답률 "+s.last+" (최종 점수가 있는 기록 기준)");
    if(s.elapsed!=null)lines.push((s.missing?"기록된 시간 ":"총 학습 시간 ")+formatMasteryDuration(s.elapsed));
    if(events.some(e=>e.type==="오답 재시험")&&s.first!=="—")lines.push("오답 재시험은 평균에서 제외했습니다.");
    if(s.pending)lines.push("참작 "+s.pending+"건 검토 중");
    return lines.join("\n");
  }
  return {day,date,time,range,period,score,word,workbook,group,filter,stats,frequent,report};
})();
if(typeof module!=="undefined")module.exports=Activity;
