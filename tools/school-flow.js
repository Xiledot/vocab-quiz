// A round is append-only. Stages 1–4 form one assessment, then each set is independent.
const SchoolFlow=(()=>{
  const active=db=>db.rounds.find(r=>r.results.length<r.ids.length);
  const history=(db,track,group)=>db.rounds.filter(r=>r.track===track&&r.group===group&&r.results.length===r.ids.length);
  // Archived answers keep their original step and score even if the prompt was removed.
  const stepOf=(bank,id)=>bank[id]?.step??Number(id.split("-")[0]);
  function syncOriginal(db,bank){
    const r=active(db);
    if(r?.track!=="original"||r.group!==1)return;
    r.ids=r.ids.filter((id,i)=>i<r.results.length||bank[id]);
    if(!r.ids.length)db.rounds=db.rounds.filter(row=>row!==r);
  }
  function begin(db,track,group,bank,now,retry){
    if(active(db)||![1,5,6].includes(group))return;
    if(group!==1&&!history(db,track,group===6?5:1).length)return;
    let ids=Object.keys(bank).filter(id=>(bank[id].step<=4?1:bank[id].step)===group);
    if(retry){
      if(!history(db,track,group).includes(retry))return;
      ids=retry.ids.filter((id,i)=>bank[id]&&!retry.results[i].ok);
    }
    if(!ids.length)return;
    const round={track,group,ids,results:[],start:now,number:history(db,track,group).length+1,errorsOnly:!!retry};
    return {...db,rounds:[...db.rounds,round]};
  }
  function submit(db,bank,id,answers,now){
    const r=active(db);
    if(!r||r.ids[r.results.length]!==id||!Array.isArray(answers))return;
    const q=bank[id], at=Math.max(now,r.results.at(-1)?.at??r.start);
    const ok=answers.length===q.key.length&&q.key.every((x,i)=>x===answers[i]);
    const record={answers:[...answers],at,ok};
    return {...db,rounds:db.rounds.map(a=>a===r?{...r,results:[...r.results,record]}:a)};
  }
  function times(r,bank,now){
    let from=r.start;
    const totals={};
    for(let i=0;i<r.ids.length;i++){
      const step=stepOf(bank,r.ids[i]),result=r.results[i],to=result?.at??now;
      totals[step]=(totals[step]||0)+Math.max(0,to-from);
      if(!result)break;
      from=to;
    }
    return totals;
  }
  return {stepOf,syncOriginal,active,history,begin,submit,times};
})();
if(typeof module!=="undefined")module.exports=SchoolFlow;
