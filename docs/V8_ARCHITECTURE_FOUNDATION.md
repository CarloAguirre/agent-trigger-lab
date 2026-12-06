# v8.0 — Architecture foundation (incremental)

Base: v7.4, stabilized before refactoring. Work only on the isolated architecture branch; no merge, deploy or pilot execution.

## Increment 1: shared contract foundation

- Migrate the public package entry, existing request/response DTOs and existing request validators to strict TypeScript (.mts to preserve Node ESM).
- Generate runtime and declarations from the same source; build before web/API/MCP consumption. Keep the previous source entry as a compatibility re-export.
- Preserve existing enum wire values, limits, validation semantics, schema versions, and request/response names. Enums and constraints are shared; raw TypeScript types alone do not validate input.
- Leave remaining direct-import legacy contract modules in place pending migration. Do not change HTTP or MCP behavior.

## Increment 2: NestJS project module

- The normal dev entrypoint now starts NestJS for the three exact project list/detail/import routes. Existing local HTTP server is a temporary security and compatibility boundary; it checks Host, Origin, bearer and same-origin POST before invoking Nest. Nest has no separate listener.
- AppModule, ProjectsModule, ProjectsController, ProjectsService and an injectable persistence port; file store remains the single source of truth. The XLSX worker and import service are shared with the old entrypoint. DTO implements shared contract; strict global ValidationPipe plus exact raw shape and payload limits.
- Existing runner, planner, integrations and historical routes stay on the compatibility handler until individually migrated. No DB, Swagger, or package-manager migration in this slice. Build API before startup; direct old compatibility entrypoint remains available. TS source changes require rebuilding the API during this transition.
- New Nest HTTP regression exercises the actual migrated routes, a synthetic XLSX, legacy routing and authorization.

## Increment 3: NestJS integrations module

- Seven existing integration endpoints now dispatch to NestJS controllers and a typed injectable service. DTO classes implement shared requests and retain exact raw-shape checks, 150000-byte limit, no implicit numeric coercion, explicit HTTP 200 on POST, and the existing local security boundary.
- Both migrated and legacy code use the same integration store and project existence check. GitHub CLI reads, repository/branch/workflow validation, ChatGPT URL association, Pstack configuration and local health remain in the tested legacy adapter until its TypeScript/persistence migration. No credentials or external authorization changes.
- Added HTTP and DTO regressions with fake GitHub and health responses; no live GitHub writes or MCP session dispatch from tests.

## Increment 4: NestJS planning and channel

- Seven existing planner and planning-channel routes migrate together to a typed controller/service. Both use one per-project mutation lock and the same injected planner/channel instances as the remaining runner. Exact raw JSON keys, 150000-byte limit, authorization, explicit HTTP 200, and schema-specific graph validation are preserved.
- Shared contracts describe context, state, scoped proposals, responses and channel jobs. Decorated nested DTOs validate inputs; the original proposal is passed unchanged to the domain validator so the existing JSON-based hash and ordering are retained.
- Tests exercise real HTTP requests with synthetic projects and fake read-only GitHub, actual in-process planning bridge, DAG rejection, explicit hash approval, concurrent operations, stale config, one-use tickets and persisted state. No execution or new permissions.

## Increment 5: NestJS orchestration

- Seven exact runner routes now use a NestJS controller, service and typed DTOs. Existing general and pilot engines are injected once and shared with the compatibility handler; existing engine selection, lifecycle, concurrency, ticket visibility and Stop semantics are retained.
- Existing domain implementations, CI correlation and branch/path policies are not rewritten. Shared runner phases, session phases and human evidence/review contracts are added; the read model remains transitional pending internal TypeScript/persistence migration.
- Raw shape checks retain the existing body limit and reject additional keys, including nested review keys, before DTO transformation. No extra lock blocks Stop, no new authorizations or automatic retries.
- HTTP regression uses real runner and in-process bridge with fake GitHub responses and synthetic projects only. Includes no unapproved general run, ticket gating, CI failure/repair, human checkpoint, and legacy selection compatibility.

## Increment 6: native NestJS HTTP and security

- Normal startup now listens through Nest's own HTTP server (loopback only), with local security middleware for every request, global injected session guard for controller routes, and a global sanitized exception filter. Host/Origin, timing-safe bearer checks, same-origin POST, security headers, exact route matching and raw payload limits stay in force. No public CORS or proxy trust.
- Extracted the previous server's handler/lifecycle; the normal Nest listener uses it solely for the legacy shell, assets, historical task API and invalid-route/method responses. Its compatibility-only mode rejects migrated project actions instead of falling back to old business handlers. The historical direct entrypoint remains available with its original protections.
- One instance per runner, planner and integration store; shutdown closes both engines. No new ports or authorization permissions. Existing raw parsers and JSON adapters remain pending consolidation.
- Regression tests verify Nest owns the listener, middleware/guard and legacy security, exact paths and methods, headers, error sanitization, and confirmed historical task delegation using a fake runner.

## Increment 7: PostgreSQL/TypeORM foundation

- Local PostgreSQL 16 through Docker Compose, loopback port 5456 by default, dedicated volume, explicit connection URL and password. No database connection is required by the normal app yet. The existing JSON stores remain authoritative.
- Nest DatabaseModule and standalone TypeORM DataSource share explicit entity and migration configuration. Synchronization, dropSchema and automatic migration at startup are disabled. The first versioned migration creates project, immutable EDT import, stage and activity entities, foreign keys, indices and checks.
- ProjectSnapshotRepository stores and reconstructs a validated project snapshot in one transaction, preserves source identifiers, WBS repetitions, row and display order, hours, warnings, and date. The same snapshot is idempotent; a conflicting snapshot is rejected; partial writes roll back. JSONB is reserved for auxiliary EDT arrays (assumptions, weekly roadmap, warnings). No live tickets, tokens or credentials are stored.
- CI starts a disposable PostgreSQL service and runs the actual migration/repository integration test in a random schema. Tests require the configured database in CI; local npm test without ACC_TEST_DATABASE_URL skips only that integration test. No existing test or CI check is removed.
- The new repository is not connected to the normal HTTP app yet: internal legacy consumers are synchronous. An explicit importer, backup, reconciliation and coordinated asynchronous store migration are required before database cutover.

### Local database setup

Use .env.example as a guide; do not overwrite an existing .env. Set ACC_POSTGRES_PASSWORD to a unique local password and ACC_DATABASE_URL to the matching URL. Use URL encoding for special characters in the connection URL.

- `npm install`
- `npm run db:up` (Docker required)
- `docker compose ps`
- `npm run db:migrate` (explicit migration against ACC_DATABASE_URL)
- Set ACC_TEST_DATABASE_URL in .env to a disposable local test database, then `npm run db:test`. This creates and drops only a random test schema. Never use a production database for these tests.
- `npm run db:down` stops the service without removing the volume.

The project and activity IDs are preserved rather than regenerated. This increment is a persistence foundation, not historical-data migration. The one-import-per-project model reflects v7; hierarchical EDT and revision history remain planned.

## Increment 8: integration and planning snapshots

- A second additive migration registers project integration snapshots, plan revisions, planned activities and activity dependencies. Composite foreign keys scope each planned activity to the imported project and each dependency to the same plan revision. The initial migration remains unchanged.
- Integration snapshots are validated against the existing configuration shape; nested extra fields (including tokens) are rejected. No live authorization, ticket or credential storage. This is an insert-only migration repository; live integration updates are still handled by the JSON adapter.
- Each stored planner state receives a separate SHA-256 snapshot identifier. The original context/proposal hashes, phase and reviewedAt are preserved. The original JSON property order is kept in a text column and the normalized activity/dependency projection is checked on read. A reviewed snapshot is historical evidence, not permission to start a session. Since v7 stores topologically sorted activities, the original proposal hash cannot generally be recomputed from those rows.
- Actual PostgreSQL regression uses real legacy planner and integration adapters with fake GitHub reads. It verifies separate revisions, repeated imports, hash stability, cross-project scope, foreign keys, DAG checks and rollback of only the new migration.
- No current revision pointer, historical revision reconstruction, execution tables or live cutover in this increment. Only explicitly supplied snapshots are recorded; existing JSON stays authoritative.

