# ACC v9 — Multi-Agent & Multi-Provider Orchestration

Status: approved research direction, implementation in isolated feature/v9-multi-agent. Base: 182efe8 (v8.2 CI passed). Real Desktop/Windows CI/CD acceptance is still separate; do not assume it has finished. Never alter the current live v8.2 execution. No production deployment.

## Architecture decisions
- EDT reviewed plan is the immutable source of activity IDs, dependencies, exact write paths, blockers and human acceptance. DAG scheduling is deterministic, maximum two concurrent agents initially. N-agent contracts, but runtime limit two until measured.
- Provider-neutral core; agents implement one activity at a time, do not pick their own work or merge. No extra model turns for monitoring, scheduling or evidence checking.
- One scoped lease per activity and per session. Expiry or uncertain commit delivery stops new dispatch and retains reservations until reconciliation. Stop fences future actions, never claims to undo a commit already made.
- Reserve exact paths conservatively, including case-folding and ancestor collisions for Windows. Reservations persist through integration; release only after verified integration or explicit reconciled cancellation. Independent paths do not prove semantic independence: dependencies and combined validation remain mandatory.
- Per-project integration branch, per-activity/attempt branch from recorded integrated SHA; no writes to main or configured base. Agent produces a bounded commit. ACC creates and manages PRs; serial merge queue. Validate candidate combining exact PR head and current integration SHA with CI and local CD. If either changes, invalidate previous candidate evidence; no merge until revalidated. Use GitHub-supported atomic merge/ref guards and observe resulting integration SHA; when exact candidate cannot be safely promoted, stop for review. Never bypass rulesets or human review. Dependencies unlock only after the verified result is integrated, not after branch CI or PR creation.
- Keep existing v8.2 engine and database history intact. New persistence model with transactional CAS and append-only evidence, recovery fencing, no stored live credentials. Feature flag off by default until accepted. Local CD initially single worker queued by candidate; no concurrent modification of user checkout.
- Provider capabilities explicitly distinguish read/write, scoped context, automatic continuation, stop and heartbeat. ChatGPT Desktop is first live target. Claude Desktop compatibility is an empirical question: test local MCP, MCP Apps, ui/message continuation and official GitHub MCP write capabilities separately. Do not assume Claude subscription includes every capability or that GitHub read integration can commit. No mandatory API or metered coding product. Do not attempt to bypass host limits or confirmations.
- Safe fallback: manual checkpoint if provider cannot continue automatically, visible reason; no hidden retries. Human/external tasks remain human.

## Roadmap and acceptance gates

| Increment | Scope | Exit gate |
|---|---|---|
| 90.1 | Versioned roadmap, shared types and invariants | v8.2 unchanged; contract build/CI |
| 90.2 | Deterministic DAG and path reservation selection | two independent ready activities, dependencies/locks/human gates |
| 90.3 | Transactional lease state, durable storage, recovery fences | duplicate claim, concurrent claim, stale version, expiry, restart rejected/reconciled |
| 90.4 | Independent MCP session registry, launch/stop | two chats scoped separately, no credential or context leakage |
| 90.5 | Isolated activity branches | exact SHA, branch names, scope, no base mutation |
| 90.6 | PR integration candidate and merge queue | exact head/base, serialized promotion, stale CI rejected |
| 90.7 | Queue CI and CD for combined candidates | no dependent dispatch before integrated evidence; conflict and failed local test block |
| 90.8 | Web/Desktop dashboard, per-agent status and evidence | accurate status, human gates and stop |
| 90.9 | Two ChatGPT agents real acceptance | fresh parallel EDT, two sessions, PRs, CI/CD, terminal QA; compare serial baseline |
| 91.1 | Provider port and capability negotiation | no provider-specific scheduling |
| 91.2 | Claude MCP adapter and desktop packaging | host tools discoverable, scoped tickets, local connection |
| 91.3 | GitHub write probe via official MCP | disposable repo only, branch/commit/PR evidence; no main |
| 91.4 | Claude MCP Apps and continuation probe | real host behavior, explicit fallback if unsupported |
| 91.5 | Claude packaging/configuration | documented one-time setup without exposing credentials |
| 91.6 | Mixed ChatGPT + Claude acceptance | same orchestration gates, two providers |
| 92.1 | Metrics and comparison | latency, observed usage where available, interventions, conflict/rework |
| 92.2 | Capability-aware scheduling | deterministic eligibility and assignment |
| 92.3 | Recovery and agent loss | fenced leases and reconciled candidates |
| 92.4 | Coordinated repair | bounded, newly authorized attempts and revalidation |
| 92.5 | N-agent scale | load evidence before increasing concurrency |

