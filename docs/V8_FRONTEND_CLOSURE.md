# v8.0 — Frontend foundation closure candidate

Date: 2026-12-06. Scope: React/TypeScript frontend on refactor/v8-architecture-foundation. Source baseline 76f95648cabece70377d46e84ed000f110742548 (increment 57). Decision: implementation complete for the original frontend migration; final local integration and interactive acceptance remain outstanding. Do not infer production, distributed execution or Desktop readiness from compilation and synthetic tests.

## Evidence

- Increment 53: user reported 163/163 tests, zero skips; audit regression 3 full / 0 runtime; CI 47659155352 succeeded.
- Increment 54 c1e1722d07fd9ffae7dee4ddb30fd0c22f25f000, CI 47660231559 success.
- Increment 55 7077fdb40ff393a880a8a066178370c1bb8ce874, CI 47660325094 success.
- Increment 56 db9f4ab3ec94d2a4d8fb7909aa430c3ec0eb5a5e, CI 47660417341 success. Reviewed log: 167 tests, 167 passed, zero failed/skipped; audit regression 3 full / 0 runtime.
- Increment 57 CI 47660502687 completed successfully. Verified job log: # tests 168; # pass 168; # fail 0; # skipped 0; Audit regression check passed: 3 full / 0 runtime findings; reviewed residual risks remain open..
- Compared tracked changes from increment 53 to 57: no CSS, package lock, API backend source, database migration, CI workflow or permission changes. Web manifest changes only the compatibility build entrypoint; shared manifest adds the existing browser-safe context-observation export. MCP's existing workspace bundle points to the typed entry.
- Inventory: 11 TSX implementations, six TS implementation files (17 total), 11 JSX and three MJS compatibility entrypoints, three CSS files, six compile-only TSX fixture files. All 15 original functional modules have typed implementations, including the previously typed API client. Two additional typed presentation helper modules. File count is not coverage or proof of absence of all untyped external data.
- Reviewed imports and explicit suppression patterns in all 17 implementation files; no direct contracts-source imports or explicit as-any casts/ts-ignore/ts-nocheck found. Legacy forwarding files remain, not duplicated application logic. Vite may resolve an extensionless import via a forwarding file; both paths reach the same implementation.

## Acceptance checklist

| Area | Result / required verification |
|---|---|
| Strict React TSX | Config strict/noEmit/react-jsx includes TS and TSX; real React declarations and compile-only positive/negative cases |
| Browser application | Vite entry.tsx, main.tsx; existing session and same-origin transport; build and routing coverage |
| Compatibility | esbuild main.tsx; historical JSX reexports retained |
| MCP workspace | esbuild workspace-roadmap.tsx; scoped snapshot binding, shared typed detail modal; synthetic bundle tests |
| Planning | Shared DTOs; explicit review and approval; raw manual JSON validated and hashed by server |
| Runner | Typed action tuple and session view; explicit authorization, confirmations and polling remain; CI success distinct from human acceptance |
| Integration | Typed forms and selection; server retains GitHub authorization and verification |
| Local validation | One combined Windows integration at the final HEAD, clean build, full test suite, fresh audit |
| Interactive acceptance | Browser and actual ChatGPT Desktop smoke test still required: session gate, project list/detail, EDT import in synthetic fixture, review and launch/cancel controls, read-only workspace details; no new repository writes |

## Residual debt

- Browser response DTOs describe expected server shape; not comprehensive runtime schema validation. Legacy task summary and runner read projection intentionally tolerate optional historical fields. Shared workspace projection types and context-observation declarations should be consolidated in the MCP/contracts phase.
- Actual Desktop integration and UI interactions have not been validated by these automated builds. Do not claim browser pixel parity from preserved CSS/markup or SSR.
- Keep legacy entrypoints and raw task API while historical consumers exist. Their retirement is independent of native frontend migration.
- Three moderate development audit entries remain reviewed but open. Do not waive new advisories. No new runtime findings in the last confirmed audit.
- Backend closure debt remains as recorded in V8_BACKEND_CLOSURE.md. The MCP server and remaining shared JavaScript implementations still need their own migration. Local runner, distributed fencing, multi-agent and new authority are outside this phase.

## Decision

Proceed to MCP/shared contracts only after combined local integration and review of CI evidence for the final frontend HEAD. This document is a closure candidate and not a declaration of completed v8.0. Preserve protected branch and permissions. The user requested batched increments with separate commits and one local integration; continue this workflow where remote evidence suffices, stop on known failing gates or required human action, and explicitly report any unverified steps.

### Increment 58.1 — Portable compatibility wrapper regression

Increment 58 passed Linux CI 47660773938. Windows local integration reported 168/169 passed, zero skips, with one failure at web-entrypoints.test.mjs:11 for ActivityDetailModal. The tracked compatibility wrapper contains only a forwarding export. Reproduced the old line-based regex failing on the exact wrapper with CRLF: splitting on LF retained CR. Normalize line endings and trim whitespace before comparing allowed forwarding statements, requiring the exact corresponding TSX target. Add a regression for LF, CRLF, empty wrapper, extra implementation code and wrong target. No application code or Git line-ending configuration changes. Expected 170 tests; combined Windows validation pending. Actual Desktop acceptance remains separate.

### Architecture follow-up

58.1 passed 170/170 local tests and Linux CI 47661415697. The subsequent domain-module refactor (59–64) is tracked in [V8_FRONTEND_MODULES.md](V8_FRONTEND_MODULES.md); combined validation is required before closing the frontend architecture phase.
