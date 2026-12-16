import type { IncomingMessage, ServerResponse, Server } from 'node:http';
export declare function json(res: ServerResponse, status: number, body: unknown): void;
export declare function readJson(req: IncomingMessage, limit?: number): Promise<unknown>;
export declare function localPort(server: Server): number;
