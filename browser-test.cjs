const assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{let tab=await(await fetch('http://localhost:18941/json/new?about:blank',{method:'PUT'})).json(),ws=new WebSocket(tab.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});let id=0,p=new Map(),errors=[];ws.onmessage=e=>{let x=JSON.parse(e.data);if(x.id&&p.has(x.id)){let [r,j]=p.get(x.id);p.delete(x.id);x.error?j(Error(JSON.stringify(x.error))):r(x.result)}if(x.method==='Runtime.exceptionThrown')errors.push(x.params.exceptionDetails.exception?.description||x.params.exceptionDetails.text)};
let call=(method,params={})=>new Promise((r,j)=>{p.set(++id,[r,j]);ws.send(JSON.stringify({id,method,params}))}),ev=async expression=>{let r=await call('Runtime.evaluate',{expression,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value},sleep=ms=>new Promise(r=>setTimeout(r,ms)),base=process.argv[2]||'http://localhost:19024/';
async function ready(){for(let i=0;i<90;i++){await sleep(200);if(await ev('Boolean(document.querySelector("#population")?.textContent && document.querySelector("#pond")?.width>300)'))return}throw Error('Aquarium initialization timed out')}
async function click(sel){await ev('document.querySelector('+JSON.stringify(sel)+').click()');await sleep(200)}
try{
 await call('Runtime.enable');await call('Page.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await call('Page.navigate',{url:base});await ready();console.log('Opening',await ev('document.querySelector("#population").innerText'),errors);assert(await ev('!document.querySelector("#welcome").hidden'));assert(await ev('document.querySelector("#welcome").innerText.includes("teaching model")'));
 await click('#playback');assert.equal(await ev('document.querySelector("#playback").getAttribute("aria-label")'),'Resume');let population=await ev('document.querySelector("#population").innerText');
 await click('#startExplore');assert(await ev('document.querySelector("#panelTitle").innerText==="Guided observations"'));assert.equal(await ev('document.querySelectorAll("[data-tour]").length'),6);assert(await ev('document.querySelector("#welcome").hidden'));
 for(let [key,title] of [['vorticella','Vorticella'],['stentor','Stentor'],['paramecium','Paramecium'],['volvox','Volvox'],['predator','Encounters'],['habitats','Pond atlas']]){
   await click('[data-tour='+key+']');let got=await ev('document.querySelector("#panelTitle").innerText');console.log('Tour',key,got);assert(got.toLowerCase().includes(title.toLowerCase()),key+': '+got);
   if(key==='predator')assert(await ev('document.querySelector("#startTrial").innerText.includes("Introduce")'));
   else if(key!=='habitats')assert(await ev('Boolean(document.querySelector("#lens"))'));
   await click('#dismiss');await click('#discover');
 }
 assert.equal(await ev('document.querySelector("#population").innerText'),population,'guided observations must not add organisms');
 await click('#returnOpening');assert(await ev('document.querySelector("#panel").hidden'));assert.equal(await ev('document.querySelector("#mag").innerText'),'1.0×');
 // Keyboard activation of focused button is native, not hijacked by global playback.
 await ev('document.querySelector("#guide").focus()');await call('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32});await call('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32});await sleep(700);
 assert.equal(await ev('document.querySelector("#panelTitle").innerText'),'Field guide');assert.equal(await ev('document.querySelector("#playback").getAttribute("aria-label")'),'Resume');await click('#dismiss');
 await click('#settings');assert(await ev('Boolean(document.querySelector("#displayQuality"))'));await click('#dismiss');
 await call('Emulation.setDeviceMetricsOverride',{width:375,height:812,deviceScaleFactor:2,mobile:true});await sleep(500);
 let widths=await ev('[document.documentElement.scrollWidth,innerWidth,document.querySelector("#pond").width]');console.log('Mobile quality',widths);assert.equal(widths[0],375);assert(widths[2]<=508&&widths[2]>=375);
 await click('#settings');await ev('document.querySelector("#displayQuality").value="high";document.querySelector("#displayQuality").dispatchEvent(new Event("change"))');await sleep(300);assert.equal(await ev('document.querySelector("#pond").width'),750);
 await ev('document.querySelector("#displayQuality").value="auto";document.querySelector("#displayQuality").dispatchEvent(new Event("change"))');await click('#dismiss');await click('#discover');assert.equal(await ev('document.documentElement.scrollWidth'),375);await click('#returnOpening');
 await call('Page.navigate',{url:base+'about.html'});await sleep(600);assert(await ev('document.querySelectorAll(".cards article").length===6'));assert.equal(await ev('document.documentElement.scrollWidth'),375);console.log('About mobile',await ev('[document.documentElement.scrollWidth,innerWidth]'));
 // Verify existing query deep link and explicit reduced motion behavior.
 await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await call('Page.navigate',{url:base+'?tour=vorticella'});await ready();assert(await ev('document.querySelector("#panelTitle").innerText==="Vorticella"'));assert.equal(await ev('document.querySelector("#playback").getAttribute("aria-label")'),'Resume');assert.equal(errors.length,0);
 if(process.env.PREVIEW==='1'){
 await call('Emulation.setEmulatedMedia',{features:[]});await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await call('Page.navigate',{url:base+'?paused=1'});await ready();await sleep(1000);let shot=await call('Page.captureScreenshot',{format:'webp',quality:82,fromSurface:true});fs.writeFileSync('preview.webp',Buffer.from(shot.data,'base64'));console.log('Preview generated',fs.statSync('preview.webp').size);
 }
 console.log('PASS: six real tours, no model population mutations, keyboard controls, mobile renderer quality and static About, reduced motion, zero runtime exceptions.');
}finally{ws.close();await fetch('http://localhost:18941/json/close/'+tab.id)}})().catch(e=>{console.error(e);process.exit(1)});
