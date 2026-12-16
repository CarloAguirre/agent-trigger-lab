declare const tools: ({
    name: string;
    title: string;
    description: string;
    inputSchema: {
        type: string;
        properties: {
            ticket: {
                type: string;
                pattern: string;
            };
            proposal?: undefined;
            action?: undefined;
            code?: undefined;
            taskId?: undefined;
            runId?: undefined;
            phase?: undefined;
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
    _meta?: undefined;
} | {
    name: string;
    title: string;
    description: string;
    inputSchema: {
        type: string;
        properties: {
            ticket: {
                type: string;
                pattern: string;
            };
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
                            required: string[];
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
                                    description: string;
                                };
                            };
                            additionalProperties: boolean;
                        };
                    };
                };
                required: string[];
                additionalProperties: boolean;
            };
            action?: undefined;
            code?: undefined;
            taskId?: undefined;
            runId?: undefined;
            phase?: undefined;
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
    _meta?: undefined;
} | {
    name: string;
    title: string;
    description: string;
    inputSchema: {
        type: string;
        properties: {
            ticket?: undefined;
            proposal?: undefined;
            action?: undefined;
            code?: undefined;
            taskId?: undefined;
            runId?: undefined;
            phase?: undefined;
        };
        additionalProperties: boolean;
        required?: undefined;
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
            visibility?: undefined;
        };
        'openai/outputTemplate': string;
        'openai/ui'?: undefined;
        'openai/widgetAccessible'?: undefined;
    };
} | {
    name: string;
    title: string;
    description: string;
    inputSchema: {
        type: string;
        properties: {
            ticket?: undefined;
            proposal?: undefined;
            action?: undefined;
            code?: undefined;
            taskId?: undefined;
            runId?: undefined;
            phase?: undefined;
        };
        additionalProperties: boolean;
        required?: undefined;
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
            visibility?: undefined;
        };
        'openai/outputTemplate': string;
        'openai/ui': {
            entrypoints: {
                type: string;
            }[];
        };
        'openai/widgetAccessible'?: undefined;
    };
} | {
    name: string;
    title: string;
    description: string;
    inputSchema: {
        type: string;
        properties: {
            action: {
                type: string;
                enum: string[];
            };
            code: {
                type: string;
                pattern: string;
            };
            ticket?: undefined;
            proposal?: undefined;
            taskId?: undefined;
            runId?: undefined;
            phase?: undefined;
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
        'openai/ui'?: undefined;
    };
} | {
    name: string;
    title: string;
    description: string;
    inputSchema: {
        type: string;
        properties: {
            taskId: {
                type: string;
                pattern: string;
            };
            ticket?: undefined;
            proposal?: undefined;
            action?: undefined;
            code?: undefined;
            runId?: undefined;
            phase?: undefined;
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
    _meta?: undefined;
} | {
    name: string;
    title: string;
    description: string;
    inputSchema: {
        type: string;
        properties: {
            ticket?: undefined;
            proposal?: undefined;
            action?: undefined;
            code?: undefined;
            taskId?: undefined;
            runId?: undefined;
            phase?: undefined;
        };
        additionalProperties: boolean;
        required?: undefined;
    };
    annotations: {
        readOnlyHint: boolean;
        destructiveHint: boolean;
        openWorldHint: boolean;
        idempotentHint: boolean;
    };
    _meta?: undefined;
} | {
    name: string;
    title: string;
    description: string;
    inputSchema: {
        type: string;
        properties: {
            runId: {
                type: string;
                pattern: string;
            };
            ticket?: undefined;
            proposal?: undefined;
            action?: undefined;
            code?: undefined;
            taskId?: undefined;
            phase?: undefined;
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
        'openai/widgetAccessible': boolean;
        ui?: undefined;
        'openai/outputTemplate'?: undefined;
        'openai/ui'?: undefined;
    };
} | {
    name: string;
    title: string;
    description: string;
    inputSchema: {
        type: string;
        properties: {
            runId: {
                type: string;
                pattern: string;
            };
            phase: {
                type: string;
                enum: string[];
            };
            ticket?: undefined;
            proposal?: undefined;
            action?: undefined;
            code?: undefined;
            taskId?: undefined;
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
        'openai/widgetAccessible': boolean;
        ui?: undefined;
        'openai/outputTemplate'?: undefined;
        'openai/ui'?: undefined;
    };
} | {
    name: string;
    title: string;
    description: string;
    inputSchema: {
        type: string;
        properties: {
            ticket?: undefined;
            proposal?: undefined;
            action?: undefined;
            code?: undefined;
            taskId?: undefined;
            runId?: undefined;
            phase?: undefined;
        };
        additionalProperties: boolean;
        required?: undefined;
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
            visibility?: undefined;
        };
        'openai/outputTemplate': string;
        'openai/widgetAccessible': boolean;
        'openai/ui'?: undefined;
    };
} | {
    name: string;
    title: string;
    description: string;
    inputSchema: {
        type: string;
        properties: {
            ticket?: undefined;
            proposal?: undefined;
            action?: undefined;
            code?: undefined;
            taskId?: undefined;
            runId?: undefined;
            phase?: undefined;
        };
        additionalProperties: boolean;
        required?: undefined;
    };
    annotations: {
        readOnlyHint: boolean;
        destructiveHint: boolean;
        openWorldHint: boolean;
        idempotentHint: boolean;
    };
    _meta: {
        'openai/widgetAccessible': boolean;
        ui?: undefined;
        'openai/outputTemplate'?: undefined;
        'openai/ui'?: undefined;
    };
})[];
export { tools };
