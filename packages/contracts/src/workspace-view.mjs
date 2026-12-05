// A projection for the authorized UI, not a new execution or authentication capability.
const clip=(v,max=180)=>typeof v==='string'?v.slice(0,max):'';
export function workspaceView(project,plan,state,now=Date.now()){
 const history=Array.isArray(state.history)?state.history:[];
 const activities=plan.activities.map(a=>{
  const item=project.activities.find(x=>x.id===a.id);
  const evidence=history.find(x=>x.activityId===a.id);
  const current=state.activityId===a.id;
  const phase=evidence?.conclusion==='success'?'VERIFIED':evidence?.conclusion==='human_accepted'?'ACCEPTED':state.next?.id===a.id&&state.phase==='HUMAN_REQUIRED'?'HUMAN_REQUIRED':current&&['PREPARING','WAITING_COMMIT','WAITING_CI','CI_FAILED','BLOCKED','STOPPED','EXPIRED','INTERRUPTED'].includes(state.phase)?state.phase:'PENDING';
  return {id:clip(a.id,200),wbs:clip(item?.wbs,60),title:clip(item?.title),mode:a.mode,phase,commit:evidence?.commit|| (current?state.commit:null)||null,runId:evidence?.runId||(current?state.runId:null)||null};
 });
 return {schema:1,projectId:state.projectId,proposalHash:state.proposalHash,name:clip(project.name),repository:state.repository,branch:state.branch,phase:state.phase,activities,updatedAt:now};
}
export function validWorkspaceView(v){
 if(!v||v.schema!==1||typeof v.projectId!=='string'||!/^[a-f0-9-]{36}$/.test(v.projectId)||!/^[a-f0-9]{64}$/.test(v.proposalHash||'')||typeof v.repository!=='string'||v.branch!=='experiment/project-'+v.projectId||typeof v.name!=='string'||v.name.length>180||typeof v.phase!=='string'||v.phase.length>40||!Number.isFinite(v.updatedAt)||!Array.isArray(v.activities)||v.activities.length<1||v.activities.length>100)return false;
 if(Object.keys(v).some(k=>!['schema','projectId','proposalHash','name','repository','branch','phase','activities','updatedAt'].includes(k)))return false;
 const ids=new Set();
 for(const a of v.activities){
  if(!a||Object.keys(a).some(k=>!['id','wbs','title','mode','phase','commit','runId'].includes(k))||typeof a.id!=='string'||!a.id||a.id.length>200||ids.has(a.id)||typeof a.wbs!=='string'||a.wbs.length>60||typeof a.title!=='string'||a.title.length>180||!['AGENT','MIXED','HUMAN','EXTERNAL'].includes(a.mode)||!['VERIFIED','ACCEPTED','PENDING','HUMAN_REQUIRED','PREPARING','WAITING_COMMIT','WAITING_CI','CI_FAILED','BLOCKED','STOPPED','EXPIRED','INTERRUPTED'].includes(a.phase)||!(a.commit===null||/^[a-f0-9]{40}$/.test(a.commit||''))||!(a.runId===null||/^\d{1,20}$/.test(a.runId||'')))return false;
  ids.add(a.id);
 }
 return true;
}
