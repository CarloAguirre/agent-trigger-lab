export type RpcReply = {
    result: unknown;
} | {
    error: {
        code: number;
        message: string;
    };
};
export declare const result: (value: unknown) => RpcReply;
export declare const error: (code: number, message: string) => RpcReply;
export declare const toolText: (text: string, structuredContent: unknown) => RpcReply;
export declare const toolUnavailable: (text: string) => RpcReply;
