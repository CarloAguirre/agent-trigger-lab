import test from 'node:test';
import assert from 'node:assert/strict';
import {auditIssues} from '../scripts/check-audit.mjs';
function advisory(name,id){return {name,dependency:name,severity:'moderate',url:'https://github.com/advisories/'+id};}
function report(scope){
 const vulnerabilities=scope==='all'?{
  '@nestjs/cli':{name:'@nestjs/cli',severity:'moderate',nodes:['node_modules/@nestjs/cli'],via:['glob']},
  glob:{name:'glob',severity:'moderate',nodes:['node_modules/glob'],via:['minimatch',advisory('glob','GHSA-3g3m-2fjr-6pw4')]},
  minimatch:{name:'minimatch',severity:'moderate',nodes:['node_modules/glob/node_modules/minimatch'],via:[advisory('minimatch','GHSA-g3hv-75wg-m249')]}
 }:{};
 const total=Object.keys(vulnerabilities).length;
 return {auditReportVersion:2,vulnerabilities,metadata:{vulnerabilities:{info:0,low:0,moderate:total,high:0,critical:0,total}}};
}
test('audit regression accepts reviewed development findings and a clean runtime',()=>{
 assert.deepEqual(auditIssues(report('all'),'all'),[]);
 assert.deepEqual(auditIssues(report('runtime'),'runtime'),[]);
 assert.deepEqual(auditIssues(report('runtime'),'all'),[]);
});
test('audit regression rejects new advisories even when package and count are unchanged',()=>{
 const value=report('all');value.vulnerabilities.glob.via.push(advisory('glob','GHSA-new-new-new'));
 assert.ok(auditIssues(value,'all').some(x=>x.includes('unreviewed or malformed advisory')));
 value.vulnerabilities.glob.via.pop();value.vulnerabilities.glob.nodes.push('node_modules/unreviewed/node_modules/glob');
 assert.ok(auditIssues(value,'all').some(x=>x.includes('dependency paths')));
});
test('audit regression rejects severity escalation, new packages and runtime leakage',()=>{
 const value=report('all');value.vulnerabilities.glob.severity='high';value.metadata.vulnerabilities.high=1;value.metadata.vulnerabilities.moderate--;
 assert.ok(auditIssues(value,'all').some(x=>x.includes('high severity')));
 assert.ok(auditIssues(value,'runtime').some(x=>x.includes('@nestjs/cli: unreviewed package')));
});
test('audit regression fails closed on registry errors and inconsistent reports',()=>{
 assert.ok(auditIssues({error:{code:'E503'}},'all').length);
 const value=report('all');value.metadata.vulnerabilities.total=0;
 assert.ok(auditIssues(value,'all').some(x=>x.includes('Inconsistent total')));
});
test('audit regression rejects reintroduced TypeORM chain and any production finding',()=>{
 const value=report('all');
 value.vulnerabilities.typeorm={name:'typeorm',severity:'moderate',nodes:['node_modules/typeorm'],via:['glob']};
 value.metadata.vulnerabilities.moderate++;value.metadata.vulnerabilities.total++;
 assert.ok(auditIssues(value,'all').some(x=>x.includes('typeorm: unreviewed package')));
 delete value.vulnerabilities.typeorm;value.metadata.vulnerabilities.moderate--;value.metadata.vulnerabilities.total--;
 value.vulnerabilities.glob.nodes.push('node_modules/typeorm/node_modules/glob');
 assert.ok(auditIssues(value,'all').some(x=>x.includes('dependency paths')));
 const runtime=report('runtime');runtime.vulnerabilities.fixture={name:'fixture',severity:'low',nodes:['node_modules/fixture'],via:['glob']};runtime.metadata.vulnerabilities.low=1;runtime.metadata.vulnerabilities.total=1;
 assert.ok(auditIssues(runtime,'runtime').some(x=>x.includes('fixture: unreviewed package')));
});
