import type {IntegrationOptions} from '../modules/integrations/services/integration-operations.js';
import type {PlanningBridge} from '../modules/planning/services/planning-channel.js';
import type {GeneralRunnerOptions} from '../modules/orchestration/ports/runner-ports.js';

// Runtime composition owns these options; the legacy HTTP adapter consumes
// them rather than defining the native backend's public configuration.
export interface RuntimeOptions {
 // Explicitly injected by the trusted supervisor; never the dashboard token.
 unifiedBridgeKey?:string;
 unifiedExecution?:boolean;
 localCd?:boolean;
 multiAgent?:boolean;
 multiBridgeKey?:string;
 multiClaimKey?:string;
 integrationOptions?:IntegrationOptions;
 planningBridge?:PlanningBridge;
 runnerOptions?:Pick<GeneralRunnerOptions,'bridge'|'interval'>;
}
export interface LocalControlOptions extends RuntimeOptions {
 token?:string;
 port?:number;
 webOrigin?:string|null;
 stateRoot?:string;
 runner?:(args:string[])=>Promise<unknown>;
}
