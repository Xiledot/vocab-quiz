const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const crypto=require("node:crypto");
const read=name=>fs.readFileSync(path.join(__dirname,"..",name));

test("listening requires the verified full preview identity and ends with the login",async()=>{
  const source=read("fit/listening.js").toString();
  const panel={close(){},querySelector(){},addEventListener(){}};
  const student={code:"1234"},STATE={user:student},CONFIG={DEMO_MODE:false};
  const hash=source.match(/!=="([a-f0-9]{20})"/)[1];
  const app=vm.runInNewContext(source+"\nFitListening",{
    STATE,CONFIG,TextEncoder,TextDecoder,document:{getElementById:()=>panel},
    window:{addEventListener(){}},location:{hash:""},
    pronunciationId:async text=>text.endsWith("/1234")?hash:"different"
  });
  for(const [user,verified,demo] of [[student,false,false],[student,true,true],
    [{code:"1234",isAdmin:true},true,false],[{code:"991234"},true,false],[{code:"2222"},true,false]]){
    STATE.user=user;CONFIG.DEMO_MODE=demo;
    await app.prepare(user,user.code.slice(-4),verified);
    assert.equal(app.allowed(),false);
  }
  STATE.user=student;
  await app.prepare(student,student.code,true);
  assert.equal(app.allowed(),true);
  STATE.user={...student};
  assert.equal(app.allowed(),false);
  STATE.user=student;
  app.reset();
  assert.equal(app.allowed(),false);
});
test("public listening files contain only authenticated preview assets",()=>{
  const dir=path.join(__dirname,"../listening");
  for(const name of fs.readdirSync(dir)){
    assert.match(name,/\.bin$/);
    const bytes=read("listening/"+name);
    const cipher=crypto.createDecipheriv("aes-256-gcm",Buffer.alloc(32),bytes.subarray(0,12));
    cipher.setAuthTag(bytes.subarray(-16));
    cipher.update(bytes.subarray(12,-16));
    assert.throws(()=>cipher.final());
  }
});
test("each packaged set keeps all 17 problems, audio segments and review vocabulary",
  {skip:!process.env.FIT_LISTEN_CODE},()=>{
    const key=crypto.pbkdf2Sync(process.env.FIT_LISTEN_CODE,"fit-listening-v1",600000,32,"sha256");
    function decode(file,name){
      const bytes=read("listening/"+file);
      const c=crypto.createDecipheriv("aes-256-gcm",key,bytes.subarray(0,12));
      c.setAAD(Buffer.from(name));c.setAuthTag(bytes.subarray(-16));
      return Buffer.concat([c.update(bytes.subarray(12,-16)),c.final()]);
    }
    const {html,files,assets}=JSON.parse(decode("preview.bin","preview"));
    assert.doesNotMatch(html,/window\.claude|isTeacher=true|체험용/);
    assert.match(html,/id="tabO"[^>]+hidden/);
    assert.ok(!Object.keys(files).some(k=>k.startsWith("oral/")));
    new vm.Script(html.match(/<script>([^]*?)<\/script>/)[1]);
    for(const {id,items} of files["problems/index.json"].sets){
      assert.equal(items.length,17);
      const problems=files["problems/"+id+".json"],audio=files["audio/"+id+".json"];
      for(const name of [audio.file,audio.wfile])assert.ok(decode(assets[name],name).length>1000);
      for(const [index,pid] of items.entries()){
        const p=problems[pid];
        assert.equal(p.no,index+1);
        assert.equal(p.options.length,5);
        assert.equal(audio.items[pid].lines.length,p.lines.length);
        for(const l of p.lines){
          if(l.choices){assert.equal(l.choices.length,3);assert.equal(l.choices[0],l.blank);}
          for(const token of l.en.match(/Ms\.|Mr\.|[A-Za-z]+(?:['’][A-Za-z]+)?/g)||[]){
            const k=token.toLowerCase().replace(/’/g,"'").replace(/\.$/,"");
            if(["a","an","the"].includes(k))continue;
            assert.ok(files["dict.json"][k]&&audio.words[k],k);
          }
        }
      }
    }
  });
