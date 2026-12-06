import test from 'node:test';
import assert from 'node:assert/strict';
import {auditIssues} from '../scripts/check-audit.mjs';
function advisory(name,id){return {name,dependency:name,severity:'moderate',url:'https://github.com/advisories/'+id};}
function report(scope){
 const vulnerabilities={
  typeorm:{name:'typeorm',severity:'moderate',nodes:['node_modules/typeorm'],via:['glob']},
  glob:{name:'glob',severity:'moderate',nodes:['node_modules/typeorm/node_modules/glob'],via:['minimatch',advisory('glob','GHSA-3g3m-2fjr-6pw4')]},
  minimatch:{name:'minimatch',severity:'moderate',nodes:['node_modules/typeorm/node_modules/minimatch'],via:[advisory('minimatch','GHSA-g3hv-75wg-m249')]}
 };
 if(scope==='all'){vulnerabilities['@nestjs/cli']={name:'@nestjs/cli',severity:'moderate',nodes:['node_modules/@nestjs/cli'],via:['glob']};vulnerabilities.glob.nodes.push('node_modules/glob');}
 const total=Object.keys(vulnerabilities).length;
 return {auditReportVersion:2,vulnerabilities,metadata:{vulnerabilities:{info:0,low:0,moderate:total,high:0,critical:0,total}}};
}
test('audit regression accepts reviewed scope and reduction to zero',()=>{
 assert.deepEqual(auditIssues(report('all'),'all'),[]);
 assert.deepEqual(auditIssues(report('runtime'),'runtime'),[]);
 const clean=report('runtime');clean.vulnerabilities={};clean.metadata.vulnerabilities.moderate=0;clean.metadata.vulnerabilities.total=0;
 assert.deepEqual(auditIssues(clean,'runtime'),[]);
});
test('audit regression rejects new advisories even when package and count are unchanged',()=>{
 const value=report('runtime');value.vulnerabilities.glob.via.push(advisory('glob','GHSA-new-new-new'));
 assert.ok(auditIssues(value,'runtime').some(x=>x.includes('unreviewed or malformed advisory')));
 value.vulnerabilities.glob.via.pop();value.vulnerabilities.glob.nodes.push('node_modules/unreviewed/node_modules/glob');
 assert.ok(auditIssues(value,'runtime').some(x=>x.includes('dependency paths')));
});
test('audit regression rejects severity escalation, new packages and runtime leakage',()=>{
 const value=report('all');value.vulnerabilities.glob.severity='high';value.metadata.vulnerabilities.high=1;value.metadata.vulnerabilities.moderate--;
 assert.ok(auditIssues(value,'all').some(x=>x.includes('high severity')));
 assert.ok(auditIssues(value,'runtime').some(x=>x.includes('@nestjs/cli: unreviewed package')));
});
test('audit regression fails closed on registry errors and inconsistent reports',()=>{
 assert.ok(auditIssues({error:{code:'E503'}},'all').length);
 const value=report('runtime');value.metadata.vulnerabilities.total=0;
 assert.ok(auditIssues(value,'runtime').some(x=>x.includes('Inconsistent total')));
});
