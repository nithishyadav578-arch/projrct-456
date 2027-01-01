import type { SwarmRun } from '../types';
import { applyStatePatch, EMPTY_CODEX_STATE } from '../lib/stateEngine';

function buildSeedRuns(): SwarmRun[] {
  // Run 1: Zero-Downtime Postgres Schema Migration (with a main branch and a Critic-driven fork)
  const pg1Patch = {
    phase: 'Discovery & Plan',
    addDecisions: [
      'Use expand-and-contract pattern across 4 independent deploys.',
      'Dual-write user_email and email_normalized via application layer first.',
    ],
    addConstraints: [
      'Zero table locks exceeding 100ms on orders (48M rows).',
      'Must support instant rollback for 72 hours after cutover.',
      'Stay under 30% extra IOPS overhead during backfill.',
    ],
    upsertModules: [
      {
        name: 'schema-migrator',
        responsibility: 'Coordinates idempotent DDL phases with lock_timeout guards.',
        status: 'proposed' as const,
      },
      {
        name: 'backfill-worker',
        responsibility: 'Cursor-paginated batch updater throttled by replica lag.',
        status: 'proposed' as const,
      },
    ],
    addRisks: [
      'Replica lag spike if backfill batch exceeds 2,000 rows per transaction.',
    ],
    addOpenQuestions: [
      'Should NOT NULL be enforced via a NOT VALID check constraint before validation?',
    ],
  };
  const pg1State = applyStatePatch(EMPTY_CODEX_STATE, pg1Patch);

  const pg2Patch = {
    phase: 'System Architecture',
    addDecisions: [
      'Add email_normalized as nullable column with SET lock_timeout = 50ms.',
      'Validate NOT NULL via CHECK (email_normalized IS NOT NULL) NOT VALID, then VALIDATE CONSTRAINT.',
      'Use PostgreSQL pg_stat_replication lag monitor to pause backfill above 500ms lag.',
    ],
    upsertModules: [
      {
        name: 'schema-migrator',
        responsibility: 'Coordinates 4-phase DDL with explicit lock_timeout and statement_timeout.',
        status: 'active' as const,
      },
      {
        name: 'backfill-worker',
        responsibility: 'Keyset-paginated worker (1,000 rows/tx) with replica-lag circuit breaker.',
        status: 'active' as const,
      },
      {
        name: 'shadow-verifier',
        responsibility: 'Samples 1% of reads to compare legacy and normalized values.',
        status: 'proposed' as const,
      },
    ],
    upsertArtifacts: [
      {
        path: 'migrations/001_expand_email.sql',
        summary: 'Safe nullable column add with lock timeout guard',
        snippet: `SET LOCAL lock_timeout = '50ms';
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_normalized text;
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_email_norm ON users (email_normalized);`,
      },
    ],
    removeOpenQuestions: [
      'Should NOT NULL be enforced via a NOT VALID check constraint before validation?',
    ],
    addRisks: ['CREATE INDEX CONCURRENTLY leaves an INVALID index if interrupted.'],
  };
  const pg2State = applyStatePatch(pg1State, pg2Patch);

  const pg3Patch = {
    phase: 'Adversarial Review',
    addDecisions: [
      'Check pg_index.indisvalid in preflight step before marking index phase complete.',
    ],
    removeDecisions: [
      'Dual-write user_email and email_normalized via application layer first.',
    ],
    addDecisionsOverride: undefined,
    addConstraints: ['Single source of truth for normalization rule in shared SQL + TS helper.'],
    addRisks: [
      'Stale worker pod running pre-deploy binary could insert unnormalized rows during cutover.',
    ],
    addOpenQuestions: ['Add a BEFORE INSERT/UPDATE trigger as a safety net during dual-write?'],
    upsertModules: [
      {
        name: 'shadow-verifier',
        responsibility: 'Continuously compares legacy vs normalized email and alerts on mismatch rate > 0.01%.',
        status: 'active' as const,
      },
    ],
  };
  const pg3State = applyStatePatch(pg2State, {
    phase: pg3Patch.phase,
    addDecisions: [
      'Check pg_index.indisvalid in preflight step before marking index phase complete.',
      'Replace app-only dual-write with BEFORE INSERT/UPDATE trigger until all old pods drain.',
    ],
    removeDecisions: pg3Patch.removeDecisions,
    addConstraints: pg3Patch.addConstraints,
    addRisks: pg3Patch.addRisks,
    addOpenQuestions: pg3Patch.addOpenQuestions,
    upsertModules: pg3Patch.upsertModules,
  });

  const pg4Patch = {
    phase: 'Implementation Spec',
    addDecisions: ['Enforce 72-hour read-only soak window before dropping legacy column.'],
    removeOpenQuestions: ['Add a BEFORE INSERT/UPDATE trigger as a safety net during dual-write?'],
    upsertArtifacts: [
      {
        path: 'migrations/002_sync_trigger.sql',
        summary: 'Temporary normalization trigger eliminating stale-pod drift',
        snippet: `CREATE OR REPLACE FUNCTION sync_email_normalized() RETURNS trigger AS $$
BEGIN
  NEW.email_normalized := lower(trim(NEW.user_email));
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;`,
      },
    ],
    upsertModules: [
      {
        name: 'rollback-runbook',
        responsibility: 'Single-flag read fallback to user_email plus trigger disable procedure.',
        status: 'active' as const,
      },
    ],
  };
  const pg4State = applyStatePatch(pg3State, pg4Patch);

  // Fork from checkpoint pg-2: explore logical replication blue/green instead of in-place trigger
  const pgForkPatch = {
    phase: 'Blue/Green Alternative',
    addDecisions: [
      'Provision parallel shadow table via logical replication instead of in-place backfill.',
      'Cut over via atomic table rename inside a 10ms advisory-locked transaction.',
    ],
    upsertModules: [
      {
        name: 'logical-replicator',
        responsibility: 'Streams CDC changes from users to users_v2 with transformed email column.',
        status: 'proposed' as const,
      },
    ],
    addRisks: [
      'Requires 2x disk headroom and careful sequence sync right before rename.',
    ],
  };
  const pgForkState = applyStatePatch(pg2State, pgForkPatch);

  // Run 2: Local-First CRDT Sync Engine
  const crdt1Patch = {
    phase: 'Problem Framing',
    addDecisions: [
      'Store document state as append-only operation log in IndexedDB with periodic snapshots.',
      'Use Hybrid Logical Clocks (HLC) for deterministic tie-breaking offline.',
    ],
    addConstraints: [
      'Cold startup load under 120ms for workspaces up to 500 notes.',
      'Conflict resolution must remain commutative, associative, and idempotent.',
    ],
    upsertModules: [
      {
        name: 'op-log',
        responsibility: 'Local persistent mutation log indexed by HLC timestamp.',
        status: 'proposed' as const,
      },
      {
        name: 'sync-transport',
        responsibility: 'WebSocket delta push/pull with exponential reconnect backoff.',
        status: 'proposed' as const,
      },
    ],
    addRisks: ['Unbounded op-log growth if users edit offline for weeks without compaction.'],
  };
  const crdt1State = applyStatePatch(EMPTY_CODEX_STATE, crdt1Patch);

  const crdt2Patch = {
    phase: 'Compaction Design',
    addDecisions: [
      'Trigger local snapshot compaction after every 500 ops or 5 MB delta.',
      'Include compact vector clock summary inside each checkpoint header for fast sync handshake.',
    ],
    upsertModules: [
      {
        name: 'snapshot-compactor',
        responsibility: 'Folds acknowledged ops into immutable base snapshots without blocking UI.',
        status: 'active' as const,
      },
      {
        name: 'op-log',
        responsibility: 'Append-only IndexedDB store pruned past confirmed snapshot frontier.',
        status: 'active' as const,
      },
    ],
    upsertArtifacts: [
      {
        path: 'src/sync/hlc.ts',
        summary: 'Monotonic Hybrid Logical Clock tick and merge helpers',
        snippet: `export interface Hlc { wallMs: number; counter: number; nodeId: string; }
export function tickHlc(local: Hlc, nowMs: number): Hlc {
  if (nowMs > local.wallMs) return { wallMs: nowMs, counter: 0, nodeId: local.nodeId };
  return { wallMs: local.wallMs, counter: local.counter + 1, nodeId: local.nodeId };
}`,
      },
    ],
    removeRisks: ['Unbounded op-log growth if users edit offline for weeks without compaction.'],
    addRisks: ['Clock skew on a client device with wrong OS time could push wallMs far ahead.'],
  };
  const crdt2State = applyStatePatch(crdt1State, crdt2Patch);

  return [
    {
      id: 'run-pg-migration',
      title: 'Zero-Downtime Postgres Schema Migration',
      goal: 'Normalize user emails across a 48M-row production table with zero lock timeouts and a 72-hour instant rollback path.',
      repoHint: 'acme/billing-core',
      updatedAt: '2026-12-30T10:12:00.000Z',
      activeCheckpointId: 'pg-4',
      checkpoints: [
        {
          id: 'pg-1',
          parentId: null,
          branch: 'main',
          role: 'Planner',
          title: 'Decompose into 4 safe deploy phases',
          directive: 'Establish constraints, rollback guarantees, and core migration phases.',
          summary:
            'Scoped the migration to expand-and-contract with a 100ms lock budget and replica-lag throttling.',
          output: `### Migration Plan

To safely normalize \`user_email\` on a 48M-row table without halting checkout writes, split the rollout into four independent releases:

1. **Expand**: Add nullable \`email_normalized\` with \`lock_timeout = '50ms'\`.
2. **Dual-Write & Backfill**: Populate new rows immediately and run a keyset-paginated backfill worker paused whenever replica lag exceeds 500ms.
3. **Verify & Switch Reads**: Run a 1% shadow comparison before flipping read traffic.
4. **Contract (after 72h soak)**: Enforce NOT NULL and schedule column cleanup separately.`,
          patch: pg1Patch,
          stateSnapshot: pg1State,
          createdAt: '2026-12-30T09:42:00.000Z',
          durationMs: 1180,
          contextStrategy: 'snapshot',
          source: 'seed',
        },
        {
          id: 'pg-2',
          parentId: 'pg-1',
          branch: 'main',
          role: 'Architect',
          title: 'Design non-blocking DDL and lag circuit breaker',
          directive: 'Define concrete PostgreSQL DDL safety guards and module boundaries.',
          summary:
            'Locked in CHECK NOT VALID validation and produced the phase-1 SQL artifact.',
          output: `### Architectural Details

- Use \`SET LOCAL lock_timeout = '50ms'\` with retry backoff so DDL never piles up behind a long analytics query.
- Build \`idx_users_email_norm\` via \`CREATE INDEX CONCURRENTLY\`, checking index validity before advancing.
- Throttle \`backfill-worker\` at 1,000 rows per transaction using primary-key cursors (\`id > $last_id\`) rather than \`OFFSET\`.
- Validate non-nullness via a \`NOT VALID\` check constraint followed by \`VALIDATE CONSTRAINT\`, avoiding a full \`ACCESS EXCLUSIVE\` scan.`,
          patch: pg2Patch,
          stateSnapshot: pg2State,
          createdAt: '2026-12-30T09:51:00.000Z',
          durationMs: 1640,
          contextStrategy: 'snapshot',
          source: 'seed',
        },
        {
          id: 'pg-3',
          parentId: 'pg-2',
          branch: 'main',
          role: 'Critic',
          title: 'Flag stale-pod drift and invalid index edge case',
          directive: 'Audit the architecture for rolling-deploy failures and silent corruption.',
          summary:
            'Replaced app-only dual-write with a temporary database trigger to block stale-pod writes.',
          output: `### Critical Review Findings

1. **Stale Worker Drift (High)**: During a rolling deploy, old pods still writing only \`user_email\` will silently leave \`email_normalized\` NULL. Replace app-only dual-write with a temporary \`BEFORE INSERT OR UPDATE\` trigger until all old replicas drain.
2. **Partial Index Failure (Medium)**: If \`CREATE INDEX CONCURRENTLY\` cancels on lock retry, Postgres leaves an \`INVALID\` index consuming write IOPS. Add a preflight query asserting \`pg_index.indisvalid = true\`.
3. **Divergent Normalization Logic (Medium)**: Share a single canonical test vector set across SQL trigger and application code.`,
          patch: {
            phase: pg3Patch.phase,
            addDecisions: [
              'Check pg_index.indisvalid in preflight step before marking index phase complete.',
              'Replace app-only dual-write with BEFORE INSERT/UPDATE trigger until all old pods drain.',
            ],
            removeDecisions: pg3Patch.removeDecisions,
            addConstraints: pg3Patch.addConstraints,
            addRisks: pg3Patch.addRisks,
            addOpenQuestions: pg3Patch.addOpenQuestions,
            upsertModules: pg3Patch.upsertModules,
          },
          stateSnapshot: pg3State,
          createdAt: '2026-12-30T10:02:00.000Z',
          durationMs: 1420,
          contextStrategy: 'snapshot',
          source: 'seed',
        },
        {
          id: 'pg-4',
          parentId: 'pg-3',
          branch: 'main',
          role: 'Codex',
          title: 'Emit trigger SQL and rollback runbook',
          directive: 'Finalize implementation artifacts ready for pull request review.',
          summary:
            'Added the sync trigger artifact and single-flag rollback module with a 72-hour soak window.',
          output: `### Implementation Ready

Generated \`migrations/002_sync_trigger.sql\` to close the rolling-deploy drift window and defined \`rollback-runbook\` so reads can flip back to \`user_email\` with a single feature flag.

Before starting contract phase:
- Confirm \`shadow-verifier\` mismatch rate stays at \`0.00%\` for 72 continuous hours.
- Confirm \`pg_index.indisvalid\` is true on primary and all read replicas.`,
          patch: pg4Patch,
          stateSnapshot: pg4State,
          createdAt: '2026-12-30T10:12:00.000Z',
          durationMs: 1910,
          contextStrategy: 'snapshot',
          source: 'seed',
        },
        {
          id: 'pg-fork-1',
          parentId: 'pg-2',
          branch: 'fork-1',
          role: 'Architect',
          title: 'Evaluate logical replication blue/green swap',
          directive: 'Fork before trigger choice: compare parallel table swap via CDC instead of in-place backfill.',
          summary:
            'Explored zero-trigger cutover using a shadow table at the cost of 2x temporary storage.',
          output: `### Alternative Branch: Blue/Green Table Swap

Instead of running triggers on the hot \`users\` table, stream changes via logical replication into \`users_v2\`:

- **Pros**: Eliminates production backfill UPDATE bloat and avoids dead-tuple vacuum pressure.
- **Cons**: Requires 2x disk headroom and careful sequence + foreign key cutover inside an advisory-locked window.`,
          patch: pgForkPatch,
          stateSnapshot: pgForkState,
          createdAt: '2026-12-30T10:08:00.000Z',
          durationMs: 1530,
          contextStrategy: 'snapshot',
          source: 'seed',
        },
      ],
    },
    {
      id: 'run-crdt-sync',
      title: 'Local-First CRDT Sync Engine',
      goal: 'Design an offline-capable document sync layer with bounded storage and deterministic conflict resolution.',
      repoHint: 'open/fieldnotes-sync',
      updatedAt: '2026-12-29T18:24:00.000Z',
      activeCheckpointId: 'crdt-2',
      checkpoints: [
        {
          id: 'crdt-1',
          parentId: null,
          branch: 'main',
          role: 'Planner',
          title: 'Frame op-log and clock invariants',
          directive: 'Outline local storage, ordering clocks, and offline latency constraints.',
          summary: 'Selected append-only IndexedDB log with Hybrid Logical Clocks.',
          output: `### Core Invariants

Offline clients need deterministic ordering without relying on a central database sequence. We pair an append-only IndexedDB operation log with Hybrid Logical Clocks (HLC) so concurrent edits converge identically across peers regardless of delivery order.`,
          patch: crdt1Patch,
          stateSnapshot: crdt1State,
          createdAt: '2026-12-29T18:10:00.000Z',
          durationMs: 1090,
          contextStrategy: 'snapshot',
          source: 'seed',
        },
        {
          id: 'crdt-2',
          parentId: 'crdt-1',
          branch: 'main',
          role: 'Codex',
          title: 'Add HLC helper and compaction threshold',
          directive: 'Specify snapshot compaction rules and implement minimal HLC tick utility.',
          summary: 'Resolved unbounded log risk with 500-op compaction and drafted src/sync/hlc.ts.',
          output: `### Compaction & Clock Helper

- Compact acknowledged operations into an immutable snapshot every **500 ops** or **5 MB** of raw delta.
- Carry a compact vector clock frontier in the snapshot header so reconnecting clients request only missing operations.`,
          patch: crdt2Patch,
          stateSnapshot: crdt2State,
          createdAt: '2026-12-29T18:24:00.000Z',
          durationMs: 1470,
          contextStrategy: 'snapshot',
          source: 'seed',
        },
      ],
    },
  ];
}

export const SEED_RUNS: SwarmRun[] = buildSeedRuns();