## Increment 9: execution evidence snapshots

- Four new TypeORM entities under orchestration/entities: execution snapshots, verification runs (history, repair and current observation), human checkpoints and audit events. Third additive migration. Snapshot IDs are independent of the current runner execution ID; older attempt IDs and dates not recorded by v7 are not reconstructed.
- Immutable repository requires an explicit matching historical plan revision, project, proposal hash, repository, base, workflow and isolated branch. General records require reviewed schema-2 plans; legacy schema-1 records retain their historical review policy. A missing or mismatched plan is rejected for later reconciliation, not silently associated.
- CI observations with no run or conclusion remain incomplete; historical repair evidence and human acceptance remain distinct. Each row is scoped to its snapshot and original activity. Exact state JSON and its digest are preserved; projections are checked on read. These are evidence records, not live sessions or new approval. Known runner state keys only; credential-like field names rejected recursively. Free-text evidence is historical content, not a general-purpose secret scanner.
- Test uses synthetic runner records against actual PostgreSQL and real planner-produced reviewed snapshots; covers idempotency, pending observations, repair, human acceptance, audit, cross-project isolation, tampering and rollback. Existing real runner tests remain unchanged. No live cutover or automatic restoration of active states.

## Increment 10: offline historical JSON importer

- Stop all ACC services and reconcile any active runner before importing. `npm run db:import` scans only the five versioned project stores under ~/.agent-trigger-lab (override ACC_STATE_ROOT explicitly). It validates identities, rejects orphans, unexpected entries, invalid JSON and active records; it runs the same repository writes inside a transaction that is always rolled back on diagnostic success. No backup or persistent database changes in diagnostic mode.
- `npm run db:import -- --apply <digest>` requires the exact diagnostic inventory digest, creates a uniquely named byte-verified backup under the local state root's migration-backups directory, then commits the entire import in one database transaction. All four repositories retain their standalone transactions and expose a checked transaction-scoped operation for the importer. Source is rechecked before commit. Conflicting records roll back the entire database import; backup is retained. No file overwrite, deletion, new approval or session recovery.
- The CLI requires the local acc database and refuses to run while the default API/MCP ports are listening. This is an offline operator workflow, not a global lock against unrelated processes writing the source; keep services stopped throughout. Backups may contain private project content; keep them local and protect access (Windows ACLs are managed by the operator).
- No reconstruction of overwritten historical plans: an execution that cannot match the current on-disk plan is rejected for manual reconciliation. Other legacy task stores are not imported. No cutover; JSON remains authoritative. Repeated identical imports are idempotent, but changed integration/project snapshots require explicit reconciliation, not automatic overwrite.

## Increment 11: asynchronous service persistence boundary

- Project, integration and planning service ports now return promises; orchestration awaits project/config/plan reads, retaining the existing synchronous runner engine selection and authorization checks. The JSON adapter is still the single operational source and is wrapped explicitly in bootstrap; this is not a split-source cutover.
- Workbook parsing and project snapshot construction are separated from persistence. PostgresProjectStore implements the complete ProjectsModule port (list, detail and XLSX import) over TypeORM; list metrics reuse the same summary mapping. Database failures are sanitized and never fall back to file writes. The existing JSON importer uses the same parsing/snapshot construction.
- Real PostgreSQL integration test resolves the adapter through Nest DI, verifies imported historical snapshots, real XLSX creation, metrics, missing IDs and no JSON writes on success or failure. No schema migration or new dependency.
- The adapter is not wired into normal app startup yet: runner internals still call synchronous legacy stores, and integration/plan/execution live writes require current-state pointers and concurrency guarantees. Switch all project consumers together before enabling operational PostgreSQL; do not use dual writes or silent fallback.

## Increment 12: operational integration and planning persistence

- Fourth additive migration adds immutable integration revisions and a per-project current-state pointer. Composite foreign keys prevent cross-project references. A single monotonic version and transaction advisory lock reject stale updates; no timestamp-based plan selection.
- Historical importer initializes explicit pointers from the exact verified JSON inventory inside its existing transaction. After migration 4, run diagnostic then explicit apply with the returned digest to initialize pointers on previously imported records. Existing different pointers are rejected, never overwritten. New PostgreSQL project imports initialize an empty configuration atomically.
- PostgreSQL integration and planner adapters reuse existing GitHub lookup and domain validation functions; async planning channel accepts either adapter. Prepare performs external reads before a version-checked commit; proposal and approval reuse the original hash and review rules. Configuration changes invalidate stale writes; historical snapshots remain available.
- Normal API continues to use JSON until execution persistence and cutover are ready. This increment does not create live execution pointers or restore sessions. Avoid modifying the application between offline import and later cutover; repeat reconciliation if source changes.

## Increment 13: current execution persistence boundary

- Fifth additive migration introduces one current execution pointer per project/engine, with a composite FK to the matching immutable snapshot and a monotonic version. Legacy and general engine records are not merged or selected by timestamp. Historical import initializes the exact pointers from the offline inventory, reports executionStates, and refuses conflicting existing pointers.
- CurrentExecutionStateRepository appends immutable snapshots and advances the pointer atomically with optimistic version checks and the project-state advisory lock. Active writes require the expected project version and exact plan revision. Terminal writes do not require fresh integration configuration. Audit, successful history, resolutions and repair arrays cannot be rewritten. A recovery helper marks an active record interrupted with no restored ticket or emitted turn.
- This is the runner storage boundary, not a replacement for the engine's authorization/state machine. Normal startup still uses JSON. The recovery helper must only be used by a future exclusive runtime owner; actual MCP revocation/reconciliation and async engine conversion are still required before cutover.
- PostgreSQL regression exercises historical pointer initialization, competing updates, stale version rejection, immutable history, recovery and engine-specific foreign keys. No external GitHub/MCP operations are performed by the repository.

## Increment 14: asynchronous general runner

- The existing general engine now awaits a compare-and-swap persistence port; the file adapter retains compatibility, while PostgresRunnerStore uses the exact current execution and reviewed project version. No parallel engine implementation. Projects, integration config and planner can be read asynchronously; durable writes precede external branch creation or ticket exposure.
- Local persistence writes are serialized without holding a lock over remote requests. Operation generations invalidate late responses on Stop; tickets remain in memory. Shutdown marks durable active records interrupted, without restoring permissions. The PostgreSQL adapter is exercised through the real engine and simulated GitHub/MCP.
- Normal app still selects the file adapter. The legacy pilot engine, exclusive runtime ownership and coordinated PostgreSQL cutover remain pending. No live GitHub writes or real MCP sessions are initiated by the new test.

## Increment 15: asynchronous pilot runner

- The fixed schema-1 pilot engine now consumes the same async compare-and-swap port as the general engine. File adapter selects the original versioned store; PostgreSQL adapter binds engine 1 independently of engine 2. Original pilot repository/base allowlist, AST checks, required paths and CI verification are retained.
- Explicit action reservation, generation invalidation on Stop, serialized persistence and in-memory tickets prevent pending writes from issuing a subsequent request after cancellation. Read-only dependency candidates are projected from the plan and are never stored as permissions. Existing schema-1 review semantics are retained, not extended to general projects.
- Real PostgreSQL regression exercises the actual pilot engine with simulated external calls, stop, restart, rearm on unchanged branch and CI evidence. No changes to historical files or external repositories. Normal startup still uses JSON; runtime ownership and coordinated cutover remain pending.

## Increment 16: coordinated PostgreSQL runtime assembly

