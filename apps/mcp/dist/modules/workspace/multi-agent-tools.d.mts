import { type MultiAuthorizedActivity } from '@agent/contracts';
import { type RpcReply } from '../../protocol/reply.mjs';
export declare const multiAgentUri = "ui://widget/acc-multi-agent-v90-r4.html";
export declare const multiAgentCatalog: ({
    name: string;
    title: string;
    description: string;
    inputSchema: {
        type: string;
        properties: {
            [x: string]: {
                type: string;
                pattern: string;
            };
            sessionId: {
                type: string;
                pattern: string;
            };
        };
        required: string[];
        additionalProperties: boolean;
    };
    annotations: {
        readOnlyHint: boolean;
        destructiveHint: boolean;
        openWorldHint: boolean;
        idempotentHint: boolean;
    };
    _meta: {
        ui: {
            visibility: string[];
            resourceUri: string;
        };
        'openai/outputTemplate': string;
        'openai/widgetAccessible'?: undefined;
    };
} | {
    name: string;
    title: string;
    description: string;
    inputSchema: {
        type: string;
        properties: {
            [x: string]: {
                type: string;
                pattern: string;
            };
            sessionId: {
                type: string;
                pattern: string;
            };
        };
        required: string[];
        additionalProperties: boolean;
    };
    annotations: {
        readOnlyHint: boolean;
        destructiveHint: boolean;
        openWorldHint: boolean;
        idempotentHint: boolean;
    };
    _meta: {
        ui: {
            visibility: string[];
            resourceUri?: undefined;
        };
        'openai/widgetAccessible': boolean;
        'openai/outputTemplate'?: undefined;
    };
})[];
export interface MultiAgentMcpOptions {
    bridgeKey: string;
    commitClaim: (context: MultiAuthorizedActivity) => Promise<boolean>;
    now?: () => number;
    maxConcurrent?: 1 | 2;
    heartbeatMs?: number;
}
/** Opt-in server composition. A trusted local supervisor alone can issue,
 * attach, complete and revoke grants. Public tools never accept those actions.
 */
export declare function createMultiAgentTools(options: MultiAgentMcpOptions): {
    catalog: ({
        name: string;
        title: string;
        description: string;
        inputSchema: {
            type: string;
            properties: {
                probeId: {
                    type: string;
                    pattern: string;
                };
            };
            required: string[];
            additionalProperties: boolean;
        };
        annotations: {
            readOnlyHint: boolean;
            destructiveHint: boolean;
            openWorldHint: boolean;
            idempotentHint: boolean;
        };
        _meta: {
            ui: {
                resourceUri: string;
                visibility: string[];
            };
            'openai/outputTemplate': string;
            'openai/widgetAccessible'?: undefined;
        };
    } | {
        name: string;
        title: string;
        description: string;
        inputSchema: {
            type: string;
            properties: {
                probeId: {
                    type: string;
                    pattern: string;
                };
            };
            required: string[];
            additionalProperties: boolean;
        };
        annotations: {
            readOnlyHint: boolean;
            destructiveHint: boolean;
            openWorldHint: boolean;
            idempotentHint: boolean;
        };
        _meta: {
            ui: {
                visibility: string[];
                resourceUri?: undefined;
            };
            'openai/widgetAccessible': boolean;
            'openai/outputTemplate'?: undefined;
        };
    } | {
        name: string;
        title: string;
        description: string;
        inputSchema: {
            type: string;
            properties: {
                probeId: {
                    type: string;
                    pattern: string;
                };
            };
            required: string[];
            additionalProperties: boolean;
        };
        annotations: {
            readOnlyHint: boolean;
            destructiveHint: boolean;
            openWorldHint: boolean;
            idempotentHint: boolean;
        };
        _meta: {
            ui: {
                visibility: string[];
                resourceUri?: undefined;
            };
            'openai/outputTemplate'?: undefined;
            'openai/widgetAccessible'?: undefined;
        };
    } | {
        name: string;
        title: string;
        description: string;
        inputSchema: {
            type: string;
            properties: {
                [x: string]: {
                    type: string;
                    pattern: string;
                };
                sessionId: {
                    type: string;
                    pattern: string;
                };
            };
            required: string[];
            additionalProperties: boolean;
        };
        annotations: {
            readOnlyHint: boolean;
            destructiveHint: boolean;
            openWorldHint: boolean;
            idempotentHint: boolean;
        };
        _meta: {
            ui: {
                visibility: string[];
                resourceUri: string;
            };
            'openai/outputTemplate': string;
            'openai/widgetAccessible'?: undefined;
        };
    } | {
        name: string;
        title: string;
        description: string;
        inputSchema: {
            type: string;
            properties: {
                [x: string]: {
                    type: string;
                    pattern: string;
                };
                sessionId: {
                    type: string;
                    pattern: string;
                };
            };
            required: string[];
            additionalProperties: boolean;
        };
        annotations: {
            readOnlyHint: boolean;
            destructiveHint: boolean;
            openWorldHint: boolean;
            idempotentHint: boolean;
        };
        _meta: {
            ui: {
                visibility: string[];
                resourceUri?: undefined;
            };
            'openai/widgetAccessible': boolean;
            'openai/outputTemplate'?: undefined;
        };
    })[];
    call: (name: string, args: unknown) => Promise<RpcReply>;
    admin: (value: unknown) => {
        sessionId: `${string}-${string}-${string}-${string}-${string}`;
        bootstrap: string;
    } | {
        reset: boolean;
    } | {
        probeId: `${string}-${string}-${string}-${string}-${string}`;
        bootstrap: string;
        provider: "chatgpt" | "claude";
        expiresAt: number;
    } | {
        cancelled: boolean;
    } | {
        probe: {
            probeId: string;
            provider: "chatgpt" | "claude";
            phase: string;
            expiresAt: number;
            boundAt: number | null;
            challengeAt: number | null;
            echoAt: number | null;
        } | null;
        attached?: undefined;
        completed?: undefined;
        sessions?: undefined;
        stopped?: undefined;
    } | {
        attached: boolean;
        probe?: undefined;
        completed?: undefined;
        sessions?: undefined;
        stopped?: undefined;
    } | {
        completed: boolean;
        probe?: undefined;
        attached?: undefined;
        sessions?: undefined;
        stopped?: undefined;
    } | {
        sessions: {
            sessionId: string;
            agentId: string;
            provider: import("@agent/contracts").AgentProviderKind;
            phase: "ISSUED" | "BOUND" | "REVOKED";
            panelReady: boolean;
            activityId: string | null;
        }[];
        probe?: undefined;
        attached?: undefined;
        completed?: undefined;
        stopped?: undefined;
    } | {
        stopped: boolean;
        probe?: undefined;
        attached?: undefined;
        completed?: undefined;
        sessions?: undefined;
    };
    authenticated: (authorization: unknown) => boolean;
};