## Experiment design
Use a new synthetic EDT with contracts first, two independent activities with disjoint files after contracts, then integration test and human QA. The existing TaskFlow plan is not automatically parallelizable: listing/change state share a file, and UI depends on API in the current reviewed plan. Do not weaken dependencies to manufacture concurrency. Compare same baseline/acceptance across one ChatGPT, two ChatGPT, two Claude and mixed agents. Measure wall-clock from authorized Play to human checkpoint, verified activity counts, actual concurrent intervals, CI/CD latency, PR conflicts, repair attempts, host interventions and usage only if available. Do not infer token savings from wall-clock.

## Delivery policy
Publish traceable increments and verify cumulative CI. One local integration request at end of a coherent block; no request to test a foundation without a wired runnable system. Explicitly distinguish tested pure logic, simulated integration, live host and Windows acceptance.


## Integration block — experimental internal coordinator

- v8.2 reference remains unchanged at 182efe8. v9 cumulative CI through 84b6df0: 241/241, no failures or skips, audit 3 full / 0 runtime findings.
- Candidate identity binds project, lease, activity attempt, current integration base and exact PR head. Build on an isolated candidate ref; use a two-parent commit with the activity tree when base is unchanged, otherwise merge only on the disposable candidate branch. Verify the combined first-parent diff, exact parent order, workflow, CI run and jobs. No integration/base ref mutation during preparation.
- Local CD accepts candidate refs only through explicit backend opt-in. One candidate at a time; same SHA/run ID, ordered validation steps, consume evidence once. Extension supports the bounded candidate ref namespace without exposing arbitrary commands.
- Internal coordinator reserves activities via durable CAS, creates branches, attaches contexts, commits claims, observes scoped commits, opens PRs and serializes candidate preparation/CI/CD. Integration can release a dependency only after policy approval and exact promotion observation. Simulated coordinator tests exercise two agents, stale/unknown policy and failed CD.
- **Do not enable production/real-host v9 yet.** The coordinator is not registered in the HTTP/MCP runtime. PR number/candidate tracking is runtime-only in this increment; a restart must fence and reconcile, never replay a write. Explicit human acceptance, lifecycle authorization, durable candidate recovery, session transport, dashboard and host acceptance remain pending.
- **Promotion boundary:** normal GitHub PR merge may create a different commit and its head guard does not constitute an atomic compare-and-swap on the integration base. The coordinator intentionally has no default promoter. Until an approved, independently verified exact-candidate promotion mechanism and PR policy reader are available, it reports WAITING_REVIEW or WAITING_PROMOTION and retains reservations. Do not bypass branch protection, force push, or weaken CI/CD to resolve this. Validate actual PR closure/merge and resulting SHA before releasing dependencies.
- The target repository must already have a suitable workflow that runs on candidate branch pushes. If no matching CI is observed, wait within the authorized lease; do not change target workflows automatically. Existing v8.2 extension need not be replaced until coherent v9 acceptance.


## Durable remote operations and native PR policy

