# v8.0 — Backend foundation closure

Date: 2026-12-06. Scope: native local ACC backend on the isolated refactor/v8-architecture-foundation branch. Decision: ready to begin incremental frontend TypeScript migration, subject to preserving the baseline gates below. This closes the planned backend foundation, not all backend debt, v8.0 as a whole, or production/multi-agent readiness.

## Verified baseline

- Source commit: ae6e822045c5228ad1da88be31e9259ae9b2c0d9 (increment 47).
- Local Windows/PowerShell: user reported 154 tests, 154 passed, 0 failed, 0 skipped, 18.3745687 seconds; audit:check reported 3 full / 0 runtime.
- Linux GitHub Actions run [47654551440](https://github.com/CarloAguirre/agent-trigger-lab/actions/runs/47654551440), job 146097861512: success. Independently reviewed job steps and logs: portable lock, npm ci, build, PostgreSQL 16 mandatory tests, fresh dependency audits and artifact upload all passed. Log reports 154 tests, 154 passed, 0 failed, 0 skipped; audit regression 3 full / 0 runtime. Evidence applies to the source SHA above, not an untested future change.
- Source inventory: 100 .ts files, 6 .d.mts declarations, 9 .mjs files under apps/api/src; 44 .test.mjs files under test/. File counts are not code coverage or an assertion that all backend logic is TypeScript.
- Node 22.13+ within the Node 22 line, TypeScript 5.6.3, NestJS 11, TypeORM 1.1.4, PostgreSQL 16, npm v3 portable lock. No dependency changes in this closure record.

## Acceptance matrix

| Area | Evidence / current implementation | Disposition |
|---|---|---|
| Native startup | dist/main.js, Nest CLI, strict NodeNext build, local configuration; refuses unactivated DB and JSON fallback | Accepted for local foundation |
| Modular HTTP | Projects, Integrations, Planning, Orchestration modules with injected ports, validated DTOs, local session guard; 24 native OpenAPI operations | Accepted; response schema completeness deferred |
| Persistence | Explicit class registry, 16 entities, 6 versioned migrations, no synchronize/dropSchema/migrationsRun; invalid null/undefined high-level WHERE rejected | Accepted; mandatory PostgreSQL integration coverage |
| Historical migration | Diagnostic/import digest, backup, atomic transaction, reconciliation and explicit activation; historical schemas preserved | Accepted; retain offline migration tools |
| Orchestration | General and historical pilot engines compiled from strict TS; reviewed plan, path/ref/CI evidence and explicit human approvals, rejection of cross-engine execution | Accepted for existing single-runtime scope; no new live pilot run in this closure |
| Shared package | Public root and Node-only subpaths; API planning/orchestration AST regression; shared planning and project policy implementation | Accepted at consumer boundary; remaining JS bodies/manual declarations deferred |
| Local security | Loopback listener, Host/Origin/bearer checks, same-origin POST, no proxy trust, CSP, sanitized filter; exact routes | Accepted for current local threat model; not remote access or multi-user RBAC |
| Lifecycle | PostgreSQL ownership/recovery, engine promise drains, historical CLI drain and late-body rejection | Accepted for covered behavior; remote in-flight effects and distributed fencing remain open |
| Dependencies/CI | Exact lock, npm ci, mandatory PG tests, fresh audit regression, zero reported production findings | Accepted for baseline; three moderate dev entries remain open |
| Compatibility | Historical shell/tasks adapter restricted from migrated project actions; file adapters retained for historical/test callers | Accepted transition; no blanket retirement |

## Explicit debt and boundaries

1. D1 — Historical HTTP compatibility: control-server.mjs is the substantial remaining JavaScript adapter (17,090 bytes at baseline); eight small legacy entrypoints/forwarders remain. Preserve historical behavior until consumers are migrated and verified. Raw request parsers and the compatibility adapter are still runtime boundaries.
2. D2 — Shared contracts: pilot-targets, workspace-view and workspace-details expose Node-only package subpaths but retain JS implementations and handwritten declarations. Complete strict TS migration together with MCP/shared consumers; context-observation also remains JS. Static literal-import checks do not resolve computed module paths.
3. D3 — Nest CLI: three moderate full-tree entries (@nestjs/cli, glob, minimatch); no runtime entries or high/critical entries in the observed reports. Preserve the current allowlist/gate and validate CLI major upgrade separately. Reviewed is not remediated or blanket acceptance of future advisories.
4. D4 — OpenAPI: authenticated JSON describes native operations and request DTOs; response schemas are incomplete. No public Swagger UI or interactive privileged actions. Complete response contracts alongside typed clients without broadening access.
5. D5 — Runtime safety: current exclusive PostgreSQL lease, local gates, recovery and drain reduce risk but cannot undo GitHub side effects already dispatched, provide distributed fencing across MCP/GitHub, or establish multi-agent readiness. Retain explicit reconciliation and human authorization. Resolve distributed fencing and local process isolation before granting new autonomous execution authority. No claim of exhaustive security review, penetration testing, full coverage, or live Desktop acceptance from synthetic tests.
6. D6 — Toolchain/API: deprecated TypeORM EntityManager.connection compatibility getter remains; verify replacement in a separate tested change. Node 24/other lines are not validated. No production deployment or operational database migration was performed by this closure.

## Exit decision and next work

The planned native backend foundation is complete for the present scope. Continue on the same isolated branch; preserve baseline 154 tests (including nested tests), do not weaken checks, use fresh audit gate and mandatory PostgreSQL in CI. This increment is documentation-only; subsequent CI validates the documentation commit's checkout. Do not merge or deploy main.

49: start React strict TSX migration with an inventory and one small typed slice, retaining frontend behavior, API contracts, CSS, Vite and compatibility/desktop bundle. Add targeted tests and verify actual Desktop host separately before claiming acceptance. Later migrate the remaining frontend, then MCP and shared contracts, close deferred boundaries and run integrated v8.0 acceptance. After v8.0, prioritize ACC Local Execution & Integration (L0–L4) before the broader multi-agent roadmap, as documented in PRODUCT-VISION.md. The current collaboration remains commit → observed CI → local integration and evidence; the proposed future local runner is not yet implemented.
