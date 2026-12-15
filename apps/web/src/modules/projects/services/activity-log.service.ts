import type {ClaudeUsageReport} from '@agent/contracts';
import {api} from '../../../shared/services/http-client';
export interface ActivityLogRow {id:number;seq:number;at:number;message:string;activityId:string;launchId:string}
export function readActivityLog(projectId:string,activityId:string,after:number){return api<{events:ActivityLogRow[];cursor:number}>('projects/'+projectId+'/activity-log?activityId='+encodeURIComponent(activityId)+'&after='+after)}

export function readClaudeUsage(projectId:string){return api<ClaudeUsageReport>('projects/'+projectId+'/claude-usage')}
