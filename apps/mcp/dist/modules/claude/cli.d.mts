import { type ClaudeUsagePhase } from '@agent/contracts';
import { type ProgressSink } from './progress.mjs';
import { type Command } from './process.mjs';
export declare const proposalSchema: {
    type: string;
    properties: {
        contextHash: {
            type: string;
        };
        activities: {
            type: string;
            items: {
                type: string;
                properties: {
                    id: {
                        type: string;
                    };
                    mode: {
                        type: string;
                        enum: string[];
                    };
                    objective: {
                        type: string;
                    };
                    dependencies: {
                        type: string;
                        items: {
                            type: string;
                        };
                    };
                    acceptance: {
                        type: string;
                        items: {
                            type: string;
                        };
                    };
                    validation: {
                        type: string;
                    };
                    blockers: {
                        type: string;
                        items: {
                            type: string;
                        };
                    };
                    principles: {
                        type: string;
                        items: {
                            type: string;
                        };
                    };
                    paths: {
                        type: string;
                        items: {
                            type: string;
                        };
                    };
                };
                required: string[];
                additionalProperties: boolean;
            };
        };
    };
    required: string[];
    additionalProperties: boolean;
};
export declare function claudeArguments(paths: string[], planning: boolean, readOnly?: boolean): string[];
export declare function parseClaudeOutput(stdout: string, planning: boolean): unknown;
export declare const claudeHostPolicy = "En Claude Code, ACC es el ejecutor autorizado de Git, instalaci\u00F3n, build, test, evidencia local y publicaci\u00F3n. T\u00FA planificas o editas archivos del alcance; ACC ejecuta los comandos de validaci\u00F3n tras tus cambios y antes de avanzar. No solicites permiso rutinario para Bash ni acceso a GitHub Actions: no necesitas ejecutarlos t\u00FA. Una comprobaci\u00F3n a\u00FAn no ejecutada se describe en validation/acceptance, no en blockers. Registra blockers solo para impedimentos concretos verificados que ACC y el agente no pueden resolver dentro del alcance; no inventes ni suprimas impedimentos reales. El plan no declara pruebas realizadas. Usa los documentos Pstack completos incluidos a continuaci\u00F3n; consulta el cat\u00E1logo MCP para referencias adicionales.";
export declare function createClaudeCli(file: string, command?: Command): ({ cwd, paths, planning, readOnly, phase, prompt, signal, deadline, emit }: {
    cwd: string;
    paths: string[];
    planning?: boolean;
    readOnly?: boolean;
    phase?: ClaudeUsagePhase;
    prompt: string;
    signal: AbortSignal;
    deadline: number;
    emit?: ProgressSink;
}) => Promise<unknown>;
