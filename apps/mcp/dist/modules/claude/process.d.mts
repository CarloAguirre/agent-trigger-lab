export interface CommandResult {
    code: number;
    stdout: string;
    stderr: string;
}
export interface CommandOptions {
    cwd: string;
    env: NodeJS.ProcessEnv;
    signal: AbortSignal;
    timeout: number;
    input?: string;
    maxBytes?: number;
    onStdout?: (chunk: Buffer) => void;
}
export type Command = (file: string, args: string[], options: CommandOptions) => Promise<CommandResult>;
export declare function executable(name: string, env?: NodeJS.ProcessEnv): Promise<string>;
export declare const runCommand: Command;
export declare function userEnvironment(env?: NodeJS.ProcessEnv): NodeJS.ProcessEnv;
export declare function validationEnvironment(home: string, env?: NodeJS.ProcessEnv): NodeJS.ProcessEnv;
export declare function diagnostic(value: string): string;
