// Normalize the supplied exercises once. Only prompts are rendered during a round.
const digits = [..."①②③④⑤"];
const tokenText = t => t.fixed || t.answer;
const field = (label, options, answer, shuffle=false) => ({label,options,answer,shuffle});
const line = text => '<p class="reading">'+text+'</p>';
const chunks = (s,n) => {
  const words=s.split(" "), result=[];
  for(let i=0;i<words.length;i+=n)result.push({fixed:words.slice(i,i+n).join(" ")});
  return result;
};
function schoolBank(track){
  const variant=track==="variant", extra=READING[track];
  const passage=getPreStepData(track).sentences;
  const bank={};
  const add=(step,q)=>{
    const id=step+"-"+(Object.values(bank).filter(x=>x.step===step).length+1);
    const key=q.tokens?q.tokens.map(tokenText):q.fields.map(f=>f.answer);
    bank[id]={...q,id,step,key};
  };
  const arrange=(step,title,stem,tokens,guide,ko)=>add(step,{title,stem:line(stem),tokens,guide,pairs:[[step===1?stem:tokens.map(tokenText).join(" "),ko]]});
  getPassageData(track).forEach((s,i)=>{
    for(const stage of ["literal","natural"])arrange(1,"문장 "+(i+1)+(stage==="literal"?" 직역":" 의역"),s.text,s[stage],s.guide,passage[i].ko);
  });
  extra.lead.forEach(([en,ko],i)=>{
    const title="문장 "+(6+i);
    arrange(1,title+" 직역",en,extra.literal[i].split("|").map(fixed=>({fixed})),extra.guide[i],ko);
    arrange(1,title+" 의역",en,chunks(ko,2),extra.guide[i],ko);
  });
  const base=passage.slice(0,5).map(s=>s.en), originals=[...passage.map(s=>[s.en,s.ko]),...extra.lead];
  const context=k=>variant?READING[k]:extra;
  const sentences=s=>s.trim().match(/[^.!?]+[.!?]+|[^.!?]+$/g).map(part=>part.trim());
  function parallel(k,text){
    const c=context(k);
    const body=sentences(text);
    if(!variant)return [...body.map((s,i)=>[s,passage[i]?.ko]),...extra.lead];
    if(body.length!==c.ko.length)throw Error("문장 대조 오류 "+k+" "+body.length);
    return [...c.lead,...body.map((en,i)=>[en,c.ko[i]])];
  }
  function extend(k,text){
    const example=context(k).lead.map(p=>p[0]).join(" ");
    return variant?example+" "+text:text+" "+example;
  }
  const m=getStep2Data(track).missions;
  const mission=(i,stem,fields,pairs,guide=m[i-1].explanation)=>add(2,{title:i+". "+m[i-1].title,stem,fields,pairs,guide});
  for(let i=0;i<2;i++){
    const task=m[i], text=(task.fullPassage||base).join(" ");
    const fields=i===0?task.steps.map(s=>field(s.before+" ____ "+s.after,s.options,s.answer,true))
      :task.questions.map(q=>field(q.text,["O","X"],q.answer));
    mission(i+1,variant?line(extend("c"+(i+1),text)):"",fields,parallel("c"+(i+1),text),
      i?task.questions.map((q,j)=>(j+1)+". "+q.reason.replace(/^\d번째 문장[: ]*/,"")).join("<br>"):task.explanation);
  }
  const order=m[2];
  const orderText=order.given+" "+order.answerOrder.map(a=>order.blocks.find(b=>b.label===a).text).join(" ");
  const lead=k=>context(k).lead.map(p=>p[0]).join(" ");
  const blockText=blocks=>blocks.map(b=>line("<b>("+b.label+")</b> "+b.text)).join("");
  add(2,{title:"3. 순서 배열",stem:line((variant?lead("c3")+" ":"")+order.given)+blockText(order.blocks),
    tokens:order.answerOrder.map(fixed=>({fixed})),pairs:variant?parallel("c3",orderText):originals.slice(0,base.length),guide:order.explanation});
  const ins=m[3], full=ins.segments.slice();
  full.splice(ins.answer,0,ins.given);
  mission(4,line(ins.given)+line(extend("c4",ins.segments.map((s,i)=>s+" <b>"+digits[i]+"</b>").join(" "))),
    [field("삽입 위치",ins.slotLabels,digits[ins.answer-1])],parallel("c4",full.join(" ")));
  const odd=m[4], oddText=odd.opening+" "+odd.sentences.map(s=>s.text).join(" ");
  mission(5,line(extend("c5",odd.opening+" "+odd.sentences.map((s,i)=>"<b>"+digits[i]+"</b> "+s.text).join(" "))),
    [field("무관한 문장",digits,digits[odd.answer-1])],variant?parallel("c5",oddText):originals);
  const gap=m[5];
  for(const [k,type] of [["c6","word"],["c7","phrase"]]){
    const a=gap[type+"PromptBefore"],b=gap[type+"PromptAfter"],opts=gap[type+"Options"],ans=opts[gap[type+"Answer"]];
    add(2,{title:type==="word"?"6. 단어 빈칸":"6. 구 빈칸",stem:line(extend(k,a+" ______ "+b)),
      fields:[field("",opts,ans,true)],pairs:parallel(k,a+ans+b),guide:gap.explanation});
  }
  const vocab=m[6], pair=vocab.pairPassage;
  const pairText=(a,b,c)=>pair.s1Before+a+pair.s1After+b+pair.s2After+c+pair.s3After;
  const pairFields=Object.entries(vocab.pairs).map(([l,p])=>field(l,p.options,p.answer,true));
  add(2,{title:"7. 어휘 선택",stem:line(extend("c8",pairText("(A)","(B)","(C)"))),fields:pairFields,
    pairs:parallel("c8",pairText(...pairFields.map(f=>f.answer))),guide:vocab.explanation});
  const oddWords=show=>vocab.oddPassageParts.map(p=>p.text??(show?"<b>"+p.label+" "+p.word+"</b>":p.num===vocab.oddAnswer?vocab.oddCorrection:p.word)).join("");
  mission(7,line(extend("c9",oddWords(true))),[field("문맥에 맞지 않는 낱말",digits,digits[vocab.oddAnswer-1])],parallel("c9",oddWords(false)));
  const topic=m[7], text=(topic.fullPassage||base).join(" ");
  mission(8,line(extend("c10",text)),[field(topic.topicQuestion,topic.topicOptions,topic.topicOptions[topic.topicAnswer],true),
    field(topic.summaryBeforeA+" (A) ____ "+topic.summaryBetween+" (B) ____ "+topic.summaryAfterB+"<br>(A)",topic.summaryAOptions,topic.summaryAAnswer,true),
    field("(B)",topic.summaryBOptions,topic.summaryBAnswer,true)],parallel("c10",text));

  const grammar=getStep3Data(track);
  const grammarKo=variant?["학습자가 수업 때 필기한 노트를 복습하면 내용이 곧 명확하게 느껴진다.","핵심 구절이 쉬워 보이므로 학생은 익숙함과 진정한 숙달을 혼동한다.","표시한 줄을 수동적으로 훑는 대신 인출 연습은 머릿속에 저장된 지식을 꺼내게 한다.","처음에는 이 정신적 작업이 어렵게 느껴져도 시험 중 쓰는 경로를 강화한다.","결국 노트를 확인하지 않고 퀴즈를 푸는 것이 단순한 재독보다 훨씬 더 효과적이다."]:passage.map(s=>s.ko);
  grammar.sentences.forEach((s,i)=>{
    const fields=[],guides=[];
    const render=answers=>s.parts.map(p=>{
      if(p.text!=null)return p.text;
      const point=grammar.points.find(pt=>pt.id===p.pointId);
      if(answers)return point.answer;
      fields.push(field(digits[fields.length],point.options,point.answer,true));
      guides.push(digits[guides.length]+" "+point.explanation);
      return "<b>"+digits[fields.length-1]+" ____</b>";
    }).join("");
    add(3,{title:"문장 "+(i+1),stem:line(render(false)),fields,guide:guides.join("<br>"),pairs:[[render(true),grammarKo[i]]]});
  });
  extra.lead.forEach(([en,ko],i)=>{
    const opts=extra.grammar[i];
    if(!en.includes(opts[0]))throw Error("추가 어법 문항 "+i);
    add(3,{title:"문장 "+(i+6),stem:line(en.replace(opts[0]," ____ ")),
      fields:[field("",opts,opts[0],true)],guide:extra.guide[i],pairs:[[en,ko]]});
  });
  const writing=getStep4Data(track).missions;
  for(const m of writing.slice(0,-1))arrange(4,m.title,m.korean,m.tokens,m.explanation,m.korean);
  extra.lead.forEach(([en,ko],i)=>arrange(4,"문장 "+(6+i)+" 어순 배열",ko,chunks(en,3),extra.guide[i],ko));
  const final=writing.at(-1);
  arrange(4,final.title,final.korean,final.tokens,final.explanation,final.korean);

  for(const [set,group] of Object.entries(getStep5Data(track).sets)){
    for(const q of group.questions){
      const k=set+q.num, solution=q.choices[q.answer];
      const choice=v=>typeof v==="string"?v:"(A) "+v.a+"   (B) "+v.b;
      const render=review=>(q.passageParts||[]).map(p=>{
        if(p.slot)return review?(p.isAnswerSlot?" "+q.givenBox.text+" ":""):" <b>"+p.slot+"</b> ";
        if(p.underline)return review?p.correction||p.underline:"<b>"+p.label+"</b> <u>"+p.underline+"</u>";
        if(p.blank)return review?(typeof solution==="string"?solution:solution[p.blank==="(A)"?"a":"b"]):"<b>"+(p.blank.startsWith("(")?p.blank+" ":"")+"______</b>";
        return (!review&&p.sentNum?"<b>"+p.sentNum+"</b> ":"")+(p.text||"")+(p.errWord?(review?p.correction:p.errWord)+p.afterErr:"");
      }).join("").replace(/\s+/g," ").trim();
      let body=render(true),stem="";
      if(q.givenBox)stem=line(q.givenBox.text);
      if(q.orderBlocks){
        const labels=solution.match(/[ABC]/g);
        body=q.givenBox.text+" "+labels.map(l=>q.orderBlocks.find(b=>b.label===l).text).join(" ");
        stem=(variant?line(lead(k)):"")+stem+blockText(q.orderBlocks)+(variant?"":line(lead(k)));
      }else stem+=line(extend(k,render(false)));
      const box=q.summaryBox;
      if(box)stem+=line(box.beforeA+"(A) ____"+box.between+"(B) ____"+box.afterB);
      const pairs=variant?parallel(k,body):originals;
      add(Number(set)+4,{title:q.num+". "+q.prompt,stem,fields:[field("",q.choices.map(choice),choice(solution))],pairs,guide:q.explanation});
    }
  }
  return bank;
}
