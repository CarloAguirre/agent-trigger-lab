// Host-only visual verifier. No model-supplied commands, selectors or URLs.
import {spawn} from 'node:child_process';
import {mkdir,readFile,writeFile,lstat} from 'node:fs/promises';
import {join,resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {requiresVisualGate,visualReferencePath,visualViewports,prototypeReferencePath,visualSummary} from '@agent/contracts';
// Expose only fixed stages and controlled error categories, never raw app
// logs or arbitrary URLs. stderr is separate from the JSON evidence.
const knownVisualErrors=new Set(['Invalid host input','Invalid visual scenarios','Symlink reference','Invalid visual asset','Visual runtime requires dev:api and dev:web','App process exited','App did not start','Visual page unavailable','Visual font or stylesheet unavailable','Screenshot dimensions mismatch','npm CLI unavailable','Visual state did not stabilize','Visual scenario did not open dialog','Visual rendering is not reproducible']);
const stages=/^(?:input|manifest|runtime|npm-cli|playwright-import|port-3001|port-5174|chromium|artifacts|start-api|start-web|ready-api|ready-web|reference|actual|compare|write-report)$/;
export function visualFailure(stage,error){
 const code=error?.code;
 const reason=knownVisualErrors.has(error?.message)?error.message:code==='EADDRINUSE'?'Port already in use':code==='ENOENT'?'File not found':code==='ERR_MODULE_NOT_FOUND'?'Module not found':code==='EACCES'||code==='EPERM'?'Permission denied':error?.name==='TimeoutError'?'Timeout':'Unexpected browser or runtime error';
 return 'VISUAL_ERROR '+(stages.test(stage)?stage:'input')+' | '+reason;
}
const referenceOrigin='http://acc-reference.invalid',webOrigin='http://127.0.0.1:5174',apiOrigin='http://127.0.0.1:3001';
export function visualScenarios(config){
 if(config===null)return [{id:'initial',keys:[]}];
 if(!config||Object.keys(config).sort().join(',')!=='scenarios,schema'||config.schema!==1||!Array.isArray(config.scenarios)||config.scenarios.length>7)throw Error('Invalid visual scenarios');
 const scenarios=[{id:'initial',keys:[]}],seen=new Set(['initial']);
 for(const s of config.scenarios){
  if(!s||Object.keys(s).sort().join(',')!=='id,keys'||typeof s.id!=='string'||!/^[a-z][a-z0-9-]{0,39}$/.test(s.id)||seen.has(s.id)||!Array.isArray(s.keys)||s.keys.length<1||s.keys.length>24||!s.keys.every(k=>typeof k==='string'&&/^(?:[0-9a-zA-Z.,%+*/=?-]|Enter|Escape|Backspace|Shift\+[A-Z/]|Control\+[a-z])$/.test(k)))throw Error('Invalid visual scenario');
  seen.add(s.id);scenarios.push(s);
 }
 return scenarios;
}
async function regular(root,path){
 let current=root;for(const p of path.split('/')){current=join(current,p);if((await lstat(current)).isSymbolicLink())throw Error('Symlink reference')}
 const st=await lstat(current);if(!st.isFile()||st.size>8*1024*1024)throw Error('Invalid visual asset');return readFile(current);
}
async function portFree(port){const s=createServer();await new Promise((ok,fail)=>{s.once('error',fail);s.listen(port,'127.0.0.1',ok)});await new Promise(ok=>s.close(ok))}
async function ready(url,children){for(let i=0;i<100;i++){if(children.some(c=>c.exitCode!==null||c.signalCode!==null))throw Error('App process exited');try{const r=await fetch(url,{signal:AbortSignal.timeout(1000),redirect:'error'});await r.body?.cancel();if(r.ok)return}catch{}await delay(200)}throw Error('App did not start')}
function stop(child){
 if(!child.pid||child.exitCode!==null)return;
 if(process.platform==='win32'){const k=spawn(join(process.env.SystemRoot||'C:\\Windows','System32','taskkill.exe'),['/PID',String(child.pid),'/T','/F'],{stdio:'ignore',windowsHide:true});k.on('error',()=>child.kill())}
 else child.kill('SIGTERM')
}
const types={html:'text/html',css:'text/css',js:'text/javascript',json:'application/json',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',svg:'image/svg+xml',webp:'image/webp'};
function fontRequest(url,request){return request.method()==='GET'&&url.protocol==='https:'&&((url.hostname==='fonts.googleapis.com'&&url.pathname==='/css2'&&request.resourceType()==='stylesheet')||(url.hostname==='fonts.gstatic.com'&&url.pathname.startsWith('/s/')&&request.resourceType()==='font'))}
// ACC-VIS-005: exact external font resources are shared only within this
// gate invocation. Contexts remain independent; no fallback or stale disk
// cache, no redirects to additional hosts, no forwarded credentials.
export function visualFontCache({wait=delay}={}){
 const resources=new Map();let bytes=0;
 return async route=>{
  const request=route.request(),url=new URL(request.url());
  if(!fontRequest(url,request))throw Error('Visual font or stylesheet unavailable');
  const incoming=request.headers(),headers={};
  for(const k of ['user-agent','accept','accept-language'])if(incoming[k])headers[k]=incoming[k];
  const key=JSON.stringify([url.href,headers]);
  if(!resources.has(key)){
   if(resources.size>=128)throw Error('Visual font or stylesheet unavailable');
   const load=async()=>{
    for(let attempt=0;attempt<3;attempt++){
     let response;
     try{
      response=await route.fetch({headers,timeout:8000,maxRedirects:0,maxRetries:0});
      if(response.status()!==200)throw Error('Font request failed');
      const originalHeaders=response.headers(),type=String(originalHeaders['content-type']??'').split(';')[0].trim().toLowerCase();
      const valid=request.resourceType()==='stylesheet'?type==='text/css':/^(?:font\/[a-z0-9.+-]+|application\/(?:font-[a-z0-9.+-]+|x-font-[a-z0-9.+-]+|octet-stream|vnd.ms-fontobject))$/.test(type);
      if(!valid)throw Error('Invalid font resource type');
      const body=await response.body();
      if(!body.length||body.length>4*1024*1024||bytes+body.length>24*1024*1024)throw Error('Font resource limit');
      bytes+=body.length;
      const retained={'content-type':originalHeaders['content-type']};
      for(const name of ['access-control-allow-origin','cross-origin-resource-policy'])if(originalHeaders[name])retained[name]=originalHeaders[name];
      return {status:200,headers:retained,body};
     }catch{
      if(attempt<2)await wait(250*(attempt+1));
     }finally{if(response)await response.dispose().catch(()=>{})}
    }
    throw Error('Visual font or stylesheet unavailable');
   };
   resources.set(key,load());
  }
  try{await route.fulfill(await resources.get(key))}
  catch{resources.delete(key);await route.abort('failed').catch(()=>{})}
 };
}
// A completed navigation's networkidle is not a post-interaction barrier.
 // Track actual requests and require a quiet period after the last key and
 // last request event, then verify the page against itself, never against the
 // other page. This is a steady-state oracle, not a tolerance or best-of-N.
export function visualActivity(page,now=Date.now){
 const pending=new Set();let last=now(),revision=0;
 const mark=()=>{last=now();revision++};
 page.on('request',req=>{pending.add(req);mark()});
 const finish=req=>{if(pending.delete(req))mark()};
 page.on('requestfinished',finish);page.on('requestfailed',finish);
 return {mark,revision:()=>revision,quiet:ms=>pending.size===0&&now()-last>=ms};
}
export async function stableVisualCapture(page,activity,{now=Date.now,wait=delay}={}){
 const until=now()+15000;
 const screenshot=()=>page.screenshot({animations:'disabled',caret:'hide',scale:'css',timeout:10000});
 const frames=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
 while(now()<until){
  if(!activity.quiet(750)){await wait(50);continue}
  const revision=activity.revision();
  await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
  await frames();
  if(!activity.quiet(750)||activity.revision()!==revision)continue;
  const first=await screenshot();await wait(150);await frames();
  const second=await screenshot();
  if(now()<until&&activity.quiet(750)&&activity.revision()===revision&&first.equals(second))return second;
  // Restart the settling window after instability; never select a capture
  // because it happens to match the reference.
  activity.mark();
 }
 throw Error('Visual state did not stabilize');
}
export async function applyVisualKeys(page,scenario){
 // Playwright's physical Shift+/ mapping is layout-dependent. Send the
 // semantic key expected by the prototype keydown handler.
 for(const key of scenario.keys)await page.keyboard.press(key==='Shift+/'?'?':key);
}
export async function assertVisualScenario(page,scenario){
 // The existing shortcuts scenario specifically requires an open dialog.
 // Do not accept two identical screenshots of the wrong interaction state.
 if(scenario.id==='shortcuts'){
  const dialog=page.locator('dialog[open]');
  if(await dialog.count()!==1||!await dialog.first().isVisible())throw Error('Visual scenario did not open dialog');
 }
}
async function capture(browser,root,files,scenario,viewport,isReference,fonts){
 const context=await browser.newContext({viewport,deviceScaleFactor:1,locale:'es-CL',timezoneId:'America/Santiago',colorScheme:'dark',reducedMotion:'reduce',serviceWorkers:'block'});
 try{
  const page=await context.newPage();page.setDefaultTimeout(5000);let failed=false;const activity=visualActivity(page);
  page.on('requestfailed',req=>{if(['font','stylesheet','document'].includes(req.resourceType()))failed=true});
  page.on('response',r=>{if(r.status()>=400&&['font','stylesheet','document'].includes(r.request().resourceType()))failed=true});
  await page.clock.setFixedTime(new Date('2026-01-15T15:00:00Z'));
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(fontRequest(url,req))return fonts(route);
   if(!isReference&&(url.origin===webOrigin||url.origin===apiOrigin))return route.continue();
   if(isReference&&url.origin===referenceOrigin&&req.method()==='GET'){
    const path=decodeURIComponent(url.pathname).slice(1);
    if(files.includes(path)&&prototypeReferencePath(path)){const body=await regular(root,path);return route.fulfill({body,contentType:types[path.split('.').at(-1).toLowerCase()]||'application/octet-stream'})}
   }
   return route.abort();
  });
  await context.routeWebSocket('**/*',ws=>ws.close());
  const response=await page.goto(isReference?referenceOrigin+'/'+visualReferencePath:webOrigin+'/',{waitUntil:'load',timeout:60000});
  if(!response?.ok())throw Error('Visual page unavailable');
  await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
  await applyVisualKeys(page,scenario);
  // Each manifest scenario describes the settled result, not a transient
  // key flash. The same rules apply to reference and implementation.
  activity.mark();
  const image=await stableVisualCapture(page,activity);
  await assertVisualScenario(page,scenario);
  if(failed||await page.evaluate(()=>[...document.fonts].some(f=>f.status==='error')))throw Error('Visual font or stylesheet unavailable');
  return image;
 }finally{await context.close()}
}
export async function compareImages(page,a,b,width,height){
 return page.evaluate(async ({a,b,width,height})=>{
  const decode=async s=>{const img=new Image();img.src='data:image/png;base64,'+s;await img.decode();if(img.width!==width||img.height!==height)throw Error('Screenshot dimensions mismatch');const c=document.createElement('canvas');c.width=width;c.height=height;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);return ctx.getImageData(0,0,width,height)};
  const x=await decode(a),y=await decode(b),c=document.createElement('canvas');c.width=width;c.height=height;const ctx=c.getContext('2d'),d=ctx.createImageData(width,height);let differentPixels=0;
  for(let i=0;i<x.data.length;i+=4){const mismatch=x.data[i]!==y.data[i]||x.data[i+1]!==y.data[i+1]||x.data[i+2]!==y.data[i+2]||x.data[i+3]!==y.data[i+3];if(mismatch){differentPixels++;d.data.set([255,0,90,255],i)}else d.data.set([Math.round(x.data[i]*.35),Math.round(x.data[i+1]*.35),Math.round(x.data[i+2]*.35),255],i)}
  ctx.putImageData(d,0,0);return {differentPixels,diff:c.toDataURL('image/png').split(',')[1]};
 },{a:a.toString('base64'),b:b.toString('base64'),width,height});
}
async function run(input,setStage=()=>{}){
 setStage('input');
 const {root,files,artifactId,visualRoot,outputRoot,npm}=input;
 if(resolve(root)!==resolve(process.cwd())||!Array.isArray(files)||!requiresVisualGate(files)||!files.every(prototypeReferencePath)||! /^[a-f0-9-]{36}$/.test(artifactId))throw Error('Invalid host input');
 setStage('manifest');
 const manifest='prototipo/visual-checks.json',scenarios=visualScenarios(files.includes(manifest)?JSON.parse((await regular(root,manifest)).toString('utf8')):null);
 setStage('runtime');
 const pkg=JSON.parse(await readFile(join(root,'package.json'),'utf8'));
 if(typeof pkg.scripts?.['dev:api']!=='string'||typeof pkg.scripts?.['dev:web']!=='string')throw Error('Visual runtime requires dev:api and dev:web');
 setStage('npm-cli');
 if(typeof npm!=='string'||!(await lstat(npm).catch(()=>null))?.isFile())throw Error('npm CLI unavailable');
 setStage('playwright-import');
 const {chromium}=await import(pathToFileURL(join(visualRoot,'node_modules','playwright','index.mjs')).href);
 // Fail before starting app if ports or browser unavailable.
 setStage('port-3001');await portFree(3001);setStage('port-5174');await portFree(5174);
 setStage('artifacts');const dir=join(outputRoot,artifactId);await mkdir(outputRoot,{recursive:true});await mkdir(dir);
 const {DATABASE_URL:_db,TEST_DATABASE_URL:_testDb,...publicEnv}=process.env;
 setStage('chromium');const browser=await chromium.launch({headless:true,chromiumSandbox:true,env:publicEnv}),children=[];
 try{
  // Start sequentially: both npm scripts can compile the shared contracts.
  // Starting together can race on the same TypeScript output.
  for(const [script,label,url] of [['dev:api','api',apiOrigin+'/api/health'],['dev:web','web',webOrigin+'/']]){
   setStage('start-'+label);
   const child=spawn(process.execPath,[npm,'--ignore-scripts','run',script],{cwd:root,env:script==='dev:api'?process.env:publicEnv,shell:false,windowsHide:true,detached:false,stdio:'ignore'});
   child.on('error',()=>{});children.push(child);
   setStage('ready-'+label);await ready(url,children);
  }
  const compare=await browser.newPage(),results=[],rechecks=[],fonts=visualFontCache();
  for(const viewport of visualViewports)for(const scenario of scenarios){
   setStage('reference');const a=await capture(browser,root,files,scenario,viewport,true,fonts);
   setStage('actual');const b=await capture(browser,root,files,scenario,viewport,false,fonts);
   setStage('compare');const result=await compareImages(compare,a,b,viewport.width,viewport.height),prefix=scenario.id+'-'+viewport.width+'x'+viewport.height;
   await Promise.all([writeFile(join(dir,prefix+'-reference.png'),a),writeFile(join(dir,prefix+'-actual.png'),b),writeFile(join(dir,prefix+'-diff.png'),Buffer.from(result.diff,'base64'))]);
   results.push({scenario:scenario.id,...viewport,differentPixels:result.differentPixels,totalPixels:viewport.width*viewport.height});
   if(result.differentPixels>0){
    // Fresh sessions for both sides. Preserve first pair and repeat; never
    // subtract baseline noise or choose whichever screenshot matches best.
    setStage('reference');const a2=await capture(browser,root,files,scenario,viewport,true,fonts);
    setStage('actual');const b2=await capture(browser,root,files,scenario,viewport,false,fonts);
    setStage('compare');const aa=await compareImages(compare,a,a2,viewport.width,viewport.height),bb=await compareImages(compare,b,b2,viewport.width,viewport.height),ab=await compareImages(compare,a2,b2,viewport.width,viewport.height);
    rechecks.push({scenario:scenario.id,width:viewport.width,referencePixels:aa.differentPixels,actualPixels:bb.differentPixels,differentPixels:ab.differentPixels});
    await Promise.all([writeFile(join(dir,prefix+'-reference-repeat.png'),a2),writeFile(join(dir,prefix+'-actual-repeat.png'),b2),writeFile(join(dir,prefix+'-diff-repeat.png'),Buffer.from(ab.diff,'base64')),writeFile(join(dir,prefix+'-reference-repro.png'),Buffer.from(aa.diff,'base64')),writeFile(join(dir,prefix+'-actual-repro.png'),Buffer.from(bb.diff,'base64'))]);
   }
  }
  setStage('write-report');const evidence={schema:2,artifactId,results,rechecks};await writeFile(join(dir,'report.json'),JSON.stringify(evidence,null,2));
  if(visualSummary(evidence).unstable.length)throw Error('Visual rendering is not reproducible');
  return evidence;
 }finally{await browser.close().catch(()=>{});for(const child of children)stop(child)}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 let stage='input';
 try{const chunks=[];for await(const c of process.stdin)chunks.push(c);const input=JSON.parse(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/,''));console.log(JSON.stringify(await run(input,value=>{stage=value})))}catch(error){console.error(visualFailure(stage,error));process.exitCode=1}
}
