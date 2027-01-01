import type {
  Checkpoint,
  CodexState,
  ContextComparison,
  StateModule,
  StateArtifact,
  StatePatch,
  SwarmRun,
} from '../types';

export const EMPTY_CODEX_STATE: CodexState = {
  phase: 'Initialized',
  decisions: [],
  constraints: [],
  modules: [],
  risks: [],
  openQuestions: [],
  artifacts: [],
};

export function cloneState(state: CodexState): CodexState {
  return {
    phase: state.phase,
    decisions: [...state.decisions],
    constraints: [...state.constraints],
    modules: state.modules.map((m) => ({ ...m })),
    risks: [...state.risks],
    openQuestions: [...state.openQuestions],
    artifacts: state.artifacts.map((a) => ({ ...a })),
  };
}

function mergeUniqueStrings(base: string[], add?: string[], remove?: string[]): string[] {
  const removeSet = new Set((remove ?? []).map((s) => s.trim().toLowerCase()));
  const next = base.filter((item) => !removeSet.has(item.trim().toLowerCase()));
  const seen = new Set(next.map((item) => item.trim().toLowerCase()));
  for (const item of add ?? []) {
    const clean = item.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      next.push(clean);
    }
  }
  return next;
}

function mergeModules(
  base: StateModule[],
  upsert?: StateModule[],
  remove?: string[],
): StateModule[] {
  const removeSet = new Set((remove ?? []).map((s) => s.trim().toLowerCase()));
  const map = new Map<string, StateModule>();
  for (const mod of base) {
    const key = mod.name.trim().toLowerCase();
    if (!removeSet.has(key)) {
      map.set(key, { ...mod });
    }
  }
  for (const mod of upsert ?? []) {
    const name = mod.name.trim();
    if (!name) continue;
    map.set(name.toLowerCase(), {
      name,
      responsibility: mod.responsibility.trim(),
      status: mod.status,
    });
  }
  return Array.from(map.values());
}

function mergeArtifacts(base: StateArtifact[], upsert?: StateArtifact[]): StateArtifact[] {
  const map = new Map<string, StateArtifact>();
  for (const art of base) {
    map.set(art.path.trim().toLowerCase(), { ...art });
  }
  for (const art of upsert ?? []) {
    const path = art.path.trim();
    if (!path) continue;
    map.set(path.toLowerCase(), {
      path,
      summary: art.summary.trim(),
      snippet: art.snippet,
    });
  }
  return Array.from(map.values());
}

export function applyStatePatch(current: CodexState, patch: StatePatch): CodexState {
  const base = cloneState(current);
  return {
    phase: patch.phase?.trim() ? patch.phase.trim() : base.phase,
    decisions: mergeUniqueStrings(base.decisions, patch.addDecisions, patch.removeDecisions),
    constraints: mergeUniqueStrings(base.constraints, patch.addConstraints, patch.removeConstraints),
    modules: mergeModules(base.modules, patch.upsertModules, patch.removeModules),
    risks: mergeUniqueStrings(base.risks, patch.addRisks, patch.removeRisks),
    openQuestions: mergeUniqueStrings(
      base.openQuestions,
      patch.addOpenQuestions,
      patch.removeOpenQuestions,
    ),
    artifacts: mergeArtifacts(base.artifacts, patch.upsertArtifacts),
  };
}

export function getAncestryPath(checkpoints: Checkpoint[], targetId: string): Checkpoint[] {
  const byId = new Map<string, Checkpoint>();
  for (const cp of checkpoints) {
    byId.set(cp.id, cp);
  }
  const path: Checkpoint[] = [];
  const visited = new Set<string>();
  let cursor = byId.get(targetId);
  while (cursor && !visited.has(cursor.id)) {
    visited.add(cursor.id);
    path.push(cursor);
    cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined;
  }
  return path.reverse();
}

export function listBranches(checkpoints: Checkpoint[]): string[] {
  const set = new Set<string>();
  for (const cp of checkpoints) {
    set.add(cp.branch);
  }
  return Array.from(set);
}

export function estimateTokens(text: string): number {
  const clean = text.trim();
  if (!clean) return 0;
  // Standard heuristic for English + JSON/code (~3.7 chars per token)
  return Math.max(1, Math.ceil(clean.length / 3.7));
}

export function buildReplayPayload(run: SwarmRun, targetCheckpointId: string): string {
  const ancestry = getAncestryPath(run.checkpoints, targetCheckpointId);
  const header = `Run: ${run.title}\nGoal: ${run.goal}\n`;
  const transcript = ancestry
    .map(
      (cp, idx) =>
        `--- Turn ${idx + 1} [${cp.role} · ${cp.branch}] ${cp.title} ---\nDirective: ${cp.directive}\n\n${cp.output}\n`,
    )
    .join('\n');
  return `${header}\n${transcript}`.trim();
}

