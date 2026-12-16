import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
// MCP bundles the shared workspace view at runtime. Resolve our declared dependency.
const require = createRequire(import.meta.url);
const { buildSync } = require('esbuild');
export function workspaceReactBundle() {
    return buildSync({ entryPoints: [fileURLToPath(new URL('../../../web/src/modules/workspace/entry.tsx', import.meta.url))], bundle: true, write: false, minify: true, charset: 'utf8', format: 'iife', platform: 'browser', define: { 'process.env.NODE_ENV': '"production"' }, legalComments: 'inline' }).outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
}
