import { useState } from 'react';
import { X } from 'lucide-react';

interface NewRunModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (input: { title: string; goal: string; repoHint: string; seedDirective: string }) => void;
}

export function NewRunModal({ open, onClose, onCreate }: NewRunModalProps) {
  const [title, setTitle] = useState('');
  const [goal, setGoal] = useState('');
  const [repoHint, setRepoHint] = useState('');
  const [seedDirective, setSeedDirective] = useState(
    'Break this problem into clear phases, constraints, and core modules.',
  );
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !goal.trim()) {
      setError('Enter both a run title and an engineering goal.');
      return;
    }
    setError('');
    onCreate({
      title: title.trim(),
      goal: goal.trim(),
      repoHint: repoHint.trim(),
      seedDirective: seedDirective.trim() || 'Outline initial architecture and constraints.',
    });
    setTitle('');
    setGoal('');
    setRepoHint('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-run-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 id="new-run-title" className="text-base font-semibold text-slate-900">
            Create Stateful Swarm Run
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <p
              role="alert"
              className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5"
            >
              {error}
            </p>
          )}

          <div>
            <label htmlFor="run-title-input" className="block text-xs font-medium text-slate-700 mb-1.5">
              Run title
            </label>
            <input
              id="run-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Distributed Rate Limiter Design"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div>
            <label htmlFor="run-goal-input" className="block text-xs font-medium text-slate-700 mb-1.5">
              Goal
            </label>
            <textarea
              id="run-goal-input"
              rows={3}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="Describe the system, constraint, or open-source problem the swarm should solve."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div>
            <label htmlFor="run-repo-input" className="block text-xs font-medium text-slate-700 mb-1.5">
              Repository (optional)
            </label>
            <input
              id="run-repo-input"
              type="text"
              value={repoHint}
              onChange={(e) => setRepoHint(e.target.value)}
              placeholder="e.g., owner/repo-name"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div>
            <label htmlFor="run-directive-input" className="block text-xs font-medium text-slate-700 mb-1.5">
              Initial Planner directive
            </label>
            <input
              id="run-directive-input"
              type="text"
              value={seedDirective}
              onChange={(e) => setSeedDirective(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              Create Run
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