- Internal Nest bootstrap database option assembles every operational adapter from a single PostgreSQL context, with no project file stores in the compatibility-only handler. Normal launcher is unchanged; operator cutover and durable activation are separate steps.
- A dedicated PostgreSQL session owns an advisory lock scoped to the schema. Historical importer and migration CLI take the corresponding offline lock. Startup validates migrations and current states, revokes project activity/planning sessions, and marks active execution records interrupted before serving HTTP. No automatic turn or branch creation.
- Both runners track outstanding action/tick promises and drain them on shutdown; cancellation precedes draining and final revocation follows it. Nest closes its listener before disposing persistence. Lease loss rejects subsequent HTTP requests. This is cooperative ownership, not distributed fencing; hard process termination, lease-loss policy and persistent no-fallback cutover must be addressed before enabling the normal launcher.
- PostgreSQL HTTP integration test covers contention, recovery, database-backed project detail and integration write, immutable original JSON and lease release. External calls simulated.

### Increment 16 shutdown regression correction

- Native Nest lifecycle provider (beforeApplicationShutdown/onApplicationShutdown) now owns coordinated cleanup; do not monkey-patch the NestFactory application proxy. Both raw listener close and Nest close share an idempotent cleanup promise, and Nest awaits runtime revocation, advisory unlock and context disposal. Regression retains the real lock reacquisition assertion and verifies revocation and a second complete runtime lifecycle. No forced exit in the normal test command.

## Increment 17: explicit PostgreSQL cutover

- Sixth migration stores a singleton activation identity and source digest. Offline `npm run db:activate` checks exact previously imported records; `npm run db:activate -- --apply <digest>` commits the identity and writes a matching local marker, with a verified historical backup. Missing, stale or extra records reject activation. Empty fresh inventories are supported only with an empty database. A failed local marker write leaves startup disabled; repeat offline before operating. Historical imports are refused after activation; schema rollback cannot delete the activation table.
- Normal Nest launcher requires the matching local and DB markers and local PostgreSQL URL; no JSON fallback or legacy standalone HTTP launcher. Legacy task history stays accessible in the compatibility surface, not migrated project operations. Programmatic JSON adapters remain for regression tests only before activation. Root .env remains temporary pending per-app configuration.
- Developer launcher waits for MCP and emitter readiness before API startup and requests orderly API shutdown via IPC before stopping other children. Hard termination still requires startup revocation/reconciliation. Lease loss rejects new HTTP operations and initiates shutdown; outgoing activity/plan authorization checks ownership. This remains local cooperative ownership, not a distributed fencing guarantee.
- New integration regression verifies missing import, diagnostic, exact digest, marker mismatch, import refusal, no JSON fallback, successful activated runtime and rollback protection.

## Increment 18: conventional Nest source layout

- Native TypeScript application files now live directly under `apps/api/src/`: `main.ts`, `app.module.ts`, `bootstrap.ts`, `modules/`, `database/`, `security/` and `common/http/`. Project import DTO lives in its owning module. The temporary `src/nest/` directory is removed.
- Build output is `apps/api/dist/main.js`, with matching module and database paths. Build clears the old generated dist directory before compilation so stale entrypoints cannot hide incorrect imports. Migration and activation scripts, launcher and integration tests use the new output paths.
- This increment is a structural move only: all six migration names and SQL definitions, storage activation, authorization and runner logic remain unchanged. Legacy JavaScript modules and declaration bridges remain until their separate TypeScript conversion; Nest CLI and per-app environment configuration are still pending.

## Next increments (not implemented)

1. TypeScript internal adapters, response mappers and folder consolidation; add Swagger without exposing privileged routes. Retire historical compatibility only after parity.
2. Expand entities for integrations, plans, executions and evidence. Convert synchronous store consumers to async persistence ports; reconcile historical import diagnostics and implement an explicit cutover. Preserve plan hashes and execution history. Do not persist live tickets/credentials as plaintext.
3. Incremental React TSX migration with full strict typecheck and shared Desktop bundle; preserve legacy fallback and verify the actual host separately.
4. Remaining MCP/contract TypeScript migration and architecture boundary checks, then resume handoff roadmap (hierarchical planning, secure Workspace approval/Play, handoff, multi-agent).

Keep the existing regression suite; require green CI per increment, and separate Desktop acceptance from simulated MCP tests. No new autonomous execution permissions.

### Increment 19 — Projects TypeScript domain
EDT normalization, snapshot creation and project metrics are implemented in strict TypeScript under Projects/domain; workbook subprocess orchestration lives in Projects/services; historical file storage is separated into its own adapter. Existing JS import paths are forwarding modules, not duplicate implementations. The XLSX XML parser and worker stay unchanged for now. The activation marker, database schema and engine authorization are unchanged.

### Increment 20 — XLSX infrastructure in strict TypeScript
The XML parser and isolated worker are now under Projects/infrastructure, and the import service invokes the compiled worker directly. Original compatibility paths forward to the compiled implementation. Namespace-aware parsing, DTD rejection, allowed relationships, compressed/decompressed size caps, depth/row/column limits, formula cached-value requirements and subprocess memory/time limits remain in effect. No database or authorization changes.

### Increment 21 — Integrations TypeScript domain
Repository/ref/SHA and chat URL policies, GitHub read-only discovery, selection resolution, local health checks and the historical file adapter are now strict TypeScript. Both PostgreSQL and compatibility adapters consume one implementation. Unknown external JSON is narrowed before projection; malformed repository metadata and active workflow metadata fail closed instead of creating incomplete configuration. No new GitHub write commands, network destinations, session permissions, migrations or schema changes.

### Increment 22 — Planning domain and state
Plan validation (including DAG and original JSON digest), context construction, state transitions and historical file storage now live in strict TypeScript under Planning. PostgreSQL repositories import the typed implementation directly; the MCP bridge still uses the same implementation through a forwarding module. Standalone MCP workspace launch builds the API first. The planning channel remains JavaScript for a separate increment. No changes to schema, approval semantics or methodology pin.

### Increment 23 — Planning channel TypeScript
The API-side MCP planning channel is compiled from strict TypeScript, with typed bridge requests, job responses and planner ports. Eligibility comes directly from the existing shared pilot and generic policies; the API no longer imports the MCP server module to obtain the pilot eligibility function. Existing dispatch, sync, cancel, validation-before-persistence and explicit plan approval semantics are retained. The HTTP endpoint and timeout are unchanged. The compatibility module only re-exports the compiled channel. No schema or runner authorization changes.

### Increment 24 — Orchestration shared infrastructure
Runner interfaces, promise drain, historical compare-and-swap file adapter, GitHub CLI transport and MCP activity transport are now strict TypeScript under Orchestration. Both unchanged JavaScript engine bodies consume these implementations; PostgreSQL runtime also uses the same transport. Fixed PostgreSQL runtime routing of optional workspace-details projections to the existing dedicated emitter endpoint instead of the activity endpoint. No new routes, permissions, migration, state-machine transitions or GitHub commands. Existing compatibility exports retain their identity.

### Increment 25 — Typed runner concurrency coordinator
Both engines now consume a shared strict TypeScript concurrency implementation, instantiated separately for each engine. AsyncLocalStorage operation identity, generation invalidation, local per-project persistence queues and cleanup are extracted without changing the engines' state transitions, stop ordering, remote calls or lock scope. A behavioral regression verifies independent queues, rejection recovery, stale generations and shutdown invalidation. Existing runner cancellation and shutdown integration tests remain unchanged.

### Increment 26 — General runner verification domain
Extracted exact branch/workflow binding, commit parent and reviewed-path verification, first-attempt CI correlation, job evidence and explicit repair eligibility from the general engine into a strict TypeScript domain module. The engine keeps its original async flow, state transitions and existing guard ordering; it now calls these typed evidence functions. External malformed responses are rejected, including invalid provided job counts. New pure behavioral tests complement existing end-to-end runner tests. No new permissions, schema or migrations. The rest of the general engine remains JavaScript pending migration.

### Increment 27 — General runner durable state and selection
Added schema-2 state, history, audit, repair and blocker-resolution DTOs in shared contracts. Extracted reviewed-plan binding, initial durable state, audit-preserving transition projection, remaining blocker selection and human evidence projection into a strict TypeScript domain module. The engine invokes these functions at the existing points, preserving its I/O ordering and authorization flow. No new state transition policy or schema migration. Historical records are not rewritten. The asynchronous engine body remains JavaScript until a subsequent increment.

