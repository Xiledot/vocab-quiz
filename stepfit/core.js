/* Each step has a separate journal of submitted rounds. Item IDs always refer
   to the STEP 1 order, never to the position of a shuffled choice. */
const StepRules = (() => {
  const indices = length => Array.from({length}, (_,i)=>i);
  const all = indices(33); // original printed workbook
  const mix = xs => {
    const a = xs.slice();
    for (let i=a.length-1;i>0;i--) {
      const j=Math.floor(Math.random()*(i+1));
      [a[i],a[j]]=[a[j],a[i]];
    }
    return a;
  };
  const clean = s => String(s || "").normalize("NFC").toLowerCase().replace(/[①-⑩\s.!?。~～〜]/gu,"");
  const split = s => String(s).split(/[,，;；/／|·①-⑩]+/).map(clean).filter(Boolean);
  function meanings(raw) {
    const items = raw.replace(/\([^()]*\)/g,s=>s.replace(/[,，]/g," ")).split(/[,，;；/／|·①-⑩]+/);
    const accepted = new Set([clean(raw)]);
    for (const part of items) {
      const text=clean(part);
      const bare=text.replace(/\([^()]*\)|\[[^\]]*\]/g,"");
      const variants=[text,bare,text.replace(/[()]/g,"")];
      for(const value of variants){
        if(value)accepted.add(value);
        if(/^[~～〜]/.test(part.trim())){
          const stripped=value.replace(/^(으로부터|에게서|에게|에서|으로|보다|와|과|을|를|에|의|로)/,"");
          if(stripped)accepted.add(stripped);
        }
      }
    }
    return accepted;
  }
  function grade(term, step, answer, extra=[]) {
    if (answer == null || !String(answer).trim()) return "empty";
    if (step !== 1) return Number(answer) === term.id ? "base" : "wrong";
    const raw = meanings(term.meaning);
    const more = new Set(extra.map(clean));
    const typed = split(answer);
    if (raw.has(clean(answer)) || typed.some(x=>raw.has(x))) return "base";
    if (more.has(clean(answer)) || typed.some(x=>more.has(x))) return "extra";
    return "wrong";
  }
  const verdict = (r,i,review) => {
    const original = r.grades[i];
    if (original !== "wrong" || !r.claims[i]) return original;
    const action = review[r.id+":"+i];
    if (action==="reject") return "wrong";
    return action==="add" ? "extra" : "credit";
  };
  const valid = s => ["base","extra","credit"].includes(s);
  const errors = (r,review) => r.ids.filter(i=>!valid(verdict(r,i,review)));
  const score = (r,review) => r.ids.length-errors(r,review).length;
  function status(log, review={}, count=log?.terms?.length) {
    const full=count==null?all:indices(count);
    if (!log) return {kind:"start",ids:full};
    if (log.draft) return {kind:"resume",ids:log.draft.ids};
    const history=log.rounds || [];
    if (!history.length) return {kind:"start",ids:full};
    // A later answer supersedes a teacher's rejection on an earlier round.
    // Correcting the last mistake in a short drill still requires a full test.
    const latest=history.at(-1);
    const pending = new Set(), seen = new Set();
    for (let j=history.length-1;j>=0;j--) {
      const round=history[j];
      for (const i of errors(round,review)) {
        if (!seen.has(i)) pending.add(i);
      }
      if (round.full) break;
      for(const i of round.ids) seen.add(i);
    }
    if (pending.size) return {kind:"retry",ids:[...pending]};
    return {kind:latest.full?"done":"final",ids:full};
  }
  // New workbooks use their own lesson for distractors. Never offer two
  // identical words or two answers sharing an accepted Korean gloss.
  function options(terms,i){
    const compatible=(a,b)=>a.word!==b.word&&![...a.meanings].some(m=>b.meanings.has(m));
    const candidates=mix(indices(terms.length).filter(j=>compatible(terms[i],terms[j])));
    const selected=[i];
    for(const j of candidates){
      if(selected.every(k=>compatible(terms[k],terms[j])))selected.push(j);
      if(selected.length===5)return selected;
    }
    throw Error("이 강에서 서로 다른 보기 5개를 만들 수 없어요. 선생님께 알려 주세요.");
  }
  // A saved source lesson keeps the same question IDs after wordset edits.
  function itemKey(log,i,lesson=log.lesson){
    const t=log.terms?.[i];
    return t?JSON.stringify([lesson,t.word,t.meaning]):lesson+":"+i;
  }
  function begin(step,ids,full,limit,book,now=Date.now()) {
    const order=mix(ids);
    const choices={};
    if(step!==1){
      let terms;
      for(const i of order){
        const fixed=book[i][step===2?"en":"ko"];
        if(!fixed)terms??=book.map(t=>({word:clean(t.word),meanings:meanings(t.meaning)}));
        choices[i]=mix(fixed??options(terms,i));
      }
    }
    return {id:crypto.randomUUID(),ids:order,full,limit:full?limit:0,choices,
      pos:0,answers:{},started:now,elapsed:0,claims:{}};
  }
  function submit(log,lesson,step,book,extras,elapsed,expired=false) {
    const r=log.draft;
    if(!r) return;
    r.ended=expired ? r.deadline : Date.now();
    r.elapsed=elapsed;
    r.expired=expired;
    r.grades={};
    for(const i of r.ids) r.grades[i]=grade({...book[i],id:i},step,r.answers[i],extras[itemKey(log,i,lesson)]);
    log.rounds.push(r);
    log.draft=null;
    log.reveal=false;
    log.reviewing=true;
    return r;
  }
  return {all,itemKey,mix,clean,grade,valid,verdict,score,errors,status,begin,submit};
})();
if(typeof module!=="undefined") module.exports=StepRules;
