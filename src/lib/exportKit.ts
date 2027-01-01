import type { SubmissionConfig, SwarmRun } from '../types';
import { compareContextStrategies, listBranches } from './stateEngine';

export interface ChecklistItem {
  id: string;
  label: string;
  detail: string;
  required: boolean;
}

export const SUBMISSION_CHECKLIST: ChecklistItem[] = [
  {
    id: 'github-repo',
    label: 'Public GitHub repository URL',
    detail: 'Confirm repo visibility is Public and accessible without login.',
    required: true,
  },
  {
    id: 'readme',
    label: 'Clear README.md in repository root',
    detail: 'Include problem statement, architecture, setup commands, and live link.',
    required: true,
  },
  {
    id: 'license',
    label: 'Open-source LICENSE file included',
    detail: 'MIT, Apache-2.0, or equivalent SPDX-recognized license.',
    required: true,
  },
  {
    id: 'walkthrough',
    label: 'Up to 3-minute live walkthrough uploaded',
    detail: 'Screen recording with voiceover posted on YouTube or LinkedIn.',
    required: true,
  },
  {
    id: 'access-check',
    label: 'Verify public access for judges',
    detail: 'Test GitHub, live deployment, and video links in an incognito window.',
    required: true,
  },
  {
    id: 'irys-note',
    label: 'Optional IRYS platform integration note',
    detail: 'Document how Long-Context API or state compaction was benchmarked.',
    required: false,
  },
];

export function generateLicense(authorName: string, year = 2026): string {
  const owner = authorName.trim() || 'Open Source Contributors';
  return `MIT License

Copyright (c) ${year} ${owner}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;
}

export function generateReadme(config: SubmissionConfig, activeRun: SwarmRun | null): string {
  const project = config.projectName.trim() || 'Relay';
  const tagline =
    config.tagline.trim() ||
    'Open-source Stateful Swarm and Codex workbench with checkpoint branching and state diffing.';
  const repoLine = config.repoUrl.trim() ? `- **Repository**: ${config.repoUrl.trim()}` : '';
  const liveLine = config.liveUrl.trim() ? `- **Live Demo**: ${config.liveUrl.trim()}` : '';
  const videoLine = config.walkthroughUrl.trim()
    ? `- **Walkthrough (<=3 min)**: ${config.walkthroughUrl.trim()}`
    : '';
  const links = [repoLine, liveLine, videoLine].filter(Boolean).join('\n');

  const exampleSection = activeRun
    ? `\n## Example Stateful Run: ${activeRun.title}\n\nGoal: ${activeRun.goal}\n\n- Checkpoints recorded: ${activeRun.checkpoints.length}\n- Branches explored: ${listBranches(activeRun.checkpoints).join(', ')}\n`
    : '';

  const irysSection = config.irysNote.trim()
    ? `\n## IRYS / Long-Context Benchmark Note\n\n${config.irysNote.trim()}\n`
    : '';

  return `# ${project}

${tagline}

${links ? `## Links\n\n${links}\n` : ''}
## What Problem This Solves

Multi-agent workflows frequently bury architectural decisions inside long linear transcripts. ${project} stores every agent turn as a versioned **Codex State Checkpoint** so teams can inspect structured state diffs, fork alternative reasoning branches from any earlier step, and benchmark compacted snapshots against full history replay.

## Key Capabilities

- **Stateful Swarm Orchestration**: Sequential and branched execution across Planner, Architect, Critic, Codex, and Synthesizer roles via server-side Gemini Interactions API.
- **Checkpoint Branching**: Fork from any prior state with a new directive without mutating existing history.
- **Structural State Diffs**: Compare added, modified, and removed decisions, constraints, modules, risks, and artifacts.
- **Context Compaction Benchmark**: Measure character and estimated token reduction across Full Replay vs. State Snapshot strategies.
- **Local-First Import & Export**: Validate and export complete swarm runs as portable JSON.
${exampleSection}${irysSection}
## Quickstart

\`\`\`bash
npm install
cp .env.example .env
# Add GEMINI_API_KEY in .env (optional: IRYS_API_URL, IRYS_API_KEY)
npm run dev
\`\`\`

## License

MIT License — Copyright (c) 2026 ${config.authorName.trim() || 'Open Source Contributors'}. See [LICENSE](./LICENSE).
`;
}

