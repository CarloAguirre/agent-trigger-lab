import { type MultiAuthorizedActivity } from '@agent/contracts';
export declare function createMultiClaimClient(key: string, request?: typeof fetch, port?: number): (context: MultiAuthorizedActivity) => Promise<boolean>;
