import {multiAgentEnabled} from './multi-agent';
// Presentation only. API and MCP require an independent runtime credential.
declare const __ACC_UNIFIED_PREVIEW__:boolean;
export const unifiedPreviewEnabled=typeof __ACC_UNIFIED_PREVIEW__!=='undefined'&&__ACC_UNIFIED_PREVIEW__;

declare const __ACC_UNIFIED_EXECUTION__:boolean;
export const unifiedExecutionEnabled=unifiedPreviewEnabled&&typeof __ACC_UNIFIED_EXECUTION__!=='undefined'&&__ACC_UNIFIED_EXECUTION__;

declare const __ACC_LOCAL_CD__:boolean;
export const localCdEnabled=(unifiedExecutionEnabled||multiAgentEnabled)&&typeof __ACC_LOCAL_CD__!=='undefined'&&__ACC_LOCAL_CD__;
