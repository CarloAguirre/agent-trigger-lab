export interface PstackDocument {
    path: string;
    sha: string;
    bytes: number;
}
export declare const pstackSource: {
    readonly repository: "CarloAguirre/pstack";
    readonly commit: "d478a0dd244b72c5bbac8c98b132c373a3502375";
};
export declare const pstackDocuments: readonly PstackDocument[];
export declare const bundledPstack: Readonly<Record<string, string>>;
