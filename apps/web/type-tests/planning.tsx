// Compile-only checks of the actual planning interfaces.
import {type ProjectDetail,type PlannerState,type PlanReview,type PlanningJob} from '@agent/contracts';
import Planner,{type ProjectPlanner} from '../src/Planner';
import {PlanningNotice,type PlanningChannel} from '../src/PlanningChannel';
import {planRows,roadmapActivity} from '../src/plan-view';
import {api} from '../src/api';
export function planningTypes(project:ProjectDetail,planner:ProjectPlanner,channel:PlanningChannel,state:PlannerState|null,job:PlanningJob){
 const review:PlanReview={proposalHash:'fixture'};
 void planner.act('approve',review);
 void channel.call('sync');
 const rows=planRows(state);
 const source=rows[0]?.source;
 const projection=roadmapActivity(project.activities[0],state,true);
 const response:Promise<{planner:PlannerState|null}>=api(`projects/${project.id}/planner`);
 const channelResponse:Promise<{planner:PlannerState|null;job:PlanningJob|null}>=api(`projects/${project.id}/planning-channel/dispatch`,{});
 // @ts-expect-error review must include the proposal hash
 void planner.act('approve',{});
 // @ts-expect-error planning channel cannot execute an agent
 void channel.call('start');
 // @ts-expect-error plan projections cannot claim execution phases
 const invalid:typeof projection.status='COMPLETED';
 return <><Planner project={project} planner={planner} onRoadmap={()=>{}}/><PlanningNotice channel={channel}/></>;
}
