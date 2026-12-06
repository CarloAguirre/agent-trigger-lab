# v8.0 — Native MCP modular foundation

Scope: MCP application; historical root diagnostic/repair modules and browser HTML assets remain compatibility boundaries. Baseline 64 passed 172/172 Windows tests, zero skipped, CI 47663037269 and audit regression 3 full / 0 runtime.

## Native structure

- main.mts: composition and loopback startup.
- config/ports.mts: existing ports and loopback bind.
- transport/: public HTTP, local admin HTTP, bounded JSON and port helpers.
- protocol/: catalog, JSON-RPC dispatch and reply shapes.
- modules/planning/: one-use planning exchange and tool adapter.
- modules/execution/: validated activity scope, live session, dispatch and claim lifecycle, tool adapter.
- modules/legacy/: synthetic event and bounded CI evidence, read-only historical repair adapters.
- resources/: resource registry, HTML loader, React Desktop bundler.
- shared/security/: typed exact key, digest and constant-time ticket checks.

All native MCP modules compile with strict NodeNext TypeScript 5.6.3. The declared Node types 22.20.7 and TypeScript version already existed in the lock; only MCP workspace dev metadata was added. Root build, typecheck, pretest and predev include MCP compilation; npm workspace start/dev and supervisor now use compiled main. Historical source entrypoints forward to dist for existing imports. The browser HTML scripts remain historical assets; their host integration is not certified by this migration.

## Verification

65 81d8ec8 CI 47663600206 passed (catalog/resource split and public contract imports).
66 1d79a98 CI 47663709673 strict build passed; old source assertion failed because it inspected a forwarding file.
67 d58648f CI 47663875652 exposed nullable session typecheck error.
67.1 9dd0b40 CI 47663967945 passed after source assertion and explicit session narrowing fixes.
68 8acadb9 CI 47664042056 passed (native resource/catalog/HTTP helpers).
69 a9448e30d27977ad17cf8679148138455f3100a9 composes native MCP; CI 47664217368 pending at report preparation.
70 adds recursive source boundary and runtime import-cycle regression, preserves UTF-8 bytes across HTTP chunks, and switches native startup. Expected 180 tests from 172 baseline (2+2+1+1+2). Final CI and combined Windows validation required.

## Security and compatibility

Preserve 23 public tool descriptors, ten resource URIs, historical CSP and tool result shape, protocol negotiation, public/admin separation, authorization confirmation, one-use tickets, expiry, stop, scope binding, diagnostic restrictions and body limits. Existing malformed-input checks are now explicit typed guards; malformed historical contexts such as non-array activity lists are rejected. JSON body decoding now occurs once after bounded byte collection, preserving non-ASCII plan content across chunk boundaries. No change to permission model, protected branches or PostgreSQL. No new dependency versions, external services or tool authority.

Remaining work: migrate the remaining shared JS implementations (pilot targets, context observation, workspace view and details) to compiled contracts with common projection DTOs; consolidate temporary declarations; verify full v8.0 and interactive Web/Desktop acceptance. Historical root CI/repair modules are deliberately not rewritten as part of the MCP migration. Static AST checks cover literal imports and explicit suppression/any, not arbitrary computed runtime imports or a penetration test. Actual live Desktop and real repository pilot require explicit user acceptance and authorization.

### Follow-up evidence

69 CI 47664217368 passed 178/178, zero skips, audit 3 full / 0 runtime. 70 CI 47664400832 passed. Remaining contracts moved to compiled implementations in 71–72; 72 CI 47664684797 pending final confirmation at report preparation. See V8_INTEGRATED_ACCEPTANCE.md for the final validation gate.
