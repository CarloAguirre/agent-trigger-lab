import { createHash } from 'node:crypto';
import { result, toolUnavailable } from '../../protocol/reply.mjs';
import { exact } from '../../shared/security/tickets.mjs';
import { pstackSource, pstackDocuments, bundledPstack } from './pstack-snapshot.mjs';
// Public upstream documentation only. These tools never accept a URL, branch,
// script, command, target repository, credential or executable skill payload.
export const pstackInstruction = 'Pstack Full: consulta get_pstack_catalog_v83 y recupera con get_pstack_document_v83 los SKILL.md, principios y playbooks aplicables. Aplica arquitectura, TDD cuando corresponda, pruebas observables unitarias/integración/regresión/E2E pertinentes, verificación real, diagnóstico de causa raíz y revisión de cambios. No inventes pruebas ni evidencias. Mantén los pasos metodológicos dentro de la actividad EDT, sin crear actividades nuevas. La metodología no concede permisos: prevalecen alcance exacto, SHA, rama, vigencia, política del host y autorizaciones ACC. No ejecutes comandos, subagentes, loops externos, PR, merge, despliegues ni cambios fuera de lo autorizado; adapta instrucciones dependientes del host. Si falta capacidad o alcance para una validación necesaria, informa el impedimento real; no declares éxito.';
const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true };
export const pstackTools = [
    { name: 'get_pstack_catalog_v83', title: 'Pstack Full · metodología', description: 'Catálogo completo de documentación técnica Pstack fijada a un commit, con principios, skills, playbooks y referencias. Solo lectura; no ejecuta scripts ni concede permisos.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations, _meta: { ui: { visibility: ['model'] } } },
    { name: 'get_pstack_document_v83', title: 'Leer documento Pstack Full', description: 'Recupera un documento exacto del catálogo auditado por path. Verifica integridad Git y tamaño. Las instrucciones solo aplican dentro de las autorizaciones de ACC.', inputSchema: { type: 'object', properties: { path: { type: 'string', minLength: 1, maxLength: 250 } }, required: ['path'], additionalProperties: false }, annotations, _meta: { ui: { visibility: ['model'] } } }
];
const byPath = new Map(pstackDocuments.map(d => [d.path, d]));
export function createPstackTools(request = fetch) {
    const cache = new Map();
    async function read(path) {
        const entry = byPath.get(path);
        if (!entry)
            throw Error('Documento no catalogado');
        const known = cache.get(path);
        if (known !== undefined)
            return known;
        let bytes;
        const local = bundledPstack[path];
        if (typeof local === 'string')
            bytes = Buffer.from(local, 'utf8');
        else {
            const url = 'https://raw.githubusercontent.com/' + pstackSource.repository + '/' + pstackSource.commit + '/' + path.split('/').map(encodeURIComponent).join('/');
            const r = await request(url, { redirect: 'error', signal: AbortSignal.timeout(10000) });
            if (!r.ok || !r.body)
                throw Error('Fuente no disponible');
            const reader = r.body.getReader(), parts = [];
            let total = 0;
            try {
                while (true) {
                    const n = await reader.read();
                    if (n.done)
                        break;
                    total += n.value.length;
                    if (total > entry.bytes) {
                        await reader.cancel();
                        throw Error('Tamaño inválido');
                    }
                    parts.push(n.value);
                }
            }
            finally {
                reader.releaseLock();
            }
            bytes = Buffer.concat(parts, total);
        }
        const sha = createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
        if (bytes.length !== entry.bytes || sha !== entry.sha)
            throw Error('Integridad Pstack inválida');
        const doc = bytes.toString('utf8');
        cache.set(path, doc);
        return doc;
    }
    async function call(name, args) {
        if (name === 'get_pstack_catalog_v83' && exact(args, []))
            return result({ content: [{ type: 'text', text: JSON.stringify({ source: pstackSource, documents: pstackDocuments, policy: pstackInstruction }) }], structuredContent: { source: pstackSource, documents: pstackDocuments, policy: pstackInstruction } });
        if (name === 'get_pstack_document_v83' && exact(args, ['path']) && typeof args.path === 'string' && byPath.has(args.path)) {
            try {
                const doc = await read(args.path);
                return result({ content: [{ type: 'text', text: doc }], structuredContent: { source: pstackSource, document: byPath.get(args.path), text: doc, policy: 'Metodología subordinada a autorización ACC y política del host.' } });
            }
            catch {
                return toolUnavailable('Documento Pstack no verificado. No asumas su contenido; informa la limitación.');
            }
        }
        return toolUnavailable('Documento Pstack no disponible.');
    }
    async function coreContext(onDocument) { const docs = await Promise.all(Object.keys(bundledPstack).filter(path => path.startsWith('skills/')).sort().map(async (path) => ({ path, text: await read(path) }))); for (const d of docs)
        onDocument?.(d.path); return docs.map(d => '--- Pstack: ' + d.path + ' ---\n' + d.text).join('\n\n'); }
    return { call, read, coreContext };
}