### Increment 27 follow-up — explicit null guard and future integration roadmap
The initial increment failed CI typechecking (TS18047 in general-state.ts). Explicitly reject a missing planner before reading its fields; add regression for null plan. No authorization or persistence change. The proposed product integration gate requires green CI on the exact candidate, with environment-specific local checks and no redundant full-suite execution. This does not change the current collaborative v8.0 refactoring workflow: provide commit and commands for local build and regression validation, report observed CI status, and continue after validation. See PRODUCT-VISION.md, "ACC Local Execution & Integration", for the high-priority post-v8.0 initiative (local executor, editor connector, feedback and protected DEV/QA integration). No new runtime/editor work in this increment.

### Increment 28 — General runner strict TypeScript
The schema-2 engine now lives in Orchestration/services/general-runner.ts, with typed operation context, durable state, action responses, queues, timers, selected tasks, CI evidence, human resolution, and external response boundaries. Nest bootstrap and PostgreSQL runtime use the compiled implementation directly; the old .mjs path only re-exports it. Existing state transitions, authorization order, exact GitHub commands, polling, repair bounds, Stop and shutdown behavior remain. Reject invalid engine identity/required state fields and malformed external session/ticket responses. No migration, new tool, or additional permission. Regression covers implementation identity and cross-engine state rejection; existing general engine and PostgreSQL tests remain.

### Increment 29 — Historical pilot domain and shared policy
Extracted the independent TypeScript AST contract verification and initial reviewed pilot activity selection to Orchestration/domain/pilot-verification.ts. The fixed synthetic TaskFlow scope, dependency classification and CI-backed blocker resolution now compile from shared contracts/policies/taskflow-scope.mts; both API and MCP use the same implementation, with the original MCP module forwarding for compatibility. Preserve the exact stage paths, instructions, evidence conditions, and human acceptance rules. Reject malformed file entries and missing initial activity explicitly. Existing pilot engine body remains unchanged apart from imports; no new permissions, dependencies, migrations or execution against real repositories.

### Increment 30 — Historical pilot strict TypeScript
The historical schema-1 runner now compiles from Orchestration/services/pilot-runner.ts. Shared contracts describe its existing state and history without serializing a new discriminator or rewriting historical records. Nest bootstrap and PostgreSQL runtime consume the same implementation; compatibility entrypoints re-export the compiled runner and AST/eligibility verification. Preserve fixed pilot paths, original main/workflow/CI checks, explicit dependency review, sequence, revocation, reconciliation and shutdown. Invalid engine identity, missing essential fields and malformed external response shapes fail closed. Existing integration tests remain; add implementation identity and cross-engine rejection regression. No additional GitHub commands, MCP tools, migrations or permissions.

### Increment 30 follow-up — stopped historical read compatibility
CI and local validation exposed a regression: a minimal historical STOPPED schema-1 record used by the original Nest orchestration regression lacked activity metadata. Separate the historical read boundary from the operational state guard. GET/status/ticket queries preserve the exact stopped record without inventing fields, and Stop does not rewrite an already inactive record. Start/resume and active processing still require the full pilot state and existing plan, repository and CI checks. Cross-engine records remain rejected. Preserve the original HTTP regression and add direct read-versus-execution regression. No PostgreSQL schema or authorization changes.

### Increment 31 — Shared project policy and decoupled MCP planning
The general repository/ref/path and activity selection policy compiles from contracts/policies/project-policy.mts, preserving the reviewed scope and selection rules; malformed external file entries are rejected. The exact plan coverage, DAG, Pstack pin and JSON SHA-256 validation now compile once in contracts/policies/plan-validation.mts, exposed through the Node-only @agent/contracts/planning subpath rather than the browser-facing root. API compatibility exports retain existing import identities and MCP imports the shared policy, removing its dependency on the API planner source and standalone API prebuild. Historical compatibility entrypoints remain where tests or legacy consumers still require them. No data migration, permission, new dependency or changes to hash serialization. New regression verifies shared identity, malformed inputs and dependency direction. Frontend and MCP application migrations remain pending.

### Increment 32 — Conventional Nest CLI build and native API entrypoint
Added the Nest 11 CLI development dependency, nest-cli.json and tsconfig.build.json with a non-bundled NodeNext/strict build and clean dist output. API build now uses nest build; standalone development uses nest start --watch; standalone start and the existing multi-process development supervisor launch dist/main.js. The supervisor retains its direct child IPC shutdown path (no Nest CLI intermediary). The compiled TypeScript entrypoint loads the existing root .env before bootstrap and preserves sanitized startup refusal and activation checks; the old main.mjs only forwards for compatibility. No environment relocation yet, no new runtime dependencies, no DB or permission changes. Existing root npm commands remain. New tests cover build configuration and native startup refusal without a database activation marker. Install the CLI dependency with npm install before the next local build; no lockfile exists in the current repository, so dependency locking remains a separate foundation task.

### Increment 33 — Application-scoped configuration and Nest ConfigModule
Added @nestjs/config and a typed local runtime configuration loader. Runtime, migration and historical import/activation use the same validation of the local acc database and state root; normal startup still requires the durable activation markers. AppModule exposes the exact resolved runtime settings to Nest ConfigService without implicit .env loading or process-wide configuration lookup; programmatic fixtures retain explicit options. Separate test preload imports only the two test variables. Precedence: process environment > apps/api/.env (runtime) or apps/api/.env.test (tests); root .env fallback ONLY when the relevant app file is absent. Root example now contains Docker Compose settings only. Existing root files work during migration. No credential regeneration, database migration, volume reset or permissions change. Three tests cover precedence, profile isolation, fail-closed validation and ConfigService. Use npm install for @nestjs/config and npm test (or node --import ./apps/api/dist/config/load-testing-env.js --test). Copy existing connection settings into app files and retain existing Docker password/port in root .env; do not commit secrets. Environment overrides from a previous PowerShell session still take precedence.

### Increment 33 follow-up — parseEnv return type
Local and CI typechecking exposed TS2322: Node's parseEnv returns Dict<string>, whose entries may be undefined. Preserve the native return type at the file-reading boundary using ReturnType<typeof parseEnv>; the existing allowlisted projection already excludes undefined values. No casts, runtime changes, credentials or database changes. The existing configuration regression tests remain unchanged.

### Increment 33 follow-up — test discovery
Node's default test discovery treats test-env.ts and the compiled test-env.js as test files, although both are configuration preloads. Rename the preload to load-testing-env.ts and update both test scripts. Nest's clean output build removes the previous compiled name. Keep normal test discovery and all existing tests; add a regression ensuring neither obsolete file exists and both scripts use the renamed preload. No environment precedence, dependency, database or permission changes.

### Increment 34 — Authenticated Swagger/OpenAPI metadata
Added Nest Swagger 11 and explicit request DTO metadata for Projects, Integrations, Planning and Orchestration. Native controllers generate the OpenAPI document once at initialization; exact GET /api/openapi.json serves it only after the existing local Host/Origin/bearer policy and runtime ownership gate. No Swagger UI, interactive execution, separate listener, public documentation, session examples, relaxed CSP or legacy API changes. Schemas describe request shapes; domain semantics remain in existing validators and response schemas are not yet comprehensive. Regression checks all 24 native operations, nested request schemas, authentication, hostile Host/Origin, exact method/path and no session leakage. Install the new dependency with npm install. The user may now split existing .env values by app; no database or migration changes.

### Increment 35 — Retire internal forwarding modules
The remaining legacy HTTP adapter now imports the seven compiled typed domain/service/repository entrypoints directly and its declaration uses the canonical TypeScript ports. Remove six obsolete internal forwarding files (project-import, planning-channel, runner-drain and runner-ports aliases). Preserve root historical entrypoints, existing behavior tests, legacy task UI, and forwarding paths still used by historical callers. Layout tests now exercise actual compiled functions and assert obsolete internal paths are absent. No runtime behavior, database, dependencies, permissions, or CI workflow changes. Further legacy removal requires auditing historical consumers; do not delete their behavior coverage.

