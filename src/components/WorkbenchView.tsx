import { useMemo, useState } from 'react';
import { GitBranch, Loader2, Play, Plus, Minus, RefreshCw } from 'lucide-react';
import type { AgentRole, Checkpoint, ContextStrategy, SwarmRun } from '../types';
import {
  applyStatePatch,
  compareContextStrategies,
  EMPTY_CODEX_STATE,
  listBranches,
  suggestNextBranchName,
} from '../lib/stateEngine';
import { diffCodexStates, summarizeDiffCounts } from '../lib/stateDiff';
import { MarkdownText } from './MarkdownText';

interface WorkbenchViewProps {
  run: SwarmRun;
  onSelectCheckpoint: (checkpointId: string) => void;
  onAddCheckpoint: (checkpoint: Checkpoint) => void;
  onOpenNewRun: () => void;
}

const ROLES: AgentRole[] = ['Planner', 'Architect', 'Critic', 'Codex', 'Synthesizer'];

type InspectorTab = 'output' | 'state' | 'diff' | 'context';

export function WorkbenchView({
  run,
  onSelectCheckpoint,
  onAddCheckpoint,
  onOpenNewRun,
}: WorkbenchViewProps) {
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('output');
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [compareBaselineId, setCompareBaselineId] = useState<string>('parent');

  const [role, setRole] = useState<AgentRole>('Critic');
  const [directive, setDirective] = useState('');
  const [forkMode, setForkMode] = useState(false);
  const [strategy, setStrategy] = useState<ContextStrategy>('snapshot');
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState('');

  const activeCheckpoint = useMemo(
    () =>
      run.checkpoints.find((c) => c.id === run.activeCheckpointId) ??
      run.checkpoints[run.checkpoints.length - 1],
    [run],
  );

  const branches = useMemo(() => listBranches(run.checkpoints), [run.checkpoints]);

  const visibleCheckpoints = useMemo(() => {
    if (branchFilter === 'all') return run.checkpoints;
    return run.checkpoints.filter((c) => c.branch === branchFilter);
  }, [run.checkpoints, branchFilter]);

  const baselineState = useMemo(() => {
    if (!activeCheckpoint) return EMPTY_CODEX_STATE;
    if (compareBaselineId === 'parent') {
      if (!activeCheckpoint.parentId) return EMPTY_CODEX_STATE;
      return (
        run.checkpoints.find((c) => c.id === activeCheckpoint.parentId)?.stateSnapshot ??
        EMPTY_CODEX_STATE
      );
    }
    return (
      run.checkpoints.find((c) => c.id === compareBaselineId)?.stateSnapshot ?? EMPTY_CODEX_STATE
    );
  }, [activeCheckpoint, compareBaselineId, run.checkpoints]);

  const diffEntries = useMemo(
    () =>
      activeCheckpoint
        ? diffCodexStates(baselineState, activeCheckpoint.stateSnapshot)
        : [],
    [baselineState, activeCheckpoint],
  );
  const diffCounts = useMemo(() => summarizeDiffCounts(diffEntries), [diffEntries]);

  const contextComparison = useMemo(
    () =>
      activeCheckpoint
        ? compareContextStrategies(run, activeCheckpoint.id)
        : null,
    [run, activeCheckpoint],
  );

  const handleRunStep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCheckpoint || !contextComparison) return;
    if (!directive.trim()) {
      setRunError('Enter a directive describing what this agent turn should accomplish.');
      return;
    }

    setRunError('');
    setRunning(true);
    try {
      const contextPayload =
        strategy === 'replay' ? contextComparison.replayPayload : contextComparison.snapshotPayload;

      const res = await fetch('/api/swarm/step', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role,
          directive: directive.trim(),
          contextStrategy: strategy,
          contextPayload,
          runTitle: run.title,
          runGoal: run.goal,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Server responded with HTTP ${res.status}`);
      }

      const targetBranch = forkMode
        ? suggestNextBranchName(branches, activeCheckpoint.branch)
        : activeCheckpoint.branch;

      const nextState = applyStatePatch(activeCheckpoint.stateSnapshot, data.patch || {});
      const nextCheckpoint: Checkpoint = {
        id: `cp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        parentId: activeCheckpoint.id,
        branch: targetBranch,
        role,
        title: String(data.title || `${role} step`),
        directive: directive.trim(),
        summary: String(data.summary || ''),
        output: String(data.output || ''),
        patch: data.patch || {},
        stateSnapshot: nextState,
        createdAt: new Date().toISOString(),
        durationMs: Number(data.durationMs || 0),
        contextStrategy: strategy,
        source: 'live',
      };

      onAddCheckpoint(nextCheckpoint);
      setDirective('');
      setForkMode(false);
      setBranchFilter('all');
      setInspectorTab('output');
    } catch (err) {
      setRunError(err instanceof Error ? err.message : 'Failed to execute agent step.');
    } finally {
      setRunning(false);
    }
  };

  if (!activeCheckpoint) {
    return (
      <div className="p-8 text-center">
        <p className="text-sm text-slate-600 mb-4">This run has no checkpoints yet.</p>
        <button
          type="button"
          onClick={onOpenNewRun}
          className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800"
        >
          Create First Run
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Run header summary */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="max-w-3xl">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              {run.title}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{run.goal}</p>
            <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 tabular-nums">
              {run.repoHint && (
                <>
                  <span className="font-mono text-slate-700">{run.repoHint}</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>{run.checkpoints.length} checkpoints</span>
              <span aria-hidden="true">·</span>
              <span>{branches.length} branches</span>
              <span aria-hidden="true">·</span>
              <span>{activeCheckpoint.stateSnapshot.decisions.length} decisions</span>
              <span aria-hidden="true">·</span>
              <span>{activeCheckpoint.stateSnapshot.modules.length} modules</span>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setBranchFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                branchFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All branches
            </button>
            {branches.map((br) => (
              <button
                key={br}
                type="button"
                onClick={() => setBranchFilter(br)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  branchFilter === br
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {br}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Main split workspace: Timeline + Composer (left) | State Inspector (right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Column: Checkpoints & Live Next Step Composer */}
        <div className="xl:col-span-5 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Checkpoint Timeline</h2>
              <span className="text-xs text-slate-500 tabular-nums">
                {visibleCheckpoints.length} shown
              </span>
            </div>

            <div className="divide-y divide-slate-100" data-testid="checkpoint-list">
              {visibleCheckpoints.map((cp, index) => {
                const isSelected = cp.id === activeCheckpoint.id;
                const isFork = cp.branch !== 'main';
                return (
                  <button
                    key={cp.id}
                    type="button"
                    onClick={() => onSelectCheckpoint(cp.id)}
                    className={`w-full text-left px-5 py-3.5 transition-colors flex items-start gap-3 ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`mt-0.5 font-mono text-xs tabular-nums w-6 shrink-0 ${
                        isSelected ? 'text-blue-700 font-semibold' : 'text-slate-400'
                      }`}
                    >
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-sm font-medium truncate ${
                            isSelected ? 'text-blue-950' : 'text-slate-900'
                          }`}
                        >
                          {cp.title}
                        </span>
                        {isFork && (
                          <GitBranch className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-label="Forked branch" />
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 line-clamp-1">{cp.summary}</p>
                      <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-500 tabular-nums">
                        <span className="font-medium text-slate-700">{cp.role}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{cp.branch}</span>
                        <span aria-hidden="true">·</span>
                        <span>{(cp.durationMs / 1000).toFixed(2)}s</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Live Next-Step / Fork Composer */}
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-slate-900">Run Next Agent Step</h2>
              <button
                type="button"
                onClick={() => setForkMode((v) => !v)}
                aria-pressed={forkMode}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  forkMode
                    ? 'bg-amber-50 border-amber-300 text-amber-800'
                    : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                }`}
              >
                <GitBranch className="w-3.5 h-3.5" />
                {forkMode ? 'Forking new branch' : 'Fork branch'}
              </button>
            </div>

            <form onSubmit={handleRunStep} className="space-y-4">
              {runError && (
                <p
                  role="alert"
                  className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
                >
                  {runError}
                </p>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="step-role" className="block text-xs font-medium text-slate-600 mb-1">
                    Agent role
                  </label>
                  <select
                    id="step-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as AgentRole)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="step-strategy" className="block text-xs font-medium text-slate-600 mb-1">
                    Context mode
                  </label>
                  <select
                    id="step-strategy"
                    value={strategy}
                    onChange={(e) => setStrategy(e.target.value as ContextStrategy)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  >
                    <option value="snapshot">State Snapshot</option>
                    <option value="replay">Full Replay</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="step-directive" className="block text-xs font-medium text-slate-600 mb-1">
                  Directive from “{activeCheckpoint.title}”
                </label>
                <textarea
                  id="step-directive"
                  rows={3}
                  value={directive}
                  onChange={(e) => setDirective(e.target.value)}
                  placeholder="e.g., Audit failure modes if the backfill pauses mid-batch and emit a recovery SQL script."
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-xs text-slate-500 tabular-nums">
                  {contextComparison
                    ? `~${
                        strategy === 'replay'
                          ? contextComparison.replayTokens
                          : contextComparison.snapshotTokens
                      } input tokens`
                    : ''}
                </span>
                <button
                  type="submit"
                  disabled={running}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                >
                  {running ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Running...
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      {forkMode ? 'Fork & Run' : 'Run Step'}
                    </>
                  )}
                </button>
              </div>
            </form>
          </section>
        </div>

        {/* Right Column: Structured Inspector */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="tablist" aria-label="Checkpoint inspector">
              {(
                [
                  ['output', 'Output'],
                  ['state', 'Codex State'],
                  ['diff', `Diff (${diffCounts.total})`],
                  ['context', 'Prompt Context'],
                ] as const
              ).map(([tabId, label]) => (
                <button
                  key={tabId}
                  type="button"
                  role="tab"
                  aria-selected={inspectorTab === tabId}
                  onClick={() => setInspectorTab(tabId)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    inspectorTab === tabId
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="text-xs text-slate-500 tabular-nums">
              {activeCheckpoint.role} · <span className="font-mono">{activeCheckpoint.branch}</span>
            </div>
          </div>

          <div className="p-6">
            {inspectorTab === 'output' && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-lg font-semibold text-slate-900">{activeCheckpoint.title}</h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Directive: {activeCheckpoint.directive}
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-100">
                  <MarkdownText content={activeCheckpoint.output} />
                </div>

                {activeCheckpoint.patch.upsertArtifacts &&
                  activeCheckpoint.patch.upsertArtifacts.length > 0 && (
                    <div className="pt-4 border-t border-slate-100 space-y-3">
                      <h4 className="text-xs font-semibold text-slate-700">Artifacts added in this step</h4>
                      {activeCheckpoint.patch.upsertArtifacts.map((art) => (
                        <div key={art.path} className="space-y-1.5">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-mono font-medium text-slate-900">{art.path}</span>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span className="text-slate-500">{art.summary}</span>
                          </div>
                          <pre className="font-mono text-xs leading-relaxed bg-slate-900 text-slate-100 p-4 rounded-lg overflow-x-auto">
                            <code>{art.snippet}</code>
                          </pre>
                        </div>
                      ))}
                    </div>
                  )}
              </div>
            )}

            {inspectorTab === 'state' && (
              <div className="space-y-6">
                <div className="flex items-baseline justify-between gap-4 pb-3 border-b border-slate-100">
                  <div>
                    <p className="text-xs text-slate-500">Current phase</p>
                    <p className="text-base font-semibold text-slate-900">
                      {activeCheckpoint.stateSnapshot.phase}
                    </p>
                  </div>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {activeCheckpoint.stateSnapshot.decisions.length} decisions ·{' '}
                    {activeCheckpoint.stateSnapshot.risks.length} risks
                  </span>
                </div>

                <StateListSection title="Decisions" items={activeCheckpoint.stateSnapshot.decisions} />
                <StateListSection title="Constraints" items={activeCheckpoint.stateSnapshot.constraints} />

                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-slate-700">Modules</h4>
                  {activeCheckpoint.stateSnapshot.modules.length === 0 ? (
                    <p className="text-sm text-slate-400">No modules recorded yet.</p>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                          <tr>
                            <th className="py-2 px-3 font-medium">Module</th>
                            <th className="py-2 px-3 font-medium">Status</th>
                            <th className="py-2 px-3 font-medium">Responsibility</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {activeCheckpoint.stateSnapshot.modules.map((mod) => (
                            <tr key={mod.name}>
                              <td className="py-2.5 px-3 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                                {mod.name}
                              </td>
                              <td className="py-2.5 px-3 text-xs text-slate-600 capitalize whitespace-nowrap">
                                {mod.status}
                              </td>
                              <td className="py-2.5 px-3 text-xs text-slate-700">
                                {mod.responsibility}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <StateListSection title="Risks" items={activeCheckpoint.stateSnapshot.risks} />
                <StateListSection
                  title="Open Questions"
                  items={activeCheckpoint.stateSnapshot.openQuestions}
                />
              </div>
            )}

            {inspectorTab === 'diff' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-3 text-xs tabular-nums">
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                      <Plus className="w-3.5 h-3.5" /> {diffCounts.added} added
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                      <RefreshCw className="w-3 h-3" /> {diffCounts.modified} modified
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-red-700">
                      <Minus className="w-3.5 h-3.5" /> {diffCounts.removed} removed
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <label htmlFor="diff-baseline" className="text-xs text-slate-500">
                      Compare to
                    </label>
                    <select
                      id="diff-baseline"
                      value={compareBaselineId}
                      onChange={(e) => setCompareBaselineId(e.target.value)}
                      className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-md text-slate-800"
                    >
                      <option value="parent">Parent checkpoint</option>
                      {run.checkpoints
                        .filter((c) => c.id !== activeCheckpoint.id)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.branch}: {c.title}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                {diffEntries.length === 0 ? (
                  <p className="text-sm text-slate-500 py-6 text-center">
                    No state changes between the selected baseline and this checkpoint.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {diffEntries.map((entry, idx) => {
                      const isListItem =
                        entry.section === 'Decisions' ||
                        entry.section === 'Constraints' ||
                        entry.section === 'Risks' ||
                        entry.section === 'Open Questions';
                      return (
                        <div
                          key={`${entry.section}-${entry.key}-${idx}`}
                          className={`p-3 rounded-lg border text-xs ${
                            entry.kind === 'added'
                              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                              : entry.kind === 'removed'
                                ? 'bg-red-50/70 border-red-200 text-red-950'
                                : 'bg-amber-50/70 border-amber-200 text-amber-950'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 mb-1">
                            <span className="font-semibold whitespace-nowrap">
                              {entry.kind === 'added'
                                ? '+ Added'
                                : entry.kind === 'removed'
                                  ? '- Removed'
                                  : '~ Modified'}{' '}
                              · {entry.section}
                            </span>
                            {!isListItem && (
                              <span className="font-mono text-[11px] opacity-80 truncate">
                                {entry.key}
                              </span>
                            )}
                          </div>
                          {entry.before && (
                            <p className="line-through opacity-75 font-mono text-[11px] leading-relaxed">
                              {entry.before}
                            </p>
                          )}
                          {entry.after && (
                            <p className="font-mono text-[11px] leading-relaxed">{entry.after}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {inspectorTab === 'context' && contextComparison && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setStrategy('snapshot')}
                      className={`px-3 py-1 text-xs font-medium rounded-md ${
                        strategy === 'snapshot'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600'
                      }`}
                    >
                      State Snapshot (~{contextComparison.snapshotTokens} tok)
                    </button>
                    <button
                      type="button"
                      onClick={() => setStrategy('replay')}
                      className={`px-3 py-1 text-xs font-medium rounded-md ${
                        strategy === 'replay'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600'
                      }`}
                    >
                      Full Replay (~{contextComparison.replayTokens} tok)
                    </button>
                  </div>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {contextComparison.savingsPercent >= 0
                      ? `${contextComparison.savingsPercent}% delta via compaction`
                      : `${Math.abs(contextComparison.savingsPercent)}% structured state overhead`}
                  </span>
                </div>

                <pre className="font-mono text-xs leading-relaxed bg-slate-900 text-slate-100 p-4 rounded-lg max-h-[460px] overflow-auto">
                  <code>
                    {strategy === 'replay'
                      ? contextComparison.replayPayload
                      : contextComparison.snapshotPayload}
                  </code>
                </pre>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function StateListSection({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="space-y-2">
      <h4 className="text-xs font-semibold text-slate-700">{title}</h4>
      {items.length === 0 ? (
        <p className="text-sm text-slate-400">None recorded yet.</p>
      ) : (
        <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-5">
          {items.map((item, idx) => (
            <li key={idx}>{item}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