- Record the operation intent in the schema-3 snapshot before each external write; confirm its bounded response with a second CAS. Record PR number, exact base/head, candidate branch/SHA, CI run and local CD evidence before any promotion. Append-only journal is part of snapshot integrity. No tokens or raw remote responses are persisted.
- Restart fences the run, revokes live credentials through the supplied lifecycle adapter, retains reservations, and reports read-only GitHub findings for uncertain writes and confirmed promotions not yet recorded as integrated. MATCH is an observation, not an automatic restart or new authorization. No replay or inferred cancellation.
- Human checkpoint acceptance is internal supervisor-only, requires satisfied dependencies and bounded evidence, and closes the plan only when every activity is accepted/integrated. No model tool can accept QA.
- PR readiness reader checks exact head/base/repository and GitHub review/merge status through a read-only GraphQL query. CLEAN is not proof that a direct push is permitted. Unknown, conflicting or review-required observations do not authorize promotion.
- GitHub documents that an indirectly merged PR can be marked merged even when its own branch protection was not satisfied (https://docs.github.com/en/enterprise-cloud@latest/pull-requests/reference/pull-request-merges). Do not use direct ref updates or force-with-lease to circumvent native PR policy.
- Research alternative for a future explicit promotion policy: use the native GitHub PR merge into a disposable/staging integration ref, quarantine the returned merge SHA, require its exact parents/tree and fresh CI/CD, and only then advance the verified integration pointer and release dependencies. This is not yet implemented or authorized; it changes the earlier pre-merge exact-SHA policy and must be deliberately evaluated. Current exact promoter remains disabled.
- Read-only target preflight: tester_agent_lab main at 2afcb74ef1e8dd6b9eddb3eaee5d22d0ceebb397 has CI on push, pull_request and workflow_dispatch without branch filters. No target workflow changes are necessary for candidate push CI. Actual PR policy/permissions and native merge acceptance remain unverified.
- These are internal modules and tests, not runtime wiring or live host acceptance. Do not start v9 or migrate the user's existing installation until the complete delivery block.


## Native PR integration and MCP transport block

The research alternative above is now implemented as an explicit internal native-merge policy, not a production feature flag. The historical exact-promotion test path remains available only through dependency injection; there is no direct-ref promoter.

- Native PR merge uses the ordinary GitHub pull-request merge endpoint with the authorized head SHA and merge method `merge`. It rechecks repository, branch, PR identity, scope, candidate tree and review readiness. No administrative bypass, force push, or direct integration ref update. The target branch is always the isolated experimental integration branch, never main.
- The native endpoint guards head, not base atomically. The durable native-merge intent therefore records the reviewed base/head, candidate tree/SHA, PR, CI and CD evidence before writing. A raced base, different tree, wrong parents, uncertain response, or failed postcondition fences the execution. Do not revert or replay automatically.
- The actual merge SHA is quarantined until the closed/merged PR, integration ref, exact two parents, identical tree and first-parent scope have been independently observed. Run fresh CI on the actual merged SHA, then fresh local CD on that same SHA. Neither the verified pointer nor dependent activities advances before both pass. The previous pre-merge CI/CD evidence remains in the journal. Post-merge failure leaves the experimental ref potentially advanced but the verified pointer unchanged; human reconciliation is required.
- While quarantined, no new activity reservations, human acceptance, or second integration. Independently assigned agents may finish already-authorized work on their own branches. The next combined candidate uses the newly verified integration base only after successful completion.
- Local CD retains single-worker execution; the exact per-project integration ref is accepted only under explicit combined-mode opt-in. No changes to arbitrary command or checkout policies. Two CI/CD passes increase deterministic validation cost; measure duration and resource overhead. The present 10-minute lease covers the full activity including serialized integration; phase-specific bounded deadlines remain an acceptance risk.
- MCP server composition now accepts an explicitly injected multi-agent runtime mutually exclusive with unified v8.1. It advertises only bind, individual claim and app status tools; no legacy write tools. Separate model/view capabilities and per-agent bootstrap; the local supervisor admin channel alone can issue, attach, complete and revoke. API and MCP have authenticated bounded loopback transports in both directions, using distinct bridge/claim keys; no tokens in visible tool text. Tests exercise actual HTTP listeners with a simulated trusted backend, not the user's live Desktop or GitHub credentials.
- API-side session port binds the coordinator to those transports, checks the remote inventory, refreshes availability, and retains a durable stop fence even if remote revocation cannot be confirmed. Capabilities are defined by the trusted supervisor, not inferred from provider names.
- Still not runnable from ordinary `npm run dev`: the real PostgreSQL runtime/Play lifecycle, exclusive mode activation, supervisor startup/ownership, dashboard and MCP Apps view/automatic continuation must be wired and accepted. The MCP catalog is enabled only via internal injected composition; no public dashboard grant endpoint is enabled. The Claude provider remains an unverified research target.

CI evidence through 10dd8ed: 259/259 passed, no failures/skips, audit 3 full / 0 runtime. Subsequent commits have separate CI runs; do not infer their status from this evidence.


## Experimental runtime, dashboard and individual MCP Apps panel

- Development supervisor now recognizes `--multi-agent` (mutually exclusive with `--unified-execute` and `--unified-preview`). It automatically requires local CD. Separate per-process API->MCP and MCP->API keys are passed only to those processes, never to Vite or ngrok.
- The PostgreSQL runtime composes the v9 store, native merge adapter, local CD, session port and coordinator. Existing interrupted v9 states are fenced at startup under the exclusive runtime lease; old capabilities are not restored. Legacy runner dispatch cannot operate in v9 mode, and a project with v9 history cannot be replanned/reconfigured or start a historical runner. No schema migration beyond the existing v9 migration.
- Explicit local dashboard Play requires an existing schema-2 reviewed plan, matching plan hash/current revision/version, GitHub and Pstack configuration, and the paired local CD repository. One or two ChatGPT slots may be selected. The operator explicitly acknowledges the experimental Desktop/GitHub/panel assumptions; these are not measured provider capability proof. Claude is not yet enabled.
- After Play the supervisor issues one prompt per agent. No repository writes occur before each selected panel has successfully exercised the actual private dispatch tool in no-work preflight mode and then sent an authenticated heartbeat. A legacy heartbeat is not enough; a five-minute preflight deadline fences the run without remote effects. The MCP Apps panel has separate private view capability, polls locally through the host, receives an at-most-once lease signal and requests continuation through `ui/message`; it never writes either key in the user message. Rejected/ambiguous host operations revoke dispatch and require ACC reconciliation. Closing a panel causes heartbeat expiry, not a claim replay.
- Local API exposes status, Play, Stop and explicit human acceptance only under dashboard authorization. Status is secret-free; launch prompts exist only in the immediate authorized response and volatile UI. Stop prevents future dispatch, preserves existing reservations and records remote-revocation uncertainty. It does not cancel an already-delivered GitHub write or revert code.
- Web dashboard shows agent count, individual sessions, reservations, branches, PR numbers, verified CI/CD, integration SHA and human checkpoints. The legacy controls are hidden in this mode. Planner review is explicit; the existing manual planner diagnostic (context, copy prompt, JSON proposal, review) is available while autonomous v9 planning remains unwired.
- One new run per runtime process in this first cut. Preflight errors before durable initialization may be corrected; uncertain initialization or issued grants are not replayed. The current session authorization ceiling is one hour, lease ceiling ten minutes, including both CI/CD passes. The design still needs phase-specific budgets, complete restart reconciliation and multiple sequential launches.
- This block adds actual HTTP composition, simulated lifecycle and VM panel tests; it does not establish live ChatGPT Desktop acceptance, real target GitHub PR permissions, or Claude compatibility. Keep v8.2 installed until the complete v9 acceptance block. The first dashboard architecture regression was fixed by moving transport behind a service and hook, not by weakening the cross-module checks.



## Planning and successive completed runs

- v9 now exposes only its own execution tools plus the audited v8.1 planning-only tools. The local planning Play uses an isolated preview grant, retrieves the exact EDT/GitHub/Pstack context and validates a proposal. The server publishes the immutable staged proposal to the project pointer as AWAITING_REVIEW, atomically revoking the planning grant. The MCP receipt describes the validated proposal, not a development authorization. Local review and v9 Play remain explicit. The planning channel cannot dispatch either historical or v9 execution.
- A new project can be launched in the same process only after the previous v9 run is COMPLETED, has no reservations, its remote session revocation is confirmed, and no supervisor operation is in flight. Reset is authenticated, checks the previous execution ID, requires all sessions revoked and zero in-flight claims, then clears old credentials. Stopped or ambiguous runs remain fenced; no silent reset or resume. Previous snapshots remain durable.
- Timing is still conservative: one hour per session and ten minutes per activity including CI/CD. Phase-specific durable authorization windows and live provider acceptance remain pending.


## Independent validation budgets

The earlier single ten-minute activity deadline is superseded by the following explicit runtime policy:

| Scope | Limit | Start |
| --- | --- | --- |
| Execution/session | 60 minutes | Explicit v9 Play |
| Model authorization | 10 minutes maximum | Durable activity reservation |
| Supervisor validation | 45 minutes maximum, capped by execution deadline | Confirmed PR_OPEN transition |
| Candidate CI | 10 minutes maximum | First candidate observation |
| Candidate CD / PR review | 10 minutes maximum | First verified candidate CI |
| Actual merged SHA CI | 10 minutes maximum | First quarantined merge observation |
| Actual merged SHA CD | 10 minutes maximum | First verified merged CI |

The model lease remains immutable. The append-only PR_OPEN event carries a supervisor-only verification deadline; the domain and PostgreSQL CAS require the confirmed PR journal and an unexpired original lease before adding it. The independent CI/CD clocks are bounded by that durable deadline and the run deadline; polling does not reset them. CD job expiry is fixed for the exact candidate. Review shares the pre-CD budget in this cut. No credentials or model grant are renewed automatically. An expired stage fences the run; on restart the existing recovery fence prevents reconstructing or replaying any ephemeral clocks. Already-delivered GitHub connector permissions are not revoked by ACC; later writes invalidate the exact-head evidence rather than being accepted as authorized work.

These budgets are initial experimental defaults, not measured production SLAs. Large repositories, required human PR reviews and long CI queues can exceed them; measure before widening. No automatic repair or resume of an ambiguous merge. Actual Desktop, native GitHub PR behavior and Claude host acceptance are still pending.


## v9.1 host compatibility research

Verified documentation (2026-12-07):
- GitHub official MCP server supports Claude Desktop and Claude Code: https://github.com/github/github-mcp-server/blob/main/docs/installation-guides/install-claude.md . Desktop instructions recommend local stdio/Docker; the guide warns of remote OAuth and Docker compatibility limitations. Prefer repository-scoped least-privilege authorization, no tokens in ACC prompts or repository configuration. The built-in Claude GitHub integration is not evidence of write permissions.
- MCP Apps support is documented for Claude and ChatGPT: https://blog.modelcontextprotocol.io/posts/2026-01-26-mcp-apps/ . The standard defines ui/message, but automatic timer-initiated delivery, model continuation, private metadata hydration, simultaneous panel liveness and permission UX must be tested on each actual host. Remote custom connectors originate from Anthropic cloud, not the local PC: https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp . Never expose ACC API/admin ports.
- Added a diagnostic-only one-shot challenge, issued by local dashboard while idle. Separate private view/model credentials, two-minute expiry, no project context or repository access. Panel receives metadata, performs an authenticated poll, sends ui/message on a timer and model echoes challenge. Status ECHOED proves matching round trip, not absence of manual intervention, actual provider identity, or write capability. Operator observes host behavior; no capability auto-enablement.
- Optional local stdio adapter `node scripts/claude-probe-stdio.mjs` forwards only the four diagnostic tools and their one resource to fixed loopback port 8787. It does not expose planning or execution or admin endpoints. Use an absolute node executable and script path in the host's MCP config. No secrets needed in the adapter config. Whether a particular Claude surface supports local MCP Apps remains a live test. Alternative: existing remote MCP endpoint and same diagnostic (never the local API/admin).
- Initial acceptance: (1) idle ACC v9 dashboard, choose Claude diagnostic, copy prompt into a new Claude conversation; (2) verify metadata and timed ui/message, with no manually sent echo; (3) repeat on ChatGPT and verify panel behavior; (4) separately authorize official GitHub MCP on a disposable test repository and measure read/write, exact SHA/paths, one commit, and confirmation behavior; (5) only after all evidence, implement explicitly authorized mixed-provider Play. Claude Code/Agent SDK is a separate potential execution adapter, not an automatic fallback.
- No Claude execution is enabled by these changes. No provider, token, installation or account settings modified. No target GitHub writes are authorized by a host diagnostic. Existing ChatGPT-only Play remains unchanged.

- r4 dispatch hardening: all activity refs in a reservation batch are verified before any context is attached. While any lease remains RESERVED, the coordinator checks fences and session liveness without starting remote verification or further reservations ahead of claims. The first safe supervisor failure is retained in the live status and terminal log. No live credentials or raw upstream error bodies are logged; persistent reconciliation evidence is unchanged.
