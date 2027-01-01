import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyStatePatch,
  compareContextStrategies,
  EMPTY_CODEX_STATE,
  getAncestryPath,
  suggestNextBranchName,
  validateImportedRun,
} from './stateEngine';
import { SEED_RUNS } from '../data/seedRuns';

test('applyStatePatch merges unique items and upserts modules cleanly', () => {
  const step1 = applyStatePatch(EMPTY_CODEX_STATE, {
    phase: 'Planning',
    addDecisions: ['Use Postgres', 'use postgres'],
    addConstraints: ['Max lock 100ms'],
    upsertModules: [{ name: 'worker', responsibility: 'Initial', status: 'proposed' }],
  });
  assert.equal(step1.decisions.length, 1);
  assert.equal(step1.modules.length, 1);

  const step2 = applyStatePatch(step1, {
    phase: 'Build',
    removeDecisions: ['use postgres'],
    addDecisions: ['Use expand-and-contract'],
    upsertModules: [{ name: 'worker', responsibility: 'Throttled backfill', status: 'active' }],
  });
  assert.deepEqual(step2.decisions, ['Use expand-and-contract']);
  assert.equal(step2.modules[0].status, 'active');
  assert.equal(step2.modules[0].responsibility, 'Throttled backfill');
  assert.equal(step1.decisions.length, 1); // immutable
});

test('getAncestryPath follows branched parents in root-to-tip order', () => {
  const pgRun = SEED_RUNS[0];
  const forkPath = getAncestryPath(pgRun.checkpoints, 'pg-fork-1');
  assert.deepEqual(
    forkPath.map((c) => c.id),
    ['pg-1', 'pg-2', 'pg-fork-1'],
  );
});

test('compareContextStrategies computes valid replay and snapshot token metrics', () => {
  const pgRun = SEED_RUNS[0];
  const cmp = compareContextStrategies(pgRun, 'pg-4');
  assert.equal(cmp.stepCount, 4);
  assert.ok(cmp.replayTokens > 0);
  assert.ok(cmp.snapshotTokens > 0);
  assert.ok(cmp.replayPayload.includes('Migration Plan'));
  assert.ok(cmp.snapshotPayload.includes('email_normalized'));
});

test('suggestNextBranchName avoids collisions', () => {
  assert.equal(suggestNextBranchName(['main'], 'main'), 'fork-1');
  assert.equal(suggestNextBranchName(['main', 'fork-1'], 'main'), 'fork-2');
  assert.equal(suggestNextBranchName(['main', 'fork-1', 'fork-1-alt-1'], 'fork-1'), 'fork-1-alt-2');
});

test('validateImportedRun rejects malformed payloads and accepts valid runs', () => {
  assert.equal(validateImportedRun(null).ok, false);
  assert.equal(validateImportedRun({ title: 'Only title' }).ok, false);
  const valid = validateImportedRun(SEED_RUNS[1]);
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.run.title, SEED_RUNS[1].title);
  }
});
