import http from 'node:http';
import type { createDispatch } from '../protocol/dispatch.mjs';
export declare function createPublicServer(dispatch: ReturnType<typeof createDispatch>, pstack?: ReturnType<typeof createDispatch>): http.Server<typeof http.IncomingMessage, typeof http.ServerResponse>;
