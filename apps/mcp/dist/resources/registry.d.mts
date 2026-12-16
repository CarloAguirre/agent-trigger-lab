export declare function listResources(): {
    uri: string;
    name: string;
    mimeType: string;
}[];
export declare function readResource(uri: unknown): {
    contents: {
        _meta?: {
            ui: {
                csp: {
                    connectDomains: never[];
                    resourceDomains: never[];
                };
            };
        } | {
            'openai/widgetDescription': string;
            ui: {
                csp: {
                    connectDomains: never[];
                    resourceDomains: never[];
                };
            };
        } | undefined;
        uri: string;
        mimeType: string;
        text: string;
    }[];
} | null;
