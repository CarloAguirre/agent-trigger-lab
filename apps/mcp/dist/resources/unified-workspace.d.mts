export declare const unifiedWorkspaceResource: {
    uri: string;
    name: string;
    mimeType: string;
};
export declare const unifiedExecutionResource: {
    uri: string;
    name: string;
    mimeType: string;
};
export declare function readUnifiedWorkspace(uri: unknown, execution?: boolean): {
    contents: {
        uri: string;
        mimeType: string;
        text: string;
        _meta: {
            'openai/widgetDescription': string;
            'openai/ui'?: {
                availableDisplayModes: string[];
                preferredDisplayMode: string;
            } | undefined;
            ui: {
                csp: {
                    connectDomains: never[];
                    resourceDomains: never[];
                };
            };
        };
    }[];
} | null;
