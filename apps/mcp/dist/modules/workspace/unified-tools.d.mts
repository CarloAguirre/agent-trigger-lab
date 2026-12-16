import { type RpcReply } from '../../protocol/reply.mjs';
import type { createActivityBridge } from '../execution/activity-bridge.mjs';
import type { UnifiedLinkClient } from './unified-link-client.mjs';
export declare const unifiedWorkspaceUri = "ui://widget/agent-control-workspace-v81.html";
export declare const unifiedExecutionUri = "ui://widget/agent-control-execution-v81-r9-inline.html";
export declare const inlineUnifiedExecutionUri = "ui://widget/agent-control-execution-v81-r8-inline.html";
export declare const serializedUnifiedExecutionUri = "ui://widget/agent-control-execution-v81-r7.html";
export declare const receiptUnifiedExecutionUri = "ui://widget/agent-control-execution-v81-r6.html";
export declare const lastUnifiedExecutionUri = "ui://widget/agent-control-execution-v81-r5.html";
export declare const priorUnifiedExecutionUri = "ui://widget/agent-control-execution-v81-r4.html";
export declare const historicalUnifiedExecutionUri = "ui://widget/agent-control-execution-v81-r3.html";
export declare const previousUnifiedExecutionUri = "ui://widget/agent-control-execution-v81-r2.html";
export declare const unifiedWorkspaceTools: ({
    name: string;
    title: string;
    description: string;
    inputSchema: {
        type: string;
        properties: {
            launchId: {
                type: string;
                pattern: string;
            };
            bootstrap: {
                type: string;
                pattern: string;
            };
            viewKey?: undefined;
        };
        required: string[];
        additionalProperties: boolean;
    };
    outputSchema: {
        properties: {
            planningKey: {
                type: string;
                pattern: string;
            };
            launchId: {
                type: string;
                pattern: string;
            };
            projectId: {
                type: string;
                pattern: string;
            };
            phase: {
                type: string;
                enum: string[];
            };
            version: {
                type: string;
                minimum: number;
            };
            expiresAt: {
                type: string;
            };
            proposalHash: {
                anyOf: ({
                    type: string;
                    pattern: string;
                } | {
                    type: string;
                })[];
            };
        };
        required: string[];
        type: string;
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
            launchId: {
                type: string;
                pattern: string;
            };
            viewKey: {
                type: string;
                pattern: string;
            };
            bootstrap?: undefined;
        };
        required: string[];
        additionalProperties: boolean;
    };
    outputSchema: {
        type: string;
        properties: {
            launchId: {
                type: string;
                pattern: string;
            };
            projectId: {
                type: string;
                pattern: string;
            };
            phase: {
                type: string;
                enum: string[];
            };
            version: {
                type: string;
                minimum: number;
            };
            expiresAt: {
                type: string;
            };
            proposalHash: {
                anyOf: ({
                    type: string;
                    pattern: string;
                } | {
                    type: string;
                })[];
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
            launchId: {
                type: string;
                pattern: string;
            };
            planningKey: {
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
    outputSchema?: undefined;
} | {
    name: string;
    title: string;
    description: string;
    inputSchema: {
        type: string;
        properties: {
            proposal: {
                type: string;
                properties: {
                    contextHash: {
                        type: string;
                        pattern: string;
                    };
                    activities: {
                        type: string;
                        items: {
                            type: string;
                            properties: {
                                id: {
                                    type: string;
                                };
                                mode: {
                                    type: string;
                                    enum: string[];
                                };
                                objective: {
                                    type: string;
                                };
                                dependencies: {
                                    type: string;
                                    items: {
                                        type: string;
                                    };
                                };
                                acceptance: {
                                    type: string;
                                    items: {
                                        type: string;
                                    };
                                };
                                validation: {
                                    type: string;
                                };
                                blockers: {
                                    type: string;
                                    items: {
                                        type: string;
                                    };
                                };
                                principles: {
                                    type: string;
                                    items: {
                                        type: string;
                                    };
                                };
                                paths: {
                                    type: string;
                                    items: {
                                        type: string;
                                    };
                                };
                            };
                            required: string[];
                            additionalProperties: boolean;
                        };
                    };
                };
                required: string[];
                additionalProperties: boolean;
            };
            launchId: {
                type: string;
                pattern: string;
            };
            planningKey: {
                type: string;
                pattern: string;
            };
            bootstrap?: undefined;
            viewKey?: undefined;
        };
        required: string[];
        additionalProperties: boolean;
    };
    outputSchema: {
        type: string;
        properties: {
            launchId: {
                type: string;
                pattern: string;
            };
            projectId: {
                type: string;
                pattern: string;
            };
            phase: {
                type: string;
                enum: string[];
            };
            version: {
                type: string;
                minimum: number;
            };
            expiresAt: {
                type: string;
            };
            proposalHash: {
                anyOf: ({
                    type: string;
                    pattern: string;
                } | {
                    type: string;
                })[];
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
export declare function createUnifiedWorkspaceTools(client: UnifiedLinkClient, now?: () => number, activity?: ReturnType<typeof createActivityBridge>): {
    call: (name: string, args: unknown) => Promise<RpcReply>;
    catalog: ({
        name: string;
        title: string;
        description: string;
        inputSchema: {
            type: string;
            properties: {
                launchId: {
                    type: string;
                    pattern: string;
                };
                viewKey: {
                    type: string;
                    pattern: string;
                };
                bootstrap?: undefined;
            };
            required: string[];
            additionalProperties: boolean;
        };
        outputSchema: {
            type: string;
            properties: {
                launchId: {
                    type: string;
                    pattern: string;
                };
                projectId: {
                    type: string;
                    pattern: string;
                };
                phase: {
                    type: string;
                    enum: string[];
                };
                version: {
                    type: string;
                    minimum: number;
                };
                expiresAt: {
                    type: string;
                };
                proposalHash: {
                    anyOf: ({
                        type: string;
                        pattern: string;
                    } | {
                        type: string;
                    })[];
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
                launchId: {
                    type: string;
                    pattern: string;
                };
                planningKey: {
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
        outputSchema?: undefined;
    } | {
        name: string;
        title: string;
        description: string;
        inputSchema: {
            type: string;
            properties: {
                proposal: {
                    type: string;
                    properties: {
                        contextHash: {
                            type: string;
                            pattern: string;
                        };
                        activities: {
                            type: string;
                            items: {
                                type: string;
                                properties: {
                                    id: {
                                        type: string;
                                    };
                                    mode: {
                                        type: string;
                                        enum: string[];
                                    };
                                    objective: {
                                        type: string;
                                    };
                                    dependencies: {
                                        type: string;
                                        items: {
                                            type: string;
                                        };
                                    };
                                    acceptance: {
                                        type: string;
                                        items: {
                                            type: string;
                                        };
                                    };
                                    validation: {
                                        type: string;
                                    };
                                    blockers: {
                                        type: string;
                                        items: {
                                            type: string;
                                        };
                                    };
                                    principles: {
                                        type: string;
                                        items: {
                                            type: string;
                                        };
                                    };
                                    paths: {
                                        type: string;
                                        items: {
                                            type: string;
                                        };
                                    };
                                };
                                required: string[];
                                additionalProperties: boolean;
                            };
                        };
                    };
                    required: string[];
                    additionalProperties: boolean;
                };
                launchId: {
                    type: string;
                    pattern: string;
                };
                planningKey: {
                    type: string;
                    pattern: string;
                };
                bootstrap?: undefined;
                viewKey?: undefined;
            };
            required: string[];
            additionalProperties: boolean;
        };
        outputSchema: {
            type: string;
            properties: {
                launchId: {
                    type: string;
                    pattern: string;
                };
                projectId: {
                    type: string;
                    pattern: string;
                };
                phase: {
                    type: string;
                    enum: string[];
                };
                version: {
                    type: string;
                    minimum: number;
                };
                expiresAt: {
                    type: string;
                };
                proposalHash: {
                    anyOf: ({
                        type: string;
                        pattern: string;
                    } | {
                        type: string;
                    })[];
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
                launchId: {
                    type: string;
                    pattern: string;
                };
                viewKey: {
                    type: string;
                    pattern: string;
                };
                activityId: {
                    type: string;
                    minLength: number;
                    maxLength: number;
                };
                bootstrap?: undefined;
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
        outputSchema?: undefined;
    } | {
        title: string;
        _meta: {
            ui: {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            };
            'openai/outputTemplate': string;
            'openai/widgetAccessible'?: undefined;
        } | {
            ui: {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            };
            'openai/outputTemplate': string;
            'openai/widgetAccessible': boolean;
        } | {
            ui: {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            };
            'openai/outputTemplate': string;
            'openai/widgetAccessible'?: undefined;
        } | {
            ui: {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            };
            'openai/outputTemplate': string;
            'openai/widgetAccessible'?: undefined;
        };
        name: string;
        description: string;
        inputSchema: {
            type: string;
            properties: {
                launchId: {
                    type: string;
                    pattern: string;
                };
                bootstrap: {
                    type: string;
                    pattern: string;
                };
                viewKey?: undefined;
            };
            required: string[];
            additionalProperties: boolean;
        };
        outputSchema: {
            properties: {
                planningKey: {
                    type: string;
                    pattern: string;
                };
                launchId: {
                    type: string;
                    pattern: string;
                };
                projectId: {
                    type: string;
                    pattern: string;
                };
                phase: {
                    type: string;
                    enum: string[];
                };
                version: {
                    type: string;
                    minimum: number;
                };
                expiresAt: {
                    type: string;
                };
                proposalHash: {
                    anyOf: ({
                        type: string;
                        pattern: string;
                    } | {
                        type: string;
                    })[];
                };
            };
            required: string[];
            type: string;
            additionalProperties: boolean;
        };
        annotations: {
            readOnlyHint: boolean;
            destructiveHint: boolean;
            openWorldHint: boolean;
            idempotentHint: boolean;
        };
    } | {
        title: string;
        _meta: {
            ui: {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            };
            'openai/outputTemplate': string;
            'openai/widgetAccessible'?: undefined;
        } | {
            ui: {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            };
            'openai/outputTemplate': string;
            'openai/widgetAccessible': boolean;
        } | {
            ui: {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            };
            'openai/outputTemplate': string;
            'openai/widgetAccessible'?: undefined;
        } | {
            ui: {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            };
            'openai/outputTemplate': string;
            'openai/widgetAccessible'?: undefined;
        };
        name: string;
        description: string;
        inputSchema: {
            type: string;
            properties: {
                launchId: {
                    type: string;
                    pattern: string;
                };
                viewKey: {
                    type: string;
                    pattern: string;
                };
                bootstrap?: undefined;
            };
            required: string[];
            additionalProperties: boolean;
        };
        outputSchema: {
            type: string;
            properties: {
                launchId: {
                    type: string;
                    pattern: string;
                };
                projectId: {
                    type: string;
                    pattern: string;
                };
                phase: {
                    type: string;
                    enum: string[];
                };
                version: {
                    type: string;
                    minimum: number;
                };
                expiresAt: {
                    type: string;
                };
                proposalHash: {
                    anyOf: ({
                        type: string;
                        pattern: string;
                    } | {
                        type: string;
                    })[];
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
    } | {
        title: string;
        _meta: {
            ui: {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            };
            'openai/outputTemplate': string;
            'openai/widgetAccessible'?: undefined;
        } | {
            ui: {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            };
            'openai/outputTemplate': string;
            'openai/widgetAccessible': boolean;
        } | {
            ui: {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            };
            'openai/outputTemplate': string;
            'openai/widgetAccessible'?: undefined;
        } | {
            ui: {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            };
            'openai/outputTemplate': string;
            'openai/widgetAccessible'?: undefined;
        };
        name: string;
        description: string;
        inputSchema: {
            type: string;
            properties: {
                launchId: {
                    type: string;
                    pattern: string;
                };
                planningKey: {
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
        outputSchema?: undefined;
    } | {
        title: string;
        _meta: {
            ui: {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            };
            'openai/outputTemplate': string;
            'openai/widgetAccessible'?: undefined;
        } | {
            ui: {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            };
            'openai/outputTemplate': string;
            'openai/widgetAccessible': boolean;
        } | {
            ui: {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            };
            'openai/outputTemplate': string;
            'openai/widgetAccessible'?: undefined;
        } | {
            ui: {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            } | {
                resourceUri: string;
                visibility: string[];
            };
            'openai/outputTemplate': string;
            'openai/widgetAccessible'?: undefined;
        };
        name: string;
        description: string;
        inputSchema: {
            type: string;
            properties: {
                proposal: {
                    type: string;
                    properties: {
                        contextHash: {
                            type: string;
                            pattern: string;
                        };
                        activities: {
                            type: string;
                            items: {
                                type: string;
                                properties: {
                                    id: {
                                        type: string;
                                    };
                                    mode: {
                                        type: string;
                                        enum: string[];
                                    };
                                    objective: {
                                        type: string;
                                    };
                                    dependencies: {
                                        type: string;
                                        items: {
                                            type: string;
                                        };
                                    };
                                    acceptance: {
                                        type: string;
                                        items: {
                                            type: string;
                                        };
                                    };
                                    validation: {
                                        type: string;
                                    };
                                    blockers: {
                                        type: string;
                                        items: {
                                            type: string;
                                        };
                                    };
                                    principles: {
                                        type: string;
                                        items: {
                                            type: string;
                                        };
                                    };
                                    paths: {
                                        type: string;
                                        items: {
                                            type: string;
                                        };
                                    };
                                };
                                required: string[];
                                additionalProperties: boolean;
                            };
                        };
                    };
                    required: string[];
                    additionalProperties: boolean;
                };
                launchId: {
                    type: string;
                    pattern: string;
                };
                planningKey: {
                    type: string;
                    pattern: string;
                };
                bootstrap?: undefined;
                viewKey?: undefined;
            };
            required: string[];
            additionalProperties: boolean;
        };
        outputSchema: {
            type: string;
            properties: {
                launchId: {
                    type: string;
                    pattern: string;
                };
                projectId: {
                    type: string;
                    pattern: string;
                };
                phase: {
                    type: string;
                    enum: string[];
                };
                version: {
                    type: string;
                    minimum: number;
                };
                expiresAt: {
                    type: string;
                };
                proposalHash: {
                    anyOf: ({
                        type: string;
                        pattern: string;
                    } | {
                        type: string;
                    })[];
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
    })[];
    executionEnabled: boolean;
};
