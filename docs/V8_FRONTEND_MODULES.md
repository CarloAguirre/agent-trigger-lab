# v8.0 — Modular frontend architecture

Scope: local ACC Web and shared MCP Desktop roadmap. Baseline 58.1 passed 170/170 Windows tests and Linux CI 47661415697. The user requested real domain modules, hooks and services before proceeding to MCP. Implementation commits 59–63 preserve existing functionality and historical routes; final batch validation follows 64.

## Structure

- app/: application composition, navigation and theme/refresh state in hooks, sidebar/topbar layouts.
- modules/projects/: project import, list/detail pages, activity and roadmap components, import/roadmap hooks, project endpoint service, workbook reader.
- modules/planning/: plan projections, planner/channel hooks, endpoint service, review and diagnostics UI.
- modules/integrations/: GitHub/config/status hooks, typed forms, connection views, selection projection and endpoint service.
- modules/orchestration/: execution and session hooks, endpoint service, action and observation projections, human resolution, handoff and launch controls.
- modules/auth/: local session gate, hook and verification service.
- modules/legacy/: historical task summary/table and endpoint service.
- modules/workspace/: typed Desktop roadmap entry, shared detail modal and scoped snapshot store.
- shared/: independent visual primitives, copy field, authenticated HTTP transport/session and hours formatting.
- config/: presentation-only feature flag.
- main.tsx and entry.tsx: bootstrap only; historical JSX/MJS and typed facade files remain at original paths for external/test compatibility, not duplicated implementations. CSS remains at original paths because the historical API reads raw assets directly.

## Dependency rules

Visual layers consume hooks/projections/components, not raw HTTP. Hooks coordinate state and invoke domain services. Services use the shared client. Cross-feature access uses index, explicit types, projections or public services entrypoint; shared/config cannot depend on feature/app. Domain and browser code consume public shared contracts, never Node-only contract subpaths. The read-only Desktop workspace graph must not reach the local HTTP client, browser session state or app orchestration. The recursive AST regression checks literal local imports and reexports, explicit any, typecheck suppressions and runtime cycles (type-only edges excluded). This is a static guard, not a complete analysis of dynamic imports or all possible side effects.

## Evidence and boundaries

- 59 cccd2977d517553398fef5b03986b137bf6deb3a CI 47662346095 success.
- 60 a9239ebcee4bc5f790fb9373a83ed4cb3c803e64 CI 47662412548 success.
- 61a 459c432a4bac8e8f597b0f8a9a69a8e90e447dd7 CI 47662586738 success.
- 61b 121af69bc7e1e6f69f7311747e82975267f25d83 CI 47662655448 success.
- 62 4bbd9b57caf45f235723984c4be9387cf5d9abab CI 47662753320 success.
- 63 f83b006163473a2a20de2a336d45fe8d07f52b07, CI 47662893071 pending at report preparation.
- 64 extends the existing architecture gate to the entire nested source tree and adds a Desktop graph regression. No new package dependencies or lock changes. Expected 172 tests (170 baseline + snapshot + graph regression); final evidence and local run still required.

No main, backend, database, permission, stylesheet or CI policy changes. Existing legacy routes and compatibility paths remain. Some smaller UI components still contain local presentation state; no artificial layers or new state-management dependency. API response runtime validation, shared workspace DTO consolidation, MCP server TypeScript migration and interactive browser/Desktop acceptance remain open. This architecture is adapted to ACC and not an audited copy of Aurelia. Next: after the combined Windows validation and CI, proceed to MCP/shared contracts without a local run after every commit.

### Follow-up evidence

64 passed Linux CI 47663037269 and user confirmed 172/172 Windows tests with zero skips and audit 3 full / 0 runtime. Frontend implementation and modular architecture verified by automated gates; interactive acceptance remains open.