export function generateWalkthroughScript(
  config: SubmissionConfig,
  activeRun: SwarmRun | null,
): string {
  const project = config.projectName.trim() || 'Relay';
  const title = activeRun?.title ?? 'a multi-agent architecture run';
  const firstStep = activeRun?.checkpoints[0]?.title ?? 'Initial plan';
  const lastStep =
    activeRun?.checkpoints[activeRun.checkpoints.length - 1]?.title ?? 'Final synthesis';
  const branches = activeRun ? listBranches(activeRun.checkpoints) : ['main'];
  const comparison =
    activeRun && activeRun.activeCheckpointId
      ? compareContextStrategies(activeRun, activeRun.activeCheckpointId)
      : null;

  const savingsLine = comparison
    ? `Show how State Snapshot cuts context from ~${comparison.replayTokens} tokens down to ~${comparison.snapshotTokens} tokens (${comparison.savingsPercent}% reduction across ${comparison.stepCount} turns).`
    : 'Show the Context Benchmark tab comparing Full Transcript Replay vs. Compacted State Snapshot.';

  return `# ${project} — 3-Minute Walkthrough Script

## 0:00 – 0:25 | Hook & Problem
- **Show**: Open the live ${project} workbench directly on "${title}".
- **Say**: "Most multi-agent apps collapse every decision into a giant chat log. When you want to revisit step 1 or test a different tradeoff, you lose state. ${project} turns every agent turn into a versioned checkpoint you can inspect, diff, and fork."

## 0:25 – 1:10 | Stateful Checkpoint Flow
- **Show**: Click from "${firstStep}" to "${lastStep}" across branches (${branches.join(', ')}).
- **Say**: "Each agent receives a clean Codex state snapshot—decisions, constraints, modules, risks, and artifacts. Watch the Diff tab highlight exact additions, updates, and removals between any two checkpoints."

## 1:10 – 1:55 | Live Branching Execution
- **Show**: Fork from an earlier checkpoint with a new directive and click Run Step.
- **Say**: "Instead of restarting the entire swarm, I branch right from this checkpoint. The server calls the Gemini Interactions API with the snapshot and creates a new versioned child state on its own branch."

## 1:55 – 2:30 | Context Compaction Benchmark
- **Show**: Switch to the Context Benchmark view.
- **Say**: "${savingsLine}"

## 2:30 – 3:00 | Open-Source Ship Readiness
- **Show**: Open Ship Kit (README, MIT License, checklist) and the public GitHub repo.
- **Say**: "${project} is MIT-licensed, documented, and ready to clone locally with one command. Links to the repo and live demo are right below."
`;
}

export function generateArchitectureSpec(activeRun: SwarmRun): string {
  const target =
    activeRun.checkpoints.find((c) => c.id === activeRun.activeCheckpointId) ??
    activeRun.checkpoints[activeRun.checkpoints.length - 1];
  const state = target.stateSnapshot;

  const list = (items: string[]) =>
    items.length > 0 ? items.map((i) => `- ${i}`).join('\n') : '- _None recorded_';

  const modules =
    state.modules.length > 0
      ? state.modules
          .map((m) => `| ${m.name} | ${m.status} | ${m.responsibility} |`)
          .join('\n')
      : '| _None_ | — | — |';

  return `# Architecture Spec: ${activeRun.title}

**Goal**: ${activeRun.goal}  
**Active Checkpoint**: ${target.title} (${target.role} on branch \`${target.branch}\`)  
**Phase**: ${state.phase}

## Key Decisions
${list(state.decisions)}

## Constraints
${list(state.constraints)}

## Modules
| Module | Status | Responsibility |
| :--- | :--- | :--- |
${modules}

## Risks
${list(state.risks)}

## Open Questions
${list(state.openQuestions)}
`;
}

export function computeChecklistProgress(checklist: Record<string, boolean>): {
  requiredDone: number;
  requiredTotal: number;
  totalDone: number;
  total: number;
} {
  const requiredItems = SUBMISSION_CHECKLIST.filter((i) => i.required);
  const requiredDone = requiredItems.filter((i) => checklist[i.id]).length;
  const totalDone = SUBMISSION_CHECKLIST.filter((i) => checklist[i.id]).length;
  return {
    requiredDone,
    requiredTotal: requiredItems.length,
    totalDone,
    total: SUBMISSION_CHECKLIST.length,
  };
}
