// Only confirmed server states dismiss the waiting UI; copying is purely local.
export const validLaunchCode=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
export function planningLaunch(channel){
 if(channel.launching)return 'preparing';
 return channel.job?.phase==='WAITING_CHAT'?'waiting':null;
}
export function executionLaunch(runner){
 if(runner.launching)return 'preparing';
 const s=runner.state;
 if(s?.phase!=='WAITING_COMMIT'||s.reconcileOnly||runner.session==='ACTIVE')return null;
 return runner.awaitingActivation||runner.sessionInfo?.authorizationPending===true||validLaunchCode(runner.ticket)?'waiting':null;
}
export function nextActivation(previous,{action,runner,session,sessionInfo,ticket}){
 if(runner?.phase!=='WAITING_COMMIT'||runner.reconcileOnly||session==='ACTIVE')return false;
 if(action==='status')return previous||sessionInfo?.authorizationPending===true||validLaunchCode(ticket);
 return validLaunchCode(ticket);
}
export function availableLaunchCode(runner){
 if(runner.session==='ACTIVE'||['UNAVAILABLE','STOPPED','EXPIRED'].includes(runner.session)||runner.sessionInfo?.authorizationPending===false)return '';
 return validLaunchCode(runner.ticket)?runner.ticket:'';
}