### Increment 36 — Dependency inventory and audit evidence
Verified the tracked manifests, current CI install strategy and runtime dependency boundaries. MCP now declares @agent/contracts and the same esbuild version it previously borrowed from Web; its runtime bundle resolves its own declared dependency. Added a regression for manifest/version agreement and actual bundle generation, plus non-mutating audit commands for full and production-only dependency trees. See DEPENDENCY_AUDIT.md for the baseline, limitations, local report collection and targeted remediation policy. The user-reported vulnerability count is not a current advisory report; no vulnerability is claimed fixed until exact resolved-tree evidence and a repeat audit are available. No CI policy, PostgreSQL or execution authorization change. Lockfile reproducibility remains open.

### Increment 37 — First audit-driven remediation
Based on the user's full/runtime npm audit reports, pin Vite 6.4.6 in root and Web (compatible patch recommended by audit), and classify ExcelJS 4.4.0 as a development fixture dependency rather than a production dependency; the actual import worker uses JSZip/saxes. Preserve all XLSX behavior tests and add manifest/installed-version regression. Do not apply suggested major upgrades to TypeORM or Nest CLI, downgrade ExcelJS, or override transitive dependencies blindly. Repeat build/tests and both audits; exact resolved-tree lockfile is still required. See DEPENDENCY_AUDIT.md. No migration, security policy, or CI workflow change.

### Increment 38 — Portable lockfile validation

Confirmed post-remediation audit evidence: no high/critical entries, three moderate runtime entries in the TypeORM/glob/minimatch chain. The supplied local lock is Windows-specific and lacks Linux esbuild/Rollup optional packages. Add a standalone lockfile portability check and synthetic tests; do not version the incomplete lock or change the CI install mode yet. See DEPENDENCY_AUDIT.md. No runtime or permission changes.

### Increment 39 — Reproducible dependency installation

Track the reviewed portable npm v3 candidate and enforce npm run lock:check followed by npm ci in Linux CI, preserving ignore-scripts and mandatory PostgreSQL integration tests. The previous increment passed 139/139 locally and CI. Candidate static validation passed; effective Windows/Linux installations and audit evidence are pending on this increment. No dependency major upgrades, runtime behavior, database or permission changes. See DEPENDENCY_AUDIT.md.

### Increment 40 — Remove ExcelJS development dependency

Replace ExcelJS fixture construction with test-only OOXML generation using the already declared JSZip dependency; retain importer/API/PostgreSQL coverage and add a fixture-format regression. Remove ExcelJS and its unused transitive tree from the portable lockfile without upgrading retained packages. Increment 39 CI succeeded and the supplied reports confirm 10 moderate overall / 3 runtime. New build, full tests and both audits required; residual TypeORM and Nest CLI chains remain open.

### Increment 41 — Residual dependency review and audit regression check

Increment 40 CI succeeded and fresh reports confirm four moderate full / three moderate runtime entries, no high/critical. Retain the intentionally adopted Nest CLI 11 pending a separately validated major upgrade (CLI 12 requires TypeScript 6 per upstream documentation). Add an offline scope/advisory/path-specific audit regression check and four tests. This is not a remediation of the four remaining findings or a CI gate yet. TypeORM uses explicit class arrays in database configuration; complete reachability and compatible remediation review remain open. No runtime, dependency version, lockfile, database or permission changes.

### Increment 42 — TypeORM compatibility and fail-closed predicates

Increment 41 passed 144 local tests and Linux CI; audit regression check passed with the reviewed residual findings. Official TypeORM migration guide identifies the 1.x switch from glob to tinyglobby and changed default invalid WHERE values behavior. Explicitly reject null/undefined high-level WHERE predicates now on 0.3.31; preserve database registration, schema and transaction ownership. Add class-only registry coverage and a real PostgreSQL invalid-predicate regression. No dependency upgrade yet: validate the exact 1.1.4 candidate in an isolated clean archive using the test database and full suite before accepting its lockfile. See DEPENDENCY_AUDIT.md.

### Increment 43 — Isolated TypeORM candidate

Experiment branch experiment/v8-typeorm-v1 at e04c13a3f74567b2101e72117f93bde56e6da4b7 verified exact 1.1.4 in CI 47597461485, including mandatory PostgreSQL 16 tests. The user reports match the downloaded evidence artifact. Full audit 3 moderate, runtime 0, no high/critical.

### Increment 44 — Promote verified TypeORM and enforce audit regression

Promote exact manifest and lock blobs from the verified experiment, without merging its workflow or scripts. Keep Nest CLI 11; tighten audit policy to the three reviewed development entries, reject any runtime finding and enable fresh audit policy in regular CI after tests. Add two regression tests. TypeORM 1.1.4 requires Node >=22.13 within Node 22; root engine declaration alignment remains a follow-up. No runtime source, schema, migration, permissions or main changes. Integrated CI and Windows validation pending. See DEPENDENCY_AUDIT.md.

### Increment 45 — Backend closure audit, first corrective slice

Baseline 82959cbbe9000ecb3d497d38c4790490eb4bfd81: normal CI 47598268900 succeeded; user confirmed local audit regression 3 full / 0 runtime. Local test count for increment 44 was not supplied. Reviewed native startup and composition, four module registration boundaries, database runtime/ownership, local security policy and middleware, compatibility handler, selected domain/service imports, dependency lock and existing regression coverage. This is a targeted review, not an exhaustive security audit or blanket backend closure.

Findings and disposition:
- Native startup uses Nest on loopback, requires validated PostgreSQL configuration and activation, refuses JSON fallback. PostgreSQL runtime acquires exclusive ownership before recovery, checks pending migrations, revokes historical sessions and waits on runner shutdown. Preserve these boundaries.
- Project/integration/planning/orchestration modules use injected ports. Local security checks Host/Origin/bearer and same-origin POST; compatibility-only handler rejects migrated project actions. Historical shell/task API, raw HTTP parsers and file-based test/legacy adapters remain intentional transitional boundaries; do not delete their coverage or grant new authority.
- Root Node >=22 declaration allowed unsupported early Node 22 and odd-numbered majors. Restrict to the currently validated Node 22 line, ^22.13.0, matching TypeORM 1.1.4's lower bound within that line. Update only the root engines metadata in the lockfile; no dependency version changes.
- Five native planning/orchestration files imported the shared project-policy compatibility wrapper by repository-relative paths despite equivalent public exports. Replace these with @agent/contracts; regression checks the native planning/orchestration TS tree. Historical workspace-view, workspace-details and pilot-targets source modules are still referenced and need a separate contract-boundary review before complete closure. Bootstrap's legacy handler and ControlOptions type coupling also remain.
- Remaining work: complete shared contract boundary cleanup (without changing wire behavior), review compatibility handler and operational lifecycle, and produce a final closure decision with explicit remaining risks. The three moderate development audit findings remain reviewed, not remediated. Do not start frontend migration based solely on this slice.
- Two new regression tests; normal CI and local validation required. No PostgreSQL schema/data, migration, permission, main, CI policy or dependency version changes.

### Increment 45.1 — Correct missed policy import

Increment 45 local validation and CI revealed one remaining source-relative project-policy import in file-runner.store.ts. Inspected all 37 TypeScript files in the planning and orchestration modules; this was the only remaining match. Replace it with the existing public @agent/contracts export, keeping the regression unchanged. Four local database tests also failed with ECONNREFUSED 127.0.0.1:5456; restore the local PostgreSQL test service and rerun the full suite with database tests required. No database test skips or dependency changes. Validation of this correction is pending.

### Increment 46 — Public shared contract boundaries

