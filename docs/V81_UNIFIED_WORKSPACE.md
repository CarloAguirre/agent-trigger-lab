# ACC v8.1 — One-Play workspace

Baseline v8.0: 777703b; 183 automated tests passed locally and in Linux CI at the implementation baseline. User observed successful Web login, project detail, roadmap, integration display and theme change. Desktop v7.4 resource rendered and opened in the side tab; no authorization or dispatch. Restart and populated synthetic session acceptance remain open.

## Target experience

Configure EDT, GitHub and audited Pstack once. ACC derives a conservative planning scope from the verified source/test inventory and development activities; Play is the only routine interaction. Play explicitly authorizes a bounded run; ACC produces one launch prompt. ChatGPT calls a new MCP bootstrap tool, opens the workspace, shows initialization progress, obtains the planning context and submits the plan. ACC validates it against the operator's prior grant, registers the decision and starts the existing verified runner without a second routine approval or code. Both interfaces observe one durable state. Human checkpoints and permission expansion remain explicit. Host-required tool/GitHub confirmations are not bypassed.

## Authority model

- Play is the only routine operator authorization, not a model-issued grant. Derive the planning envelope independently of the proposed plan from the verified inventory; Play authorizes that bounded preview. No implicit repository-wide scope. Observed conventional source/test roots allow new files with exact slash boundaries and existing protected-path denial; nonstandard layouts use exact source files. Actual runner authorization/fencing remains required before writes.
- Bind the grant to project, EDT hash, exact context digest, repository, base SHA/ref, isolated development branch, workflow ID/path and audited methodology commit. Limit activity count, grant lifetime, and existing per-activity exact file lists. Keep a server-owned record; its ID is not a bearer token.
- One-use bootstrap credential exchanges for scoped session credentials, no grant creation from MCP or chat. Separate read/control/dispatch authority, no secrets in visible tool results or logs. Durable compare-and-set lifecycle and revocation must be implemented before enabling automated execution.
- Revalidate live project/config, grant expiry/revocation, plan hash, scope and runner fences before dispatch; keep CI and GitHub checks. Reject the entire out-of-scope plan; do not expand permissions or fabricate approvals. A blocked AGENT activity or non-agent activity remains a human checkpoint.
- Pause blocks new dispatch; allow reconciliation of already-issued work without claiming remote cancellation. Stop revokes authorization. Resume reconciles commit/CI and must not silently renew an expired/revoked grant.
- Actual side-tab placement remains controlled by the host. Request supported presentation mode if available; keep Open app in tab as fallback. Do not promise forced host UI behavior.

## Implementation sequence

81.1: scope/decision policy and tests (this commit); authenticated local Play integration, durable grant storage, revocation and audit (next).
81.2: scoped MCP bootstrap and resource initialization, one-use exchange.
81.3: planning synchronization and durable auto-approval decision; connect to existing runner only after authority checks.
81.4: synchronized pause/resume/stop, reconcile, expiry, reconnection.
81.5: React workspace loader, roadmap/details, exception handling and progress.
81.6: end-to-end synthetic tests, real Desktop host acceptance, restart acceptance.

The first commit is intentionally not wired to production routes. No behavior or authority change in v8.0; no new tool, database schema, or dependency changes. Do not use the policy as a standalone bearer authorization. Full launch feature remains disabled until lifecycle and integration tests pass. No production or main merge.

## 81.1b — Bootstrap lifecycle and store contract

Internal lifecycle service with a one-use 10-minute bootstrap credential, separate session secret, SHA-256 digests and constant-time comparison. Compare-and-set transitions prevent concurrent claim replay; plan validation is distinct from dispatch, pause/resume require a new coordinator reconciliation, stop/expiry clear credentials. Three synthetic store regressions. No endpoint, actual durable store, runner integration, or tool is exposed yet. The persistent adapter must enforce global active reservation and CAS; expiry must be supervised and actual stop/pause must fence the runner before reporting success. The local and host authentication/authorization boundary remains mandatory. No live DB or permissions changed.

## 81.1c — Durable authorization records

