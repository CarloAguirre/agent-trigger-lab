# Dependency audit — v8.0 foundation

## Scope and initial findings

Baseline: `b78d57af47c89bab819674919ad3e4764a770e8a` on `refactor/v8-architecture-foundation`.
The user reported 11 npm audit findings (10 moderate, 1 high) when installing increment 33. The detailed advisory records and exact resolved dependency tree are not yet available. This is not a verified count for the current commit. Do not infer package names, reachability, or fixes from the count alone.

- Root npm workspaces use a mix of exact and range versions; no package-lock.json is tracked at baseline. CI uses npm install, not npm ci. Reproducible install is an open requirement.
- API runtime imports TypeScript for the historical pilot AST verifier; do not move it to devDependencies solely by package name.
- MCP compiles the shared React workspace view at runtime using esbuild; its manifest previously relied on the web workspace's development dependency and root-hoisted shared contracts. Increment 36 declares both dependencies directly, with the same existing versions. The workspace view still intentionally consumes web source; extraction is part of the upcoming frontend/MCP migration.
- Vite and Nest CLI are development tools, but the current local development launcher uses them. A production-only npm audit is useful, not a complete assessment of ACC's current local execution surface.
- CI currently skips the install-time npm audit and runs the actual build/tests. No change to CI policy in this increment.

## Collect exact installed-tree evidence

Run from the repository root after npm install. PowerShell:

```powershell
New-Item -ItemType Directory -Force reports | Out-Null
npm run --silent audit:all | Set-Content -Encoding utf8 reports/npm-audit-all.json
npm run --silent audit:runtime | Set-Content -Encoding utf8 reports/npm-audit-runtime.json
git status --short -- package-lock.json
```

Audit may exit nonzero when advisories exist. Distinguish that from registry failure or missing lockfile; check that the JSON contains vulnerabilities/metadata rather than an error. Reports remain gitignored. Provide only audit output, never .env, npm credentials or tokens. Private registry details should be redacted if present.

## Remediation and release gate

For each advisory: capture package/version, advisory reference, severity, direct/transitive dependency chain, affected range, local/runtime/build exposure and available compatible fix. Use `npm explain <package>` as needed. Apply targeted changes only after inspecting the exact report; avoid npm audit fix --force, unreviewed overrides, and untested major upgrades. Build and run the complete regression suite after changes, then repeat both audits. Document any residual risk explicitly. Review and commit a reproducible lockfile (or decide the package-manager migration first); do not invent one from manifests. Until evidence is available, vulnerability remediation and dependency locking remain open, not completed.

No database credentials, project data, or authorization changes are required for this audit.