Increment 45.1 passed all 149 local tests with no skips, audit regression 3 full / 0 runtime, and Linux CI run 47653175322. Inspect all 37 native planning/orchestration TypeScript files for repository-relative imports of contracts source. The remaining five imports in four consumers reference pilot-targets, workspace-view and workspace-details. Expose these existing implementations via explicit Node-only package subpaths @agent/contracts/pilot-targets, @agent/contracts/workspace-view and @agent/contracts/workspace-details with their existing declarations. Switch the four backend consumers to public imports, leaving the source modules and historical MCP/test consumers unchanged. This is an interface-boundary change, not a claim that these three shared implementations have been migrated to TypeScript: their existing JS bodies and manual declaration files are retained until the shared/MCP migration can verify behavior. Do not add these Node-only entrypoints to the browser root export (workspace-details uses Buffer).
Strengthen the existing recursive architecture regression to reject any direct packages/contracts/src/ reference in native planning/orchestration TypeScript files; add a regression for public subpath export resolution, declaration presence and exact export identity with historical imports. Existing pilot-target allowlist, workspace validation and projection tests remain unchanged. No dependency graph/lockfile, runtime policy, database, permission or CI change. Build and full local/remote suite pending. Next: compatibility handler and runtime lifecycle review before backend closure.

### Increment 46.1 — Correct architecture-test false positive

Increment 46 local suite reported 149/150, with one false positive from the raw source text matcher: pilot-runner.ts intentionally contains packages/contracts/src/index.ts as the authorized path in the external TaskFlow repository, not an internal module import. CI run 47653706552 failed. Local audit remains 3 full / 0 runtime. Replace the textual scan with TypeScript AST inspection of literal import/export module specifiers, import types, import-equals external module references, dynamic imports and require calls. Retain full recursive coverage of planning/orchestration. Add synthetic positive and negative regression cases including the actual external pilot path. No computed dynamic imports are resolved by this static check. Use the API's existing TypeScript dependency; no changes to production source, pilot allowlist, package manifests, lockfile, PostgreSQL, permissions or CI. Full validation pending.

### Increment 47 — Legacy lifecycle and native runtime options

Increment 46.1 passed 151 local tests with zero skips, audit regression 3 full / 0 runtime, and CI 47654073018. Review bootstrap, PostgreSQL ownership/recovery and compatibility handler. Native startup still requires activation, migrations and exclusive ownership, with no JSON fallback; do not remove historical task endpoints or change their approval requirements. The legacy handler's close previously awaited only the two runner engines, not its own in-flight supervised CLI operations. Add a shutdown gate (after existing auth and origin checks, and again after awaiting historical task request body), track the full dispatched task operation including response and temporary file cleanup, and wait for both engines and tracked tasks with a shared close promise. A failed CLI operation retains the existing 409 response and no automatic retry; draining means waiting for settlement, not proving remote effects were cancelled or succeeded. Keep existing transport timeouts and never force a second publication. Three deterministic tests with fake CLI and synthetic requests cover pending work, late body and failed execution. Move shared composition option types to native config/runtime-options.ts, reused by the legacy declaration, so native bootstrap and PostgreSQL runtime no longer obtain their option types from the historical JS handler. The historical handler remains a runtime dependency of bootstrap for its isolated compatibility surface; no removal of older file adapters or tests. Scope: historical task dispatch and type boundary; does not guarantee cancellation of a remote GitHub operation already in flight, or solve all cross-process races on PostgreSQL ownership loss. Existing ownership recovery and explicit reconciliation remain essential; do not claim distributed fencing for MCP/GitHub. No dependency/lockfile, migration, permission, authorization policy, CI or main changes. Full suite pending.

### Increment 48 — Backend foundation closure

Increment 47 baseline ae6e822045c5228ad1da88be31e9259ae9b2c0d9 passed 154/154 on Windows and on Linux CI 47654551440, no skips, with 3 full / 0 runtime audit findings. See [V8_BACKEND_CLOSURE.md](V8_BACKEND_CLOSURE.md) for the verified acceptance matrix, measured source inventory, explicit residual debt and transition criteria. The native local backend foundation is closed for the planned scope; this is not a declaration of zero JS, exhaustive security, multi-agent readiness or completion of v8.0. Documentation-only increment; no source, dependency, DB, permission or CI modifications. Next increment 49 starts the React TSX migration while preserving compatibility, and later MCP/shared migration follows. Keep actual Desktop acceptance distinct from simulated tests.

### Increment 49 — Frontend TypeScript migration, first slice

Backend closure baseline increment 47 passed 154/154 on both Windows and Linux; increment 48 is documentation only. Frontend inventory: 11 JSX files (ActivityDetailModal, Integrations, LaunchModal, Planner, PlanningChannel, Projects, Runner, components, entry, main, workspace-roadmap), three JS presentation helpers (feature-flags, launch-view, plan-view), one typed API client, three CSS files. Existing Web tsconfig strictly checks .ts only; React and React DOM type packages are not declared. Do not claim TSX conversion yet or introduce broad any/shims.

First migrate feature-flags and launch-view into strict TypeScript with minimal typed presentation inputs derived from shared planning/runner contracts; preserve their runtime semantics, including the presentation-only Web flag, exact temporary code format, missing observations, reconciliation and backend-confirmed activation. JSX consumers import typed implementations directly; original .mjs files re-export them for historical tests/callers. Existing tests remain. Add two tests for export identity, consumer imports and conservative handling of malformed codes. Root test command explicitly enables Node 22 type stripping, including supported early 22.13 versions; no runtime TS syntax requiring transforms, no dependency or lock changes. Vite and both existing esbuild entrypoints remain unchanged; actual Desktop host acceptance is still pending. Next: validate React 19 type dependencies and portable lock in isolation, enable strict TSX checking, migrate shared components then individual feature views; migrate plan-view using typed plan/context projections, expand API response contracts alongside consumers, finally migrate shell and both entrypoints. No UI redesign, changes to execution authorization, database, permissions or main.

### Increment 50 — Isolated React TSX foundation candidate (validated)

Increment 49 passed 156/156 locally and Linux CI 47655189114. Isolated branch experiment/v8-react-types, commit cac5940ee373e4b2d5767305c3e9d8e6a9f6a576, generated exact @types/react 19.2.7 and @types/react-dom 19.2.3 using npm. CI 47655621176 succeeded with portable lock, dependency review, peer resolution, strict typecheck with compile-only TSX fixture, existing Vite and compatibility builds, mandatory PostgreSQL tests and fresh audit gate. User reported 156/156 Windows tests, zero skips and audit regression 3 full / 0 runtime. Downloaded artifact 15990555566, verified SHA-256 77d9e8c0d31ccaf1a0ee1132f562655fa3db88f29ad562fb5733fadd4f8da7a7. Candidate lock package map 476 -> 479, three development-only entries added: @types/react 19.2.7, @types/react-dom 19.2.3, csstype 3.2.4. Zero removals or changed existing dependency entries (except Web workspace devDependencies metadata). Artifact audits 3 moderate full / 0 runtime; no high/critical.

### Increment 50.1 — Promote verified React TSX foundation

Promote byte-identical candidate lock blob 01b11de1fa95c704d56113213c4bbe00922a08b8 (SHA-256 e8725b291961cb6aaf7f1b4c97fdb9266e264eda7d212adedfc21c666d55411c), Web manifest blob 230ddf7c9035fe01ad85260955135b2740fd6769 and TS config blob 258ae8dfab88933413e7f72260bd79300c7794a8. Preserve the compile-only TSX probe from the experiment with positive and negative typing cases. Add one dependency/configuration regression, keeping strict/noEmit and actual React declarations. Do not merge the experimental workflow or lock generation script. Existing React/React DOM 19.2.3, TypeScript 5.6.3, Vite, UI JSX components and bundle entrypoints unchanged. Integrated CI and clean local npm ci/build/test required. Next increment 51 migrates shared components with strict props/events/DOM refs, preserving Vite, compatibility and MCP workspace bundles. No main, permissions, runtime policy or database changes; actual Desktop visual acceptance remains pending.

### Increment 51 — Shared React components in strict TSX

