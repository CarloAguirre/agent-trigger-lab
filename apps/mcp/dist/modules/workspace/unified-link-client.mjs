import { PORTS, UNIFIED_LINK_PATH, UNIFIED_PLANNING_BYTES, unifiedSecret, validUnifiedLinkRequest, validUnifiedLinkReply, validUnifiedStatus, validUnifiedPlanningContext, validUnifiedExecutionStart } from '@agent/contracts';
// Fixed loopback destination. No forwarding of caller-selected URLs or headers.
export function createUnifiedLinkClient(key, request = fetch) {
    if (!unifiedSecret(key))
        throw Error('Invalid unified link configuration');
    async function call(data) {
        if (!validUnifiedLinkRequest(data))
            throw Error('Unified workspace unavailable');
        const limit = data.action === 'context' ? UNIFIED_PLANNING_BYTES : 4096;
        if (Buffer.byteLength(JSON.stringify(data)) > (data.action === 'submit' ? UNIFIED_PLANNING_BYTES : 4096))
            throw Error('Unified workspace unavailable');
        const response = await request('http://127.0.0.1:' + PORTS.api + UNIFIED_LINK_PATH, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify(data), redirect: 'error', signal: AbortSignal.timeout(data.action === 'start' ? 90000 : 5000) });
        if (!response.ok)
            throw Error('Unified workspace unavailable');
        const length = response.headers.get('content-length');
        if (length !== null && (!/^\d+$/.test(length) || Number(length) > limit))
            throw Error('Unified workspace unavailable');
        const reader = response.body?.getReader();
        if (!reader)
            throw Error('Unified workspace unavailable');
        const parts = [];
        let bytes = 0;
        try {
            while (true) {
                const part = await reader.read();
                if (part.done)
                    break;
                bytes += part.value.length;
                if (bytes > limit) {
                    await reader.cancel();
                    throw Error('Unified workspace unavailable');
                }
                parts.push(part.value);
            }
        }
        finally {
            reader.releaseLock();
        }
        return JSON.parse(Buffer.concat(parts, bytes).toString('utf8'));
    }
    return {
        async link(id, bootstrap) { const value = await call({ action: 'link', launchId: id, bootstrap }); if (!validUnifiedLinkReply(value) || value.status.launchId !== id)
            throw Error('Unified workspace unavailable'); return value; },
        async status(id, session) { const value = await call({ action: 'status', launchId: id, session }); if (!validUnifiedStatus(value) || value.launchId !== id)
            throw Error('Unified workspace unavailable'); return value; },
        async context(id, session) { const value = await call({ action: 'context', launchId: id, session }); if (!validUnifiedPlanningContext(value))
            throw Error('Unified workspace unavailable'); return value; },
        async start(id, session) { const value = await call({ action: 'start', launchId: id, session }); if (!validUnifiedExecutionStart(value) || value.status.launchId !== id)
            throw Error('Unified workspace unavailable'); return value; },
        async stop(id, session) { const value = await call({ action: 'stop', launchId: id, session }); if (!validUnifiedStatus(value) || value.launchId !== id || value.phase !== 'STOPPED')
            throw Error('Unified workspace unavailable'); return value; },
        async submit(id, session, proposal) { const value = await call({ action: 'submit', launchId: id, session, proposal }); if (!validUnifiedStatus(value) || value.launchId !== id || value.phase !== 'PLAN_VALIDATED')
            throw Error('Unified workspace unavailable'); return value; }
    };
}
