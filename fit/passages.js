// Data only. No executable markup, expressions or answer indices in imported materials.
const SchoolDocs=(()=>{
  const categories=["교과서","부교재","모의고사","외부지문","기타"];
  const sections=["sentences","content","grammar","writing","sets"];
  const norm=s=>s.toLowerCase().replaceAll("'","’").replaceAll("‑","-");
  const text=s=>typeof s==="string"&&!!s.trim();
  const obj=x=>x&&typeof x==="object"&&!Array.isArray(x);
  const identity=d=>JSON.stringify([d.category,d.book,d.unit||"",d.label].map(v=>String(v).trim()));
  function parse(src){
    const data=JSON.parse(src.trim().replace(/^\x60{3}(?:json)?\s*/i,"").replace(/\s*\x60{3}$/,""),(k,v)=>{
      if(["__proto__","constructor","prototype"].includes(k))throw Error("사용할 수 없는 키 "+k);
      return v;
    });
    if(Array.isArray(data)&&!data.length)throw Error("비어 있는 파일");
    return Array.isArray(data)?data:[data];
  }
  function merge(base,patch){
    if(patch?.format!=="FIT-patch-1")return patch;
    if(!base||patch.title!==base.title)throw Error("수정할 지문 제목을 확인해 주세요.");
    const keys=Object.keys(patch).filter(key=>!["format","title"].includes(key));
    if(!keys.length)throw Error("수정할 항목이 없어요.");
    for(const k of keys){
      if(!["words","original","variant"].includes(k)||!obj(patch[k])||!Object.keys(patch[k]).length)
        throw Error("수정 항목 확인  "+k);
      if(k!=="words")for(const name of Object.keys(patch[k])){
        if(!["easy","core","flow",...sections].includes(name))throw Error("수정 항목 확인  "+k+"."+name);
      }
    }
    const next=structuredClone(base);
    for(const k of ["words","original","variant"])if(obj(patch[k]))next[k]={...next[k],...patch[k]};
    return next;
  }
  function validate(d){
    const errors=[],warnings=[],bad=(p,msg)=>errors.push(p+"  "+msg);
    const need=(s,p)=>{if(!text(s))bad(p,"텍스트 누락");};
    const list=(a,p,n=1)=>{
      if(!Array.isArray(a)||a.length<n){bad(p,n+"개 이상 필요");return [];}
      return a;
    };
    if(!obj(d)||d.format!=="FIT-1")return {errors:["format  FIT-1 필요"],warnings};
    if(!categories.includes(d.category))bad("category","대분류 확인");
    for(const key of ["title","label","book"])need(d[key],key);
    if(d.unit!=null&&typeof d.unit!=="string")bad("unit","문자열 필요");
    if(!obj(d.words)||!Object.keys(d.words).length)bad("words","단어 사전 누락");
    const dict=new Set();
    for(const [word,value] of Object.entries(d.words||{})){
      if(!/^[a-z]+(?:['’-][a-z]+)*$/i.test(word)||!text(value))bad("words."+word,"영문 표제어와 뜻 확인");
      if(dict.has(norm(word)))bad("words."+word,"표제어 중복");
      dict.add(norm(word));
    }
    const options=(f,p)=>{
      if(!obj(f))return bad(p,"보기 형식 확인");
      const a=list(f.options,p+".options",2);
      if(a.some(v=>!text(v))||new Set(a.map(v=>String(v).trim())).size!==a.length)bad(p,"빈 보기 또는 중복 보기");
      if(!text(f.answer)||!a.includes(f.answer))bad(p,"정답이 보기에 없음");
      if(f.label!=null&&typeof f.label!=="string")bad(p,"질문 문구 확인");
    };
    const tokens=(a,p)=>{
      for(const [j,t] of list(a,p).entries()){
        if(text(t))continue;
        if(!obj(t)||!text(t.base)||"fixed" in t)bad(p+"[" +j+"]","문자열 또는 형태 선택 블록 필요");
        else options(t,p+"["+j+"]");
      }
    };
    function question(q,p,kind){
      if(!obj(q))return bad(p,"문항 형식 확인");
      need(q.title,p+".title");need(q.guide,p+".guide");
      if(q.stem!=null&&typeof q.stem!=="string")bad(p,"문제 본문 형식 확인");
      if(q.tokens&&q.fields)bad(p,"tokens와 fields 중 하나만 사용");
      if(kind==="writing"||q.tokens){
        tokens(q.tokens,p+".tokens");need(q.stem,p+".stem");
        if(kind==="content"&&Array.isArray(q.tokens)){
          if(new Set(q.tokens).size!==q.tokens.length)bad(p,"순서 배열 정답 중복");
          if(q.tokens.some(v=>!text(v)||!String(q.stem).includes("("+v+")")))bad(p,"순서 기호와 본문 대조 필요");
        }
        if(kind!=="writing"&&kind!=="content")bad(p,"선택형 문항 필요");
      }else{
        const a=list(q.fields,p+".fields");
        a.forEach((f,j)=>options(f,p+".fields["+j+"]"));
        if(!text(q.stem)&&a.some(f=>!text(f?.label)))bad(p,"질문 또는 본문 누락");
        if(kind==="grammar"&&(String(q.stem).match(/_{2,}/g)||[]).length!==a.length)bad(p,"빈칸 수와 질문 수 불일치");
        if(kind==="exam"&&(a.length!==1||![4,5].includes(a[0]?.options?.length)))bad(p,"4~5지선다 1개 필요");
      }
      if(q.pairs!==undefined)for(const pair of list(q.pairs,p+".pairs")){
        if(!Array.isArray(pair)||pair.length!==2||!pair.every(text))bad(p,"영문과 해석을 쌍으로 입력");
      }
    }
    for(const k of ["original","variant"]){
      if(k==="variant"&&d[k]===undefined)continue;
      const t=d[k];
      if(!obj(t)){bad(k,"학습 자료 누락");continue;}
      need(t.easy,k+".easy");need(t.core,k+".core");
      list(t.flow,k+".flow").forEach((v,i)=>need(v,k+".flow["+i+"]"));
      const missing=new Set();
      const lines=list(t.sentences,k+".sentences");
      lines.forEach((s,i)=>{
        const p=k+".sentences["+i+"]";
        if(!obj(s))return bad(p,"문장 형식 확인");
        for(const key of ["en","ko","guide"])need(s[key],p+"."+key);
        for(const key of ["literal","natural"])tokens(s[key],p+"."+key);
        if(text(s.en))for(const w of s.en.match(/[a-z]+(?:['’‑-][a-z]+)*/gi)||[])if(!dict.has(norm(w)))missing.add(norm(w));
      });
      if(missing.size)warnings.push(k+"  사전에 없는 단어 "+missing.size+"개  "+[...missing].join(", "));
      for(const field of ["content","grammar","writing"]){
        const qs=list(t[field],k+"."+field,field==="content"?8:1);
        qs.forEach((q,i)=>question(q,k+"."+field+"["+i+"]",field));
        if(field==="grammar"){
          if(qs.length!==lines.length)bad(k+".grammar","원문 문장 수와 불일치");
          qs.forEach((q,i)=>{
            if(!text(q?.stem)||!Array.isArray(q.fields))return;
            const normalize=s=>s.replace(/\s+/g," ").trim();
            let j=0;
            const sentence=q.stem.replace(/[①-⑳] */g,"").replace(/_{2,}/g,()=>q.fields[j++]?.answer||"");
            const target=q.pairs?.[0]?.[0]||lines[i]?.en;
            if(text(target)&&normalize(sentence)!==normalize(target))warnings.push(k+".grammar["+i+"]  정답을 넣은 문장과 해석 대상 영문이 달라요.");
          });
        }
      }
      const sets=list(t.sets,k+".sets",2);
      if(sets.length!==2)bad(k+".sets","정확히 2세트 필요");
      sets.forEach((set,i)=>list(set,k+".sets["+i+"]").forEach((q,j)=>question(q,k+".sets["+i+"]["+j+"]","exam")));
    }
    if(d.variant&&Array.isArray(d.original?.sentences)&&Array.isArray(d.variant.sentences)
      &&d.original.sentences.map(s=>s?.en).join(" ")===d.variant.sentences.map(s=>s?.en).join(" "))bad("variant","원문과 동일한 지문");
    return {errors,warnings};
  }
  function bank(t){
    const out={},counts={};
    function add(step,q,pairs){
      const id=step+"-"+(counts[step]=(counts[step]||0)+1);
      const tokens=q.tokens?.map(v=>typeof v==="string"?{fixed:v}:v);
      const fields=q.fields?.map(f=>({...f,shuffle:f.shuffle!==false}));
      const key=tokens?tokens.map(v=>v.fixed||v.answer):fields.map(f=>f.answer);
      out[id]={id,step,stem:q.stem||"",title:q.title,guide:q.guide,tokens,fields,key,pairs:q.pairs||pairs};
    }
    const pairs=t.sentences.map(s=>[s.en,s.ko]);
    t.sentences.forEach((s,i)=>{
      for(const type of ["literal","natural"])add(1,{title:"문장 "+(i+1)+(type==="literal"?" 직역":" 의역"),stem:s.en,tokens:s[type],guide:s.guide},[pairs[i]]);
    });
    t.content.forEach(q=>add(2,q,pairs));
    t.grammar.forEach((q,i)=>add(3,q,[pairs[i]]));
    t.writing.forEach(q=>add(4,q,[]));
    t.sets.forEach((set,i)=>set.forEach(q=>add(i+5,q,pairs)));
    return out;
  }
  return {categories,identity,sections,parse,merge,validate,bank,norm};
})();
if(typeof module!=="undefined")module.exports=SchoolDocs;
