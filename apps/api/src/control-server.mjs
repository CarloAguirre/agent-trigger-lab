import {existsSync} from 'node:fs';
import http from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {readFileSync,readdirSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {homedir,tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {taskId,runId,task,publicState} from '../../../src/repair-v62.mjs';
import {WEB_ORIGIN,PORTS} from '@agent/contracts';
import {publicState as publicV61} from '../../../src/repair-v61.mjs';
import {createProjects} from '../dist/modules/projects/repositories/file-project.store.js';
import {importProjectWorkbook} from '../dist/modules/projects/services/project-import.service.js';
import {createPlanner} from '../dist/modules/planning/repositories/file-planner.store.js';
import {createPlanningChannel} from '../dist/modules/planning/services/planning-channel.js';
import {createRunner} from '../dist/modules/orchestration/services/pilot-runner.js';
import {createProjectRunner} from '../dist/modules/orchestration/services/general-runner.js';
import {createIntegrations} from '../dist/modules/integrations/repositories/file-integration.store.js';
import {createDrain} from '../dist/modules/orchestration/infrastructure/runner-drain.js';
const exec=promisify(execFile);
const root=fileURLToPath(new URL('../../../',import.meta.url));
const assets=new Map([['/',['index.html','text/html; charset=utf-8']],['/app.js',['app.js','text/javascript; charset=utf-8']],['/style.css',['style.css','text/css; charset=utf-8']],['/projects.js',['projects.js','text/javascript; charset=utf-8']]]);
const same=(a,b)=>typeof a==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
function readState(path){const b=readFileSync(path);if(b.length>1048576)throw Error('State too large');return JSON.parse(b.toString('utf8'));}
export function createControlHandler({token=randomBytes(32).toString('hex'),port=8790,webOrigin=null,stateRoot=join(homedir(),'.agent-trigger-lab'),integrationOptions={},integrationStore,projectStore,plannerStore,planningChannel,legacyRunner,generalRunner,projectRoutes,compatibilityOnly=false,runner=async(args)=>exec(process.execPath,[join(root,'scripts/repair-v62.mjs'),...args],{cwd:root,timeout:150000,maxBuffer:1024*1024,windowsHide:true,env:{...process.env,GH_PROMPT_DISABLED:'1'}})}={}){
 if(!compatibilityOnly&&existsSync(join(stateRoot,'postgres-activation.json')))throw Error('PostgreSQL already activated; JSON runtime disabled');
 if(!hash(token)||!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid control configuration');
 if(webOrigin!==null&&webOrigin!==WEB_ORIGIN)throw Error('Invalid web origin');
 const origin='http://127.0.0.1:'+port,host='127.0.0.1:'+port,busy=new Set();
 const taskDrain=createDrain();let stopping=false,closing;const allowed=new Set([origin,...(webOrigin?[webOrigin]:[])]);
 const projects=compatibilityOnly?null:projectStore??createProjects(stateRoot), integrations=compatibilityOnly?null:integrationStore??createIntegrations(stateRoot,integrationOptions);const planner=compatibilityOnly?null:plannerStore??createPlanner(stateRoot,{...integrationOptions,generic:true});const channel=compatibilityOnly?null:planningChannel??createPlanningChannel(planner,undefined,{generic:true});const execution=compatibilityOnly?null:legacyRunner??createRunner(stateRoot,{planner,projects,integrations,...integrationOptions,sequence:true});const general=compatibilityOnly?null:generalRunner??createProjectRunner(stateRoot,{planner,projects,integrations,...integrationOptions});let importing=false;const planning=new Set();
 const load=id=>{if(!taskId(id))throw Error('Invalid task ID');const s=readState(join(stateRoot,'v62',id+'.json'));if(s.task?.id!==id)throw Error('State ID mismatch');return s};
 const detail=id=>{const s=load(id);return {...publicState(s),objective:s.task.objective,criteria:s.task.cases,sources:s.sources??{},proposal:s.proposal??null}};
 function list(){
 let files=[];try{files=readdirSync(join(stateRoot,'v62'))}catch(e){if(e.code!=='ENOENT')throw e}
 const result=[];
 for(const name of files.sort().slice(0,500)){const id=name.endsWith('.json')?name.slice(0,-5):'';if(!taskId(id))continue;try{const s=load(id);result.push({...publicState(s),objective:s.task.objective,version:'6.2'})}catch{ /* invalid state not displayed */ }}
 try{const s=publicV61(readState(join(stateRoot,'v61-state.json')));if(s)result.push({task:{id:'legacy-v61',branch:s.branch,base:s.base,paths:[s.file],repository:s.repository},phase:s.phase,failure:s.failure,verification:s.verification,patchSha:s.patchSha,proposalHash:s.proposalHash,audit:[],objective:'Rectificación de descuento (registro histórico v6.1)',version:'6.1'})}catch(e){if(e.code!=='ENOENT')console.error('[CONTROL] legacy state unavailable')}
 return result;
 }
 async function body(req){if(req.headers['content-type']!=='application/json')throw Error('Expected JSON');let n=0,parts=[];for await(const c of req){n+=c.length;if(n>150000)throw Error('Payload too large');parts.push(c)}return JSON.parse(Buffer.concat(parts).toString('utf8'))}
 function send(res,status,value){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value))}
 const handle=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');
 res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
 if(req.headers.host!==host||(req.headers.origin&&!allowed.has(req.headers.origin)))return send(res,403,{error:'Local origin required'});
 if(req.method==='GET'&&['/','/react/app.js','/react/style.css'].includes(req.url)){
 const entry={'/':['compat.html','text/html; charset=utf-8'],'/react/app.js':['dist-compat/app.js','text/javascript; charset=utf-8'],'/react/style.css':['src/style.css','text/css; charset=utf-8']}[req.url];
 try{const bytes=req.url==='/react/style.css'?Buffer.concat([readFileSync(join(root,'apps/web/src/style.css')),Buffer.from('\n'),readFileSync(join(root,'apps/web/src/session.css'))]):readFileSync(join(root,'apps/web',entry[0]));res.writeHead(200,{'Content-Type':entry[1]});return res.end(bytes)}catch{return send(res,503,{error:'React UI no compilada. Ejecuta npm run build:ui'})}
 }
 if(req.method==='GET'&&req.url==='/legacy'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(readFileSync(join(root,'control','index.html')))}
 if(req.method==='GET'&&assets.has(req.url)){
 const [name,type]=assets.get(req.url);res.writeHead(200,{'Content-Type':type});return res.end(readFileSync(join(root,'control',name)));
 }
 if(!req.url.startsWith('/api/'))return send(res,404,{error:'Not found'});
 if(!same(req.headers.authorization,'Bearer '+token))return send(res,401,{error:'Local session required'});
 if(req.method==='POST'&&!allowed.has(req.headers.origin))return send(res,403,{error:'Same-origin action required'});
 if(stopping)return send(res,503,{error:'ACC runtime unavailable'});
 try{
 if(projectRoutes?.(req,res))return;
 if(compatibilityOnly&&req.url.startsWith('/api/projects')){
 const integration=/^\/api\/projects\/[a-f0-9-]{36}\/integrations(?:\/(github|chat|pstack|health|repositories|options))?$/;
 const protectedRoute=/^\/api\/projects\/[a-f0-9-]{36}\/(?:runner(?:\/(start|stop|resume|review-dependencies|resolve-human|repair))?|planner(?:\/(context|proposal|approve))?|planning-channel\/(dispatch|sync|cancel))$/;
 if(integration.test(req.url)||protectedRoute.test(req.url))return send(res,405,{error:integration.test(req.url)?'Operación de integración no admitida':'Operación no admitida'});
 return send(res,404,{error:'Unknown route'});
 }
 const executionMatch=req.url.match(/^\/api\/projects\/([a-f0-9-]{36})\/runner(?:\/(start|stop|resume|review-dependencies|resolve-human|repair))?$/);
 if(executionMatch){
 const [,id,action]=executionMatch;const project=projects.get(id);const engine=(await general.get(id))||(!(await execution.get(id))&&planner.get(id)?.context?.schema===2)?general:execution;
 if(req.method==='GET'&&!action){const session=await engine.getSession(id);const phase=typeof session==='string'?session:session.phase;const ticket=engine===general?(phase==='NONE'&&session.authorizationPending===true?await engine.getTicket(id):undefined):(phase==='NONE'?await engine.getTicket(id):undefined);return send(res,200,{runner:await engine.get(id),ticket,session:phase,sessionInfo:typeof session==='object'?session:undefined})}
 if(req.method!=='POST'||!action)return send(res,405,{error:'Operación no admitida'});
 try{const d=await body(req);if(action==='resolve-human'&&engine===general)return send(res,200,{runner:await general.resolveHuman(project,integrations.get(id),d)});if(action==='review-dependencies'&&engine===execution)return send(res,200,{runner:await execution.reviewDependencies(project,integrations.get(id),d)});if(!exact(d,[]))throw Error('Solicitud inválida');return send(res,200,action==='start'?await engine.start(project,integrations.get(id)):action==='resume'?await engine.resume(project,integrations.get(id)):action==='repair'&&engine===general?await general.repair(project,integrations.get(id)):action==='stop'?{runner:await engine.stopConfirmed(id)}:(()=>{throw Error('Operación inválida')})())}catch(e){return send(res,400,{error:e.code?'No se pudo iniciar GitHub CLI. Comprueba la rama antes de repetir.':String(e.message).slice(0,250)})}
 }
 const channelMatch=req.url.match(/^\/api\/projects\/([a-f0-9-]{36})\/planning-channel\/(dispatch|sync|cancel)$/);
 if(channelMatch){
 const [,id,action]=channelMatch;
 if(req.method!=='POST')return send(res,405,{error:'Operación no admitida'});
 if(planning.has(id))return send(res,409,{error:'Planificación en curso'});
 planning.add(id);
 try{const d=await body(req);if(!exact(d,[]))throw Error('Solicitud inválida');const project=projects.get(id),config=integrations.get(id);
 return send(res,200,await channel[action](project,config))}
 catch(e){return send(res,400,{error:String(e.message).slice(0,300)})}finally{planning.delete(id)}
 }
 const planMatch=req.url.match(/^\/api\/projects\/([a-f0-9-]{36})\/planner(?:\/(context|proposal|approve))?$/);
 if(planMatch){
 const [,id,action]=planMatch;const project=projects.get(id),config=integrations.get(id);
 if(req.method==='GET'&&!action)return send(res,200,{planner:planner.get(id)});
 if(req.method!=='POST'||!action)return send(res,405,{error:'Operación no admitida'});
 if(planning.has(id))return send(res,409,{error:'Planificación en curso'});
 planning.add(id);
 try{const data=await body(req);const result=action==='context'&&exact(data,[])?await planner.prepare(project,config):action==='proposal'?planner.propose(project,config,data):action==='approve'?planner.approve(project,config,data):null;if(!result)return send(res,400,{error:'Solicitud inválida'});return send(res,200,{planner:result})}
 catch(e){return send(res,400,{error:String(e.message).slice(0,300)})}finally{planning.delete(id)}
 }
 const integrationMatch=req.url.match(/^\/api\/projects\/([a-f0-9-]{36})\/integrations(?:\/(github|chat|pstack|health|repositories|options))?$/);
 if(integrationMatch){
 const [,projectId,kind]=integrationMatch;projects.get(projectId);
 try{
 if(req.method==='GET'&&!kind)return send(res,200,integrations.get(projectId));
 if(req.method==='GET'&&kind==='repositories')return send(res,200,await integrations.repositories());
 if(req.method==='GET'&&kind==='health')return send(res,200,await integrations.health());
 if(req.method==='POST'&&kind==='options'){const d=await body(req);if(!exact(d,['repository']))return send(res,400,{error:'Selección inválida'});return send(res,200,await integrations.options(d.repository))}
 if(req.method==='POST'&&['github','chat','pstack'].includes(kind)){const d=await body(req);const result=kind==='github'?await integrations.configureGithub(projectId,d):kind==='chat'?integrations.configureChat(projectId,d):integrations.configurePstack(projectId,d);return send(res,200,result)}
 return send(res,405,{error:'Operación de integración no admitida'});
 }catch(e){return send(res,400,{error:e.code?'No se pudo consultar GitHub CLI o guardar configuración local. Comprueba gh auth status.':String(e.message).slice(0,200)})}
 }
 if(req.method==='GET'&&req.url==='/api/projects')return send(res,200,{projects:projects.list()});
 const projectMatch=req.url.match(/^\/api\/projects\/([a-f0-9-]{36})$/);
 if(req.method==='GET'&&projectMatch)return send(res,200,projects.get(projectMatch[1]));
 if(req.method==='POST'&&req.url==='/api/projects/import'){
 if(importing)return send(res,409,{error:'Ya hay una importación en curso'});
 if(req.headers['content-type']!=='application/json')return send(res,400,{error:'Se requiere JSON'});
 importing=true;
 try{
 let bytes=0;const parts=[];for await(const chunk of req){bytes+=chunk.length;if(bytes>12*1024*1024)throw Error('Archivo excede límite');parts.push(chunk)}
 const d=JSON.parse(Buffer.concat(parts).toString('utf8'));
 return send(res,201,{project:await importProjectWorkbook(projects,d)});
 }catch(e){return send(res,400,{error:'Importación rechazada: '+String(e.stderr||e.message).slice(0,300)})}
 finally{importing=false}
 }
 if(req.method==='GET'&&req.url==='/api/template')return send(res,200,task(readState(join(root,'tasks','control-001.json'))));
 if(req.method==='GET'&&req.url==='/api/tasks')return send(res,200,{tasks:list(),busy:[...busy]});
 const match=req.url.match(/^\/api\/tasks\/([a-z0-9-]{1,40})(?:\/([a-z]+))?$/);
 if(!match)return send(res,404,{error:'Unknown route'});
 const [,id,action]=match;
 if(req.method==='GET'&&!action)return send(res,200,id==='legacy-v61'?list().find(t=>t.task.id===id)??null:detail(id));
 if(req.method!=='POST'||!action||id==='legacy-v61')return send(res,405,{error:'Read-only or invalid action'});
 if(busy.has(id))return send(res,409,{error:'Task operation already in progress'});
 const data=await body(req);let args=[action,id],temp;
 // Shutdown can begin while the request body is still arriving.
 if(stopping)return send(res,503,{error:'ACC runtime unavailable'});
 if(busy.has(id))return send(res,409,{error:'Task operation already in progress'});
 if(action==='init'&&exact(data,['manifest'])){const t=task(data.manifest);if(t.id!==id)throw Error('Task ID mismatch');temp=mkdtempSync(join(tmpdir(),'agent-control-'));const p=join(temp,'manifest.json');writeFileSync(p,JSON.stringify(t));args.push(p)}
 else if(['collect','verify'].includes(action)&&exact(data,['runId'])&&runId(data.runId))args.push(data.runId);
 else if(action==='context'&&exact(data,[])){}
 else if(action==='propose'&&exact(data,['proposal'])){temp=mkdtempSync(join(tmpdir(),'agent-control-'));const p=join(temp,'proposal.json');writeFileSync(p,JSON.stringify(data.proposal));args.push(p)}
 else if(action==='apply'&&exact(data,['digest','confirmed'])&&data.confirmed===true&&hash(data.digest)){const s=load(id);if(s.phase!=='AWAITING_APPROVAL'||s.proposal?.hash!==data.digest)throw Error('Proposal changed or not awaiting approval');args.push(data.digest,'--approve')}
 else return send(res,400,{error:'Invalid supervised action'});
 busy.add(id);
 return await taskDrain.track((async()=>{
 try{await runner(args);return send(res,200,{task:detail(id)})}
 catch(e){console.error('[CONTROL] operation stopped:',id,action);return send(res,409,{error:'Operation stopped. Refresh state; inspect the local CLI before retrying. Do not repeat ambiguous publication.'})}
 finally{busy.delete(id);if(temp)rmSync(temp,{recursive:true,force:true})}
 })());
 }catch(e){return send(res,400,{error:'Invalid request or local state unavailable'})}
 };
 function close(){
  stopping=true;
  return closing??=(async()=>{
   const outcomes=await Promise.allSettled([Promise.resolve().then(()=>execution?.close()),Promise.resolve().then(()=>general?.close()),taskDrain.wait()]);
   if(outcomes.some(outcome=>outcome.status==='rejected'))throw Error('Legacy shutdown not confirmed');
  })();
 }
 return {handle,close,token,origin};
}
export function createControl(options={}){
 const control=createControlHandler(options);
 const server=http.createServer(control.handle);
 server.once('close',()=>{void control.close().catch(()=>{})});
 server.requestTimeout=150000;
 return {server,token:control.token,origin:control.origin};
}
export function startControl(){
 throw Error('Legacy JSON server disabled. Use npm run dev and the NestJS /legacy route.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)startControl({port:PORTS.api,webOrigin:WEB_ORIGIN});
