import { useMemo, useState } from 'react';
import { Loader2, Play } from 'lucide-react';
import type { RecallBenchmarkResult, ServerStatus, SwarmRun } from '../types';
import { compareContextStrategies } from '../lib/stateEngine';

interface BenchmarkViewProps {
  runs: SwarmRun[];
  activeRun: SwarmRun;
  serverStatus: ServerStatus | null;
}

export function BenchmarkView({ runs, activeRun, serverStatus }: BenchmarkViewProps) {
  const [selectedRunId, setSelectedRunId] = useState(activeRun.id);
  const [question, setQuestion] = useState(
    'What lock timeout threshold and rollback soak duration were agreed on?',
  );
  const [expectedFact, setExpectedFact] = useState('50ms 72');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<RecallBenchmarkResult | null>(null);

  const run = useMemo(
    () => runs.find((r) => r.id === selectedRunId) ?? activeRun,
    [runs, selectedRunId, activeRun],
  );

  const comparison = useMemo(
    () => compareContextStrategies(run, run.activeCheckpointId),
    [run],
  );

  const maxTokens = Math.max(comparison.replayTokens, comparison.snapshotTokens, 1);

  const handleRunRecall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || !expectedFact.trim()) {
      setError('Enter both a recall question and expected keyword(s).');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/benchmark/recall', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: question.trim(),
          expectedFact: expectedFact.trim(),
          replayPayload: comparison.replayPayload,
          snapshotPayload: comparison.snapshotPayload,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setResult(data as RecallBenchmarkResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Recall benchmark failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Context Compaction Benchmark
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Compare exact payload size and factual recall between replaying a full linear transcript
              and injecting a compacted Codex state snapshot.
            </p>
          </div>
          <div className="min-w-[240px]">
            <label htmlFor="bench-run-select" className="block text-xs font-medium text-slate-600 mb-1">
              Target swarm run
            </label>
            <select
              id="bench-run-select"
              value={run.id}
              onChange={(e) => {
                setSelectedRunId(e.target.value);
                setResult(null);
              }}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
            >
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-4 pt-6 border-t border-slate-100">
          <div>
            <p className="text-xs text-slate-500">Full replay tokens</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums font-mono">
              {comparison.replayTokens}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">State snapshot tokens</p>
            <p className="mt-1 text-2xl font-semibold text-blue-700 tabular-nums font-mono">
              {comparison.snapshotTokens}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Steps compacted</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums font-mono">
              {comparison.stepCount}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Preserved decisions</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums font-mono">
              {comparison.decisionCount}
            </p>
          </div>
        </div>

        {/* Clean visual footprint bars */}
        <div className="mt-6 space-y-3 pt-4 border-t border-slate-100">
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-slate-600 tabular-nums">
              <span className="font-medium">Full Linear Replay</span>
              <span className="font-mono">{comparison.replayChars.toLocaleString()} chars</span>
            </div>
            <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-slate-500 rounded-full"
                style={{ width: `${Math.round((comparison.replayTokens / maxTokens) * 100)}%` }}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-slate-600 tabular-nums">
              <span className="font-medium">Compacted State Snapshot</span>
              <span className="font-mono">{comparison.snapshotChars.toLocaleString()} chars</span>
            </div>
            <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-700 rounded-full"
                style={{ width: `${Math.round((comparison.snapshotTokens / maxTokens) * 100)}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Live recall probe */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Live Recall Probe</h2>
          <p className="mt-1 text-xs text-slate-500">
            Queries both context payloads in parallel using the server-side Gemini endpoint and compares
            latency and factual recall.
            {serverStatus?.irysConfigured
              ? ' Optional IRYS server adapter is configured.'
              : ' Optional IRYS_API_URL / IRYS_API_KEY can be added to server environment variables.'}
          </p>
        </div>

        <form onSubmit={handleRunRecall} className="space-y-4">
          {error && (
            <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label htmlFor="recall-q" className="block text-xs font-medium text-slate-700 mb-1">
                Recall question
              </label>
              <input
                id="recall-q"
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="recall-fact" className="block text-xs font-medium text-slate-700 mb-1">
                Expected keyword(s)
              </label>
              <input
                id="recall-fact"
                type="text"
                value={expectedFact}
                onChange={(e) => setExpectedFact(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            {loading ? 'Running probe...' : 'Run Recall Benchmark'}
          </button>
        </form>

        {result && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-slate-100">
            <ProbeCard label="Full Replay" probe={result.replay} />
            <ProbeCard label="State Snapshot" probe={result.snapshot} accent />
          </div>
        )}
      </section>
    </div>
  );
}

function ProbeCard({
  label,
  probe,
  accent,
}: {
  label: string;
  probe: RecallBenchmarkResult['replay'];
  accent?: boolean;
}) {
  return (
    <div
      className={`p-4 rounded-xl border ${
        accent ? 'border-blue-200 bg-blue-50/40' : 'border-slate-200 bg-slate-50/60'
      } space-y-2`}
    >
      <div className="flex items-center justify-between text-xs tabular-nums">
        <span className="font-semibold text-slate-900">{label}</span>
        <span className={probe.matched ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
          {probe.matched ? 'Fact matched' : 'Needs review'}
        </span>
      </div>
      <p className="text-sm text-slate-700 leading-relaxed">{probe.answer}</p>
      <div className="pt-2 border-t border-slate-200/70 flex items-center gap-3 text-xs text-slate-500 font-mono tabular-nums">
        <span>~{probe.tokens} tokens</span>
        <span aria-hidden="true">·</span>
        <span>{probe.durationMs} ms</span>
      </div>
    </div>
  );
}
