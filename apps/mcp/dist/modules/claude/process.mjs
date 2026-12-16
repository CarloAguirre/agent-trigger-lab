import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { realpath } from 'node:fs/promises';
import { isAbsolute, join, delimiter } from 'node:path';
// Native executables only; never route model-supplied strings through a shell.
export async function executable(name, env = process.env) {
    if (!/^[a-z]+$/.test(name))
        throw Error('Invalid executable name');
    const file = process.platform === 'win32' ? name + '.exe' : name;
    for (const part of (env.PATH || env.Path || '').split(delimiter)) {
        if (!isAbsolute(part))
            continue;
        const candidate = join(part, file);
        if (existsSync(candidate))
            return realpath(candidate);
    }
    throw Error('Executable not found: ' + name);
}
function terminate(child) {
    if (!child.pid)
        return;
    try {
        if (process.platform === 'win32') {
            const root = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
            const kill = spawn(join(root, 'System32', 'taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', shell: false });
            kill.on('error', () => { try {
                child.kill();
            }
            catch { } });
        }
        else
            process.kill(-child.pid, 'SIGKILL');
    }
    catch {
        try {
            child.kill();
        }
        catch { }
    }
}
export const runCommand = (file, args, o) => new Promise((resolve, reject) => {
    if (o.signal.aborted || o.timeout <= 0)
        return reject(Error('Cancelled'));
    const child = spawn(file, args, { cwd: o.cwd, env: o.env, shell: false, windowsHide: true, detached: process.platform !== 'win32', stdio: ['pipe', 'pipe', 'pipe'] });
    let stopped = false, done = false, bytes = 0, stdout = [], stderr = [];
    const stop = () => { stopped = true; terminate(child); };
    const timeout = setTimeout(stop, o.timeout);
    const cleanup = () => { clearTimeout(timeout); o.signal.removeEventListener('abort', stop); };
    o.signal.addEventListener('abort', stop, { once: true });
    if (o.signal.aborted)
        stop();
    const append = (chunks, chunk) => { bytes += chunk.length; if (bytes > (o.maxBytes ?? 1024 * 1024)) {
        stop();
        return;
    } chunks.push(chunk); };
    child.stdout.on('data', b => { append(stdout, b); if (!stopped)
        try {
            o.onStdout?.(b);
        }
        catch { /* observation only */ } });
    child.stderr.on('data', b => append(stderr, b));
    child.stdin.on('error', () => { });
    child.once('error', () => { if (!done) {
        done = true;
        cleanup();
        reject(Error('Native executable failed to start'));
    } });
    child.once('close', code => { if (done)
        return; done = true; cleanup(); if (stopped || !Number.isInteger(code))
        return reject(Error('Command cancelled, expired or exceeded output limit')); resolve({ code: code, stdout: Buffer.concat(stdout).toString('utf8'), stderr: Buffer.concat(stderr).toString('utf8') }); });
    child.stdin.end(o.input ?? '');
});
export function userEnvironment(env = process.env) {
    const allowed = new Set(['path', 'home', 'userprofile', 'appdata', 'localappdata', 'systemroot', 'windir', 'comspec', 'pathext', 'temp', 'tmp', 'tmpdir', 'lang', 'lc_all', 'user', 'username', 'logname', 'shell', 'ssh_auth_sock', 'git_ssh_command', 'anthropic_api_key', 'claude_config_dir', 'https_proxy', 'http_proxy', 'no_proxy', 'ssl_cert_file', 'node_extra_ca_certs']);
    return Object.fromEntries(Object.entries(env).filter(([k, v]) => typeof v === 'string' && allowed.has(k.toLowerCase())));
}
export function validationEnvironment(home, env = process.env) {
    const allowed = new Set(['path', 'systemroot', 'windir', 'comspec', 'pathext', 'lang', 'lc_all', 'number_of_processors', 'processor_architecture']);
    return { ...Object.fromEntries(Object.entries(env).filter(([k, v]) => typeof v === 'string' && allowed.has(k.toLowerCase()))), HOME: home, USERPROFILE: home, APPDATA: home, LOCALAPPDATA: home, TEMP: home, TMP: home, TMPDIR: home, CI: 'true', NPM_CONFIG_USERCONFIG: join(home, 'npmrc'), NPM_CONFIG_GLOBALCONFIG: join(home, 'global-npmrc'), NPM_CONFIG_CACHE: join(home, 'npm-cache'), NPM_CONFIG_AUDIT: 'false', NPM_CONFIG_FUND: 'false' };
}
export function diagnostic(value) {
    return value.replace(/(?:Bearer\s+|(?:password|token|secret|api[_-]?key)\s*[:=]\s*)[^\s,;]+/gi, '[redacted]').replace(/\b[a-f0-9]{64}\b/gi, '[redacted]').slice(-12000);
}