Add a non-destructive PostgreSQL migration for unified launch records and versioned transition evidence. The global partial unique index reserves at most one nonterminal launch; compare-and-set and transition evidence commit in the same transaction. Persist only credential digests, validate record integrity and immutable grant/decision, and forbid automatic rollback after launch evidence exists. Existing migration tests retain their old rollback coverage plus the new empty migration. Add a mandatory PostgreSQL concurrency/transition regression. No migration applied to user's database and no new runtime endpoints. The reservation still must be integrated with historical runner concurrency and runtime lease before feature activation. Next: local authenticated launch, actual runner fences and bootstrap transport. Local db:migrate is needed only when the user integrates this feature branch after validation.

## 81.1d — Recovery and shutdown fence

After acquiring exclusive PostgreSQL runtime ownership and checking migrations, revoke any nonterminal unified grant rather than restoring bearer credentials. Repeat on normal shutdown after existing engines drain and before releasing ownership. Recovery persists STOPPED with a versioned event; a conflicting transition fails closed. A terminal transition cannot introduce a previously absent plan decision. Extend the PostgreSQL regression with recovery idempotence, revoked session and decision tampering. No production launch route yet; the existing runner and unified lifecycle still need a shared dispatch gate before activation.

## 81.2a — Private MCP link transport

81.1d CI 47669113780 passed 189/189, no skipped tests, audit 3 full / 0 runtime. Introduce shared exact wire guards and a fixed-loopback MCP client. API internal route is registered only when a separate process credential is explicitly injected and PostgreSQL runtime is present; authenticate before reading, reject browser Origin, exact loopback host/peer, bounded JSON, ownership check before and after request. Only link and status are supported. No grant issuance, plan registration, execution or control routes added. Default startup does not inject this credential yet; no change to public MCP catalog. Two regressions cover actual HTTP relay, replay, revocation, invalid responses and bounds. No DB changes in this increment.

## 81.2b — Opt-in workspace opener and initialization shell

Introduce an opt-in MCP tool catalog/resource (open_project_workspace_v81 and read-only app status tool) when the trusted composition supplies the private link client. Default v7 catalog unchanged. Backend session stays inside MCP; one short-lived read capability is sent in component-only metadata and never persisted by the widget. Public transport supports async dispatch, no auto retry or dispatch. The initialization shell hydrates via MCP Apps tool-result notification (ChatGPT compatibility metadata fallback), polls status, stops on lost response/expiry and has no second code field or UI-message emission. Reference: https://developers.openai.com/plugins/reference and https://developers.openai.com/plugins/build/chatgpt-ui. Two tests cover opt-in RPC resource, credentials, replay, revocation and regressions. This shell is not the final React roadmap; real host rendering and placement require acceptance. Supervisor and local Play issuance not connected yet; no actual new runtime authority.

## 81.3a — Durable staging of planning context and proposal

Bind the launch to an immutable, server-prepared CONTEXT_READY snapshot in the existing plan repository. The grant insert and snapshot persist atomically; the proposal is validated against that snapshot, never against a context supplied by the model. Stage the validated plan as AWAITING_REVIEW with its exact revision hash in the same transaction as the launch decision. The historical current-plan pointer is deliberately unchanged: no implicit approval or execution. Reuse existing EDT/source and digest validation, reject missing/corrupt snapshots, and retain immutable plan references through revocation. This changes the experimental record format before any user launch endpoint is enabled; existing experimental records from older commits, if any, are not accepted. No additional schema or dependency changes. Updated real PostgreSQL coverage and added tamper regression. Next: actual coordinator/current revision fence and controlled planning RPC.

## 81.3b — Scoped model planning exchange

81.3a CI 47670269336 passed 194/194, no skips, audit 3 full / 0 runtime. Add model-visible, launch-scoped planning key distinct from component read key and backend session. Context retrieval and proposal submission are each single use within the live MCP binding; ambiguous outcomes fail closed, no automatic replay. Private relay serves only immutable context and stages a validated proposal, with bounded payloads and no caller-supplied context. Status reply exposes no plan body or internal credential. Default v7 catalog remains unchanged. No current planner pointer change, auto-approval, runner dispatch or public startup activation. New model key is intentionally scoped and model-visible; not a dashboard or GitHub credential. Host integration remains untested. Extend actual private HTTP tests and add capability separation/race regression.

