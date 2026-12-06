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

## Increment 37 — Supplied audit reports and first targeted remediation

User supplied npm-audit-all.json and npm-audit-runtime.json after 136 passing tests at increment 36. Full report: 10 moderate, 1 high, no critical (11 affected package entries). Production-only report: 9 moderate, no high or critical. The lockfile exists locally but was not included, so exact resolved versions of all transitive packages and the lockfile provenance are still outstanding.

| Package group | Report evidence | Decision |
|---|---|---|
| Vite | 6.4.1 pinned in root and web; reported affected through 6.4.3; compatible fixAvailable 6.4.6. Includes GHSA-p9ff-h696-f583 and GHSA-587h-7wmj-h5pm (high). | Pin 6.4.6 in both manifests. Repeat audit to verify the actual installed fix. Do not expose dev server; loopback remains unchanged. |
| ExcelJS / archiver / archiver-utils / zip-stream / uuid / glob / rimraf | ExcelJS direct 4.4.0; report proposes 3.4.0 as a major-version change. UUID advisory GHSA-w5hq-g745-h8pq. | ExcelJS only creates test workbooks in the inspected import paths. Actual EDT runtime uses the compiled OOXML worker (JSZip + saxes). Move unchanged ExcelJS to devDependencies. This reduces intended production dependencies, not vulnerabilities in the full development install. Verify both audits after installation. |
| TypeORM / glob / minimatch | TypeORM 0.3.x affected via glob; report proposes TypeORM 1.1.4. Glob advisories GHSA-3g3m-2fjr-6pw4, GHSA-qxr8-q827-836c, GHSA-c6wh-w8c3-cv3g; minimatch GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4. | Retain 0.3.x pending exact dependency tree and compatibility review. No broad override or major upgrade. |
| Nest CLI / glob | Report proposes CLI 12.0.15, a major upgrade. | Retain Nest 11 pending exact dependency tree. |

Existing XLSX behavior and DB regression tests remain. New regression checks consistent Vite version resolution and the ExcelJS dependency boundary. No database changes. Do not claim zero vulnerabilities until repeated audit. Collect updated lockfile and both audit reports after installation; inspect for private registry credentials before sharing. Residual dependency remediation, reproducible install, and final backend audit are still open.

## Increment 38 — Audit evidence and portable lockfile gate

The supplied increment 37 reports show 10 moderate and zero high/critical affected entries overall; runtime is down from nine moderate to three moderate (TypeORM 0.3.31 -> glob 10.5.0 -> minimatch 9.0.9). Vite 6.4.6 no longer appears; ExcelJS 4.4.0 is development-only. Nest CLI 11.0.24 uses glob 13.0.6/minimatch 10.2.6. ExcelJS fixture tooling still contributes dev-only glob 7.2.3 and uuid 8.3.2 advisories. Retain existing major versions until a compatible, tested remediation exists; audit suggestions are not proof of compatibility.

The supplied npm v3 lockfile matches the increment 37 workspace manifests, but only contains Windows x64 esbuild/Rollup native packages (plus fsevents); Linux native packages are absent. Numerous entries also lack integrity metadata. Do not commit that lockfile or switch CI to npm ci yet. Added a narrow npm run lock:check guard for declared esbuild/Rollup native variants, exact versions and integrity. Synthetic regression tests exercise complete and incomplete locks. This guard does not validate the entire dependency graph or replace npm ci/build/tests.

Generate a candidate in a clean temporary copy of the tracked manifests and source (no existing node_modules or lockfile), run npm install --package-lock-only --ignore-scripts --no-audit --no-fund and npm run lock:check. Review any newly resolved versions and registry/integrity metadata, then validate npm ci, build, full regression suite and both audits on the candidate. Only then track the candidate and switch CI to npm ci, verifying the exact locked graph in CI. Retain the original lock as a baseline for comparison. This increment does not change dependency versions, CI workflow, database or permissions.

## Increment 39 — Reproducible install baseline

Increment 38 passed 139/139 local tests with zero failures or skips; GitHub Actions run 47594265188 also succeeded. The user supplied a fresh candidate npm v3 lock generated without existing node_modules. Static comparison of both files: 597 -> 646 total package-map entries; 26/26 declared esbuild and 26/26 declared Rollup native variants match their versions and have integrity metadata; all non-link node_modules entries have integrity; external tarball URLs use HTTPS registry.npmjs.org. Main direct dependency versions are unchanged; hoisting changed and redundant @types/node 26.6.11, undici-types 8.9.0 and picomatch 4.0.7 versions are absent from the candidate. The TypeORM 0.3.31/glob 10.5.0/minimatch 9.0.9 chain is unchanged.

