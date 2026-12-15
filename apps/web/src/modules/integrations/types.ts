import type {ReactNode} from 'react';
import type {ProjectDetail,Integrations as IntegrationConfig,GithubConfig,RunnerState,ExecutionProfile} from '@agent/contracts';
import type {ProjectPlanner} from '../planning';
import type {IconName} from '../../shared/components';
export type IntegrationBase=`projects/${string}/integrations`;
export type DialogKind=''|'github'|'chat'|'pstack';
export type FormCallbacks={onClose:()=>void;onSaved:(config:IntegrationConfig)=>void};
export type ConnectionProps={icon:IconName;title:string;description:string;status:string;tone?:string;action?:ReactNode;children?:ReactNode};
export type GithubFormProps=FormCallbacks&{base:IntegrationBase;config?:GithubConfig};
export type ConfigFormProps=FormCallbacks&{base:IntegrationBase;kind:'chat'|'pstack';config:IntegrationConfig};
export interface ExecutionSettings {profile:ExecutionProfile;locked:boolean;onChange:(profile:ExecutionProfile)=>void}
export interface IntegrationsProps {project:ProjectDetail;planner:ProjectPlanner;runner?:RunnerState|null;executionSettings?:ExecutionSettings}
