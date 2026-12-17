const FitCore=(()=>{
  function mix(values,rng=Math.random){
    const items=values.slice();
    for(let i=items.length-1;i>0;i--){
      const j=Math.floor(rng()*(i+1));
      [items[i],items[j]]=[items[j],items[i]];
    }
    return items;
  }
  function scope(ws,selected){
    if(!ws.lectures.length)return ws.words.slice();
    const set=new Set(selected.map(String));
    return ws.words.filter(w=>set.has(String(w.lecture)));
  }
  function sample(pool,count,random,rng){
    const n=count==="all"?pool.length:Number(count);
    if(!Number.isInteger(n)||n<1||n>pool.length)return [];
    return (random?mix(pool,rng):pool).slice(0,n);
  }
  function variant(words,rng){
    const other=mix(words,rng);
    if(words.length>1&&other.every((w,i)=>w===words[i]))other.push(other.shift());
    return other;
  }
  function range(text,lectures){
    const out=new Set();
    for(const part of text.split(/[,，]/)){
      const match=part.trim().match(/^(\d+)\s*강?\s*(?:[~\-–]\s*(\d+)\s*강?)?$/);
      if(!match)return null;
      const a=Number(match[1]),b=Number(match[2]||match[1]);
      const between=lectures.filter(l=>Number(l)>=a&&Number(l)<=b);
      if(!between.length||!between.some(l=>Number(l)===a)||!between.some(l=>Number(l)===b))return null;
      between.forEach(l=>out.add(l));
    }
    return lectures.filter(l=>out.has(l));
  }
  // A draft is tied to a specific occurrence and original sentence, not a spelling.
  const signature=w=>JSON.stringify([w.lecture,w.word,w.meaning,w.example,w.cloze]);
  function merge(words,draft){
    const result=words.slice();
    for(const [i,d] of Object.entries(draft)){
      if(!words[i]||signature(words[i])!==d.base)throw Error("교재 내용이 바뀌었어요. 변경한 예문을 복사한 뒤 다시 불러오세요.");
      result[i]={...words[i],example:d.example.trim(),cloze:d.cloze.trim()};
    }
    return result;
  }
  function blank(word,example){
    if(!word||!example)return "";
    const pattern=word.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
    const result=example.replace(new RegExp("(?<![a-z])"+pattern+"(?![a-z])","gi"),"____");
    return result===example?"":result;
  }
  function valid(w){
    const s=w.cloze?.trim()||blank(w.word,w.example);
    return !!w.example?.trim()&&/_{2,}/.test(s)&&!blank(w.word,s);
  }
  function retainExamples(words,lecture,updated){
    const byWord=new Map();
    for(const w of words){
      if(String(w.lecture||"")!==String(lecture||""))continue;
      if(!byWord.has(w.word))byWord.set(w.word,[]);
      byWord.get(w.word).push(w);
    }
    // Reserve exact meaning matches before handling corrections to a definition.
    const matched=updated.map(item=>{
      const rows=byWord.get(item.word);
      const i=rows?.findIndex(w=>w.meaning===item.meaning);
      if(i>=0)return rows.splice(i,1)[0];
    });
    return updated.map((item,i)=>({...matched[i]||byWord.get(item.word)?.shift(),...item}));
  }
  return {retainExamples,scope,range,sample,variant,signature,merge,blank,valid};
})();
if(typeof module!=="undefined")module.exports=FitCore;
