// Run with the extracted listening-app directory, feeding the preview code on stdin.
// Keep the original, teacher questions and optional themed handoff OUTSIDE public Pages.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const tool=file=>fs.readFileSync(path.join(__dirname,file),"utf8");
function change(src,pattern,replacement){
  const next=src.replace(pattern,()=>replacement);
  if(next===src)throw Error("Unexpected listening source near "+String(pattern).slice(0,55));
  return next;
}
function theme(html){
  if(html.includes("data-fit-listening"))return html;
  return change(html,"</body>",'<style data-fit-listening>'+tool("listening-theme.css")+'</style></body>')
    // Reopening the submitted paper shows locked selections. Marking belongs to STEP 2.
    .replace("const g=S.dlock,gr=S.dlock;", "const g=S.dlock,gr=false;")
    .replace("const done=S.dans[k],gr=S.dlock;", "const done=S.dans[k],gr=withEv&&S.dlock;")
    .replace("gr||withEv?'disabled'", "S.dlock||withEv?'disabled'")
    .replace("아직 기록이 없어.<br>문제를 REVIEW 2까지 풀면 리포트가 생겨.","아직 기록이 없어.")
    .replace(" 실제 학생 기록이 아니라 화면을 보여주려고 만든 데이터야. "," ")
    .replace("const b=e.target.closest('[data-aid]')","if(e.target.closest('#demoOff')){demoOn=false;openAid=null;renderRecs();return}const b=e.target.closest('[data-aid]')")
    .replace("$('#toRep').onclick=()=>{openAid", "$('#toRep').onclick=()=>{demoOn=false;openAid");
}
function student(html){
  let s=theme(html);
  const back='<button id="fitBack" aria-label="FIT 홈"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 5l-7 7 7 7"/></svg></button>';
  s=change(s,"<h1>수능 영어 듣기</h1>",back+"<h1>듣기 학습</h1>");
  s=change(s,"<script>\n{",`<div hidden role="status" id="fitError">음성 로드 실패</div>
<script>
window.addEventListener("message",function start(e){
  if(e.source!==parent||e.data?.type!=="fit-listening"||!e.ports[0])return;
  window.removeEventListener("message",start);
  const session=e.data,port=e.ports[0];`);
  s=change(s,"initDb();\n}\n</script>","});\n</script>");
  s=change(s,/^const store=.*$/m,tool("listening-frame.js"));
  s=change(s,/^async function initDb\(\)[^]*?(?=\/\* home & problem loading \*\/)/m,"");
  s=change(s,/  if\(db&&uid\)[^]*?(?=  if\(!\$\('#recs'\)\.hidden\)renderRecs\(\)\})/,'  port.postMessage({type:"attempt",record:r});\n');
  s=change(s,/async function loadAM\(id\)[^]*?(?=const src=f=>)/,`async function loadAM(id){return AMS[id]??=await jsonFile('audio/'+id+'.json')}
const BLOB={},BL={};
function prefetch(f){
  if(!BL[f])BL[f]=audioRequest(f).then(blob=>BLOB[f]=URL.createObjectURL(blob)).catch(err=>{delete BL[f];throw err});
  return BL[f];
}
`);
  s=change(s,/^  au.pause\(\);curBtn=null;cur=null;P=await getP.*$/m,`  if(document.body.hasAttribute("aria-busy"))return;
  au.pause();curBtn=null;cur=null;flushReport();
  $("main").inert=true;$(".tabs").inert=true;
  document.body.setAttribute('aria-busy','true');
  try{
    const problem=await getP(pid),audio=await loadAM(problem.set||'g1r1');
    await prefetch(audio.file);
    prefetch(audio.wfile).catch(()=>{});
    P=problem;AM=audio;
  }catch{audioError();return}
  finally{$("main").inert=false;$(".tabs").inert=false;document.body.removeAttribute('aria-busy')}`);
  s=change(s,"$('#shPlay').onclick=()=>play(wseg(shKey),null);",`$('#shPlay').onclick=async()=>{
  const k=shKey,seg=wseg(k);if(!seg)return;
  try{
    if(!BLOB[seg.f])await prefetch(seg.f);
    if(shKey===k&&$('#sheet').classList.contains('open'))play(seg,null);
  }catch{audioError()}
};`);
  s=change(s,"$('#restart').onclick=()=>{S=fresh();","$('#restart').onclick=()=>{flushReport();S=fresh();");
  s=change(s,"wt=setTimeout(writeAttempt,1500)","wt=setTimeout(()=>{wt=null;writeAttempt()},1500)");
  s=change(s,"DEMO=await (await fetch('demo.json')).json()","DEMO=await jsonFile('demo.json')");
  s=change(s,"fetch('problems/'+id+'.json').then(r=>r.json())","jsonFile('problems/'+id+'.json')");
  s=change(s,/Promise\.all\(\[fetch\('problems\/index\.json'.*?\]\)/,"Promise.all(['problems/index.json','dict.json','tips.json'].map(jsonFile))");
  s=change(s,"$('#tabO').onclick=()=>{oralCur=null;tab('o')}","$('#tabO').onclick=()=>{if(isTeacher){oralCur=null;tab('o')}}");
  s=change(s,"$('#ptitle').textContent=(st?st.grade+' '+st.round+'회차 · ':'')","$('#ptitle').textContent=(st?st.grade+' '+st.round+'회차 ':'')");
  return s;
}
function encrypt(key,name,plain){
  const iv=crypto.randomBytes(12),c=crypto.createCipheriv("aes-256-gcm",key,iv);
  c.setAAD(Buffer.from(name));
  return Buffer.concat([iv,c.update(plain),c.final(),c.getAuthTag()]);
}
function build(root,code,output){
  if(!/^\d{4}$/.test(code))throw Error("Preview code required");
  const key=crypto.pbkdf2Sync(code,"fit-listening-v1",600000,32,"sha256");
  const read=name=>fs.readFileSync(path.join(root,"app",name));
  const html=student(read("index.html").toString());
  new Function(html.match(/<script>([^]*?)<\/script>/)[1]);
  const files={},assets={};
  for(const file of ["problems/index.json","dict.json","tips.json","demo.json"])files[file]=JSON.parse(read(file));
  fs.mkdirSync(output,{recursive:true});
  for(const {id,items} of files["problems/index.json"].sets){
    for(const file of ["problems/"+id+".json","audio/"+id+".json"])files[file]=JSON.parse(read(file));
    const audio=files["audio/"+id+".json"];
    if(items.length!==17||items.some(pid=>!files["problems/"+id+".json"][pid]||!audio.items[pid]))throw Error("Incomplete set "+id);
    for(const file of [audio.file,audio.wfile]){
      const name=path.basename(file,".mp3")+".bin";
      fs.writeFileSync(path.join(output,name),encrypt(key,file,read(file)));
      assets[file]=name;
    }
  }
  fs.writeFileSync(path.join(output,"preview.bin"),encrypt(key,"preview",JSON.stringify({html,files,assets})));
}
if(require.main===module)build(process.argv[2],fs.readFileSync(0,"utf8").trim(),path.join(__dirname,"../listening"));
module.exports={theme,student,build};
