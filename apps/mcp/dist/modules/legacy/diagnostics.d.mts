import { type NormalizedReport } from '../../../../../src/ci-report.mjs';
import { type RpcReply } from '../../protocol/reply.mjs';
type SyntheticReport = {
    id: string;
    taskId: 'LAB-001';
    source: 'synthetic';
    status: 'PASS' | 'FAIL';
    createdAt: string;
    checks: {
        unitTests: 'PASS' | 'FAIL';
    };
    error: string | null;
};
export type Log = (message: string) => void;
export declare function createDiagnostics(log: Log): {
    publishCi: (body: unknown) => {
        status: number;
        body: {
            error: string;
            report?: undefined;
        };
    } | {
        status: number;
        body: {
            report: NormalizedReport;
            error?: undefined;
        };
    };
    emit: (body: unknown) => {
        status: number;
        body: {
            error: string;
            report?: undefined;
        };
    } | {
        status: number;
        body: {
            report: SyntheticReport;
            error?: undefined;
        };
    };
    tool: (name: string, args: unknown) => RpcReply;
};
export {};