Track the candidate as package-lock.json (LF line endings; Git blob ad3d6c72e6d2ef78771a49f1cbbb8911db991d9c). CI verifies lock portability before installing via npm ci --ignore-scripts --no-audit --no-fund, preserving the existing install-script policy, PostgreSQL service, mandatory database tests, build and report artifact. No changes to production manifests, schema or authorization. The candidate's actual installation/build/test results on Windows and Linux and fresh full/runtime audits remain required; previous audit counts are not claimed for the new graph. Residual advisories remain open. A portable lockfile is not itself proof of reproducible build outputs or vulnerability remediation.

## Increment 40 — Remove ExcelJS fixture dependency

The increment 39 Linux CI run 47594823359 succeeded. The newly supplied full/runtime audit reports for the tracked dependency graph still report 10 moderate entries overall and 3 moderate runtime entries; neither has high/critical findings. ExcelJS, archiver, archiver-utils, zip-stream, rimraf and uuid (the affected ExcelJS branch) are development-only. Replace the three test consumers (project workspace, Nest project HTTP, PostgreSQL project import) with a small test-only JSZip OOXML fixture builder independent of the production reader. Preserve the original test datasets and assertions, including real ZIP/XML workbook import, and add fixture format coverage. Existing prefixed XML, shared strings, formula and malicious DTD tests remain. Remove ExcelJS from root devDependencies and assert its absence from the lock.

The new lock was regenerated by npm 10.9.2 with --package-lock-only --offline --ignore-scripts --no-audit --no-fund against the previous tracked lock and matching dependency manifests with ExcelJS removed. 646 -> 511 package-map entries; 135 removed, zero added, no remaining package metadata/version changes except the root devDependencies entry. Blob 64ba664fcf79c9b38dd2f4af6abaaeeea1997732. No blanket override or major upgrades. The predicted full audit count is 4 affected package entries (Nest CLI, glob, minimatch and TypeORM), runtime remains 3; fresh audit evidence is required. Nest CLI and TypeORM remediation remains open; no claim of security closure. No changes to runtime parser, database, authorization or CI policy.

## Increment 41 — Review Nest CLI and establish residual audit regression gate

Increment 40 CI run 47595789148 succeeded. The user-provided post-increment reports confirm four moderate affected package entries overall (@nestjs/cli, glob, minimatch, typeorm), three moderate runtime entries (glob, minimatch, typeorm), no high or critical, 510 dependency entries reported by npm. ExcelJS and the affected fixture-only chain are absent.

Retain Nest CLI 11.0.24 for now: it is an intentional architecture choice for native nest build and nest start --watch, with TypeScript 5.6.3 in the API; the local multi-service supervisor runs the compiled API directly. npm suggests CLI 12.0.15, a major upgrade. Nest's official v11-to-v12 migration guide and CLI usage documentation (https://docs.nestjs.com/migration-guide and https://docs.nestjs.com/cli/usages, reviewed 2026-12-05) indicate TypeScript 6 is required by the v12 CLI/schematics and higher Node floors apply to schematics. Do not combine this migration with the v8 foundation closure without a separately tested candidate. No broad transitive override. The current report includes GHSA-3g3m-2fjr-6pw4, GHSA-qxr8-q827-836c, GHSA-c6wh-w8c3-cv3g and minimatch GHSA-g3hv-75wg-m249/GHSA-c859-jr93-m5j4.

TypeORM preliminary reachability: database.options.ts supplies explicit entity and migration classes rather than configurable glob strings; this reduces exposure of the normal database initialization path but does not prove that every vulnerable code path is unreachable. TypeORM remediation remains open.

Add npm run audit:check to evaluate freshly collected full/runtime npm audit JSON. It rejects unexpected packages, dependency paths, advisory IDs, severity escalation and malformed/inconsistent reports, while permitting findings to disappear. This is an offline regression check against reviewed evidence, not a risk acceptance or a fresh registry audit. Run both audit commands first and check that they returned valid JSON. CI workflow is unchanged in this increment; do not claim continuous enforcement yet. No lockfile, dependency version, runtime code, database or authorization changes. Four new regression tests cover the policy. Next: evaluate TypeORM/Nest compatibility candidates and decide residual treatment before final closure.

## Increment 42 — TypeORM v1 compatibility preparation

Increment 41 passed all 144 local tests and the supplied audit regression check (4 full / 3 runtime). Linux CI run 47596533571 succeeded. TypeORM's official 0.3-to-1.0 migration guide (https://typeorm.io/docs/releases/1.0/upgrading-from-0.3/, reviewed 2026-12-05) confirms glob is replaced by tinyglobby, the minimum Node version is 20, Nest integration requires @nestjs/typeorm 11.0.1 or newer, and the default treatment of null/undefined WHERE values changes to throw. Our Node 22 baseline and locked Nest integration 11.0.3 meet these documented floors, but do not establish full compatibility with 1.1.4. The npm audit recommendation is a candidate, not a verified fix for the entire graph.

