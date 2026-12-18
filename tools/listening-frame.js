// This script runs in the opaque-origin frame, in the listening app's scope.
// Only the authenticated parent knows the student identity and storage keys.
const store={
  get(key,fallback){return structuredClone(session.progress[key]??fallback);},
  set(key,value){
    session.progress[key]=structuredClone(value);
    if(key.startsWith("prog_"))port.postMessage({type:"progress",key,value});
  }
};
const requests=new Map();
function audioRequest(file){
  return new Promise((resolve,reject)=>{
    requests.set(file,{resolve,reject});
    port.postMessage({type:"audio",file});
  });
}
function audioError(){
  const error=$('#fitError');
  error.hidden=false;
  setTimeout(()=>error.hidden=true,3500);
}
port.onmessage=({data})=>{
  if(data.type==="audio"){
    const req=requests.get(data.file);
    if(!req)return;
    requests.delete(data.file);
    if(data.bytes)req.resolve(new Blob([data.bytes],{type:"audio/mpeg"}));
    else req.reject(Error("audio"));
  }
  if(data.type==="saved")$('#rsync').textContent=data.status;
  if(data.type==="attempts"){
    for(const r of data.list)if(!attempts[r.aid]||attempts[r.aid].saved<r.saved)attempts[r.aid]=r;
    if(!$('#recs').hidden)renderRecs();
  }
};
$('#fitBack').onclick=()=>{au.pause();flushReport();port.postMessage({type:"leave"});};
function flushReport(){
  if(wt&&S.end){clearTimeout(wt);wt=null;writeAttempt();}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushReport();});
$('#tabR').addEventListener('click',()=>port.postMessage({type:"refresh"}));
const jsonFile=async file=>session.files[file];
