const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const pack = require("./pack-school.cjs");

const code = "1234";
const html = "<body>워크북</body>";
const bytes = pack(html,code);
const source = fs.readFileSync(require.resolve("../fit/school.js"),"utf8");

function fixture(data = bytes) {
  const panel = {
    querySelector: key => key === "button" ? {} : panel.frame,
    append(frame) { this.frame = frame; },
    showModal() { this.open = true; },
    close() { this.open = false; },
    addEventListener() {}
  };
  const state = {user:{code,isAdmin:false}};
  const location = {hash:"#workbook",pathname:"/",search:""};
  const context = {
    crypto: require("node:crypto").webcrypto, TextEncoder, TextDecoder, AbortSignal,
    STATE:state, CONFIG:{DEMO_MODE:false}, location,
    window:{addEventListener(){}},
    document:{
      getElementById:()=>panel,
      createElement:()=>({setAttribute(k,v){this[k]=v;},remove(){delete panel.frame;}})
    },
    history:{replaceState(){location.hash="";},pushState(){}},
    fetch:async()=>({ok:true,arrayBuffer:async()=>Uint8Array.from(data).buffer}),
    FitNav:{locked(){}}
  };
  const app = vm.runInNewContext(source+"\nFitSchool",context);
  return {app,panel,state,context};
}

test("school preview opens for this verified session and clears on logout",async()=>{
  const {app,state,panel}=fixture();
  assert.equal(await app.prepare(state.user,code,true),true);
  app.open();
  assert.equal(panel.frame.sandbox,"allow-scripts");
  assert.equal(panel.frame.srcdoc,html);
  const owner=state.user;
  state.user={...owner};
  assert.equal(app.allowed(),false);
  state.user=owner;
  app.reset();
  app.open();
  assert.equal(panel.frame,undefined);
  assert.equal(app.allowed(),false);
});

test("school preview requires a live student login and the complete matching code",async()=>{
  for(const [user,verified,demo] of [
    [{code},false,false], [{code},true,true], [{code,isAdmin:true},true,false],
    [{code:"2024"+code},true,false], [{code:"2345"},true,false]
  ]){
    const {app,state,context,panel}=fixture();
    state.user=user;
    context.CONFIG.DEMO_MODE=demo;
    await app.prepare(user,user.code.slice(-4),verified);
    app.open();
    assert.equal(panel.frame,undefined);
    assert.equal(app.allowed(),false);
  }
});

test("modified workbook is rejected",async()=>{
  const bad=Buffer.from(bytes);
  bad[30]^=1;
  const {app,state}=fixture(bad);
  await app.prepare(state.user,code,true);
  assert.equal(app.allowed(),false);
});
