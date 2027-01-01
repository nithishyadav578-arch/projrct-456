import { useState } from 'react';
import { ArrowRight, Bookmark, Loader2, Trash2 } from 'lucide-react';
import type { CloudIdea } from '../lib/firestoreService';

interface GeneratedIdea {
  title: string;
  pitch: string;
  irysAngle: string;
  swarmTopology: string;
  difficulty: 'Weekend' | 'Focused' | 'Ambitious';
}

interface IdeasViewProps {
  savedIdeas: CloudIdea[];
  onSaveIdea: (idea: GeneratedIdea) => Promise<void>;
  onDeleteIdea: (id: string) => Promise<void>;
  onStartRunFromIdea: (idea: { title: string; goal: string }) => void;
}

export function IdeasView({
  savedIdeas,
  onSaveIdea,
  onDeleteIdea,
  onStartRunFromIdea,
}: IdeasViewProps) {
  const [domain, setDomain] = useState('Developer Tools');
  const [focus, setFocus] = useState(
    'Stateful agent checkpoints, reproducible code reviews, and long-context memory',
  );
  const [difficulty, setDifficulty] = useState<'Weekend' | 'Focused' | 'Ambitious'>('Focused');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [ideas, setIdeas] = useState<GeneratedIdea[]>([]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/ideas/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain, focus, difficulty }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setIdeas(Array.isArray(data.ideas) ? data.ideas : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate ideas.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Project Idea Generator
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Brainstorm open-source project concepts designed for stateful swarms and the Irys
            long-context platform, then launch any idea directly into the Workbench.
          </p>
        </div>

        <form onSubmit={handleGenerate} className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-2 border-t border-slate-100">
          {error && (
            <p
              role="alert"
              className="md:col-span-12 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
            >
              {error}
            </p>
          )}
          <div className="md:col-span-3">
            <label htmlFor="idea-domain" className="block text-xs font-medium text-slate-700 mb-1">
              Domain
            </label>
            <input
              id="idea-domain"
              type="text"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
            />
          </div>
          <div className="md:col-span-5">
            <label htmlFor="idea-focus" className="block text-xs font-medium text-slate-700 mb-1">
              Technical focus
            </label>
            <input
              id="idea-focus"
              type="text"
              value={focus}
              onChange={(e) => setFocus(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
            />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="idea-scope" className="block text-xs font-medium text-slate-700 mb-1">
              Scope
            </label>
            <select
              id="idea-scope"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as 'Weekend' | 'Focused' | 'Ambitious')}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
            >
              <option value="Weekend">Weekend</option>
              <option value="Focused">Focused</option>
              <option value="Ambitious">Ambitious</option>
            </select>
          </div>
          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {loading ? 'Generating...' : 'Brainstorm'}
            </button>
          </div>
        </form>

        {ideas.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-4 border-t border-slate-100">
            {ideas.map((idea, idx) => (
              <article
                key={`${idea.title}-${idx}`}
                className="p-5 rounded-xl border border-slate-200 bg-slate-50/40 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="text-xs text-slate-500">
                    {idea.difficulty} scope
                  </div>
                  <h2 className="text-base font-semibold text-slate-900">{idea.title}</h2>
                  <p className="text-xs leading-relaxed text-slate-700">{idea.pitch}</p>
                  <div className="pt-2 border-t border-slate-200/70 space-y-1.5 text-xs text-slate-600">
                    <p>
                      <span className="font-semibold text-slate-800">Irys angle: </span>
                      {idea.irysAngle}
                    </p>
                    <p>
                      <span className="font-semibold text-slate-800">Swarm flow: </span>
                      {idea.swarmTopology}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => onSaveIdea(idea)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onStartRunFromIdea({
                        title: idea.title,
                        goal: `${idea.pitch} Swarm topology: ${idea.swarmTopology}`,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap"
                  >
                    Open in Workbench
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Saved Concepts</h2>
          <span className="text-xs text-slate-500 tabular-nums">{savedIdeas.length} saved</span>
        </div>
        {savedIdeas.length === 0 ? (
          <p className="p-6 text-sm text-slate-500 text-center">
            No saved project concepts yet. Generate ideas above and bookmark your favorites.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {savedIdeas.map((idea) => (
              <div
                key={idea.id}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-sm text-slate-900">{idea.title}</span>
                    <span aria-hidden="true">·</span>
                    <span>{idea.difficulty}</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 line-clamp-2">{idea.pitch}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onStartRunFromIdea({
                        title: idea.title,
                        goal: `${idea.pitch} Swarm topology: ${idea.swarmTopology}`,
                      })
                    }
                    className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap"
                  >
                    Launch run
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${idea.title}`}
                    onClick={() => onDeleteIdea(idea.id)}
                    className="p-1.5 text-slate-400 hover:text-red-700 rounded-lg hover:bg-red-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
