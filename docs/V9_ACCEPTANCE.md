# ACC v9 — Local acceptance candidate

Not a production release. First complete automated CI. The first live session is a controlled synthetic acceptance, not permission to modify ACC main or target main. Keep the existing v8.2 branch and do not delete previous experiments.

## Windows preparation (from ACC repository root)

1. Stop ACC gracefully and ensure no active run or uncommitted work. Keep PostgreSQL data and existing environment files. Back up the local ACC database using the existing local PostgreSQL administration method before migration; do not reset the database.
2. Fetch and switch to the isolated feature branch. If it already exists locally, switch to it and pull --ff-only; otherwise create a tracking branch. Verify HEAD against the latest approved CI SHA.

```powershell
git status --short
git fetch origin
git switch --track origin/feature/v9-multi-agent
# If already tracked locally, use git switch feature/v9-multi-agent instead.
git pull --ff-only origin feature/v9-multi-agent
git rev-parse HEAD
node --version
npm ci
npm run db:up
npm run db:migrate
npm run build
```

The runtime uses the existing local ACC database configuration (ACC_DATABASE_URL in apps/api/.env or root fallback). The v9 migration is additive and cannot be undone by the migration CLI. Do not run db:down with volume deletion, db:activate or destructive import as a shortcut. Resolve any migration or ownership failure before continuing. Node 22.13+ within the 22 major is required by the package engines. Docker, Git, gh and existing authorized ChatGPT MCP setup are prerequisites.

3. Repackage and force-reinstall the connector because the package version remains 0.1.0 but its branch allowlist changed. Restart VS Code's extension host.

```powershell
npm run package:connector
code --install-extension "reports\acc-connector-0.1.0.vsix" --force
node scripts/create-v9-acceptance-edt.mjs
npm run dev -- --multi-agent
```

The EDT generator writes reports/acc-v9-parallel-acceptance.xlsx once; if it exists, reuse it or deliberately move it aside. No changes to target repository are performed by these commands. Only the MCP port 8787 may be exposed through the already authorized tunnel; never expose API 3000 or emitter 8788. Stop on unsupported host permissions rather than switching products silently.

## Local pairing and plan

- In VS Code open a single trusted clone of CarloAguirre/tester_agent_lab, not the ACC workspace. Preserve its active checkout. Select **ACC: Connect local repository**, explicitly consent and use the current local ACC session code privately. Keep this window open.
- Open ACC Web, log in with local session code, import the generated EDT as a **new** project. Configure target repo CarloAguirre/tester_agent_lab, main at 2afcb74ef1e8dd6b9eddb3eaee5d22d0ceebb397, existing active CI, and pinned Pstack. If baseline changed, stop and review fixture against new base; do not force reset main.
- Refresh the ChatGPT custom MCP catalog, close stale panels and use a new conversation for planning. Use **Planificar con MCP**, copy only the temporary planning prompt and wait for the actual proposal receipt. Planning alone writes no target branch.
- Before approval, inspect the exact plan:

| WBS | Mode | Exact path | Dependencies |
|---|---|---|---|
| T01.001 | AGENT | apps/api/src/app.ts | none |
| T01.002 | AGENT | apps/web/src/App.tsx | none |
| T02.001 | AGENT | README.md | both T01 tasks |
| T03.001 | EXTERNAL | none | T02.001 |

The real activity IDs (not WBS labels) must appear in the plan dependencies. No invented blockers. No extra files. Human QA stays external. Approve only after confirming those constraints.

## Live ChatGPT + ChatGPT experiment

Select two agents and press Play v9, explicitly acknowledge host assumptions. Copy each distinct authorization to a different new ChatGPT Desktop conversation. Keep both MCP panels visible/active, and VS Code connected. Do not manually submit continuation messages during the autonomy measurement. Respect any required confirmation; record it separately. Do not switch to Work unless deliberately starting a separate experiment.

Expected observations:
- No remote branch before both heartbeats. Two independent activity leases at the same initial base; different branches, one scoped commit each. No agent opens or merges PR.
- ACC opens PRs toward the experimental integration ref. It serializes combined candidate CI and local CD, merges natively, quarantines the actual merge SHA, validates fresh CI and local CD on that SHA, then advances the verified pointer. T02.001 starts only after both T01 integrations verified.
- Three agent integrations, six exact-SHA local CD jobs, one external QA checkpoint. Native merge SHA may differ from candidate. Preserve main, CI, tests, lockfile and active local checkout. No deploy.
- Inspect QA via latest verified worktree; verify API status and health and the visible static label. Accept human QA only if observed. End state COMPLETED, no reservations, session revocation confirmed.

