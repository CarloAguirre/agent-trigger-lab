# v8.3 — Pstack Full + Claude Code

Base: effe7fbc48067ea9395af7b7a61f845cb179cf12 (stable Desktop r9, green CI). New branch only; no changes to main or target project branches.

## Pstack Full (first increment)

The upstream public MIT repository is pinned at d478a0dd244b72c5bbac8c98b132c373a3502375. The methodology inventory includes 132 tracked documents under skills, agents, guides, automation documentation, and README/license. The most relevant 12 documents are bundled; all other catalogued documents are fetched on demand from the exact commit and verified by size and Git blob SHA. No executable upstream scripts, hooks or subagents are installed or run. MCP catalog/document tools are read-only and cannot accept arbitrary URLs. The same policy text is provided during planning and activity receipt. Original five principle IDs remain the reviewed-plan compatibility contract; full documentation expands the methodology without changing stored plan hashes. A missing or invalid document is not a successful verification. This is methodological access and guidance, not proof of adherence. CI/CD gates are unchanged. No artificial EDT tasks.

Next: local Claude adapter, independently verified local evidence, bounded repair and final PR integration. Keep Desktop path unchanged, no provider or permission bypass. The original single-commit and remote-CI fences remain until an explicitly tested migration.

## Claude local worker (second increment)

Native Claude Code CLI adapter uses default permission checks and explicit read/edit/write tool scopes, an isolated Git worktree at ACC's exact repository/branch/SHA, a strict Pstack-only MCP configuration and no shell or Git tool exposed to the model. The controller runs the locked npm install/build/test profile, checks a green baseline, attempts test-first work when reviewed test paths exist, allows at most three implementation attempts, validates actual Git changes and publishes only one normal fast-forward commit. It cannot merge or write main. Model stdout is not evidence. This increment is the worker layer; orchestration wiring and live Claude authentication/Windows acceptance follow. Existing remote CI remains independently mandatory; local-only gate is not yet implemented. This is not an OS sandbox; only trusted repositories and local Claude installations should be used.
