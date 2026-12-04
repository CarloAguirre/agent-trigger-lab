// Explicit, synthetic-only repository/base pairs. Never accept arbitrary target URLs.
export const PILOT_EDT='512972de537d397adeed2f771d1a3f77074c1bd0d0c34d9cc3aee5799f220eff';
export const PILOT_SHA='d81861474057362187ba220e4ee53dde9c40782e';
export const PILOT_TARGETS=Object.freeze({'CarloAguirre/agent_test_app':PILOT_SHA,'CarloAguirre/agent_lab_test':'61a59b0ea802ff4c32cb7b5fc4943f79ae68d3ab'});
export function pilotBase(repo){return typeof repo==='string'&&Object.hasOwn(PILOT_TARGETS,repo)?PILOT_TARGETS[repo]:null}
export function eligiblePilot(p,g){return p?.source?.sha256===PILOT_EDT&&p.activities?.length===6&&g?.branch==='main'&&!!pilotBase(g.repository)&&g.baseSha===pilotBase(g.repository)}
