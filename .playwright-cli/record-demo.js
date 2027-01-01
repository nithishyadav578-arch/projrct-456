async (page) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('http://localhost:3000', { waitUntil: 'load' });
  await page.waitForTimeout(1000);

  await page.screencast.start({
    path: '.aistudio/artifacts/computer_use/relay-demo.webm',
    size: { width: 1280, height: 720 },
    fps: 30,
  });

  await page.screencast.showActions({
    cursor: 'pointer',
    duration: 700,
    style: {
      point: 'width: 22px; height: 22px; border-radius: 50%; background: rgba(29, 78, 216, 0.35); border: 2px solid rgba(29, 78, 216, 0.9);',
      title: 'display: none',
    },
  });

  const showCard = async (title, subtitle, kicker, duration) => {
    const overlay = await page.screencast.showOverlay(`
      <div style="position: fixed; inset: 0; background: #0f172a;
        display: flex; align-items: center; justify-content: center;
        font-family: 'Plus Jakarta Sans', system-ui, sans-serif; z-index: 99999;">
        <div style="max-width: 720px; text-align: center; padding: 48px;">
          <div style="display: inline-block; font-size: 12px; font-weight: 700; letter-spacing: 0.14em;
            text-transform: uppercase; color: #60a5fa; margin-bottom: 16px;">${kicker}</div>
          <div style="font-size: 52px; font-weight: 800; color: #f8fafc; letter-spacing: -0.03em;
            line-height: 1.08; margin-bottom: 16px;">${title}</div>
          <div style="font-size: 20px; font-weight: 400; color: #cbd5e1; line-height: 1.5;">${subtitle}</div>
        </div>
      </div>
    `);
    await page.waitForTimeout(duration);
    await overlay.dispose();
  };

  const showCaption = (text) => page.screencast.showOverlay(`
    <div style="position: fixed; bottom: 12px; left: 50%; transform: translateX(-50%);
      padding: 8px 18px; background: #0f172a; color: #f8fafc;
      border: 1px solid rgba(148, 163, 184, 0.25);
      border-radius: 999px; font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
      font-size: 13px; font-weight: 500; box-shadow: 0 8px 24px rgba(15,23,42,0.28); white-space: nowrap;">
      ${text}
    </div>
  `);

  // Opening title card
  await showCard(
    'Relay',
    'Open-source Stateful Swarm &amp; Codex workbench — inspect, diff, fork, and benchmark every AI agent turn.',
    'Live Walkthrough',
    2400
  );

  // Scene 1: Workbench overview
  let cap = await showCaption('1 · Every agent turn is a versioned checkpoint across branches');
  await page.waitForTimeout(1600);

  await page.getByRole('button', { name: 'fork-1', exact: true }).click();
  await page.waitForTimeout(1100);
  await page.getByRole('button', { name: 'All branches', exact: true }).click();
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: /Evaluate logical replication/i }).click();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: /Emit trigger SQL/i }).click();
  await page.waitForTimeout(900);
  await cap.dispose();

  // Scene 2a: Diff & Codex State
  cap = await showCaption('2 · Inspect real state diffs and structured Codex State at every step');
  await page.getByRole('tab', { name: /Diff/i }).click();
  await page.waitForTimeout(2300);
  await page.getByRole('tab', { name: /Codex State/i }).click();
  await page.waitForTimeout(1800);
  await cap.dispose();

  // Scene 2b: Prompt Context toggle
  cap = await showCaption('3 · Toggle between Compacted State Snapshot and Full Linear Replay');
  await page.getByRole('tab', { name: /Prompt Context/i }).click();
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: /Full Replay/i }).click();
  await page.waitForTimeout(1500);
  await cap.dispose();

  // Scene 3: Benchmark view
  await showCard(
    'Context Benchmark',
    'Measure token footprint and factual recall: Compacted State Snapshot vs. Full Linear Transcript.',
    'Section 02',
    1800
  );
  await page.getByRole('button', { name: 'Benchmark', exact: true }).click();
  cap = await showCaption('4 · Measure exact token footprint and factual recall side by side');
  await page.waitForTimeout(2600);
  await cap.dispose();

  // Scene 4: Decisions API view
  await page.getByRole('button', { name: 'Decisions', exact: true }).click();
  cap = await showCaption('5 · Sort, score &amp; decide with calibrated confidence via Gemini Decisions API');
  await page.waitForTimeout(1600);
  await page.getByRole('button', { name: 'PR Risk Triage' }).click();
  await page.waitForTimeout(1500);
  await cap.dispose();

  // Scene 5: Ideas view
  await page.getByRole('button', { name: 'Ideas', exact: true }).click();
  cap = await showCaption('6 · Generate open-source concepts and launch straight into a swarm run');
  await page.waitForTimeout(2000);
  await cap.dispose();

  // Scene 6: Ship Kit
  await showCard(
    'Ship Kit',
    'Auto-generated README.md, MIT LICENSE, timed 3-minute walkthrough script, and submission checklist.',
    'Section 03',
    1800
  );
  await page.getByRole('button', { name: 'Ship Kit', exact: true }).click();
  cap = await showCaption('7 · Export README, MIT License &amp; timed 3-minute walkthrough script');
  await page.waitForTimeout(1600);
  await page.getByRole('tab', { name: '3-Min Script' }).click();
  await page.waitForTimeout(1800);
  await page.getByRole('tab', { name: 'LICENSE' }).click();
  await page.waitForTimeout(1400);
  await cap.dispose();

  // Scene 7: Assistant Drawer
  await page.getByRole('button', { name: 'Workbench', exact: true }).click();
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Assistant' }).click();
  cap = await showCaption('8 · Context-aware assistant grounded in the active swarm state');
  await page.waitForTimeout(2000);
  await page.getByRole('button', { name: 'Close assistant' }).click();
  await cap.dispose();

  // Closing card
  await showCard(
    'Relay',
    'Open source &amp; MIT licensed · Branching Checkpoints · Diffs · Context Compaction · Gemini API · Firestore Sync',
    'Thanks for watching',
    2400
  );

  await page.screencast.stop();
}
