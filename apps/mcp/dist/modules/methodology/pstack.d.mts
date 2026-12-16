import { type RpcReply } from '../../protocol/reply.mjs';
export declare const pstackInstruction = "Pstack Full: consulta get_pstack_catalog_v83 y recupera con get_pstack_document_v83 los SKILL.md, principios y playbooks aplicables. Aplica arquitectura, TDD cuando corresponda, pruebas observables unitarias/integraci\u00F3n/regresi\u00F3n/E2E pertinentes, verificaci\u00F3n real, diagn\u00F3stico de causa ra\u00EDz y revisi\u00F3n de cambios. No inventes pruebas ni evidencias. Mant\u00E9n los pasos metodol\u00F3gicos dentro de la actividad EDT, sin crear actividades nuevas. La metodolog\u00EDa no concede permisos: prevalecen alcance exacto, SHA, rama, vigencia, pol\u00EDtica del host y autorizaciones ACC. No ejecutes comandos, subagentes, loops externos, PR, merge, despliegues ni cambios fuera de lo autorizado; adapta instrucciones dependientes del host. Si falta capacidad o alcance para una validaci\u00F3n necesaria, informa el impedimento real; no declares \u00E9xito.";
export declare const pstackTools: ({
    name: string;
    title: string;
    description: string;
    inputSchema: {
        type: string;
        properties: {
            path?: undefined;
        };
        additionalProperties: boolean;
        required?: undefined;
    };
    annotations: {
        readOnlyHint: boolean;
        destructiveHint: boolean;
        openWorldHint: boolean;
        idempotentHint: boolean;
    };
    _meta: {
        ui: {
            visibility: string[];
        };
    };
} | {
    name: string;
    title: string;
    description: string;
    inputSchema: {
        type: string;
        properties: {
            path: {
                type: string;
                minLength: number;
                maxLength: number;
            };
        };
        required: string[];
        additionalProperties: boolean;
    };
    annotations: {
        readOnlyHint: boolean;
        destructiveHint: boolean;
        openWorldHint: boolean;
        idempotentHint: boolean;
    };
    _meta: {
        ui: {
            visibility: string[];
        };
    };
})[];
export declare function createPstackTools(request?: typeof fetch): {
    call: (name: string, args: unknown) => Promise<RpcReply>;
    read: (path: string) => Promise<string>;
    coreContext: (onDocument?: (path: string) => void) => Promise<string>;
};
