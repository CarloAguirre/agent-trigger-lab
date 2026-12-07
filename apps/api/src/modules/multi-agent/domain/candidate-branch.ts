import {createHash} from 'node:crypto';
import {isSha,type MultiLease} from '@agent/contracts';
export function candidateBranch(projectId:string,lease:MultiLease,integrationSha:string,activityHead:string){
 if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(projectId)||!isSha(integrationSha)||!isSha(activityHead))throw Error('Invalid candidate identity');
 const digest=createHash('sha256').update(JSON.stringify([lease.leaseId,lease.activityId,lease.attempt,integrationSha,activityHead])).digest('hex');
 return 'experiment/candidate-'+projectId+'/'+digest;
}