Increment 50.1 passed 157/157 Windows tests with zero skips, audit regression 3 full / 0 runtime and Linux CI 47656305588. Migrate the nine shared visual components Icon, Panel, Metric, Empty, Heading, Badge, Modal, Field and KV from components.jsx to components.tsx. Preserve existing markup, SVGs, class names, labels, defaults and runtime fallback; type the icon names, ReactNode props, key/value tuples, modal callback and HTMLDialogElement ref. Capture the actual dialog node for cleanup instead of reading the possibly cleared ref during unmount. Keep the existing Escape cancellation and closeDisabled semantics. The six direct JSX consumers now use the canonical extensionless module path; retain the original JSX entrypoint as a compatibility re-export. Add compile-only valid/invalid prop fixtures using actual React declarations and two regressions covering the single implementation/consumer imports and actual server-rendered markup using the existing esbuild and React DOM. SSR is not a DOM interaction or visual Desktop test. No new dependencies, lock, styling, API, database, permissions or CI change. Full local/remote validation pending. Next: typed plan projections and planning consumers.

### Increment 52 — Typed planning frontend and roadmap projections

Increment 51 passed 159/159 locally, zero skips, audit regression 3 full / 0 runtime, Linux CI 47657463588. Migrate plan-view to strict TS and Planner/PlanningChannel to strict TSX. Reuse existing shared PlannerState, PlanningContext, ProjectDetail, Integrations, PlanningJob and PlanReview; use typed projections for ordered activities and potentially missing predecessors, distinguish review from execution. Add route-specific planning response overloads to the browser API client; manual JSON proposal submission uses a narrowly scoped unknown-input transport so the authenticated backend remains the authoritative validator and receives the original JSON shape/property order. No browser import of the Node-only planning validator. Preserve existing confirmation dialogs, polling cadence, feature flag, approval semantics, text, markup and styles. Defensive handling of missing context or job/ticket and non-Error rejections; never synthesize a ticket. Original JS/JSX paths remain forwarding compatibility modules; direct consumers use canonical typed implementations. Add compile-only positive/negative fixtures and two projection/boundary regressions; existing plan-view and roadmap tests remain. No dependency, lockfile, backend, database, permissions, CI or main changes. Static response types do not constitute runtime response-schema validation. Full build and suite pending; browser/Desktop interaction acceptance remains separate. Next: typed integrations.

### Increment 53 — Typed integration views

Increment 52 passed 161/161 Windows tests, no skips, audit regression 3 full / 0 runtime and Linux CI 47658245003. Migrate Integrations.jsx to strict TSX and reuse existing shared integration DTOs, typed planner and runner state, real React form events and typed icon names. Extract pure integration-view.ts selection and commit display helpers: preserve configured/default/first branch and workflow preference, reject unavailable selections and invalid numeric IDs before sending an integration request, narrow historical unknown commit fields before display. Keep authoritative GitHub verification and all existing API routes/permissions on the backend; no new connection capability or credentials. Maintain Web compatibility flag, MCP status wording, Pstack default, Drive placeholder, CSS and markup; guard missing tunnel URL at copy boundary. Retain JSX compatibility re-export and update Projects consumer and source-boundary regression. Add compile-only positive/negative fixtures and two behavioral/boundary regressions. No dependencies, lockfile, backend, database, CI, main or permission changes. Full build/test pending; no live GitHub/MCP or Desktop interaction tested in this increment. Next: runner and execution frontend.

### Increment 54 — Typed runner frontend

Increment 53 passed 163/163 local tests and CI 47659155352, audit 3 full / 0 runtime. Move Runner to strict TSX, type action tuple, session observation, lock identity, state projection and notice. Reuse shared DTOs, expose the existing browser-safe context-observation implementation through a public package subpath with declarations (no duplicated handoff policy). Narrow optional context telemetry, keep historical fields optional, preserve confirmations and polling. Only explicit success is displayed as CI approved; human acceptance remains distinct and unconfirmed history does not imply success. Add two behavioral regressions. Preserve legacy JSX forwarding entrypoint, no changes to backend, permission, dependency graph or main. Batch integration requested by user; full CI/local validation pending.

### Increment 55 — Typed launch and activity detail modals

Migrate launch and shared activity detail to TSX, with nullable desktop detail projections and typed runner/planner inputs. Retain original instructions, confirmation/copy behavior, read-only evidence, paths and existing styles. Add compile-time checks of actual runner actions and modal props, one boundary regression, and narrow runner history view to fields shared by pilot and general human/CI entries (no required activity base for human evidence). Keep original compatibility exports. No new authorization, dependency or database changes. Batch validation pending; actual host UI acceptance remains separate.

### Increment 56 — Projects and shared workspace roadmap TSX

Migrate Projects and workspace-roadmap to strict TSX, using shared project models and typed planner/runner/modals. Preserve EDT import, grouping, filters, search, external-team visibility, review confirmation and Play/Stop. Guard missing file/plan and optional scoped paths. Type the already validated Desktop projections at the browser boundary, retain project/proposal/repository snapshot binding, missing detail fallback and original render callback. MCP esbuild now uses TSX entry; legacy JSX forwards. Update source regression and add compile-only/runtime boundary coverage. No permission, database, dependency or main changes. Batch validation pending; no live Desktop acceptance.

### Increment 57 — Typed application shell and entrypoints

Complete native frontend TypeScript migration with main.tsx and entry.tsx. Typed navigation, project summary/detail, historical task display, session form, refresh/selection handling and DOM root. Vite HTML now points to entry.tsx, compatibility build to main.tsx; MCP points to the typed workspace roadmap from increment 56. Keep historical JSX wrappers, CSS, authentication, same-origin transport and UI wording. Update Vite routing test for actual entrypoint and add a full original-module inventory regression. All 15 original frontend functional modules now have TS/TSX implementations; this is an implementation milestone, not validated closure. Batch CI and local validation pending; actual Desktop interaction still pending. No dependency versions, lockfile, DB, permissions or main branch changes.

### Increment 58 — Frontend closure candidate and batched integration

Record the 54–57 batch, exact inventory and observed CI evidence in [V8_FRONTEND_CLOSURE.md](V8_FRONTEND_CLOSURE.md). All original frontend modules have typed implementations and compatibility forwarding entrypoints. Add a source-boundary regression using the existing TypeScript compiler to reject direct legacy/source imports, explicit any types and production typecheck suppressions. Preserve existing tests, dependency graph, styles, backend and CI policy. Final combined Windows build/test/audit and actual Desktop interaction remain pending. After validation, proceed with MCP/shared migration; do not claim integrated v8.0 completion yet.

### Increment 58.1 — Portable compatibility wrapper regression

Increment 58 passed Linux CI 47660773938. Windows local integration reported 168/169 passed, zero skips, with one failure at web-entrypoints.test.mjs:11 for ActivityDetailModal. The tracked compatibility wrapper contains only a forwarding export. Reproduced the old line-based regex failing on the exact wrapper with CRLF: splitting on LF retained CR. Normalize line endings and trim whitespace before comparing allowed forwarding statements, requiring the exact corresponding TSX target. Add a regression for LF, CRLF, empty wrapper, extra implementation code and wrong target. No application code or Git line-ending configuration changes. Expected 170 tests; combined Windows validation pending. Actual Desktop acceptance remains separate.

### Increment 59 — Modular web foundation

Baseline 58.1: 170/170 Windows tests, zero skips, audit 3 full / 0 runtime, Linux CI 47661415697 success. Separate session state and authenticated HTTP transport, workbook reader, hours formatting, icon, modal and visual primitives. Preserve original exports and behavior through forwarding facades, strict noEmit TSX, routes, security, styles and dependency lock. Enable explicit TS extensions for compatibility forwarding where Node tests require them. Native domain services and components move in increments 60–63; architecture gate in 64. No dependency, permission, database or main changes.

### Increment 60 — Project module responsibilities

