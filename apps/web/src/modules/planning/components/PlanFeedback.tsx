import React from 'react';
import type {ProjectPlanner} from '../hooks/useProjectPlanner';
export function PlanFeedback({planner:p}:{planner:ProjectPlanner}){
 return <>{p.error&&<p role="alert" className="inline-error">{p.error}</p>}{p.notice&&<p role="status" className="planner-feedback">{p.notice}</p>}</>
}
