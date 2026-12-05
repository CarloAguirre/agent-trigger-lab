import type {ProjectDetail,GithubConfig} from '@agent/contracts';
export const PILOT_EDT:string;
export const PILOT_SHA:string;
export const PILOT_TARGETS:Readonly<Record<string,string>>;
export function pilotBase(repo:unknown):string|null;
export function eligiblePilot(project:ProjectDetail,github:GithubConfig|undefined):boolean;
