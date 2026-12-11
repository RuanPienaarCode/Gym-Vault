const [,, url, expr, w='414', h='896'] = process.argv;
const t = await (await fetch('http://localhost:8991/json/new?about:blank', { method: 'PUT' })).json();
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
let id=0; const p=new Map(); ws.addEventListener('message',m=>{const d=JSON.parse(m.data); if(d.id&&p.has(d.id)){p.get(d.id)(d);p.delete(d.id)}});
const send=(method,params={})=>new Promise(r=>{const i=++id;p.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});
await send('Emulation.setDeviceMetricsOverride',{width:+w,height:+h,deviceScaleFactor:2,mobile:false});
await send('Page.navigate',{url});
for(let i=0;i<60;i++){await new Promise(r=>setTimeout(r,250)); const r=await send('Runtime.evaluate',{expression:'!!window.__done',returnByValue:true}); if(r.result.result.value)break;}
await new Promise(r=>setTimeout(r,500));
const r=await send('Runtime.evaluate',{expression:expr,returnByValue:true,awaitPromise:true});
console.log(JSON.stringify(r.result.result?.value ?? r.result, null, 1));
await fetch('http://localhost:8991/json/close/'+t.id); process.exit(0);
