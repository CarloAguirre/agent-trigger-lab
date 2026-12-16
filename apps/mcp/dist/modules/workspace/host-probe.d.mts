import { type RpcReply } from '../../protocol/reply.mjs';
export declare const hostProbeUri = "ui://widget/acc-host-probe-v91-r3.html";
export declare const hostProbeCatalog: ({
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
})[];
export declare function createHostProbe(now?: () => number): {
    issue: (provider: "chatgpt" | "claude") => {
        probeId: `${string}-${string}-${string}-${string}-${string}`;
        bootstrap: string;
        provider: "chatgpt" | "claude";
        expiresAt: number;
    };
    status: () => {
        probeId: string;
        provider: "chatgpt" | "claude";
        phase: string;
        expiresAt: number;
        boundAt: number | null;
        challengeAt: number | null;
        echoAt: number | null;
    } | null;
    call: (name: string, args: unknown) => RpcReply;
    cancel: () => {
        cancelled: boolean;
    };
};
