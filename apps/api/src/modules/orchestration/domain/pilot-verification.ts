import ts from 'typescript';
import type {ProjectDetail,Integrations,PlannerState,PlannedActivity} from '@agent/contracts';
import {eligiblePilot,PILOT_EDT} from '../../../../../../packages/contracts/src/pilot-targets.mjs';
import {validatePlan} from '../../planning/domain/plan-validation.js';
function fail(message:string):never{throw Error(message)}
export function verifyContracts(source:unknown):boolean{
 if(typeof source!=='string'||source.length>12000)return false;
 const f=ts.createSourceFile('index.ts',source,ts.ScriptTarget.ES2022,true) as ts.SourceFile&{parseDiagnostics:readonly ts.Diagnostic[]};
 if(f.parseDiagnostics.length||f.statements.length!==3)return false;
 const expected:Record<string,Record<string,string>>={HealthResponse:{status:"'ok'"},Task:{id:'string',title:'string',completed:'boolean'},CreateTaskDto:{title:'string'}};
 const seen=new Set<string>();
 for(const n of f.statements){
 if(!ts.isInterfaceDeclaration(n)||n.typeParameters||n.heritageClauses||n.modifiers?.length!==1||n.modifiers[0].kind!==ts.SyntaxKind.ExportKeyword)return false;
 const name=n.name.text,want=expected[name];if(!Object.hasOwn(expected,name)||seen.has(name)||n.members.length!==Object.keys(want).length)return false;
 seen.add(name);const fields=new Set<string>();
 for(const m of n.members){if(!ts.isPropertySignature(m)||!ts.isIdentifier(m.name)||m.questionToken||m.modifiers?.length||!m.type||fields.has(m.name.text)||!Object.hasOwn(want,m.name.text))return false;fields.add(m.name.text);const type=m.type.getText(f).replace(/"/g,"'");if(type!==want[m.name.text])return false}
 }
 const comments=source.match(/\/\*\*[\s\S]*?\*\/|\/\/[^\r\n]*/g)||[];
 return comments.some(c=>/120/.test(c)&&/trim/i.test(c));
}
export function selectActivity(project:ProjectDetail,config:Integrations,state:PlannerState|null):PlannedActivity&{wbs:string;title:string;description:string}{
 if(!config.github||!eligiblePilot(project,config.github)||!config.github.permissions?.push||config.github.workflow?.path!=='.github/workflows/ci.yml'||!Number.isSafeInteger(config.github.workflow?.id))fail('Piloto limitado a TaskFlow y su CI original con permiso de escritura.');
 const c=state?.context,g=config.github;
 if(!state||!state.plan||!c||!['AWAITING_REVIEW','PLAN_REVIEWED'].includes(state.phase)||c?.projectId!==project.id||c.edtSha!==PILOT_EDT||c.repository.name!==g.repository||c.repository.sha!==g.baseSha||c.repository.branch!=='main'||c.repository.workflow.id!==g.workflow.id||c.methodology.repository!==config.pstack?.repository||state.pstackRef!==config.pstack?.ref||state.chatUrl!==config.chat?.url)fail('Plan no disponible o configuración modificada');
 const checked=validatePlan(c,{contextHash:c.contextHash,activities:state.plan.activities});
 const a=checked.activities[0];if(!a)fail('Primera actividad no elegible; requiere revisión.');const original=project.activities.find(x=>x.id===a.id);
 if(!original||original.wbs!=='T01.001'||original.scope!=='DEVELOPMENT'||a.mode!=='AGENT'||a.dependencies.length||a.blockers.length)fail('Primera actividad no elegible; requiere revisión.');
 return {...a,wbs:original.wbs,title:original.title,description:original.description};
}