## 81.3c — Current project revision fence

81.3b CI 47670724614 passed 195/195, no skips, audit 3 full / 0 runtime. Persist the project current-state version on the launch record. During grant insertion, linking and staging, obtain the same per-project transaction lock as configuration, plan and execution pointer mutations. Require the original version, no current plan and no execution history for the initial new-project flow. Configuration/plan edits invalidate the previous grant; stop remains possible after configuration changes. Recheck credential deadlines before nonterminal CAS. Extend mandatory real PostgreSQL coverage with stale version/link/staging cases. Initial flow intentionally does not replace existing reviewed plans or resume historical executions. No routes or startup activation added; future dispatch must also hold the live runner fence. Experimental record shape changes before feature use; no new DB schema.

## 81.3d — Authenticated local launch preparation

Add a local preparation service using server-owned project/current configuration and existing GitHub/Pstack read-only context builder. The exact version is persisted by the repository fence; no current planner pointer changes. Reject prior plan, active grant, busy MCP/runner and duplicate preparation. Expire old reservations on local status/issue; issue returns one prompt with a single-use bootstrap; subsequent status never returns it. Authenticated local endpoints under /api/projects/:id/unified-launch are registered only with explicitly injected private bridge key and PostgreSQL runtime; same dashboard auth/origin policy and strict payloads. Preview prompt deliberately stops after plan staging. No supervisor opt-in or browser UI yet, no execution/approval routes. The idle check is not a global dispatch lock; historical runner coordination must be completed before enabling execution. Two synthetic/HTTP tests. Raw middleware routes are not yet in generated OpenAPI; include in final API contract documentation.

## 81.3e — Opt-in one-prompt planning preview

81.3c CI 47670973054 passed 195/195; 81.3d CI 47671138069 failed TypeScript on union session result. Narrow the legacy string/object shape explicitly. Add supervisor flag --unified-preview: ephemeral random process key only for MCP/API, removed from process environment after consumption; Web gets a presentation-only flag. Normal startup retains v7 tools/Play. New projects without current plan/runner show preview Play, explicit scope form and one temporary prompt; status polling clears prompt after linking, Stop revokes. Credentials stay in memory, no browser storage. Existing plans/runner retain previous experience. Scope is per-launch in this preview; persistent scope configuration, React Desktop roadmap, promotion/dispatch, pause/resume and actual host acceptance remain open. This preview never modifies target repositories. No new schema/dependency changes. One source-boundary regression added. CI and local/host acceptance required.

## 81.3f — Integrated preview and host hydration regression

Add actual two-listener HTTP integration (authenticated local Play → private relay → MCP open/context/submit → synchronized validated status → local revoke), including a >4KB UTF-8 proposal and no historical activity dispatch. Exercise the resource script in a simulated host: tool-result notification, raw metadata preload, delayed globals, read-only polling, revocation and teardown. Handle both raw metadata and enveloped compatibility results; fail closed on missing hydration after 30 seconds instead of showing an indefinite loader. No extra code field, no automatic reissue, no ui/message or execution in preview. These tests do not certify real ChatGPT Desktop host behavior; the next required acceptance is manual with a new synthetic project and --unified-preview. Normal v8.0 flow remains unchanged.

## 81.3g — One click Play, automatic planning scope

User confirmed the manual scope form contradicts the agreed UX. Remove file/directory inputs, manual activity count, checkbox and second Generate prompt action. Play sends an empty authenticated request; server derives a deterministic bounded scope from immutable verified repository inventory and DEVELOPMENT activities. Observed source/test roots permit new files inside them; other layouts retain exact existing source files only. Reject no eligible source/development or >200 entries rather than silently widening scope. Preserve protected path denial, grant/plan validation, prior state fences and no execution in preview. Modal shows preparation then the copyable prompt; no extra authorization dialog. Two policy regressions plus updated HTTP and UI boundary tests. No schema/dependency change. Existing v8.1 preview must be restarted to load compiled changes. Full runner promotion/dispatch, real Desktop hydration and pause/resume remain pending.
