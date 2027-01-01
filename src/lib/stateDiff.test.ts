import test from 'node:test';
import assert from 'node:assert/strict';
import { diffCodexStates, summarizeDiffCounts } from './stateDiff';
import { EMPTY_CODEX_STATE, applyStatePatch } from './stateEngine';

test('diffCodexStates identifies added, modified, and removed entries accurately', () => {
  const before = applyStatePatch(EMPTY_CODEX_STATE, {
    phase: 'Discovery',
    addDecisions: ['Keep legacy column'],
    upsertModules: [{ name: 'api', responsibility: 'Serves v1', status: 'proposed' }],
    addRisks: ['Unknown read latency'],
  });
  const after = applyStatePatch(before, {
    phase: 'Architecture',
    removeDecisions: ['Keep legacy column'],
    addDecisions: ['Dual-write with trigger'],
    upsertModules: [{ name: 'api', responsibility: 'Serves v1 and v2', status: 'active' }],
  });

  const diff = diffCodexStates(before, after);
  const counts = summarizeDiffCounts(diff);

  assert.equal(counts.added, 1);
  assert.equal(counts.removed, 1);
  assert.equal(counts.modified, 2); // phase + api module
  assert.equal(counts.total, 4);
});
