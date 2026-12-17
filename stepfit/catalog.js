// IDs are permanent. Add a numeric-lesson wordset here to publish another workbook.
const StepBooks=(()=>{
  const list=[
    {id:"startup",title:"중단끝 스타트업",unit:"강",source:"0c9723a4-f8a7-4567-a72f-a2dba00443f8"},
    {id:"buildup",title:"중단끝 빌드업",unit:"강",source:"a89ee0d4-6089-445a-bd18-9a9cddff1317"},
    {id:"jumpup",title:"중단끝 점프업",unit:"강",source:"6f69650d-cb5e-4b9f-921a-d157024e7e51"},
    {id:"godan",title:"고단끝",unit:"과",file:"./stepfit/book.json"}
  ];
  const find=id=>list.find(b=>b.id===id);
  const prefix=id=>!id||id==="godan"?"-sf1-":"-sf1-book-"+id+"-";
  const local=id=>!id||id==="godan"?"demo:":"book:"+id+":demo:";
  function fromWords(words){
    const book={};
    for(const row of words){
      const n=Number(row.lecture),word=row.word?.trim(),meaning=row.meaning?.trim();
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
  return {list,find,prefix,local,fromWords,content};
})();
if(typeof module!=="undefined")module.exports=StepBooks;
