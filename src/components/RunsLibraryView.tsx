import { useMemo, useRef, useState } from 'react';
import { Copy, Download, Search, Trash2, Upload } from 'lucide-react';
import type { SwarmRun } from '../types';
import { listBranches, validateImportedRun } from '../lib/stateEngine';

interface RunsLibraryViewProps {
  runs: SwarmRun[];
  activeRunId: string;
  onOpenRun: (runId: string) => void;
  onDuplicateRun: (runId: string) => void;
  onDeleteRun: (runId: string) => void;
  onImportRun: (run: SwarmRun) => void;
}

export function RunsLibraryView({
  runs,
  activeRunId,
  onOpenRun,
  onDuplicateRun,
  onDeleteRun,
  onImportRun,
}: RunsLibraryViewProps) {
  const [search, setSearch] = useState('');
  const [importError, setImportError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return runs;
    return runs.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.goal.toLowerCase().includes(q) ||
        r.repoHint.toLowerCase().includes(q),
    );
  }, [runs, search]);

  const handleExport = (run: SwarmRun) => {
    const blob = new Blob([JSON.stringify(run, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${run.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        const validated = validateImportedRun(parsed);
        if (!validated.ok) {
          setImportError(validated.error);
          return;
        }
        setImportError('');
        onImportRun({ ...validated.run, id: `run-${Date.now()}` });
      } catch {
        setImportError('Invalid JSON file. Select a valid exported Relay run.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Saved Runs</h1>
            <p className="mt-1 text-sm text-slate-600">
              Search, export, duplicate, or import portable Stateful Swarm snapshots.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              onChange={handleImportFile}
              className="sr-only"
              aria-label="Import swarm run JSON"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Import JSON
            </button>
          </div>
        </div>

        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter runs by title, goal, or repo..."
              aria-label="Filter saved runs"
              className="w-full pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
            />
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            {filtered.length} of {runs.length} runs
          </span>
        </div>

        {importError && (
          <p role="alert" className="mx-6 mt-4 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {importError}
          </p>
        )}

        {filtered.length === 0 ? (
          <p className="p-10 text-sm text-slate-500 text-center">No matching swarm runs found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-6 font-medium">Run</th>
                  <th className="py-3 px-4 font-medium text-right">Checkpoints</th>
                  <th className="py-3 px-4 font-medium text-right">Branches</th>
                  <th className="py-3 px-4 font-medium">Updated</th>
                  <th className="py-3 px-6 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((run) => {
                  const isActive = run.id === activeRunId;
                  return (
                    <tr key={run.id} className={isActive ? 'bg-blue-50/40' : 'hover:bg-slate-50'}>
                      <td className="py-3 px-6">
                        <button
                          type="button"
                          onClick={() => onOpenRun(run.id)}
                          className="text-left group"
                        >
                          <div className="font-medium text-slate-900 group-hover:text-blue-700">
                            {run.title}
                          </div>
                          <div className="text-xs text-slate-500 truncate max-w-md">{run.goal}</div>
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700">
                        {run.checkpoints.length}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700">
                        {listBranches(run.checkpoints).length}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                        {new Date(run.updatedAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onDuplicateRun(run.id)}
                            aria-label={`Duplicate ${run.title}`}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                          >
                            <Copy className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExport(run)}
                            aria-label={`Export ${run.title}`}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          {runs.length > 1 &&
                            (confirmDeleteId === run.id ? (
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteRun(run.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2 py-1 text-xs font-medium text-white bg-red-600 rounded hover:bg-red-700"
                              >
                                Confirm
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(run.id)}
                                aria-label={`Delete ${run.title}`}
                                className="p-1.5 text-slate-500 hover:text-red-700 rounded hover:bg-red-50"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
