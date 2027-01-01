import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeChecklistProgress,
  generateLicense,
  generateReadme,
  generateWalkthroughScript,
} from './exportKit';
import { SEED_RUNS } from '../data/seedRuns';

test('generateLicense produces valid MIT License with custom owner', () => {
  const lic = generateLicense('Nithish Yadav', 2026);
  assert.ok(lic.includes('MIT License'));
  assert.ok(lic.includes('Copyright (c) 2026 Nithish Yadav'));
});

test('generateReadme and generateWalkthroughScript embed active run context', () => {
  const cfg = {
    projectName: 'Relay',
    authorName: 'Nithish Yadav',
    repoUrl: 'https://github.com/example/relay',
    walkthroughUrl: 'https://youtu.be/demo',
    liveUrl: 'https://relay.example.com',
    tagline: 'Stateful swarm workbench.',
    irysNote: 'Benchmarked snapshot compaction against linear replay.',
    checklist: { 'github-repo': true, readme: true },
  };
  const readme = generateReadme(cfg, SEED_RUNS[0]);
  assert.ok(readme.includes('https://github.com/example/relay'));
  assert.ok(readme.includes(SEED_RUNS[0].title));

  const script = generateWalkthroughScript(cfg, SEED_RUNS[0]);
  assert.ok(script.includes('0:00 – 0:25'));
  assert.ok(script.includes('2:30 – 3:00'));

  const progress = computeChecklistProgress(cfg.checklist);
  assert.equal(progress.requiredDone, 2);
  assert.equal(progress.requiredTotal, 5);
});
