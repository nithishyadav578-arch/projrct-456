import { useState } from 'react';
import { Loader2, Upload, X } from 'lucide-react';
import type { CloudDecisionRecord } from '../lib/firestoreService';

interface DecisionsViewProps {
  history: CloudDecisionRecord[];
  onSaveRecord: (rec: Omit<CloudDecisionRecord, 'id' | 'createdAt'>) => Promise<void>;
}

type PresetId = 'pr-triage' | 'hackathon-rubric' | 'issue-routing';

const PRESETS: Record<PresetId, { label: string; description: string; sample: string }> = {
  'pr-triage': {
    label: 'PR Risk Triage',
    description: 'Check review readiness, classify change type, and score operational risk.',
    sample:
      'Add email_normalized column on users (48M rows) with lock_timeout = 50ms, keyset-paginated backfill worker capped at 1,000 rows/tx, and BEFORE INSERT/UPDATE trigger until stale pods drain. Includes rollback flag for 72h soak.',
  },
  'hackathon-rubric': {
    label: 'Hackathon Rubric',
    description: 'Verify deliverables, pick strongest judging pillar, and rate submission readiness.',
    sample:
      'Relay is an open-source MIT-licensed Stateful Swarm & Codex workbench with public GitHub repo, README, live demo URL, and a 2:45 walkthrough video. Users fork agent checkpoints, inspect state diffs, and benchmark context compaction against linear replay.',
  },
  'issue-routing': {
    label: 'Issue Routing',
    description: 'Detect defects, route to the owning team, and score urgency.',
    sample:
      'After deploying version 2.3, exporting JSON snapshots throws a 500 error on Firefox whenever a branch name contains a slash. Chrome still works as a temporary workaround.',
  },
};

type AnswerEntry =
  | { type: 'noul'; noul: number; confidence: number }
  | { type: 'choice'; choice: string; probabilities: Record<string, number>; confidence: number }
  | {
      type: 'score';
      score: number;
      legend: Record<string, string>;
      probabilities: Record<string, number>;
      confidence: number;
    };

