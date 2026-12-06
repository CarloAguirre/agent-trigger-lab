# v8.0 — Integrated foundation closure candidate

Date: 2026-12-06. Branch refactor/v8-architecture-foundation. Native implementation baseline b0da30e1008a821ee2d287869453a4db53ddf158 (72). This is an implementation and evidence record, not production release approval.

## Verified milestones

- Backend: [V8_BACKEND_CLOSURE.md](V8_BACKEND_CLOSURE.md), planned native NestJS foundation, strict TS and PostgreSQL; historical compatibility remains.
- Frontend: [V8_FRONTEND_CLOSURE.md](V8_FRONTEND_CLOSURE.md) and [V8_FRONTEND_MODULES.md](V8_FRONTEND_MODULES.md), 64 passed 172/172 Windows and Linux CI 47663037269.
- MCP: [V8_MCP_FOUNDATION.md](V8_MCP_FOUNDATION.md), 69 passed 178/178 (CI 47664217368), 70 CI 47664400832 passed.
- Contracts: 71 68c7dd4 compiled pilot/context observation, CI 47664548046 verified 181/181, zero skips, audit 3 full / 0 runtime. 72 b0da30e compiled shared workspace view/detail and canonical DTOs. 72 CI 47664684797 pending final confirmation at report preparation.
- 73 protects compiled public exports, historical forwarding identity and generated declaration paths. Expected integrated total 183 tests; final CI and Windows validation pending.
- Compared package-lock at 64 and 72: 479 package-map entries both, only apps/mcp and packages/contracts development metadata changed to explicitly declare existing TypeScript and Node types. Zero added/removed package-map entries; no version/integrity changes.

## Required integrated acceptance

1. Pull the isolated branch without force. Check exact HEAD and working tree. Run portable lock check, clean npm ci, full build, full mandatory PostgreSQL test suite, fresh full/runtime audits and regression check. No DB migrations required for this batch.
2. Start the existing local supervisor with its normal configuration (use --no-ngrok for browser-only smoke). Verify local API, web, MCP and local emitter readiness, no unexpected duplicate processes. Do not expose local emitter or API.
3. In local Web, use the normal session code without sharing it. Check session gate, project list, read-only project detail, roadmap filters and activity detail, integration display, navigation, theme, and legacy read view. Use a reviewed synthetic fixture if importing a new EDT. Do not issue Play or write to a repository just to verify UI.
4. In actual ChatGPT Desktop, use the existing MCP plugin and open_project_workspace_v74. Verify panel open is inert, display and resource initialization work, and no execution is authorized merely by opening. Scoped roadmap/detail after session authorization requires a separate explicitly approved synthetic test. Do not send temporary codes or start real repository work without human authorization.
5. Verify graceful local shutdown and restart behavior without a live pilot. Record observed evidence and any discrepancies before calling v8.0 accepted.

## Explicit residual scope

- Real host interaction, scoped synthetic execution acceptance, UI pixel parity and actual external GitHub writes have not been validated by synthetic CI. They remain separate human acceptance.
- Legacy root repair/CI JavaScript and historical HTML assets remain compatibility boundaries. API historical HTTP shell and reviewed backend debt remain. Browser response types are not comprehensive runtime schema validation.
- Three moderate development audit findings remain open; fresh audit must still enforce no production findings. Distributed fencing, local runner/VS Code, remote effects, multi-agent authority, production deployment and penetration testing are not included.
- Do not merge main or expand permissions as part of this foundation candidate.

After acceptance, use the documented L0–L4 ACC Local Execution & Integration roadmap before multi-agent features.
