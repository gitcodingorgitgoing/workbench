const fs=require('fs'),path=require('path'),os=require('os'),http=require('http'),{spawn}=require('child_process');
exports.start=async()=>{
 const srv=http.createServer((q,s)=>{s.setHeader('content-type','text/html; charset=utf-8');s.end(q.url.startsWith('/app')?fs.readFileSync(path.join(__dirname,'../../Workbench.html')):'')});await new Promise(r=>srv.listen(0,'127.0.0.1',r));
 const data=fs.mkdtempSync(path.join(os.tmpdir(),'wb-')),chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless','--disable-gpu','--hide-scrollbars','--remote-debugging-port=0','--user-data-dir='+data,'about:blank']);
 const url=await new Promise(r=>{let b='';chrome.stderr.on('data',d=>{b+=d;const m=b.match(/ws:\/\/\S+/);if(m)r(m[0])})});
 const ws=new WebSocket(url),wait=new Map(),logs=new Map();let id=0;await new Promise(r=>ws.onopen=r);
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(wait.has(m.id)){wait.get(m.id)(m);wait.delete(m.id)}else if(m.method==='Runtime.exceptionThrown')logs.get(m.sessionId)?.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);else if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')logs.get(m.sessionId)?.push('console: '+m.params.args.map(a=>a.description||a.value).join(' '))};
 const send=(method,params={},sessionId)=>new Promise(r=>{wait.set(++id,r);ws.send(JSON.stringify({id,method,params,sessionId}))});
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const open=async({w=1280,h=800,seed='',query='',ctx}={})=>{
  const browserContextId=ctx||(await send('Target.createBrowserContext')).result.browserContextId,{targetId}=await send('Target.createTarget',{url:'about:blank',browserContextId}).then(r=>{if(!r.result)throw new Error(JSON.stringify(r.error));return r.result}),{sessionId:s}=(await send('Target.attachToTarget',{targetId,flatten:true})).result;logs.set(s,[]);
  const p={ctx:browserContextId,logs:logs.get(s),sleep,
   js:async x=>{const r=await send('Runtime.evaluate',{expression:`(async()=>{${/\breturn\b/.test(x)?x:'return '+x}})()`,awaitPromise:true,returnByValue:true},s);if(r.result?.exceptionDetails)throw new Error(r.result.exceptionDetails.exception?.description||'js');return r.result?.result?.value},
   key:async(key,mod=0,text)=>{const map={Enter:['Enter',13,'\r'],Escape:['Escape',27],Backspace:['Backspace',8],ArrowUp:['ArrowUp',38],ArrowDown:['ArrowDown',40],ArrowLeft:['ArrowLeft',37],Tab:['Tab',9]},k=map[key]||[/\d/.test(key)?'Digit'+key:'Key'+key.toUpperCase(),key.toUpperCase().charCodeAt(0),mod&7?undefined:key];const o={key,code:k[0],windowsVirtualKeyCode:k[1],modifiers:mod};await send('Input.dispatchKeyEvent',{type:'keyDown',text:k[2],...o},s);await send('Input.dispatchKeyEvent',{type:'keyUp',...o},s);await sleep(25)},
   type:async t=>{for(const c of t){if(c==='\n')await p.key('Enter');else await send('Input.insertText',{text:c},s)}await sleep(30)},
   mouse:async(x,y)=>{for(const type of['mouseMoved','mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x,y,button:type==='mouseMoved'?'none':'left',clickCount:1},s);await sleep(40)},
   click:async q=>{const r=await p.js(`const e=${q.startsWith('[...')||q.startsWith('document')?q:`document.querySelector(${JSON.stringify(q)})`};if(!e)return null;const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]`);if(!r)throw new Error('nothing to click: '+q);await p.mouse(...r)},
   until:async(x,ms=5000)=>{for(const t=Date.now();Date.now()-t<ms;){if(await p.js(x))return true;await sleep(40)}return false},
   shot:async f=>{const r=await send('Page.captureScreenshot',{format:'png'},s);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,Buffer.from(r.result.data,'base64'))},
   reload:async()=>{await send('Page.reload',{},s);await sleep(500)},close:()=>send('Target.closeTarget',{targetId}),send:(m,q)=>send(m,q,s)};
  await send('Runtime.enable',{},s);await send('Page.enable',{},s);await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false},s);await send('Emulation.setFocusEmulationEnabled',{enabled:true},s);
  if(seed)await send('Page.addScriptToEvaluateOnNewDocument',{source:seed},s);
  await send('Page.navigate',{url:`http://127.0.0.1:${srv.address().port}/app${query}`},s);await p.until(`document.readyState==='complete'&&typeof core!=='undefined'&&!!core`);await sleep(250);return p};
 return{open,sleep,stop:()=>{chrome.kill();srv.close();setTimeout(()=>{try{fs.rmSync(data,{recursive:true,force:true})}catch{}process.exit(process.exitCode||0)},300)}};
};
