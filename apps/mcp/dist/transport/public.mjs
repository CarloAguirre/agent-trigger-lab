import http from 'node:http';
import { json, readJson } from './http.mjs';
import { record } from '../shared/security/tickets.mjs';
export function createPublicServer(dispatch, pstack) {
    return http.createServer(async (req, res) => {
        if (req.url === '/health' && req.method === 'GET')
            return json(res, 200, { ok: true });
        const localPstack = req.url === '/pstack' && pstack && req.socket.remoteAddress === '127.0.0.1' && req.headers.host === '127.0.0.1:' + req.socket.localPort && req.headers.origin === undefined;
        if (req.url !== '/mcp' && !localPstack)
            return json(res, 404, { error: 'not found' });
        if (req.method !== 'POST') {
            res.setHeader('Allow', 'POST');
            return json(res, 405, { error: 'POST only; no SSE stream' });
        }
        let value;
        try {
            value = await readJson(req, 150000);
        }
        catch {
            return json(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON' } });
        }
        const msg = record(value), params = record(msg.params);
        if (msg.jsonrpc !== '2.0' || typeof msg.method !== 'string')
            return json(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid request' } });
        if (Buffer.byteLength(JSON.stringify(msg)) > 4096 && !(msg.method === 'tools/call' && typeof params.name === 'string' && ['submit_taskflow_plan_v67', 'submit_project_plan_v7', 'submit_unified_plan_v81'].includes(params.name)))
            return json(res, 400, { jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32600, message: 'Request too large' } });
        if (msg.id === undefined) {
            res.writeHead(202);
            return res.end();
        }
        try {
            return json(res, 200, { jsonrpc: '2.0', id: msg.id, ...await (localPstack ? pstack : dispatch)(msg.method, params) });
        }
        catch {
            return json(res, 200, { jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: 'Internal error' } });
        }
    });
}
