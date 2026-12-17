// Package a self-contained preview kept outside this public repository.
// Supply the full test student code on stdin, HTML file path as the argument.
// This is a preview gate for static Pages, not a substitute for server-side auth.
const fs=require("node:fs");
const path=require("node:path");
const {randomBytes,pbkdf2Sync,createCipheriv}=require("node:crypto");

function pack(html,code){
  if(!/^\d{4}$/.test(code))throw Error("테스트 학생 코드 4자리가 필요합니다.");
  const salt=randomBytes(16),iv=randomBytes(12);
  const key=pbkdf2Sync(code,salt,600000,32,"sha256");
  const cipher=createCipheriv("aes-256-gcm",key,iv);
  return Buffer.concat([salt,iv,cipher.update(html),cipher.final(),cipher.getAuthTag()]);
}
// Build dependency: tailwindcss@3.4.17 and postcss@8. Compile both track
// palettes so that the sandbox need not run a remote CSS generator.
async function main(){
  let html=fs.readFileSync(process.argv[2],"utf8");
  if(!/<body\b/i.test(html))throw Error("원본 워크북 HTML 파일을 지정하세요.");
  const cdn='<script src="https://cdn.tailwindcss.com"></script>';
  if(html.includes(cdn)){
    const content=["indigo","violet"].map(color=>({
      raw:html.replaceAll("${accent}",color),extension:"html"
    }));
    const {css}=await require("postcss")([require("tailwindcss")({content})])
      .process("@tailwind base; @tailwind components; @tailwind utilities;",{from:undefined});
    html=html.replace(cdn,()=>"<style data-fit-workbook>"+css+"</style>");
  }
  const data=pack(html,fs.readFileSync(0,"utf8").trim());
  fs.writeFileSync(path.join(__dirname,"../workbook/preview.bin"),data);
}
if(require.main===module)main().catch(err=>{console.error(err.message);process.exitCode=1;});
module.exports=pack;