Record per activity: agent, branch, base/head, PR number, candidate SHA and CI/CD, merge SHA and CI/CD, timing and human confirmations. A failure or blocked PR is an experiment outcome; do not retry ambiguous writes, manually merge, bypass approvals, or force-update any branch. Stop and retain evidence.

## Claude diagnostic, independently of development

Claude is not yet an execution provider. With ACC idle on a fresh project, use the Provider Compatibility Lab to issue a two-minute diagnostic. For Claude Desktop's local MCP config, add a diagnostic server using absolute paths (merge with existing mcpServers entries, don't overwrite them):

```json
{"mcpServers":{"acc-host-probe":{"command":"C:\\Program Files\\nodejs\\node.exe","args":["C:\\path\\to\\agent-trigger-lab\\scripts\\claude-probe-stdio.mjs"]}}}
```

Use the actual path from Get-Command node and the actual ACC root. Restart Claude. This adapter exposes four diagnostic tools, not execution tools. If that host doesn't render local MCP Apps, record BLOCKED_SURFACE; the authorized remote MCP path is a separate diagnostic option. Never expose API/admin ports.

Generate a fresh diagnostic, submit its prompt once, observe panel hydration, timer-driven ui/message and ECHOED result without typing a follow-up. An echo is not proof of unattended delivery without operator observation, provider identity, or GitHub write permission. Separately install official GitHub MCP via the documented Claude guide, using repository-limited credentials configured in the host, not in chat or committed files. Test read/write only with a separately reviewed disposable branch and explicit one-commit authorization. No actual mixed-provider Play until those gates pass.

## Limitations and rollback

No automatic retry/resume after uncertain writes or failed post-merge validation. Ten-minute model lease, bounded validation windows and one-hour session can stop long work. Local CD worktrees are not OS sandboxes. v9 does not enforce external connector GitHub ACLs; exact scope is verified after remote effects. Real provider permissions and concurrent panel liveness are unverified until the experiment. Stop ACC and return to the v8.2 branch for ordinary use only after graceful shutdown and confirming no active run. Do not downgrade a database by deleting migration rows; keep the backup and use an appropriate separate database if the older runtime cannot accept the newer schema.


### First live observation (2026-12-07)

Two ChatGPT sessions bound and the supervisor created two activity refs plus integration ref for project 580180d5-f116-4647-8927-0e6853760428. All three refs remained at the original SHA; no agent commit observed. Both panels stopped after dispatch reservation. The original panel masked the initiating error behind its final revocation message, so the precise host failure is not established. The v9 panel now follows v8.2's empty correlated acknowledgement handling and 30-second continuation timeout, with 60-second heartbeat tolerance. Empty acknowledgements never prove claim or execution. Explicit errors and missing responses still fence, and the panel retains a sanitized reason code. No retry of an ambiguous request. Use the no-write host diagnostic first, then a new project and fresh grants after graceful restart; preserve the interrupted project's evidence. Do not reuse or remove its branches to bypass reconciliation.


### Second live observation: single-host diagnostic

ChatGPT Desktop rendered the diagnostic, received private view metadata, called the challenge tool and automatically submitted ui/message. ACC reached CHALLENGED. The next model turn reported that the earlier modelKey was masked and it could not invoke the echo. This is a successful transport observation, not full acceptance. The cause of the previous two-agent revocation remains unconfirmed.

The isolated diagnostic now tests the exact observable behavior without depending on retention of a secret: an authenticated panel requests a fresh public UUID nonce and sends it with probeId. The next model turn echoes the nonce once, within the existing two-minute expiry. No model credential is issued for this diagnostic. The private view key remains private; the bootstrap remains single-use. The public nonce can only acknowledge this diagnostic, never claim an activity, read project context, authorize a commit, or change execution state. ECHOED still requires operator observation that no manual echo was sent. It does not establish host identity or any production authorization.

Execution authorization is unchanged. Do not move modelKey into a chat message, bypass host masking, or treat the public diagnostic nonce as a development credential. Before another execution attempt, design and test a host-supported scoped authorization mechanism that does not depend on the model remembering a previous tool response.


### Third live observation: challenge format