Extract project import/list/detail, activity row, roadmap and detail composition into modules/projects. Separate file import and roadmap hooks, project service and workbook domain reader. Preserve EDT data, filtering, expansion, review and execution controls, UI markup and legacy entrypoints. Temporary cross-domain imports will be routed through public module exports in 61–63. No new dependencies or behavior authority. Batch validation pending.

### Increment 61 — Planning and integrations boundaries

Separate planner/channel hooks, endpoint service and projections from visual controls; separate integration forms, connection status hooks, endpoint service, typed props and selection logic. Retain exact existing confirmations, polling and backend request semantics. Project detail consumes module public entrypoints. Legacy paths remain facades. No dependency, permission, DB or main changes. Batch validation pending.

### Increment 62 — Orchestration and launch responsibilities

Separate runner hook, endpoint service, action types and projections from visual notices. Extract human-resolution and dependency review controls, context observation/handoff, shared copy field and launch modal; keep existing polling, lock identity, confirmations and authorization handling. Move presentation-only feature flag to config. Legacy paths forward to native modules. No changes to backend execution or permission policies. Batch validation pending.

### Increment 63 — Application, authentication, legacy and workspace modules

Move App composition, navigation/layout, refresh state, legacy task view/service and local session gate/hook/service into real modules. Keep main.tsx as bootstrap only. Extract shared workspace detail modal, roadmap and scoped snapshot store; MCP builds the native workspace entry directly. Add snapshot behavior regression. Preserve read-only Desktop bundle's pure planning projection import; do not pull HTTP/session or application state into that bundle. Keep CSS in original paths because the legacy API serves the raw style/session assets. No backend, dependency, lock, permission or DB changes. Batch validation pending.

### Increment 64 — Recursive modular architecture guard

See [V8_FRONTEND_MODULES.md](V8_FRONTEND_MODULES.md). Expand frontend AST checks recursively to all TS/TSX implementations and protect domain public boundaries, shared independence, visual-to-service separation and the authenticated transport. Detect runtime cycles over resolved literal imports and ensure the read-only Desktop bundle does not reach local HTTP/session/app code. Add one regression; snapshot coverage added in 63. Keep compatibility facades and historical CSS routes. Combined CI and local acceptance pending. No dependency, backend, DB, permission or main changes.

### Increment 65 — MCP modular foundation and public contract boundaries

Baseline 64: 172/172 Windows tests, zero skips, audit 3 full / 0 runtime, Linux CI 47663037269 success. Extract resource loading and the exact public tool catalog from server.mjs into resources/ and protocol/; preserve tool names, metadata, schemas, descriptions, HTML and resource URI order. Replace MCP's direct shared-contract source imports with public package exports. Add inventory and import-boundary regressions. No protocol/authorization/dependency/DB/main changes. Native TypeScript compilation and remaining transport/session splits follow; Windows validation is batched.

### Increment 66 — Strict MCP compiler and typed planning bridge

Declare existing locked TypeScript 5.6.3 and Node types 22.20.7 directly in MCP (workspace manifest/lock metadata only; no package version or tree changes). Add strict NodeNext compiler, root build/typecheck and pretest/predev integration, app startup build. Move planning bridge into modules/planning and share typed exact-key/ticket validation. Preserve historical context shape, one-use ticket lifecycle, proposal hashing/validation, protocol binding, cancellation and expiry. Legacy entrypoint forwards to compiled code. Add two regressions. Runtime context validation remains the existing policy, not full DTO validation. No database, permissions or main changes. Batch CI pending.

### Increment 67 — Typed MCP execution/session bridge

Move activity/session handling to modules/execution in strict TypeScript. Store validated scope metadata separately from the unchanged delivered context, share exact-key and constant-time ticket verification, preserve pilot/generic binding, one-use claims, explicit arming, heartbeat/deadline, stop and final observation behavior. Continue using authoritative shared workspace validators with narrow typed read projections; full shared DTO consolidation remains pending. Add protocol isolation and unchanged context regression. No authorization expansion, dependencies, backend, database or main changes. Batch CI pending.

### Increment 67.1 — Preserve canonical source boundary regression

Increment 65 CI 47663600206 passed. Increment 66 CI 47663709673 passed strict build, but the old nest-layout test read the historical MCP planning bridge wrapper instead of its new implementation. Update that test and MCP import checks to inspect actual typed sources. Explicitly narrow the optional execution session during context accounting. No changes to authority, tests removed, dependencies or runtime paths. Full CI pending.

### Increment 68 — Native MCP resources, registry and HTTP primitives

Compile resource loader, workspace React bundler and catalog as strict TypeScript. Resolve source HTML explicitly from the compiled directory; preserve all existing tool descriptors, HTML, CSP and URI bindings. Historical resource and bundler paths forward to the emitted implementation. Add typed HTTP JSON/port primitives for the subsequent transport split. Keep actual esbuild dependency resolution in MCP. No new dependency or authority changes. Batch validation pending.

### Increment 69 — Native MCP server and transport composition

Replace monolithic server implementation with strict main, public/admin HTTP transport, JSON-RPC dispatch/replies, resource registry, planning/execution tool adapters, legacy diagnostic service and port configuration. Preserve public tools, resources, metadata, error text, size limits, explicit authorization and local-only admin checks. Root historical repair and CI fixtures remain JavaScript with narrow read-only declarations for MCP; no migration of their write operations. Old launcher forwards to compiled main. No dependency graph, backend, permissions, DB or main-branch changes. CI and combined local acceptance pending.

### Increment 70 — MCP architecture gate and native startup

Record native structure and evidence in [V8_MCP_FOUNDATION.md](V8_MCP_FOUNDATION.md). Add recursive typed module boundary and runtime cycle regression, explicitly isolate historical legacy imports, verify all compatibility wrappers forward. Switch MCP package dev/start and root supervisor to compiled main (old direct launcher retained). Preserve UTF-8 across JSON stream chunk boundaries using raw byte limit and single decode; add regression. No package version, backend, DB, permission or CI workflow changes. Final combined build/test/audit on Windows and CI pending. Next: remaining shared contracts and integrated v8.0 acceptance.

### Increment 71 — Compiled shared pilot and observation policies

Migrate pilot-targets and browser-safe context-observation to strict compiled contracts with generated declarations; preserve public and historical export identity, synthetic allowlist, exact hashes, informational handoff and UTF-8 payload measurement. Declare the already locked Node types directly in contracts (workspace metadata only). Remove replaced manual declarations. Add observation regression; shared workspace projections follow. No permission or dependency-version changes. Batch validation pending.

### Increment 72 — Shared workspace projection DTOs and generated validators

Migrate workspace-view/details to strict compiled contracts, add canonical browser-safe DTO types, keep Node-only validator exports, replace MCP casts with actual type guards and Web's duplicate workspace types with shared type exports. Preserve reviewed field projections, detail size and dependency/path checks, exact binding and historical export identity. Reject non-string identifiers previously susceptible to regex coercion. Remove replaced manual declarations. Add behavioral regression; no new authority or dependency changes. Batch CI pending.

### Increment 73 — Integrated foundation acceptance candidate

Record [V8_INTEGRATED_ACCEPTANCE.md](V8_INTEGRATED_ACCEPTANCE.md) and enforce compiled contract exports/generated declarations and exact legacy forwarding identity. 70 CI passed; 71 CI 47664548046 passed 181/181, zero skips, audit 3 full / 0 runtime; 72 CI 47664684797 pending final confirmation at report preparation. No implementation/dependency/database/permission changes in this increment. Combined Windows validation and actual Web/Desktop acceptance required before v8.0 sign-off. Expected 183 tests.

### Increment 74 — Automated foundation acceptance evidence

Record verified increment 73 Linux CI 47664905585 and user-reported Windows 183/183 tests, zero skips and fresh audit 3 full / 0 runtime. See V8_INTEGRATED_ACCEPTANCE.md. Documentation only; implementation baseline remains 098352173b1e83db410f49bbc73a7c48fc08169e. Actual Web/Desktop smoke, authorized synthetic scoped session if needed, and shutdown/restart acceptance remain outstanding. No main merge, deployment, database, permission or dependency changes.