export function buildSnapshotPayload(run: SwarmRun, targetCheckpointId: string): string {
  const target = run.checkpoints.find((c) => c.id === targetCheckpointId);
  if (!target) {
    return JSON.stringify({ title: run.title, goal: run.goal, state: EMPTY_CODEX_STATE }, null, 2);
  }
  const compact = {
    title: run.title,
    goal: run.goal,
    branch: target.branch,
    lastStep: `${target.role}: ${target.title}`,
    state: target.stateSnapshot,
  };
  return JSON.stringify(compact, null, 2);
}

export function compareContextStrategies(
  run: SwarmRun,
  targetCheckpointId: string,
): ContextComparison {
  const ancestry = getAncestryPath(run.checkpoints, targetCheckpointId);
  const target = ancestry[ancestry.length - 1];
  const replayPayload = buildReplayPayload(run, targetCheckpointId);
  const snapshotPayload = buildSnapshotPayload(run, targetCheckpointId);
  const replayChars = replayPayload.length;
  const snapshotChars = snapshotPayload.length;
  const replayTokens = estimateTokens(replayPayload);
  const snapshotTokens = estimateTokens(snapshotPayload);
  const savingsPercent =
    replayTokens > 0 ? Math.round(((replayTokens - snapshotTokens) / replayTokens) * 100) : 0;
  const reductionFactor =
    snapshotTokens > 0 ? Number((replayTokens / snapshotTokens).toFixed(2)) : 1;

  return {
    replayChars,
    snapshotChars,
    replayTokens,
    snapshotTokens,
    savingsPercent,
    reductionFactor,
    stepCount: ancestry.length,
    decisionCount: target ? target.stateSnapshot.decisions.length : 0,
    replayPayload,
    snapshotPayload,
  };
}

export function countChildren(checkpoints: Checkpoint[], checkpointId: string): number {
  return checkpoints.filter((c) => c.parentId === checkpointId).length;
}

export function suggestNextBranchName(existingBranches: string[], fromBranch: string): string {
  const base = fromBranch === 'main' ? 'fork' : `${fromBranch}-alt`;
  let idx = 1;
  while (existingBranches.includes(`${base}-${idx}`)) {
    idx += 1;
  }
  return `${base}-${idx}`;
}

export function validateImportedRun(raw: unknown): { ok: true; run: SwarmRun } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'File must contain a JSON object representing a swarm run.' };
  }
  const candidate = raw as Partial<SwarmRun>;
  if (typeof candidate.title !== 'string' || !candidate.title.trim()) {
    return { ok: false, error: 'Missing required string field: title.' };
  }
  if (typeof candidate.goal !== 'string' || !candidate.goal.trim()) {
    return { ok: false, error: 'Missing required string field: goal.' };
  }
  if (!Array.isArray(candidate.checkpoints) || candidate.checkpoints.length === 0) {
    return { ok: false, error: 'Run must include at least one checkpoint.' };
  }
  if (candidate.checkpoints.length > 200) {
    return { ok: false, error: 'Run exceeds maximum import limit of 200 checkpoints.' };
  }

  for (const cp of candidate.checkpoints) {
    if (!cp || typeof cp !== 'object' || typeof cp.id !== 'string' || typeof cp.title !== 'string') {
      return { ok: false, error: 'Each checkpoint must have string id and title fields.' };
    }
    if (!cp.stateSnapshot || typeof cp.stateSnapshot !== 'object') {
      return { ok: false, error: `Checkpoint "${cp.title}" is missing stateSnapshot.` };
    }
  }

  const activeId =
    typeof candidate.activeCheckpointId === 'string' &&
    candidate.checkpoints.some((c) => c.id === candidate.activeCheckpointId)
      ? candidate.activeCheckpointId
      : candidate.checkpoints[candidate.checkpoints.length - 1].id;

  return {
    ok: true,
    run: {
      id:
        typeof candidate.id === 'string' && candidate.id.trim()
          ? candidate.id.trim()
          : `run-${Date.now()}`,
      title: candidate.title.trim(),
      goal: candidate.goal.trim(),
      repoHint: typeof candidate.repoHint === 'string' ? candidate.repoHint.trim() : '',
      updatedAt:
        typeof candidate.updatedAt === 'string' ? candidate.updatedAt : new Date().toISOString(),
      checkpoints: candidate.checkpoints,
      activeCheckpointId: activeId,
    },
  };
}
