# v8.9 — Additive frontend test registration

KC.003 exposed a too-restrictive PostgreSQL manifest policy. Exact dependencies remained valid, but the frontend needed a test script and the root needed to invoke it.

The narrow exception permits adding exactly `vitest run` to an existing apps/web/package.json with no previous test or pre/posttest hooks and a pinned Vitest devDependency. An existing root test script may only be extended by an exact ` && npm run test -w <verified web workspace name>` suffix. Both changed manifests must be authorized, the workspace name and membership must already exist, and other scripts/metadata are unchanged. No general script permission, no new lifecycle hooks, no changes to CI policy. Existing dependency rules and all validation gates remain. Existing operational rule ACC-DB-003 protects against arbitrary script modification; this is a narrow reviewed extension to it, not an authorization to replace tests.

Store the scoped implementation checkpoint before manifest validation/installation as well as after; the checkpoint is unverified and restored only under the same activity/base/paths. It cannot publish without all gates.

For the pre-fix incident, preserve the explicit local stash with untracked files and bind it to refs/acc/implementation-recovery/<projectId>/<base>. Existing recovery verifies parent, paths, regular file modes and clean baseline. Never pop or discard the stash. Recovered code is tested without model replay; if validation fails it stops for review. No new DB migration.