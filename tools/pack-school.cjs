// Package a self-contained preview kept outside this public repository.
// Supply the full test student code on stdin, HTML file path as the argument.
// This is a preview gate for static Pages, not a substitute for server-side auth.
const fs=require("node:fs");
const path=require("node:path");
const {randomBytes,pbkdf2Sync,createCipheriv,createDecipheriv}=require("node:crypto");

function pack(html,code){
  if(!/^\d{4}$/.test(code))throw Error("테스트 학생 코드 4자리가 필요합니다.");
  const salt=randomBytes(16),iv=randomBytes(12);
  const key=pbkdf2Sync(code,salt,600000,32,"sha256");
  const cipher=createCipheriv("aes-256-gcm",key,iv);
  return Buffer.concat([salt,iv,cipher.update(html),cipher.final(),cipher.getAuthTag()]);
}
// --rebuild reuses the encrypted bilingual data with the original studio shell.
// This keeps the material editable without checking the new answer key into Git.
const output=path.join(__dirname,"../workbook/preview.bin");
function rebuild(code){
  const bytes=fs.readFileSync(output);
  const key=pbkdf2Sync(code,bytes.subarray(0,16),600000,32,"sha256");
  const cipher=createDecipheriv("aes-256-gcm",key,bytes.subarray(16,28));
  cipher.setAuthTag(bytes.subarray(-16));
  const html=Buffer.concat([cipher.update(bytes.subarray(28,-16)),cipher.final()]).toString("utf8");
  const shell=require("node:child_process").execFileSync("git",["show","0a14e504:workbook/index.html"],
    {cwd:__dirname,encoding:"utf8"});
  const data=/const ARTICLES =[^]*?(?=const appState =)/;
  const match=html.match(data);
  if(!match||!data.test(shell))throw Error("워크북 데이터를 확인하세요.");
  return shell.replace(data,()=>match[0]);
}
// Remap the workbook utilities, including classes rendered after each answer.
// Keep the existing success, error, and pen colors.
const navy={50:"#f1f4f9",100:"#e4eaf3",200:"#c5d0e1",300:"#97aaca",400:"#59749b",500:"#25395c",600:"#192848",700:"#152341",800:"#111e36",900:"#101b30"};
const warm={50:"#faf8f4",100:"#f5f0e8",200:"#e3ded5",300:"#d2c9bb",400:"#827866",500:"#6f6658",600:"#615744",700:"#3e485c",800:"#263651",900:"#1a2744"};
const colors={slate:warm,indigo:navy,violet:navy};

function layout(html){
  const asset=file=>fs.readFileSync(path.join(__dirname,file),"utf8");
  const cards=[
    ["📘","원문","M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5Q16 3 12 6v14"],
    ["✨","변형","M5 3h11v6M5 3v18h14v-7M9 15l1-4 8-8 3 3-8 8-4 1z"]
  ];
  for(const [emoji,label,d] of cards){
    const icon=`<i><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg></i>`;
    html=html.replace(new RegExp(`<span>${emoji}</span>\\s*<span>${label} 학습 시작하기</span>`),
      `${icon}<b>${label} 학습</b><span aria-hidden="true">›</span>`);
  }
  return html
    .replace("</head>",()=>`<style data-fit-theme>${asset("school-theme.css")}</style></head>`)
    .replace("</body>",()=>`<script>${asset("school-layout.js")}</script></body>`);
}
// Build dependency: tailwindcss@3.4.17 and postcss@8. Compile both track
// palettes so that the sandbox need not run a remote CSS generator.
async function main(){
  const code=fs.readFileSync(0,"utf8").trim();
  let html=process.argv[2]==="--rebuild"?rebuild(code):fs.readFileSync(process.argv[2],"utf8");
  if(!/<body\b/i.test(html))throw Error("원본 워크북 HTML 파일을 지정하세요.");
  html=require("./school-build.cjs")(html);
  const cdn='<script src="https://cdn.tailwindcss.com"></script>';
  if(html.includes(cdn)){
    const content=["indigo","violet"].map(color=>({
      raw:html.replaceAll("${accent}",color),extension:"html"
    }));
    const {css}=await require("postcss")([require("tailwindcss")({content,theme:{extend:{colors}}})])
      .process("@tailwind base; @tailwind components; @tailwind utilities;",{from:undefined});
    html=html.replace(cdn,()=>"<style data-fit-workbook>"+css+"</style>");
  }
  fs.writeFileSync(output,pack(layout(html),code));
}
if(require.main===module)main().catch(err=>{console.error(err.message);process.exitCode=1;});
module.exports=pack;
