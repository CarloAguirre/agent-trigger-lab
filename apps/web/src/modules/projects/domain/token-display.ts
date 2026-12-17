import type {ClaudeUsageTotals,UsageMetric} from '@agent/contracts';
export const tokenKeys=['input','output','cacheRead','cacheWrite'] as const;
export function tokenCount(t:ClaudeUsageTotals){
 return {total:tokenKeys.reduce((sum,k)=>sum+t[k].total,0),known:tokenKeys.some(k=>t[k].reported>0),partial:tokenKeys.some(k=>t[k].partial||t[k].reported<t.calls)};
}
export function tokenMetric(t:ClaudeUsageTotals,m:UsageMetric){return {total:m.total,known:m.reported>0,partial:!!m.partial||m.reported<t.calls}}
