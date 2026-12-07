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
