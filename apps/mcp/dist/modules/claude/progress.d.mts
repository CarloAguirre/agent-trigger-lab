export type ProgressSink = (message: string, activityId?: string) => void;
export interface ProgressEntry {
    seq: number;
    at: number;
    message: string;
    activityId: string | null;
}
export declare function createClaudeProgress(now?: () => number): {
    begin(id: string): (message: string, activityId?: string) => void;
    read(id: string, after: number): {
        events: {
            seq: number;
            at: number;
            message: string;
            activityId: string | null;
        }[];
        cursor: number;
    };
};
export declare function assistantLogMessages(text: string): string[];
export declare function createClaudeStream(emit: ProgressSink, paths?: readonly string[]): {
    write(chunk: Buffer): void;
    finish(): Record<string, unknown>;
};
