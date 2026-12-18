// The test account can work out of order. Keep incomplete work out of the
// student's sequential flow and publish only completed rounds to history.
const SchoolTrial=(()=>{
  const groupOf=step=>step<=4?1:step;
  const key=(track,step)=>track+"-"+groupOf(step);
  const current=db=>db.trial?.work[db.trial.open];
  const idOf=r=>r.position[r.step];
  const duration=(r,now)=>({...r.elapsed,[r.step]:(r.elapsed[r.step]||0)+(r.since==null?0:Math.max(0,now-r.since))});
  // Retire only the removed original exercises. Preserve earlier submissions
  // for the round score, but never reopen their prompts or offer a retry.
  function syncWork(db,bank,now){
    const k=key("original",1),r=db.trial.work[k];
    if(!r||r.ids.every(id=>bank[id]))return;
    r.scoreIds=r.ids.filter(id=>bank[id]||r.results[id]);
    r.ids=r.ids.filter(id=>bank[id]);
    const next=r.ids.find(id=>!r.results[id]);
    if(!next){
      if(r.scoreIds.length)finish(db,r);
      else{
        delete db.trial.work[k];
        if(db.trial.open===k)db.trial.open=null;
      }
      return;
    }
    if(!bank[idOf(r)]){
      r.step=bank[next].step;
      r.position[r.step]=next;
      r.since=r.paused||db.trial.open!==k?null:now;
    }
  }
  function setup(db,banks,now){
    if(db.trial){
      syncWork(db,banks.original,now);
      // Older previews could save a submitted problem as the current screen.
      const r=current(db);
      if(r&&!r.paused&&r.results[idOf(r)]){
        const bank=banks[r.track];
        const next=r.ids.find(id=>bank[id].step===r.step&&!r.results[id]);
        if(next)return visit(db,r.track,r.step,bank,now,next);
      }
      return db;
    }
    const trial={work:{},open:null};
    const old=SchoolFlow.active(db);
    if(!old)return {...db,trial};
    // Upgrade a test already in progress without discarding any submitted answer.
    const id=old.ids[old.results.length],bank=banks[old.track],step=bank[id].step;
    const r={...old,step,position:{[step]:id},drafts:{},since:now,
      elapsed:SchoolFlow.times(old,bank,now),results:Object.fromEntries(old.results.map((v,i)=>[old.ids[i],v]))};
    trial.open=key(old.track,step);
    trial.work[trial.open]=r;
    const upgraded={...db,trial,rounds:db.rounds.filter(row=>row!==old)};
    syncWork(upgraded,banks.original,now);
    return upgraded;
  }
  function fill(q){
    if(q.tokens)return {selected:q.key.map((text,idx)=>({text,idx}))};
    return {fields:[...q.key]};
  }
  function capture(draft){
    return draft.fields?{fields:[...draft.fields]}:{selected:draft.selected.map(({text,idx})=>({text,idx}))};
  }
  function values(draft){return draft.fields||draft.selected.map(t=>t.text);}
  function checkpoint(db,draft,now){
    const trial=structuredClone(db.trial);
    const next={...db,trial},r=current(next);
    if(r){
      r.elapsed=duration(r,now);
      r.since=null;
      if(draft&&!r.results[idOf(r)])r.drafts[idOf(r)]=capture(draft);
    }
    return next;
  }
  // Keep completed attempts accessible from history after a fresh start.
  function restart(db,track){
    const trial=structuredClone(db.trial);
    for(const [k,r] of Object.entries(trial.work))if(r.track===track)delete trial.work[k];
    trial.open=null;
    trial.restartAt={...trial.restartAt,[track]:db.rounds.length};
    return {...db,trial};
  }
  function destinations(r){
    const pos=r.ids.indexOf(idOf(r));
    const next=r.ids.slice(pos+1).find(id=>!r.results[id]);
    const first=r.ids.find(id=>!r.results[id]&&id!==idOf(r));
    return {next,first};
  }
  function visit(db,track,step,bank,now,id,retry){
    const t=db.trial;
    t.open=null;
    if(!Number.isInteger(step)||step<1||step>6)return db;
    const group=groupOf(step),k=key(track,step);
    let r=t.work[k];
    if(!r){
      const ids=retry?retry.ids.filter((id,i)=>bank[id]&&!retry.results[i].ok):Object.keys(bank).filter(q=>groupOf(bank[q].step)===group);
      if(!ids.length)return;
      r={track,group,ids,number:SchoolFlow.history(db,track,group).length+1,start:now,
        drafts:{},position:{},results:{},elapsed:{},errorsOnly:!!retry};
      t.work[k]=r;
    }
    const part=r.ids.filter(q=>bank[q].step===step);
    if(!part.length)return;
    const requested=id||r.position[step];
    const target=part.includes(requested)&&!r.results[requested]?requested:part.find(q=>!r.results[q])||part[0];
    r.step=step;
    r.position[step]=target;
    r.since=r.results[target]?null:now;
    r.paused=false;t.open=k;
    return db;
  }
  function submit(db,bank,all,now){
    const r=current(db);
    if(!r||r.paused)return;
    const ids=all?r.ids.filter(id=>bank[id].step===r.step&&!r.results[id]):[idOf(r)];
    if(!ids.length||ids.some(id=>r.results[id]||!r.drafts[id]))return;
    for(const id of ids){
      const answers=values(r.drafts[id]),key=bank[id].key;
      r.results[id]={answers,at:now,ok:key.length===answers.length&&key.every((v,i)=>answers[i]===v)};
      delete r.drafts[id];
    }
    const end=r.ids.indexOf(ids.at(-1))+1;
    const next=r.ids.slice(end).concat(r.ids.slice(0,end)).find(id=>!r.results[id]);
    if(next)return visit(db,r.track,bank[next].step,bank,now,next);
    return finish(db,r);
  }
  function finish(db,r){
    const {track,group,start,number,errorsOnly,elapsed}=r;
    const ids=r.scoreIds||r.ids,k=key(track,group);
    db.rounds=[...db.rounds,{track,group,start,number,errorsOnly,elapsed,ids,results:ids.map(id=>r.results[id]),test:true}];
    delete db.trial.work[k];
    if(db.trial.open===k)db.trial.open=null;
    return db;
  }
  return {setup,restart,destinations,current,idOf,key,groupOf,duration,checkpoint,visit,submit,fill,values};
})();
if(typeof module!=="undefined")module.exports=SchoolTrial;
