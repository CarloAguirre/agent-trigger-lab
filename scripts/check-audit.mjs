import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const globIds=['GHSA-3g3m-2fjr-6pw4','GHSA-c6wh-w8c3-cv3g'];
const minimatchIds=['GHSA-g3hv-75wg-m249','GHSA-c859-jr93-m5j4'];
const policy=scope=>({
 ...(scope==='all'?{'@nestjs/cli':{nodes:['node_modules/@nestjs/cli'],via:['glob']}}:{}),
 typeorm:{nodes:['node_modules/typeorm'],via:['glob']},
 glob:{nodes:['node_modules/typeorm/node_modules/glob',...(scope==='all'?['node_modules/glob']:[])],via:['minimatch',...globIds,...(scope==='all'?['GHSA-qxr8-q827-836c']:[])]},
 minimatch:{nodes:['node_modules/typeorm/node_modules/minimatch',...(scope==='all'?['node_modules/glob/node_modules/minimatch']:[])],via:minimatchIds}
});
const severities=['info','low','moderate','high','critical'];
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
function advisoryId(v,name){
 if(typeof v==='string')return v;
 if(!record(v)||v.name!==name||v.dependency!==name||!['info','low','moderate'].includes(v.severity)||typeof v.url!=='string')return null;
 return /^https:\/\/github\.com\/advisories\/(GHSA-[a-z0-9-]+)$/.exec(v.url)?.[1]??null;
}
// A regression gate, not an assertion that reviewed advisories are safe.
export function auditIssues(report,scope){
 if(!['all','runtime'].includes(scope))return ['Invalid audit scope'];
 if(!record(report)||report.auditReportVersion!==2||report.error||!record(report.vulnerabilities)||!record(report.metadata?.vulnerabilities))return ['Invalid or failed npm audit report'];
 const allowed=policy(scope),counts=Object.fromEntries(severities.map(s=>[s,0])),issues=[];
 for(const [name,v] of Object.entries(report.vulnerabilities)){
  if(!record(v)||v.name!==name||!severities.includes(v.severity)){issues.push(name+': malformed finding');continue;}
  counts[v.severity]++;
  if(v.severity==='high'||v.severity==='critical')issues.push(name+': '+v.severity+' severity');
  const rule=Object.hasOwn(allowed,name)?allowed[name]:null;
  if(!rule){issues.push(name+': unreviewed package');continue;}
  if(!Array.isArray(v.nodes)||!v.nodes.length||v.nodes.some(n=>!rule.nodes.includes(n)))issues.push(name+': unreviewed or missing dependency paths');
  if(!Array.isArray(v.via)||!v.via.length||v.via.some(a=>!rule.via.includes(advisoryId(a,name))))issues.push(name+': unreviewed or malformed advisory');
 }
 for(const severity of severities)if(report.metadata.vulnerabilities[severity]!==counts[severity])issues.push('Inconsistent '+severity+' count');
 if(report.metadata.vulnerabilities.total!==Object.keys(report.vulnerabilities).length)issues.push('Inconsistent total count');
 return issues;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  const [allPath='reports/npm-audit-all.json',runtimePath='reports/npm-audit-runtime.json']=process.argv.slice(2);
  const read=path=>JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''));
  const all=read(allPath),runtime=read(runtimePath);
  const issues=[...auditIssues(all,'all').map(x=>'all: '+x),...auditIssues(runtime,'runtime').map(x=>'runtime: '+x)];
  if(issues.length){console.error(issues.join('\n'));process.exitCode=1;}
  else console.log('Audit regression check passed: '+all.metadata.vulnerabilities.total+' full / '+runtime.metadata.vulnerabilities.total+' runtime findings; reviewed residual risks remain open.');
 }catch(error){console.error('Audit regression check failed: '+error.message);process.exitCode=1;}
}
