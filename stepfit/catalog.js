// IDs are permanent. Add a numeric-lesson wordset here to publish another workbook.
const StepBooks=(()=>{
  const categories=[
    {id:"regular",title:"정규",desc:"중단끝 / 고단끝"},
    {id:"school",title:"내신",desc:"내신 대비 워크북"},
    {id:"special",title:"특강",desc:"단어특강 (중2 ~ 고1)"},
    {id:"other",title:"기타",desc:"기타 워크북"}
  ];
  const list=[
    {id:"startup",title:"중단끝 스타트업",category:"regular",unit:"강",source:"0c9723a4-f8a7-4567-a72f-a2dba00443f8"},
    {id:"buildup",title:"중단끝 빌드업",category:"regular",unit:"강",source:"a89ee0d4-6089-445a-bd18-9a9cddff1317"},
    {id:"jumpup",title:"중단끝 점프업",category:"regular",unit:"강",source:"6f69650d-cb5e-4b9f-921a-d157024e7e51"},
    {id:"godan",title:"고단끝",category:"regular",unit:"과",file:"./stepfit/book.json"},
    {id:"special-m2",title:"단어특강(중2)",category:"special",unit:"강",source:"016bf74f-5aab-4253-bc88-6b4b35cc2657"},
    {id:"special-m3",title:"단어특강(중3)",category:"special",unit:"강",source:"25fc1a39-edb6-4b0f-9809-cd368aba5942"},
    {id:"special-h1",title:"단어특강(고1)",category:"special",unit:"강",source:"13fe37a5-7278-44f0-9f6e-cea7790456ea"}
  ];
  const find=id=>list.find(b=>b.id===id);
  const byCategory=cat=>list.filter(b=>b.category===cat);
  const prefix=id=>!id||id==="godan"?"-sf1-":"-sf1-book-"+id+"-";
  const local=id=>!id||id==="godan"?"demo:":"book:"+id+":demo:";
  function fromWords(words){
    const book={};
    for(const row of words){
      const rawLec=String(row.lecture??"").trim().replace(/[강과]$/,"").trim();
      const n=Number(rawLec),word=row.word?.trim(),meaning=row.meaning?.trim();
      if(!Number.isSafeInteger(n)||n<1||!word||!meaning)throw Error("단어장의 강 번호와 단어, 뜻을 확인해 주세요.");
      (book[n]??=[]).push({word,meaning});
    }
    return book;
  }
  let original;
  async function content(course){
    if(course.file){
      if(!original){
        const res=await fetch(course.file);
        if(!res.ok)throw Error("워크북을 불러올 수 없어요.");
        original=await res.json();
      }
      return original;
    }
    const ws=STATE.wordsets.find(w=>w.id===course.source);
    return fromWords(ws?.words||[]);
  }
  return {categories,list,byCategory,find,prefix,local,fromWords,content};
})();
if(typeof module!=="undefined")module.exports=StepBooks;
