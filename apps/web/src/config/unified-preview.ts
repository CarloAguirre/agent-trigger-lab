// Presentation only. API and MCP require an independent runtime credential.
declare const __ACC_UNIFIED_PREVIEW__:boolean;
export const unifiedPreviewEnabled=typeof __ACC_UNIFIED_PREVIEW__!=='undefined'&&__ACC_UNIFIED_PREVIEW__;

declare const __ACC_UNIFIED_EXECUTION__:boolean;
export const unifiedExecutionEnabled=unifiedPreviewEnabled&&typeof __ACC_UNIFIED_EXECUTION__!=='undefined'&&__ACC_UNIFIED_EXECUTION__;

declare const __ACC_LOCAL_CD__:boolean;
export const localCdEnabled=unifiedExecutionEnabled&&typeof __ACC_LOCAL_CD__!=='undefined'&&__ACC_LOCAL_CD__;

declare const __ACC_CLAUDE_CODE__:boolean;
export const claudeCodeEnabled=unifiedExecutionEnabled&&typeof __ACC_CLAUDE_CODE__!=='undefined'&&__ACC_CLAUDE_CODE__;

declare const __ACC_GLOBAL_MODE__:boolean;
export const globalModeEnabled=unifiedExecutionEnabled&&typeof __ACC_GLOBAL_MODE__!=='undefined'&&__ACC_GLOBAL_MODE__;
