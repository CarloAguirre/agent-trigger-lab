export declare const multiAgentResource: {
    uri: string;
    name: string;
    mimeType: string;
};
export declare function readMultiAgentResource(uri: unknown): {
    contents: {
        uri: string;
        text: string;
        _meta: {
            ui: {
                csp: {
                    connectDomains: never[];
                    resourceDomains: never[];
                };
            };
            'openai/widgetDescription': string;
        };
        name: string;
        mimeType: string;
    }[];
} | null;
