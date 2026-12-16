import { PORTS, MULTI_CLAIM_PATH, MULTI_LINK_BYTES, multiSecret, validMultiAuthorizedActivity } from '@agent/contracts';
export function createMultiClaimClient(key, request = fetch, port = PORTS.api) {
    if (!multiSecret(key) || !Number.isInteger(port) || port < 1 || port > 65535)
        throw Error('Invalid claim client configuration');
    return async (context) => {
        if (!validMultiAuthorizedActivity(context))
            throw Error('Invalid activity');
        const body = JSON.stringify(context);
        if (Buffer.byteLength(body) > MULTI_LINK_BYTES)
            throw Error('Activity too large');
        const r = await request('http://127.0.0.1:' + port + MULTI_CLAIM_PATH, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body, redirect: 'error', signal: AbortSignal.timeout(20000) });
        if (!r.ok)
            return false;
        const reader = r.body?.getReader();
        if (!reader)
            return false;
        let bytes = 0;
        const parts = [];
        try {
            while (true) {
                const p = await reader.read();
                if (p.done)
                    break;
                bytes += p.value.length;
                if (bytes > 256) {
                    await reader.cancel();
                    return false;
                }
                parts.push(p.value);
            }
        }
        finally {
            reader.releaseLock();
        }
        const value = JSON.parse(Buffer.concat(parts, bytes).toString('utf8'));
        return !!value && typeof value === 'object' && Object.keys(value).length === 1 && value.claimed === true;
    };
}
