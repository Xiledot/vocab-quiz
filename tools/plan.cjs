const fs = require("node:fs");
const { spokenForm, pronunciationId } = require("../pronunciation.js");
const source = fs.readFileSync("index.html", "utf8");
const index = fs.existsSync("audio/index.json") ? JSON.parse(fs.readFileSync("audio/index.json")) : {};
async function words() {
  if (process.argv[2]) return JSON.parse(fs.readFileSync(process.argv[2]));
  const url = source.match(/SUPABASE_URL: "([^"]+)"/)[1];
  const key = source.match(/SUPABASE_KEY: "([^"]+)"/)[1];
  const result = [];
  for (let offset=0; ; offset+=100) {
    const response = await fetch(url+"/rest/v1/wordsets?select=words&order=id&limit=100&offset="+offset, {
      headers: { apikey: key, Authorization: "Bearer "+key }, signal: AbortSignal.timeout(90000)
    });
    if (!response.ok) throw Error("Wordsets HTTP "+response.status);
    const rows = await response.json();
    for (const row of rows) for (const item of row.words || []) if(item?.word) result.push(item.word);
    if (rows.length < 100) break;
  }
  return result;
}
async function main() {
  const raw = await words();
  if (!raw.length) throw Error("Empty source");
  const terms = new Set(raw.map(spokenForm).filter(Boolean));
  const workbook=require("../stepfit/book.json");
  for(const row of Object.values(workbook).flat())terms.add(spokenForm(row.word));
  const count = terms.size;
  const demo = source.slice(source.indexOf("let DEMO_DB"), source.indexOf("function lget"));
  for (const [,word] of demo.matchAll(/word: "([a-z]+)"/g)) terms.add(word);
  const force = (process.env.REBUILD_ID || "").trim();
  const entries = [];
  let found = false;
  for (const term of [...terms].sort()) {
    const key = await pronunciationId(term);
    if (key === force) found = true;
    if (!index[key] || key === force || !fs.existsSync('audio/'+key.slice(0,2)+'/'+key+'.mp3')) entries.push([key,term]);
  }
  if (force && !found) throw Error("Unknown pronunciation ID");
  const workers = Math.min(18,Math.ceil(entries.length/100));
  console.log({rows:raw.length,unique:count,withDemo:terms.size,missing:entries.length,workers});
  fs.mkdirSync("plan",{recursive:true});
  for(let i=0;i<workers;i++) fs.writeFileSync("plan/"+i+".json",JSON.stringify(entries.filter((_,j)=>j%workers===i)));
  if(process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT,
    "count="+entries.length+"\nshards="+JSON.stringify(Array.from({length:workers},(_,i)=>i))+"\n");
}
main();
