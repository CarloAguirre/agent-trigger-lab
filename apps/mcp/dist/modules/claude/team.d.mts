import type { ProgressSink } from './progress.mjs';
export declare const teamRoles: readonly ["Diseño técnico", "QA y pruebas", "Seguridad y límites", "Integración", "Revisión de código"];
export declare function validateTeamCapacity(value: number): number;
export declare function teamState(emit: ProgressSink, id: number, state: 'RUNNING' | 'DONE' | 'FAILED', label: string): void;
export declare function teamSink(emit: ProgressSink, id: number): ProgressSink;
type SpecialistRunner = (role: string, emit: ProgressSink) => Promise<unknown>;
export declare function runReviewTeam(capacity: number, run: SpecialistRunner, emit: ProgressSink): Promise<string>;
export {};