The next Desktop run bound successfully but the panel displayed "Desafío inválido" before ui/message. That generic error does not prove whether the received result was stale, transformed, absent or mismatched. Diagnostic r3 adds an explicit public protocol version, a visible panel revision and separate sanitized error codes for missing structured result, protocol mismatch, probe ID mismatch and invalid sample. The public numeric test value is not a credential and has no authorization function. The echo remains one-shot and expires with the probe; operator observation is still required. No changes to execution authorization, secret handling, repository access or the scheduler. Refresh the connector catalog and use a new diagnostic grant; if the next run fails, capture the displayed reason rather than relaxing validation.


### Live host diagnostic passed; panel-authorized dispatch revision r3

The r3 single-host diagnostic reached ECHOED in Desktop and ACC Web. This establishes the message/echo path if the operator did not type the echo. It does not authorize development or prove simultaneous panel liveness.

Development no longer requires a model credential from a prior turn. Binding now yields separate view and dispatch capabilities exclusively in private app metadata. Only the authenticated panel can claim its own announced lease, once, through the existing durable backend CAS. The model-facing claim tool is removed. The app sends a user message with an allowlisted projection of the already reviewed task (repository, branch, base SHA, expiry, exact paths, objective, acceptance, validation and principles), not a capability or reusable secret. Public diagnostic samples and session/lease identifiers alone cannot claim. GitHub's independent access controls remain unchanged. The claim means authorization to deliver, not proof that a model received or completed it; uncertain delivery fences rather than replays. Scope remains verified by ACC against actual GitHub changes, not enforced as a GitHub ACL. This is a deliberate new delivery boundary, requiring live acceptance. No migration, new repo or new target writes needed for installation of this revision.


### Desktop stale resource catalog — compatibility fix

Live observation: the v9 bind returned BOUND but Desktop displayed "Couldn't open Vincular agente ACC v9". The ngrok request showed resources/read for acc-multi-agent-v90-r2.html while the running b8235d6 catalog advertised r3; direct loopback reads confirmed r2 returned Unknown resource and r3 was available.

The v9 resource reader now accepts the exact historical r1 and r2 URIs as read-only aliases to the current r3 HTML, preserving the requested URI in the MCP resource response. Catalog and resource listing still advertise only the canonical revision. No historical model claim tool, credential format, grant replay, scheduler behavior or non-v9 resource access is restored. Unknown revisions remain rejected. The HTTP panel regression exercises a stale r2 request and the current panel in independent sessions, with existing claim/dispatch checks. Refresh the Desktop connector catalog as well: an old catalog may not expose the new app-only dispatch tool even if the HTML opens. Stop the interrupted run, restart gracefully on the new commit, and use a fresh project and grants; do not retry consumed bootstrap tokens. Real Desktop acceptance remains pending.


### r4: fail before dispatch, not after creating branches

The updated host catalog must contain bind_multi_agent_v90 and no historical model-facing get_multi_agent_activity_v90. App-only dispatch, status and stop must remain app-only. r4 uses the existing dispatch tool and its unchanged arguments for a harmless private capability check: leaseId equal to its own sessionId is exclusively a preflight marker, never a real activity lease. It returns PREFLIGHT_OK and no context, never invokes the durable claim callback. Only a subsequent authenticated heartbeat marks that panel ready. A legacy heartbeat alone cannot authorize attachment or branch creation. All selected sessions must pass before the supervisor starts; five-minute binding/preflight deadline. Keep both Desktop chats open and verify each r4 panel reaches 'Canal privado verificado' or progresses to actual work. The aliases r1/r2/r3 serve r4; unknown revisions are rejected. The live Desktop continuation and GitHub permission gates remain empirical.

The coordinator validates deliverability of unblocked approved activities before durable initialization. It confirms every branch in a reservation batch before attaching any context, and defers remote verification/new dispatch while any lease is RESERVED, leaving the serial CAS lane for claims. Local claim transport budget is 20 seconds inside the 30-second panel budget; heartbeat tolerance is 90 seconds to cover bounded claim/continuation waits plus polling. No automatic retries or relaxed commit/merge validation. The first sanitized supervisor failure is shown in the current runtime dashboard and logged locally; MCP failures log static operation/reason codes only. The diagnostic is volatile across process restart, while the existing operation journal remains durable. Capture the safe diagnostic before stopping services if the run fails. The new tests exercise legacy/rejected preflight without writes, the real HTTP resource with two independent panels, and a delayed second branch with a waiting claim. They do not replace live acceptance. No database migration or target changes for r4.