Review of ACC database options and inspected persistence repositories: explicit entity/migration class arrays; named schema validation; no automatic synchronization or migration execution; repository calls generally use explicit identifiers and object-shaped select options. Transaction ownership checks and advisory lock keys use EntityManager.connection. The guide documents a deprecated compatibility getter in v1; preserve these checks for now and verify behavior in the candidate. Do not rename the unrelated raw pg connection in RuntimeLease. Query behavior, metadata, migrations and advisory locks still require real PostgreSQL testing.

Set invalidWhereValuesBehavior to throw for both null and undefined on the current 0.3 line. This is intentional fail-closed hardening of high-level ORM predicates (not raw SQL or arbitrary QueryBuilder conditions). Add a regression for unique class-only entity/migration registrations and explicit policy, and exercise invalid predicates on a populated PostgreSQL schema with a valid lookup and unchanged row count. Existing migration rollback/reapply, ownership and persistence tests remain required. No manifest, lockfile, schema/migration file, permissions or CI changes. This does not remove the reported glob/minimatch findings.

Next candidate: in an isolated archive of the tracked commit (without production .env/state), update only @agent/api's typeorm to exact 1.1.4 using npm install --package-lock-only --ignore-scripts --no-audit --no-fund --save-exact -w @agent/api typeorm@1.1.4, review lock diff, run lock:check, npm ci --ignore-scripts --no-audit --no-fund, npm run build, full npm test with ACC_REQUIRE_DB_TESTS=1 and dedicated ACC_TEST_DATABASE_URL, then full/runtime audit. Never use the operational database or execute migration/activation commands against it for this experiment. Review candidate lock and audit evidence before publishing an upgrade on the refactor branch. Do not use npm audit fix --force. Residual risks remain open until candidate verification and disposition.

## Increment 44 — Promote verified TypeORM 1.1.4 candidate

Increment 42 passed 145 local tests without skips, audit check 4 full / 3 runtime and CI run 47597113236. The isolated experiment e04c13a3f74567b2101e72117f93bde56e6da4b7 passed all pipeline steps including portable lock, npm ci, peer resolution, build, mandatory PostgreSQL 16 tests and audit collection in run 47597461485. Artifact 15966185053 (SHA-256 57b35a3ec23f0065fc2fa3d424113bc4ef7f81389d20347a6637fdcfa8a228cd) was downloaded and its digest verified; the three user-supplied reports are JSON-equal to the artifact reports. Exact candidate lock SHA-256 51c1f17beb08b5abd291aba0922f61ee4162aa9f8564ae0f81d9521f87120ac3, Git blob d21b070102f9e3d07f1607922b99864c18b78646; exact API manifest blob 46f2f204c8addc6e13a3a945140e424b9cc67914. 511 -> 476 package-map entries (46 removed, 11 added, 4 versions changed: TypeORM 0.3.31 -> 1.1.4, yargs 17.7.3 -> 18.2.0, cliui 8.0.1 -> 9.0.1, cliui wrap-ansi 7.0.0 -> 9.0.2). Full audit 3 moderate, runtime 0, no high/critical. Remaining paths are development-only Nest CLI -> glob -> minimatch. The previously reviewed TypeORM paths are no longer allowed in either audit scope. All production findings must fail the policy. Add regression coverage for reintroduced paths and exact pinned ORM/lock boundary. Enable fresh full/runtime audit policy in normal CI after mandatory tests and publish the reports; preserve the original workflow triggers, permissions, PostgreSQL service and test report. Audit registry failures block the gate. No experimental workflow, automatic migration, database schema change, permission change or main update. No claim of absence of all security risks. TypeORM 1.1.4's actual package engine requires Node ^20.19.0 || ^22.13.0 || >=24.11.0; use Node 22.13+ within the project's Node 22 line. The existing broad root engines declaration is unchanged to preserve the exact approved lock; alignment of that declaration is a follow-up. Stable-branch CI and local Windows validation remain required. Local candidate test stdout was not provided in the current evidence; Linux CI passed.

## Increment 45 — Node engine alignment

Increment 44 integrated CI 47598268900 succeeded and the user confirmed the local fresh audit regression check (3 full / 0 runtime). Restrict root engines.node from >=22 to ^22.13.0, the tested Node 22 line and the minimum for TypeORM 1.1.4 within it. Mirror exactly that metadata in package-lock.json; parsed lock comparison shows no other changes. This deliberately does not claim compatibility for Node 23/24 or other lines. Add runtime/manifest/lock consistency regression. No dependency version changes; existing audit baseline and gate remain. See V8_ARCHITECTURE_FOUNDATION.md for the first closure audit findings.
