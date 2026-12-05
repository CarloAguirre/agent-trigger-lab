# v8.0 — Architecture foundation (incremental)

Base: v7.4, stabilized before refactoring. Work only on the isolated architecture branch; no merge, deploy or pilot execution.

## Increment 1: shared contract foundation

- Migrate the public package entry, existing request/response DTOs and existing request validators to strict TypeScript (.mts to preserve Node ESM).
- Generate runtime and declarations from the same source; build before web/API/MCP consumption. Keep the previous source entry as a compatibility re-export.
- Preserve existing enum wire values, limits, validation semantics, schema versions, and request/response names. Enums and constraints are shared; raw TypeScript types alone do not validate input.
- Leave remaining direct-import legacy contract modules in place pending migration. Do not change HTTP or MCP behavior.

## Next increments (not implemented)

1. NestJS bootstrap with equivalent local bearer authentication, host/origin checks, payload limits and existing endpoint behavior; introduce decorated DTO classes implementing shared requests, global validation and explicit response mappers.
2. TypeORM/PostgreSQL via Docker Compose; versioned migrations, synchronize false, persistence interfaces and a tested idempotent JSON importer with backup/reconciliation. Preserve existing plan hashes and execution history. Do not persist live tickets/credentials as plaintext.
3. Incremental React TSX migration with full strict typecheck and shared Desktop bundle; preserve legacy fallback and verify the actual host separately.
4. Remaining MCP/contract TypeScript migration and architecture boundary checks, then resume handoff roadmap (hierarchical planning, secure Workspace approval/Play, handoff, multi-agent).

Keep the existing regression suite; require green CI per increment, and separate Desktop acceptance from simulated MCP tests. No new autonomous execution permissions.
