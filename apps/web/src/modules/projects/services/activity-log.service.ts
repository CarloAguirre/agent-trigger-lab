import type {ClaudeUsageReport,ClaudeAccountUsage} from '@agent/contracts';
import {api} from '../../../shared/services/http-client';
export interface ActivityLogRow {id:number;seq:number;at:number;message:string;activityId:string|null;launchId:string}
export function readActivityLog(projectId:string,activityId:string|null|undefined,after:number,launchId?:string){return api<{events:ActivityLogRow[];cursor:number}>('projects/'+projectId+(activityId===undefined?'/development-log?'+(launchId?'launchId='+encodeURIComponent(launchId)+'&':'')+'after='+after:activityId===null?'/planning-log?after='+after:'/activity-log?activityId='+encodeURIComponent(activityId)+'&after='+after))}

export function readClaudeAccountUsage(){return api<ClaudeAccountUsage>('claude-account-usage')}
export function readClaudeUsage(projectId:string){return api<ClaudeUsageReport>('projects/'+projectId+'/claude-usage')}