export function DecisionsView({ history, onSaveRecord }: DecisionsViewProps) {
  const [preset, setPreset] = useState<PresetId>('hackathon-rubric');
  const [textInput, setTextInput] = useState(PRESETS['hackathon-rubric'].sample);
  const [imageBase64, setImageBase64] = useState('');
  const [imageMime, setImageMime] = useState('');
  const [imageName, setImageName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [answers, setAnswers] = useState<Record<string, AnswerEntry> | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setError('Image must be 4 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const comma = dataUrl.indexOf(',');
      if (comma > -1) {
        setImageBase64(dataUrl.slice(comma + 1));
        setImageMime(file.type || 'image/jpeg');
        setImageName(file.name);
        setError('');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleEvaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim() && !imageBase64) {
      setError('Add text or attach an image to evaluate.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/decisions/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          preset,
          textInput: textInput.trim(),
          imageBase64: imageBase64 || undefined,
          imageMimeType: imageMime || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

      const parsed = data.answers as Record<string, AnswerEntry>;
      setAnswers(parsed);

      const firstEntry = Object.values(parsed)[0];
      let verdict = 'Evaluated';
      let confidence = 0;
      if (firstEntry) {
        confidence = firstEntry.confidence ?? 0;
        if (firstEntry.type === 'noul') {
          verdict = firstEntry.noul >= 0.5 ? 'Pass' : 'Needs work';
        } else if (firstEntry.type === 'choice') {
          verdict = firstEntry.choice;
        } else if (firstEntry.type === 'score') {
          verdict = `Score ${firstEntry.score.toFixed(2)}`;
        }
      }

      await onSaveRecord({
        preset,
        inputPreview: (textInput.trim() || `[Image: ${imageName}]`).slice(0, 2000),
        verdict,
        confidence,
        results: parsed as unknown as Record<string, unknown>,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Decision evaluation failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Sort, Score &amp; Decide
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Run calibrated rule checks, multi-class routing, and rubric scoring with confidence
              scores powered by the Gemini Decisions API (zero output tokens).
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start max-w-full overflow-x-auto">
            {(Object.keys(PRESETS) as PresetId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setPreset(id);
                  setTextInput(PRESETS[id].sample);
                  setAnswers(null);
                }}
                className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  preset === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {PRESETS[id].label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleEvaluate} className="space-y-4 pt-2 border-t border-slate-100">
          {error && (
            <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div>
            <label htmlFor="decision-text" className="block text-xs font-medium text-slate-700 mb-1.5">
              {PRESETS[preset].description}
            </label>
            <textarea
              id="decision-text"
              rows={4}
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="Paste a PR description, hackathon summary, or support issue..."
              className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Attach image (optional)
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
              {imageName && (
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                  <span className="font-mono truncate max-w-[180px]">{imageName}</span>
                  <button
                    type="button"
                    aria-label="Remove image"
                    onClick={() => {
                      setImageBase64('');
                      setImageMime('');
                      setImageName('');
                    }}
                    className="p-0.5 hover:text-slate-900"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {loading ? 'Evaluating...' : 'Evaluate with Decisions API'}
            </button>
          </div>
        </form>

        {answers && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-5 border-t border-slate-100">
            {Object.entries(answers).map(([key, ans]) => (
              <div key={key} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800 capitalize">
                    {key.replace(/_/g, ' ')}
                  </span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {Math.round(ans.confidence * 100)}% conf
                  </span>
                </div>

                {ans.type === 'noul' && (
                  <>
                    <p className="text-xl font-semibold text-slate-900 tabular-nums">
                      {ans.noul >= 0.5 ? 'Yes' : 'No'}{' '}
                      <span className="text-xs font-mono font-normal text-slate-500">
                        ({Math.round(ans.noul * 100)}% probability)
                      </span>
                    </p>
                    <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-700 rounded-full"
                        style={{ width: `${Math.round(ans.noul * 100)}%` }}
                      />
                    </div>
                  </>
                )}

                {ans.type === 'choice' && (
                  <>
                    <p className="text-lg font-semibold text-slate-900 capitalize">
                      {ans.choice.replace(/_/g, ' ')}
                    </p>
                    <div className="space-y-1 pt-1">
                      {Object.entries(ans.probabilities)
                        .sort(([, a], [, b]) => b - a)
                        .map(([opt, prob]) => (
                          <div key={opt} className="flex items-center justify-between text-xs tabular-nums">
                            <span className="text-slate-600 capitalize">{opt.replace(/_/g, ' ')}</span>
                            <span className="font-mono text-slate-800">{Math.round(prob * 100)}%</span>
                          </div>
                        ))}
                    </div>
                  </>
                )}

                {ans.type === 'score' && (
                  <>
                    <p className="text-xl font-semibold text-slate-900 tabular-nums font-mono">
                      {ans.score.toFixed(2)}{' '}
                      <span className="text-xs font-sans font-normal text-slate-500">
                        / {Math.max(1, Object.keys(ans.legend).length - 1)}
                      </span>
                    </p>
                    <div className="space-y-1 pt-1">
                      {Object.entries(ans.probabilities)
                        .sort(([a], [b]) => Number(a) - Number(b))
                        .map(([idx, prob]) => (
                          <div key={idx} className="text-[11px] flex justify-between gap-2 tabular-nums">
                            <span className="text-slate-600 truncate" title={ans.legend[idx]}>
                              {idx}: {ans.legend[idx]}
                            </span>
                            <span className="font-mono text-slate-800 shrink-0">
                              {Math.round(prob * 100)}%
                            </span>
                          </div>
                        ))}
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Recent Evaluations</h2>
          <span className="text-xs text-slate-500 tabular-nums">{history.length} saved</span>
        </div>
        {history.length === 0 ? (
          <p className="p-6 text-sm text-slate-500 text-center">
            Evaluations you run will appear here and sync to your account when signed in.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-5 font-medium">Preset</th>
                  <th className="py-2.5 px-5 font-medium">Input preview</th>
                  <th className="py-2.5 px-5 font-medium">Verdict</th>
                  <th className="py-2.5 px-5 font-medium text-right">Confidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-5 text-xs font-mono text-slate-700 whitespace-nowrap">
                      {item.preset}
                    </td>
                    <td className="py-2.5 px-5 text-xs text-slate-600 max-w-md truncate">
                      {item.inputPreview}
                    </td>
                    <td className="py-2.5 px-5 text-xs font-medium text-slate-900 capitalize whitespace-nowrap">
                      {item.verdict.replace(/_/g, ' ')}
                    </td>
                    <td className="py-2.5 px-5 text-xs font-mono tabular-nums text-right text-slate-700 whitespace-nowrap">
                      {Math.round(item.confidence * 100)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
