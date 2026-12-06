import React from 'react';
import type {Activity as ProjectActivity} from '@agent/contracts';
import type {ProjectPlanner} from '../../planning';
import type {RunnerView} from '../../orchestration';
import {activityExecution} from '../../orchestration';
import {roadmapActivity} from '../../planning';
import {ActivityDetailModal} from '../../../ActivityDetailModal';
export function WebActivityDetail({activity,planner,runner,onClose}:{activity:ProjectActivity;planner:ProjectPlanner;runner:RunnerView;onClose:()=>void}){
 const detail=roadmapActivity(activity,planner.state,planner.current),approved=planner.current?planner.state?.plan:undefined;
 const index=approved?.activities.findIndex(a=>a.id===activity.id)??-1;
 const plan=approved&&index>=0?approved.activities[index]:detail.plan;
 const sources=new Map((planner.state?.context?.activities||[]).map(x=>[x.id,x]));
 const execution=activityExecution(activity,detail,runner.state);
 const s=runner.state,history=s?.history?.find(x=>x.activityId===activity.id);
 const evidence=history&&s?{...history,branch:s.branch}:s?.activityId===activity.id?{branch:s.branch,commit:s.commit,runId:s.runId,conclusion:s.conclusion}:null;
 return <ActivityDetailModal activity={activity} plan={plan} sequence={index>=0?index+1:detail.sequence} dependencies={(plan?.dependencies||[]).map(id=>sources.get(id)||id)} status={execution.status} evidence={evidence} onClose={onClose}/>
}
