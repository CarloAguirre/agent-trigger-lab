export declare const hostProbeResource: {
    uri: string;
    name: string;
    mimeType: string;
};
export declare function readHostProbeResource(uri: unknown): {
    contents: {
        text: string;
        _meta: {
            ui: {
                csp: {
                    connectDomains: never[];
                    resourceDomains: never[];
                };
            };
        };
        uri: string;
        name: string;
        mimeType: string;
    }[];
} | null;
